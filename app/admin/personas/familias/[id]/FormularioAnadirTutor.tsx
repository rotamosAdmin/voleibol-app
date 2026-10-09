'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { User, Search } from 'lucide-react'
import FormField from '@/components/ui/FormField'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import SegmentTabs from '@/components/ui/SegmentTabs'
import SelectorPersonaExistente, { type PersonaVinculable } from '../../SelectorPersonaExistente'
import SelectorMetodoAutenticacion from '../../SelectorMetodoAutenticacion'
import ContrasenaTemporalGenerada from '../../ContrasenaTemporalGenerada'
import type { MetodoAutenticacion } from '@/lib/auth/constantesAuth'

export default function FormularioAnadirTutor({
  familiaId,
  personasVinculables,
  onCerrar,
}: {
  familiaId: string
  personasVinculables: PersonaVinculable[]
  onCerrar: () => void
}) {
  const [modo, setModo] = useState<'nueva' | 'existente'>('nueva')
  const [nombre, setNombre] = useState('')
  const [metodo, setMetodo] = useState<MetodoAutenticacion>('email')
  const [email, setEmail] = useState('')
  const [username, setUsername] = useState('')
  const [personaExistente, setPersonaExistente] = useState<PersonaVinculable | null>(null)
  const [selectorAbierto, setSelectorAbierto] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [contrasenaTemporal, setContrasenaTemporal] = useState<string | null>(null)
  const router = useRouter()

  function cambiarModo(id: string) {
    setModo(id as 'nueva' | 'existente')
    setError(null)
  }

  async function invitar(evento: React.FormEvent) {
    evento.preventDefault()

    if (modo === 'nueva' && !nombre.trim()) {
      setError('Completa el nombre.')
      return
    }

    if (modo === 'existente' && !personaExistente) {
      setError('Busca y selecciona una persona.')
      return
    }

    setError(null)
    setGuardando(true)

    const cuerpo =
      modo === 'existente'
        ? { personaId: personaExistente!.id }
        : { nombre: nombre.trim(), metodo, email: email.trim(), username: username.trim() }

    const respuesta = await fetch(`/api/familias/${familiaId}/tutores`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cuerpo),
    })

    const resultado = await respuesta.json()
    setGuardando(false)

    if (!respuesta.ok) {
      setError(resultado.error ?? 'No se ha podido añadir al tutor.')
      return
    }

    router.refresh()
    // Sin email (feature #647): antes de cerrar, se muestra una vez la
    // contraseña temporal de la cuenta nueva.
    if (resultado.contrasenaTemporal) {
      setContrasenaTemporal(resultado.contrasenaTemporal)
      return
    }
    onCerrar()
  }

  if (contrasenaTemporal) {
    return (
      <div className="flex flex-col gap-4">
        <p className="text-sm font-body text-text-secondary">
          Tutor añadido. Hazle llegar esta contraseña temporal por otro medio: tendrá que cambiarla en su primer inicio de
          sesión.
        </p>
        <ContrasenaTemporalGenerada contrasena={contrasenaTemporal}>
          <PrimaryButton type="button" onClick={onCerrar}>
            Cerrar
          </PrimaryButton>
        </ContrasenaTemporalGenerada>
      </div>
    )
  }

  return (
    <form onSubmit={invitar} className="flex flex-col gap-3">
      <SegmentTabs
        activa={modo}
        onCambiar={cambiarModo}
        opciones={[
          { id: 'nueva', etiqueta: 'Nueva persona', icono: <User size={16} aria-hidden="true" /> },
          { id: 'existente', etiqueta: 'Persona existente', icono: <Search size={16} aria-hidden="true" /> },
        ]}
      />

      {modo === 'nueva' ? (
        <>
          <FormField label="Nombre" htmlFor="tutor-nombre">
            <input
              id="tutor-nombre"
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              placeholder="Antonio López"
              className="h-11 rounded-lg border border-line px-3 text-sm font-body focus:border-club focus:outline-none"
            />
          </FormField>

          <SelectorMetodoAutenticacion
            idPrefix="tutor"
            metodo={metodo}
            onCambiarMetodo={setMetodo}
            email={email}
            onCambiarEmail={setEmail}
            username={username}
            onCambiarUsername={setUsername}
          />
        </>
      ) : (
        <div className="flex flex-col gap-2">
          <SecondaryButton type="button" onClick={() => setSelectorAbierto(true)}>
            {personaExistente ? 'Cambiar persona' : 'Buscar persona'}
          </SecondaryButton>
          {personaExistente && (
            <p className="text-sm font-body text-ink">
              <span className="font-medium">{personaExistente.nombre}</span> · {personaExistente.email ?? personaExistente.username ?? '—'}
            </p>
          )}
        </div>
      )}

      {error && <p className="text-sm font-body text-danger">{error}</p>}

      <PrimaryButton type="submit" disabled={guardando} className="self-end">
        {guardando ? 'Guardando…' : modo === 'existente' ? 'Vincular tutor' : 'Invitar tutor'}
      </PrimaryButton>

      {selectorAbierto && (
        <SelectorPersonaExistente
          personas={personasVinculables}
          onSeleccionar={(persona) => {
            setPersonaExistente(persona)
            setSelectorAbierto(false)
          }}
          onCerrar={() => setSelectorAbierto(false)}
        />
      )}
    </form>
  )
}
