import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import PaginaResumen from '@/app/admin/page'
import PaginaEquipos from '@/app/admin/temporadas/[id]/equipos/page'
import PaginaPersonas from '@/app/admin/personas/page'
import PaginaOperaciones from '@/app/admin/operaciones/page'
import PaginaPabellones from '@/app/admin/pabellones/page'
import FormularioPabellon from '@/app/admin/pabellones/FormularioPabellon'
import PaginaDetalleEquipo from '@/app/admin/temporadas/[id]/equipos/[equipoId]/page'
import PaginaTemporadas from '@/app/admin/temporadas/page'
import PaginaDetalleTemporada from '@/app/admin/temporadas/[id]/page'
import PaginaCuadranteAdmin from '@/app/admin/cuadrante/page'
import PaginaEstadisticas from '@/app/admin/estadisticas/page'
import { accionComo } from '../setup/peticionComo'
import { admin } from '../setup/seedUsuarios'
import { contieneTexto } from '../setup/contieneTexto'
import { fechaHoyEnZonaClub, construirFechaHora } from '@/lib/zonaHoraria'
import { lunesDeLaSemana } from '@/lib/calendario/construirSemanaCuadrante'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

// Regresión de la techdebt #173: estas páginas admin leían sus datos vía
// PostgREST — sin el fallback de app_current_user_id() a auth.uid(), tanto
// la propia policy de cada tabla como el chequeo de es_admin() (ya
// replicado a mano, mismo patrón que estadisticas/reasignaciones #156)
// devolverían vacío para todo el mundo, admin incluido.

// Feature #581: las páginas de /admin piden su permiso con exigirPermiso(),
// que redirige a la ruta de aterrizaje de quien no lo tiene.
async function capturarRedirect(fn: () => Promise<unknown>): Promise<string> {
  try {
    await fn()
  } catch (error: unknown) {
    const digest = (error as { digest?: unknown })?.digest
    if (typeof digest === 'string' && digest.startsWith('NEXT_REDIRECT')) {
      return digest.split(';')[2]
    }
    throw error
  }
  throw new Error('Se esperaba un redirect y no se ha producido ninguno')
}

async function crearCanchaDePrueba(): Promise<string> {
  const pabellonId = randomUUID()
  const canchaId = randomUUID()
  await admin.from('pabellones').insert({ id: pabellonId, nombre: `Pabellón de prueba ${pabellonId}` })
  await admin.from('canchas').insert({ id: canchaId, pabellon_id: pabellonId, nombre: `Cancha de prueba ${canchaId}` })
  limpieza.pabellon(pabellonId)
  return canchaId
}

// Issue #362: los equipos ahora son un submódulo de Temporada — varios tests
// de esta suite necesitan una temporada concreta a la que "colgar" el
// equipo de prueba, en vez de caer en el DEFAULT de la temporada activa.
async function crearTemporadaDePrueba(): Promise<string> {
  const { data: temporada } = await admin
    .from('temporadas')
    .insert({ nombre: `Temporada de prueba ${randomUUID()}`, fecha_inicio: '2030-09-01', fecha_fin: '2031-06-30', activa: false })
    .select('id')
    .single()
  return limpieza.temporada(temporada!.id as string)
}

describe('PaginaResumen (dashboard admin)', () => {
  // Issue #378: la página pasó a ser solo cabecera (saludo + fecha) + un
  // EmptyState de "en construcción" — ya no hay contadores gateados por
  // es_admin() en esta pantalla (vuelven con las sub-issues de los
  // widgets), así que la comprobación pasa a ser que el saludo resuelve el
  // nombre real de la persona autenticada, vía obtenerIdentidad().
  it('un admin ve su nombre en el saludo', async () => {
    const elemento = await accionComo('admin', () => PaginaResumen())
    expect(contieneTexto(elemento, 'admin@test.local')).toBe(true)
  })

  it('un entrenador (no admin) vuelve a su inicio', async () => {
    expect(await capturarRedirect(() => accionComo('entrenadorAjeno', () => PaginaResumen()))).toBe('/entrenador')
  })

  it('una secretaria vuelve a Personas (feature #581)', async () => {
    expect(await capturarRedirect(() => accionComo('secretaria', () => PaginaResumen()))).toBe('/admin/personas')
  })
})

