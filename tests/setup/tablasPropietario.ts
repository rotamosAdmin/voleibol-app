import type { PoolClient } from 'pg'
import { conTransaccionPropietario } from './conTransaccionPropietario'

/**
 * Cliente de siembra y comprobación de los tests con la forma del subconjunto
 * de supabase-js que usan (`admin.from(...)`, `admin.rpc(...)`), pero sobre
 * `pg` con la conexión de dueño en vez de PostgREST — techdebt #912: así la
 * integración no necesita Kong, PostgREST ni el resto del stack de Supabase,
 * solo Postgres.
 *
 * Reproduce lo que los tests dan por hecho de PostgREST (fijado en
 * tests/setup/tablasPropietario.test.ts):
 * - `{ data, error, count }`: nunca lanza; un error de Postgres llega como
 *   `error` con su `message` y `code` (`23505`, `23503`...).
 * - Los valores salen de Postgres en JSON (`json_agg`), como en PostgREST:
 *   fechas como texto ISO, `numeric` como número, `jsonb` como objeto.
 * - `single()` con 0 o varias filas y `maybeSingle()` con varias devuelven
 *   el error `PGRST116`; en una escritura, además, deshacen la transacción.
 * - Relaciones embebidas en `select` (`'id, personas(nombre, persona_roles(rol))'`,
 *   `eventos!inner(...)` y filtros `eq('eventos.columna', ...)`), resueltas
 *   por las claves foráneas: a uno (objeto o `null`) si la FK está en la
 *   tabla de origen o es única en la otra; a muchos (array) si no.
 * - `insert` de varias filas con claves distintas: la que falta va a `null`
 *   (`defaultToNull` de supabase-js).
 *
 * Cada llamada es una transacción propia, como cada petición a PostgREST.
 */

type RolPostgrest = 'anon' | 'authenticated'
type ErrorConsulta = { message: string; code: string; details: string | null; hint: string | null }
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- `data` de `rpc`, como en supabase-js sin tipos
type Respuesta<D = any> = { data: D | null; error: ErrorConsulta | null; count: number | null }
type Fila = Record<string, unknown>

// Tipo de fila a partir del texto de `select`, como hace supabase-js sin los
// tipos generados: cada columna es `any` y cada relación embebida, un array
// de su propia fila (aunque sea a uno: ver tests/setup/relacionUna.ts).
/* eslint-disable @typescript-eslint/no-explicit-any */
type Recortar<S extends string> = S extends ` ${infer R}` | `\n${infer R}` ? Recortar<R> : S extends `${infer R} ` | `${infer R}\n` ? Recortar<R> : S
type Dividir<S extends string, Nivel extends unknown[] = [], Actual extends string = '', Partes extends string[] = []> =
  S extends `${infer C}${infer Resto}`
    ? C extends '('
      ? Dividir<Resto, [...Nivel, 0], `${Actual}${C}`, Partes>
      : C extends ')'
        ? Dividir<Resto, Nivel extends [unknown, ...infer N] ? N : [], `${Actual}${C}`, Partes>
        : C extends ','
          ? Nivel extends [] ? Dividir<Resto, Nivel, '', [...Partes, Actual]> : Dividir<Resto, Nivel, `${Actual}${C}`, Partes>
          : Dividir<Resto, Nivel, `${Actual}${C}`, Partes>
    : [...Partes, Actual]
type Campo<P extends string> = P extends '*'
  ? Record<string, any>
  : P extends `${infer Relacion}(${infer Dentro})`
    ? { [K in Recortar<Relacion extends `${infer N}!inner` ? N : Relacion>]: FilaDe<Dentro>[] }
    : { [K in P]: any }
type Unir<Partes extends string[]> = Partes extends [infer A extends string, ...infer Resto extends string[]]
  ? Campo<Recortar<A>> & Unir<Resto>
  : unknown
type FilaDe<S extends string> = string extends S ? Record<string, any> : Unir<Dividir<S>>
type FilaCualquiera = Record<string, any>
/* eslint-enable @typescript-eslint/no-explicit-any */

type Operador = 'eq' | 'in' | 'is' | 'like' | 'ilike'
type Filtro = { columna: string; operador: Operador; valor: unknown }

