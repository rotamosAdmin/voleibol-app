'use server'

import { crearClienteSupabaseServidor } from '@/lib/supabaseServer'
import { notificarIncidencia } from '@/lib/notificarIncidencia'
import { ordenarPabellonesConCanchas } from '@/lib/ordenarCanchas'

export type ContextoIncidencia = { titulo: string; lugar: string }
export type CanchaIncidencia = { id: string; nombre: string }
export type PabellonIncidencia = { id: string; nombre: string; canchas: CanchaIncidencia[] }

export async function cargarContextoIncidencia(
  sesionId: string | null,
  partidoId: string | null
): Promise<{ contexto: ContextoIncidencia | null; pabellones: PabellonIncidencia[] }> {
  const supabase = await crearClienteSupabaseServidor()

  if (sesionId) {
    const { data } = await supabase
      .from('sesiones')
      .select('equipos(nombre), canchas(nombre, pabellones(nombre))')
      .eq('id', sesionId)
      .single()

    if (!data) return { contexto: null, pabellones: [] }
    const d = data as any
    return {
      contexto: {
        titulo: d.equipos?.nombre ?? 'Entrenamiento',
        lugar: `${d.canchas?.pabellones?.nombre ?? ''}${d.canchas?.nombre ? ' · ' + d.canchas.nombre : ''}`,
      },
      pabellones: [],
    }
  }

  if (partidoId) {
    const { data } = await supabase
      .from('partidos')
      .select('rival, equipos(nombre), canchas(nombre, pabellones(nombre))')
      .eq('id', partidoId)
      .single()

    if (!data) return { contexto: null, pabellones: [] }
    const d = data as any
    return {
      contexto: {
        titulo: `${d.equipos?.nombre ?? 'Partido'} vs ${d.rival}`,
        lugar: `${d.canchas?.pabellones?.nombre ?? ''}${d.canchas?.nombre ? ' · ' + d.canchas.nombre : ''}`,
      },
      pabellones: [],
    }
  }

  const { data } = await supabase.from('pabellones').select('id, nombre, canchas(id, nombre)').order('nombre')
  return { contexto: null, pabellones: ordenarPabellonesConCanchas((data as any) ?? []) }
}

export async function crearIncidencia(datos: {
  sesionId: string | null
  partidoId: string | null
  pabellonId: string | null
  canchaId: string | null
  tipo: string
  descripcion: string | null
  fotoUrl: string | null
  fotoError: string | null
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = await crearClienteSupabaseServidor()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  const { data: nuevaIncidencia, error } = await supabase
    .from('incidencias')
    .insert({
      sesion_id: datos.sesionId,
      partido_id: datos.partidoId,
      pabellon_id: datos.pabellonId,
      cancha_id: datos.canchaId,
      tipo: datos.tipo,
      descripcion: datos.descripcion,
      foto_url: datos.fotoUrl,
      foto_error: datos.fotoError,
      reportado_por: user?.id,
    })
    .select('id')
    .single()

  if (error) return { ok: false, error: 'No se ha podido enviar la incidencia: ' + error.message }

  // Avisar al admin por email — no bloquea ni afecta a la confirmación que
  // ve el entrenador, aunque el envío del correo fallara. Ya en el
  // servidor, se llama directamente a notificarIncidencia() en vez de
  // hacer fetch a /api/notificar-incidencia.
  if (nuevaIncidencia) {
    notificarIncidencia(supabase, nuevaIncidencia.id).catch(() => {})
  }

  return { ok: true }
}
