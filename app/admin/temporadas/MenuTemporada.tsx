'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { CircleCheck, Lock, MoreVertical, Plus } from 'lucide-react'
import type { TemporadaResumen } from '@/lib/temporadas/datosTemporada'
import ModalNuevaTemporada from './ModalNuevaTemporada'
import ModalActivarTemporada from './ModalActivarTemporada'
import ModalCerrarTemporada from './ModalCerrarTemporada'

type Accion = 'nueva' | 'activar' | 'cerrar'

function OpcionMenu({ icono, children, onClick }: { icono: ReactNode; children: ReactNode; onClick: () => void }) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className="flex w-full items-center gap-2 px-3 py-2 text-left font-body text-sm text-ink hover:bg-marfil"
    >
      <span className="text-text-secondary" aria-hidden="true">
        {icono}
      </span>
      {children}
    </button>
  )
}

/**
 * Menú `⋮` de la cabecera de Temporadas (feature #749): agrupa las acciones
 * que ya existían — «Nueva temporada», «Activar temporada» (solo si la
 * consultada no es la activa ni está cerrada) y «Cerrar temporada» (`Lock`,
 * solo si no está cerrada). Sin borrado ni reapertura. Menú flotante (con
 * sombra, como los popovers de docs/DESIGN.md); cada acción abre su `Modal`.
 */
export default function MenuTemporada({ seleccionada }: { seleccionada: TemporadaResumen | null }) {
  const [abierto, setAbierto] = useState(false)
  const [accion, setAccion] = useState<Accion | null>(null)
  const contenedor = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!abierto) return
    function alPulsarFuera(evento: MouseEvent) {
      if (!contenedor.current?.contains(evento.target as Node)) setAbierto(false)
    }
    function alPulsarTecla(evento: KeyboardEvent) {
      if (evento.key === 'Escape') setAbierto(false)
    }
    document.addEventListener('mousedown', alPulsarFuera)
    document.addEventListener('keydown', alPulsarTecla)
    return () => {
      document.removeEventListener('mousedown', alPulsarFuera)
      document.removeEventListener('keydown', alPulsarTecla)
    }
  }, [abierto])

  function elegir(nueva: Accion) {
    setAbierto(false)
    setAccion(nueva)
  }

  const puedeActivar = seleccionada !== null && !seleccionada.activa && !seleccionada.cerrada
  const puedeCerrar = seleccionada !== null && !seleccionada.cerrada

  return (
    <div ref={contenedor} className="relative">
      <button
        type="button"
        aria-label="Más opciones"
        aria-haspopup="menu"
        aria-expanded={abierto}
        onClick={() => setAbierto((a) => !a)}
        className="flex h-11 w-11 items-center justify-center rounded-lg border border-line bg-surface text-text-secondary hover:bg-marfil"
      >
        <MoreVertical size={18} aria-hidden="true" />
      </button>

      {abierto && (
        <div
          role="menu"
          className="absolute right-0 top-full z-20 mt-1 w-56 overflow-hidden rounded-lg border border-line bg-surface py-1 shadow-lg"
        >
          <OpcionMenu icono={<Plus size={16} />} onClick={() => elegir('nueva')}>
            Nueva temporada
          </OpcionMenu>
          {puedeActivar && (
            <OpcionMenu icono={<CircleCheck size={16} />} onClick={() => elegir('activar')}>
              Activar temporada
            </OpcionMenu>
          )}
          {puedeCerrar && (
            <OpcionMenu icono={<Lock size={16} />} onClick={() => elegir('cerrar')}>
              Cerrar temporada
            </OpcionMenu>
          )}
        </div>
      )}

      {accion === 'nueva' && <ModalNuevaTemporada onCerrar={() => setAccion(null)} />}
      {accion === 'activar' && seleccionada && (
        <ModalActivarTemporada candidatas={[seleccionada]} onCerrar={() => setAccion(null)} />
      )}
      {accion === 'cerrar' && seleccionada && (
        <ModalCerrarTemporada
          temporadaId={seleccionada.id}
          temporadaNombre={seleccionada.nombre}
          onCerrar={() => setAccion(null)}
        />
      )}
    </div>
  )
}
