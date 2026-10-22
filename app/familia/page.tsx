import { redirect } from 'next/navigation'
import { conLecturasAgrupadas } from '@/lib/db/conTransaccion'
import { CalendarDays, Trophy } from 'lucide-react'
import PageHeader from '@/components/ui/PageHeader'
import StatusBadge from '@/components/ui/StatusBadge'
import EmptyState from '@/components/ui/EmptyState'
import ProximoEntrenamientoCard from '@/components/deportista/ProximoEntrenamientoCard'
import ProximoPartidoCard from '@/components/deportista/ProximoPartidoCard'
import MiSemanaNavegable from '@/components/deportista/MiSemanaNavegable'
import CalendarioPartidosCard from '@/components/deportista/CalendarioPartidosCard'
import { TablaClasificacionCompacta } from '@/components/deportista/ClasificacionCard'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { obtenerIdentidad } from '@/lib/auth/roles'
import { obtenerHijosFamilia, type HijoFamilia } from '@/lib/familia/obtenerHijosFamilia'
import { obtenerClasificaciones } from '@/lib/competiciones/obtenerClasificaciones'
import { CATEGORIAS, GENEROS, TIPOS_LIGA, etiquetaDe } from '@/lib/clasificacionEquipos'
import { obtenerProximoEntrenamientoDeportista } from '@/lib/deportista/obtenerProximoEntrenamientoDeportista'
import { obtenerProximoPartidoDeportista } from '@/lib/deportista/obtenerProximoPartidoDeportista'
import { obtenerMiSemanaDeportista, lunesDeLaSemana } from '@/lib/deportista/obtenerMiSemanaDeportista'
import { obtenerCalendarioPartidosDeportista } from '@/lib/deportista/obtenerCalendarioPartidosDeportista'
import { fechaHoyEnZonaClub, sumarDias } from '@/lib/zonaHoraria'
import { obtenerZonaClub } from '@/lib/club'
import { rangoSemana } from '@/lib/formatoFecha'
import { exigirPermiso } from '@/lib/auth/permisos'

const PARTIDOS_VISIBLES_TARJETA = 2

type Semana = { inicio: string; rangoTexto: string; hrefAnterior: string; hrefSiguiente: string }

/**
 * Asistencia de un hijo (feature #580, épica #572): el tutor responde por
 * cualquiera de sus hijos vinculados, tenga o no cuenta propia. Reutiliza
 * tal cual las tarjetas y modales de Deportista (#435-#439, #444) con
 * `deportistaId`, que el modal envía a `/api/deportistas/asistencia` — ahí
 * se comprueba que el hijo pertenece a la familia del tutor. Las lecturas
 * reciben la persona del hijo para precargar su respuesta, no la del tutor.
 */
async function bloqueAsistenciaHijo(hijo: HijoFamilia, usuarioId: string, semana: Semana) {
  const equipoIds = hijo.equipos.map((e) => e.id)
  const [proximoEntrenamiento, proximoPartido, { dias }, partidos] = await Promise.all([
    obtenerProximoEntrenamientoDeportista(equipoIds, usuarioId, hijo.id),
    obtenerProximoPartidoDeportista(equipoIds, usuarioId, hijo.id),
    obtenerMiSemanaDeportista(equipoIds, semana.inicio, usuarioId, hijo.id),
    obtenerCalendarioPartidosDeportista(equipoIds, usuarioId, hijo.id, { conConvocatoriasPuntuales: true }),
  ])

  return (
    <div className="mt-3 flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {proximoEntrenamiento ? (
          <ProximoEntrenamientoCard entrenamiento={proximoEntrenamiento} deportistaId={hijo.id} />
        ) : (
          <EmptyState
            compacta
            icono={<CalendarDays size={32} className="text-club" aria-hidden="true" />}
            titulo="Sin próximo entrenamiento"
            descripcion="No hay ningún entrenamiento programado."
          />
        )}
        {proximoPartido ? (
          <ProximoPartidoCard partido={proximoPartido} deportistaId={hijo.id} />
        ) : (
          <EmptyState
            compacta
            icono={<Trophy size={32} className="text-club" aria-hidden="true" />}
            titulo="Sin próximo partido"
            descripcion="No hay ningún partido programado."
          />
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <MiSemanaNavegable
          dias={dias}
          rangoTexto={semana.rangoTexto}
          hrefAnterior={semana.hrefAnterior}
          hrefSiguiente={semana.hrefSiguiente}
          titulo="Su semana"
          deportistaId={hijo.id}
        />
        <CalendarioPartidosCard
          partidos={partidos}
          titulo="Próximos partidos"
          icono={<Trophy size={22} strokeWidth={1.75} aria-hidden="true" />}
          limite={PARTIDOS_VISIBLES_TARJETA}
          filasMinimas={PARTIDOS_VISIBLES_TARJETA}
          deportistaId={hijo.id}
        />
      </div>
    </div>
  )
}

