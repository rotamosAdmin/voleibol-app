import { redirect } from 'next/navigation'
import { conLecturasAgrupadas } from '@/lib/db/conTransaccion'
import { CalendarDays, History, Trophy, Users } from 'lucide-react'
import PageHeader from '@/components/ui/PageHeader'
import SegmentTabs from '@/components/ui/SegmentTabs'
import StatusBadge from '@/components/ui/StatusBadge'
import EmptyState from '@/components/ui/EmptyState'
import ProximoEntrenamientoCard from '@/components/deportista/ProximoEntrenamientoCard'
import ProximoPartidoCard from '@/components/deportista/ProximoPartidoCard'
import MiSemanaNavegable from '@/components/deportista/MiSemanaNavegable'
import CalendarioPartidosCard from '@/components/deportista/CalendarioPartidosCard'
import ClasificacionCard from '@/components/deportista/ClasificacionCard'
import DeportistaGridPrincipal from '@/components/deportista/DeportistaGridPrincipal'
import HoyFamiliaCard from '@/components/familia/HoyFamiliaCard'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { obtenerIdentidad } from '@/lib/auth/roles'
import { exigirPermiso, puede } from '@/lib/auth/permisos'
import { obtenerHijosFamilia } from '@/lib/familia/obtenerHijosFamilia'
import { cargarInicioFamilia } from '@/lib/familia/cargarInicioFamilia'
import { CATEGORIAS, GENEROS, TIPOS_LIGA, etiquetaDe } from '@/lib/clasificacionEquipos'
import { lunesDeLaSemana } from '@/lib/deportista/obtenerMiSemanaDeportista'
import { fechaHoyEnZonaClub, sumarDias } from '@/lib/zonaHoraria'
import { obtenerZonaClub } from '@/lib/club'
import { rangoSemana } from '@/lib/formatoFecha'

const PARTIDOS_VISIBLES_TARJETA = 2

/**
 * Inicio de Familia (feature #1072, sin mockup propio; asistencia de los
 * hijos desde la feature #580). Arriba, lo común de la familia: «Hoy» (las
 * actividades del día de todos, también de la persona tutora si es
 * deportista) | próximo entrenamiento | próximo partido, los más cercanos de
 * todos los hijos. Debajo, una pestaña por hijo (`?deportista=`, sin pestañas
 * con uno solo) con la misma composición que la vista Deportista
 * (`DeportistaGridPrincipal`): su semana y su clasificación a la izquierda,
 * próximos partidos y últimos resultados a la derecha. Las tarjetas y modales
 * son los de Deportista con `deportistaId`, que el modal envía a
 * `/api/deportistas/asistencia` — ahí se comprueba que el hijo es de la
 * familia del tutor.
 */
