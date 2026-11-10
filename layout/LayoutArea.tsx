import { Suspense, type ComponentProps } from 'react'
import AppLayout from '@/layout/AppLayout'
import PatrocinadoresCabecera from '@/components/patrocinadores/PatrocinadoresCabecera'
import PatrocinadoresPie from '@/components/patrocinadores/PatrocinadoresPie'
import ProveedorAnalisisRival from '@/components/partidos/ProveedorAnalisisRival'
import { usuarioCabecera } from '@/lib/cuentaPropia'
import type { IdentidadUsuario } from '@/lib/auth/roles'
import { obtenerAnalisisRivalAction, obtenerResultadosJornadaAction } from '@/lib/actions/analisisRival'
import { obtenerInformacionEquipoAction } from '@/lib/actions/informacionEquipo'

type Props = Omit<ComponentProps<typeof AppLayout>, 'usuario' | 'acciones' | 'patrocinadores'> & {
  identidad: IdentidadUsuario
  /** Ruta de «Mi cuenta» del área (el avatar de la cabecera enlaza a ella). */
  hrefCuenta: string
  /** Sin análisis del rival (feature #799): el área del árbitro no ve los detalles de partido del club. */
  sinAnalisisRival?: boolean
  /** Feature #1066: ruta base de la información de un equipo en esta área (`/entrenador/equipo`); el nombre de nuestro equipo en un partido enlaza a ella. */
  rutaEquipo?: string
}

/**
 * Esqueleto común de los layouts de las cinco áreas: `AppLayout` con el perfil
 * de la cabecera, «Patrocinadores» a la izquierda del usuario (feature #814) y
 * la franja del pie (#815), cada uno en su `Suspense` para que ni la cabecera ni
 * el contenido esperen a su consulta, y el proveedor del análisis del rival en
 * los detalles de partido (#799). Cada área aporta su navegación.
 */
export default function LayoutArea({ identidad, hrefCuenta, sinAnalisisRival, rutaEquipo, children, ...resto }: Props) {
  return (
    <AppLayout
      {...resto}
      usuario={usuarioCabecera(identidad, hrefCuenta)}
      acciones={
        <Suspense fallback={null}>
          <PatrocinadoresCabecera />
        </Suspense>
      }
      patrocinadores={
        <Suspense fallback={null}>
          <PatrocinadoresPie />
        </Suspense>
      }
    >
      {sinAnalisisRival ? (
        children
      ) : (
        <ProveedorAnalisisRival
          cargar={obtenerAnalisisRivalAction}
          cargarJornada={obtenerResultadosJornadaAction}
          cargarEquipo={obtenerInformacionEquipoAction}
          equipo={rutaEquipo ? { ruta: rutaEquipo } : undefined}
        >
          {children}
        </ProveedorAnalisisRival>
      )}
    </AppLayout>
  )
}
