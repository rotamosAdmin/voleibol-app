import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import PaginaCuadranteEntrenador from '@/app/entrenador/cuadrante/page'
import { accionComo } from '../setup/peticionComo'
import { admin } from '../setup/seedUsuarios'
import { contieneTexto } from '../setup/contieneTexto'
import { fechaHoyEnZonaClub, construirFechaHora, ZONA_HORARIA_POR_DEFECTO } from '@/lib/zonaHoraria'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

// Zona del club de prueba (la que tiene `clubes.zona_horaria` por defecto).
const zona = ZONA_HORARIA_POR_DEFECTO

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

// Regresión de la techdebt #173. La lectura de `sesiones` (para saber si un
// horario ya materializado hoy está cancelado y quién lo lleva de hecho)
// está protegida por las mismas 2 policies que app/entrenador/sesion/[id]/page.tsx
// (asignado/real/admin, o segundo entrenador del equipo) — un entrenador
// cualquiera NO ve el estado real de una sesión ajena, aunque el horario en
// sí (de horarios_planificados, "Lectura para autenticados") se siga
// mostrando igual para todos. Se replica ese filtro exacto, no se amplía.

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

// Fecha (YYYY-MM-DD) del lunes de esta semana en la zona del club — no
// new Date() en la zona del proceso: la página calcula "esta semana" con
// fechaHoyEnZonaClub(zona) (Europe/Madrid), y ambos días no siempre coinciden
// (p. ej. entre las 22:00 y las 00:00 UTC en verano) — con new Date() a
// secas el horario de prueba caía a veces fuera de la semana que muestra
// la página, dando un test intermitente en CI.
function fechaLunesDeEstaSemana(): string {
  const { fechaISO: hoy } = fechaHoyEnZonaClub(zona)
  const d = new Date(`${hoy}T12:00:00`) // mediodía: evita cruces de día por huso horario
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
  return d.toISOString().slice(0, 10)
}

