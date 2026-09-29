'use client'

import { useMemo, useState } from 'react'
import { Camera, X } from 'lucide-react'
import Modal from '@/components/ui/Modal'
import FormField from '@/components/ui/FormField'
import PrimaryButton from '@/components/ui/PrimaryButton'
import { actualizarDatosPersona, subirFotoPersona } from './actions'

type PersonaEditable = {
  id: string
  nombre: string
  email: string | null
  username?: string | null
  telefono: string | null
  dni: string | null
  email_contacto: string | null
  direccion: string | null
}

type ModalEditarDatosPersonalesProps = {
  persona: PersonaEditable
  onCerrar: () => void
  onGuardado: () => void
}

/**
 * Modal "Datos personales" — extraído de `PersonasExplorer` (issue #297)
 * para reutilizarlo también desde `PersonHeader#onEditar` en la ficha de
 * entrenador: el botón "Editar" del header edita solo estos datos, nunca
 * "toda la ficha". Incluye el email de login (`usuarios.email`, issue #297)
 * además del de contacto opcional (`personas.email`, issue #280).
 */
export default function ModalEditarDatosPersonales({ persona, onCerrar, onGuardado }: ModalEditarDatosPersonalesProps) {
  const [nombre, setNombre] = useState(persona.nombre)
  const [email, setEmail] = useState(persona.email ?? '')
  const [username, setUsername] = useState(persona.username ?? '')
  const [telefono, setTelefono] = useState(persona.telefono ?? '')
  const [dni, setDni] = useState(persona.dni ?? '')
  const [emailContacto, setEmailContacto] = useState(persona.email_contacto ?? '')
  const [direccion, setDireccion] = useState(persona.direccion ?? '')
  const [foto, setFoto] = useState<File | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const previsualizacionFoto = useMemo(() => (foto ? URL.createObjectURL(foto) : null), [foto])

  async function guardar() {
    if (!nombre.trim()) {
      setError('El nombre no puede quedar vacío.')
      return
    }
    if (!email.trim() && !username.trim()) {
      setError('Indica al menos un email o un nombre de usuario para poder entrar.')
      return
    }
    setGuardando(true)

    if (foto) {
      const resultadoFoto = await subirFotoPersona(persona.id, foto)
      if (!resultadoFoto.ok) {
        setGuardando(false)
        setError(resultadoFoto.error)
        return
      }
    }

    const resultado = await actualizarDatosPersona(persona.id, { nombre, email, username, telefono, dni, emailContacto, direccion })
    setGuardando(false)
    if (!resultado.ok) {
      setError(resultado.error)
      return
    }
    onGuardado()
  }

  return (
    <Modal titulo="Editar datos personales" onCerrar={onCerrar}>
      <div className="flex flex-col gap-3">
        <FormField label="Nombre" htmlFor="edicion-nombre">
          <input
            id="edicion-nombre"
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            className="h-11 rounded-lg border border-line px-3 text-sm font-body focus:border-club focus:outline-none"
          />
        </FormField>
        <FormField label="Email de login" htmlFor="edicion-email">
          <input
            id="edicion-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="ana.ruiz@email.com"
            className="h-11 rounded-lg border border-line px-3 text-sm font-body focus:border-club focus:outline-none"
          />
        </FormField>
        <FormField label="Nombre de usuario" htmlFor="edicion-username" helper="Necesita al menos email o usuario para poder entrar.">
          <input
            id="edicion-username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="ana.ruiz"
            className="h-11 rounded-lg border border-line px-3 text-sm font-body focus:border-club focus:outline-none"
          />
        </FormField>
        <FormField label="Teléfono" htmlFor="edicion-telefono">
          <input
            id="edicion-telefono"
            value={telefono}
            onChange={(e) => setTelefono(e.target.value)}
            placeholder="600 123 123"
            className="h-11 rounded-lg border border-line px-3 text-sm font-body focus:border-club focus:outline-none"
          />
        </FormField>
        <FormField label="DNI" htmlFor="edicion-dni">
          <input
            id="edicion-dni"
            value={dni}
            onChange={(e) => setDni(e.target.value)}
            placeholder="12345678A"
            className="h-11 rounded-lg border border-line px-3 text-sm font-body focus:border-club focus:outline-none"
          />
        </FormField>
        <FormField label="Email de contacto" htmlFor="edicion-email-contacto">
          <input
            id="edicion-email-contacto"
            type="email"
            value={emailContacto}
            onChange={(e) => setEmailContacto(e.target.value)}
            placeholder="contacto@email.com"
            className="h-11 rounded-lg border border-line px-3 text-sm font-body focus:border-club focus:outline-none"
          />
        </FormField>
        <FormField label="Dirección" htmlFor="edicion-direccion">
          <input
            id="edicion-direccion"
            value={direccion}
            onChange={(e) => setDireccion(e.target.value)}
            placeholder="C/ Las Rozas, 12, Collado Villalba (Madrid)"
            className="h-11 rounded-lg border border-line px-3 text-sm font-body focus:border-club focus:outline-none"
          />
        </FormField>
        <FormField label="Foto de perfil" htmlFor="edicion-foto">
          {previsualizacionFoto ? (
            <div className="relative inline-block">
              <img
                src={previsualizacionFoto}
                alt="Previsualización de la foto de perfil"
                className="h-20 w-20 rounded-full border border-line object-cover"
              />
              <button
                type="button"
                onClick={() => setFoto(null)}
                className="absolute -right-1 -top-1 flex h-6 w-6 items-center justify-center rounded-full bg-ink text-white"
                aria-label="Quitar foto"
              >
                <X size={14} aria-hidden="true" />
              </button>
            </div>
          ) : (
            <label
              htmlFor="edicion-foto"
              className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-line px-3 py-3 text-sm font-body text-text-secondary transition-colors hover:bg-marfil"
            >
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded bg-ink text-white">
                <Camera size={14} aria-hidden="true" />
              </span>
              Cambiar foto
              <input
                id="edicion-foto"
                type="file"
                accept="image/*"
                onChange={(e) => setFoto(e.target.files?.[0] ?? null)}
                className="hidden"
              />
            </label>
          )}
        </FormField>
        {error && <p className="text-sm font-body text-danger">{error}</p>}
        <PrimaryButton type="button" onClick={guardar} disabled={guardando} className="self-end">
          {guardando ? 'Guardando…' : 'Guardar'}
        </PrimaryButton>
      </div>
    </Modal>
  )
}
