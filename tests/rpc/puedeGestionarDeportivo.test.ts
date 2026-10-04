import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import type { PoolClient } from 'pg'
import { admin, USUARIOS_PRUEBA } from '../setup/seedUsuarios'
import { ejecutarComo } from '../setup/ejecutarComo'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

// Feature #603: puede_gestionar_deportivo() (admin o director técnico)
// sustituye a es_admin() en las funciones SECURITY DEFINER que usan las
// pantallas deportivas de Administración. Aquí, la función y una muestra de
// esas funciones (una de lectura y una de escritura); el resto de su
// comportamiento lo cubren sus propios tests, que no cambian.

// Cancha fija creada por supabase/seed.sql (no se prueban solapes aquí).
const CANCHA_SEED_ID = '00000000-0000-0000-0000-000000000002'

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

async function idDe(usuario: keyof typeof USUARIOS_PRUEBA): Promise<string> {
  const { email } = USUARIOS_PRUEBA[usuario]
  const { data, error } = await admin.from('usuarios').select('id').eq('email', email).single()
  if (error || !data) throw new Error(`No se encontró el perfil de prueba "${usuario}" (${email}): ${error?.message}`)
  return data.id as string
}

async function crearSesionDePrueba(entrenadorId: string): Promise<string> {
  const equipoId = randomUUID()
  const { error: errorEquipo } = await admin.from('equipos').insert({ id: equipoId, nombre: `Equipo de prueba ${equipoId}` })
  if (errorEquipo) throw errorEquipo
  limpieza.equipo(equipoId)

  const { data: evento, error: errorEvento } = await admin
    .from('eventos')
    .insert({ tipo: 'entrenamiento', equipo_id: equipoId, cancha_id: CANCHA_SEED_ID, fecha_hora: new Date().toISOString(), duracion_minutos: 90 })
    .select('id')
    .single()
  if (errorEvento || !evento) throw errorEvento ?? new Error('No se pudo crear el evento de prueba')

  const id = randomUUID()
  const { error } = await admin.from('sesiones').insert({
    id,
    evento_id: evento.id,
    entrenador_asignado_id: entrenadorId,
    entrenador_real_id: entrenadorId,
    estado: 'pendiente',
  })
  if (error) throw error
  return id
}

describe('puede_gestionar_deportivo', () => {
  it.each([
    ['admin', true],
    ['directorTecnico', true],
    ['secretaria', false],
    ['entrenadorPrincipal', false],
  ] as const)('%s → %s', async (usuario, esperado) => {
    const { data, error } = await ejecutarComo(await idDe(usuario), async (client) => {
      const { rows } = await client.query<{ puede: boolean }>('select puede_gestionar_deportivo() as puede')
      return rows[0].puede
    })
    expect(error).toBeNull()
    expect(data).toBe(esperado)
  })
})

describe('funciones deportivas con el director técnico', () => {
  it('estadisticas_entrenadores: el director técnico la consulta; un entrenador no', async () => {
    const consulta = (client: PoolClient) =>
      client.query("select * from estadisticas_entrenadores('2030-01-01', '2030-01-07')")

    expect((await ejecutarComo(await idDe('directorTecnico'), consulta)).error).toBeNull()
    expect((await ejecutarComo(await idDe('entrenadorPrincipal'), consulta)).error).not.toBeNull()
  })

  it('reasignar_sesion: el director técnico reasigna una sesión de cualquier equipo', async () => {
    const ajenoId = await idDe('entrenadorAjeno')
    const principalId = await idDe('entrenadorPrincipal')
    const sesionId = await crearSesionDePrueba(ajenoId)

    const { error } = await ejecutarComo(await idDe('directorTecnico'), (client) =>
      client.query('select reasignar_sesion($1, $2)', [sesionId, principalId])
    )
    expect(error).toBeNull()

    const { data: sesion } = await admin.from('sesiones').select('entrenador_real_id').eq('id', sesionId).single()
    expect(sesion?.entrenador_real_id).toBe(principalId)
  })

  it('reasignar_sesion: una secretaria no puede', async () => {
    const ajenoId = await idDe('entrenadorAjeno')
    const sesionId = await crearSesionDePrueba(ajenoId)

    const { error } = await ejecutarComo(await idDe('secretaria'), (client) =>
      client.query('select reasignar_sesion($1, $2)', [sesionId, ajenoId])
    )
    expect(error).not.toBeNull()
  })
})
