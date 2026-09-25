'use client'

import { useState } from 'react'
import FormField from '@/components/ui/FormField'
import PrimaryButton from '@/components/ui/PrimaryButton'
import { crearTarea } from './actions'
import { AREAS } from './OperacionesExplorer'

const SIN_PRIORIDAD = ''
// Mismo catálogo que fija la migración 1789749333249 en
// "operaciones_prioridad_check" — mantener en sincronía si cambia.
const PRIORIDADES = ['Alta', 'Media', 'Baja'] as const

type ModalNuevaTareaProps = {
  onCreada: () => void
}

/**
 * Formulario de alta de una tarea (issue #334) — pantalla propia por
 * decisión del análisis #290 ("cada tipo nuevo recibe pantalla propia, no
 * un formulario genérico compartido"), reutilizando FormField/PrimaryButton
 * dentro del Modal que abre OperacionesExplorer, mismo patrón que
 * FormularioEntrenador/FormularioDeportista en app/admin/personas.
 */
export default function ModalNuevaTarea({ onCreada }: ModalNuevaTareaProps) {
  const [descripcion, setDescripcion] = useState('')
  const [area, setArea] = useState<string>(AREAS[0])
  const [prioridad, setPrioridad] = useState(SIN_PRIORIDAD)
  const [error, setError] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)

  async function crear(evento: React.FormEvent) {
    evento.preventDefault()

    if (!descripcion.trim()) {
      setError('Describe la tarea.')
      return
    }

    setError(null)
    setGuardando(true)
    const resultado = await crearTarea({ descripcion: descripcion.trim(), areaResponsable: area, prioridad: prioridad || null })
    setGuardando(false)

    if (!resultado.ok) {
      setError(resultado.error)
      return
    }
    onCreada()
  }

  return (
    <form onSubmit={crear} className="flex flex-col gap-3">
      <FormField label="Descripción" htmlFor="tarea-descripcion">
        <textarea
          id="tarea-descripcion"
          value={descripcion}
          onChange={(e) => setDescripcion(e.target.value)}
          placeholder="Comprar una red nueva"
          rows={3}
          className="rounded-lg border border-line px-3 py-2 text-sm font-body focus:border-club focus:outline-none"
        />
      </FormField>

      <FormField label="Área responsable" htmlFor="tarea-area">
        <select
          id="tarea-area"
          value={area}
          onChange={(e) => setArea(e.target.value)}
          className="h-11 rounded-lg border border-line bg-surface px-3 text-sm font-body focus:border-club focus:outline-none"
        >
          {AREAS.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>
      </FormField>

      <FormField label="Prioridad" htmlFor="tarea-prioridad">
        <select
          id="tarea-prioridad"
          value={prioridad}
          onChange={(e) => setPrioridad(e.target.value)}
          className="h-11 rounded-lg border border-line bg-surface px-3 text-sm font-body focus:border-club focus:outline-none"
        >
          <option value={SIN_PRIORIDAD}>Sin prioridad</option>
          {PRIORIDADES.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
      </FormField>

      {error && <p className="text-sm font-body text-danger">{error}</p>}

      <PrimaryButton type="submit" tono="accion" disabled={guardando} className="self-end">
        {guardando ? 'Creando…' : 'Crear tarea'}
      </PrimaryButton>
    </form>
  )
}
