'use server'

import { textoContraRival } from '@/lib/partidos/descanso'
import { randomUUID } from 'node:crypto'
import { accionConPermiso, accionConSesion, lecturaConPermiso, opcionesAccion } from '@/lib/actions/accion'
import { cualquierSesion } from '@/lib/actions/autorizaciones'
import { notificarIncidencia } from '@/lib/notificarIncidencia'
import { enSegundoPlano } from '@/lib/segundoPlano'
import { ordenarPabellonesConCanchas } from '@/lib/ordenarCanchas'
import { crearClienteSupabaseAdmin } from '@/lib/supabaseAdmin'
import { BUCKET_FOTOS_INCIDENCIAS } from '@/lib/fotoIncidencia'
import { procesarFotoIncidencia } from '@/lib/fotoIncidenciaSubida'
import type { ContextoEntrenamientoIncidencia, PabellonIncidencia } from '@/components/ui/IncidentForm'
import { ErrorDeNegocio, datosSeguros } from '@/lib/actions/erroresBD'

// Mismas formas que usa el componente presentacional — se reexportan aquí
// en vez de redeclararlas para que ambos lados de la Server Action (esta
// función y FormularioIncidencia.tsx) compartan un único origen.
export type ContextoIncidencia = ContextoEntrenamientoIncidencia
export type { PabellonIncidencia }

export async function cargarContextoIncidencia(
  sesionId: string | null,
  partidoId: string | null
): Promise<{ contexto: ContextoIncidencia | null; pabellones: PabellonIncidencia[] }> {
  return lecturaConPermiso<{ contexto: ContextoIncidencia | null; pabellones: PabellonIncidencia[] }>(cualquierSesion, async (client) => {
    if (sesionId) {
      const { rows: permiso } = await client.query<{ puede: boolean }>(
        'select puede_reportar_incidencia($1, null) as puede',
        [sesionId]
      )
      if (!permiso[0]?.puede) return { contexto: null, pabellones: [] }

      const { rows } = await client.query<{
        equipo_nombre: string
        cancha_nombre: string | null
        pabellon_nombre: string | null
        entrenador_real_nombre: string | null
        entrenador_asignado_nombre: string | null
      }>(
        `select
           eq.nombre as equipo_nombre, ca.nombre as cancha_nombre, pa.nombre as pabellon_nombre,
           prp.nombre as entrenador_real_nombre, pa2p.nombre as entrenador_asignado_nombre
         from sesiones s
         join eventos e on e.id = s.evento_id
         join equipos eq on eq.id = e.equipo_id
         left join canchas ca on ca.id = e.cancha_id
         left join pabellones pa on pa.id = pabellon_efectivo(e.cancha_id, e.pabellon_id)
         left join usuarios pru on pru.id = s.entrenador_real_id
         left join personas prp on prp.id = pru.persona_id
         left join usuarios pa2u on pa2u.id = s.entrenador_asignado_id
         left join personas pa2p on pa2p.id = pa2u.persona_id
         where s.id = $1`,
        [sesionId]
      )
      const d = rows[0]
      if (!d) return { contexto: null, pabellones: [] }
      return {
        contexto: {
          equipo: d.equipo_nombre ?? 'Entrenamiento',
          lugar: `${d.pabellon_nombre ?? ''}${d.cancha_nombre ? ' · ' + d.cancha_nombre : ''}`,
          entrenador: d.entrenador_real_nombre ?? d.entrenador_asignado_nombre ?? '—',
        },
        pabellones: [],
      }
    }

    if (partidoId) {
      const { rows: permiso } = await client.query<{ puede: boolean }>(
        'select puede_reportar_incidencia(null, $1) as puede',
        [partidoId]
      )
      if (!permiso[0]?.puede) return { contexto: null, pabellones: [] }

      const { rows } = await client.query<{
        rival: string
        equipo_nombre: string
        cancha_nombre: string | null
        pabellon_nombre: string | null
        entrenador_nombre: string | null
      }>(
        `select
           p.rival, eq.nombre as equipo_nombre, ca.nombre as cancha_nombre, pa.nombre as pabellon_nombre,
           prp.nombre as entrenador_nombre
         from partidos p
         join eventos e on e.id = p.evento_id
         join equipos eq on eq.id = e.equipo_id
         left join canchas ca on ca.id = e.cancha_id
         left join pabellones pa on pa.id = pabellon_efectivo(e.cancha_id, e.pabellon_id)
         left join usuarios pru on pru.id = coalesce(p.entrenador_real_id, p.entrenador_id)
         left join personas prp on prp.id = pru.persona_id
         where p.id = $1`,
        [partidoId]
      )
      const d = rows[0]
      if (!d) return { contexto: null, pabellones: [] }
      return {
        contexto: {
          equipo: textoContraRival(d.equipo_nombre ?? 'Partido', d.rival),
          lugar: `${d.pabellon_nombre ?? ''}${d.cancha_nombre ? ' · ' + d.cancha_nombre : ''}`,
          entrenador: d.entrenador_nombre ?? '—',
        },
        pabellones: [],
      }
    }

    // Incidencia general (bugfix #652): solo el personal del club — la misma
    // función decide, con ambos ids a null.
    const { rows: permiso } = await client.query<{ puede: boolean }>('select puede_reportar_incidencia(null, null) as puede')
    if (!permiso[0]?.puede) return { contexto: null, pabellones: [] }

    const { rows: pabellones } = await client.query<{ id: string; nombre: string }>(
      'select id, nombre from pabellones order by nombre'
    )
    const { rows: canchas } = await client.query<{ id: string; nombre: string; pabellon_id: string }>(
      'select id, nombre, pabellon_id from canchas'
    )
    const listaPabellones: PabellonIncidencia[] = pabellones.map((p) => ({
      id: p.id,
      nombre: p.nombre,
      canchas: canchas.filter((c) => c.pabellon_id === p.id).map((c) => ({ id: c.id, nombre: c.nombre })),
    }))
    return { contexto: null, pabellones: ordenarPabellonesConCanchas(listaPabellones) }
  }, { contexto: null, pabellones: [] })
}

