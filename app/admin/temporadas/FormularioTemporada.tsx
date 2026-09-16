'use client'

import { useState } from 'react'
import FormField from '@/components/ui/FormField'
import PrimaryButton from '@/components/ui/PrimaryButton'
import { crearTemporada, actualizarTemporada } from './actions'

type TemporadaEditable = {
  id: string
  nombre: string
  fecha_inicio: string
  fecha_fin: string
}

type FormularioTemporadaProps = {
  temporada?: TemporadaEditable
  onGuardado: () => void
}

export default function FormularioTemporada({ temporada, onGuardado }: FormularioTemporadaProps) {
  const [nombre, setNombre] = useState(temporada?.nombre ?? '')
  const [fechaInicio, setFechaInicio] = useState(temporada?.fecha_inicio ?? '')
  const [fechaFin, setFechaFin] = useState(temporada?.fecha_fin ?? '')
  const [error, setError] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)

  async function guardar(evento: React.FormEvent) {
    evento.preventDefault()

    if (!nombre.trim() || !fechaInicio || !fechaFin) {
      setError('Completa nombre, fecha de inicio y fecha de fin.')
      return
    }

    setError(null)
    setGuardando(true)

    const resultado = temporada
      ? await actualizarTemporada(temporada.id, nombre, fechaInicio, fechaFin)
      : await crearTemporada(nombre, fechaInicio, fechaFin)

    setGuardando(false)

    if (!resultado.ok) {
      setError(resultado.error)
      return
    }

    onGuardado()
  }

  return (
    <form onSubmit={guardar} className="flex flex-col gap-3">
      <FormField label="Nombre" htmlFor="temporada-nombre">
        <input
          id="temporada-nombre"
          value={nombre}
          onChange={(e) => setNombre(e.target.value)}
          placeholder="2026/2027"
          className="h-11 rounded-lg border border-line px-3 text-sm font-body focus:border-club focus:outline-none"
        />
      </FormField>

      <FormField label="Fecha de inicio" htmlFor="temporada-fecha-inicio">
        <input
          id="temporada-fecha-inicio"
          type="date"
          value={fechaInicio}
          onChange={(e) => setFechaInicio(e.target.value)}
          className="h-11 rounded-lg border border-line px-3 text-sm font-body focus:border-club focus:outline-none"
        />
      </FormField>

      <FormField label="Fecha de fin" htmlFor="temporada-fecha-fin">
        <input
          id="temporada-fecha-fin"
          type="date"
          value={fechaFin}
          onChange={(e) => setFechaFin(e.target.value)}
          className="h-11 rounded-lg border border-line px-3 text-sm font-body focus:border-club focus:outline-none"
        />
      </FormField>

      {error && <p className="text-sm font-body text-danger">{error}</p>}

      <PrimaryButton type="submit" disabled={guardando} className="self-end">
        {guardando ? 'Guardando…' : temporada ? 'Guardar cambios' : 'Crear temporada'}
      </PrimaryButton>
    </form>
  )
}
