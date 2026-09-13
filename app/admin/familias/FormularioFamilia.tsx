'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import FormField from '@/components/ui/FormField'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import StatusBadge from '@/components/ui/StatusBadge'
import Modal from '@/components/ui/Modal'

type Jugador = { id: string; nombre: string }

export default function FormularioFamilia({ jugadoresDisponibles }: { jugadoresDisponibles: Jugador[] }) {
  const [nombre, setNombre] = useState('')
  const [email, setEmail] = useState('')
  const [seleccionados, setSeleccionados] = useState<string[]>([])
  const [modalAbierto, setModalAbierto] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [exito, setExito] = useState(false)
  const [guardando, setGuardando] = useState(false)
  const router = useRouter()

  const nombresSeleccionados = jugadoresDisponibles.filter((j) => seleccionados.includes(j.id))

  function alternarSeleccion(id: string) {
    setSeleccionados((actual) => (actual.includes(id) ? actual.filter((x) => x !== id) : [...actual, id]))
  }

  async function invitar(evento: React.FormEvent) {
    evento.preventDefault()

    if (!nombre.trim() || !email.trim()) {
      setError('Completa nombre y email.')
      return
    }

    if (seleccionados.length === 0) {
      setError('Selecciona al menos un jugador para vincular a la familia.')
      return
    }

    setError(null)
    setExito(false)
    setGuardando(true)

    const respuesta = await fetch('/api/familias', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nombre: nombre.trim(), email: email.trim(), jugadorIds: seleccionados }),
    })

    const resultado = await respuesta.json()
    setGuardando(false)

    if (!respuesta.ok) {
      setError(resultado.error ?? 'No se ha podido invitar a la familia.')
      return
    }

    setNombre('')
    setEmail('')
    setSeleccionados([])
    setExito(true)
    router.refresh()
  }

  return (
    <form
      onSubmit={invitar}
      className="flex flex-wrap items-end gap-3 rounded-lg border border-line bg-surface p-4"
    >
      <div className="w-full sm:w-auto">
        <FormField label="Nombre" htmlFor="familia-nombre">
          <input
            id="familia-nombre"
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            placeholder="Marta García"
            className="h-11 rounded-lg border border-line px-3 text-sm font-body focus:border-club focus:outline-none"
          />
        </FormField>
      </div>

      <div className="w-full sm:w-auto">
        <FormField label="Email" htmlFor="familia-email">
          <input
            id="familia-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="marta.garcia@email.com"
            className="h-11 rounded-lg border border-line px-3 text-sm font-body focus:border-club focus:outline-none"
          />
        </FormField>
      </div>

      <div className="flex w-full flex-col gap-2 sm:w-auto">
        <SecondaryButton type="button" onClick={() => setModalAbierto(true)}>
          Seleccionar hijos
        </SecondaryButton>
        {nombresSeleccionados.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {nombresSeleccionados.map((j) => (
              <StatusBadge key={j.id} label={j.nombre} />
            ))}
          </div>
        )}
      </div>

      <PrimaryButton type="submit" disabled={guardando}>
        {guardando ? 'Enviando invitación…' : 'Invitar familia'}
      </PrimaryButton>

      {error && <p className="w-full text-sm font-body text-danger">{error}</p>}
      {exito && (
        <p className="w-full text-sm font-body text-success">
          Invitación enviada. Recibirá un email para crear su contraseña.
        </p>
      )}

      {modalAbierto && (
        <Modal titulo="Seleccionar hijos" onCerrar={() => setModalAbierto(false)}>
          <div className="flex flex-col gap-2">
            {jugadoresDisponibles.length === 0 && (
              <p className="text-sm font-body text-text-secondary">
                Todavía no hay ningún jugador dado de alta para vincular.
              </p>
            )}
            <div className="flex max-h-72 flex-col gap-1 overflow-y-auto">
              {jugadoresDisponibles.map((j) => (
                <label key={j.id} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm font-body text-ink hover:bg-marfil">
                  <input
                    type="checkbox"
                    checked={seleccionados.includes(j.id)}
                    onChange={() => alternarSeleccion(j.id)}
                  />
                  {j.nombre}
                </label>
              ))}
            </div>
            <PrimaryButton type="button" onClick={() => setModalAbierto(false)} className="mt-2 self-end">
              Aceptar
            </PrimaryButton>
          </div>
        </Modal>
      )}
    </form>
  )
}
