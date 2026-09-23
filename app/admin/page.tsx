import { ReactNode } from 'react'
import { CalendarDays, MapPin, Moon, Sun, Sunrise, TriangleAlert, Users } from 'lucide-react'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { obtenerIdentidad } from '@/lib/auth/roles'
import { horaAhoraEnZonaClub } from '@/lib/zonaHoraria'
import { saludoPorHora, type FranjaHoraria } from '@/lib/saludoPorHora'
import { obtenerAgendaHoy } from '@/lib/resumen/obtenerAgendaHoy'
import { obtenerOperacionesPendientes } from '@/lib/resumen/obtenerOperacionesPendientes'
import { obtenerProximosPartidos } from '@/lib/resumen/obtenerProximosPartidos'
import { obtenerResumenSemanal } from '@/lib/resumen/obtenerResumenSemanal'
import { obtenerEquiposActivos } from '@/lib/resumen/obtenerEquiposActivos'
import KpiCard from '@/components/ui/KpiCard'
import BloqueHoyEnElClub from '@/components/resumen/BloqueHoyEnElClub'
import BloqueOperacionesPendientes from '@/components/resumen/BloqueOperacionesPendientes'
import BloqueProximosPartidos from '@/components/resumen/BloqueProximosPartidos'
import BloqueResumenSemanal from '@/components/resumen/BloqueResumenSemanal'
import BloqueAccesosRapidos from '@/components/resumen/BloqueAccesosRapidos'

// Icono ya renderizado por franja (mismo criterio que AdminSidebar/BottomNav:
// evita pasar la referencia al componente Lucide de un lado a otro).
const ICONO_POR_FRANJA: Record<FranjaHoraria, ReactNode> = {
  dia: <Sunrise size={28} strokeWidth={1.75} className="text-club" />,
  tarde: <Sun size={28} strokeWidth={1.75} className="text-club" />,
  noche: <Moon size={28} strokeWidth={1.75} className="text-club" />,
}

// Mismo patrón (toLocaleDateString + capitalización manual) que ya usan
// app/entrenador/page.tsx, app/entrenador/partido/page.tsx,
// app/admin/temporadas/[id]/page.tsx, TemporadasExplorer.tsx y
// FichaDeportista.tsx — no se extrae aquí un helper compartido porque
// tocaría esos 5 sitios, fuera del alcance de la issue #378.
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

// Mismo formato corto que usa BloqueHoyEnElClub en app/design-system
// ("Lunes, 22 de septiembre", sin año).
function fechaHoyCorta(): string {
  const texto = new Date().toLocaleDateString('es-ES', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'Europe/Madrid',
  })
  return texto.charAt(0).toUpperCase() + texto.slice(1)
}

/**
 * Resumen de Administración (issue #385, épica #377) — integra los 5
 * bloques construidos de forma aislada en `app/design-system` (issues
 * #379-#384) en la pantalla real, conectados con los módulos existentes.
 * No crea rutas nuevas (nota de la issue): cada enlace apunta a una pantalla
 * ya existente (Temporadas, Cuadrante, Pabellones, Operaciones, Personas,
 * Estadísticas). Composición en desktop/tablet (grid de 2 columnas con
 * posición explícita por bloque, así el mismo DOM sirve para el orden de
 * apilado en móvil): izquierda — Hoy en el club, y debajo Accesos rápidos;
 * derecha — Operaciones pendientes, Próximos partidos y Esta semana, en ese
 * orden ("Accesos rápidos" queda a la misma altura que "Esta semana", no
 * ocupa todo el ancho — así lo muestra el mockup). En móvil se apila en una
 * sola columna, en el orden del DOM: Hoy en el club, Operaciones
 * pendientes, Próximos partidos, Esta semana, Accesos rápidos. Ver
 * docs/DESIGN.md §"Resumen (épica #377)" para el detalle de cada bloque.
 */
