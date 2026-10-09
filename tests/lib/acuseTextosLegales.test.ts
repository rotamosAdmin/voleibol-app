import { randomUUID } from 'node:crypto'
import { describe, it, expect } from 'vitest'
import type { PoolClient } from 'pg'
import { conTransaccionSistema } from '@/lib/db/conTransaccion'
import { consultarTextoLegalVigente } from '@/lib/textosLegales'
import { consultarAcusePendiente, ERROR_TEXTO_CAMBIADO, registrarAcuse } from '@/lib/acuseTextosLegales'
import { conTransaccionPropietario } from '../setup/conTransaccionPropietario'

// Feature #578 (épica #572): acuse de la información de privacidad contra la
// BD local real (migraciones 577-textos-legales y 578-aceptaciones-textos-
// legales). Como en tests/lib/textosLegales.test.ts, todo va dentro de una
// transacción que se deshace (`sinConfirmar`): las versiones nuevas de
// textos_legales son inmutables y no se podrían borrar después.

class Deshacer<T> extends Error {
  constructor(readonly resultado: T) {
    super('deshacer')
  }
}

async function sinConfirmar<T>(
  fn: (client: PoolClient) => Promise<T>,
  enTransaccion: <R>(fn: (client: PoolClient) => Promise<R>) => Promise<R> = conTransaccionSistema,
): Promise<T> {
  try {
    await enTransaccion(async (client) => {
      throw new Deshacer(await fn(client))
    })
  } catch (error) {
    if (error instanceof Deshacer) return error.resultado as T
    throw error
  }
  throw new Error('inalcanzable')
}

async function crearUsuario(client: PoolClient): Promise<{ usuarioId: string; personaId: string }> {
  const { rows: persona } = await client.query<{ id: string }>(
    `insert into personas (nombre_pila, primer_apellido) values ($1, '') returning id`,
    [`Tutor ${randomUUID()}`],
  )
  const { rows: usuario } = await client.query<{ id: string }>(
    `insert into usuarios (persona_id, email) values ($1, $2) returning id`,
    [persona[0].id, `acuse-${randomUUID()}@test.local`],
  )
  return { usuarioId: usuario[0].id, personaId: persona[0].id }
}

async function crearFamilia(client: PoolClient, personaTutorId: string): Promise<string> {
  const { rows } = await client.query<{ id: string }>(`insert into familias default values returning id`)
  await client.query(`insert into familia_tutores (familia_id, persona_id) values ($1, $2)`, [rows[0].id, personaTutorId])
  return rows[0].id
}

/** Hijo con `edad` años cumplidos hoy, o sin fecha de nacimiento si `null`. */
async function crearHijo(client: PoolClient, familiaId: string, nombre: string, edad: number | null): Promise<string> {
  const { rows } = await client.query<{ id: string }>(
    `insert into personas (nombre_pila, primer_apellido, fecha_nacimiento)
     values ($1, '', case when $2::int is null then null else (current_date - make_interval(years => $2::int))::date end)
     returning id`,
    [nombre, edad],
  )
  await client.query(`insert into familiares_deportista (familia_id, persona_deportista_id) values ($1, $2)`, [
    familiaId,
    rows[0].id,
  ])
  return rows[0].id
}

async function textoVigenteId(client: PoolClient): Promise<string> {
  const texto = await consultarTextoLegalVigente(client, 'privacidad')
  if (!texto) throw new Error('La BD local no tiene la política sembrada (migración 577-textos-legales).')
  return texto.id
}

async function publicarVersionNueva(client: PoolClient): Promise<string> {
  const { rows } = await client.query<{ id: string }>(
    `insert into textos_legales (tipo, version, contenido)
     values ('privacidad', (select max(version) + 1 from textos_legales where club_id = club_unico_id() and tipo = 'privacidad'), 'Texto de prueba')
     returning id`,
  )
  return rows[0].id
}

const SIN_RED = { ip: null, userAgent: null }

