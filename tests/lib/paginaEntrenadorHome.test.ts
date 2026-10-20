import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import PaginaEntrenador from '@/app/entrenador/page'
import { fechaHoyEnZonaClub, construirFechaHora, horaAhoraEnZonaClub, ZONA_HORARIA_POR_DEFECTO } from '@/lib/zonaHoraria'
import { accionComo } from '../setup/peticionComo'
import { admin } from '../setup/seedUsuarios'
import { contieneTexto } from '../setup/contieneTexto'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

// Zona del club de prueba (la que tiene `clubes.zona_horaria` por defecto).
const zona = ZONA_HORARIA_POR_DEFECTO

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

// Regresión de la techdebt #173: el bloque "como segundo entrenador" leía
// `equipos`/`sesiones` vía PostgREST (protegido en producción por la policy
// "Segundo entrenador ve las sesiones de su equipo", distinta de "Entrenador
// ve sus sesiones" — sin el fallback de app_current_user_id(), esa lectura
// devolvería siempre vacío). No hace falta replicar ningún chequeo nuevo: el
// propio filtro `equipo_id IN (equipos donde soy secundario)` ya es
// exactamente esa policy convertida en filtro de negocio.

async function crearCanchaDePrueba(): Promise<string> {
  const pabellonId = randomUUID()
  const canchaId = randomUUID()
  await admin.from('pabellones').insert({ id: pabellonId, nombre: `Pabellón de prueba ${pabellonId}` })
  await admin.from('canchas').insert({ id: canchaId, pabellon_id: pabellonId, nombre: `Cancha de prueba ${canchaId}` })
  limpieza.pabellon(pabellonId)
  return canchaId
}

async function idPerfilPorEmail(email: string): Promise<string> {
  const { data, error } = await admin.from('usuarios').select('id').eq('email', email).single()
  if (error || !data) throw new Error(`No se encontró el perfil de "${email}": ${error?.message}`)
  return data.id as string
}

describe('PaginaEntrenador — bloque "como segundo entrenador"', () => {
  it('muestra hoy una sesión de un equipo donde soy segundo entrenador, aunque no sea quien la lleva', async () => {
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const idSecundario = await idPerfilPorEmail('secundario@test.local')
    const canchaId = await crearCanchaDePrueba()
    const equipoId = randomUUID()
    const nombreEquipo = `Equipo de prueba ${equipoId}`
    await admin.from('equipos').insert({
      id: equipoId,
      nombre: nombreEquipo,
      entrenador_principal_id: idPrincipal,
      entrenador_secundario_id: idSecundario,
    })
    limpieza.equipo(equipoId)

    // fechaHoyEnZonaClub(zona) (Europe/Madrid), no new Date() en UTC — la propia
    // página filtra "hoy" en esa zona, y ambos días no siempre coinciden
    // (por ejemplo entre las 22:00 y las 00:00 UTC en verano). Con new
    // Date() la sesión de prueba caía a veces fuera del rango de "hoy" que
    // usa el componente, dando lugar a un test intermitente en CI.
    //
    // Bugfix #323: la hora también tiene que anclarse al instante real de
    // ejecución (construirFechaHora + horaAhoraEnZonaClub), no a una hora
    // fija como "09:00" — cerrarSesionesVencidas() (issue #32) cierra
    // automáticamente, en TODO el sistema y sin acotar por test, cualquier
    // sesión pendiente cuyo fin quedó hace más de 60 minutos. Con una hora
    // fija, cualquier CI que corriera lo bastante tarde encontraba la
    // sesión ya "vencida" y una ejecución en paralelo de
    // tests/lib/cerrarSesionesVencidas.test.ts la marcaba finalizada antes
    // de que este test la leyera, ocultándola (PaginaEntrenador no muestra
    // finalizadas por defecto).
    // Issue #325 (Fase 3, contract): equipo_id/cancha_id/fecha_hora/
    // duracion_minutos viven ahora en eventos, no en sesiones.
    const { fechaISO: hoyISO } = fechaHoyEnZonaClub(zona)
    const { data: eventoDePrueba, error: errorEvento } = await admin
      .from('eventos')
      .insert({
        tipo: 'entrenamiento',
        equipo_id: equipoId,
        cancha_id: canchaId,
        fecha_hora: construirFechaHora(zona, hoyISO, horaAhoraEnZonaClub(zona)),
        duracion_minutos: 90,
      })
      .select('id')
      .single()
    if (errorEvento || !eventoDePrueba) throw new Error(`No se pudo crear el evento de prueba: ${errorEvento?.message}`)

    await admin.from('sesiones').insert({
      evento_id: eventoDePrueba.id,
      entrenador_asignado_id: idPrincipal,
      entrenador_real_id: idPrincipal,
      estado: 'pendiente',
    })

    const elemento = await accionComo('entrenadorSecundario', () =>
      PaginaEntrenador({ searchParams: Promise.resolve({ segundo: '1' }) })
    )
    expect(contieneTexto(elemento, nombreEquipo)).toBe(true)
  })

  it('sin equipos como segundo entrenador, no falla', async () => {
    await expect(
      accionComo('entrenadorAjeno', () => PaginaEntrenador({ searchParams: Promise.resolve({}) }))
    ).resolves.toBeTruthy()
  })
})

