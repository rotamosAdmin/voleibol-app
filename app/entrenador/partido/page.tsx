import { redirect } from 'next/navigation'
import Link from 'next/link'
import { Swords, Trophy } from 'lucide-react'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { fechaHoyEnZonaClub } from '@/lib/zonaHoraria'
import { coloresTipoLiga } from '@/lib/clasificacionEquipos'
import { ETIQUETA_ESTADO_PARTIDO, TONO_ESTADO_PARTIDO } from '@/lib/estadosPartido'
import { obtenerClasificaciones } from '@/lib/competiciones/obtenerClasificaciones'
import PageHeader from '@/components/ui/PageHeader'
import TrainingCard from '@/components/ui/TrainingCard'
import StatusBadge from '@/components/ui/StatusBadge'
import EmptyState from '@/components/ui/EmptyState'
import TablaClasificacion from '@/components/competiciones/TablaClasificacion'
import { textoLugarPartido } from '@/lib/partidos/lugarPartido'
import { TEXTO_FECHA_POR_CONFIRMAR } from '@/lib/partidos/fechaPorConfirmar'

const ESTADOS_OCULTOS_POR_DEFECTO = ['finalizado', 'cancelado']

function etiquetaFecha(fechaISO: string): string {
  const etiqueta = new Date(`${fechaISO}T12:00:00`).toLocaleDateString('es-ES', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Europe/Madrid',
  })
  return etiqueta.charAt(0).toUpperCase() + etiqueta.slice(1)
}

/**
 * Listado de los partidos del entrenador (issue #347, Fase 5 del análisis
 * #239) — punto de entrada desde "Más", análogo a "Hoy" pero sin acotar a un
 * único día: un partido no es semanal como un entrenamiento, así que aquí
 * caben tanto los próximos como (bajo "ver todos") los ya cerrados.
 */
