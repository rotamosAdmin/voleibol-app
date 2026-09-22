import { conTransaccion } from '@/lib/db/conTransaccion'
import { fechaHoyEnZonaClub, construirFechaHora } from '@/lib/zonaHoraria'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'

function sumarDias(fechaISO: string, n: number): string {
  const d = new Date(`${fechaISO}T12:00:00`)
  d.setDate(d.getDate() + n)
  return d.toISOString().slice(0, 10)
}

function primerDiaDelMes(fechaISO: string) {
  return fechaISO.slice(0, 8) + '01'
}

type Entrenador = { id: string; nombre: string }
type FilaHistorial = {
  id: string
  fecha_hora: string
  equipo_nombre: string | null
  anterior_id: string | null
  anterior_nombre: string | null
  nuevo_nombre: string | null
  reasignado_por_nombre: string | null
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

  const usuarioId = await obtenerUsuarioActual()

  const { entrenadores, historial, error } = usuarioId
    ? await conTransaccion(async (client) => {
        const { rows: adminRows } = await client.query<{ es_admin: boolean }>('select es_admin() as es_admin')
        if (!adminRows[0]?.es_admin) {
          return { entrenadores: [] as Entrenador[], historial: [] as FilaHistorial[], error: 'Solo un administrador puede ver el historial de reasignaciones' }
        }

        const { rows: entrenadoresRows } = await client.query<Entrenador>(
          `select u.id, p.nombre
             from usuarios u
             join personas p on p.id = u.persona_id
             join persona_roles pr on pr.persona_id = p.id and pr.rol = 'entrenador'
            order by p.nombre`
        )

        const { rows: historialRows } = await client.query<FilaHistorial>(
          `select
             hr.id, hr.fecha_hora,
             eq.nombre as equipo_nombre,
             ant.id as anterior_id, antp.nombre as anterior_nombre,
             nuep.nombre as nuevo_nombre,
             reap.nombre as reasignado_por_nombre
           from historial_reasignaciones hr
           left join equipos eq on eq.id = hr.equipo_id
           left join usuarios ant on ant.id = hr.entrenador_anterior_id
           left join personas antp on antp.id = ant.persona_id
           left join usuarios nue on nue.id = hr.entrenador_nuevo_id
           left join personas nuep on nuep.id = nue.persona_id
           left join usuarios rea on rea.id = hr.reasignado_por
           left join personas reap on reap.id = rea.persona_id
           where hr.fecha_hora >= $1 and hr.fecha_hora < $2
             and ($3::uuid is null or hr.entrenador_anterior_id = $3 or hr.entrenador_nuevo_id = $3)
           order by hr.fecha_hora desc`,
          [construirFechaHora(desde, '00:00'), construirFechaHora(sumarDias(hasta, 1), '00:00'), entrenadorFiltro || null]
        )

        return { entrenadores: entrenadoresRows, historial: historialRows, error: null as string | null }
      }, usuarioId)
    : { entrenadores: [] as Entrenador[], historial: [] as FilaHistorial[], error: 'No autenticado' }

  // Ranking: quién cede entrenamientos con más frecuencia (aparece como
  // "anterior", es decir, se lo han quitado a él/ella)
  const conteoPorEntrenador = new Map<string, { nombre: string; total: number }>()
  for (const fila of historial) {
    if (!fila.anterior_id) continue
    const actual = conteoPorEntrenador.get(fila.anterior_id) ?? { nombre: fila.anterior_nombre ?? '—', total: 0 }
    actual.total += 1
    conteoPorEntrenador.set(fila.anterior_id, actual)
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
            {entrenadores.map((en) => <option key={en.id} value={en.id}>{en.nombre}</option>)}
          </select>
        </div>
        <button type="submit" className="bg-[var(--verde-oscuro)] text-white hover:bg-[var(--verde)] transition-colors rounded-md px-4 py-2 text-sm font-medium">
          Filtrar
        </button>
      </form>

      {error && <p className="text-sm text-[var(--rojo)] mb-4">No se ha podido cargar el histórico: {error}</p>}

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
        {!error && historial.length === 0 && (
          <p className="p-4 text-sm text-gray-400">No hay reasignaciones con estos filtros.</p>
        )}
        {historial.map((fila) => (
          <div key={fila.id} className="p-4 text-sm">
            <div className="flex justify-between items-center mb-1">
              <span className="font-medium">{fila.equipo_nombre ?? '—'}</span>
              <span className="text-xs text-gray-400">
                {new Date(fila.fecha_hora).toLocaleString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' })}
              </span>
            </div>
            <p className="text-gray-600">
              {fila.anterior_nombre ?? 'Sin entrenador previo'} → <span className="font-medium">{fila.nuevo_nombre ?? '—'}</span>
            </p>
            <p className="text-xs text-gray-400 mt-0.5">Reasignado por {fila.reasignado_por_nombre ?? '—'}</p>
          </div>
        ))}
      </div>
    </div>
  )
}