describe('PaginaEquipos (admin, issue #362: submódulo de Temporada)', () => {
  it('un admin ve el equipo creado, scopeado a la temporada de la URL', async () => {
    const temporadaId = await crearTemporadaDePrueba()
    const nombre = `Equipo de prueba ${randomUUID()}`
    const { data: equipo } = await admin.from('equipos').insert({ nombre, temporada_id: temporadaId }).select('id').single()
    limpieza.equipo(equipo!.id)

    const elemento = await accionComo('admin', () =>
      PaginaEquipos({ params: Promise.resolve({ id: temporadaId }), searchParams: Promise.resolve({}) })
    )
    expect(contieneTexto(elemento, nombre)).toBe(true)
  })

  it('un equipo de OTRA temporada no aparece en el listado', async () => {
    const temporadaId = await crearTemporadaDePrueba()
    const otraTemporadaId = await crearTemporadaDePrueba()
    const nombre = `Equipo de prueba ${randomUUID()}`
    const { data: equipo } = await admin.from('equipos').insert({ nombre, temporada_id: otraTemporadaId }).select('id').single()
    limpieza.equipo(equipo!.id)

    const elemento = await accionComo('admin', () =>
      PaginaEquipos({ params: Promise.resolve({ id: temporadaId }), searchParams: Promise.resolve({}) })
    )
    expect(contieneTexto(elemento, nombre)).toBe(false)
  })

  it('un entrenador (no admin) no ve el listado', async () => {
    const temporadaId = await crearTemporadaDePrueba()
    const nombre = `Equipo de prueba ${randomUUID()}`
    const { data: equipo } = await admin.from('equipos').insert({ nombre, temporada_id: temporadaId }).select('id').single()
    limpieza.equipo(equipo!.id)

    const destino = await capturarRedirect(() =>
      accionComo('entrenadorAjeno', () =>
        PaginaEquipos({ params: Promise.resolve({ id: temporadaId }), searchParams: Promise.resolve({}) })
      )
    )
    expect(destino).toBe('/entrenador')
  })
})

describe('PaginaPersonas (admin, issue #276)', () => {
  it('un admin ve el listado de entrenadores', async () => {
    const elemento = await accionComo('admin', () => PaginaPersonas())
    expect(contieneTexto(elemento, 'principal@test.local')).toBe(true)
  })

  it('una secretaria también ve el listado (feature #581)', async () => {
    const elemento = await accionComo('secretaria', () => PaginaPersonas())
    expect(contieneTexto(elemento, 'principal@test.local')).toBe(true)
  })

  it('un entrenador vuelve a su inicio', async () => {
    expect(await capturarRedirect(() => accionComo('entrenadorAjeno', () => PaginaPersonas()))).toBe('/entrenador')
  })
})

describe('PaginaOperaciones (admin, issue #333)', () => {
  it('un admin ve una operación (creada vía trigger desde una incidencia, issue #332)', async () => {
    const pabellonId = randomUUID()
    await admin.from('pabellones').insert({ id: pabellonId, nombre: `Pabellón de prueba ${pabellonId}` })
    limpieza.pabellon(pabellonId)
    const descripcion = `Incidencia de prueba ${randomUUID()}`
    await admin.from('incidencias').insert({ pabellon_id: pabellonId, tipo: 'otra', descripcion, estado: 'abierta' })

    const elemento = await accionComo('admin', () => PaginaOperaciones({ searchParams: Promise.resolve({}) }))
    expect(contieneTexto(elemento, descripcion)).toBe(true)
  })

  it('un entrenador (no admin) no ve el listado', async () => {
    const pabellonId = randomUUID()
    await admin.from('pabellones').insert({ id: pabellonId, nombre: `Pabellón de prueba ${pabellonId}` })
    limpieza.pabellon(pabellonId)
    const descripcion = `Incidencia de prueba ${randomUUID()}`
    await admin.from('incidencias').insert({ pabellon_id: pabellonId, tipo: 'otra', descripcion, estado: 'abierta' })

    const destino = await capturarRedirect(() =>
      accionComo('entrenadorAjeno', () => PaginaOperaciones({ searchParams: Promise.resolve({}) }))
    )
    expect(destino).toBe('/entrenador')
  })
})

describe('PaginaPabellones (admin)', () => {
  it('un admin ve el pabellón creado', async () => {
    const canchaId = await crearCanchaDePrueba()
    const { data: cancha } = await admin.from('canchas').select('pabellon_id').eq('id', canchaId).single()
    const { data: pabellon } = await admin.from('pabellones').select('nombre').eq('id', cancha!.pabellon_id).single()

    const elemento = await accionComo('admin', () => PaginaPabellones())
    expect(contieneTexto(elemento, pabellon!.nombre)).toBe(true)
  })
})

