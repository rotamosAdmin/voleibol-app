import { redirect } from 'next/navigation'
import { CalendarDays, History, Trophy, User } from 'lucide-react'
import EmptyState from '@/components/ui/EmptyState'
import ProximoEntrenamientoCard from '@/components/deportista/ProximoEntrenamientoCard'
import ProximoPartidoCard from '@/components/deportista/ProximoPartidoCard'
import MensajeEntrenadorCard from '@/components/deportista/MensajeEntrenadorCard'
import MiSemanaNavegable from '@/components/deportista/MiSemanaNavegable'
import MiEquipoCard from '@/components/deportista/MiEquipoCard'
import ClasificacionCard from '@/components/deportista/ClasificacionCard'
import CalendarioPartidosCard from '@/components/deportista/CalendarioPartidosCard'
import DeportistaGridPrincipal from '@/components/deportista/DeportistaGridPrincipal'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { obtenerIdentidad } from '@/lib/auth/roles'
import { obtenerFichaDeportista } from '@/lib/deportista/obtenerFichaDeportista'
import { obtenerDashboardDeportista } from '@/lib/deportista/obtenerDashboardDeportista'
import { obtenerMiSemanaDeportista, lunesDeLaSemana } from '@/lib/deportista/obtenerMiSemanaDeportista'
import { obtenerCalendarioPartidosDeportista } from '@/lib/deportista/obtenerCalendarioPartidosDeportista'
import { obtenerNombreTemporadaActiva } from '@/lib/temporadaActiva'
import { saludoPorHora } from '@/lib/saludoPorHora'
import { fechaHoyEnZonaClub, horaAhoraEnZonaClub, sumarDias } from '@/lib/zonaHoraria'

const PARTIDOS_VISIBLES_TARJETA = 2

// Mismo patrón (toLocaleDateString + capitalización manual) que ya usan
// app/admin/page.tsx / app/entrenador/page.tsx — no se extrae un helper
// compartido aquí, fuera del alcance de esta issue.
function fechaHoyLarga(): string {
  const texto = new Date().toLocaleDateString('es-ES', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Europe/Madrid',
  })
  return texto.charAt(0).toUpperCase() + texto.slice(1)
}

/**
 * Nuevo layout del Dashboard del Jugador (issue #433, épica #430) — integra
 * en una sola pantalla los componentes construidos de forma aislada en
 * `app/design-system` por las issues #435-#445, sobre el mockup
 * `VistaJugador_Desktop.png` (`public/Mocks/Player`). La versión responsive
 * de detalle (orden/breakpoints móvil) queda para la siguiente sub-issue
 * (#446) — la navegación (TopTabs/AppHeader) no cambia en esta issue,
 * decisión explícita del usuario.
 *
 * Composición (mismo patrón de grid de 2 columnas independientes que
 * `ResumenGridPrincipal`, sin sincronización de alturas: aquí ninguna
 * columna necesita igualar a la otra): izquierda — Mi semana, y debajo la
 * fila Mi equipo/Clasificación; derecha — Tus próximos partidos (los 2 más
 * próximos) y Últimos resultados (todos los partidos ya jugados — issue
 * #488, sustituye a "Calendario de partidos": mismo componente
 * `CalendarioPartidosCard` con `soloResultados`, icono `History` en vez de
 * `CalendarDays`).
 *
 * Issue #510: se retira el bloque "Accesos rápidos" (no aportaba valor
 * suficiente — sus accesos ya están en otras tarjetas de la misma
 * pantalla) y, a cambio, las dos tarjetas de la derecha reservan más
 * altura con `filasMinimas` (2 en "Tus próximos partidos", 3 en "Últimos
 * resultados") para aprovechar el espacio liberado — con menos partidos de
 * los reservados, la tarjeta deja espacio en blanco en vez de encogerse.
 * El grid de 2 columnas pasa a sincronizar alturas vía
 * `DeportistaGridPrincipal` (mismo `ResizeObserver` que `ResumenGridPrincipal`)
 * para que el final de ambas columnas quede alineado — a petición explícita
 * del usuario tras notar el desajuste que dejó retirar "Accesos rápidos".
 */