describe('acuse de privacidad — usuario sin hijos', () => {
  it('un usuario nuevo tiene pendiente su propio acuse de la versión vigente', async () => {
    const { pendiente, vigente } = await sinConfirmar(async (client) => {
      const { usuarioId } = await crearUsuario(client)
      return { pendiente: await consultarAcusePendiente(client, usuarioId), vigente: await textoVigenteId(client) }
    })

    expect(pendiente).toEqual({ textoLegalId: vigente, propio: true, hijos: [] })
  })

  it('al registrarlo guarda la evidencia (versión, IP, user agent) y deja de estar pendiente', async () => {
    const { pendiente, filas, vigente } = await sinConfirmar(async (client) => {
      const { usuarioId } = await crearUsuario(client)
      const vigente = await textoVigenteId(client)
      const resultado = await registrarAcuse(client, {
        usuarioId,
        textoLegalId: vigente,
        ip: '203.0.113.7',
        userAgent: 'Test/1.0',
      })
      expect(resultado).toEqual({ ok: true })

      const { rows } = await client.query(
        `select texto_legal_id, tipo, en_nombre_de_persona_id, ip, user_agent, aceptado_en,
                club_id = club_unico_id() as del_club
           from aceptaciones_textos_legales where usuario_id = $1`,
        [usuarioId],
      )
      return { pendiente: await consultarAcusePendiente(client, usuarioId), filas: rows, vigente }
    })

    expect(pendiente).toBeNull()
    expect(filas).toHaveLength(1)
    expect(filas[0]).toMatchObject({
      texto_legal_id: vigente,
      tipo: 'acuse_informacion',
      en_nombre_de_persona_id: null,
      ip: '203.0.113.7',
      user_agent: 'Test/1.0',
      del_club: true,
    })
    expect(filas[0].aceptado_en).toBeTruthy()
  })

  it('registrar dos veces no duplica la fila', async () => {
    const total = await sinConfirmar(async (client) => {
      const { usuarioId } = await crearUsuario(client)
      const vigente = await textoVigenteId(client)
      await registrarAcuse(client, { usuarioId, textoLegalId: vigente, ...SIN_RED })
      expect(await registrarAcuse(client, { usuarioId, textoLegalId: vigente, ...SIN_RED })).toEqual({ ok: true })
      const { rows } = await client.query(`select 1 from aceptaciones_textos_legales where usuario_id = $1`, [usuarioId])
      return rows.length
    })

    expect(total).toBe(1)
  })

  it('al publicarse una versión nueva del texto se vuelve a pedir', async () => {
    const { pendiente, nueva } = await sinConfirmar(async (client) => {
      const { usuarioId } = await crearUsuario(client)
      await registrarAcuse(client, { usuarioId, textoLegalId: await textoVigenteId(client), ...SIN_RED })
      const nueva = await publicarVersionNueva(client)
      return { pendiente: await consultarAcusePendiente(client, usuarioId), nueva }
    })

    expect(pendiente).toEqual({ textoLegalId: nueva, propio: true, hijos: [] })
  })

  it('no registra nada si la versión acusada ya no es la vigente', async () => {
    const { resultado, filas } = await sinConfirmar(async (client) => {
      const { usuarioId } = await crearUsuario(client)
      const anterior = await textoVigenteId(client)
      await publicarVersionNueva(client)
      const resultado = await registrarAcuse(client, { usuarioId, textoLegalId: anterior, ...SIN_RED })
      const { rows } = await client.query(`select 1 from aceptaciones_textos_legales where usuario_id = $1`, [usuarioId])
      return { resultado, filas: rows.length }
    })

    expect(resultado).toEqual({ ok: false, error: ERROR_TEXTO_CAMBIADO })
    expect(filas).toBe(0)
  })

  it('un acuse registrado no se puede modificar', async () => {
    // Feature #583: la app (app_voleibol) no tiene política de UPDATE en esta
    // tabla, así que el UPDATE no alcanza ninguna fila…
    const filas = await sinConfirmar(async (client) => {
      const { usuarioId } = await crearUsuario(client)
      await registrarAcuse(client, { usuarioId, textoLegalId: await textoVigenteId(client), ...SIN_RED })
      const { rowCount } = await client.query(`update aceptaciones_textos_legales set ip = '0.0.0.0' where usuario_id = $1`, [usuarioId])
      return rowCount
    })
    expect(filas).toBe(0)

    // …y, aunque se salte el RLS (dueño de las tablas), el trigger lo impide.
    await expect(
      sinConfirmar(async (client) => {
        const { usuarioId } = await crearUsuario(client)
        await registrarAcuse(client, { usuarioId, textoLegalId: await textoVigenteId(client), ...SIN_RED })
        await client.query(`update aceptaciones_textos_legales set ip = '0.0.0.0' where usuario_id = $1`, [usuarioId])
      }, conTransaccionPropietario),
    ).rejects.toThrow(/inmutable/)
  })
})

