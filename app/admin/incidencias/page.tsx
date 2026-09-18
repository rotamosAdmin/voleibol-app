import { conTransaccion } from '@/lib/db/conTransaccion'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import FilaIncidencia from './FilaIncidencia'

const TIPOS_ETIQUETA: Record<string, string> = {
  red: 'Red',
  poste: 'Poste',
  material: 'Material',
  otra: 'Otra',
  conflicto_horario: 'Conflicto de horario',
  cierre_recurso: 'Cierre de instalación',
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

  const usuarioId = await obtenerUsuarioActual()

  const { incidencias, error } = usuarioId
    ? await conTransaccion(async (client) => {
        const { rows: adminRows } = await client.query<{ es_admin: boolean }>('select es_admin() as es_admin')
        if (!adminRows[0]?.es_admin) return { incidencias: [] as any[], error: { message: 'Solo un administrador puede ver esto' } }

        const condiciones: string[] = []
        const parametros: string[] = []
        if (estado !== 'todas') { parametros.push(estado); condiciones.push(`o.estado = $${parametros.length}`) }
        if (tipo) { parametros.push(tipo); condiciones.push(`i.tipo = $${parametros.length}`) }
        const whereSql = condiciones.length > 0 ? `where ${condiciones.join(' and ')}` : ''

        // Lee de la cabecera unificada "operaciones" (techdebt #332):
        // estado/descripcion/fecha_hora/resuelta_en/resuelta_por y las
        // referencias de ubicación viven ahí. "incidencias" sigue siendo la
        // fuente de "tipo" (red/poste/conflicto_horario/...) — no confundir
        // con operaciones.tipo, que es solo el discriminador grueso
        // ('incidencia'/'tarea'/'alerta'/'solicitud') — y de foto_url/
        // foto_error, que no tienen equivalente en "operaciones".
        const { rows } = await client.query(
          `select
             i.id, i.tipo, o.descripcion, i.foto_url, i.foto_error, o.estado, o.fecha_hora, o.resuelta_en,
             resp.nombre as resuelta_por_nombre, repp.nombre as reportado_por_nombre,
             seq.nombre as sesion_equipo_nombre, sca.nombre as sesion_cancha_nombre, spa.nombre as sesion_pabellon_nombre,
             p.rival as partido_rival, peq.nombre as partido_equipo_nombre, pca.nombre as partido_cancha_nombre, ppa.nombre as partido_pabellon_nombre,
             gpa.nombre as general_pabellon_nombre, gca.nombre as general_cancha_nombre
           from incidencias i
           join operaciones o on o.id = i.operacion_id
           left join usuarios res on res.id = o.resuelta_por
           left join personas resp on resp.id = res.persona_id
           left join usuarios rep on rep.id = o.creador_id
           left join personas repp on repp.id = rep.persona_id
           left join sesiones s on s.id = o.sesion_id
           left join eventos se on se.id = s.evento_id
           left join equipos seq on seq.id = se.equipo_id
           left join canchas sca on sca.id = se.cancha_id
           left join pabellones spa on spa.id = sca.pabellon_id
           left join partidos p on p.id = o.partido_id
           left join equipos peq on peq.id = p.equipo_id
           left join canchas pca on pca.id = p.cancha_id
           left join pabellones ppa on ppa.id = pca.pabellon_id
           left join pabellones gpa on gpa.id = o.pabellon_id
           left join canchas gca on gca.id = o.cancha_id
           ${whereSql}
           order by o.fecha_hora ${orden === 'antigua' ? 'asc' : 'desc'}`,
          parametros
        )
        const incidencias = rows.map((fila: any) => ({
          id: fila.id,
          tipo: fila.tipo,
          descripcion: fila.descripcion,
          foto_url: fila.foto_url,
          foto_error: fila.foto_error,
          estado: fila.estado,
          fecha_hora: fila.fecha_hora,
          resuelta_en: fila.resuelta_en,
          resuelta_por: fila.resuelta_por_nombre ? { nombre: fila.resuelta_por_nombre } : null,
          reportado_por: fila.reportado_por_nombre ? { nombre: fila.reportado_por_nombre } : null,
          sesiones: fila.sesion_equipo_nombre
            ? { equipos: { nombre: fila.sesion_equipo_nombre }, canchas: { nombre: fila.sesion_cancha_nombre, pabellones: { nombre: fila.sesion_pabellon_nombre } } }
            : null,
          partidos: fila.partido_equipo_nombre
            ? { rival: fila.partido_rival, equipos: { nombre: fila.partido_equipo_nombre }, canchas: { nombre: fila.partido_cancha_nombre, pabellones: { nombre: fila.partido_pabellon_nombre } } }
            : null,
          pabellones: fila.general_pabellon_nombre ? { nombre: fila.general_pabellon_nombre } : null,
          canchas: fila.general_cancha_nombre ? { nombre: fila.general_cancha_nombre } : null,
        }))
        return { incidencias, error: null as { message: string } | null }
      }, usuarioId)
    : { incidencias: [] as any[], error: null as { message: string } | null }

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
            <option value="cierre_recurso">Cierre de instalación</option>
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