type Seleccion = { columnas: string[]; embebidas: Embebida[] }
type Embebida = { tabla: string; interna: boolean; seleccion: Seleccion }

type ClaveForanea = { tabla: string; columnas: string[]; referida: string; columnasReferidas: string[]; unica: boolean }
type Relacion = { aUno: boolean; join: (origen: string, destino: string) => string }

const ERROR_UNA_FILA = 'JSON object requested, multiple (or no) rows returned'

class ErrorUnaFila extends Error {
  constructor(public filas: number) {
    super(ERROR_UNA_FILA)
  }
}

let clavesForaneas: Promise<ClaveForanea[]> | null = null

function cargarClavesForaneas(client: PoolClient): Promise<ClaveForanea[]> {
  clavesForaneas ??= client
    .query<ClaveForanea>(
      `select c.conrelid::regclass::text as tabla,
              array(select a.attname::text from unnest(c.conkey) with ordinality k(n, o)
                     join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.n order by k.o) as columnas,
              c.confrelid::regclass::text as referida,
              array(select a.attname::text from unnest(c.confkey) with ordinality k(n, o)
                     join pg_attribute a on a.attrelid = c.confrelid and a.attnum = k.n order by k.o) as "columnasReferidas",
              exists (
                select 1 from pg_index i
                 where i.indrelid = c.conrelid and i.indisunique and i.indpred is null
                   and i.indkey::int2[] @> c.conkey and i.indkey::int2[] <@ c.conkey
              ) as unica
         from pg_constraint c
        where c.contype = 'f' and c.connamespace = 'public'::regnamespace`
    )
    .then((r) => r.rows)
  return clavesForaneas
}