async function bloqueClasificacionHijo(hijo: HijoFamilia, usuarioId: string) {
  const clasificaciones = await obtenerClasificaciones(
    hijo.equipos.map((e) => e.id),
    usuarioId
  )
  if (clasificaciones.length === 0) return null

  return (
    <div className="mt-3 flex flex-col gap-3">
      {clasificaciones.map((c) => (
        <div key={c.competicionId}>
          <p className="mb-1 flex items-center gap-1.5 font-body text-xs text-text-secondary">
            <Trophy size={14} className="text-club" aria-hidden="true" />
            {c.competicionEtiqueta}
          </p>
          <TablaClasificacionCompacta filas={c.filas} equipoPropioId={c.equipoId} expandida />
        </div>
      ))}
    </div>
  )
}

export default async function PaginaFamilia({
  searchParams = Promise.resolve({}),
}: {
  searchParams?: Promise<{ semana?: string }>
} = {}) {
  await exigirPermiso('accederFamilia')
  const sp = await searchParams
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) redirect('/login')

  const identidad = await obtenerIdentidad(usuarioId)
  if (!identidad) redirect('/login')

  const hijos = await obtenerHijosFamilia(identidad.personaId, usuarioId)

  // Misma navegación por `?semana=` que el dashboard de Deportista: una sola
  // semana para todos los hijos de la página.
  const zona = await obtenerZonaClub()
  const { fechaISO: hoy } = fechaHoyEnZonaClub(zona)
  const inicioSemana = sp.semana || lunesDeLaSemana(hoy)
  const finSemana = sumarDias(inicioSemana, 6)
  const semana: Semana = {
    inicio: inicioSemana,
    rangoTexto:
      rangoSemana(inicioSemana, finSemana),
    hrefAnterior: `/familia?semana=${sumarDias(inicioSemana, -7)}`,
    hrefSiguiente: `/familia?semana=${sumarDias(inicioSemana, 7)}`,
  }

  const [bloquesClasificacion, bloquesAsistencia] = await conLecturasAgrupadas(
    () =>
      Promise.all([
        Promise.all(hijos.map((hijo) => bloqueClasificacionHijo(hijo, usuarioId))),
        Promise.all(hijos.map((hijo) => (hijo.equipos.length > 0 ? bloqueAsistenciaHijo(hijo, usuarioId, semana) : null))),
      ]),
    usuarioId
  )

  return (
    <div className="flex flex-col gap-6">
      <PageHeader titulo={identidad.nombre} subtitulo={identidad.email ?? identidad.username ?? undefined} />

      {hijos.length === 0 ? (
        <p className="rounded-lg border border-line bg-surface p-4 text-sm font-body text-text-secondary">
          Todavía no tienes ningún hijo/a vinculado.
        </p>
      ) : (
        hijos.map((hijo, i) => (
          <div key={hijo.id}>
            <h2 className="mb-2 font-display text-sm font-semibold uppercase tracking-wide text-ink">{hijo.nombre}</h2>

            {hijo.equipos.length === 0 ? (
              <p className="rounded-lg border border-line bg-surface p-4 text-sm font-body text-text-secondary">
                Todavía no pertenece a ningún equipo.
              </p>
            ) : (
              <div className="divide-y divide-line rounded-lg border border-line bg-surface">
                {hijo.equipos.map((equipo) => (
                  <div key={equipo.id} className="flex flex-wrap items-center justify-between gap-2 p-4">
                    <p className="text-sm font-medium font-body text-ink">{equipo.nombre}</p>
                    <div className="flex flex-wrap gap-1.5">
                      <StatusBadge label={etiquetaDe(TIPOS_LIGA, equipo.tipoLiga)} tono="info" />
                      <StatusBadge label={etiquetaDe(CATEGORIAS, equipo.categoria)} />
                      <StatusBadge label={etiquetaDe(GENEROS, equipo.genero)} />
                    </div>
                  </div>
                ))}
              </div>
            )}

            {bloquesAsistencia[i]}

            {bloquesClasificacion[i]}
          </div>
        ))
      )}
    </div>
  )
}