export default async function PaginaPartidosEntrenador({
  searchParams,
}: {
  searchParams: Promise<{ todas?: string }>
}) {
  const sp = await searchParams
  const mostrarTodas = sp.todas === '1'

  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) redirect('/login')

  // Equipos que entrena (principal o segundo) — issue #363: base para
  // resolver su clasificación, no hay hoy una consulta que junte ambos
  // roles en un único listado.
  const equipoIds = await conTransaccion(async (client) => {
    const { rows } = await client.query<{ id: string }>(
      'select id from equipos where entrenador_principal_id = $1 or entrenador_secundario_id = $1',
      [usuarioId]
    )
    return rows.map((r) => r.id)
  }, usuarioId)
  const clasificaciones = await obtenerClasificaciones(equipoIds, usuarioId)

  const partidos = await conTransaccion(async (client) => {
    // Feature #587: los que tiene asignados, los que lleva por reasignación
    // y los de los equipos donde es segundo entrenador — los mismos en los
    // que puede entrar (app/entrenador/partido/[id]/page.tsx). La conexión
    // pg no hereda RLS (techdebt #171), así que se acota aquí.
    const { rows } = await client.query(
      `select
         p.id, p.rival, p.es_local, p.lugar, p.estado, p.fecha_por_confirmar,
         e.fecha_hora, eq.nombre as equipo_nombre, eq.tipo_liga as equipo_tipo_liga,
         ca.nombre as cancha_nombre, pa.nombre as pabellon_nombre,
         coalesce(rlp.nombre, asp.nombre) as responsable_nombre
       from partidos p
       join eventos e on e.id = p.evento_id
       join equipos eq on eq.id = e.equipo_id
       left join canchas ca on ca.id = e.cancha_id
       left join pabellones pa on pa.id = ca.pabellon_id
       left join usuarios asu on asu.id = p.entrenador_id
       left join personas asp on asp.id = asu.persona_id
       left join usuarios rlu on rlu.id = p.entrenador_real_id
       left join personas rlp on rlp.id = rlu.persona_id
       where p.entrenador_id = $1 or p.entrenador_real_id = $1 or eq.entrenador_secundario_id = $1
       order by e.fecha_hora asc`,
      [usuarioId]
    )
    return rows
  }, usuarioId)

  const visibles = mostrarTodas
    ? partidos
    : partidos.filter((p: any) => !ESTADOS_OCULTOS_POR_DEFECTO.includes(p.estado))
  const hayOcultos = !mostrarTodas && partidos.length > visibles.length

  // Feature #689: los partidos sin fecha real van todos a un único grupo
  // "Fecha y hora por confirmar" (detrás de los programados, por su fecha de
  // referencia de jornada), no bajo el día de esa fecha.
  const GRUPO_POR_CONFIRMAR = 'por-confirmar'
  const grupos = new Map<string, any[]>()
  for (const partido of visibles) {
    const clave = partido.fecha_por_confirmar ? GRUPO_POR_CONFIRMAR : fechaHoyEnZonaClub(new Date(partido.fecha_hora)).fechaISO
    if (!grupos.has(clave)) grupos.set(clave, [])
    grupos.get(clave)!.push(partido)
  }

  function tarjetaPartido(partido: any) {
    const badge = { texto: ETIQUETA_ESTADO_PARTIDO[partido.estado] ?? partido.estado, tono: TONO_ESTADO_PARTIDO[partido.estado] ?? 'neutral' }
    const colorLiga = coloresTipoLiga(partido.equipo_tipo_liga)
    const hora = partido.fecha_por_confirmar
      ? '—'
      : new Date(partido.fecha_hora).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' })

    return (
      <Link key={partido.id} href={`/entrenador/partido/${partido.id}`} className="block">
        <TrainingCard
          disposicion="lista"
          horaInicio={hora}
          horaRango={hora}
          equipoNombre={`${partido.equipo_nombre} vs ${partido.rival}`}
          colorFondo={colorLiga.fondo}
          colorBorde={colorLiga.borde}
          pabellonNombre={
            textoLugarPartido({ esLocal: partido.es_local, pabellonNombre: partido.pabellon_nombre, canchaNombre: partido.cancha_nombre, lugar: partido.lugar }) ??
            'Visitante'
          }
          canchaNombre={null}
          entrenadorEtiqueta={`Entrenador: ${partido.responsable_nombre ?? '—'}`}
          estadoBadge={<StatusBadge label={badge.texto} tono={badge.tono} solido />}
        />
      </Link>
    )
  }

  return (
    <div className="px-4 py-8 md:py-12">
      <div className="mx-auto max-w-md">
        <PageHeader
          titulo="Partidos"
          subtitulo="Tus partidos"
          tamanoTitulo="h1"
          icono={<Swords size={44} className="text-club" aria-hidden="true" />}
        />

        <div className="mt-6">
          <p className="mb-2 flex items-center gap-1.5 font-display text-sm font-semibold uppercase tracking-wide text-ink">
            <Trophy size={16} className="text-club" aria-hidden="true" />
            Clasificación
          </p>
          {clasificaciones.length === 0 ? (
            <EmptyState
              compacta
              icono={<Trophy size={32} className="text-club" />}
              titulo="Sin clasificación"
              descripcion="Todavía no hay datos de clasificación para tus equipos."
            />
          ) : (
            <div className="flex flex-col gap-4">
              {clasificaciones.map((c) => (
                <div key={c.competicionId}>
                  <p className="mb-1 font-body text-xs text-text-secondary">{c.competicionEtiqueta}</p>
                  <TablaClasificacion
                    filas={c.filas}
                    equipoPropioId={c.equipoId}
                    claveFilaPrefix={c.competicionId}
                  />
                </div>
              ))}
            </div>
          )}
        </div>

        {visibles.length === 0 ? (
          <div className="mt-10">
            <EmptyState
              icono={<Swords size={32} className="text-club" />}
              titulo="Sin partidos"
              descripcion={
                mostrarTodas
                  ? 'No tienes ningún partido asignado.'
                  : 'No tienes ningún partido pendiente por delante.'
              }
            />
            {hayOcultos && (
              <Link href="/entrenador/partido?todas=1" className="mt-3 block text-center text-sm font-medium text-club underline">
                Ver todos los partidos (incluidos finalizados y cancelados)
              </Link>
            )}
          </div>
        ) : (
          <div className="mt-6 space-y-6">
            {[...grupos.entries()].map(([fechaISO, partidosDelDia]) => (
              <div key={fechaISO}>
                <p className="mb-2 font-display text-sm font-semibold uppercase tracking-wide text-ink">
                  {fechaISO === GRUPO_POR_CONFIRMAR ? TEXTO_FECHA_POR_CONFIRMAR : etiquetaFecha(fechaISO)}
                </p>
                <div className="space-y-3">{partidosDelDia.map(tarjetaPartido)}</div>
              </div>
            ))}
          </div>
        )}

        {!mostrarTodas && hayOcultos && visibles.length > 0 && (
          <Link href="/entrenador/partido?todas=1" className="mt-4 block text-center text-xs text-text-secondary hover:underline">
            Ver todos los partidos (incluidos finalizados y cancelados)
          </Link>
        )}
        {mostrarTodas && (
          <Link href="/entrenador/partido" className="mt-4 block text-center text-xs text-text-secondary hover:underline">
            Ver solo pendientes
          </Link>
        )}
      </div>
    </div>
  )
}
