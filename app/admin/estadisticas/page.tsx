import { conTransaccion } from '@/lib/db/conTransaccion'
import { fechaHoyEnZonaClub, construirFechaHora } from '@/lib/zonaHoraria'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'

function sumarDias(fechaISO: string, n: number): string {
  const d = new Date(`${fechaISO}T12:00:00`)
  d.setDate(d.getDate() + n)
  return d.toISOString().slice(0, 10)
}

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

  const usuarioId = await obtenerUsuarioActual()

  const { datos, error, incidenciasAbiertas, sesionesConTipo, partidosConTipo } = usuarioId
    ? await conTransaccion(async (client) => {
        const { rows: adminRows } = await client.query<{ es_admin: boolean }>('select es_admin() as es_admin')
        if (!adminRows[0]?.es_admin) {
          return {
            datos: [] as FilaEstadistica[],
            error: 'Solo un administrador puede consultar estas estadísticas',
            incidenciasAbiertas: 0,
            sesionesConTipo: [] as { balones_perdidos: number; tipo_liga: string | null }[],
            partidosConTipo: [] as { balones_no_devueltos: number; tipo_liga: string | null }[],
          }
        }

        // Secuencial: un mismo cliente pg no puede ejecutar consultas en
        // paralelo (una sola conexión) — a diferencia de supabase.from(),
        // que sí abría una petición HTTP independiente por consulta.
        const estadisticas = await client.query<FilaEstadistica>(
          `select entrenador_id, nombre,
                  sesiones_esperadas::int as sesiones_esperadas,
                  sesiones_registradas::int as sesiones_registradas,
                  balones_perdidos::int as balones_perdidos,
                  reasignaciones::int as reasignaciones
           from estadisticas_entrenadores($1, $2, $3)`,
          [desde, hasta, tipoLiga || null]
        )
        const incidencias = await client.query<{ total: number }>(
          `select count(*)::int as total from incidencias where estado = 'abierta'`
        )
        const sesiones = await client.query<{ balones_perdidos: number; tipo_liga: string | null }>(
          `select s.balones_perdidos, eq.tipo_liga
           from sesiones s
           join eventos e on e.id = s.evento_id
           join equipos eq on eq.id = e.equipo_id
           where e.fecha_hora >= $1 and e.fecha_hora < $2`,
          [construirFechaHora(desde, '00:00'), construirFechaHora(sumarDias(hasta, 1), '00:00')]
        )
        const partidos = await client.query<{ balones_no_devueltos: number; tipo_liga: string | null }>(
          `select p.balones_no_devueltos, eq.tipo_liga
           from partidos p
           join eventos e on e.id = p.evento_id
           join equipos eq on eq.id = e.equipo_id
           where e.fecha_hora >= $1 and e.fecha_hora < $2`,
          [construirFechaHora(desde, '00:00'), construirFechaHora(sumarDias(hasta, 1), '00:00')]
        )

        return {
          datos: estadisticas.rows,
          error: null as string | null,
          incidenciasAbiertas: incidencias.rows[0]?.total ?? 0,
          sesionesConTipo: sesiones.rows,
          partidosConTipo: partidos.rows,
        }
      }, usuarioId)
    : {
        datos: [] as FilaEstadistica[],
        error: 'No autenticado',
        incidenciasAbiertas: 0,
        sesionesConTipo: [] as { balones_perdidos: number; tipo_liga: string | null }[],
        partidosConTipo: [] as { balones_no_devueltos: number; tipo_liga: string | null }[],
      }

  const totalBalonesEntrenos = datos.reduce((acc, f) => acc + f.balones_perdidos, 0)
  const totalBalonesPartidos = partidosConTipo.reduce((acc, p) => acc + (p.balones_no_devueltos ?? 0), 0)
  const totalEsperadas = datos.reduce((acc, f) => acc + f.sesiones_esperadas, 0)
  const totalRegistradas = datos.reduce((acc, f) => acc + f.sesiones_registradas, 0)
  const totalSinRegistrar = Math.max(0, totalEsperadas - totalRegistradas)
  const cumplimiento = totalEsperadas > 0 ? Math.round((totalRegistradas / totalEsperadas) * 100) : null

  function sumarPorTipoLiga<K extends string>(
    lista: ({ tipo_liga: string | null } & Record<K, number>)[],
    campo: K
  ) {
    const resultado = { federado: 0, ads: 0 }
    for (const fila of lista) {
      if (fila.tipo_liga === 'federado') resultado.federado += fila[campo] ?? 0
      if (fila.tipo_liga === 'ads') resultado.ads += fila[campo] ?? 0
    }
    return resultado
  }
  const perdidosPorLiga = sumarPorTipoLiga(sesionesConTipo, 'balones_perdidos')
  const noDevueltosPorLiga = sumarPorTipoLiga(partidosConTipo, 'balones_no_devueltos')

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

      {error && <p className="text-sm text-[var(--rojo)] mb-4">No se han podido cargar las estadísticas: {error}</p>}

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
          <p className="text-2xl font-medium">{incidenciasAbiertas}</p>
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