export default async function PaginaResumen() {
  const usuarioId = await obtenerUsuarioActual()
  const identidad = usuarioId ? await obtenerIdentidad(usuarioId) : null

  const { texto: saludo, franja } = saludoPorHora(horaAhoraEnZonaClub())

  const [{ entradas }, { conteo }, { partidos }, { resumen }, { total: equiposActivos, temporadaActivaId }] = await Promise.all([
    obtenerAgendaHoy(usuarioId ?? undefined),
    obtenerOperacionesPendientes(usuarioId ?? undefined),
    obtenerProximosPartidos(usuarioId ?? undefined),
    obtenerResumenSemanal(usuarioId ?? undefined),
    obtenerEquiposActivos(usuarioId ?? undefined),
  ])

  // KPIs "Entrenamientos hoy"/"Pabellones utilizados hoy" (issue #385) se
  // derivan de la misma agenda que ya pinta BloqueHoyEnElClub, en vez de
  // lanzar consultas propias: mismo total que el badge "N sesiones" de ese
  // bloque, y mismo criterio "cancelado no cuenta como actividad" que
  // `obtenerResumenSemanal`/`obtenerProximosPartidos` aplican a lo
  // cancelado.
  const entrenamientosHoy = entradas.length
  const pabellonesUtilizadosHoy = new Set(
    entradas.filter((e) => e.tipo !== 'cancelado' && e.pabellonId).map((e) => e.pabellonId)
  ).size
  const operacionesAbiertas = Object.values(conteo).reduce((suma, n) => suma + n, 0)
  // "Ver todos" de Próximos partidos enlaza a la ficha de la temporada
  // activa (issue #385, corrección de UX) — con fallback al listado
  // general por si no hay ninguna temporada activa (caso borde).
  const hrefTodosPartidos = temporadaActivaId ? `/admin/temporadas/${temporadaActivaId}` : '/admin/temporadas'

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          {ICONO_POR_FRANJA[franja]}
          <div>
            <h1 className="font-body text-2xl font-bold text-ink">
              {saludo}
              {identidad?.nombre ? `, ${identidad.nombre}` : ''}
            </h1>
            <p className="mt-1 font-body text-sm text-text-secondary">Aquí tienes un resumen de la actividad del club.</p>
          </div>
        </div>
        <div className="flex items-center gap-2 font-body text-sm font-medium text-ink">
          <CalendarDays size={20} strokeWidth={1.75} className="text-club" />
          {fechaHoyLarga()}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <KpiCard
          icono={<Users size={20} />}
          titulo="Equipos activos"
          valor={equiposActivos}
          subtitulo="en la temporada actual"
          href="/admin/temporadas"
        />
        <KpiCard
          icono={<CalendarDays size={20} />}
          titulo="Entrenamientos hoy"
          valor={entrenamientosHoy}
          subtitulo="sesiones programadas"
          href="/admin/cuadrante"
        />
        <KpiCard
          icono={<MapPin size={20} />}
          titulo="Pabellones utilizados hoy"
          valor={pabellonesUtilizadosHoy}
          subtitulo="con actividad del club"
          href="/admin/pabellones"
        />
        <KpiCard
          icono={<TriangleAlert size={20} />}
          titulo="Operaciones abiertas"
          valor={operacionesAbiertas}
          subtitulo="pendientes de revisión"
          estado={operacionesAbiertas > 0 ? 'error' : 'normal'}
          href="/admin/operaciones"
        />
      </div>

      {/*
        Grid de 5 hijos directos con posición explícita en desktop/tablet
        (issue #385): así el orden del DOM puede seguir siendo el orden de
        apilado en móvil (Hoy en el club, Operaciones pendientes, Próximos
        partidos, Esta semana, Accesos rápidos — grid-cols-1 ignora
        row-start/col-start) mientras que en `lg` "Accesos rápidos" pasa a
        la columna izquierda, debajo de "Hoy en el club" y a la misma
        altura que "Esta semana" a la derecha, tal como muestra el mockup
        (no ocupa todo el ancho). `self-end` en su celda: como tiene menos
        altura que "Esta semana", se ancla abajo en vez de estirarse/quedar
        pegado arriba — sus bordes inferiores quedan alineados.
      */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[3fr_2fr]">
        <div className="min-w-0 lg:col-start-1 lg:row-start-1 lg:row-span-2">
          <BloqueHoyEnElClub fechaLarga={fechaHoyCorta()} hrefCuadrante="/admin/cuadrante" entradas={entradas} />
        </div>

        <div className="min-w-0 lg:col-start-2 lg:row-start-1">
          <BloqueOperacionesPendientes hrefOperaciones="/admin/operaciones" conteo={conteo} />
        </div>

        <div className="min-w-0 lg:col-start-2 lg:row-start-2">
          <BloqueProximosPartidos hrefVerTodos={hrefTodosPartidos} partidos={partidos} />
        </div>

        {resumen && (
          <div className="min-w-0 lg:col-start-2 lg:row-start-3">
            <BloqueResumenSemanal
              inicioSemana={resumen.inicioSemana}
              finSemana={resumen.finSemana}
              totalEntrenamientos={resumen.totalEntrenamientos}
              totalPartidos={resumen.totalPartidos}
              dias={resumen.dias}
            />
          </div>
        )}

        <div className="min-w-0 lg:col-start-1 lg:row-start-3 lg:self-end">
          <BloqueAccesosRapidos
            hrefTemporadas="/admin/temporadas"
            hrefPersonas="/admin/personas"
            hrefCuadrante="/admin/cuadrante"
            hrefEstadisticas="/admin/estadisticas"
          />
        </div>
      </div>
    </div>
  )
}