function id(nombre: string): string {
  return '"' + nombre.replace(/"/g, '""') + '"'
}

/** Divide por comas de primer nivel (fuera de paréntesis). */
function partesDeNivel(texto: string): string[] {
  const partes: string[] = []
  let nivel = 0
  let actual = ''
  for (const caracter of texto) {
    if (caracter === '(') nivel++
    if (caracter === ')') nivel--
    if (caracter === ',' && nivel === 0) {
      partes.push(actual)
      actual = ''
    } else {
      actual += caracter
    }
  }
  partes.push(actual)
  return partes.map((p) => p.trim()).filter(Boolean)
}

function analizarSeleccion(texto: string): Seleccion {
  const seleccion: Seleccion = { columnas: [], embebidas: [] }
  for (const parte of partesDeNivel(texto)) {
    const embebida = /^(\w+)(!inner)?\s*\(([\s\S]*)\)$/.exec(parte)
    if (embebida) {
      seleccion.embebidas.push({ tabla: embebida[1], interna: !!embebida[2], seleccion: analizarSeleccion(embebida[3]) })
    } else if (parte === '*' || /^\w+$/.test(parte)) {
      seleccion.columnas.push(parte)
    } else {
      throw new Error(`tablasPropietario: selección no soportada "${parte}"`)
    }
  }
  return seleccion
}

function relacion(fks: ClaveForanea[], origen: string, destino: string): Relacion {
  const candidatas: Relacion[] = []
  for (const fk of fks) {
    const pares = (a: string, b: string, ca: string[], cb: string[]) =>
      ca.map((c, i) => `${a}.${id(c)} = ${b}.${id(cb[i])}`).join(' and ')
    if (fk.tabla === origen && fk.referida === destino) {
      candidatas.push({ aUno: true, join: (o, d) => pares(o, d, fk.columnas, fk.columnasReferidas) })
    }
    if (fk.tabla === destino && fk.referida === origen && origen !== destino) {
      candidatas.push({ aUno: fk.unica, join: (o, d) => pares(d, o, fk.columnas, fk.columnasReferidas) })
    }
  }
  if (candidatas.length !== 1) {
    throw new Error(`tablasPropietario: ${candidatas.length} relaciones entre "${origen}" y "${destino}" (hace falta exactamente una)`)
  }
  return candidatas[0]
}

class Sql {
  parametros: unknown[] = []
  alias = 0

  parametro(valor: unknown): string {
    this.parametros.push(valor)
    return `$${this.parametros.length}`
  }

  nuevoAlias(): string {
    return `t${this.alias++}`
  }
}

function condicion(sql: Sql, alias: string, filtro: Filtro): string {
  const columna = `${alias}.${id(filtro.columna)}`
  switch (filtro.operador) {
    case 'eq':
      return `${columna} = ${sql.parametro(filtro.valor)}`
    case 'in':
      return `${columna} = any(${sql.parametro(filtro.valor)})`
    case 'is':
      if (filtro.valor === null) return `${columna} is null`
      return `${columna} is ${filtro.valor ? 'true' : 'false'}`
    case 'like':
      return `${columna} like ${sql.parametro(filtro.valor)}`
    case 'ilike':
      return `${columna} ilike ${sql.parametro(filtro.valor)}`
  }
}

/**
 * Lista de columnas de `select` sobre `alias` de `tabla`: columnas propias y
 * una subconsulta JSON por relación embebida. Las condiciones `!inner`
 * (incluidos los filtros sobre la relación) van a `dondes`.
 */
function columnasSelect(
  sql: Sql,
  fks: ClaveForanea[],
  tabla: string,
  alias: string,
  seleccion: Seleccion,
  filtrosEmbebidos: Filtro[],
  dondes: string[],
  ruta = ''
): string {
  const columnas = seleccion.columnas.map((c) => (c === '*' ? `${alias}.*` : `${alias}.${id(c)}`))
  for (const embebida of seleccion.embebidas) {
    const rutaEmbebida = ruta ? `${ruta}.${embebida.tabla}` : embebida.tabla
    const { aUno, join } = relacion(fks, tabla, embebida.tabla)
    const destino = sql.nuevoAlias()
    const propios = filtrosEmbebidos
      .filter((f) => f.columna.startsWith(rutaEmbebida + '.') && !f.columna.slice(rutaEmbebida.length + 1).includes('.'))
      .map((f) => condicion(sql, destino, { ...f, columna: f.columna.slice(rutaEmbebida.length + 1) }))
    const internos: string[] = []
    const lista = columnasSelect(sql, fks, embebida.tabla, destino, embebida.seleccion, filtrosEmbebidos, internos, rutaEmbebida)
    const donde = [join(alias, destino), ...propios, ...internos].join(' and ')
    const desde = `from ${id(embebida.tabla)} ${destino} where ${donde}`
    columnas.push(
      aUno
        ? `(select row_to_json(r) from (select ${lista} ${desde}) r) as ${id(embebida.tabla)}`
        : `(select coalesce(json_agg(r), '[]'::json) from (select ${lista} ${desde}) r) as ${id(embebida.tabla)}`
    )
    if (embebida.interna) {
      // Las condiciones internas se evalúan de nuevo sobre otro alias: los
      // parámetros ya están numerados, se repiten las mismas expresiones.
      dondes.push(`exists (select 1 ${desde})`)
    }
  }
  return columnas.join(', ')
}

function errorDe(e: unknown): ErrorConsulta {
  if (e instanceof ErrorUnaFila) {
    return { message: ERROR_UNA_FILA, code: 'PGRST116', details: `The result contains ${e.filas} rows`, hint: null }
  }
  const error = e as { message?: string; code?: string; detail?: string; hint?: string }
  return { message: error.message ?? String(e), code: error.code ?? '', details: error.detail ?? null, hint: error.hint ?? null }
}

class Consulta<F = FilaCualquiera, D = F[]> implements PromiseLike<Respuesta<D>> {
  private accion: 'select' | 'insert' | 'update' | 'delete' = 'select'
  private seleccion: string | null = null
  private filas: Fila[] = []
  private cambios: Fila = {}
  private filtros: Filtro[] = []
  private ordenes: { columna: string; ascendente: boolean }[] = []
  private modo: 'muchas' | 'una' | 'unaOpcional' = 'muchas'
  private contar = false
  private soloCabecera = false

  constructor(
    private tabla: string,
    private rol: RolPostgrest | null
  ) {}

  select<S extends string = '*'>(
    columnas?: S,
    opciones: { count?: 'exact'; head?: boolean } = {}
  ): Consulta<FilaDe<S>, FilaDe<S>[]> {
    this.seleccion = (columnas ?? '*').replace(/\s+/g, ' ').trim()
    this.contar = opciones.count === 'exact'
    this.soloCabecera = !!opciones.head
    return this as unknown as Consulta<FilaDe<S>, FilaDe<S>[]>
  }

  insert(valores: Fila | Fila[]): this {
    this.accion = 'insert'
    this.filas = Array.isArray(valores) ? valores : [valores]
    return this
  }

  update(cambios: Fila): this {
    this.accion = 'update'
    this.cambios = cambios
    return this
  }

  delete(): this {
    this.accion = 'delete'
    return this
  }

  eq(columna: string, valor: unknown): this {
    return this.filtro(columna, 'eq', valor)
  }

  in(columna: string, valores: unknown[]): this {
    return this.filtro(columna, 'in', valores)
  }

  is(columna: string, valor: boolean | null): this {
    return this.filtro(columna, 'is', valor)
  }

  like(columna: string, patron: string): this {
    return this.filtro(columna, 'like', patron)
  }

  ilike(columna: string, patron: string): this {
    return this.filtro(columna, 'ilike', patron)
  }

  order(columna: string, opciones: { ascending?: boolean } = {}): this {
    this.ordenes.push({ columna, ascendente: opciones.ascending ?? true })
    return this
  }

  single(): Consulta<F, F> {
    this.modo = 'una'
    return this as unknown as Consulta<F, F>
  }

  maybeSingle(): Consulta<F, F> {
    this.modo = 'unaOpcional'
    return this as unknown as Consulta<F, F>
  }

  then<A = Respuesta<D>, B = never>(
    alResolver?: ((valor: Respuesta<D>) => A | PromiseLike<A>) | null,
    alRechazar?: ((motivo: unknown) => B | PromiseLike<B>) | null
  ): PromiseLike<A | B> {
    return (this.ejecutar() as Promise<Respuesta<D>>).then(alResolver, alRechazar)
  }

  private filtro(columna: string, operador: Operador, valor: unknown): this {
    this.filtros.push({ columna, operador, valor })
    return this
  }

  private async ejecutar(): Promise<Respuesta> {
    try {
      return await conTransaccionPropietario((client) => this.enTransaccion(client))
    } catch (e) {
      return { data: null, error: errorDe(e), count: null }
    }
  }

  private async enTransaccion(client: PoolClient): Promise<Respuesta> {
    const fks = await cargarClavesForaneas(client)
    if (this.rol) await client.query(`set local role ${this.rol}`)
    const sql = new Sql()
    const tabla = id(this.tabla)
    const alias = sql.nuevoAlias()
    const propios = this.filtros.filter((f) => !f.columna.includes('.'))
    const embebidos = this.filtros.filter((f) => f.columna.includes('.'))

    // Filas afectadas (o leídas) por la operación, como CTE `base`.
    let base: string
    if (this.accion === 'insert') {
      // Como el JSON que envía supabase-js: una clave `undefined` no existe
      // (la columna toma su DEFAULT si ninguna fila la trae).
      const columnas = [...new Set(this.filas.flatMap((f) => Object.keys(f).filter((c) => f[c] !== undefined)))]
      const lista = columnas.map(id).join(', ')
      const filas = this.filas.map((f) => Object.fromEntries(columnas.map((c) => [c, f[c] ?? null])))
      if (columnas.length === 0 && filas.length !== 1) {
        throw new Error('tablasPropietario: insert de varias filas sin columnas no soportado')
      }
      base =
        columnas.length === 0
          ? `insert into ${tabla} default values returning *`
          : `insert into ${tabla} (${lista})
              select ${lista} from json_populate_recordset(null::${tabla}, ${sql.parametro(JSON.stringify(filas))}::json)
              returning *`
    } else if (this.accion === 'update') {
      const asignaciones = Object.keys(this.cambios)
        .filter((c) => this.cambios[c] !== undefined)
        .map((c) => `${id(c)} = cambios.${id(c)}`)
      const dondes = propios.map((f) => condicion(sql, alias, f))
      base = `update ${tabla} ${alias} set ${asignaciones.join(', ')}
                from json_populate_record(null::${tabla}, ${sql.parametro(JSON.stringify(this.cambios))}::json) cambios
               ${dondes.length ? 'where ' + dondes.join(' and ') : ''}
               returning ${alias}.*`
    } else if (this.accion === 'delete') {
      const dondes = propios.map((f) => condicion(sql, alias, f))
      base = `delete from ${tabla} ${alias} ${dondes.length ? 'where ' + dondes.join(' and ') : ''} returning ${alias}.*`
    } else {
      base = `select * from ${tabla}`
    }

    // En la lectura, los filtros propios se aplican sobre `base`; en las
    // escrituras ya se aplicaron en la propia sentencia.
    const devolver = this.accion === 'select' || this.seleccion !== null
    const exterior = sql.nuevoAlias()
    const dondes = this.accion === 'select' ? propios.map((f) => condicion(sql, exterior, f)) : []
    const lista = devolver
      ? columnasSelect(sql, fks, this.tabla, exterior, analizarSeleccion(this.seleccion ?? '*'), embebidos, dondes)
      : `${exterior}.*`
    const orden = this.ordenes.map((o) => `${exterior}.${id(o.columna)} ${o.ascendente ? 'asc' : 'desc'}`)
    const consulta = `with base as (${base})
      select coalesce(json_agg(r), '[]'::json) as filas from (
        select ${lista} from base ${exterior}
        ${dondes.length ? 'where ' + dondes.join(' and ') : ''}
        ${orden.length ? 'order by ' + orden.join(', ') : ''}
      ) r`

    const { rows } = await client.query<{ filas: Fila[] }>(consulta, sql.parametros)
    const filas = rows[0].filas
    const count = this.contar ? filas.length : null

    if (this.modo !== 'muchas' && (filas.length > 1 || (this.modo === 'una' && filas.length === 0))) {
      throw new ErrorUnaFila(filas.length)
    }
    if (this.soloCabecera || !devolver) return { data: null, error: null, count }
    if (this.modo !== 'muchas') return { data: filas[0] ?? null, error: null, count }
    return { data: filas, error: null, count }
  }
}

async function rpc(rol: RolPostgrest | null, funcion: string, argumentos: Record<string, unknown> = {}): Promise<Respuesta> {
  try {
    const data = await conTransaccionPropietario(async (client) => {
      const { rows: definiciones } = await client.query<{ conjunto: boolean; compuesto: boolean }>(
        `select p.proretset as conjunto, (t.typtype = 'c' or t.oid = 'record'::regtype) as compuesto
           from pg_proc p join pg_type t on t.oid = p.prorettype
          where p.proname = $1 and p.pronamespace = 'public'::regnamespace`,
        [funcion]
      )
      if (definiciones.length !== 1) throw new Error(`tablasPropietario: función "${funcion}" no encontrada o sobrecargada`)
      const { conjunto, compuesto } = definiciones[0]
      if (rol) await client.query(`set local role ${rol}`)
      const nombres = Object.keys(argumentos)
      const llamada = `${id(funcion)}(${nombres.map((n, i) => `${id(n)} => $${i + 1}`).join(', ')})`
      const sql = conjunto || compuesto
        ? `select coalesce(json_agg(r), '[]'::json) as data from ${llamada} r`
        : `select to_json(${llamada}) as data`
      const { rows } = await client.query<{ data: unknown }>(sql, Object.values(argumentos))
      // Una función compuesta que no es `setof` devuelve un objeto, no una lista.
      return compuesto && !conjunto ? ((rows[0].data as unknown[])[0] ?? null) : rows[0].data
    })
    return { data, error: null, count: null }
  } catch (e) {
    return { data: null, error: errorDe(e), count: null }
  }
}

function cliente(rol: RolPostgrest | null) {
  return {
    from: (tabla: string) => new Consulta(tabla, rol),
    rpc: (funcion: string, argumentos?: Record<string, unknown>) => rpc(rol, funcion, argumentos),
  }
}

export const tablasPropietario = cliente(null)

/**
 * El mismo cliente, pero cada consulta corre con `set local role` al rol con
 * el que PostgREST atendería a un cliente anónimo o con sesión de Supabase
 * Auth: lo que esos roles pueden leer o invocar es lo que expondría la Data
 * API (tests/rpc/politicasLecturaAutenticados.test.ts).
 */
export function tablasComoRol(rol: RolPostgrest) {
  return cliente(rol)
}
