import { randomUUID } from 'node:crypto'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { describe, it, expect, afterAll } from 'vitest'
import { admin, borrarUsuarioDePrueba, USUARIOS_PRUEBA } from '../setup/seedUsuarios'
import { SUPABASE_LOCAL_URL, SUPABASE_LOCAL_ANON_KEY } from '../setup/config'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

// Regresión de la techdebt #157 (cierre de la #119): estas policies usan
// app_current_user_id() IS NOT NULL (antes auth.role() = 'authenticated',
// techdebt #150) para distinguir autenticado de anónimo. Mientras
// app_current_user_id() cayera a auth.uid(), un cliente autenticado vía
// PostgREST sí tenía identidad y veía las filas — ese era el comportamiento
// que este fichero comprobaba antes de retirar el fallback.
//
// Ahora que se ha retirado (app_current_user_id() nunca cae a auth.uid()) y
// que ningún llamador de la app sigue leyendo estas tablas vía PostgREST
// (todo pasa por lib/db/, que fija app.current_user_id explícitamente —
// techdebt #171/#173), el invariante correcto es el contrario: un cliente
// PostgREST deja de tener identidad SIEMPRE, esté autenticado o no. Este
// test documenta y protege ese cambio de contrato — si alguna de estas
// aserciones empezara a fallar (un autenticado volviendo a ver filas),
// significaría que el fallback ha vuelto o que algo sigue leyendo estas
// tablas vía PostgREST asumiendo que RLS todavía filtra por usuario.

const PABELLON_SEED_ID = '00000000-0000-0000-0000-000000000001'
const CANCHA_SEED_ID = '00000000-0000-0000-0000-000000000002'

function clienteAnonimo() {
  return createClient(SUPABASE_LOCAL_URL, SUPABASE_LOCAL_ANON_KEY)
}

// Estas policies se comprueban vía un JWT real de Supabase Auth, no vía la
// sesión propia de la app (sesiones_autenticacion, issue #177/#178) — lo
// único que importa es que PostgREST vea "alguien autenticado" (auth.role()
// = 'authenticated'), sin que ese alguien tenga que ser uno de los usuarios
// de prueba de la app (USUARIOS_PRUEBA, que desde la 120.2 ya no tienen
// cuenta en Supabase Auth). Se crea un usuario Auth desechable propio de
// este fichero, memoizado para no crear uno nuevo por cada `it`.
let clienteAutenticadoAjenoPromesa: Promise<SupabaseClient> | null = null
let idUsuarioAdHoc: string | null = null

const limpieza = registroDeLimpieza()

function clienteAutenticadoAjeno(): Promise<SupabaseClient> {
  if (!clienteAutenticadoAjenoPromesa) {
    clienteAutenticadoAjenoPromesa = (async () => {
      const email = `postgrest-${randomUUID()}@test.local`
      const password = 'Test1234!'
      const { data, error: errorCrear } = await admin.auth.admin.createUser({ email, password, email_confirm: true })
      if (errorCrear || !data.user) throw new Error(`No se pudo crear el usuario ad-hoc de PostgREST: ${errorCrear?.message}`)
      idUsuarioAdHoc = data.user.id

      const cliente = createClient(SUPABASE_LOCAL_URL, SUPABASE_LOCAL_ANON_KEY)
      const { error: errorLogin } = await cliente.auth.signInWithPassword({ email, password })
      if (errorLogin) throw new Error(`No se pudo iniciar sesión con el usuario ad-hoc de PostgREST: ${errorLogin.message}`)

      return cliente
    })()
  }
  return clienteAutenticadoAjenoPromesa
}

afterAll(async () => {
  if (idUsuarioAdHoc) await borrarUsuarioDePrueba(idUsuarioAdHoc)
  await limpieza.limpiar()
})

async function idDe(usuario: keyof typeof USUARIOS_PRUEBA): Promise<string> {
  const { email } = USUARIOS_PRUEBA[usuario]
  const { data, error } = await admin.from('usuarios').select('id').eq('email', email).single()
  if (error || !data) {
    throw new Error(`No se encontró el perfil de prueba "${usuario}" (${email}): ${error?.message}`)
  }
  return data.id as string
}