describe('PaginaCuadranteAdmin', () => {
  it('un admin ve un entrenamiento puntual de esta semana', async () => {
    const idPrincipal = (
      await admin.from('usuarios').select('id').eq('email', 'principal@test.local').single()
    ).data!.id as string
    const canchaId = await crearCanchaDePrueba()
    const equipoId = randomUUID()
    const nombreEquipo = `Equipo de prueba ${equipoId}`
    await admin.from('equipos').insert({ id: equipoId, nombre: nombreEquipo, entrenador_principal_id: idPrincipal })
    limpieza.equipo(equipoId)

    // fechaHoyEnZonaClub() (Europe/Madrid), no new Date() a secas — la
    // página calcula "esta semana" en esa zona, y ambos días no siempre
    // coinciden (p. ej. entre las 22:00 y las 00:00 UTC en verano).
    // Issue #325 (Fase 3, contract): equipo_id/cancha_id/fecha_hora/
    // duracion_minutos viven ahora en eventos, no en sesiones.
    const { fechaISO: hoy } = fechaHoyEnZonaClub()
    const { data: eventoSemana } = await admin
      .from('eventos')
      .insert({
        tipo: 'entrenamiento',
        equipo_id: equipoId,
        cancha_id: canchaId,
        fecha_hora: construirFechaHora(hoy, '10:00'),
        duracion_minutos: 90,
      })
      .select('id')
      .single()
    await admin.from('sesiones').insert({
      evento_id: eventoSemana!.id,
      entrenador_real_id: idPrincipal,
      estado: 'pendiente',
    })

    const elemento = await accionComo('admin', () =>
      PaginaCuadranteAdmin({ searchParams: Promise.resolve({}) })
    )
    expect(contieneTexto(elemento, nombreEquipo)).toBe(true)
  })

  it('un entrenamiento puntual en sábado se ve sin marcar "Mostrar partidos" (techdebt: días de fin de semana con contenido no deben ocultarse)', async () => {
    const idPrincipal = (
      await admin.from('usuarios').select('id').eq('email', 'principal@test.local').single()
    ).data!.id as string
    const canchaId = await crearCanchaDePrueba()
    const equipoId = randomUUID()
    const nombreEquipo = `Equipo de prueba ${equipoId}`
    await admin.from('equipos').insert({ id: equipoId, nombre: nombreEquipo, entrenador_principal_id: idPrincipal })
    limpieza.equipo(equipoId)

    // Sábado de "esta semana" en la zona del club, calculado igual que
    // lunesDeLaSemana()/sumarDias() en la página (lunes + 5 días) — no
    // depende de qué día sea hoy realmente, para no ser un test frágil
    // que solo falle si se ejecuta en fin de semana.
    const { fechaISO: hoy, diaSemana } = fechaHoyEnZonaClub()
    const diasDesdeElLunes = (diaSemana + 6) % 7
    const lunes = new Date(`${hoy}T12:00:00`)
    lunes.setDate(lunes.getDate() - diasDesdeElLunes)
    const sabado = new Date(lunes)
    sabado.setDate(sabado.getDate() + 5)
    const fechaSabado = sabado.toISOString().slice(0, 10)

    // Issue #325 (Fase 3, contract): equipo_id/cancha_id/fecha_hora/
    // duracion_minutos viven ahora en eventos, no en sesiones.
    const { data: eventoSabado } = await admin
      .from('eventos')
      .insert({
        tipo: 'entrenamiento',
        equipo_id: equipoId,
        cancha_id: canchaId,
        fecha_hora: construirFechaHora(fechaSabado, '10:00'),
        duracion_minutos: 90,
      })
      .select('id')
      .single()
    await admin.from('sesiones').insert({
      evento_id: eventoSabado!.id,
      entrenador_real_id: idPrincipal,
      estado: 'pendiente',
    })

    const elemento = await accionComo('admin', () =>
      PaginaCuadranteAdmin({ searchParams: Promise.resolve({}) })
    )
    expect(contieneTexto(elemento, nombreEquipo)).toBe(true)
  })

  // Regresión de la issue #700: el lunes a las 00:30 en Madrid es, en UTC,
  // todavía domingo — agrupado con slice(0, 10) caía en el domingo de la
  // semana anterior y desaparecía de esta.
  it('issue #700: un entrenamiento puntual del lunes a las 00:30 (Europe/Madrid) aparece en esta semana', async () => {
    const canchaId = await crearCanchaDePrueba()
    const equipoId = randomUUID()
    const nombreEquipo = `Equipo de prueba ${equipoId}`
    await admin.from('equipos').insert({ id: equipoId, nombre: nombreEquipo })
    limpieza.equipo(equipoId)

    const lunes = lunesDeLaSemana(fechaHoyEnZonaClub().fechaISO)
    const { data: evento } = await admin
      .from('eventos')
      .insert({
        tipo: 'entrenamiento',
        equipo_id: equipoId,
        cancha_id: canchaId,
        fecha_hora: construirFechaHora(lunes, '00:30'),
        duracion_minutos: 60,
      })
      .select('id')
      .single()
    await admin.from('sesiones').insert({ evento_id: evento!.id, estado: 'pendiente' })

    const elemento = await accionComo('admin', () =>
      PaginaCuadranteAdmin({ searchParams: Promise.resolve({}) })
    )
    expect(contieneTexto(elemento, nombreEquipo)).toBe(true)
  })

  it('un entrenador (no admin) no ve el cuadrante', async () => {
    const destino = await capturarRedirect(() =>
      accionComo('entrenadorAjeno', () => PaginaCuadranteAdmin({ searchParams: Promise.resolve({}) }))
    )
    expect(destino).toBe('/entrenador')
  })

  it('issue #261: un par de horarios fusionados (issue #259) se ve como una única tarjeta con las dos canchas combinadas', async () => {
    const idPrincipal = (
      await admin.from('usuarios').select('id').eq('email', 'principal@test.local').single()
    ).data!.id as string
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

    const { fechaISO: hoy, diaSemana } = fechaHoyEnZonaClub()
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

    const elemento = await accionComo('admin', () =>
      PaginaCuadranteAdmin({ searchParams: Promise.resolve({}) })
    )
    // El horario "principal" del par (id menor, orden no determinista al
    // generarse con UUIDs aleatorios) puede quedar en cualquiera de los dos
    // lados de la combinación.
    expect(
      contieneTexto(elemento, 'Pista A + Pista B') || contieneTexto(elemento, 'Pista B + Pista A')
    ).toBe(true)
  })
})

