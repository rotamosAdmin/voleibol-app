'use client'

import { ReactNode, useState } from 'react'
import { Shield } from 'lucide-react'
import ModalEquipo, { useEquipoPulsable } from '@/components/equipos/ModalEquipo'
import { textoPosicion } from '@/lib/partidos/posicionEquipo'
import AnalisisRivalModal from './AnalisisRivalModal'
import { useCargarAnalisisRival } from './ProveedorAnalisisRival'

type EquipoDetallePartidoProps = {
  nombre: string
  /** URL del escudo, o `null` para el `Shield` neutro. */
  escudoSrc: string | null
  /** Nuestro equipo (fondo `bg-club/10` en el `Shield`) o el rival. */
  propio: boolean
  /** Feature #799: posición en la clasificación al comenzar el partido. */
  posicion?: number | null
  /**
   * Feature #1066: solo en nuestro equipo — su escudo y nombre abren la
   * información del equipo (app) o sus últimos resultados (web pública),
   * según el `ProveedorAnalisisRival` que haya por encima. Sin `id` o sin
   * proveedor, no se puede pulsar.
   */
  equipo?: { id: string | null | undefined; clubIdExterno: string | null; proveedorCode: string | null }
  /**
   * Feature #799: solo en el rival de un partido de una competición
   * sincronizada — el escudo y el nombre abren el análisis del rival (si
   * hay un `ProveedorAnalisisRival` por encima).
   */
  analisis?: {
    partidoId: string
    competicionId: string | null | undefined
    rivalClubIdExterno: string | null
    proveedorCode: string | null
    equipoNombre: string
  }
}

const CLASE_BOTON = 'group flex flex-col items-center gap-1 rounded-lg'

/**
 * Un equipo en el bloque de escudos del detalle de un partido
 * (`CabeceraDetallePartido` y `DetallePartidoJugadoModal`, misma
 * composición desde la issue #520: columna de ancho fijo, escudo arriba).
 * Extraído en la feature #799, que le añade la posición con la que llegó al
 * partido y, en el rival, el acceso a su análisis (`AnalisisRivalModal`,
 * encima del detalle). La feature #1066 hace pulsable también nuestro
 * equipo: abre su información (`ModalEquipo`).
 */
export default function EquipoDetallePartido({ nombre, escudoSrc, propio, posicion, equipo, analisis }: EquipoDetallePartidoProps) {
  const [escudoFallo, setEscudoFallo] = useState(false)
  const [analisisAbierto, setAnalisisAbierto] = useState(false)
  const [equipoAbierto, setEquipoAbierto] = useState(false)
  const cargar = useCargarAnalisisRival()
  const conAnalisis = !!analisis && !!analisis.competicionId && !!cargar
  const posicionTexto = textoPosicion(posicion)
  const equipoId = propio ? (equipo?.id ?? null) : null
  const equipoPulsable = useEquipoPulsable(equipoId)

  const escudo =
    escudoSrc && !escudoFallo ? (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={escudoSrc} alt="" className="h-12 w-12 rounded-full border border-line object-contain" onError={() => setEscudoFallo(true)} />
    ) : (
      <span
        className={`flex h-12 w-12 items-center justify-center rounded-full ${propio ? 'bg-club/10 text-club' : 'bg-line/40 text-text-secondary'}`}
        aria-hidden="true"
      >
        <Shield size={22} strokeWidth={1.75} />
      </span>
    )

  const pulsable: ReactNode = (
    <>
      {escudo}
      <span className="text-center font-body text-xs font-medium text-club underline decoration-dotted underline-offset-2 group-hover:text-club/80">
        {nombre}
      </span>
    </>
  )

  return (
    <div className="flex w-24 shrink-0 flex-col items-center gap-1">
      {equipoPulsable ? (
        <button
          type="button"
          onClick={() => setEquipoAbierto(true)}
          aria-label={`Ver información de ${nombre}`}
          title="Ver información del equipo"
          className={CLASE_BOTON}
        >
          {pulsable}
        </button>
      ) : conAnalisis ? (
        <button
          type="button"
          onClick={() => setAnalisisAbierto(true)}
          aria-label={`Ver análisis de ${nombre}`}
          title="Ver análisis del rival"
          className={CLASE_BOTON}
        >
          {pulsable}
        </button>
      ) : (
        <>
          {escudo}
          <span className="text-center font-body text-xs font-medium text-ink">{nombre}</span>
        </>
      )}
      {posicionTexto && (
        <span className="text-center font-body text-xs text-text-secondary" title="Posición en la clasificación al comenzar el partido">
          {posicionTexto} en la tabla
        </span>
      )}

      {equipoAbierto && equipoId && (
        <ModalEquipo
          equipoId={equipoId}
          nombre={nombre}
          clubIdExterno={equipo?.clubIdExterno ?? null}
          proveedorCode={equipo?.proveedorCode ?? null}
          onCerrar={() => setEquipoAbierto(false)}
        />
      )}

      {analisisAbierto && analisis && cargar && (
        <AnalisisRivalModal
          partidoId={analisis.partidoId}
          rival={nombre}
          rivalClubIdExterno={analisis.rivalClubIdExterno}
          proveedorCode={analisis.proveedorCode}
          equipoNombre={analisis.equipoNombre}
          cargar={cargar}
          onCerrar={() => setAnalisisAbierto(false)}
        />
      )}
    </div>
  )
}