describe('policy "Lectura para autenticados" — vía PostgREST, sin fallback', () => {
  it('canchas: ni autenticado ni anónimo ven la fila', async () => {
    const autenticado = await clienteAutenticadoAjeno()
    const { data: dataAuth, error: errorAuth } = await autenticado
      .from('canchas')
      .select('id')
      .eq('id', CANCHA_SEED_ID)
    expect(errorAuth).toBeNull()
    expect(dataAuth).toHaveLength(0)

    const { data: dataAnon, error: errorAnon } = await clienteAnonimo()
      .from('canchas')
      .select('id')
      .eq('id', CANCHA_SEED_ID)
    expect(errorAnon).toBeNull()
    expect(dataAnon).toHaveLength(0)
  })

  it('pabellones: ni autenticado ni anónimo ven la fila', async () => {
    const autenticado = await clienteAutenticadoAjeno()
    const { data: dataAuth, error: errorAuth } = await autenticado
      .from('pabellones')
      .select('id')
      .eq('id', PABELLON_SEED_ID)
    expect(errorAuth).toBeNull()
    expect(dataAuth).toHaveLength(0)

    const { data: dataAnon, error: errorAnon } = await clienteAnonimo()
      .from('pabellones')
      .select('id')
      .eq('id', PABELLON_SEED_ID)
    expect(errorAnon).toBeNull()
    expect(dataAnon).toHaveLength(0)
  })

  it('equipos: ni autenticado ni anónimo ven la fila', async () => {
    const id = randomUUID()
    const { error: errorInsert } = await admin.from('equipos').insert({ id, nombre: `Equipo de prueba ${id}` })
    expect(errorInsert).toBeNull()
    limpieza.equipo(id)

    const autenticado = await clienteAutenticadoAjeno()
    const { data: dataAuth, error: errorAuth } = await autenticado.from('equipos').select('id').eq('id', id)
    expect(errorAuth).toBeNull()
    expect(dataAuth).toHaveLength(0)

    const { data: dataAnon, error: errorAnon } = await clienteAnonimo().from('equipos').select('id').eq('id', id)
    expect(errorAnon).toBeNull()
    expect(dataAnon).toHaveLength(0)
  })

  it('horarios_planificados: ni autenticado ni anónimo ven la fila', async () => {
    const equipoId = randomUUID()
    await admin.from('equipos').insert({ id: equipoId, nombre: `Equipo de prueba ${equipoId}` })
    limpieza.equipo(equipoId)

    const horarioId = randomUUID()
    const { error: errorInsert } = await admin.from('horarios_planificados').insert({
      id: horarioId,
      equipo_id: equipoId,
      cancha_id: CANCHA_SEED_ID,
      dia_semana: 2,
      hora_inicio: '11:00',
      duracion_minutos: 90,
    })
    expect(errorInsert).toBeNull()

    const autenticado = await clienteAutenticadoAjeno()
    const { data: dataAuth, error: errorAuth } = await autenticado
      .from('horarios_planificados')
      .select('id')
      .eq('id', horarioId)
    expect(errorAuth).toBeNull()
    expect(dataAuth).toHaveLength(0)

    const { data: dataAnon, error: errorAnon } = await clienteAnonimo()
      .from('horarios_planificados')
      .select('id')
      .eq('id', horarioId)
    expect(errorAnon).toBeNull()
    expect(dataAnon).toHaveLength(0)
  })

  it('horarios_ocurrencias_canceladas: ni autenticado ni anónimo ven la fila', async () => {
    const equipoId = randomUUID()
    await admin.from('equipos').insert({ id: equipoId, nombre: `Equipo de prueba ${equipoId}` })
    limpieza.equipo(equipoId)

    const horarioId = randomUUID()
    await admin.from('horarios_planificados').insert({
      id: horarioId,
      equipo_id: equipoId,
      cancha_id: CANCHA_SEED_ID,
      dia_semana: 3,
      hora_inicio: '12:00',
      duracion_minutos: 90,
    })

    const fecha = '2026-12-31'
    const { error: errorInsert } = await admin.from('horarios_ocurrencias_canceladas').insert({
      horario_planificado_id: horarioId,
      fecha,
      motivo: 'otros',
    })
    expect(errorInsert).toBeNull()

    const autenticado = await clienteAutenticadoAjeno()
    const { data: dataAuth, error: errorAuth } = await autenticado
      .from('horarios_ocurrencias_canceladas')
      .select('horario_planificado_id')
      .eq('horario_planificado_id', horarioId)
    expect(errorAuth).toBeNull()
    expect(dataAuth).toHaveLength(0)

    const { data: dataAnon, error: errorAnon } = await clienteAnonimo()
      .from('horarios_ocurrencias_canceladas')
      .select('horario_planificado_id')
      .eq('horario_planificado_id', horarioId)
    expect(errorAnon).toBeNull()
    expect(dataAnon).toHaveLength(0)
  })
})

describe('RLS en pgmigrations (issue #306) — sin policies, ni autenticado ni anónimo ven filas', () => {
  it('pgmigrations: ni autenticado ni anónimo ven ninguna fila', async () => {
    const autenticado = await clienteAutenticadoAjeno()
    const { data: dataAuth, error: errorAuth } = await autenticado.from('pgmigrations').select('name')
    expect(errorAuth).toBeNull()
    expect(dataAuth).toHaveLength(0)

    const { data: dataAnon, error: errorAnon } = await clienteAnonimo().from('pgmigrations').select('name')
    expect(errorAnon).toBeNull()
    expect(dataAnon).toHaveLength(0)
  })
})

describe('policy "Cualquier autenticado puede reportar una incidencia" — vía PostgREST, sin fallback', () => {
  it('un usuario anónimo no puede insertar una incidencia general', async () => {
    const { error } = await clienteAnonimo().from('incidencias').insert({
      pabellon_id: PABELLON_SEED_ID,
      tipo: 'otra',
      descripcion: 'Incidencia anónima de prueba',
      estado: 'abierta',
    })
    expect(error).not.toBeNull()
  })

  it('un usuario autenticado tampoco puede insertar una incidencia general vía PostgREST', async () => {
    const ajenoId = await idDe('entrenadorAjeno')
    const cliente = await clienteAutenticadoAjeno()
    const { error } = await cliente.from('incidencias').insert({
      pabellon_id: PABELLON_SEED_ID,
      tipo: 'otra',
      descripcion: 'Incidencia autenticada de prueba',
      estado: 'abierta',
      reportado_por: ajenoId,
    })
    expect(error).not.toBeNull()
  })
})
