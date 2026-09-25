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

describe('policy "Sin acceso vía PostgREST" (issue #309) — deny-all explícito, ni autenticado ni anónimo ven filas', () => {
  it('historial_cierres_automaticos: ni autenticado ni anónimo ven ninguna fila', async () => {
    const autenticado = await clienteAutenticadoAjeno()
    const { data: dataAuth, error: errorAuth } = await autenticado
      .from('historial_cierres_automaticos')
      .select('id')
    expect(errorAuth).toBeNull()
    expect(dataAuth).toHaveLength(0)

    const { data: dataAnon, error: errorAnon } = await clienteAnonimo()
      .from('historial_cierres_automaticos')
      .select('id')
    expect(errorAnon).toBeNull()
    expect(dataAnon).toHaveLength(0)
  })

  it('sesiones_autenticacion: ni autenticado ni anónimo ven ninguna fila', async () => {
    const autenticado = await clienteAutenticadoAjeno()
    const { data: dataAuth, error: errorAuth } = await autenticado
      .from('sesiones_autenticacion')
      .select('token_hash')
    expect(errorAuth).toBeNull()
    expect(dataAuth).toHaveLength(0)

    const { data: dataAnon, error: errorAnon } = await clienteAnonimo()
      .from('sesiones_autenticacion')
      .select('token_hash')
    expect(errorAnon).toBeNull()
    expect(dataAnon).toHaveLength(0)
  })

  it('tokens_credencial: ni autenticado ni anónimo ven ninguna fila', async () => {
    const autenticado = await clienteAutenticadoAjeno()
    const { data: dataAuth, error: errorAuth } = await autenticado.from('tokens_credencial').select('id')
    expect(errorAuth).toBeNull()
    expect(dataAuth).toHaveLength(0)

    const { data: dataAnon, error: errorAnon } = await clienteAnonimo().from('tokens_credencial').select('id')
    expect(errorAnon).toBeNull()
    expect(dataAnon).toHaveLength(0)
  })

  // Issue #357: las 5 tablas del modelo de datos de Competiciones nacen sin
  // ningún consumidor todavía (ni admin #359 ni Entrenador/Deportista/Familia
  // #363 existen aún) — mismo criterio deny-all que el resto de este bloque.
  // proveedores_competicion ya trae sembrada la fila 'manual' en la propia
  // migración, así que no hace falta insertarla aquí.
  it('proveedores_competicion: ni autenticado ni anónimo ven ninguna fila', async () => {
    const autenticado = await clienteAutenticadoAjeno()
    const { data: dataAuth, error: errorAuth } = await autenticado
      .from('proveedores_competicion')
      .select('id')
      .eq('code', 'manual')
    expect(errorAuth).toBeNull()
    expect(dataAuth).toHaveLength(0)

    const { data: dataAnon, error: errorAnon } = await clienteAnonimo()
      .from('proveedores_competicion')
      .select('id')
      .eq('code', 'manual')
    expect(errorAnon).toBeNull()
    expect(dataAnon).toHaveLength(0)
  })

  it('competiciones: ni autenticado ni anónimo ven ninguna fila', async () => {
    const equipoId = randomUUID()
    await admin.from('equipos').insert({ id: equipoId, nombre: `Equipo de prueba ${equipoId}` })
    limpieza.equipo(equipoId)

    const { data: proveedor } = await admin
      .from('proveedores_competicion')
      .select('id')
      .eq('code', 'manual')
      .single()

    const competicionId = randomUUID()
    const { error: errorInsert } = await admin.from('competiciones').insert({
      id: competicionId,
      equipo_id: equipoId,
      proveedor_id: proveedor!.id,
      external_id: `ext-${competicionId}`,
    })
    expect(errorInsert).toBeNull()

    const autenticado = await clienteAutenticadoAjeno()
    const { data: dataAuth, error: errorAuth } = await autenticado
      .from('competiciones')
      .select('id')
      .eq('id', competicionId)
    expect(errorAuth).toBeNull()
    expect(dataAuth).toHaveLength(0)

    const { data: dataAnon, error: errorAnon } = await clienteAnonimo()
      .from('competiciones')
      .select('id')
      .eq('id', competicionId)
    expect(errorAnon).toBeNull()
    expect(dataAnon).toHaveLength(0)
  })

  it('catalogo_competiciones_proveedor: ni autenticado ni anónimo ven ninguna fila', async () => {
    const { data: proveedor } = await admin
      .from('proveedores_competicion')
      .select('id')
      .eq('code', 'manual')
      .single()

    const catalogoId = randomUUID()
    const { error: errorInsert } = await admin.from('catalogo_competiciones_proveedor').insert({
      id: catalogoId,
      proveedor_id: proveedor!.id,
      external_id: `ext-${catalogoId}`,
      temporada_externa: '2025-2026',
    })
    expect(errorInsert).toBeNull()

    const autenticado = await clienteAutenticadoAjeno()
    const { data: dataAuth, error: errorAuth } = await autenticado
      .from('catalogo_competiciones_proveedor')
      .select('id')
      .eq('id', catalogoId)
    expect(errorAuth).toBeNull()
    expect(dataAuth).toHaveLength(0)

    const { data: dataAnon, error: errorAnon } = await clienteAnonimo()
      .from('catalogo_competiciones_proveedor')
      .select('id')
      .eq('id', catalogoId)
    expect(errorAnon).toBeNull()
    expect(dataAnon).toHaveLength(0)

    // No cuelga de equipos/competiciones (nada la arrastraría en cascada al
    // limpiar), así que se borra explícitamente aquí.
    await admin.from('catalogo_competiciones_proveedor').delete().eq('id', catalogoId)
  })

  it('clasificaciones: ni autenticado ni anónimo ven ninguna fila', async () => {
    const equipoId = randomUUID()
    await admin.from('equipos').insert({ id: equipoId, nombre: `Equipo de prueba ${equipoId}` })
    limpieza.equipo(equipoId)

    const { data: proveedor } = await admin
      .from('proveedores_competicion')
      .select('id')
      .eq('code', 'manual')
      .single()

    const competicionId = randomUUID()
    await admin.from('competiciones').insert({
      id: competicionId,
      equipo_id: equipoId,
      proveedor_id: proveedor!.id,
      external_id: `ext-${competicionId}`,
    })

    const clasificacionId = randomUUID()
    const { error: errorInsert } = await admin.from('clasificaciones').insert({
      id: clasificacionId,
      competicion_id: competicionId,
      equipo_nombre: 'Rival de prueba',
    })
    expect(errorInsert).toBeNull()

    const autenticado = await clienteAutenticadoAjeno()
    const { data: dataAuth, error: errorAuth } = await autenticado
      .from('clasificaciones')
      .select('id')
      .eq('id', clasificacionId)
    expect(errorAuth).toBeNull()
    expect(dataAuth).toHaveLength(0)

    const { data: dataAnon, error: errorAnon } = await clienteAnonimo()
      .from('clasificaciones')
      .select('id')
      .eq('id', clasificacionId)
    expect(errorAnon).toBeNull()
    expect(dataAnon).toHaveLength(0)
  })

  it('historial_sincronizaciones_competicion: ni autenticado ni anónimo ven ninguna fila', async () => {
    const equipoId = randomUUID()
    await admin.from('equipos').insert({ id: equipoId, nombre: `Equipo de prueba ${equipoId}` })
    limpieza.equipo(equipoId)

    const { data: proveedor } = await admin
      .from('proveedores_competicion')
      .select('id')
      .eq('code', 'manual')
      .single()

    const competicionId = randomUUID()
    await admin.from('competiciones').insert({
      id: competicionId,
      equipo_id: equipoId,
      proveedor_id: proveedor!.id,
      external_id: `ext-${competicionId}`,
    })

    const historialId = randomUUID()
    const { error: errorInsert } = await admin.from('historial_sincronizaciones_competicion').insert({
      id: historialId,
      competicion_id: competicionId,
      proveedor_id: proveedor!.id,
      resultado: 'exito',
    })
    expect(errorInsert).toBeNull()

    const autenticado = await clienteAutenticadoAjeno()
    const { data: dataAuth, error: errorAuth } = await autenticado
      .from('historial_sincronizaciones_competicion')
      .select('id')
      .eq('id', historialId)
    expect(errorAuth).toBeNull()
    expect(dataAuth).toHaveLength(0)

    const { data: dataAnon, error: errorAnon } = await clienteAnonimo()
      .from('historial_sincronizaciones_competicion')
      .select('id')
      .eq('id', historialId)
    expect(errorAnon).toBeNull()
    expect(dataAnon).toHaveLength(0)
  })
})

