'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import SegmentTabs from '@/components/ui/SegmentTabs'
import PrimaryButton from '@/components/ui/PrimaryButton'
import ContrasenaTemporalGenerada from './ContrasenaTemporalGenerada'
import CampoEmailCuenta, { mensajeCuentaCreada } from './CampoEmailCuenta'
import CamposNombreApellidos, {
  NOMBRE_APELLIDOS_VACIO,
  cuerpoNombreApellidos,
  faltaNombreApellidos,
} from './CamposNombreApellidos'

type RolAlta = 'entrenador' | 'admin' | 'secretaria' | 'director_tecnico' | 'responsable_material' | 'arbitro'

const ETIQUETA_ROL: Record<RolAlta, string> = {
  entrenador: 'entrenador',
  admin: 'administrador',
  secretaria: 'secretario/a',
  director_tecnico: 'director/a técnico/a',
  responsable_material: 'responsable de material',
  arbitro: 'árbitro/a',
}

/**
 * Alta de una persona con cuenta de staff. Desde la feature #581 el rol se
 * elige con un selector (antes, un check "Dar de alta como administrador"):
 * Administrador, Secretaría y Director técnico (feature #603) solo aparecen
 * si quien da de alta tiene `gestionarAdministradores` — una secretaria solo
 * da de alta entrenadores y, desde la feature #831, árbitros (que no entran
 * en Administración). Con `rolFijo` (feature #875: «Nuevo árbitro» de la
 * pestaña Árbitros) no se elige el rol: el alta es siempre de ese rol.
 */
export default function FormularioEntrenador({
  puedeAltaAdministracion = false,
  rolFijo,
}: {
  puedeAltaAdministracion?: boolean
  rolFijo?: RolAlta
}) {
  const [nombre, setNombre] = useState(NOMBRE_APELLIDOS_VACIO)
  const [email, setEmail] = useState('')
  const [rol, setRol] = useState<RolAlta>(rolFijo ?? 'entrenador')
  const [error, setError] = useState<string | null>(null)
  const [exito, setExito] = useState<string | null>(null)
  const [contrasenaTemporal, setContrasenaTemporal] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)
  const router = useRouter()

  async function invitar(evento: React.FormEvent) {
    evento.preventDefault()

    const falta = faltaNombreApellidos(nombre)
    if (falta) {
      setError(falta)
      return
    }

    setError(null)
    setExito(null)
    setContrasenaTemporal(null)
    setGuardando(true)

    const respuesta = await fetch('/api/entrenadores', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...cuerpoNombreApellidos(nombre), email: email.trim(), rol }),
    })

    const resultado = await respuesta.json()
    setGuardando(false)

    if (!respuesta.ok) {
      setError(resultado.error ?? `No se ha podido invitar al ${ETIQUETA_ROL[rol]}.`)
      return
    }

    // El texto se fija aquí, antes de reiniciar `email` (bugfix #645).
    setExito(mensajeCuentaCreada(resultado.username, Boolean(email.trim())))
    setContrasenaTemporal(resultado.contrasenaTemporal ?? null)
    setNombre(NOMBRE_APELLIDOS_VACIO)
    setEmail('')
    setRol(rolFijo ?? 'entrenador')
    // refresh-cliente: viene de un `fetch` a un Route Handler; `refresh()` solo funciona dentro de una Server Action
    router.refresh()
  }

  return (
    <form onSubmit={invitar} className="flex flex-col gap-3">
      <CamposNombreApellidos idPrefix="entrenador" valor={nombre} onCambiar={setNombre} />

      <CampoEmailCuenta idPrefix="entrenador" email={email} onCambiarEmail={setEmail} />

      {!rolFijo && (
        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium font-body text-ink">Rol</p>
          <SegmentTabs
            activa={rol}
            onCambiar={(id) => setRol(id as RolAlta)}
            opciones={[
              { id: 'entrenador', etiqueta: 'Entrenador' },
              ...(puedeAltaAdministracion
                ? [
                    { id: 'admin', etiqueta: 'Administrador' },
                    { id: 'secretaria', etiqueta: 'Secretaría' },
                    { id: 'director_tecnico', etiqueta: 'Director técnico' },
                    { id: 'responsable_material', etiqueta: 'Material' },
                  ]
                : []),
              { id: 'arbitro', etiqueta: 'Árbitro' },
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
