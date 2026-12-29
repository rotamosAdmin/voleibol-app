import { Suspense, type ComponentProps, type ReactNode } from 'react'
import AppLayout from '@/layout/AppLayout'
import PatrocinadoresCabecera from '@/components/patrocinadores/PatrocinadoresCabecera'
import PatrocinadoresPie from '@/components/patrocinadores/PatrocinadoresPie'
import ProveedorAnalisisRival from '@/components/partidos/ProveedorAnalisisRival'
import ProveedorMarcador from '@/components/partidos/ProveedorMarcador'
import { usuarioCabecera } from '@/lib/cuentaPropia'
import type { IdentidadUsuario } from '@/lib/auth/roles'
import { obtenerAnalisisRivalAction, obtenerResultadosJornadaAction } from '@/lib/actions/analisisRival'
import { obtenerInformacionEquipoAction } from '@/lib/actions/informacionEquipo'
import {
  anotarPartidoAction,
  obtenerCronologiaPartidoAction,
  obtenerSituacionMarcadorAction,
  recogerMarcadoresAction,
} from '@/lib/actions/marcador'
import { marcadorDisponible } from '@/lib/marcador/disponible'
import { Home, User } from 'lucide-react'
import VolleyballIcon from '@/components/ui/VolleyballIcon'
import SelectorArea from '@/components/ui/SelectorArea'
import { AREAS, areasDe, type Area } from '@/lib/auth/areas'

type Props = Omit<ComponentProps<typeof AppLayout>, 'usuario' | 'acciones' | 'patrocinadores'> & {
  identidad: IdentidadUsuario
  /** Ruta de «Mi cuenta» del área (el avatar de la cabecera enlaza a ella). */
  hrefCuenta: string
  /** Sin análisis del rival (feature #799): el área del árbitro no ve los detalles de partido del club. */
  sinAnalisisRival?: boolean
  /** Feature #1066: ruta base de la información de un equipo en esta área (`/entrenador/equipo`); el nombre de nuestro equipo en un partido enlaza a ella. */
  rutaEquipo?: string
  /** Área propia (feature #613): con más de un área, el selector para cambiar entre ellas encima del contenido. */
  area?: Area
}

const ICONO_AREA: Record<Area, ReactNode> = {
  entrenador: <User size={20} strokeWidth={1.75} />,
  deportista: <VolleyballIcon size={20} />,
  familia: <Home size={20} strokeWidth={1.75} />,
}

/**
 * Esqueleto común de los layouts de las cinco áreas: `AppLayout` con el perfil
 * de la cabecera, «Patrocinadores» a la izquierda del usuario (feature #814) y
 * la franja del pie (#815), cada uno en su `Suspense` para que ni la cabecera ni
 * el contenido esperen a su consulta, y el proveedor del análisis del rival en
 * los detalles de partido (#799) y el del marcador en directo (#1109). Cada área aporta su navegación.
 */
export default async function LayoutArea({ identidad, hrefCuenta, sinAnalisisRival, rutaEquipo, area, children, ...resto }: Props) {
  const selector = area ? (
    <SelectorArea
      activa={area}
      opciones={areasDe(identidad).map((id) => ({ id, etiqueta: AREAS[id].etiqueta, href: AREAS[id].href, icono: ICONO_AREA[id] }))}
    />
  ) : null
  // Sale de la lectura del club que ya hace el layout (`cache()`): no abre otra transacción.
  const contenido = sinAnalisisRival ? (
    children
  ) : (
    <ProveedorMarcador
      disponible={await marcadorDisponible()}
      consultar={obtenerSituacionMarcadorAction}
      anotar={anotarPartidoAction}
      recoger={recogerMarcadoresAction}
      cronologia={obtenerCronologiaPartidoAction}
    >
      {children}
    </ProveedorMarcador>
  )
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
      {selector}
      {sinAnalisisRival ? (
        contenido
      ) : (
        <ProveedorAnalisisRival
          cargar={obtenerAnalisisRivalAction}
          cargarJornada={obtenerResultadosJornadaAction}
          cargarEquipo={obtenerInformacionEquipoAction}
          equipo={rutaEquipo ? { ruta: rutaEquipo } : undefined}
        >
          {contenido}
        </ProveedorAnalisisRival>
      )}
    </AppLayout>
  )
}
