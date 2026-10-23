import { describe, it, expect, afterAll } from 'vitest'
import { Pool, type PoolClient } from 'pg'
import { DATABASE_URL_PROPIETARIO } from '../setup/config'
import { DURACION_ENTRENAMIENTO_MAXIMA_MINUTOS } from '@/lib/duracionEntrenamiento'
import { DORSAL_MAXIMO, DORSAL_MINIMO } from '@/lib/dorsalCamiseta'

// Techdebt #897: los rangos de las tablas núcleo los comprueba también la
// base, aunque una escritura se salte el código. Cada caso escribe con la
// conexión de dueño (sin RLS ni Server Action de por medio) dentro de un
// SAVEPOINT, y toda la transacción acaba en ROLLBACK: no queda ninguna fila.

const pool = new Pool({ connectionString: DATABASE_URL_PROPIETARIO, max: 1 })
afterAll(() => pool.end())

type Filas = { equipo: string; evento: string; sesion: string; partido: string; horario: string; alta: string }

async function crearFilas(client: PoolClient): Promise<Filas> {
  const uno = async (sql: string, valores: unknown[] = []) => (await client.query<{ id: string }>(sql, valores)).rows[0].id
  const equipo = await uno("insert into equipos (nombre) values ('Equipo restricciones 897 ' || gen_random_uuid()) returning id")
  const pabellon = await uno("insert into pabellones (nombre) values ('Pabellón restricciones 897 ' || gen_random_uuid()) returning id")
  const cancha = await uno("insert into canchas (pabellon_id, nombre) values ($1, 'Cancha 897') returning id", [pabellon])
  const evento = await uno(
    "insert into eventos (tipo, equipo_id, cancha_id, fecha_hora, duracion_minutos) values ('entrenamiento', $1, $2, '2026-06-15T10:00:00Z', 90) returning id",
    [equipo, cancha]
  )
  const sesion = await uno('insert into sesiones (evento_id) values ($1) returning id', [evento])
  const eventoPartido = await uno(
    "insert into eventos (tipo, equipo_id, fecha_hora) values ('partido', $1, '2026-06-20T10:00:00Z') returning id",
    [equipo]
  )
  const partido = await uno("insert into partidos (rival, evento_id, es_local) values ('Rival 897', $1, true) returning id", [eventoPartido])
  const horario = await uno(
    "insert into horarios_planificados (equipo_id, cancha_id, dia_semana, hora_inicio, vigente_desde) values ($1, $2, 1, '10:00', '2026-09-01') returning id",
    [equipo, cancha]
  )
  const persona = await uno("insert into personas (nombre_pila, primer_apellido) values ('Restricciones', '897') returning id")
  const alta = await uno('insert into equipo_deportistas (persona_id, equipo_id) values ($1, $2) returning id', [persona, equipo])
  return { equipo, evento, sesion, partido, horario, alta }
}

type Caso = { tabla: string; set: string; fila: keyof Filas; restriccion: string | null }

const MAX = DURACION_ENTRENAMIENTO_MAXIMA_MINUTOS

/** `restriccion: null` = valor válido en el límite, que la base tiene que aceptar. */
const CASOS: Caso[] = [
  { tabla: 'sesiones', set: 'balones_recibidos = -1', fila: 'sesion', restriccion: 'sesiones_balones_no_negativos_check' },
  { tabla: 'sesiones', set: 'balones_perdidos = -1', fila: 'sesion', restriccion: 'sesiones_balones_no_negativos_check' },
  { tabla: 'sesiones', set: 'balones_recibidos = 0, balones_perdidos = 0', fila: 'sesion', restriccion: null },
  { tabla: 'partidos', set: 'balones_entregados = -1', fila: 'partido', restriccion: 'partidos_balones_no_negativos_check' },
  { tabla: 'partidos', set: 'balones_no_devueltos = -1', fila: 'partido', restriccion: 'partidos_balones_no_negativos_check' },
  { tabla: 'partidos', set: 'sets_favor = -1', fila: 'partido', restriccion: 'partidos_sets_no_negativos_check' },
  { tabla: 'partidos', set: 'set5_contra = -1', fila: 'partido', restriccion: 'partidos_sets_no_negativos_check' },
  // Un acta de la federación con un solo lado del marcador se sigue guardando.
  { tabla: 'partidos', set: 'sets_favor = 3, sets_contra = null', fila: 'partido', restriccion: null },
  { tabla: 'eventos', set: 'duracion_minutos = 0', fila: 'evento', restriccion: 'eventos_duracion_minutos_check' },
  { tabla: 'eventos', set: `duracion_minutos = ${MAX + 1}`, fila: 'evento', restriccion: 'eventos_duracion_minutos_check' },
  { tabla: 'eventos', set: `duracion_minutos = ${MAX}`, fila: 'evento', restriccion: null },
  { tabla: 'eventos', set: 'duracion_minutos = null', fila: 'evento', restriccion: null },
  { tabla: 'horarios_planificados', set: 'duracion_minutos = 0', fila: 'horario', restriccion: 'horarios_planificados_duracion_minutos_check' },
  { tabla: 'horarios_planificados', set: `duracion_minutos = ${MAX + 1}`, fila: 'horario', restriccion: 'horarios_planificados_duracion_minutos_check' },
  { tabla: 'horarios_planificados', set: "vigente_hasta = '2026-08-31'", fila: 'horario', restriccion: 'horarios_planificados_vigencia_check' },
  { tabla: 'horarios_planificados', set: "vigente_hasta = '2026-09-01'", fila: 'horario', restriccion: null },
  { tabla: 'equipo_deportistas', set: `dorsal_camiseta = ${DORSAL_MINIMO - 1}`, fila: 'alta', restriccion: 'equipo_deportistas_dorsal_camiseta_check' },
  { tabla: 'equipo_deportistas', set: `dorsal_camiseta = ${DORSAL_MAXIMO + 1}`, fila: 'alta', restriccion: 'equipo_deportistas_dorsal_camiseta_check' },
  { tabla: 'equipo_deportistas', set: `dorsal_camiseta = ${DORSAL_MAXIMO}`, fila: 'alta', restriccion: null },
]

/** Restricción que rechaza cada caso (`null` si lo acepta), en una transacción que se deshace. */
async function resultados(): Promise<(string | null)[]> {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const filas = await crearFilas(client)
    const salida: (string | null)[] = []
    for (const caso of CASOS) {
      await client.query('SAVEPOINT caso')
      try {
        await client.query(`update ${caso.tabla} set ${caso.set} where id = $1`, [filas[caso.fila]])
        salida.push(null)
      } catch (error) {
        const { code, constraint } = error as { code?: string; constraint?: string }
        salida.push(code === '23514' ? (constraint ?? 'sin nombre') : `error ${code}`)
      }
      await client.query('ROLLBACK TO SAVEPOINT caso')
    }
    return salida
  } finally {
    await client.query('ROLLBACK')
    client.release()
  }
}

describe('restricciones de integridad de las tablas núcleo', () => {
  it('la base rechaza los valores fuera de rango y acepta los límites', async () => {
    const obtenido = await resultados()
    const esperado = CASOS.map((c) => c.restriccion)
    expect(CASOS.map((c, i) => `${c.tabla}: ${c.set} → ${obtenido[i]}`)).toEqual(
      CASOS.map((c, i) => `${c.tabla}: ${c.set} → ${esperado[i]}`)
    )
  })
})
