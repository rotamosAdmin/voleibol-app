import { crearTransportador, remitente } from './email/transportador'
import { textoContraRival } from '@/lib/partidos/descanso'
import { conTransaccionSistema } from './db/conTransaccion'
import { obtenerClubActual } from './club'
import { obtenerColoresEmail } from './email/coloresEmail'
import { pieEmail } from './email/pieEmail'
import { descargarFotoIncidencia } from './fotoIncidencia'
import { etiquetaMotivoCancelacion } from './motivosCancelacion'
import { etiquetaMotivoDeshacerCancelacion } from './motivosDeshacerCancelacion'
import { fechaHoyEnZonaClub } from './zonaHoraria'
import { nombreDia } from './diasSemana'

const TIPOS: Record<string, string> = {
  red: 'Red',
  poste: 'Poste',
  material: 'Material',
  otra: 'Otra',
  conflicto_horario: 'Conflicto de horario',
}

// Evita que un texto con < > & rompa el HTML del correo o inyecte nada raro
function escaparHtml(texto: string): string {
  return texto
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

type NombreUbicacion = { nombre: string | null }

// Forma anidada que reconstruyen notificarIncidencia() y
// notificarConflictoResuelto() a partir de su fila.
type ContextoIncidencia = {
  sesiones: { equipos: NombreUbicacion | null; canchas: NombreUbicacion & { pabellones: NombreUbicacion | null } | null } | null
  partidos: { rival: string | null; equipos: NombreUbicacion | null; canchas: NombreUbicacion & { pabellones: NombreUbicacion | null } | null } | null
  pabellones: NombreUbicacion | null
  canchas: NombreUbicacion | null
}

function construirContexto(incidencia: ContextoIncidencia): string {
  if (incidencia.sesiones) {
    const s = incidencia.sesiones
    return `${s.equipos?.nombre ?? '—'} · ${s.canchas?.pabellones?.nombre ?? ''} ${s.canchas?.nombre ?? ''} (entrenamiento)`
  }
  if (incidencia.partidos) {
    const p = incidencia.partidos
    return `${textoContraRival(p.equipos?.nombre ?? '—', p.rival)} · ${p.canchas?.pabellones?.nombre ?? ''} ${p.canchas?.nombre ?? ''} (partido)`
  }
  return `${incidencia.pabellones?.nombre ?? '—'} ${incidencia.canchas?.nombre ?? ''} (general)`
}

async function obtenerDestinatariosAdmin(): Promise<string[]> {
  const filas = await conTransaccionSistema(async (client) => {
    const { rows } = await client.query(
      `select u.email
         from usuarios u
         join persona_roles pr on pr.persona_id = u.persona_id and pr.rol = 'admin'`
    )
    return rows
  })
  return filas.map((f) => f.email).filter(Boolean) as string[]
}

// Identificador del adjunto que el HTML del aviso de incidencia incrusta.
const CID_FOTO_INCIDENCIA = 'foto-incidencia'

type ResultadoNotificacion =
  | { ok: true; aviso?: string }
  | { ok: false; status: number; error: string }

// Issue #92: con 2+ destinatarios ninguna dirección debe quedar visible para
// los demás — todas van en CCO y "Para" queda vacío (correo válido, mismo
// comportamiento que permite Gmail al enviar solo con copia oculta). Con 1
// solo destinatario se mantiene el comportamiento anterior (va en "Para").
function destinatariosParaEnvio(direcciones: string[]): { to?: string; bcc?: string } {
  if (direcciones.length <= 1) {
    return { to: direcciones[0] }
  }
  return { bcc: direcciones.join(',') }
}

/**
 * Envía a todos los admins el email de aviso de una incidencia recién
 * creada. Se usa tanto desde la ruta API (cuando la reporta un entrenador
 * desde el formulario) como directamente desde el servidor (cuando la crea
 * el propio sistema al detectar un conflicto de horario) — no depende de
 * ninguna petición HTTP ni del cliente de quien la dispara: lee la
 * incidencia directamente vía lib/db/, igual que notificarConflictoResuelto()
 * (techdebt #176).
 */
export async function notificarIncidencia(incidenciaId: string): Promise<ResultadoNotificacion> {
  const fila = await conTransaccionSistema(async (client) => {
    const { rows } = await client.query(
      `select
         i.tipo, o.descripcion, i.foto_ruta, i.foto_error, o.fecha_hora,
         repp.nombre as reportado_por_nombre,
         seq.nombre as sesion_equipo_nombre, sca.nombre as sesion_cancha_nombre, spa.nombre as sesion_pabellon_nombre,
         p.rival as partido_rival, peq.nombre as partido_equipo_nombre, pca.nombre as partido_cancha_nombre, ppa.nombre as partido_pabellon_nombre,
         gpa.nombre as general_pabellon_nombre, gca.nombre as general_cancha_nombre
       from incidencias i
       join operaciones o on o.id = i.operacion_id
       left join usuarios repu on repu.id = o.creador_id
       left join personas repp on repp.id = repu.persona_id
       left join sesiones s on s.id = o.sesion_id
       left join eventos se on se.id = s.evento_id
       left join equipos seq on seq.id = se.equipo_id
       left join canchas sca on sca.id = se.cancha_id
       left join pabellones spa on spa.id = coalesce(sca.pabellon_id, se.pabellon_id)
       left join partidos p on p.id = o.partido_id
       left join eventos pe on pe.id = p.evento_id
       left join equipos peq on peq.id = pe.equipo_id
       left join canchas pca on pca.id = pe.cancha_id
       left join pabellones ppa on ppa.id = coalesce(pca.pabellon_id, pe.pabellon_id)
       left join pabellones gpa on gpa.id = o.pabellon_id
       left join canchas gca on gca.id = o.cancha_id
       where i.id = $1`,
      [incidenciaId]
    )
    return rows[0] ?? null
  })

  if (!fila) {
    return { ok: false, status: 404, error: 'No se ha podido leer la incidencia' }
  }

  // Reconstruye la misma forma anidada que devolvía CONSULTA_INCIDENCIA vía
  // PostgREST, para poder seguir usando construirContexto() sin duplicarla.
  const inc = {
    tipo: fila.tipo,
    descripcion: fila.descripcion,
    foto_ruta: fila.foto_ruta,
    foto_error: fila.foto_error,
    fecha_hora: fila.fecha_hora,
    reportado_por: fila.reportado_por_nombre ? { nombre: fila.reportado_por_nombre } : null,
    sesiones: fila.sesion_equipo_nombre
      ? {
          equipos: { nombre: fila.sesion_equipo_nombre },
          canchas: { nombre: fila.sesion_cancha_nombre, pabellones: { nombre: fila.sesion_pabellon_nombre } },
        }
      : null,
    partidos: fila.partido_equipo_nombre
      ? {
          rival: fila.partido_rival,
          equipos: { nombre: fila.partido_equipo_nombre },
          canchas: { nombre: fila.partido_cancha_nombre, pabellones: { nombre: fila.partido_pabellon_nombre } },
        }
      : null,
    pabellones: fila.general_pabellon_nombre ? { nombre: fila.general_pabellon_nombre } : null,
    canchas: fila.general_cancha_nombre ? { nombre: fila.general_cancha_nombre } : null,
  }
  const contexto = construirContexto(inc)
  const destinatarios = await obtenerDestinatariosAdmin()

  if (destinatarios.length === 0) {
    return { ok: true, aviso: 'No hay administradores con email configurado' }
  }

  const tipoLegible = TIPOS[inc.tipo] ?? inc.tipo
  const nombreReportador = inc.reportado_por?.nombre ?? '—'
  const descripcion = inc.descripcion ?? '(sin descripción)'
  const fecha = new Date(inc.fecha_hora).toLocaleString('es-ES', { timeZone: 'Europe/Madrid' })

  // Bucket privado (techdebt #590): no hay URL pública que enlazar y una
  // URL firmada caducaría en el buzón, así que la foto va adjunta e
  // incrustada por `cid:`. Si no se puede descargar, el email sale igual.
  const foto = inc.foto_ruta ? await descargarFotoIncidencia(inc.foto_ruta) : null
  const errorAdjuntarFoto = foto && !foto.ok ? foto.error : null

  // Versión en texto plano, por si el cliente de correo no muestra HTML
  const textoPlano = [
    'Se ha reportado una nueva incidencia.',
    '',
    `Tipo: ${tipoLegible}`,
    `Contexto: ${contexto}`,
    `Descripción: ${descripcion}`,
    `Reportado por: ${nombreReportador}`,
    `Fecha: ${fecha}`,
    foto?.ok ? 'Foto: adjunta' : '',
    errorAdjuntarFoto ? `(La incidencia tiene foto, pero no se ha podido adjuntar: ${errorAdjuntarFoto})` : '',
    inc.foto_error ? `(Se quiso adjuntar una foto pero no llegó: ${inc.foto_error})` : '',
  ].filter(Boolean).join('\n')

  // Versión en HTML, con la foto incrustada (adjunto referenciado por cid:)
  const colores = await obtenerColoresEmail()
  const pie = pieEmail(colores)
  const htmlContenido = `
    <div style="font-family: Arial, Helvetica, sans-serif; color: ${colores.texto}; max-width: 480px;">
      <h2 style="color:${colores.primario}; margin:0 0 4px; font-size:18px;">Nueva incidencia (${escaparHtml(tipoLegible)})</h2>
      <p style="margin:0 0 16px; color:${colores.textoSecundario}; font-size:14px;">${escaparHtml(contexto)}</p>

      <p style="margin:0 0 8px; font-size:14px;"><strong>Descripción:</strong> ${escaparHtml(descripcion)}</p>
      <p style="margin:0 0 8px; font-size:14px;"><strong>Reportado por:</strong> ${escaparHtml(nombreReportador)}</p>
      <p style="margin:0 0 16px; font-size:14px;"><strong>Fecha:</strong> ${escaparHtml(fecha)}</p>

      ${foto?.ok ? `
        <p style="margin:0 0 8px; font-size:14px;"><strong>Foto:</strong></p>
        <img src="cid:${CID_FOTO_INCIDENCIA}" alt="Foto de la incidencia" style="max-width:100%; width:400px; border-radius:8px; border:1px solid ${colores.borde}; display:block;" />
      ` : ''}

      ${inc.foto_error ? `
        <p style="margin:16px 0 0; font-size:13px; color:${colores.textoAviso}; background:${colores.fondoAviso}; padding:10px 12px; border-radius:8px;">
          Se quiso adjuntar una foto pero no llegó: ${escaparHtml(inc.foto_error)}
        </p>
      ` : ''}

      ${errorAdjuntarFoto ? `
        <p style="margin:16px 0 0; font-size:13px; color:${colores.textoAviso}; background:${colores.fondoAviso}; padding:10px 12px; border-radius:8px;">
          La incidencia tiene foto, pero no se ha podido adjuntar: ${escaparHtml(errorAdjuntarFoto)}. Puedes verla en Operaciones.
        </p>
      ` : ''}
    </div>
  `

  const club = await obtenerClubActual()

  try {
    await crearTransportador().sendMail({
      from: remitente(club.nombre),
      ...destinatariosParaEnvio(destinatarios),
      subject: `Nueva incidencia (${tipoLegible}) — ${contexto}`,
      text: textoPlano + pie.text,
      html: htmlContenido + pie.html,
      attachments: foto?.ok
        ? [
            {
              filename: inc.foto_ruta.split('/').pop(),
              content: foto.contenido,
              contentType: foto.tipo || undefined,
              cid: CID_FOTO_INCIDENCIA,
            },
          ]
        : undefined,
    })
  } catch (e) {
    return { ok: false, status: 500, error: 'No se ha podido enviar el email: ' + (e as Error).message }
  }

  return { ok: true }
}

/**
 * Envía a todos los admins el email de aviso de que un conflicto de horario
 * ya avisado antes ha dejado de existir (se canceló uno de los dos
 * entrenamientos que colisionaban).
 *
 * Lee la incidencia directamente vía lib/db/ (techdebt #176), sin depender
 * del cliente ni del permiso de quien resuelve el conflicto: quien cancela
 * un entrenamiento no es necesariamente quien reportó la incidencia
 * original (puede ser el entrenador de la OTRA sesión, o un admin), y con
 * las policies normales de "incidencias" podría no tener permiso para
 * leerla.
 */
export async function notificarConflictoResuelto(incidenciaId: string): Promise<ResultadoNotificacion> {
  const fila = await conTransaccionSistema(async (client) => {
    const { rows } = await client.query(
      `select
         i.tipo, o.descripcion, o.fecha_hora, o.resuelta_en,
         resp.nombre as resuelta_por_nombre,
         seq.nombre as sesion_equipo_nombre, sca.nombre as sesion_cancha_nombre, spa.nombre as sesion_pabellon_nombre,
         p.rival as partido_rival, peq.nombre as partido_equipo_nombre, pca.nombre as partido_cancha_nombre, ppa.nombre as partido_pabellon_nombre,
         gpa.nombre as general_pabellon_nombre, gca.nombre as general_cancha_nombre
       from incidencias i
       join operaciones o on o.id = i.operacion_id
       left join usuarios resu on resu.id = o.resuelta_por
       left join personas resp on resp.id = resu.persona_id
       left join sesiones s on s.id = o.sesion_id
       left join eventos se on se.id = s.evento_id
       left join equipos seq on seq.id = se.equipo_id
       left join canchas sca on sca.id = se.cancha_id
       left join pabellones spa on spa.id = coalesce(sca.pabellon_id, se.pabellon_id)
       left join partidos p on p.id = o.partido_id
       left join eventos pe on pe.id = p.evento_id
       left join equipos peq on peq.id = pe.equipo_id
       left join canchas pca on pca.id = pe.cancha_id
       left join pabellones ppa on ppa.id = coalesce(pca.pabellon_id, pe.pabellon_id)
       left join pabellones gpa on gpa.id = o.pabellon_id
       left join canchas gca on gca.id = o.cancha_id
       where i.id = $1`,
      [incidenciaId]
    )
    return rows[0] ?? null
  })

  if (!fila) {
    return { ok: false, status: 404, error: 'No se ha podido leer la incidencia' }
  }

  // Reconstruye la misma forma anidada que devolvía CONSULTA_INCIDENCIA vía
  // PostgREST, para poder seguir usando construirContexto() sin duplicarla.
  const inc = {
    tipo: fila.tipo,
    descripcion: fila.descripcion,
    fecha_hora: fila.fecha_hora,
    resuelta_en: fila.resuelta_en,
    resuelta_por: fila.resuelta_por_nombre ? { nombre: fila.resuelta_por_nombre } : null,
    sesiones: fila.sesion_equipo_nombre
      ? {
          equipos: { nombre: fila.sesion_equipo_nombre },
          canchas: { nombre: fila.sesion_cancha_nombre, pabellones: { nombre: fila.sesion_pabellon_nombre } },
        }
      : null,
    partidos: fila.partido_equipo_nombre
      ? {
          rival: fila.partido_rival,
          equipos: { nombre: fila.partido_equipo_nombre },
          canchas: { nombre: fila.partido_cancha_nombre, pabellones: { nombre: fila.partido_pabellon_nombre } },
        }
      : null,
    pabellones: fila.general_pabellon_nombre ? { nombre: fila.general_pabellon_nombre } : null,
    canchas: fila.general_cancha_nombre ? { nombre: fila.general_cancha_nombre } : null,
  }
  const contexto = construirContexto(inc)
  const destinatarios = await obtenerDestinatariosAdmin()

  if (destinatarios.length === 0) {
    return { ok: true, aviso: 'No hay administradores con email configurado' }
  }

  const fechaAbierta = new Date(inc.fecha_hora).toLocaleString('es-ES', { timeZone: 'Europe/Madrid' })
  const fechaResuelta = inc.resuelta_en
    ? new Date(inc.resuelta_en).toLocaleString('es-ES', { timeZone: 'Europe/Madrid' })
    : null
  const cierre = inc.resuelta_por?.nombre ? `${inc.resuelta_por.nombre} (admin)` : 'automático'
  const descripcion = inc.descripcion ?? null

  // El motivo genérico es válido para las tres formas en que un conflicto
  // se resuelve (cancelar_entrenamiento, borrar_horario_planificado,
  // borrar_entrenamiento_puntual) — no distingue cuál de las tres fue, pero
  // `descripcion` (cuando la hay) sí da el detalle concreto: en el caso de
  // un entrenamiento puntual borrado, incluye el mismo contexto
  // (equipo/pabellón/cancha) que tenía la incidencia mientras estaba
  // abierta, ya que tras el borrado ya no queda ninguna sesión de la que
  // derivarlo.
  const textoPlano = [
    'El conflicto de horario que se había avisado ya no existe.',
    '',
    `Contexto: ${contexto}`,
    descripcion ? `Detalle: ${descripcion}` : '',
    `Abierta: ${fechaAbierta}`,
    fechaResuelta ? `Resuelta: ${fechaResuelta} — ${cierre}` : '',
    'Motivo: uno de los entrenamientos que coincidían en esa cancha y horario se ha cancelado, se ha borrado, o su horario planificado se ha eliminado.',
  ].filter(Boolean).join('\n')

  const colores = await obtenerColoresEmail()
  const pie = pieEmail(colores)
  const htmlContenido = `
    <div style="font-family: Arial, Helvetica, sans-serif; color: ${colores.texto}; max-width: 480px;">
      <h2 style="color:${colores.primario}; margin:0 0 4px; font-size:18px;">✅ Conflicto de horario resuelto</h2>
      <p style="margin:0 0 16px; color:${colores.textoSecundario}; font-size:14px;">${escaparHtml(contexto)}</p>
      <p style="margin:0 0 8px; font-size:14px;">
        El solapamiento que se avisó ya no existe: uno de los entrenamientos
        que coincidían en esa cancha y horario se ha cancelado, se ha
        borrado, o su horario planificado se ha eliminado.
      </p>
      ${descripcion ? `
        <p style="margin:8px 0 0; font-size:14px;"><strong>Detalle:</strong> ${escaparHtml(descripcion)}</p>
      ` : ''}
      <p style="margin:16px 0 0; font-size:13px; color:${colores.textoSecundario};">Abierta: ${escaparHtml(fechaAbierta)}</p>
      ${fechaResuelta ? `
        <p style="margin:2px 0 0; font-size:13px; color:${colores.textoSecundario};">Resuelta: ${escaparHtml(fechaResuelta)} — ${escaparHtml(cierre)}</p>
      ` : ''}
    </div>
  `

  const club = await obtenerClubActual()

  try {
    await crearTransportador().sendMail({
      from: remitente(club.nombre),
      ...destinatariosParaEnvio(destinatarios),
      subject: `Conflicto de horario resuelto — ${contexto}`,
      text: textoPlano + pie.text,
      html: htmlContenido + pie.html,
    })
  } catch (e) {
    return { ok: false, status: 500, error: 'No se ha podido enviar el email: ' + (e as Error).message }
  }

  return { ok: true }
}

/**
 * A partir de la fecha/hora de inicio de un entrenamiento y su duración
 * (issue #99), calcula el día de la semana, el rango "hora inicio–hora fin"
 * y el texto de duración para los emails de hueco liberado/ocupado.
 * Suma minutos reales sobre el Date (no aritmética de strings "HH:MM"),
 * así que un entrenamiento que cruza la medianoche calcula bien la hora de
 * fin sin necesitar la función duracionEnMinutos() ya duplicada en el resto
 * de la app (issue #10). El día de la semana usa fechaHoyEnZonaClub(), que
 * ya corrige el desfase de zona horaria del servidor frente a Europe/Madrid.
 */
function formatearFechaHoraCompleta(
  fechaHoraISO: string,
  duracionMinutos: number | null
): { fechaConDia: string; rangoHoras: string; duracionTexto: string | null } {
  const inicio = new Date(fechaHoraISO)
  const duracion = duracionMinutos ?? 90

  const { diaSemana } = fechaHoyEnZonaClub(inicio)
  const fechaCorta = inicio.toLocaleDateString('es-ES', { timeZone: 'Europe/Madrid' })
  const horaInicio = inicio.toLocaleTimeString('es-ES', {
    hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid',
  })
  const fechaConDia = `${nombreDia(diaSemana).toLowerCase()}, ${fechaCorta}`

  const fin = new Date(inicio.getTime() + duracion * 60000)
  const horaFin = fin.toLocaleTimeString('es-ES', {
    hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid',
  })

  return {
    fechaConDia,
    rangoHoras: `${horaInicio}–${horaFin}`,
    duracionTexto: `${duracion} min`,
  }
}

async function obtenerEmailPerfil(id: string): Promise<string | null> {
  const fila = await conTransaccionSistema(async (client) => {
    const { rows } = await client.query('select email from usuarios where id = $1', [id])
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
  const fecha = new Date(datos.fechaHora).toLocaleString('es-ES', { timeZone: 'Europe/Madrid' })

  const textoPlano = [
    'Un administrador ha cambiado el entrenador de una planificación y esto afecta al entrenamiento de hoy.',
    '',
    `Entrenamiento: ${contexto}`,
    `Fecha y hora: ${fecha}`,
    `Ya no lo llevas tú: a partir de ahora lo lleva ${datos.entrenadorNuevoNombre}.`,
  ].join('\n')

  const colores = await obtenerColoresEmail()
  const pie = pieEmail(colores)
  const htmlContenido = `
    <div style="font-family: Arial, Helvetica, sans-serif; color: ${colores.texto}; max-width: 480px;">
      <h2 style="color:${colores.primario}; margin:0 0 4px; font-size:18px;">🔄 Cambio de entrenador para hoy</h2>
      <p style="margin:0 0 16px; color:${colores.textoSecundario}; font-size:14px;">${escaparHtml(contexto)}</p>
      <p style="margin:0 0 8px; font-size:14px;">
        Un administrador ha cambiado el entrenador habitual de esta planificación y ha decidido que también afecte al entrenamiento de hoy.
      </p>
      <p style="margin:8px 0 0; font-size:14px;"><strong>Fecha y hora:</strong> ${escaparHtml(fecha)}</p>
      <p style="margin:2px 0 0; font-size:14px;"><strong>Ya no lo llevas tú:</strong> a partir de ahora lo lleva ${escaparHtml(datos.entrenadorNuevoNombre)}.</p>
    </div>
  `

  const club = await obtenerClubActual()

  try {
    await crearTransportador().sendMail({
      from: remitente(club.nombre),
      ...destinatariosParaEnvio([destinatario]),
      subject: `Ya no llevas el entrenamiento de hoy — ${contexto}`,
      text: textoPlano + pie.text,
      html: htmlContenido + pie.html,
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
         from usuarios u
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
  const { fechaConDia, rangoHoras, duracionTexto } = formatearFechaHoraCompleta(datos.fechaHora, datos.duracionMinutos)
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
  const pie = pieEmail(colores)
  const htmlContenido = `
    <div style="font-family: Arial, Helvetica, sans-serif; color: ${colores.texto}; max-width: 480px;">
      <h2 style="color:${colores.primario}; margin:0 0 4px; font-size:18px;">📅 Hueco de entrenamiento libre</h2>
      <p style="margin:0 0 16px; color:${colores.textoSecundario}; font-size:14px;">${escaparHtml(contexto)}</p>
      <p style="margin:0 0 8px; font-size:14px;">
        <strong>Fecha y hora:</strong> ${escaparHtml(fechaConDia)}, ${escaparHtml(rangoHoras)}
        ${duracionTexto ? `<span style="font-size:11px; color:${colores.textoSecundario}; background:${colores.fondoEtiqueta}; border-radius:4px; padding:1px 6px; margin-left:6px;">${escaparHtml(duracionTexto)}</span>` : ''}
      </p>
      <p style="margin:0 0 16px; font-size:14px;"><strong>Motivo de la cancelación:</strong> ${escaparHtml(motivoLegible)}</p>
      <p style="margin:0; font-size:13px; color:${colores.textoSecundario};">
        Si quieres aprovechar el hueco, tienes que crear tu propio entrenamiento puntual en esa cancha y horario desde la app.
      </p>
    </div>
  `

  const club = await obtenerClubActual()

  try {
    await crearTransportador().sendMail({
      from: remitente(club.nombre),
      ...destinatariosParaEnvio(destinatarios),
      subject: `Hueco de entrenamiento libre — ${contexto}`,
      text: textoPlano + pie.text,
      html: htmlContenido + pie.html,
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
  const { fechaConDia, rangoHoras, duracionTexto } = formatearFechaHoraCompleta(datos.fechaHora, datos.duracionMinutos)
  const motivoLegible = etiquetaMotivoDeshacerCancelacion(datos.motivo)

  const textoPlano = [
    'Un hueco de cancha que se había dado por libre ya no está disponible: el entrenamiento finalmente sí se va a realizar.',
    '',
    `Entrenamiento: ${contexto}`,
    `Fecha y hora: ${fechaConDia}, ${rangoHoras}${duracionTexto ? ` (${duracionTexto})` : ''}`,
    `Motivo: ${motivoLegible}`,
  ].join('\n')

  const colores = await obtenerColoresEmail()
  const pie = pieEmail(colores)
  const htmlContenido = `
    <div style="font-family: Arial, Helvetica, sans-serif; color: ${colores.texto}; max-width: 480px;">
      <h2 style="color:${colores.primario}; margin:0 0 4px; font-size:18px;">🔒 Hueco de entrenamiento ya no disponible</h2>
      <p style="margin:0 0 16px; color:${colores.textoSecundario}; font-size:14px;">${escaparHtml(contexto)}</p>
      <p style="margin:0 0 8px; font-size:14px;">
        El hueco que se había avisado como libre ya no lo está: el entrenamiento finalmente sí se va a realizar.
      </p>
      <p style="margin:8px 0 0; font-size:14px;">
        <strong>Fecha y hora:</strong> ${escaparHtml(fechaConDia)}, ${escaparHtml(rangoHoras)}
        ${duracionTexto ? `<span style="font-size:11px; color:${colores.textoSecundario}; background:${colores.fondoEtiqueta}; border-radius:4px; padding:1px 6px; margin-left:6px;">${escaparHtml(duracionTexto)}</span>` : ''}
      </p>
      <p style="margin:2px 0 0; font-size:14px;"><strong>Motivo:</strong> ${escaparHtml(motivoLegible)}</p>
    </div>
  `

  const club = await obtenerClubActual()

  try {
    await crearTransportador().sendMail({
      from: remitente(club.nombre),
      ...destinatariosParaEnvio(destinatarios),
      subject: `Hueco de entrenamiento ya no disponible — ${contexto}`,
      text: textoPlano + pie.text,
      html: htmlContenido + pie.html,
    })
  } catch (e) {
    return { ok: false, status: 500, error: 'No se ha podido enviar el email: ' + (e as Error).message }
  }

  return { ok: true }
}
