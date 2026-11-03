'use client'

import { useRouter } from 'next/navigation'
import { Pencil, Trash2, RotateCcw } from 'lucide-react'
import { useConfirmacion } from '@/components/ui/ModalConfirmacion'
import type { Familia } from '@/lib/personas/listadoPersonas'
import { alternarActivoPersona, alternarActivoFamilia } from '../actions'
import BotonRestablecerContrasena from '../BotonRestablecerContrasena'
import { usuarioIdDe, type Persona } from '../personasFiltros'

/** Estado de «acción en curso» que comparten todas las filas: vive en el explorador. */
export type EstadoProcesando = {
  procesandoId: string | null
  setProcesandoId: (id: string | null) => void
}

/** Tramo de la ruta de la ficha: `/admin/personas/<tramo>/<id>`. */
export type TramoFicha = 'entrenadores' | 'arbitros' | 'deportistas' | 'familias'

export function AccionesFilaPersona({
  persona,
  tramo,
  procesandoId,
  setProcesandoId,
}: { persona: Persona; tramo: Exclude<TramoFicha, 'familias'> } & EstadoProcesando) {
  const router = useRouter()
  const enviando = procesandoId === persona.id
  const cuentaId = usuarioIdDe(persona)
  return (
    <>
      <button
        type="button"
        onClick={() => {
          // Entrenadores (issue #297) y Deportistas (issue #300) tienen
          // ficha dedicada — el lápiz lleva ahí igual que la fila, en vez
          // de editar en un modal sobre la lista; los campos solo se
          // editan ya desde la ficha.
          router.push(`/admin/personas/${tramo}/${persona.id}`)
        }}
        className="rounded-lg p-1.5 text-text-secondary hover:bg-marfil hover:text-ink"
        aria-label="Editar"
      >
        <Pencil size={16} />
      </button>
      {/* Feature #646: en toda cuenta activa — con email de destino envía el
          enlace; sin él, genera una contraseña temporal. */}
      {cuentaId && persona.activo && !persona.fecha_baja && (
        <BotonRestablecerContrasena
          personaId={'persona_id' in persona ? persona.persona_id : persona.id}
          nombre={persona.nombre}
          tieneEmailRecuperacion={persona.tiene_email_recuperacion === true}
          tieneSegundoFactor={persona.tiene_segundo_factor === true}
        />
      )}
      {/* De baja (feature #585), el acceso se recupera reactivando desde la ficha. */}
      {cuentaId && !persona.fecha_baja && (
        <button
          type="button"
          disabled={enviando}
          onClick={async () => {
            setProcesandoId(persona.id)
            await alternarActivoPersona(cuentaId, !persona.activo)
            setProcesandoId(null)
          }}
          className={`rounded-lg p-1.5 hover:bg-marfil disabled:opacity-50 ${persona.activo ? 'text-danger hover:text-danger' : 'text-success hover:text-success'}`}
          aria-label={persona.activo ? 'Desactivar' : 'Reactivar'}
          title={persona.activo ? 'Desactivar' : 'Reactivar'}
        >
          {persona.activo ? <Trash2 size={16} /> : <RotateCcw size={16} />}
        </button>
      )}
    </>
  )
}

// Familia ya no es una persona con email/estado propios (issue #303): el
// lápiz siempre lleva a la ficha nueva, y activar/desactivar alterna
// familias.activo en cascada sobre todos sus tutores — no tiene sentido
// "restablecer contraseña" en la fila cuando puede haber varios tutores.
export function AccionesFilaFamilia({ familia, procesandoId, setProcesandoId }: { familia: Familia } & EstadoProcesando) {
  const router = useRouter()
  const enviando = procesandoId === familia.id
  const { confirmar, modal: modalConfirmacion } = useConfirmacion()
  return (
    <>
      <button
        type="button"
        onClick={() => router.push(`/admin/personas/familias/${familia.id}`)}
        className="rounded-lg p-1.5 text-text-secondary hover:bg-marfil hover:text-ink"
        aria-label="Editar"
      >
        <Pencil size={16} />
      </button>
      <button
        type="button"
        disabled={enviando}
        onClick={async () => {
          if (
            familia.activo &&
            !(await confirmar({
              mensaje: `¿Seguro que quieres desactivar la familia "${familia.nombre}"? Se desactivará también el acceso de todos sus tutores.`,
              accion: 'Desactivar',
            }))
          ) {
            return
          }
          setProcesandoId(familia.id)
          await alternarActivoFamilia(familia.id, !familia.activo)
          setProcesandoId(null)
        }}
        className={`rounded-lg p-1.5 hover:bg-marfil disabled:opacity-50 ${familia.activo ? 'text-danger hover:text-danger' : 'text-success hover:text-success'}`}
        aria-label={familia.activo ? 'Desactivar' : 'Reactivar'}
        title={familia.activo ? 'Desactivar' : 'Reactivar'}
      >
        {familia.activo ? <Trash2 size={16} /> : <RotateCcw size={16} />}
      </button>
      {modalConfirmacion}
    </>
  )
}