describe('PaginaEntrenador — entrenamiento fusionado (issue #261)', () => {
  // Techdebt #296: este test crea horarios_planificados con
  // entrenador_habitual_id = principal@test.local y dia_semana = hoy —
  // PaginaEntrenador llama a asegurarSesionesDeHoy(idPrincipal), que barre
  // TODOS los horarios de ese entrenador compartido sin acotar por equipo.
  // Ahora que la limpieza al terminar cada test SÍ borra de verdad, en
  // ejecución paralela puede coincidir que otro fichero borre su propia
  // cancha justo entre el SELECT y el INSERT de esa función para uno de SUS
  // horarios, y la inserción de esa sesión ajena falle por FK — abortando la
  // carga de página entera. Reintentar es pragmático, igual que el bugfix
  // #264: no es un bug de lógica de este test.
  it('las dos sesiones de hoy de un par fusionado (issue #259) se muestran como una única tarjeta con las canchas combinadas', { retry: 1 }, async () => {
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const pabellonId = randomUUID()
    const canchaAId = randomUUID()
    const canchaBId = randomUUID()
    await admin.from('pabellones').insert({ id: pabellonId, nombre: `Pabellón de prueba ${pabellonId}` })
    await admin.from('canchas').insert({ id: canchaAId, pabellon_id: pabellonId, nombre: 'Pista A' })
    await admin.from('canchas').insert({ id: canchaBId, pabellon_id: pabellonId, nombre: 'Pista B' })
    limpieza.pabellon(pabellonId)

    const equipoId = randomUUID()
    const nombreEquipo = `Equipo de prueba ${equipoId}`
    await admin.from('equipos').insert({ id: equipoId, nombre: nombreEquipo, entrenador_principal_id: idPrincipal })
    limpieza.equipo(equipoId)

    const { fechaISO: hoy, diaSemana } = fechaHoyEnZonaClub(zona)
    const { data: horarioA } = await admin
      .from('horarios_planificados')
      .insert({
        equipo_id: equipoId, cancha_id: canchaAId, dia_semana: diaSemana, hora_inicio: '18:00',
        entrenador_habitual_id: idPrincipal, vigente_desde: hoy,
      })
      .select('id')
      .single()
    const { data: horarioB } = await admin
      .from('horarios_planificados')
      .insert({
        equipo_id: equipoId, cancha_id: canchaBId, dia_semana: diaSemana, hora_inicio: '18:00',
        entrenador_habitual_id: idPrincipal, vigente_desde: hoy,
      })
      .select('id')
      .single()
    await admin.from('horarios_planificados').update({ fusionado_con_id: horarioB!.id }).eq('id', horarioA!.id)
    await admin.from('horarios_planificados').update({ fusionado_con_id: horarioA!.id }).eq('id', horarioB!.id)

    const elemento = await accionComo('entrenadorPrincipal', () =>
      PaginaEntrenador({ searchParams: Promise.resolve({}) })
    )

    expect(
      contieneTexto(elemento, 'Pista A + Pista B') || contieneTexto(elemento, 'Pista B + Pista A')
    ).toBe(true)

    // asegurarSesionesDeHoy() sigue materializando las 2 sesiones reales
    // (una por cancha) aunque se muestren como una única tarjeta. Issue #325:
    // equipo_id vive ahora en eventos, se filtra vía el embed de PostgREST.
    const { data: sesionesGeneradas } = await admin
      .from('sesiones')
      .select('id, eventos!inner(equipo_id)')
      .eq('eventos.equipo_id', equipoId)
    expect(sesionesGeneradas?.length).toBe(2)
  })
})