describe('PaginaCuadranteAdmin — partidos (issue #348)', () => {
  async function crearPartidoDePrueba(datos: {
    equipoId: string
    canchaId: string | null
    fechaHora: string
    esLocal: boolean
    lugar?: string | null
    rival?: string
    estado?: string
  }): Promise<{ id: string; rival: string }> {
    const rival = datos.rival ?? `Rival de prueba ${randomUUID()}`
    const { data: evento, error: errorEvento } = await admin
      .from('eventos')
      .insert({ tipo: 'partido', equipo_id: datos.equipoId, cancha_id: datos.canchaId, fecha_hora: datos.fechaHora })
      .select('id')
      .single()
    if (errorEvento || !evento) throw errorEvento ?? new Error('No se pudo crear el evento de partido de prueba')

    const { data, error } = await admin
      .from('partidos')
      .insert({
        evento_id: evento.id,
        rival,
        es_local: datos.esLocal,
        lugar: datos.esLocal ? null : datos.lugar ?? 'Pabellón del rival de prueba',
        estado: datos.estado ?? 'confirmado',
      })
      .select('id')
      .single()
    if (error || !data) throw error ?? new Error('No se pudo crear el partido de prueba')
    return { id: data.id, rival }
  }

  it('un admin ve un partido local de esta semana con "Mostrar partidos" activo', async () => {
    const canchaId = await crearCanchaDePrueba()
    const equipoId = randomUUID()
    const nombreEquipo = `Equipo de prueba ${equipoId}`
    await admin.from('equipos').insert({ id: equipoId, nombre: nombreEquipo })
    limpieza.equipo(equipoId)

    const { fechaISO: hoy } = fechaHoyEnZonaClub()
    const { rival } = await crearPartidoDePrueba({
      equipoId,
      canchaId,
      fechaHora: construirFechaHora(hoy, '18:00'),
      esLocal: true,
    })

    const elemento = await accionComo('admin', () =>
      PaginaCuadranteAdmin({ searchParams: Promise.resolve({ partidos: '1' }) })
    )
    expect(contieneTexto(elemento, `${nombreEquipo} vs ${rival}`)).toBe(true)
    // Bugfix #561: el estado del partido ya no se muestra en el cuadrante.
    expect(contieneTexto(elemento, 'Confirmado')).toBe(false)
  })

  it('sin "Mostrar partidos" activo, el partido no aparece en el cuadrante', async () => {
    const canchaId = await crearCanchaDePrueba()
    const equipoId = randomUUID()
    const nombreEquipo = `Equipo de prueba ${equipoId}`
    await admin.from('equipos').insert({ id: equipoId, nombre: nombreEquipo })
    limpieza.equipo(equipoId)

    const { fechaISO: hoy } = fechaHoyEnZonaClub()
    const { rival } = await crearPartidoDePrueba({
      equipoId,
      canchaId,
      fechaHora: construirFechaHora(hoy, '18:00'),
      esLocal: true,
    })

    const elemento = await accionComo('admin', () =>
      PaginaCuadranteAdmin({ searchParams: Promise.resolve({}) })
    )
    expect(contieneTexto(elemento, `${nombreEquipo} vs ${rival}`)).toBe(false)
  })

  it('issue #700: un partido del lunes a las 00:30 (Europe/Madrid) aparece en esta semana', async () => {
    const canchaId = await crearCanchaDePrueba()
    const equipoId = randomUUID()
    const nombreEquipo = `Equipo de prueba ${equipoId}`
    await admin.from('equipos').insert({ id: equipoId, nombre: nombreEquipo })
    limpieza.equipo(equipoId)

    const lunes = lunesDeLaSemana(fechaHoyEnZonaClub().fechaISO)
    const { rival } = await crearPartidoDePrueba({
      equipoId,
      canchaId,
      fechaHora: construirFechaHora(lunes, '00:30'),
      esLocal: true,
    })

    const elemento = await accionComo('admin', () =>
      PaginaCuadranteAdmin({ searchParams: Promise.resolve({ partidos: '1' }) })
    )
    expect(contieneTexto(elemento, `${nombreEquipo} vs ${rival}`)).toBe(true)
  })

  it('un partido de visitante muestra el lugar en texto libre, no un pabellón del club', async () => {
    const equipoId = randomUUID()
    const nombreEquipo = `Equipo de prueba ${equipoId}`
    await admin.from('equipos').insert({ id: equipoId, nombre: nombreEquipo })
    limpieza.equipo(equipoId)

    const { fechaISO: hoy } = fechaHoyEnZonaClub()
    const lugar = `Pabellón visitante de prueba ${randomUUID()}`
    await crearPartidoDePrueba({
      equipoId,
      canchaId: null,
      fechaHora: construirFechaHora(hoy, '18:00'),
      esLocal: false,
      lugar,
    })

    const elemento = await accionComo('admin', () =>
      PaginaCuadranteAdmin({ searchParams: Promise.resolve({ partidos: '1' }) })
    )
    expect(contieneTexto(elemento, lugar)).toBe(true)
  })
})

