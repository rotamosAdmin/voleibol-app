import { crearTransportador, remitente } from './email/transportador'
import { textoContraRival } from '@/lib/partidos/descanso'
import { conTransaccionSistema } from './db/conTransaccion'
import { obtenerClubActual } from './club'
import { obtenerColoresEmail } from './email/coloresEmail'
import { avisoEmail, componerEmail, filaEmail, notaEmail, parrafoEmail } from './email/plantilla'
import { descargarFotoIncidencia } from './fotoIncidencia'
import { fechaHoraCompleta } from './formatoFecha'
import { obtenerZonaClub } from './club'
import { destinatariosParaEnvio, type ResultadoNotificacion } from './notificacionesComun'

const TIPOS: Record<string, string> = {
  red: 'Red',
  poste: 'Poste',
  material: 'Material',
  otra: 'Otra',
  conflicto_horario: 'Conflicto de horario',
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
         from usuarios_completos u
         join persona_roles pr on pr.persona_id = u.persona_id and pr.rol = 'admin'`
    )
    return rows
  })
  return filas.map((f) => f.email).filter(Boolean) as string[]
}

// Identificador del adjunto que el HTML del aviso de incidencia incrusta.
const CID_FOTO_INCIDENCIA = 'foto-incidencia'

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
  const zona = await obtenerZonaClub()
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
       left join pabellones spa on spa.id = pabellon_efectivo(se.cancha_id, se.pabellon_id)
       left join partidos p on p.id = o.partido_id
       left join eventos pe on pe.id = p.evento_id
       left join equipos peq on peq.id = pe.equipo_id
       left join canchas pca on pca.id = pe.cancha_id
       left join pabellones ppa on ppa.id = pabellon_efectivo(pe.cancha_id, pe.pabellon_id)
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
  const fecha = fechaHoraCompleta(inc.fecha_hora, zona)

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
  const cuerpo = [
    filaEmail('Descripción', descripcion),
    filaEmail('Reportado por', nombreReportador),
    filaEmail('Fecha', fecha, { margen: '0 0 16px' }),
    foto?.ok
      ? `${filaEmail('Foto')}
        <img src="cid:${CID_FOTO_INCIDENCIA}" alt="Foto de la incidencia" style="max-width:100%; width:400px; border-radius:8px; border:1px solid ${colores.borde}; display:block;" />`
      : '',
    inc.foto_error ? avisoEmail(colores, `Se quiso adjuntar una foto pero no llegó: ${inc.foto_error}`) : '',
    errorAdjuntarFoto
      ? avisoEmail(colores, `La incidencia tiene foto, pero no se ha podido adjuntar: ${errorAdjuntarFoto}. Puedes verla en Operaciones.`)
      : '',
  ].join('\n')
  const { text, html } = componerEmail({
    colores,
    titulo: `Nueva incidencia (${tipoLegible})`,
    subtitulo: contexto,
    texto: textoPlano,
    cuerpo,
  })

  const club = await obtenerClubActual()

  try {
    await crearTransportador().sendMail({
      from: remitente(club.nombre),
      ...destinatariosParaEnvio(destinatarios),
      subject: `Nueva incidencia (${tipoLegible}) — ${contexto}`,
      text,
      html,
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
  const zona = await obtenerZonaClub()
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
       left join pabellones spa on spa.id = pabellon_efectivo(se.cancha_id, se.pabellon_id)
       left join partidos p on p.id = o.partido_id
       left join eventos pe on pe.id = p.evento_id
       left join equipos peq on peq.id = pe.equipo_id
       left join canchas pca on pca.id = pe.cancha_id
       left join pabellones ppa on ppa.id = pabellon_efectivo(pe.cancha_id, pe.pabellon_id)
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

  const fechaAbierta = fechaHoraCompleta(inc.fecha_hora, zona)
  const fechaResuelta = inc.resuelta_en
    ? fechaHoraCompleta(inc.resuelta_en, zona)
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
  const cuerpo = [
    parrafoEmail(
      'El solapamiento que se avisó ya no existe: uno de los entrenamientos que coincidían en esa cancha y horario se ha cancelado, se ha borrado, o su horario planificado se ha eliminado.',
    ),
    descripcion ? filaEmail('Detalle', descripcion, { margen: '8px 0 0' }) : '',
    notaEmail(colores, `Abierta: ${fechaAbierta}`, '16px 0 0'),
    fechaResuelta ? notaEmail(colores, `Resuelta: ${fechaResuelta} — ${cierre}`, '2px 0 0') : '',
  ].join('\n')
  const { text, html } = componerEmail({
    colores,
    titulo: '✅ Conflicto de horario resuelto',
    subtitulo: contexto,
    texto: textoPlano,
    cuerpo,
  })

  const club = await obtenerClubActual()

  try {
    await crearTransportador().sendMail({
      from: remitente(club.nombre),
      ...destinatariosParaEnvio(destinatarios),
      subject: `Conflicto de horario resuelto — ${contexto}`,
      text,
      html,
    })
  } catch (e) {
    return { ok: false, status: 500, error: 'No se ha podido enviar el email: ' + (e as Error).message }
  }

  return { ok: true }
}
