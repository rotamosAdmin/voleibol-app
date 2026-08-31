import { crearClienteSupabaseServidor } from '@/lib/supabaseServer'
import { fechaHoyEnZonaClub } from '@/lib/zonaHoraria'

type FilaEstadistica = {
  entrenador_id: string
  nombre: string
  sesiones_esperadas: number
  sesiones_registradas: number
  balones_perdidos: number
  reasignaciones: number
}

function primerDiaDelMes(fechaISO: string) {
  return fechaISO.slice(0, 8) + '01'
}

export default async function PaginaEstadisticas({
  searchParams,
}: {
  searchParams: Promise<{ desde?: string; hasta?: string; tipo_liga?: string }>
}) {
  const sp = await searchParams
  const { fechaISO: hoy } = fechaHoyEnZonaClub()
  const desde = sp.desde || primerDiaDelMes(hoy)
  const hasta = sp.hasta || hoy
  const tipoLiga = sp.tipo_liga || ''

  const supabase = await crearClienteSupabaseServidor()

  const [{ data: filas, error }, { data: incidenciasAbiertas }, { data: sesionesConTipo }, { data: partidosConTipo }] =
    await Promise.all([
      supabase.rpc('estadisticas_entrenadores', {
        p_desde: desde,
        p_hasta: hasta,
        p_tipo_liga: tipoLiga || null,
      }),
      supabase.from('incidencias').select('id').eq('estado', 'abierta'),
      supabase
        .from('sesiones')
        .select('balones_perdidos, equipos(tipo_liga)')
        .gte('fecha_hora', `${desde}T00:00:00`)
        .lte('fecha_hora', `${hasta}T23:59:59`),
      supabase
        .from('partidos')
        .select('balones_no_devueltos, equipos(tipo_liga)')
        .gte('fecha_hora', `${desde}T00:00:00`)
        .lte('fecha_hora', `${hasta}T23:59:59`),
    ])

  const datos: FilaEstadistica[] = filas ?? []

  const totalBalonesEntrenos = datos.reduce((acc, f) => acc + f.balones_perdidos, 0)
  const totalBalonesPartidos = (partidosConTipo ?? []).reduce((acc, p: any) => acc + (p.balones_no_devueltos ?? 0), 0)
  const totalEsperadas = datos.reduce((acc, f) => acc + f.sesiones_esperadas, 0)
  const totalRegistradas = datos.reduce((acc, f) => acc + f.sesiones_registradas, 0)
  const totalSinRegistrar = Math.max(0, totalEsperadas - totalRegistradas)
  const cumplimiento = totalEsperadas > 0 ? Math.round((totalRegistradas / totalEsperadas) * 100) : null

  const sumarPorTipoLiga = (lista: any[], campo: string) => {
    const resultado = { federado: 0, ads: 0 }
    for (const fila of lista) {
      const tipo = fila.equipos?.tipo_liga
      if (tipo === 'federado') resultado.federado += fila[campo] ?? 0
      if (tipo === 'ads') resultado.ads += fila[campo] ?? 0
    }
    return resultado
  }
  const perdidosPorLiga = sumarPorTipoLiga(sesionesConTipo ?? [], 'balones_perdidos')
  const noDevueltosPorLiga = sumarPorTipoLiga(partidosConTipo ?? [], 'balones_no_devueltos')

  const rankingPerdidos = [...datos].filter((f) => f.balones_perdidos > 0).sort((a, b) => b.balones_perdidos - a.balones_perdidos)
  const maxPerdidos = rankingPerdidos[0]?.balones_perdidos ?? 1

  const rankingCumplimiento = [...datos]
    .filter((f) => f.sesiones_esperadas > 0)
    .map((f) => ({ ...f, porcentaje: Math.round((f.sesiones_registradas / f.sesiones_esperadas) * 100) }))
    .sort((a, b) => a.porcentaje - b.porcentaje)
    .filter((f) => f.porcentaje < 100)

  const rankingReasignaciones = [...datos].filter((f) => f.reasignaciones > 0).sort((a, b) => b.reasignaciones - a.reasignaciones)
  const maxReasignaciones = rankingReasignaciones[0]?.reasignaciones ?? 1

  return (
    <div>
      <h2 className="font-display uppercase tracking-wide font-semibold text-[var(--tinta)] mb-4">Estadísticas</h2>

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
          <label className="block text-xs text-gray-600 mb-1">Tipo de liga</label>
          <select name="tipo_liga" defaultValue={tipoLiga} className="border border-gray-300 rounded-lg px-3 py-2 text-sm">
            <option value="">Todos</option>
            <option value="federado">Federado</option>
            <option value="ads">ADS</option>
          </select>
        </div>
        <button type="submit" className="bg-[var(--verde-oscuro)] text-white hover:bg-[var(--verde)] transition-colors rounded-md px-4 py-2 text-sm font-medium">
          Filtrar
        </button>
      </form>

      {error && <p className="text-sm text-[var(--rojo)] mb-4">No se han podido cargar las estadísticas: {error.message}</p>}

      {/* Tarjetas resumen */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-8">
        <div className="bg-white border border-[#DCEAD1] rounded-xl p-4">
          <p className="text-xs text-gray-500 mb-1">Balones perdidos</p>
          <p className="text-2xl font-medium">{totalBalonesEntrenos + totalBalonesPartidos}</p>
          <p className="text-xs text-gray-400 mt-0.5">{totalBalonesEntrenos} entrenos · {totalBalonesPartidos} partidos</p>
        </div>
        <div className="bg-white border border-[#DCEAD1] rounded-xl p-4">
          <p className="text-xs text-gray-500 mb-1">Cumplimiento de registro</p>
          <p className="text-2xl font-medium">{cumplimiento !== null ? `${cumplimiento}%` : '—'}</p>
        </div>
        <div className="bg-white border border-[#DCEAD1] rounded-xl p-4">
          <p className="text-xs text-gray-500 mb-1">Sesiones sin registrar</p>
          <p className="text-2xl font-medium">{totalSinRegistrar}</p>
        </div>
        <div className="bg-white border border-[#DCEAD1] rounded-xl p-4">
          <p className="text-xs text-gray-500 mb-1">Incidencias abiertas</p>
          <p className="text-2xl font-medium">{incidenciasAbiertas?.length ?? 0}</p>
        </div>
      </div>

      {/* Comparativa Federado vs ADS */}
      <p className="text-sm font-medium mb-2">Federado vs ADS</p>
      <div className="grid grid-cols-2 gap-3 mb-8">
        <div className="bg-white border border-[#DCEAD1] rounded-xl p-4">
          <p className="text-xs text-blue-700 bg-blue-50 inline-block rounded-md px-2 py-0.5 mb-2">Federado</p>
          <p className="text-sm text-gray-600">
            Balones perdidos (entrenos): <span className="font-medium text-gray-900">{perdidosPorLiga.federado}</span>
          </p>
          <p className="text-sm text-gray-600">
            No devueltos (partidos): <span className="font-medium text-gray-900">{noDevueltosPorLiga.federado}</span>
          </p>
        </div>
        <div className="bg-white border border-[#DCEAD1] rounded-xl p-4">
          <p className="text-xs text-amber-700 bg-amber-50 inline-block rounded-md px-2 py-0.5 mb-2">ADS</p>
          <p className="text-sm text-gray-600">
            Balones perdidos (entrenos): <span className="font-medium text-gray-900">{perdidosPorLiga.ads}</span>
          </p>
          <p className="text-sm text-gray-600">
            No devueltos (partidos): <span className="font-medium text-gray-900">{noDevueltosPorLiga.ads}</span>
          </p>
        </div>
      </div>

      {/* Ranking balones perdidos */}
      <p className="text-sm font-medium mb-2">Balones perdidos por entrenador</p>
      <div className="bg-white border border-[#DCEAD1] rounded-xl p-4 mb-8">
        {rankingPerdidos.length === 0 && <p className="text-sm text-gray-400">Sin balones perdidos en este periodo.</p>}
        {rankingPerdidos.map((f) => (
          <div key={f.entrenador_id} className="mb-3 last:mb-0">
            <div className="flex justify-between text-sm mb-1">
              <span>{f.nombre}</span>
              <span className="text-gray-500">{f.balones_perdidos}</span>
            </div>
            <div className="bg-gray-100 rounded h-2">
              <div
                className="bg-red-400 h-2 rounded"
                style={{ width: `${(f.balones_perdidos / maxPerdidos) * 100}%` }}
              />
            </div>
          </div>
        ))}
      </div>

      {/* Ranking cumplimiento */}
      <p className="text-sm font-medium mb-2">Menor cumplimiento de registro</p>
      <div className="bg-white border border-[#DCEAD1] rounded-xl divide-y mb-8">
        {rankingCumplimiento.length === 0 && <p className="text-sm text-gray-400 p-4">Todo el mundo ha registrado sus sesiones en este periodo.</p>}
        {rankingCumplimiento.map((f) => (
          <div key={f.entrenador_id} className="p-4 flex justify-between items-center">
            <span className="text-sm">{f.nombre}</span>
            <span className="text-sm text-[var(--rojo)]">
              {f.sesiones_registradas}/{f.sesiones_esperadas} sesiones ({f.porcentaje}%)
            </span>
          </div>
        ))}
      </div>

      {/* Ranking reasignaciones */}
      <p className="text-sm font-medium mb-2">Reasignaciones (entrenamientos cedidos a otra persona)</p>
      <div className="bg-white border border-[#DCEAD1] rounded-xl p-4">
        {rankingReasignaciones.length === 0 && <p className="text-sm text-gray-400">Sin reasignaciones en este periodo.</p>}
        {rankingReasignaciones.map((f) => (
          <div key={f.entrenador_id} className="mb-3 last:mb-0">
            <div className="flex justify-between text-sm mb-1">
              <span>{f.nombre}</span>
              <span className="text-gray-500">{f.reasignaciones}</span>
            </div>
            <div className="bg-gray-100 rounded h-2">
              <div
                className="bg-amber-400 h-2 rounded"
                style={{ width: `${(f.reasignaciones / maxReasignaciones) * 100}%` }}
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