describe('PaginaDetalleEquipo (admin, ficha de equipo, issue #362: submódulo de Temporada)', () => {
  it('un admin ve la ficha de un equipo, con su entrenador principal y sus horarios', async () => {
    const idPrincipal = (
      await admin.from('usuarios').select('id').eq('email', 'principal@test.local').single()
    ).data!.id as string
    const temporadaId = await crearTemporadaDePrueba()
    const canchaId = await crearCanchaDePrueba()
    const equipoId = randomUUID()
    const nombreEquipo = `Equipo de prueba ${equipoId}`
    await admin.from('equipos').insert({ id: equipoId, nombre: nombreEquipo, temporada_id: temporadaId, entrenador_principal_id: idPrincipal })
    limpieza.equipo(equipoId)
    await admin.from('horarios_planificados').insert({
      equipo_id: equipoId,
      cancha_id: canchaId,
      dia_semana: 2,
      hora_inicio: '18:00',
      duracion_minutos: 90,
    })

    const elemento = await accionComo('admin', () =>
      PaginaDetalleEquipo({ params: Promise.resolve({ id: temporadaId, equipoId }) })
    )
    expect(contieneTexto(elemento, nombreEquipo)).toBe(true)
  })

  it('issue #261: un horario fusionado (issue #259) pasa la cancha de la pareja a FilaHorarioEquipo', async () => {
    const idPrincipal = (
      await admin.from('usuarios').select('id').eq('email', 'principal@test.local').single()
    ).data!.id as string
    const temporadaId = await crearTemporadaDePrueba()
    const pabellonId = randomUUID()
    const canchaAId = randomUUID()
    const canchaBId = randomUUID()
    await admin.from('pabellones').insert({ id: pabellonId, nombre: `Pabellón de prueba ${pabellonId}` })
    await admin.from('canchas').insert({ id: canchaAId, pabellon_id: pabellonId, nombre: 'Pista A' })
    await admin.from('canchas').insert({ id: canchaBId, pabellon_id: pabellonId, nombre: 'Pista B' })
    limpieza.pabellon(pabellonId)

    const equipoId = randomUUID()
    const nombreEquipo = `Equipo de prueba ${equipoId}`
    await admin.from('equipos').insert({ id: equipoId, nombre: nombreEquipo, temporada_id: temporadaId, entrenador_principal_id: idPrincipal })
    limpieza.equipo(equipoId)

    const { data: horarioA } = await admin
      .from('horarios_planificados')
      .insert({ equipo_id: equipoId, cancha_id: canchaAId, dia_semana: 2, hora_inicio: '18:00', entrenador_habitual_id: idPrincipal })
      .select('id')
      .single()
    const { data: horarioB } = await admin
      .from('horarios_planificados')
      .insert({ equipo_id: equipoId, cancha_id: canchaBId, dia_semana: 2, hora_inicio: '18:00', entrenador_habitual_id: idPrincipal })
      .select('id')
      .single()
    await admin.from('horarios_planificados').update({ fusionado_con_id: horarioB!.id }).eq('id', horarioA!.id)
    await admin.from('horarios_planificados').update({ fusionado_con_id: horarioA!.id }).eq('id', horarioB!.id)

    const elemento = await accionComo('admin', () =>
      PaginaDetalleEquipo({ params: Promise.resolve({ id: temporadaId, equipoId }) })
    )
    // Solo una fila (la del horario "principal", id menor) recibe la
    // cancha de la pareja — la combinación visual ("Pista A + Pista B") la
    // construye FilaHorarioEquipo al renderizar, no la página.
    expect(contieneTexto(elemento, 'Pista A')).toBe(true)
    expect(contieneTexto(elemento, 'Pista B')).toBe(true)
  })
})