describe('acuse de privacidad — tutor con hijos', () => {
  it('cubre a los hijos menores de 14 y a los que no tienen fecha de nacimiento, no a los de 14 o más', async () => {
    const { pendiente, menor, sinFecha } = await sinConfirmar(async (client) => {
      const { usuarioId, personaId } = await crearUsuario(client)
      const familiaId = await crearFamilia(client, personaId)
      const menor = await crearHijo(client, familiaId, 'A Menor', 13)
      const sinFecha = await crearHijo(client, familiaId, 'B Sin fecha', null)
      await crearHijo(client, familiaId, 'C Catorce', 14)
      // Feature #622: sin fecha pero declarado mayor de 14, no hace falta acuse en su nombre.
      const mayorSinFecha = await crearHijo(client, familiaId, 'D Mayor sin fecha', null)
      await client.query('update personas set mayor_de_14_sin_fecha = true where id = $1', [mayorSinFecha])
      return { pendiente: await consultarAcusePendiente(client, usuarioId), menor, sinFecha }
    })

    expect(pendiente?.propio).toBe(true)
    expect(pendiente?.hijos).toEqual([
      { id: menor, nombre: 'A Menor' },
      { id: sinFecha, nombre: 'B Sin fecha' },
    ])
  })

  it('registra una fila por el tutor y otra por cada hijo cubierto', async () => {
    const { filas, menor } = await sinConfirmar(async (client) => {
      const { usuarioId, personaId } = await crearUsuario(client)
      const familiaId = await crearFamilia(client, personaId)
      const menor = await crearHijo(client, familiaId, 'Menor', 9)
      await registrarAcuse(client, { usuarioId, textoLegalId: await textoVigenteId(client), ...SIN_RED })
      const { rows } = await client.query<{ en_nombre_de_persona_id: string | null }>(
        `select en_nombre_de_persona_id from aceptaciones_textos_legales
          where usuario_id = $1 order by en_nombre_de_persona_id nulls first`,
        [usuarioId],
      )
      return { filas: rows.map((fila) => fila.en_nombre_de_persona_id), menor }
    })

    expect(filas).toEqual([null, menor])
  })

  it('un hijo menor de 14 vinculado después vuelve a dejar pendiente solo su acuse', async () => {
    const { pendiente, nuevo } = await sinConfirmar(async (client) => {
      const { usuarioId, personaId } = await crearUsuario(client)
      const familiaId = await crearFamilia(client, personaId)
      await crearHijo(client, familiaId, 'Primero', 10)
      await registrarAcuse(client, { usuarioId, textoLegalId: await textoVigenteId(client), ...SIN_RED })

      const nuevo = await crearHijo(client, familiaId, 'Segundo', 7)
      return { pendiente: await consultarAcusePendiente(client, usuarioId), nuevo }
    })

    expect(pendiente?.propio).toBe(false)
    expect(pendiente?.hijos).toEqual([{ id: nuevo, nombre: 'Segundo' }])
  })
})
