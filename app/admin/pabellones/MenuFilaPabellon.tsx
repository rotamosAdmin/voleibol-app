'use client'

import { useEffect, useRef, useState } from 'react'
import { Lock, LockOpen, MoreVertical, Pencil, Trash2, X } from 'lucide-react'
import type { PabellonPantalla } from './modelo'
import { useAccionesPabellon } from './useAccionesPabellon'

const CLASE_ITEM = 'flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left font-body text-sm hover:bg-marfil disabled:opacity-50'

/**
 * Menú ⋮ de una fila de Pabellones (feature #843, mockup
 * `gestionPabellones_Desktop.png`): abrir el pabellón y, con permiso de
 * gestión, marcarlo no disponible / reabrirlo y borrarlo — lo mismo que
 * tenía cada tarjeta de `FilaPabellon`. Popover (única superficie con
 * sombra junto a modales y menús).
 */
export default function MenuFilaPabellon({
  pabellon,
  soloLectura,
  onAbrir,
}: {
  pabellon: PabellonPantalla
  soloLectura: boolean
  onAbrir: () => void
}) {
  const [abierto, setAbierto] = useState(false)
  const contenedor = useRef<HTMLDivElement>(null)
  const acciones = useAccionesPabellon(pabellon)

  useEffect(() => {
    if (!abierto) return
    function alPulsar(evento: MouseEvent) {
      if (!contenedor.current?.contains(evento.target as Node)) setAbierto(false)
    }
    function alTecla(evento: KeyboardEvent) {
      if (evento.key === 'Escape') setAbierto(false)
    }
    document.addEventListener('mousedown', alPulsar)
    document.addEventListener('keydown', alTecla)
    return () => {
      document.removeEventListener('mousedown', alPulsar)
      document.removeEventListener('keydown', alTecla)
    }
  }, [abierto])

  // El error (p. ej. no se puede borrar un pabellón con actividades) flota
  // sobre las filas de debajo: se cierra con su X, con cualquier clic —dentro
  // o fuera— o con Escape.
  const { error, limpiarError } = acciones
  useEffect(() => {
    if (!error) return
    function alTecla(evento: KeyboardEvent) {
      if (evento.key === 'Escape') limpiarError()
    }
    document.addEventListener('mousedown', limpiarError)
    document.addEventListener('keydown', alTecla)
    return () => {
      document.removeEventListener('mousedown', limpiarError)
      document.removeEventListener('keydown', alTecla)
    }
  }, [error, limpiarError])

  function elegir(accion: () => void) {
    setAbierto(false)
    accion()
  }

  return (
    <div ref={contenedor} className="relative">
      <button
        type="button"
        onClick={() => setAbierto((a) => !a)}
        aria-haspopup="menu"
        aria-expanded={abierto}
        aria-label={`Más opciones de ${pabellon.nombre}`}
        className="flex h-9 w-9 items-center justify-center rounded-lg border border-line text-text-secondary hover:bg-marfil"
      >
        <MoreVertical size={16} aria-hidden="true" />
      </button>

      {abierto && (
        <div role="menu" className="absolute right-0 top-10 z-30 w-56 rounded-lg border border-line bg-surface p-1 shadow-md">
          <button type="button" role="menuitem" onClick={() => elegir(onAbrir)} className={`${CLASE_ITEM} text-ink`}>
            <Pencil size={16} aria-hidden="true" />
            {soloLectura ? 'Ver pabellón y canchas' : 'Editar y ver canchas'}
          </button>
          {!soloLectura &&
            (pabellon.disponible ? (
              <button type="button" role="menuitem" onClick={() => elegir(acciones.pedirCierre)} className={`${CLASE_ITEM} text-ink`}>
                <Lock size={16} aria-hidden="true" />
                Marcar no disponible
              </button>
            ) : (
              <button
                type="button"
                role="menuitem"
                disabled={acciones.procesando}
                onClick={() => elegir(acciones.reabrir)}
                className={`${CLASE_ITEM} text-ink`}
              >
                <LockOpen size={16} aria-hidden="true" />
                Reabrir
              </button>
            ))}
          {!soloLectura && (
            <button
              type="button"
              role="menuitem"
              disabled={acciones.procesando}
              onClick={() => elegir(acciones.borrar)}
              className={`${CLASE_ITEM} text-danger`}
            >
              <Trash2 size={16} aria-hidden="true" />
              Eliminar
            </button>
          )}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="absolute right-0 top-10 z-30 flex w-56 items-start gap-1 rounded-lg border border-danger/40 bg-surface p-2 shadow-md"
        >
          <p className="flex-1 font-body text-xs text-danger">{error}</p>
          <button
            type="button"
            onClick={limpiarError}
            aria-label="Cerrar aviso"
            className="-m-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-text-secondary hover:bg-marfil"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      )}
      {acciones.modalCierre}
    </div>
  )
}