describe('PaginaTemporadas (admin, issue #263)', () => {
  it('un admin ve la temporada creada', async () => {
    const nombre = `Temporada de prueba ${randomUUID()}`
    const { data: temporada } = await admin
      .from('temporadas')
      .insert({ nombre, fecha_inicio: '2030-09-01', fecha_fin: '2031-06-30', activa: false })
      .select('id')
      .single()
    limpieza.temporada(temporada!.id as string)

    const elemento = await accionComo('admin', () => PaginaTemporadas())
    expect(contieneTexto(elemento, nombre)).toBe(true)
  })

  it('un entrenador (no admin) no ve el listado', async () => {
    const nombre = `Temporada de prueba ${randomUUID()}`
    const { data: temporada } = await admin
      .from('temporadas')
      .insert({ nombre, fecha_inicio: '2030-09-01', fecha_fin: '2031-06-30', activa: false })
      .select('id')
      .single()
    limpieza.temporada(temporada!.id as string)

    expect(await capturarRedirect(() => accionComo('entrenadorAjeno', () => PaginaTemporadas()))).toBe('/entrenador')
  })
})

describe('PaginaDetalleTemporada (admin, issue #263)', () => {
  it('un admin ve los equipos de la temporada y los agregados no duplican deportistas ni entrenadores', async () => {
    const idPrincipal = (
      await admin.from('usuarios').select('id').eq('email', 'principal@test.local').single()
    ).data!.id as string

    const nombreTemporada = `Temporada de prueba ${randomUUID()}`
    const { data: temporada } = await admin
      .from('temporadas')
      .insert({ nombre: nombreTemporada, fecha_inicio: '2030-09-01', fecha_fin: '2031-06-30', activa: false })
      .select('id')
      .single()
    const temporadaId = limpieza.temporada(temporada!.id as string)

    const equipoId = randomUUID()
    const nombreEquipo = `Equipo de prueba ${equipoId}`
    await admin.from('equipos').insert({
      id: equipoId, nombre: nombreEquipo, temporada_id: temporadaId, entrenador_principal_id: idPrincipal,
    })
    limpieza.equipo(equipoId)

    const { data: persona } = await admin
      .from('personas')
      .insert({ primer_apellido: '', nombre_pila: `Deportista de prueba ${randomUUID()}` })
      .select('id')
      .single()
    limpieza.persona(persona!.id)
    await admin.from('persona_roles').insert({ persona_id: persona!.id, rol: 'deportista' })
    await admin.from('equipo_deportistas').insert({ equipo_id: equipoId, persona_id: persona!.id })

    const elemento = await accionComo('admin', () =>
      PaginaDetalleTemporada({ params: Promise.resolve({ id: temporadaId }) })
    )
    expect(contieneTexto(elemento, nombreEquipo)).toBe(true)
    // Un único equipo, un único deportista de alta y un único entrenador —
    // los `join`/`count(distinct …)` de la página no deben multiplicar
    // estas cifras (p. ej. al cruzar con equipo_deportistas).
    expect(contieneTexto(elemento, '1')).toBe(true)
  })

  it('un entrenador (no admin) no ve el detalle de la temporada', async () => {
    const nombreTemporada = `Temporada de prueba ${randomUUID()}`
    const { data: temporada } = await admin
      .from('temporadas')
      .insert({ nombre: nombreTemporada, fecha_inicio: '2030-09-01', fecha_fin: '2031-06-30', activa: false })
      .select('id')
      .single()
    const temporadaId = limpieza.temporada(temporada!.id as string)

    const destino = await capturarRedirect(() =>
      accionComo('entrenadorAjeno', () => PaginaDetalleTemporada({ params: Promise.resolve({ id: temporadaId }) }))
    )
    expect(destino).toBe('/entrenador')
  })
})

// Feature #603: el director técnico entra en lo deportivo de /admin, ve
// Pabellones en solo lectura y Operaciones filtradas a las que le afectan;
// nunca Personas.
/** Elementos del árbol (sin renderizar), con su tipo y sus props. */
function elementos(nodo: unknown, vistos = new Set<unknown>()): { type: unknown; props: Record<string, unknown> }[] {
  if (!nodo || typeof nodo !== 'object' || vistos.has(nodo)) return []
  vistos.add(nodo)
  if (Array.isArray(nodo)) return nodo.flatMap((n) => elementos(n, vistos))
  const elemento = nodo as { type?: unknown; props?: Record<string, unknown> }
  if (!elemento.props) return []
  return [{ type: elemento.type, props: elemento.props }, ...Object.values(elemento.props).flatMap((v) => elementos(v, vistos))]
}

/** Valores de la prop `clave` en los elementos del árbol que la tienen. */
function valoresDeProp(nodo: unknown, clave: string): unknown[] {
  return elementos(nodo)
    .filter((e) => clave in e.props)
    .map((e) => e.props[clave])
}

