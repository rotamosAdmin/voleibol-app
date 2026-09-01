import { crearClienteSupabaseServidor } from '@/lib/supabaseServer'
import { fechaHoyEnZonaClub } from '@/lib/zonaHoraria'

function primerDiaDelMes(fechaISO: string) {
  return fechaISO.slice(0, 8) + '01'
}

export default async function PaginaReasignaciones({
  searchParams,
}: {
  searchParams: Promise<{ desde?: string; hasta?: string; entrenador?: string }>
}) {
  const sp = await searchParams
  const { fechaISO: hoy } = fechaHoyEnZonaClub()
  const desde = sp.desde || primerDiaDelMes(hoy)
  const hasta = sp.hasta || hoy
  const entrenadorFiltro = sp.entrenador || ''

  const supabase = await crearClienteSupabaseServidor()

  const { data: entrenadores } = await supabase
    .from('perfiles')
    .select('id, nombre')
    .eq('rol', 'entrenador')
    .order('nombre')

  let consulta = supabase
    .from('historial_reasignaciones')
    .select(`
      id, fecha_hora,
      equipos ( nombre ),
      anterior:perfiles!historial_reasignaciones_entrenador_anterior_id_fkey ( id, nombre ),
      nuevo:perfiles!historial_reasignaciones_entrenador_nuevo_id_fkey ( nombre ),
      reasignado_por:perfiles!historial_reasignaciones_reasignado_por_fkey ( nombre )
    `)
    .gte('fecha_hora', `${desde}T00:00:00`)
    .lte('fecha_hora', `${hasta}T23:59:59`)
    .order('fecha_hora', { ascending: false })

  if (entrenadorFiltro) {
    consulta = consulta.or(
      `entrenador_anterior_id.eq.${entrenadorFiltro},entrenador_nuevo_id.eq.${entrenadorFiltro}`
    )
  }

  const { data: historial, error } = await consulta

  // Ranking: quién cede entrenamientos con más frecuencia (aparece como
  // "anterior", es decir, se lo han quitado a él/ella)
  const conteoPorEntrenador = new Map<string, { nombre: string; total: number }>()
  for (const fila of historial ?? []) {
    const anterior = (fila as any).anterior
    if (!anterior) continue
    const actual = conteoPorEntrenador.get(anterior.id) ?? { nombre: anterior.nombre, total: 0 }
    actual.total += 1
    conteoPorEntrenador.set(anterior.id, actual)
  }
  const ranking = [...conteoPorEntrenador.values()].sort((a, b) => b.total - a.total)
  const maxRanking = ranking[0]?.total ?? 1

  return (
    <div>
      <h2 className="font-display uppercase tracking-wide font-semibold text-[var(--tinta)] mb-4">Reasignaciones</h2>

      <form method="GET" className="bg-white border border-[#DCEAD1] rounded-xl p-4 flex flex-wrap gap-3 items-end mb-6">
        <div>
          <label className="block text-xs text-gray-600 mb-1">Desde</label>
          <input type="date" name="desde" defaultValue={desde} className="border border-gray-300 rounded-lg px-3 py-2 text-sm" />
        </div>
        <div>
          <label className="block text-xs text-gray-600 mb-1">Hasta</label>
          <input type="date" name="hasta" defaultValue={hasta} className="border border-gray-300 rounded-lg px-3 py-2 text-sm" />
        </div>
        <div>
          <label className="block text-xs text-gray-600 mb-1">Entrenador (implicado)</label>
          <select name="entrenador" defaultValue={entrenadorFiltro} className="border border-gray-300 rounded-lg px-3 py-2 text-sm">
            <option value="">Todos</option>
            {entrenadores?.map((en) => <option key={en.id} value={en.id}>{en.nombre}</option>)}
          </select>
        </div>
        <button type="submit" className="bg-[var(--verde-oscuro)] text-white hover:bg-[var(--verde)] transition-colors rounded-md px-4 py-2 text-sm font-medium">
          Filtrar
        </button>
      </form>

      {error && <p className="text-sm text-[var(--rojo)] mb-4">No se ha podido cargar el histórico: {error.message}</p>}

      <p className="text-sm font-medium mb-2">Quién cede entrenamientos con más frecuencia</p>
      <div className="bg-white border border-[#DCEAD1] rounded-xl p-4 mb-8">
        {ranking.length === 0 && <p className="text-sm text-gray-400">Sin reasignaciones en este periodo.</p>}
        {ranking.map((r) => (
          <div key={r.nombre} className="mb-3 last:mb-0">
            <div className="flex justify-between text-sm mb-1">
              <span>{r.nombre}</span>
              <span className="text-gray-500">{r.total}</span>
            </div>
            <div className="bg-gray-100 rounded h-2">
              <div className="bg-amber-400 h-2 rounded" style={{ width: `${(r.total / maxRanking) * 100}%` }} />
            </div>
          </div>
        ))}
      </div>

      <p className="text-sm font-medium mb-2">Historial completo</p>
      <div className="bg-white border border-[#DCEAD1] rounded-xl divide-y">
        {!error && historial?.length === 0 && (
          <p className="p-4 text-sm text-gray-400">No hay reasignaciones con estos filtros.</p>
        )}
        {historial?.map((fila: any) => (
          <div key={fila.id} className="p-4 text-sm">
            <div className="flex justify-between items-center mb-1">
              <span className="font-medium">{fila.equipos?.nombre ?? '—'}</span>
              <span className="text-xs text-gray-400">
                {new Date(fila.fecha_hora).toLocaleString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' })}
              </span>
            </div>
            <p className="text-gray-600">
              {fila.anterior?.nombre ?? 'Sin entrenador previo'} → <span className="font-medium">{fila.nuevo?.nombre ?? '—'}</span>
            </p>
            <p className="text-xs text-gray-400 mt-0.5">Reasignado por {fila.reasignado_por?.nombre ?? '—'}</p>
          </div>
        ))}
      </div>
    </div>
  )
}
