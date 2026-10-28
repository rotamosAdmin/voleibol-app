import { crearTransportador, remitente } from './email/transportador'
import { conTransaccionSistema } from './db/conTransaccion'
import { obtenerClubActual } from './club'
import { obtenerColoresEmail } from './email/coloresEmail'
import { componerEmail, etiquetaEmail, filaEmail, notaEmail, parrafoEmail } from './email/plantilla'
import { etiquetaMotivoCancelacion } from './motivosCancelacion'
import { etiquetaMotivoDeshacerCancelacion } from './motivosDeshacerCancelacion'
import { fechaHoyEnZonaClub } from './zonaHoraria'
import { fechaHoraCompleta, fechaNumerica, horaEnZona } from './formatoFecha'
import { obtenerZonaClub } from './club'
import { nombreDia } from './diasSemana'
import { destinatariosParaEnvio, type ResultadoNotificacion } from './notificacionesComun'
import { DURACION_ENTRENAMIENTO_POR_DEFECTO_MINUTOS } from '@/lib/duracionEntrenamiento'

/**
 * A partir de la fecha/hora de inicio de un entrenamiento y su duración
 * (issue #99), calcula el día de la semana, el rango "hora inicio–hora fin"
 * y el texto de duración para los emails de hueco liberado/ocupado.
 * Suma minutos reales sobre el Date (no aritmética de strings "HH:MM"),
 * así que un entrenamiento que cruza la medianoche calcula bien la hora de
 * fin sin necesitar la función duracionEnMinutos() ya duplicada en el resto
 * de la app (issue #10). Todo en la zona del club, no en la del servidor.
 */
function formatearFechaHoraCompleta(
  fechaHoraISO: string,
  duracionMinutos: number | null,
  zona: string
): { fechaConDia: string; rangoHoras: string; duracionTexto: string | null } {
  const inicio = new Date(fechaHoraISO)
  const duracion = duracionMinutos ?? DURACION_ENTRENAMIENTO_POR_DEFECTO_MINUTOS

  const { diaSemana } = fechaHoyEnZonaClub(zona, inicio)
  const horaInicio = horaEnZona(inicio, zona)
  const fechaConDia = `${nombreDia(diaSemana).toLowerCase()}, ${fechaNumerica(inicio, zona)}`

  const fin = new Date(inicio.getTime() + duracion * 60000)
  const horaFin = horaEnZona(fin, zona)

  return {
    fechaConDia,
    rangoHoras: `${horaInicio}–${horaFin}`,
    duracionTexto: `${duracion} min`,
  }
}

async function obtenerEmailPerfil(id: string): Promise<string | null> {
  const fila = await conTransaccionSistema(async (client) => {
    const { rows } = await client.query('select email from usuarios_completos where id = $1', [id])
    return rows[0] ?? null
  })
  return fila?.email ?? null
}

/**
 * Avisa al entrenador que pierde la sesión de hoy porque el admin ha
 * cambiado el entrenador habitual del horario planificado y ha elegido
 * aplicarlo también a la sesión de hoy (issue #79, caso B — "cambiar
 * también esta sesión"), sustituyendo una reasignación manual previa. A
 * diferencia de notificarHuecoLiberado()/notificarHuecoOcupado(), no hay
 * cancelación ni hueco libre: es el mismo entrenamiento, con otro
 * entrenador. Se dirige solo al entrenador saliente, resolviendo su email
 * vía lib/db/ (nunca expuesto al llamador; techdebt #176).
 */