describe('GRANT EXECUTE en funciones RPC internas (issue #308, avisos Supabase)', () => {
  // club_unico_id no se llama por `.rpc()` en ningún sitio ni aparece en
  // ninguna expresión USING/WITH CHECK de una policy de RLS (solo como
  // DEFAULT de columna, evaluado por lib/db/, dueño de las tablas) — la
  // migración 1789572393799_revocar-execute-rpc-funciones-internas +
  // 1789578073310_revocar-execute-public-funciones-security-definer le
  // revocan EXECUTE de anon/authenticated/PUBLIC sin ningún efecto
  // colateral. Si vuelve a ser alcanzable, es que algo ha reabierto la
  // superficie que cerró la issue #308.
  it('club_unico_id: ni autenticado ni anónimo pueden invocarla vía PostgREST', async () => {
    const { error: errorAnon } = await clienteAnonimo().rpc('club_unico_id')
    expect(errorAnon).not.toBeNull()

    const autenticado = await clienteAutenticadoAjeno()
    const { error: errorAuth } = await autenticado.rpc('club_unico_id')
    expect(errorAuth).not.toBeNull()
  })

  // entrenadores_activos, nombres_usuarios, cuadrante_entrenamientos_puntuales,
  // sesion_sigue_en_conflicto, comprobar_conflicto_horario y
  // balones_disponibles_cancha ya NO se llaman vía `.rpc()` desde ningún
  // sitio (techdebt #413 las migró a `pg` directo) — quedan en la misma
  // situación que club_unico_id: ni anónimo ni autenticado deben poder
  // invocarlas. Si alguna de estas aserciones empezara a fallar (anónimo
  // volviendo a poder invocarla), significaría que se ha reabierto la
  // superficie de PostgREST que cerró la #413 sin que el código de
  // aplicación la use.
  it('entrenadores_activos: ni anónimo ni autenticado pueden invocarla ya', async () => {
    const { error: errorAnon } = await clienteAnonimo().rpc('entrenadores_activos')
    expect(errorAnon).not.toBeNull()

    const autenticado = await clienteAutenticadoAjeno()
    const { error: errorAuth } = await autenticado.rpc('entrenadores_activos')
    expect(errorAuth).not.toBeNull()
  })

  it('nombres_usuarios: ni anónimo ni autenticado pueden invocarla ya', async () => {
    const { error: errorAnon } = await clienteAnonimo().rpc('nombres_usuarios', { p_ids: [randomUUID()] })
    expect(errorAnon).not.toBeNull()

    const autenticado = await clienteAutenticadoAjeno()
    const { error: errorAuth } = await autenticado.rpc('nombres_usuarios', { p_ids: [randomUUID()] })
    expect(errorAuth).not.toBeNull()
  })

  it('cuadrante_entrenamientos_puntuales: ni anónimo ni autenticado pueden invocarla ya', async () => {
    const { error: errorAnon } = await clienteAnonimo().rpc('cuadrante_entrenamientos_puntuales', {
      p_desde: '2026-01-01',
      p_hasta: '2026-01-07',
    })
    expect(errorAnon).not.toBeNull()

    const autenticado = await clienteAutenticadoAjeno()
    const { error: errorAuth } = await autenticado.rpc('cuadrante_entrenamientos_puntuales', {
      p_desde: '2026-01-01',
      p_hasta: '2026-01-07',
    })
    expect(errorAuth).not.toBeNull()
  })

  it('sesion_sigue_en_conflicto: ni anónimo ni autenticado pueden invocarla ya', async () => {
    const { error: errorAnon } = await clienteAnonimo().rpc('sesion_sigue_en_conflicto', { p_sesion_id: randomUUID() })
    expect(errorAnon).not.toBeNull()

    const autenticado = await clienteAutenticadoAjeno()
    const { error: errorAuth } = await autenticado.rpc('sesion_sigue_en_conflicto', { p_sesion_id: randomUUID() })
    expect(errorAuth).not.toBeNull()
  })

  it('comprobar_conflicto_horario: ni anónimo ni autenticado pueden invocarla ya', async () => {
    const { error: errorAnon } = await clienteAnonimo().rpc('comprobar_conflicto_horario', {
      p_cancha_id: CANCHA_SEED_ID,
      p_fecha_hora: '2026-01-01T10:00:00+01:00',
    })
    expect(errorAnon).not.toBeNull()

    const autenticado = await clienteAutenticadoAjeno()
    const { error: errorAuth } = await autenticado.rpc('comprobar_conflicto_horario', {
      p_cancha_id: CANCHA_SEED_ID,
      p_fecha_hora: '2026-01-01T10:00:00+01:00',
    })
    expect(errorAuth).not.toBeNull()
  })

  it('balones_disponibles_cancha: ni anónimo ni autenticado pueden invocarla ya', async () => {
    const { error: errorAnon } = await clienteAnonimo().rpc('balones_disponibles_cancha', { p_cancha_id: CANCHA_SEED_ID })
    expect(errorAnon).not.toBeNull()

    const autenticado = await clienteAutenticadoAjeno()
    const { error: errorAuth } = await autenticado.rpc('balones_disponibles_cancha', { p_cancha_id: CANCHA_SEED_ID })
    expect(errorAuth).not.toBeNull()
  })

  // es_admin no se llama vía `.rpc()`, pero SÍ dentro de expresiones
  // USING/WITH CHECK de 16 policies de RLS (docs/schema.sql) — Postgres
  // evalúa esas expresiones con el rol que hace la consulta, así que
  // anon/authenticated necesitan EXECUTE para que la policy pueda
  // evaluarse (aunque el resultado siempre sea "false" para ellos, sin
  // identidad propia). Revocarla rompía el contrato de este fichero
  // (0 filas, nunca un error 42501) — ver
  // 1789578346840_restaurar-execute-funciones-usadas-en-rls. Queda como
  // riesgo aceptado a propósito en el linter de Supabase, no un olvido.
  it('es_admin: sigue siendo invocable por anónimo y autenticado (lo exige RLS)', async () => {
    const { error: errorAnon } = await clienteAnonimo().rpc('es_admin')
    expect(errorAnon).toBeNull()

    const autenticado = await clienteAutenticadoAjeno()
    const { error: errorAuth } = await autenticado.rpc('es_admin')
    expect(errorAuth).toBeNull()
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