export default async function PaginaDeportista({
  searchParams = Promise.resolve({}),
}: {
  searchParams?: Promise<{ semana?: string }>
} = {}) {
  const sp = await searchParams
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) redirect('/login')

  const identidad = await obtenerIdentidad(usuarioId)
  if (!identidad) redirect('/login')

  const ficha = await obtenerFichaDeportista(identidad.personaId, usuarioId)
  if (!ficha) redirect('/login')

  const equipoIds = ficha.equipos.map((e) => e.id)

  const { fechaISO: hoy } = fechaHoyEnZonaClub()
  const inicioSemana = sp.semana || lunesDeLaSemana(hoy)
  const finSemana = sumarDias(inicioSemana, 6)
  const hrefSemana = (inicio: string) => `/deportista?semana=${inicio}`
  const rangoTexto =
    `${new Date(`${inicioSemana}T12:00:00`).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}` +
    ` – ${new Date(`${finSemana}T12:00:00`).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}`

  const { texto: saludo } = saludoPorHora(horaAhoraEnZonaClub())

  const [dashboard, { dias: diasMiSemana }, partidosCalendario, temporadaNombre] = await Promise.all([
    obtenerDashboardDeportista(usuarioId, identidad.personaId),
    obtenerMiSemanaDeportista(equipoIds, inicioSemana, usuarioId),
    obtenerCalendarioPartidosDeportista(equipoIds, usuarioId, undefined, { conConvocatoriasPuntuales: true }),
    obtenerNombreTemporadaActiva(usuarioId),
  ])

  if (!dashboard) redirect('/login')

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-club text-white" aria-hidden="true">
            <User size={22} strokeWidth={1.75} />
          </span>
          <div>
            <h1 className="font-body text-2xl font-bold text-ink">
              {saludo}
              {dashboard.nombre ? `, ${dashboard.nombre}` : ''}!
            </h1>
            <p className="mt-1 font-body text-sm text-text-secondary">Aquí tienes toda la información de tu equipo.</p>
          </div>
        </div>
        <div className="text-right">
          <div className="flex items-center gap-2 font-body text-sm font-medium text-ink">
            <CalendarDays size={20} strokeWidth={1.75} className="text-club" />
            {fechaHoyLarga()}
          </div>
          {temporadaNombre && <p className="mt-1 font-body text-xs text-text-secondary">Temporada {temporadaNombre}</p>}
        </div>
      </div>

      {equipoIds.length === 0 ? (
        <EmptyState
          icono={<Trophy size={48} className="text-club" aria-hidden="true" />}
          titulo="Todavía no perteneces a ningún equipo"
          descripcion="Cuando te den de alta en un equipo, aquí aparecerá toda tu información."
        />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            {dashboard.proximoEntrenamiento ? (
              <ProximoEntrenamientoCard entrenamiento={dashboard.proximoEntrenamiento} />
            ) : (
              <EmptyState
                compacta
                icono={<CalendarDays size={32} className="text-club" aria-hidden="true" />}
                titulo="Sin próximo entrenamiento"
                descripcion="No hay ningún entrenamiento programado."
              />
            )}
            {dashboard.proximoPartido ? (
              <ProximoPartidoCard partido={dashboard.proximoPartido} />
            ) : (
              <EmptyState
                compacta
                icono={<Trophy size={32} className="text-club" aria-hidden="true" />}
                titulo="Sin próximo partido"
                descripcion="No hay ningún partido programado."
              />
            )}
            {dashboard.mensajeEntrenador ? (
              <MensajeEntrenadorCard mensaje={dashboard.mensajeEntrenador} />
            ) : (
              <EmptyState
                compacta
                icono={<Trophy size={32} className="text-club" aria-hidden="true" />}
                titulo="Sin mensajes"
                descripcion="El entrenador no ha publicado ningún mensaje."
              />
            )}
          </div>

          <DeportistaGridPrincipal
            miSemana={
              <MiSemanaNavegable
                dias={diasMiSemana}
                rangoTexto={rangoTexto}
                hrefAnterior={hrefSemana(sumarDias(inicioSemana, -7))}
                hrefSiguiente={hrefSemana(sumarDias(inicioSemana, 7))}
              />
            }
            miEquipoClasificacion={
              <div className="grid flex-1 grid-cols-1 gap-4 sm:grid-cols-2">
                {dashboard.miEquipo ? (
                  <MiEquipoCard equipo={dashboard.miEquipo} />
                ) : (
                  <EmptyState
                    compacta
                    icono={<Trophy size={32} className="text-club" aria-hidden="true" />}
                    titulo="Sin equipo"
                    descripcion="No se ha podido cargar la información de tu equipo."
                  />
                )}
                <ClasificacionCard clasificaciones={dashboard.clasificaciones} resultados={dashboard.resultados} />
              </div>
            }
            proximosPartidos={
              <CalendarioPartidosCard
                partidos={partidosCalendario}
                titulo="Tus próximos partidos"
                icono={<Trophy size={22} strokeWidth={1.75} aria-hidden="true" />}
                limite={PARTIDOS_VISIBLES_TARJETA}
                filasMinimas={PARTIDOS_VISIBLES_TARJETA}
              />
            }
            ultimosResultados={
              <CalendarioPartidosCard
                partidos={partidosCalendario}
                titulo="Últimos resultados"
                icono={<History size={22} strokeWidth={1.75} aria-hidden="true" />}
                soloResultados
                filasMinimas={3}
              />
            }
          />
        </>
      )}
    </div>
  )
}
