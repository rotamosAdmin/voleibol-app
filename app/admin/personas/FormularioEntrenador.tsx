'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import FormField from '@/components/ui/FormField'
import SegmentTabs from '@/components/ui/SegmentTabs'
import PrimaryButton from '@/components/ui/PrimaryButton'
import ContrasenaTemporalGenerada from './ContrasenaTemporalGenerada'
import SelectorMetodoAutenticacion from './SelectorMetodoAutenticacion'
import type { MetodoAutenticacion } from '@/lib/auth/constantesAuth'

type RolAlta = 'entrenador' | 'admin' | 'secretaria' | 'director_tecnico' | 'responsable_material'

const ETIQUETA_ROL: Record<RolAlta, string> = {
  entrenador: 'entrenador',
  admin: 'administrador',
  secretaria: 'secretario/a',
  director_tecnico: 'director/a técnico/a',
  responsable_material: 'responsable de material',
}

/**
 * Alta de una persona con cuenta de staff. Desde la feature #581 el rol se
 * elige con un selector (antes, un check "Dar de alta como administrador"):
 * Administrador, Secretaría y Director técnico (feature #603) solo aparecen
 * si quien da de alta tiene `gestionarAdministradores` — una secretaria solo
 * da de alta entrenadores.
 */
export default function FormularioEntrenador({ puedeAltaAdministracion = false }: { puedeAltaAdministracion?: boolean }) {
  const [nombre, setNombre] = useState('')
  const [metodo, setMetodo] = useState<MetodoAutenticacion>('email')
  const [email, setEmail] = useState('')
  const [username, setUsername] = useState('')
  const [rol, setRol] = useState<RolAlta>('entrenador')
  const [error, setError] = useState<string | null>(null)
  const [exito, setExito] = useState<string | null>(null)
  const [contrasenaTemporal, setContrasenaTemporal] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)
  const router = useRouter()

  async function invitar(evento: React.FormEvent) {
    evento.preventDefault()

    if (!nombre.trim()) {
      setError('Completa el nombre.')
      return
    }

    setError(null)
    setExito(null)
    setContrasenaTemporal(null)
    setGuardando(true)

    const respuesta = await fetch('/api/entrenadores', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nombre: nombre.trim(), metodo, email: email.trim(), username: username.trim(), rol }),
    })

    const resultado = await respuesta.json()
    setGuardando(false)

    if (!respuesta.ok) {
      setError(resultado.error ?? `No se ha podido invitar al ${ETIQUETA_ROL[rol]}.`)
      return
    }

    // El texto se fija aquí, antes de reiniciar `metodo` (bugfix #645).
    setExito(
      metodo === 'usuario'
        ? 'Cuenta creada. Hazle llegar esta contraseña temporal por otro medio: tendrá que cambiarla en su primer inicio de sesión.'
        : 'Invitación enviada. Recibirá un email para crear su contraseña.'
    )
    setContrasenaTemporal(resultado.contrasenaTemporal ?? null)
    setNombre('')
    setEmail('')
    setUsername('')
    setMetodo('email')
    setRol('entrenador')
    router.refresh()
  }

  return (
    <form onSubmit={invitar} className="flex flex-col gap-3">
      <FormField label="Nombre" htmlFor="entrenador-nombre">
        <input
          id="entrenador-nombre"
          value={nombre}
          onChange={(e) => setNombre(e.target.value)}
          placeholder="Ana Ruiz"
          className="h-11 rounded-lg border border-line px-3 text-sm font-body focus:border-club focus:outline-none"
        />
      </FormField>

      <SelectorMetodoAutenticacion
        idPrefix="entrenador"
        metodo={metodo}
        onCambiarMetodo={setMetodo}
        email={email}
        onCambiarEmail={setEmail}
        username={username}
        onCambiarUsername={setUsername}
      />

      {puedeAltaAdministracion && (
        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium font-body text-ink">Rol</p>
          <SegmentTabs
            activa={rol}
            onCambiar={(id) => setRol(id as RolAlta)}
            opciones={[
              { id: 'entrenador', etiqueta: 'Entrenador' },
              { id: 'admin', etiqueta: 'Administrador' },
              { id: 'secretaria', etiqueta: 'Secretaría' },
              { id: 'director_tecnico', etiqueta: 'Director técnico' },
              { id: 'responsable_material', etiqueta: 'Material' },
            ]}
          />
        </div>
      )}

      {error && <p className="text-sm font-body text-danger">{error}</p>}
      {exito && <p className="text-sm font-body text-success">{exito}</p>}
      {contrasenaTemporal && <ContrasenaTemporalGenerada contrasena={contrasenaTemporal} />}

      <PrimaryButton type="submit" disabled={guardando} className="self-end">
        {guardando ? 'Guardando…' : `Invitar ${ETIQUETA_ROL[rol]}`}
      </PrimaryButton>
    </form>
  )
}
