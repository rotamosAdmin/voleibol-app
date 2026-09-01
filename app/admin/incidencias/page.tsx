import { crearClienteSupabaseServidor } from '@/lib/supabaseServer'
import FilaIncidencia from './FilaIncidencia'

const TIPOS_ETIQUETA: Record<string, string> = {
  red: 'Red',
  poste: 'Poste',
  material: 'Material',
  otra: 'Otra',
  conflicto_horario: 'Conflicto de horario',
}

export default async function PaginaIncidencias({
  searchParams,
}: {
  searchParams: Promise<{ estado?: string; tipo?: string; orden?: string }>
}) {
  const sp = await searchParams
  const estado = sp.estado || 'abierta'
  const tipo = sp.tipo || ''
  const orden = sp.orden === 'antigua' ? 'antigua' : 'reciente'

  const supabase = await crearClienteSupabaseServidor()

  let consulta = supabase
    .from('incidencias')
    .select(`
      id, tipo, descripcion, foto_url, foto_error, estado, fecha_hora,
      resuelta_en, resuelta_por ( nombre ),
      reportado_por ( nombre ),
      sesiones ( equipos ( nombre ), canchas ( nombre, pabellones ( nombre ) ) ),
      partidos ( rival, equipos ( nombre ), canchas ( nombre, pabellones ( nombre ) ) ),
      pabellones ( nombre ),
      canchas ( nombre )
    `)
    .order('fecha_hora', { ascending: orden === 'antigua' })

  if (estado !== 'todas') consulta = consulta.eq('estado', estado)
  if (tipo) consulta = consulta.eq('tipo', tipo)

  const { data: incidencias, error } = await consulta

  return (
    <div>
      <h2 className="font-display uppercase tracking-wide font-semibold text-[var(--tinta)] mb-4">Incidencias</h2>

      <form method="GET" className="bg-white border border-[#DCEAD1] rounded-xl p-4 flex flex-wrap gap-3 items-end mb-6">
        <div>
          <label className="block text-xs text-gray-600 mb-1">Estado</label>
          <select name="estado" defaultValue={estado} className="border border-gray-300 rounded-lg px-3 py-2 text-sm">
            <option value="abierta">Abiertas</option>
            <option value="resuelta">Resueltas</option>
            <option value="todas">Todas</option>
          </select>
        </div>
        <div>
          <label className="block text-xs text-gray-600 mb-1">Tipo</label>
          <select name="tipo" defaultValue={tipo} className="border border-gray-300 rounded-lg px-3 py-2 text-sm">
            <option value="">Todos</option>
            <option value="red">Red</option>
            <option value="poste">Poste</option>
            <option value="material">Material</option>
            <option value="otra">Otra</option>
          </select>
        </div>
        <div>
          <label className="block text-xs text-gray-600 mb-1">Ordenar por fecha</label>
          <select name="orden" defaultValue={orden} className="border border-gray-300 rounded-lg px-3 py-2 text-sm">
            <option value="reciente">Más recientes primero</option>
            <option value="antigua">Más antiguas primero</option>
          </select>
        </div>
        <button type="submit" className="bg-[var(--verde-oscuro)] text-white hover:bg-[var(--verde)] transition-colors rounded-md px-4 py-2 text-sm font-medium">
          Filtrar
        </button>
      </form>

      {error && <p className="text-sm text-[var(--rojo)] mb-4">No se han podido cargar las incidencias: {error.message}</p>}

      <div className="bg-white border border-[#DCEAD1] rounded-xl divide-y">
        {!error && incidencias?.length === 0 && (
          <p className="p-4 text-sm text-gray-500">No hay incidencias con estos filtros.</p>
        )}

        {incidencias?.map((incidencia: any) => {
          let contexto = ''
          if (incidencia.sesiones) {
            contexto = `${incidencia.sesiones.equipos?.nombre ?? '—'} · ${incidencia.sesiones.canchas?.pabellones?.nombre ?? ''}${incidencia.sesiones.canchas?.nombre ? ' · ' + incidencia.sesiones.canchas.nombre : ''} (entrenamiento)`
          } else if (incidencia.partidos) {
            contexto = `${incidencia.partidos.equipos?.nombre ?? '—'} vs ${incidencia.partidos.rival} · ${incidencia.partidos.canchas?.pabellones?.nombre ?? ''}${incidencia.partidos.canchas?.nombre ? ' · ' + incidencia.partidos.canchas.nombre : ''} (partido)`
          } else {
            contexto = `${incidencia.pabellones?.nombre ?? '—'}${incidencia.canchas?.nombre ? ' · ' + incidencia.canchas.nombre : ''} (general)`
          }

          return (
            <FilaIncidencia
              key={incidencia.id}
              incidencia={{
                id: incidencia.id,
                tipo: TIPOS_ETIQUETA[incidencia.tipo] ?? incidencia.tipo,
                descripcion: incidencia.descripcion,
                fotoUrl: incidencia.foto_url,
                fotoError: incidencia.foto_error,
                estado: incidencia.estado,
                fechaHora: incidencia.fecha_hora,
                resueltaEn: incidencia.resuelta_en,
                resueltaPorNombre: incidencia.resuelta_por?.nombre ?? null,
                reportadoPor: incidencia.reportado_por?.nombre ?? 'Desconocido',
                contexto,
              }}
            />
          )
        })}
      </div>
    </div>
  )
}