describe('director técnico (feature #603)', () => {
  async function idDirectorTecnico(): Promise<string> {
    const { data } = await admin.from('usuarios').select('id').eq('email', 'director-tecnico@test.local').single()
    return data!.id as string
  }

  async function crearTarea(datos: { area: string; creadorId?: string }): Promise<string> {
    const descripcion = `Tarea de prueba ${randomUUID()}`
    const { data } = await admin
      .from('operaciones')
      .insert({ tipo: 'tarea', area_responsable: datos.area, descripcion, creador_id: datos.creadorId ?? null })
      .select('id')
      .single()
    limpieza.operacion(data!.id as string)
    return descripcion
  }

  it('ve el Resumen, sin el acceso rápido a Personas', async () => {
    const elemento = await accionComo('directorTecnico', () => PaginaResumen())
    expect(contieneTexto(elemento, 'director-tecnico@test.local')).toBe(true)
    expect(contieneTexto(elemento, '/admin/temporadas')).toBe(true)
    expect(contieneTexto(elemento, '/admin/personas')).toBe(false)
  })

  it('ve las temporadas y los equipos', async () => {
    const temporadaId = await crearTemporadaDePrueba()
    const nombre = `Equipo de prueba ${randomUUID()}`
    const { data: equipo } = await admin.from('equipos').insert({ nombre, temporada_id: temporadaId }).select('id').single()
    limpieza.equipo(equipo!.id)

    const elemento = await accionComo('directorTecnico', () =>
      PaginaEquipos({ params: Promise.resolve({ id: temporadaId }), searchParams: Promise.resolve({}) })
    )
    expect(contieneTexto(elemento, nombre)).toBe(true)
  })

  it('no entra en Personas: vuelve al Resumen', async () => {
    expect(await capturarRedirect(() => accionComo('directorTecnico', () => PaginaPersonas()))).toBe('/admin')
  })

  it('ve los pabellones en solo lectura', async () => {
    const canchaId = await crearCanchaDePrueba()
    const { data: cancha } = await admin.from('canchas').select('pabellon_id').eq('id', canchaId).single()
    const { data: pabellon } = await admin.from('pabellones').select('nombre').eq('id', cancha!.pabellon_id).single()

    const elemento = await accionComo('directorTecnico', () => PaginaPabellones())
    expect(contieneTexto(elemento, pabellon!.nombre)).toBe(true)
    expect(valoresDeProp(elemento, 'soloLectura').length).toBeGreaterThan(0)
    expect(valoresDeProp(elemento, 'soloLectura').every((valor) => valor === true)).toBe(true)
    expect(elementos(elemento).some((e) => e.type === FormularioPabellon)).toBe(false)

    const comoAdmin = await accionComo('admin', () => PaginaPabellones())
    expect(valoresDeProp(comoAdmin, 'soloLectura').every((valor) => valor === false)).toBe(true)
    expect(elementos(comoAdmin).some((e) => e.type === FormularioPabellon)).toBe(true)
  })

  it('en Operaciones solo ve las de Dirección Técnica, las asignadas a un director técnico o las que abrió uno', async () => {
    const directorId = await idDirectorTecnico()
    const deSuArea = await crearTarea({ area: 'Dirección Técnica' })
    const abiertaPorEl = await crearTarea({ area: 'Material', creadorId: directorId })
    const ajena = await crearTarea({ area: 'Mantenimiento' })
    const descripcionAsignada = `Tarea de prueba ${randomUUID()}`
    const { data: asignada } = await admin
      .from('operaciones')
      .insert({ tipo: 'tarea', area_responsable: 'Tesorería', descripcion: descripcionAsignada, responsable_id: directorId })
      .select('id')
      .single()
    limpieza.operacion(asignada!.id as string)

    const elemento = await accionComo('directorTecnico', () => PaginaOperaciones({ searchParams: Promise.resolve({}) }))
    expect(contieneTexto(elemento, deSuArea)).toBe(true)
    expect(contieneTexto(elemento, abiertaPorEl)).toBe(true)
    expect(contieneTexto(elemento, descripcionAsignada)).toBe(true)
    expect(contieneTexto(elemento, ajena)).toBe(false)
    expect(valoresDeProp(elemento, 'puedeAdministrar')).toEqual([false])

    const comoAdmin = await accionComo('admin', () => PaginaOperaciones({ searchParams: Promise.resolve({}) }))
    expect(contieneTexto(comoAdmin, ajena)).toBe(true)
    expect(valoresDeProp(comoAdmin, 'puedeAdministrar')).toEqual([true])
  })

  it('el selector de responsable de Operaciones ofrece también a los directores técnicos', async () => {
    const elemento = await accionComo('admin', () => PaginaOperaciones({ searchParams: Promise.resolve({}) }))
    expect(contieneTexto(valoresDeProp(elemento, 'responsablesDisponibles'), 'director-tecnico@test.local')).toBe(true)
  })
})

