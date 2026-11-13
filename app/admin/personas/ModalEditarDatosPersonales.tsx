'use client'

import { useEffect, useState } from 'react'
import Modal from '@/components/ui/Modal'
import FormField from '@/components/ui/FormField'
import PrimaryButton from '@/components/ui/PrimaryButton'
import CamposNombreApellidos, { faltaNombreApellidos } from './CamposNombreApellidos'
import { actualizarDatosPersona, obtenerDniPersona } from './actions'
import { EDAD_MINIMA_CUENTA_PROPIA } from '@/lib/fechaNacimiento'

type PersonaEditable = {
  personaId: string
  /** Sin cuenta (deportista menor de 14, feature #579) no hay email de login que editar ni usuario que mostrar. */
  tieneCuenta: boolean
  /**
   * Texto inicial de la fecha de nacimiento ("2012" o "01/07/2012", vacío si
   * no la tiene). Solo la ficha de deportista lo pasa; sin él, el campo no
   * aparece (feature #579).
   */
  fechaNacimiento?: string
  /** Sin fecha, si ya consta que ha cumplido 14 (feature #622). Va con `fechaNacimiento`. */
  mayorDe14SinFecha?: boolean
  nombrePila: string
  primerApellido: string
  segundoApellido: string | null
  email: string | null
  username?: string | null
  telefono: string | null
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
 *
 * Feature #144: nombre y apellidos por separado; el nombre de usuario se
 * muestra pero no se edita — lo recalcula la base de datos al cambiar el
 * nombre o los apellidos.
 *
 * El DNI no llega por props: las fichas solo tienen el enmascarado (feature
 * #581), así que el completo se pide al abrir. Hasta tenerlo no se puede
 * guardar — se borraría el DNI guardado.
 *
 * Un email de login nuevo no se aplica al guardar (feature #1084): se pide el
 * cambio, que aprueba el correo de quien lo pide y confirma la dirección
 * nueva. El modal lo dice en vez de cerrarse sin más.
 */
export default function ModalEditarDatosPersonales({ persona, onCerrar, onGuardado }: ModalEditarDatosPersonalesProps) {
  const [nombre, setNombre] = useState({
    nombre: persona.nombrePila,
    primerApellido: persona.primerApellido,
    segundoApellido: persona.segundoApellido ?? '',
  })
  const [email, setEmail] = useState(persona.email ?? '')
  const [telefono, setTelefono] = useState(persona.telefono ?? '')
  const [dni, setDni] = useState('')
  const [dniCargado, setDniCargado] = useState(false)
  const [emailContacto, setEmailContacto] = useState(persona.email_contacto ?? '')
  const [direccion, setDireccion] = useState(persona.direccion ?? '')
  const [fechaNacimiento, setFechaNacimiento] = useState(persona.fechaNacimiento ?? '')
  const [mayorDe14, setMayorDe14] = useState(persona.mayorDe14SinFecha ?? false)
  const editaFechaNacimiento = persona.fechaNacimiento !== undefined
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [emailPedido, setEmailPedido] = useState<string | null>(null)

  useEffect(() => {
    let vigente = true
    obtenerDniPersona(persona.personaId).then((resultado) => {
      if (!vigente) return
      if (!resultado.ok) {
        setError(resultado.error)
        return
      }
      setDni(resultado.dni ?? '')
      setDniCargado(true)
    })
    return () => {
      vigente = false
    }
  }, [persona.personaId])

  async function guardar() {
    const falta = faltaNombreApellidos(nombre)
    if (falta) {
      setError(falta)
      return
    }
    setGuardando(true)

    const resultado = await actualizarDatosPersona(persona.personaId, {
      nombre: nombre.nombre,
      primerApellido: nombre.primerApellido,
      segundoApellido: nombre.segundoApellido,
      telefono,
      dni,
      emailContacto,
      direccion,
      ...(persona.tieneCuenta ? { email } : {}),
      ...(editaFechaNacimiento ? { fechaNacimiento, mayorDe14SinFecha: !fechaNacimiento.trim() && mayorDe14 } : {}),
    })
    setGuardando(false)
    if (!resultado.ok) {
      setError(resultado.error)
      return
    }
    if (resultado.emailPendiente) {
      setEmailPedido(resultado.emailPendiente)
      return
    }
    onGuardado()
  }

  if (emailPedido) {
    return (
      <Modal titulo="Datos guardados" onCerrar={onGuardado} conCerrar>
        <div className="flex flex-col gap-4">
          <p role="status" className="text-sm font-body text-ink">
            El email de login todavía no ha cambiado. Te hemos enviado a tu correo un enlace para aprobar el cambio a{' '}
            <span className="font-medium">{emailPedido}</span>; después tendrá que confirmarlo esa dirección.
          </p>
          <PrimaryButton type="button" onClick={onGuardado} className="self-end">
            Entendido
          </PrimaryButton>
        </div>
      </Modal>
    )
  }

  return (
    <Modal titulo="Editar datos personales" onCerrar={onCerrar} conCerrar>
      <div className="flex flex-col gap-3">
        <CamposNombreApellidos idPrefix="edicion" valor={nombre} onCambiar={setNombre} />
        {editaFechaNacimiento && (
          <FormField
            label="Fecha de nacimiento"
            htmlFor="edicion-fecha-nacimiento"
            helper="Opcional. Año (2012) o fecha completa (01/07/2012). Con solo el año se asume el 31/12."
          >
            <input
              id="edicion-fecha-nacimiento"
              value={fechaNacimiento}
              onChange={(e) => setFechaNacimiento(e.target.value)}
              placeholder="2012"
              inputMode="numeric"
              className="h-11 rounded-lg border border-line px-3 text-sm font-body focus:border-club foco-campo"
            />
          </FormField>
        )}
        {editaFechaNacimiento && !fechaNacimiento.trim() && (
          <label className="flex items-center gap-2 text-sm font-body text-ink">
            <input
              type="checkbox"
              checked={mayorDe14}
              onChange={(e) => setMayorDe14(e.target.checked)}
              className="rounded border-line"
            />
            Ha cumplido {EDAD_MINIMA_CUENTA_PROPIA} años
          </label>
        )}
        {persona.tieneCuenta && (
          <>
            <FormField
              label="Email de login"
              htmlFor="edicion-email"
              helper="Si lo cambias, lo aprobarás desde tu correo y lo confirmará la dirección nueva: no cambia al guardar."
            >
              <input
                id="edicion-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="ana.ruiz@email.com"
                className="h-11 rounded-lg border border-line px-3 text-sm font-body focus:border-club foco-campo"
              />
            </FormField>
            <FormField
              label="Nombre de usuario"
              htmlFor="edicion-username"
              helper="Lo genera la app a partir del nombre y los apellidos; si los cambias, se recalcula."
            >
              <input
                id="edicion-username"
                value={persona.username ?? ''}
                readOnly
                className="h-11 rounded-lg border border-line bg-marfil px-3 text-sm font-body text-text-secondary foco-campo"
              />
            </FormField>
          </>
        )}
        <FormField label="Teléfono" htmlFor="edicion-telefono">
          <input
            id="edicion-telefono"
            value={telefono}
            onChange={(e) => setTelefono(e.target.value)}
            placeholder="600 123 123"
            className="h-11 rounded-lg border border-line px-3 text-sm font-body focus:border-club foco-campo"
          />
        </FormField>
        <FormField label="DNI" htmlFor="edicion-dni">
          <input
            id="edicion-dni"
            value={dni}
            onChange={(e) => setDni(e.target.value)}
            disabled={!dniCargado}
            placeholder={dniCargado ? '12345678A' : 'Cargando…'}
            className="h-11 rounded-lg border border-line px-3 text-sm font-body focus:border-club foco-campo"
          />
        </FormField>
        <FormField label="Email de contacto" htmlFor="edicion-email-contacto">
          <input
            id="edicion-email-contacto"
            type="email"
            value={emailContacto}
            onChange={(e) => setEmailContacto(e.target.value)}
            placeholder="contacto@email.com"
            className="h-11 rounded-lg border border-line px-3 text-sm font-body focus:border-club foco-campo"
          />
        </FormField>
        <FormField label="Dirección" htmlFor="edicion-direccion">
          <input
            id="edicion-direccion"
            value={direccion}
            onChange={(e) => setDireccion(e.target.value)}
            placeholder="C/ Las Rozas, 12, Collado Villalba (Madrid)"
            className="h-11 rounded-lg border border-line px-3 text-sm font-body focus:border-club foco-campo"
          />
        </FormField>
        {error && <p className="text-sm font-body text-danger">{error}</p>}
        <PrimaryButton type="button" onClick={guardar} disabled={guardando || !dniCargado} className="self-end">
          {guardando ? 'Guardando…' : 'Guardar'}
        </PrimaryButton>
      </div>
    </Modal>
  )
}