export async function notificarCambioEntrenadorSesion(datos: {
  entrenadorAnteriorId: string
  entrenadorNuevoNombre: string
  equipoNombre: string
  pabellonNombre: string | null
  canchaNombre: string | null
  fechaHora: string
}): Promise<ResultadoNotificacion> {
  const destinatario = await obtenerEmailPerfil(datos.entrenadorAnteriorId)

  if (!destinatario) {
    return { ok: true, aviso: 'El entrenador saliente no tiene email configurado' }
  }

  const contexto = `${datos.equipoNombre} · ${datos.pabellonNombre ?? ''} ${datos.canchaNombre ?? ''}`.trim()
  const fecha = fechaHoraCompleta(datos.fechaHora, await obtenerZonaClub())

  const textoPlano = [
    'Un administrador ha cambiado el entrenador de una planificación y esto afecta al entrenamiento de hoy.',
    '',
    `Entrenamiento: ${contexto}`,
    `Fecha y hora: ${fecha}`,
    `Ya no lo llevas tú: a partir de ahora lo lleva ${datos.entrenadorNuevoNombre}.`,
  ].join('\n')

  const colores = await obtenerColoresEmail()
  const cuerpo = [
    parrafoEmail(
      'Un administrador ha cambiado el entrenador habitual de esta planificación y ha decidido que también afecte al entrenamiento de hoy.',
    ),
    filaEmail('Fecha y hora', fecha, { margen: '8px 0 0' }),
    filaEmail('Ya no lo llevas tú', `a partir de ahora lo lleva ${datos.entrenadorNuevoNombre}.`, { margen: '2px 0 0' }),
  ].join('\n')
  const { text, html } = componerEmail({
    colores,
    titulo: '🔄 Cambio de entrenador para hoy',
    subtitulo: contexto,
    texto: textoPlano,
    cuerpo,
  })

  const club = await obtenerClubActual()

  try {
    await crearTransportador().sendMail({
      from: remitente(club.nombre),
      ...destinatariosParaEnvio([destinatario]),
      subject: `Ya no llevas el entrenamiento de hoy — ${contexto}`,
      text,
      html,
    })
  } catch (e) {
    return { ok: false, status: 500, error: 'No se ha podido enviar el email: ' + (e as Error).message }
  }

  return { ok: true }
}

async function obtenerDestinatariosEntrenadores(excluirId: string): Promise<string[]> {
  const filas = await conTransaccionSistema(async (client) => {
    const { rows } = await client.query(
      `select u.email
         from usuarios_completos u
         join persona_roles pr on pr.persona_id = u.persona_id and pr.rol = 'entrenador'
        where u.activo = true and u.id != $1`,
      [excluirId]
    )
    return rows
  })
  return filas.map((f) => f.email).filter(Boolean) as string[]
}

/**
 * Envía a todos los entrenadores activos (salvo quien cancela) el aviso de
 * que un hueco de entrenamiento ha quedado libre. Puramente informativo: si
 * alguien quiere aprovecharlo, tiene que crear un entrenamiento puntual a
 * mano — no hay ningún enlace ni acción automática en el email, a propósito
 * (evita que dos entrenadores "reclamen" el mismo hueco a la vez).
 */
export async function notificarHuecoLiberado(datos: {
  equipoNombre: string
  pabellonNombre: string | null
  canchaNombre: string | null
  fechaHora: string
  duracionMinutos: number | null
  motivo: string | null
  canceladoPorId: string
}): Promise<ResultadoNotificacion> {
  const destinatarios = await obtenerDestinatariosEntrenadores(datos.canceladoPorId)

  if (destinatarios.length === 0) {
    return { ok: true, aviso: 'No hay otros entrenadores activos a los que avisar' }
  }

  const contexto = `${datos.equipoNombre} · ${datos.pabellonNombre ?? ''} ${datos.canchaNombre ?? ''}`.trim()
  const { fechaConDia, rangoHoras, duracionTexto } = formatearFechaHoraCompleta(datos.fechaHora, datos.duracionMinutos, await obtenerZonaClub())
  const motivoLegible = etiquetaMotivoCancelacion(datos.motivo)

  const textoPlano = [
    'Se ha cancelado un entrenamiento y ha quedado libre un hueco de cancha.',
    '',
    `Entrenamiento cancelado: ${contexto}`,
    `Fecha y hora: ${fechaConDia}, ${rangoHoras}${duracionTexto ? ` (${duracionTexto})` : ''}`,
    `Motivo: ${motivoLegible}`,
    '',
    'Si quieres aprovechar el hueco, tienes que crear tu propio entrenamiento puntual en esa cancha y horario desde la app.',
  ].join('\n')

  const colores = await obtenerColoresEmail()
  const cuerpo = [
    filaEmail('Fecha y hora', `${fechaConDia}, ${rangoHoras}`, {
      detalle: duracionTexto ? etiquetaEmail(colores, duracionTexto) : '',
    }),
    filaEmail('Motivo de la cancelación', motivoLegible, { margen: '0 0 16px' }),
    notaEmail(
      colores,
      'Si quieres aprovechar el hueco, tienes que crear tu propio entrenamiento puntual en esa cancha y horario desde la app.',
    ),
  ].join('\n')
  const { text, html } = componerEmail({
    colores,
    titulo: '📅 Hueco de entrenamiento libre',
    subtitulo: contexto,
    texto: textoPlano,
    cuerpo,
  })

  const club = await obtenerClubActual()

  try {
    await crearTransportador().sendMail({
      from: remitente(club.nombre),
      ...destinatariosParaEnvio(destinatarios),
      subject: `Hueco de entrenamiento libre — ${contexto}`,
      text,
      html,
    })
  } catch (e) {
    return { ok: false, status: 500, error: 'No se ha podido enviar el email: ' + (e as Error).message }
  }

  return { ok: true }
}

