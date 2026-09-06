import { randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { describe, it, expect } from 'vitest'
import { admin, USUARIOS_PRUEBA } from '../setup/seedUsuarios'
import { clienteComo } from '../setup/clienteComo'
import { SUPABASE_LOCAL_URL, SUPABASE_LOCAL_ANON_KEY } from '../setup/config'

// Regresión de la techdebt #150: 6 policies usan auth.role() = 'authenticated'
// en vez de auth.uid() — 5 de lectura ("Lectura para autenticados" en
// canchas/equipos/pabellones/horarios_recurrentes/horarios_ocurrencias_canceladas)
// más la de inserción de incidencias generales. El equivalente propuesto,
// app_current_user_id() IS NOT NULL, debe seguir distinguiendo anónimo
// (auth.uid() NULL, app.current_user_id sin fijar) de autenticado.

const PABELLON_SEED_ID = '00000000-0000-0000-0000-000000000001'
const CANCHA_SEED_ID = '00000000-0000-0000-0000-000000000002'

function clienteAnonimo() {
  return createClient(SUPABASE_LOCAL_URL, SUPABASE_LOCAL_ANON_KEY)
}

async function idDe(usuario: keyof typeof USUARIOS_PRUEBA): Promise<string> {
  const { email } = USUARIOS_PRUEBA[usuario]
  const { data, error } = await admin.from('perfiles').select('id').eq('email', email).single()
  if (error || !data) {
    throw new Error(`No se encontró el perfil de prueba "${usuario}" (${email}): ${error?.message}`)
  }
  return data.id as string
}

describe('policy "Lectura para autenticados"', () => {
  it('canchas: autenticado ve la fila, anónimo no ve ninguna', async () => {
    const autenticado = await clienteComo('entrenadorAjeno')
    const { data: dataAuth, error: errorAuth } = await autenticado
      .from('canchas')
      .select('id')
      .eq('id', CANCHA_SEED_ID)
    expect(errorAuth).toBeNull()
    expect(dataAuth).toHaveLength(1)

    const { data: dataAnon, error: errorAnon } = await clienteAnonimo()
      .from('canchas')
      .select('id')
      .eq('id', CANCHA_SEED_ID)
    expect(errorAnon).toBeNull()
    expect(dataAnon).toHaveLength(0)
  })

  it('pabellones: autenticado ve la fila, anónimo no ve ninguna', async () => {
    const autenticado = await clienteComo('entrenadorAjeno')
    const { data: dataAuth, error: errorAuth } = await autenticado
      .from('pabellones')
      .select('id')
      .eq('id', PABELLON_SEED_ID)
    expect(errorAuth).toBeNull()
    expect(dataAuth).toHaveLength(1)

    const { data: dataAnon, error: errorAnon } = await clienteAnonimo()
      .from('pabellones')
      .select('id')
      .eq('id', PABELLON_SEED_ID)
    expect(errorAnon).toBeNull()
    expect(dataAnon).toHaveLength(0)
  })

  it('equipos: autenticado ve la fila, anónimo no ve ninguna', async () => {
    const id = randomUUID()
    const { error: errorInsert } = await admin.from('equipos').insert({ id, nombre: `Equipo de prueba ${id}` })
    expect(errorInsert).toBeNull()

    const autenticado = await clienteComo('entrenadorAjeno')
    const { data: dataAuth, error: errorAuth } = await autenticado.from('equipos').select('id').eq('id', id)
    expect(errorAuth).toBeNull()
    expect(dataAuth).toHaveLength(1)

    const { data: dataAnon, error: errorAnon } = await clienteAnonimo().from('equipos').select('id').eq('id', id)
    expect(errorAnon).toBeNull()
    expect(dataAnon).toHaveLength(0)
  })

  it('horarios_recurrentes: autenticado ve la fila, anónimo no ve ninguna', async () => {
    const equipoId = randomUUID()
    await admin.from('equipos').insert({ id: equipoId, nombre: `Equipo de prueba ${equipoId}` })

    const horarioId = randomUUID()
    const { error: errorInsert } = await admin.from('horarios_recurrentes').insert({
      id: horarioId,
      equipo_id: equipoId,
      cancha_id: CANCHA_SEED_ID,
      dia_semana: 2,
      hora_inicio: '11:00',
      duracion_minutos: 90,
    })
    expect(errorInsert).toBeNull()

    const autenticado = await clienteComo('entrenadorAjeno')
    const { data: dataAuth, error: errorAuth } = await autenticado
      .from('horarios_recurrentes')
      .select('id')
      .eq('id', horarioId)
    expect(errorAuth).toBeNull()
    expect(dataAuth).toHaveLength(1)

    const { data: dataAnon, error: errorAnon } = await clienteAnonimo()
      .from('horarios_recurrentes')
      .select('id')
      .eq('id', horarioId)
    expect(errorAnon).toBeNull()
    expect(dataAnon).toHaveLength(0)
  })

  it('horarios_ocurrencias_canceladas: autenticado ve la fila, anónimo no ve ninguna', async () => {
    const equipoId = randomUUID()
    await admin.from('equipos').insert({ id: equipoId, nombre: `Equipo de prueba ${equipoId}` })

    const horarioId = randomUUID()
    await admin.from('horarios_recurrentes').insert({
      id: horarioId,
      equipo_id: equipoId,
      cancha_id: CANCHA_SEED_ID,
      dia_semana: 3,
      hora_inicio: '12:00',
      duracion_minutos: 90,
    })

    const fecha = '2026-12-31'
    const { error: errorInsert } = await admin.from('horarios_ocurrencias_canceladas').insert({
      horario_recurrente_id: horarioId,
      fecha,
      motivo: 'otros',
    })
    expect(errorInsert).toBeNull()

    const autenticado = await clienteComo('entrenadorAjeno')
    const { data: dataAuth, error: errorAuth } = await autenticado
      .from('horarios_ocurrencias_canceladas')
      .select('horario_recurrente_id')
      .eq('horario_recurrente_id', horarioId)
    expect(errorAuth).toBeNull()
    expect(dataAuth).toHaveLength(1)

    const { data: dataAnon, error: errorAnon } = await clienteAnonimo()
      .from('horarios_ocurrencias_canceladas')
      .select('horario_recurrente_id')
      .eq('horario_recurrente_id', horarioId)
    expect(errorAnon).toBeNull()
    expect(dataAnon).toHaveLength(0)
  })
})

describe('policy "Cualquier autenticado puede reportar una incidencia" (auth.role())', () => {
  it('un usuario anónimo no puede insertar una incidencia general', async () => {
    const { error } = await clienteAnonimo().from('incidencias').insert({
      pabellon_id: PABELLON_SEED_ID,
      tipo: 'otra',
      descripcion: 'Incidencia anónima de prueba',
      estado: 'abierta',
    })
    expect(error).not.toBeNull()
  })

  it('un usuario autenticado sí puede insertar una incidencia general propia', async () => {
    const ajenoId = await idDe('entrenadorAjeno')
    const cliente = await clienteComo('entrenadorAjeno')
    const { error } = await cliente.from('incidencias').insert({
      pabellon_id: PABELLON_SEED_ID,
      tipo: 'otra',
      descripcion: 'Incidencia autenticada de prueba',
      estado: 'abierta',
      reportado_por: ajenoId,
    })
    expect(error).toBeNull()
  })
})
