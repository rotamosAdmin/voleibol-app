import WeekGridDesktop, { type CuadranteDia } from '@/components/ui/WeekGridDesktop'
import WeekGridMobile from '@/components/ui/WeekGridMobile'

type WeekGridProps = {
  dias: CuadranteDia[]
  mensajeVacio?: string
}

/**
 * Contenedor único del cuadrante (issue #219): delega la representación
 * según el dispositivo, sin duplicar lógica entre pantallas. Los dos
 * renderers reciben exactamente los mismos `dias`, ya calculados una vez
 * por la página — desktop y móvil consumen la misma fuente de datos.
 *
 * La decisión de cuál mostrar es CSS (`hidden md:block` / `md:hidden`,
 * mismo breakpoint que ya usa layout/AppLayout.tsx), no JS (`matchMedia`):
 * el servidor no conoce el viewport, así que decidir por JS parpadearía al
 * hidratar. Con la carga semanal real de un club (decenas de
 * entrenamientos, no miles), montar ambas vistas a la vez es barato.
 *
 * Usado desde app/entrenador/cuadrante y, desde la issue #321, también
 * desde app/admin/cuadrante — Admin no tenía tratamiento móvil hasta esa
 * issue (antes quedaba fuera de alcance de la #219, ver docs/DESIGN.md
 * §11: Admin no mostraba ninguna navegación utilizable en móvil).
 */
export default function WeekGrid({ dias, mensajeVacio }: WeekGridProps) {
  return (
    <>
      <div className="hidden md:block">
        <WeekGridDesktop dias={dias} mensajeVacio={mensajeVacio} />
      </div>
      <div className="md:hidden">
        <WeekGridMobile dias={dias} mensajeVacio={mensajeVacio} />
      </div>
    </>
  )
}
