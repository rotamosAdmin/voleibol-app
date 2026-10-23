import { NextResponse } from 'next/server'
import { DURACION_ENTRENAMIENTO_MAXIMA_MINUTOS } from '@/lib/duracionEntrenamiento'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { comprobarPermiso } from '@/lib/auth/permisos'
import { fechaHoyEnZonaClub } from '@/lib/zonaHoraria'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { leerCSV } from '@/lib/csv'
import { parejaCompartible, type HorarioCandidatoComparticion } from '@/lib/comparticionHorarios'
import { actualizarComparticionHorario } from '@/lib/db/comparticionHorarios'
import { obtenerZonaClub } from '@/lib/club'
import { datosSeguros, traducirErrorBD } from '@/lib/actions/erroresBD'

const DIAS_TEXTO: Record<string, number> = {
  domingo: 0, lunes: 1, martes: 2, miercoles: 3, miércoles: 3,
  jueves: 4, viernes: 5, sabado: 6, sábado: 6,
}

function aMinutos(horaHHMM: string): number {
  const [h, m] = horaHHMM.split(':').map(Number)
  return h * 60 + m
}

// Duración real entre dos horas del día, contemplando que el entrenamiento
// cruce la medianoche (p. ej. 23:30 a 00:30 son 60 minutos, no un valor
// negativo). Aritmética pura sobre las horas del CSV — no depende de la
// hora ni la zona horaria del servidor.
function duracionEnMinutos(horaInicio: string, horaFin: string): number {
  if (horaInicio === horaFin) return 0
  const diferencia = aMinutos(horaFin) - aMinutos(horaInicio)
  return diferencia > 0 ? diferencia : diferencia + 1440
}

// Dos horarios semanales se solapan aunque tengan días de la semana
// distintos, si uno de ellos cruza la medianoche: un horario del lunes que
// termina el martes de madrugada puede coincidir con uno del propio martes.
// inicio/fin son minutos "en bruto" (fin puede superar 1440 si cruza la
// medianoche). Solo hace falta comparar días iguales o consecutivos — con
// más de 24h de diferencia no pueden solaparse.
function seSolapanHorarios(
  diaA: number, inicioA: number, finA: number,
  diaB: number, inicioB: number, finB: number
): boolean {
  const diasPorDelante = ((diaB - diaA) % 7 + 7) % 7 // cuántos días después de A cae B
  if (diasPorDelante === 0) return inicioA < finB && inicioB < finA
  if (diasPorDelante === 1) return inicioA < finB + 1440 && inicioB + 1440 < finA
  if (diasPorDelante === 6) return inicioA < finB - 1440 && inicioB - 1440 < finA
  return false
}

function horaValida(hora: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(hora)
}

type EquipoFila = { id: string; nombre: string; temporada_cerrada: boolean; temporada_nombre: string }
type PabellonFila = { id: string; nombre: string; disponible: boolean }
type CanchaFila = { id: string; nombre: string; pabellon_id: string; disponible: boolean }
type EntrenadorFila = { id: string; nombre: string }
type HorarioExistenteFila = {
  id: string
  cancha_id: string
  equipo_id: string
  dia_semana: number
  hora_inicio: string
  duracion_minutos: number | null
  vigente_desde: string
  vigente_hasta: string | null
  compartido_con_id: string | null
}