describe('PaginaCuadranteEntrenador', () => {
  it('muestra el horario planificado de cualquier equipo (Lectura para autenticados, sin restricción por entrenador)', async () => {
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const canchaId = await crearCanchaDePrueba()
    const equipoId = randomUUID()
    const nombreEquipo = `Equipo de prueba ${equipoId}`
    await admin.from('equipos').insert({ id: equipoId, nombre: nombreEquipo, entrenador_principal_id: idPrincipal })
    limpieza.equipo(equipoId)
    await admin.from('horarios_planificados').insert({
      equipo_id: equipoId,
      cancha_id: canchaId,
      dia_semana: 1, // lunes
      hora_inicio: '10:00',
      duracion_minutos: 90,
      entrenador_habitual_id: idPrincipal,
      vigente_desde: '2020-01-01',
    })

    const elemento = await accionComo('entrenadorAjeno', () =>
      PaginaCuadranteEntrenador({ searchParams: Promise.resolve({}) })
    )
    expect(contieneTexto(elemento, nombreEquipo)).toBe(true)
  })

  it('un entrenador ajeno no ve el motivo de cancelación de una sesión ajena ya materializada (RLS replicada)', async () => {
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const canchaId = await crearCanchaDePrueba()
    const equipoId = randomUUID()
    const fechaLunes = fechaLunesDeEstaSemana()
    await admin.from('equipos').insert({ id: equipoId, nombre: `Equipo de prueba ${equipoId}`, entrenador_principal_id: idPrincipal })
    limpieza.equipo(equipoId)
    const horarioId = (
      await admin
        .from('horarios_planificados')
        .insert({
          equipo_id: equipoId,
          cancha_id: canchaId,
          dia_semana: 1, // lunes
          hora_inicio: '10:00',
          duracion_minutos: 90,
          entrenador_habitual_id: idPrincipal,
          vigente_desde: '2020-01-01',
        })
        .select('id')
        .single()
    ).data!.id as string

    // Issue #325 (Fase 3, contract): horario_planificado_id/equipo_id/
    // cancha_id/fecha_hora/duracion_minutos/motivo_cancelacion viven ahora
    // en eventos, no en sesiones.
    const { data: eventoDePrueba } = await admin
      .from('eventos')
      .insert({
        tipo: 'entrenamiento',
        horario_planificado_id: horarioId,
        equipo_id: equipoId,
        cancha_id: canchaId,
        fecha_hora: construirFechaHora(zona, fechaLunes, '10:00'),
        duracion_minutos: 90,
        estado: 'cancelado',
        // Motivo poco frecuente a propósito: la base de datos local de tests
        // acumula fixtures de sesiones anteriores en la misma semana natural
        // (no hay reset entre ficheros) y "Cancelado"/"Ausencia entrenador"
        // podrían aparecer ya en el resto de la página por datos de otro
        // test — con esta etiqueta el falso positivo es prácticamente
        // imposible.
        motivo_cancelacion: 'climatologia_adversa',
      })
      .select('id')
      .single()
    await admin.from('sesiones').insert({
      evento_id: eventoDePrueba!.id,
      entrenador_asignado_id: idPrincipal,
      entrenador_real_id: idPrincipal,
      estado: 'cancelada',
    })

    // El horario en sí se sigue mostrando para cualquiera (sin la sesión
    // materializada visible, entradasDelDia() lo trata como no cancelado —
    // mismo resultado que daba RLS antes de esta migración).
    const comoAjeno = await accionComo('entrenadorAjeno', () =>
      PaginaCuadranteEntrenador({ searchParams: Promise.resolve({}) })
    )
    expect(contieneTexto(comoAjeno, 'Climatología adversa')).toBe(false)

    const comoPrincipal = await accionComo('entrenadorPrincipal', () =>
      PaginaCuadranteEntrenador({ searchParams: Promise.resolve({}) })
    )
    expect(contieneTexto(comoPrincipal, 'Climatología adversa')).toBe(true)
  })

  // Issue #476: el Cuadrante muestra los partidos de cualquier equipo con
  // "Mostrar partidos" activo, sin filtrar por entrenador_id — igual que ya
  // pasa con los horarios planificados (test de arriba). El #348 replicaba
  // a mano la policy real de SELECT de "partidos" (RLS, techdebt #171), pero
  // esa restricción no correspondía en esta pantalla; sigue viva solo en
  // "Tus partidos" (issue #347, app/entrenador/partido/page.tsx).
  it('un entrenador ve en el Cuadrante los partidos de cualquier equipo con "Mostrar partidos" activo', async () => {
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const canchaId = await crearCanchaDePrueba()
    const equipoId = randomUUID()
    const nombreEquipo = `Equipo de prueba ${equipoId}`
    await admin.from('equipos').insert({ id: equipoId, nombre: nombreEquipo })
    limpieza.equipo(equipoId)

    const fechaLunes = fechaLunesDeEstaSemana()
    const rival = `Rival de prueba ${randomUUID()}`
    const { data: evento } = await admin
      .from('eventos')
      .insert({ tipo: 'partido', equipo_id: equipoId, cancha_id: canchaId, fecha_hora: construirFechaHora(zona, fechaLunes, '18:00') })
      .select('id')
      .single()
    await admin.from('partidos').insert({
      evento_id: evento!.id,
      rival,
      entrenador_id: idPrincipal,
      es_local: true,
      estado: 'confirmado',
    })

    const comoPrincipal = await accionComo('entrenadorPrincipal', () =>
      PaginaCuadranteEntrenador({ searchParams: Promise.resolve({ partidos: '1' }) })
    )
    expect(contieneTexto(comoPrincipal, `${nombreEquipo} vs ${rival}`)).toBe(true)

    const comoAjeno = await accionComo('entrenadorAjeno', () =>
      PaginaCuadranteEntrenador({ searchParams: Promise.resolve({ partidos: '1' }) })
    )
    expect(contieneTexto(comoAjeno, `${nombreEquipo} vs ${rival}`)).toBe(true)
  })

  // Regresión de la issue #700: el lunes a las 00:30 en Madrid es, en UTC,
  // todavía domingo — agrupado con slice(0, 10) caía en el domingo de la
  // semana anterior y desaparecía de esta.
  it('issue #700: un puntual y un partido del lunes a las 00:30 (Europe/Madrid) aparecen en esta semana', async () => {
    const canchaId = await crearCanchaDePrueba()
    const equipoId = randomUUID()
    const nombreEquipo = `Equipo de prueba ${equipoId}`
    await admin.from('equipos').insert({ id: equipoId, nombre: nombreEquipo })
    limpieza.equipo(equipoId)

    const fechaLunes = fechaLunesDeEstaSemana()
    const { data: puntual } = await admin
      .from('eventos')
      .insert({
        tipo: 'entrenamiento',
        equipo_id: equipoId,
        cancha_id: canchaId,
        fecha_hora: construirFechaHora(zona, fechaLunes, '00:30'),
        duracion_minutos: 60,
      })
      .select('id')
      .single()
    await admin.from('sesiones').insert({ evento_id: puntual!.id, estado: 'pendiente' })

    const rival = `Rival de prueba ${randomUUID()}`
    const { data: eventoPartido } = await admin
      .from('eventos')
      .insert({ tipo: 'partido', equipo_id: equipoId, cancha_id: canchaId, fecha_hora: construirFechaHora(zona, fechaLunes, '00:30') })
      .select('id')
      .single()
    await admin.from('partidos').insert({ evento_id: eventoPartido!.id, rival, es_local: true, estado: 'confirmado' })

    const elemento = await accionComo('entrenadorPrincipal', () =>
      PaginaCuadranteEntrenador({ searchParams: Promise.resolve({ partidos: '1' }) })
    )
    // El partido se pinta como "Equipo vs Rival"; el puntual, con el nombre del equipo a secas.
    expect(contieneTexto(elemento, `${nombreEquipo} vs ${rival}`)).toBe(true)
    const sinPartido = await accionComo('entrenadorPrincipal', () =>
      PaginaCuadranteEntrenador({ searchParams: Promise.resolve({}) })
    )
    expect(contieneTexto(sinPartido, nombreEquipo)).toBe(true)
  })
})
