'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { User, Search } from 'lucide-react'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import SegmentTabs from '@/components/ui/SegmentTabs'
import SelectorPersonaExistente, { type PersonaVinculable } from '../../SelectorPersonaExistente'
import CampoEmailCuenta, { mensajeCuentaCreada } from '../../CampoEmailCuenta'
import CamposNombreApellidos, {
  NOMBRE_APELLIDOS_VACIO,
  cuerpoNombreApellidos,
  faltaNombreApellidos,
} from '../../CamposNombreApellidos'
import ContrasenaTemporalGenerada from '../../ContrasenaTemporalGenerada'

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
  const [nombre, setNombre] = useState(NOMBRE_APELLIDOS_VACIO)
  const [email, setEmail] = useState('')
  const [personaExistente, setPersonaExistente] = useState<PersonaVinculable | null>(null)
  const [selectorAbierto, setSelectorAbierto] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [cuentaSinEmail, setCuentaSinEmail] = useState<{ username: string; contrasena: string } | null>(null)
  const router = useRouter()

  function cambiarModo(id: string) {
    setModo(id as 'nueva' | 'existente')
    setError(null)
  }

  async function invitar(evento: React.FormEvent) {
    evento.preventDefault()

    const falta = modo === 'nueva' ? faltaNombreApellidos(nombre) : null
    if (falta) {
      setError(falta)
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
        : { ...cuerpoNombreApellidos(nombre), email: email.trim() }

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

    // refresh-cliente: viene de un `fetch` a un Route Handler; `refresh()` solo funciona dentro de una Server Action
    router.refresh()
    // Sin email (feature #647): antes de cerrar, se muestra una vez la
    // contraseña temporal de la cuenta nueva, con su usuario (feature #144).
    if (resultado.contrasenaTemporal) {
      setCuentaSinEmail({ username: resultado.username, contrasena: resultado.contrasenaTemporal })
      return
    }
    onCerrar()
  }

  if (cuentaSinEmail) {
    return (
      <div className="flex flex-col gap-4">
        <p className="text-sm font-body text-text-secondary">{mensajeCuentaCreada(cuentaSinEmail.username, false)}</p>
        <ContrasenaTemporalGenerada contrasena={cuentaSinEmail.contrasena}>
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
          <CamposNombreApellidos idPrefix="tutor" valor={nombre} onCambiar={setNombre} />

          <CampoEmailCuenta idPrefix="tutor" email={email} onCambiarEmail={setEmail} />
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