export async function crearIncidencia(datos: {
  sesionId: string | null
  partidoId: string | null
  pabellonId: string | null
  canchaId: string | null
  tipo: string
  descripcion: string | null
  foto: File | null
  fotoErrorPrevio: string | null
}): Promise<{ ok: true; id: string; avisoFoto: string | null } | { ok: false; error: string }> {
  // Antes de subir nada (bugfix #652): la subida usa la service role, así
  // que comprobar el permiso después dejaba a cualquier usuario con sesión
  // subir ficheros al bucket, huérfanos aunque la incidencia se rechazara.
  const previo = await accionConPermiso<{ ok: true; usuarioId: string }>(
    async (client) => {
      const { rows } = await client.query<{ puede: boolean }>('select puede_reportar_incidencia($1, $2) as puede', [
        datos.sesionId,
        datos.partidoId,
      ])
      return rows[0]?.puede ?? false
    },
    async (_client, usuarioId) => ({ ok: true, usuarioId }),
    opcionesAccion('No se ha podido enviar la incidencia', { errorSinPermiso: 'No tienes permiso para reportar esta incidencia.' })
  )
  if (!previo.ok) return previo
  const { usuarioId } = previo

  // El formulario ya valida y reduce la foto, pero la acción se puede llamar
  // sin él: aquí se comprueba el contenido real y se recodifica (techdebt
  // #906), antes de subir nada.
  const procesada = datos.foto ? await procesarFotoIncidencia(datos.foto) : null
  if (procesada && !procesada.ok) return procesada

  let fotoRuta: string | null = null
  let fotoError: string | null = datos.fotoErrorPrevio
  const supabaseAdmin = crearClienteSupabaseAdmin()

  if (procesada) {
    // Subida a Storage vía service role (sub-issue 120.5, issue #181): la
    // policy de INSERT de storage.objects exige auth.role() = 'authenticated',
    // algo que ningún cliente del navegador puede satisfacer desde que la
    // 120.2 retiró la sesión real de Supabase Auth — antes se subía desde el
    // cliente con supabase.auth.getUser() para nombrar la ruta, y esa llamada
    // ya devolvía siempre null, así que la subida llevaba fallando en
    // silencio desde entonces. Tipo y extensión salen de la foto recodificada,
    // nunca del nombre ni del tipo que manda el cliente.
    const ruta = `${usuarioId}/${randomUUID()}.${procesada.foto.extension}`
    const { error: errorSubida } = await supabaseAdmin.storage
      .from(BUCKET_FOTOS_INCIDENCIAS)
      .upload(ruta, procesada.foto.contenido, { contentType: procesada.foto.tipo })

    if (errorSubida) {
      console.error('Error al subir la foto de la incidencia:', datosSeguros(errorSubida))
      fotoError = 'No se ha podido subir la foto. Inténtalo de nuevo.'
    } else {
      // Bucket privado (techdebt #590): se guarda la ruta, no una URL — la
      // URL firmada se genera al mostrarla (Operaciones) y el email la adjunta.
      fotoRuta = ruta
    }
  }

  const alta = await accionConSesion<{ ok: true; id: string }>(
    async (client) => {
      // Se repite dentro de la transacción del insert: la policy de INSERT
      // de `incidencias` también la exige.
      const { rows: permiso } = await client.query<{ puede: boolean }>(
        'select puede_reportar_incidencia($1, $2) as puede',
        [datos.sesionId, datos.partidoId]
      )
      if (!permiso[0]?.puede) throw new ErrorDeNegocio('No tienes permiso para reportar esta incidencia')

      const { rows } = await client.query<{ id: string }>(
        `insert into incidencias
           (sesion_id, partido_id, pabellon_id, cancha_id, tipo, descripcion, foto_ruta, foto_error, reportado_por)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         returning id`,
        [
          datos.sesionId,
          datos.partidoId,
          datos.pabellonId,
          datos.canchaId,
          datos.tipo,
          datos.descripcion,
          fotoRuta,
          fotoError,
          usuarioId,
        ]
      )
      return { ok: true, id: rows[0].id }
    },
    opcionesAccion('No se ha podido enviar la incidencia')
  )
  if (!alta.ok) {
    // Sin incidencia que la referencie, la foto quedaría huérfana en el bucket.
    if (fotoRuta) await supabaseAdmin.storage.from(BUCKET_FOTOS_INCIDENCIAS).remove([fotoRuta]).catch(() => {})
    return alta
  }

  // Avisar al admin por email — no bloquea ni afecta a la confirmación que
  // ve el entrenador, aunque el envío del correo fallara. Ya en el
  // servidor, se llama directamente a notificarIncidencia() en vez de
  // hacer fetch a /api/notificar-incidencia.
  enSegundoPlano('notificarIncidencia', () => notificarIncidencia(alta.id))

  return { ok: true, id: alta.id, avisoFoto: fotoError }
}
