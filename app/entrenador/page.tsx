import { redirect } from 'next/navigation'
import Link from 'next/link'
import { crearClienteSupabaseServidor } from '@/lib/supabaseServer'
import { asegurarSesionesDeHoy } from '@/lib/generarSesiones'
import { fechaHoyEnZonaClub } from '@/lib/zonaHoraria'

const ETIQUETA_ESTADO: Record<string, { texto: string; clase: string }> = {
  pendiente: { texto: 'Pendiente', clase: 'text-[var(--verde-oscuro)]' },
  en_curso: { texto: 'En curso', clase: 'text-[var(--verde-oscuro)]' },
  finalizada: { texto: 'Finalizado', clase: 'text-gray-500' },
}

export default async function PaginaEntrenador({
  searchParams,
}: {
  searchParams: Promise<{ todas?: string; segundo?: string }>
}) {
  const sp = await searchParams
  const mostrarTodas = sp.todas === '1'
  const mostrarSegundo = sp.segundo === '1'

  const supabase = await crearClienteSupabaseServidor()

  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const sesiones = await asegurarSesionesDeHoy(supabase, user.id)

  const pendientesOEnCurso = sesiones.filter((s: any) => s.estado === 'pendiente' || s.estado === 'en_curso')
  const hayFinalizadosOcultos = !mostrarTodas && sesiones.length > pendientesOEnCurso.length
  const listaAMostrar = mostrarTodas ? sesiones : pendientesOEnCurso

  const { data: equiposComoSegundo } = await supabase
    .from('equipos')
    .select('id')
    .eq('entrenador_secundario_id', user.id)

  let sesionesComoSegundo: any[] = []
  if (equiposComoSegundo && equiposComoSegundo.length > 0) {
    const { fechaISO } = fechaHoyEnZonaClub()
    const idsYaVistos = new Set(sesiones.map((s: any) => s.id))

    const { data } = await supabase
      .from('sesiones')
      .select(`
        id, fecha_hora, estado,
        equipos ( nombre ),
        canchas ( nombre, pabellones ( nombre ) ),
        entrenador_real:perfiles!sesiones_entrenador_real_id_fkey ( nombre )
      `)
      .in('equipo_id', equiposComoSegundo.map((e) => e.id))
      .neq('estado', 'cancelada')
      .gte('fecha_hora', `${fechaISO}T00:00:00`)
      .lt('fecha_hora', `${fechaISO}T23:59:59`)
      .order('fecha_hora')

    sesionesComoSegundo = (data ?? []).filter((s: any) => !idsYaVistos.has(s.id))
    if (!mostrarTodas) {
      sesionesComoSegundo = sesionesComoSegundo.filter((s: any) => s.estado === 'pendiente' || s.estado === 'en_curso')
    }
  }

  function tarjetaSesion(sesion: any, esComoSegundo = false) {
    const etiqueta = ETIQUETA_ESTADO[sesion.estado] ?? { texto: sesion.estado, clase: 'text-gray-500' }
    const laHeCedido = !esComoSegundo && sesion.entrenador_asignado_id === user.id && sesion.entrenador_real_id !== user.id
    const laEstoyCubriendo = !esComoSegundo && sesion.entrenador_real_id === user.id && sesion.entrenador_asignado_id !== user.id

    return (
      <Link
        key={sesion.id}
        href={`/entrenador/sesion/${sesion.id}`}
        className="block bg-white rounded-xl p-4 border border-[#DCEAD1] shadow-sm hover:shadow-md hover:border-[var(--verde)] transition-all"
      >
        <div className="flex justify-between items-start gap-2">
          <p className="font-display font-semibold uppercase tracking-wide text-[15px] text-[var(--tinta)]">
            {sesion.equipos?.nombre ?? '—'}
          </p>
          <span className={`text-xs font-medium shrink-0 ${etiqueta.clase}`}>● {etiqueta.texto}</span>
        </div>
        <p className="text-xs text-gray-500 mt-1">
          {new Date(sesion.fecha_hora).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' })}
          {'  ·  '}
          {sesion.canchas?.pabellones?.nombre} {sesion.canchas?.nombre ? `· ${sesion.canchas.nombre}` : ''}
        </p>

        {esComoSegundo && (
          <p
            className="text-xs rounded-full px-2.5 py-0.5 mt-2 inline-block"
            style={{ backgroundColor: '#F3F3F3', color: '#555' }}
          >
            Lleva: {sesion.entrenador_real?.nombre ?? '—'}
          </p>
        )}
        {laHeCedido && (
          <p
            className="text-xs rounded-full px-2.5 py-0.5 mt-2 inline-block"
            style={{ backgroundColor: '#FBF0CC', color: 'var(--dorado-texto)' }}
          >
            Reasignado a {sesion.entrenador_real?.nombre ?? 'otra persona'}
          </p>
        )}
        {laEstoyCubriendo && (
          <p
            className="text-xs rounded-full px-2.5 py-0.5 mt-2 inline-block"
            style={{ backgroundColor: '#FBF0CC', color: 'var(--dorado-texto)' }}
          >
            Sustituyes a {sesion.entrenador_asignado?.nombre ?? 'otro entrenador'}
          </p>
        )}
      </Link>
    )
  }

  if (listaAMostrar.length === 0 && !mostrarSegundo) {
    return (
      <div className="flex items-center justify-center px-4 py-20">
        <div className="text-center max-w-sm">
          <p className="text-sm text-gray-600 mb-3">
            {mostrarTodas
              ? 'No tienes ningún entrenamiento programado para hoy.'
              : 'No tienes entrenamientos pendientes hoy.'}
          </p>
          {hayFinalizadosOcultos && (
            <Link href="/entrenador?todas=1" className="text-sm font-medium text-[var(--verde-oscuro)] underline block mb-2">
              Ver todos los entrenamientos de hoy
            </Link>
          )}
          {sesionesComoSegundo.length > 0 && (
            <Link href="/entrenador?segundo=1" className="text-sm font-medium text-[var(--verde-oscuro)] underline">
              Ver tus entrenamientos como segundo entrenador ({sesionesComoSegundo.length})
            </Link>
          )}
        </div>
      </div>
    )
  }

  return (
    <div className="px-4 py-8 md:py-12">
      <div className="max-w-md mx-auto">
        {listaAMostrar.length > 0 && (
          <>
            <h1 className="font-display text-xl font-semibold uppercase tracking-wide text-[var(--tinta)] mb-1">
              Tus entrenamientos de hoy
            </h1>
            <p className="text-sm text-gray-500 mb-6">Elige cuál vas a registrar</p>
            <div className="space-y-3">{listaAMostrar.map((s) => tarjetaSesion(s))}</div>
          </>
        )}

        {!mostrarTodas && hayFinalizadosOcultos && (
          <Link
            href={`/entrenador?todas=1${mostrarSegundo ? '&segundo=1' : ''}`}
            className="block text-center text-xs text-gray-500 mt-4 hover:underline"
          >
            Ver todos los entrenamientos de hoy (incluidos los finalizados)
          </Link>
        )}
        {mostrarTodas && (
          <Link href={`/entrenador${mostrarSegundo ? '?segundo=1' : ''}`} className="block text-center text-xs text-gray-500 mt-4 hover:underline">
            Ver solo pendientes
          </Link>
        )}

        {sesionesComoSegundo.length > 0 && !mostrarSegundo && (
          <Link
            href={`/entrenador?segundo=1${mostrarTodas ? '&todas=1' : ''}`}
            className="block text-center text-sm font-medium rounded-xl py-3 mt-6 border border-dashed border-[var(--verde)] text-[var(--verde-oscuro)] hover:bg-white transition-colors"
          >
            Ver también tus entrenamientos como segundo entrenador ({sesionesComoSegundo.length})
          </Link>
        )}

        {mostrarSegundo && (
          <div className="mt-8">
            <p className="font-display font-semibold uppercase tracking-wide text-sm text-[var(--tinta)] mb-1">
              Como segundo entrenador
            </p>
            <p className="text-xs text-gray-500 mb-3">
              Equipos donde ayudas o sustituyes al entrenador principal.
            </p>
            {sesionesComoSegundo.length === 0 ? (
              <p className="text-sm text-gray-400">No hay nada que mostrar aquí hoy.</p>
            ) : (
              <div className="space-y-3">{sesionesComoSegundo.map((s) => tarjetaSesion(s, true))}</div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