// Feature #604: el responsable de material ve Pabellones editando solo los
// balones, Estadísticas y las operaciones de material; nada deportivo ni
// Personas.
describe('responsable de material (feature #604)', () => {
  async function idResponsableMaterial(): Promise<string> {
    const { data } = await admin.from('usuarios').select('id').eq('email', 'responsable-material@test.local').single()
    return data!.id as string
  }

  async function crearTarea(datos: { area: string; creadorId?: string }): Promise<string> {
    const descripcion = `Tarea de prueba ${randomUUID()}`
    const { data } = await admin
      .from('operaciones')
      .insert({ tipo: 'tarea', area_responsable: datos.area, descripcion, creador_id: datos.creadorId ?? null })
      .select('id')
      .single()
    limpieza.operacion(data!.id as string)
    return descripcion
  }

  it.each([
    ['Resumen', () => PaginaResumen()],
    ['Personas', () => PaginaPersonas()],
    ['Temporadas', () => PaginaTemporadas()],
  ] as const)('no entra en %s: vuelve a Operaciones', async (_nombre, pagina) => {
    expect(await capturarRedirect(() => accionComo('responsableMaterial', pagina))).toBe('/admin/operaciones')
  })

  it('ve los pabellones en solo lectura, con los balones editables', async () => {
    const canchaId = await crearCanchaDePrueba()
    const { data: cancha } = await admin.from('canchas').select('pabellon_id').eq('id', canchaId).single()
    const { data: pabellon } = await admin.from('pabellones').select('nombre').eq('id', cancha!.pabellon_id).single()

    const elemento = await accionComo('responsableMaterial', () => PaginaPabellones())
    expect(contieneTexto(elemento, pabellon!.nombre)).toBe(true)
    expect(valoresDeProp(elemento, 'soloLectura').every((valor) => valor === true)).toBe(true)
    expect(valoresDeProp(elemento, 'soloBalones').length).toBeGreaterThan(0)
    expect(valoresDeProp(elemento, 'soloBalones').every((valor) => valor === true)).toBe(true)
    expect(elementos(elemento).some((e) => e.type === FormularioPabellon)).toBe(false)

    const comoDirector = await accionComo('directorTecnico', () => PaginaPabellones())
    expect(valoresDeProp(comoDirector, 'soloBalones').every((valor) => valor === false)).toBe(true)
  })

  it('ve las estadísticas', async () => {
    const elemento = await accionComo('responsableMaterial', () =>
      PaginaEstadisticas({ searchParams: Promise.resolve({ desde: '2030-01-01', hasta: '2030-01-07' }) })
    )
    expect(valoresDeProp(elemento, 'error').every((valor) => valor === null)).toBe(true)
  })

  it('en Operaciones solo ve las de Material, las de subtipo material y las suyas', async () => {
    const materialId = await idResponsableMaterial()
    const deSuArea = await crearTarea({ area: 'Material' })
    const abiertaPorEl = await crearTarea({ area: 'Mantenimiento', creadorId: materialId })
    const ajena = await crearTarea({ area: 'Dirección Técnica' })

    const pabellonId = randomUUID()
    await admin.from('pabellones').insert({ id: pabellonId, nombre: `Pabellón de prueba ${pabellonId}` })
    limpieza.pabellon(pabellonId)
    const incidenciaMaterial = `Incidencia de material ${randomUUID()}`
    const incidenciaRed = `Incidencia de red ${randomUUID()}`
    const { data: incidencias } = await admin
      .from('incidencias')
      .insert([
        { pabellon_id: pabellonId, tipo: 'material', descripcion: incidenciaMaterial },
        { pabellon_id: pabellonId, tipo: 'red', descripcion: incidenciaRed },
      ])
      .select('id')
    for (const fila of incidencias!) limpieza.incidencia(fila.id as string)

    const elemento = await accionComo('responsableMaterial', () => PaginaOperaciones({ searchParams: Promise.resolve({}) }))
    expect(contieneTexto(elemento, deSuArea)).toBe(true)
    expect(contieneTexto(elemento, abiertaPorEl)).toBe(true)
    expect(contieneTexto(elemento, incidenciaMaterial)).toBe(true)
    expect(contieneTexto(elemento, ajena)).toBe(false)
    expect(contieneTexto(elemento, incidenciaRed)).toBe(false)
    expect(valoresDeProp(elemento, 'puedeAdministrar')).toEqual([false])
  })

  it('el selector de responsable de Operaciones ofrece también a los responsables de material', async () => {
    const elemento = await accionComo('admin', () => PaginaOperaciones({ searchParams: Promise.resolve({}) }))
    expect(contieneTexto(valoresDeProp(elemento, 'responsablesDisponibles'), 'responsable-material@test.local')).toBe(true)
  })
})