/**
 * Envía a todos los entrenadores activos (salvo quien deshace) el aviso de
 * que un hueco que se había dado por libre ya no lo está — el entrenamiento
 * finalmente sí se va a realizar. Contrapartida de notificarHuecoLiberado(),
 * se dispara al deshacer una cancelación mientras el hueco seguía libre.
 */
export async function notificarHuecoOcupado(datos: {
  equipoNombre: string
  pabellonNombre: string | null
  canchaNombre: string | null
  fechaHora: string
  duracionMinutos: number | null
  motivo: string | null
  deshechoPorId: string
}): Promise<ResultadoNotificacion> {
  const destinatarios = await obtenerDestinatariosEntrenadores(datos.deshechoPorId)

  if (destinatarios.length === 0) {
    return { ok: true, aviso: 'No hay otros entrenadores activos a los que avisar' }
  }

  const contexto = `${datos.equipoNombre} · ${datos.pabellonNombre ?? ''} ${datos.canchaNombre ?? ''}`.trim()
  const { fechaConDia, rangoHoras, duracionTexto } = formatearFechaHoraCompleta(datos.fechaHora, datos.duracionMinutos, await obtenerZonaClub())
  const motivoLegible = etiquetaMotivoDeshacerCancelacion(datos.motivo)

  const textoPlano = [
    'Un hueco de cancha que se había dado por libre ya no está disponible: el entrenamiento finalmente sí se va a realizar.',
    '',
    `Entrenamiento: ${contexto}`,
    `Fecha y hora: ${fechaConDia}, ${rangoHoras}${duracionTexto ? ` (${duracionTexto})` : ''}`,
    `Motivo: ${motivoLegible}`,
  ].join('\n')

  const colores = await obtenerColoresEmail()
  const cuerpo = [
    parrafoEmail('El hueco que se había avisado como libre ya no lo está: el entrenamiento finalmente sí se va a realizar.'),
    filaEmail('Fecha y hora', `${fechaConDia}, ${rangoHoras}`, {
      margen: '8px 0 0',
      detalle: duracionTexto ? etiquetaEmail(colores, duracionTexto) : '',
    }),
    filaEmail('Motivo', motivoLegible, { margen: '2px 0 0' }),
  ].join('\n')
  const { text, html } = componerEmail({
    colores,
    titulo: '🔒 Hueco de entrenamiento ya no disponible',
    subtitulo: contexto,
    texto: textoPlano,
    cuerpo,
  })

  const club = await obtenerClubActual()

  try {
    await crearTransportador().sendMail({
      from: remitente(club.nombre),
      ...destinatariosParaEnvio(destinatarios),
      subject: `Hueco de entrenamiento ya no disponible — ${contexto}`,
      text,
      html,
    })
  } catch (e) {
    return { ok: false, status: 500, error: 'No se ha podido enviar el email: ' + (e as Error).message }
  }

  return { ok: true }
}
