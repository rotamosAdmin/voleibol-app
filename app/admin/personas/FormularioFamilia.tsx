'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import StatusBadge from '@/components/ui/StatusBadge'
import Modal from '@/components/ui/Modal'
import type { PersonaVinculable } from './SelectorPersonaExistente'
import CamposTutor, { useTutorNuevoOExistente } from './CamposTutor'
import ContrasenaTemporalGenerada from './ContrasenaTemporalGenerada'
import { mensajeCuentaCreada } from './CampoEmailCuenta'

type Deportista = { id: string; nombre: string }

export default function FormularioFamilia({
  deportistasDisponibles,
  personasVinculables,
}: {
  deportistasDisponibles: Deportista[]
  personasVinculables: PersonaVinculable[]
}) {
  const tutor = useTutorNuevoOExistente()
  const [seleccionados, setSeleccionados] = useState<string[]>([])
  const [modalAbierto, setModalAbierto] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [exito, setExito] = useState<string | null>(null)
  const [contrasenaTemporal, setContrasenaTemporal] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)
  const router = useRouter()

  const nombresSeleccionados = deportistasDisponibles.filter((j) => seleccionados.includes(j.id))

  function alternarSeleccion(id: string) {
    setSeleccionados((actual) => (actual.includes(id) ? actual.filter((x) => x !== id) : [...actual, id]))
  }

  async function invitar(evento: React.FormEvent) {
    evento.preventDefault()

    const falta = tutor.falta()
    if (falta) {
      setError(falta)
      return
    }

    if (seleccionados.length === 0) {
      setError('Selecciona al menos un deportista para vincular a la familia.')
      return
    }

    setError(null)
    setExito(null)
    setContrasenaTemporal(null)
    setGuardando(true)

    const cuerpo = { ...tutor.cuerpo(), deportistaIds: seleccionados }

    const respuesta = await fetch('/api/familias', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cuerpo),
    })

    const resultado = await respuesta.json()
    setGuardando(false)

    if (!respuesta.ok) {
      setError(resultado.error ?? 'No se ha podido invitar a la familia.')
      return
    }

    // El texto se fija aquí, antes de reiniciar `email` (bugfix #645).
    setExito(
      tutor.modo === 'existente'
        ? 'Familia creada. Ya puede acceder con su cuenta actual.'
        : mensajeCuentaCreada(resultado.username, Boolean(tutor.email.trim()))
    )
    setContrasenaTemporal(resultado.contrasenaTemporal ?? null)
    tutor.reiniciar()
    setSeleccionados([])
    // refresh-cliente: viene de un `fetch` a un Route Handler; `refresh()` solo funciona dentro de una Server Action
    router.refresh()
  }

  return (
    <form onSubmit={invitar} className="flex flex-col gap-3">
      <CamposTutor tutor={tutor} personasVinculables={personasVinculables} idPrefix="familia" onCambiarModo={() => setError(null)} />

      <div className="flex flex-col gap-2">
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

      {error && <p className="text-sm font-body text-danger">{error}</p>}
      {exito && <p className="text-sm font-body text-success">{exito}</p>}
      {contrasenaTemporal && <ContrasenaTemporalGenerada contrasena={contrasenaTemporal} />}

      <PrimaryButton type="submit" disabled={guardando} className="self-end">
        {guardando ? 'Guardando…' : tutor.modo === 'existente' ? 'Vincular familia' : 'Invitar familia'}
      </PrimaryButton>

      {modalAbierto && (
        <Modal titulo="Seleccionar hijos" onCerrar={() => setModalAbierto(false)} conCerrar>
          <div className="flex flex-col gap-2">
            {deportistasDisponibles.length === 0 && (
              <p className="text-sm font-body text-text-secondary">
                Todavía no hay ningún deportista dado de alta para vincular.
              </p>
            )}
            <div className="flex max-h-72 flex-col gap-1 overflow-y-auto">
              {deportistasDisponibles.map((j) => (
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