export async function POST(peticion: Request) {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) {
    return NextResponse.json({ error: 'No autenticado' }, { status: 401 })
  }

  const datosIniciales = await conTransaccion(async (client) => {
    if (!(await comprobarPermiso(client, 'gestionarDeportivo'))) return { esAdmin: false as const }

    // Un mismo client de `pg` solo puede tener una consulta en vuelo a la
    // vez (a diferencia de supabase-js, donde cada llamada usaba su propia
    // conexión HTTP) — las 5 lecturas van secuenciales, no en Promise.all.
    const { rows: equipos } = await client.query<EquipoFila>(
      `select e.id, e.nombre, t.cerrada as temporada_cerrada, t.nombre as temporada_nombre
         from equipos e
         join temporadas t on t.id = e.temporada_id`
    )
    const { rows: pabellones } = await client.query<PabellonFila>('select id, nombre, disponible from pabellones')
    const { rows: canchas } = await client.query<CanchaFila>('select id, nombre, pabellon_id, disponible from canchas')
    const { rows: entrenadores } = await client.query<EntrenadorFila>(
      `select u.id, p.nombre
         from usuarios u
         join personas p on p.id = u.persona_id
         join persona_roles pr on pr.persona_id = p.id and pr.rol = 'entrenador'
        where u.activo = true`
    )
    const { rows: horariosExistentes } = await client.query<HorarioExistenteFila>(
      `select id, cancha_id, equipo_id, dia_semana, hora_inicio, duracion_minutos, compartido_con_id,
              vigente_desde::text as vigente_desde, vigente_hasta::text as vigente_hasta
         from horarios_planificados`
    )

    return { esAdmin: true as const, equipos, pabellones, canchas, entrenadores, horariosExistentes }
  }, usuarioId)

  if (!datosIniciales.esAdmin) {
    return NextResponse.json({ error: 'Solo un administrador puede importar' }, { status: 403 })
  }
  const { equipos, pabellones, canchas, entrenadores, horariosExistentes } = datosIniciales

  const { contenidoCSV } = await peticion.json()
  if (!contenidoCSV) {
    return NextResponse.json({ error: 'No se ha recibido ningún archivo' }, { status: 400 })
  }

  const filas = leerCSV(contenidoCSV)
  if (filas.length < 2) {
    return NextResponse.json({ error: 'El archivo está vacío o no tiene filas de datos' }, { status: 400 })
  }

  const cabecera = filas[0].map((c) => c.trim().toLowerCase())
  const columnas = ['equipo', 'dia_semana', 'hora_inicio', 'hora_fin', 'pabellon', 'cancha', 'entrenador']
  const indices = columnas.map((c) => cabecera.indexOf(c))

  if (indices.some((i) => i === -1)) {
    return NextResponse.json({
      error: `La cabecera del CSV debe tener exactamente estas columnas: ${columnas.join(', ')}`,
    }, { status: 400 })
  }

  const buscarEquipo = (nombre: string) =>
    equipos.find((e) => e.nombre.trim().toLowerCase() === nombre.trim().toLowerCase())

  const buscarPabellon = (nombre: string) =>
    pabellones.find((p) => p.nombre.trim().toLowerCase() === nombre.trim().toLowerCase())

  const buscarEntrenador = (nombre: string) =>
    entrenadores.find((e) => e.nombre.trim().toLowerCase() === nombre.trim().toLowerCase())

  const zona = await obtenerZonaClub()
  const { fechaISO: hoyISO } = fechaHoyEnZonaClub(zona)

  const resultados: { fila: number; estado: 'ok' | 'aviso' | 'error'; mensaje: string }[] = []
  const nuevosParaConflicto: {
    id: string; cancha_id: string; equipo_id: string; dia_semana: number; inicio: number; fin: number; fila: number
    hora_inicio: string; compartido_con_id: string | null
  }[] = []
  const nombreEquipoPorId = new Map(equipos.map((e) => [e.id, e.nombre]))

  const filasDatos = filas.slice(1)

  for (let idx = 0; idx < filasDatos.length; idx++) {
    const numeroFila = idx + 2 // +2: la fila 1 es la cabecera, y es 1-indexado para el usuario
    const cols = filasDatos[idx]
    const valor = (nombreColumna: string) => (cols[indices[columnas.indexOf(nombreColumna)]] ?? '').trim()

    const nombreEquipo = valor('equipo')
    const nombreDiaTexto = valor('dia_semana')
    const horaInicio = valor('hora_inicio')
    const horaFin = valor('hora_fin')
    const nombrePabellon = valor('pabellon')
    const nombreCancha = valor('cancha')
    const nombreEntrenador = valor('entrenador')

    if (!nombreEquipo || !nombreDiaTexto || !horaInicio || !horaFin || !nombrePabellon || !nombreCancha || !nombreEntrenador) {
      resultados.push({ fila: numeroFila, estado: 'error', mensaje: 'Faltan datos en alguna columna.' })
      continue
    }

    const equipo = buscarEquipo(nombreEquipo)
    if (!equipo) {
      resultados.push({ fila: numeroFila, estado: 'error', mensaje: `No existe ningún equipo llamado "${nombreEquipo}".` })
      continue
    }

    // Issue #361 ("histórico inmutable"): mismo criterio que la comprobación
    // de pabellón/cancha disponible de más abajo — bloqueante, no solo aviso.
    if (equipo.temporada_cerrada) {
      resultados.push({ fila: numeroFila, estado: 'error', mensaje: `La temporada "${equipo.temporada_nombre}" de "${nombreEquipo}" está cerrada.` })
      continue
    }

    const diaSemana = DIAS_TEXTO[nombreDiaTexto.trim().toLowerCase()]
    if (diaSemana === undefined) {
      resultados.push({ fila: numeroFila, estado: 'error', mensaje: `"${nombreDiaTexto}" no es un día de la semana válido (usa Lunes, Martes...).` })
      continue
    }

    if (!horaValida(horaInicio) || !horaValida(horaFin)) {
      resultados.push({ fila: numeroFila, estado: 'error', mensaje: 'La hora debe tener formato HH:MM (ej. 17:00).' })
      continue
    }

    const inicioMin = aMinutos(horaInicio)
    const duracionMin = duracionEnMinutos(horaInicio, horaFin)

    if (duracionMin <= 0) {
      resultados.push({ fila: numeroFila, estado: 'error', mensaje: 'La hora de fin debe ser distinta de la hora de inicio.' })
      continue
    }

    if (duracionMin > DURACION_ENTRENAMIENTO_MAXIMA_MINUTOS) {
      resultados.push({ fila: numeroFila, estado: 'error', mensaje: 'Un entrenamiento no puede durar más de 3 horas.' })
      continue
    }

    const finMin = inicioMin + duracionMin

    const pabellon = buscarPabellon(nombrePabellon)
    if (!pabellon) {
      resultados.push({ fila: numeroFila, estado: 'error', mensaje: `No existe ningún pabellón llamado "${nombrePabellon}".` })
      continue
    }

    const cancha = canchas.find(
      (c) => c.pabellon_id === pabellon.id && c.nombre.trim().toLowerCase() === nombreCancha.trim().toLowerCase()
    )
    if (!cancha) {
      resultados.push({ fila: numeroFila, estado: 'error', mensaje: `El pabellón "${nombrePabellon}" no tiene ninguna cancha llamada "${nombreCancha}".` })
      continue
    }

    const entrenador = buscarEntrenador(nombreEntrenador)
    if (!entrenador) {
      resultados.push({ fila: numeroFila, estado: 'error', mensaje: `No existe ningún entrenador llamado "${nombreEntrenador}".` })
      continue
    }

    // Issue #260: primera comprobación "dura" (bloqueante) de horario de la
    // app — el resto de solapamientos de más abajo solo avisan o rechazan
    // por colisión, nunca por el estado del recurso en sí. pabellon.disponible
    // AND cancha.disponible, igual que el resto de puntos de escritura
    // (issue #258, no se propaga de pabellón a cancha).
    if (!pabellon.disponible) {
      resultados.push({ fila: numeroFila, estado: 'error', mensaje: `El pabellón "${nombrePabellon}" no está disponible (cerrado).` })
      continue
    }
    if (!cancha.disponible) {
      resultados.push({ fila: numeroFila, estado: 'error', mensaje: `La cancha "${nombreCancha}" no está disponible (cerrada).` })
      continue
    }

    // Comprobar solapamiento con horarios YA existentes en esa cancha — un
    // horario que cruza la medianoche puede solaparse con uno del día
    // anterior o del siguiente, no solo del mismo día de la semana (bug #10).
    const conflictosExistentes = horariosExistentes.filter((h) => {
      if (h.cancha_id !== cancha.id) return false
      const activo = h.vigente_desde <= hoyISO && (!h.vigente_hasta || h.vigente_hasta >= hoyISO)
      if (!activo) return false
      const hInicio = aMinutos(h.hora_inicio.slice(0, 5))
      const hFin = hInicio + (h.duracion_minutos ?? 90)
      return seSolapanHorarios(diaSemana, inicioMin, finMin, h.dia_semana, hInicio, hFin)
    })

    // Comprobar solapamiento con otras filas de este mismo CSV
    const conflictosEnLote = nuevosParaConflicto.filter((n) =>
      n.cancha_id === cancha.id &&
      seSolapanHorarios(diaSemana, inicioMin, finMin, n.dia_semana, n.inicio, n.fin)
    )

    // Feature #827: si coincide exactamente con un único horario de otro
    // equipo (existente o de una fila anterior), se importa como
    // entrenamiento compartido, con aviso. Cualquier otro solape en la
    // cancha sigue rechazando la fila.
    const candidatos: HorarioCandidatoComparticion[] = [
      ...conflictosExistentes,
      ...conflictosEnLote.map((n) => ({ ...n, duracion_minutos: n.fin - n.inicio })),
    ]
    const pareja = parejaCompartible(candidatos, {
      equipoId: equipo.id, diaSemana, horaInicio, duracionMinutos: duracionMin,
    })
    if (!pareja && conflictosExistentes.length > 0) {
      resultados.push({ fila: numeroFila, estado: 'error', mensaje: 'Se solapa con un horario ya existente en esa cancha.' })
      continue
    }
    if (!pareja && conflictosEnLote.length > 0) {
      resultados.push({ fila: numeroFila, estado: 'error', mensaje: `Se solapa con la fila ${conflictosEnLote[0].fila} de este mismo archivo.` })
      continue
    }

    // Issue #164: el propio equipo ya entrena a la vez en OTRA cancha — no
    // bloquea la importación de esta fila (un equipo puede desdoblarse en
    // dos pistas a propósito), solo se deja constancia como aviso.
    const avisoEquipoExistente = horariosExistentes.find((h) => {
      if (h.equipo_id !== equipo.id || h.cancha_id === cancha.id) return false
      const activo = h.vigente_desde <= hoyISO && (!h.vigente_hasta || h.vigente_hasta >= hoyISO)
      if (!activo) return false
      const hInicio = aMinutos(h.hora_inicio.slice(0, 5))
      const hFin = hInicio + (h.duracion_minutos ?? 90)
      return seSolapanHorarios(diaSemana, inicioMin, finMin, h.dia_semana, hInicio, hFin)
    })
    const avisoEquipoEnLote = nuevosParaConflicto.find((n) =>
      n.equipo_id === equipo.id && n.cancha_id !== cancha.id &&
      seSolapanHorarios(diaSemana, inicioMin, finMin, n.dia_semana, n.inicio, n.fin)
    )
    const avisoSolape = avisoEquipoExistente
      ? 'Este equipo ya tiene otro horario planificado en otra cancha que se solapa.'
      : avisoEquipoEnLote
        ? `Este equipo se solapa con la fila ${avisoEquipoEnLote.fila} de este mismo archivo, en otra cancha.`
        : null
    const avisoCompartido = pareja
      ? `Entrenamiento compartido con ${nombreEquipoPorId.get(pareja.equipo_id) ?? 'otro equipo'}.`
      : null
    const avisoEquipo = [avisoCompartido, avisoSolape].filter(Boolean).join(' ') || null

    // Cada fila válida se inserta en su propia transacción — así un error
    // inesperado de Postgres en una fila (poco probable: equipo/cancha/
    // entrenador y conflictos ya se validaron arriba) no aborta ni bloquea
    // la inserción de las demás filas del mismo archivo.
    let nuevoId: string
    try {
      nuevoId = await conTransaccion(async (client) => {
        const { rows } = await client.query<{ id: string }>(
          // Feature #75: el horario importado vence al acabar la temporada de su equipo.
          `insert into horarios_planificados (equipo_id, cancha_id, dia_semana, hora_inicio, duracion_minutos, entrenador_habitual_id, vigente_hasta)
           values ($1, $2, $3, $4, $5, $6, (select t.fecha_fin from equipos e join temporadas t on t.id = e.temporada_id where e.id = $1))
           returning id`,
          [equipo.id, cancha.id, diaSemana, horaInicio, duracionMin, entrenador.id]
        )
        if (pareja) await actualizarComparticionHorario(client, rows[0].id, pareja.id)
        return rows[0].id
      }, usuarioId)
    } catch (errorInsercion) {
      console.error('Error al guardar la fila importada:', datosSeguros(errorInsercion))
      resultados.push({ fila: numeroFila, estado: 'error', mensaje: traducirErrorBD(errorInsercion, 'No se ha podido guardar. Inténtalo de nuevo.') })
      continue
    }

    if (pareja) {
      // La pareja ya comparte: que una fila posterior no pueda compartir con ella.
      const enlazada = [...horariosExistentes, ...nuevosParaConflicto].find((h) => h.id === pareja.id)
      if (enlazada) enlazada.compartido_con_id = nuevoId
    }
    nuevosParaConflicto.push({
      id: nuevoId, cancha_id: cancha.id, equipo_id: equipo.id, dia_semana: diaSemana, inicio: inicioMin, fin: finMin, fila: numeroFila,
      hora_inicio: horaInicio, compartido_con_id: pareja?.id ?? null,
    })
    resultados.push(
      avisoEquipo
        ? { fila: numeroFila, estado: 'aviso', mensaje: `${nombreEquipo} — ${nombreDiaTexto} ${horaInicio}-${horaFin}. ${avisoEquipo}` }
        : { fila: numeroFila, estado: 'ok', mensaje: `${nombreEquipo} — ${nombreDiaTexto} ${horaInicio}-${horaFin}` }
    )
  }

  const okCount = resultados.filter((r) => r.estado === 'ok').length
  const avisoCount = resultados.filter((r) => r.estado === 'aviso').length
  const errorCount = resultados.filter((r) => r.estado === 'error').length

  return NextResponse.json({ total: resultados.length, ok: okCount, avisos: avisoCount, errores: errorCount, resultados })
}