export default async function PaginaFamilia({
  searchParams = Promise.resolve({}),
}: {
  searchParams?: Promise<{ semana?: string; deportista?: string }>
} = {}) {
  await exigirPermiso('accederFamilia')
  const sp = await searchParams
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) redirect('/login')

  const identidad = await obtenerIdentidad(usuarioId)
  if (!identidad) redirect('/login')

  const hijos = await obtenerHijosFamilia(identidad.personaId, usuarioId)
  const hijoActivo = hijos.find((h) => h.id === sp.deportista) ?? hijos[0] ?? null

  // Misma navegación por `?semana=` que el dashboard de Deportista, sin
  // perder la pestaña del hijo.
  const zona = await obtenerZonaClub()
  const { fechaISO: hoy } = fechaHoyEnZonaClub(zona)
  const inicioSemana = sp.semana || lunesDeLaSemana(hoy)
  const href = (cambios: { semana?: string; deportista?: string }) => {
    const params = new URLSearchParams()
    const semana = cambios.semana ?? sp.semana
    const deportista = cambios.deportista ?? hijoActivo?.id
    if (deportista && hijos.length > 1) params.set('deportista', deportista)
    if (semana) params.set('semana', semana)
    const query = params.toString()
    return query ? `/familia?${query}` : '/familia'
  }

  const inicio =
    hijos.length === 0
      ? null
      : await conLecturasAgrupadas(
          () =>
            cargarInicioFamilia({
              hijos,
              hijoActivo,
              personaTutora: puede(identidad, 'accederDeportista')
                ? { personaId: identidad.personaId, nombre: identidad.nombre }
                : null,
              inicioSemana,
              usuarioId,
            }),
          usuarioId
        )

  return (
    <div className="flex flex-col gap-6">
      <PageHeader titulo={identidad.nombre} subtitulo={identidad.email ?? identidad.username ?? undefined} />

      {!inicio || !hijoActivo ? (
        <EmptyState
          icono={<Users size={48} className="text-club" aria-hidden="true" />}
          titulo="Todavía no tienes ningún hijo/a vinculado"
          descripcion="Cuando el club vincule a tus hijos con tu familia, aquí aparecerá su actividad."
        />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <HoyFamiliaCard actividades={inicio.hoy} />
            {inicio.proximoEntrenamiento ? (
              <ProximoEntrenamientoCard
                entrenamiento={inicio.proximoEntrenamiento.dato}
                deportistaId={inicio.proximoEntrenamiento.hijoId}
                deportistaNombre={inicio.proximoEntrenamiento.hijoNombre}
              />
            ) : (
              <EmptyState
                compacta
                icono={<CalendarDays size={32} className="text-club" aria-hidden="true" />}
                titulo="Sin próximo entrenamiento"
                descripcion="No hay ningún entrenamiento programado."
              />
            )}
            {inicio.proximoPartido ? (
              <ProximoPartidoCard
                partido={inicio.proximoPartido.dato}
                deportistaId={inicio.proximoPartido.hijoId}
                deportistaNombre={inicio.proximoPartido.hijoNombre}
              />
            ) : (
              <EmptyState
                compacta
                icono={<Trophy size={32} className="text-club" aria-hidden="true" />}
                titulo="Sin próximo partido"
                descripcion="No hay ningún partido programado."
              />
            )}
          </div>

          <div className="flex flex-col gap-4">
            {hijos.length > 1 ? (
              <SegmentTabs
                variante="subrayado"
                activa={hijoActivo.id}
                opciones={hijos.map((h) => ({ id: h.id, etiqueta: h.nombre, href: href({ deportista: h.id }) }))}
              />
            ) : (
              <h2 className="font-display text-sm font-semibold uppercase tracking-wide text-ink">{hijoActivo.nombre}</h2>
            )}

            {hijoActivo.equipos.length === 0 || !inicio.detalle ? (
              <EmptyState
                icono={<Trophy size={48} className="text-club" aria-hidden="true" />}
                titulo="Todavía no pertenece a ningún equipo"
                descripcion="Cuando le den de alta en un equipo, aquí aparecerá su actividad."
              />
            ) : (
              <>
                <div className="divide-y divide-line rounded-lg border border-line bg-surface">
                  {hijoActivo.equipos.map((equipo) => (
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

                <DeportistaGridPrincipal
                  miSemana={
                    <MiSemanaNavegable
                      dias={inicio.detalle.dias}
                      rangoTexto={rangoSemana(inicioSemana, sumarDias(inicioSemana, 6))}
                      hrefAnterior={href({ semana: sumarDias(inicioSemana, -7) })}
                      hrefSiguiente={href({ semana: sumarDias(inicioSemana, 7) })}
                      titulo="Su semana"
                      deportistaId={hijoActivo.id}
                    />
                  }
                  miEquipoClasificacion={
                    <div className="grid flex-1 grid-cols-1 gap-4">
                      <ClasificacionCard clasificaciones={inicio.detalle.clasificaciones} resultados={inicio.detalle.resultados} />
                    </div>
                  }
                  proximosPartidos={
                    <CalendarioPartidosCard
                      partidos={inicio.detalle.partidos}
                      titulo="Próximos partidos"
                      icono={<Trophy size={22} strokeWidth={1.75} aria-hidden="true" />}
                      limite={PARTIDOS_VISIBLES_TARJETA}
                      filasMinimas={PARTIDOS_VISIBLES_TARJETA}
                      deportistaId={hijoActivo.id}
                    />
                  }
                  ultimosResultados={
                    <CalendarioPartidosCard
                      partidos={inicio.detalle.partidos}
                      titulo="Últimos resultados"
                      icono={<History size={22} strokeWidth={1.75} aria-hidden="true" />}
                      soloResultados
                      filasMinimas={3}
                      deportistaId={hijoActivo.id}
                    />
                  }
                />
              </>
            )}
          </div>
        </>
      )}
    </div>
  )
}
