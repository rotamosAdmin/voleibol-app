'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Check, Info, Lock, Mail, Pencil, RotateCcw, Save, Shield, User, Users, X, KeyRound } from 'lucide-react'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import FormField from '@/components/ui/FormField'
import StatusBadge from '@/components/ui/StatusBadge'
import EmptyState from '@/components/ui/EmptyState'
import LogoGoogle from '@/components/ui/LogoGoogle'
import CamposNombreApellidos, { faltaNombreApellidos, type ValorNombreApellidos } from '@/app/admin/personas/CamposNombreApellidos'
import ModalEditarDatosPersonales from '@/app/admin/personas/ModalEditarDatosPersonales'
import BotonRestablecerContrasena from '@/app/admin/personas/BotonRestablecerContrasena'
import { useAvisoCambiosSinGuardar } from '../useAvisoCambiosSinGuardar'
import { enviarEnlaceCambioContrasena, guardarDatosAdministrador } from './actions'
import type { DatosAjustesAdministrador, PersonaAdministracion } from './datos'

const AVISO_SALIR = 'Tienes cambios sin guardar en Administrador. ¿Salir y descartarlos?'

const CLASE_INPUT = 'h-11 w-full rounded-lg border px-3 text-sm font-body focus:border-club focus:outline-none'

function nombreDe(persona: PersonaAdministracion): ValorNombreApellidos {
  return { nombre: persona.nombrePila, primerApellido: persona.primerApellido, segundoApellido: persona.segundoApellido ?? '' }
}

function iniciales(persona: PersonaAdministracion): string {
  return [persona.nombrePila, persona.primerApellido]
    .map((parte) => parte.trim().charAt(0))
    .join('')
    .toUpperCase()
}

/** "Google y contraseña", "Google", "Contraseña" o "Sin acceso" — métodos reales de la cuenta. */
function textoMetodo(persona: PersonaAdministracion): string {
  if (!persona.tieneCuenta) return 'Sin cuenta'
  if (persona.tieneGoogle && persona.tieneContrasena) return 'Google y contraseña'
  if (persona.tieneGoogle) return 'Google'
  if (persona.tieneContrasena) return 'Contraseña'
  return 'Pendiente de activar'
}

const mismoNombre = (a: ValorNombreApellidos, b: ValorNombreApellidos) =>
  a.nombre.trim() === b.nombre.trim() &&
  a.primerApellido.trim() === b.primerApellido.trim() &&
  a.segundoApellido.trim() === b.segundoApellido.trim()

/**
 * Ajustes › Administrador (feature #675, épica #669 · mockup
 * `public/Mocks/adjustments/Administrador_Desktop.png`). La cuenta propia:
 * nombre y apellidos editables (la base de datos recalcula el usuario de
 * acceso), correo que solo cambia tras confirmarlo desde el enlace enviado a
 * la dirección nueva, métodos de acceso reales (solo informativos) y
 * "Cambiar contraseña" solo si la cuenta tiene contraseña local. Debajo, el
 * equipo de administración (secretaría, dirección técnica, material…), que
 * no tiene otra pantalla en la que editarse; pulsar una persona muestra su
 * resumen, con sus privilegios, en la columna derecha.
 */
export default function PestanaAdministrador({ propia, equipo }: DatosAjustesAdministrador) {
  const router = useRouter()
  const [guardado, setGuardado] = useState({ nombre: nombreDe(propia), email: propia.email ?? '' })
  const [nombre, setNombre] = useState(guardado.nombre)
  const [email, setEmail] = useState(guardado.email)
  const [emailPendiente, setEmailPendiente] = useState(propia.emailPendiente)
  const [errorEmail, setErrorEmail] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [resultado, setResultado] = useState<{ ok: boolean; texto: string } | null>(null)
  const [enlaceContrasena, setEnlaceContrasena] = useState<{ ok: boolean; texto: string } | null>(null)
  const [enviandoEnlace, setEnviandoEnlace] = useState(false)
  const [seleccionadaId, setSeleccionadaId] = useState<string | null>(null)
  const [editando, setEditando] = useState<PersonaAdministracion | null>(null)
  const resumenRef = useRef<HTMLElement>(null)

  const hayCambios = !mismoNombre(nombre, guardado.nombre) || email.trim() !== guardado.email
  useAvisoCambiosSinGuardar(hayCambios, AVISO_SALIR)

  const seleccionada = equipo.find((p) => p.personaId === seleccionadaId) ?? null

  function descartar() {
    setNombre(guardado.nombre)
    setEmail(guardado.email)
    setErrorEmail(null)
    setResultado(null)
  }

  async function guardar() {
    if (guardando || !hayCambios) return
    const falta = faltaNombreApellidos(nombre)
    if (falta) {
      setResultado({ ok: false, texto: falta })
      return
    }
    if (email.trim() === '' && guardado.email !== '') {
      setErrorEmail('El correo no se puede dejar vacío.')
      return
    }
    setGuardando(true)
    setResultado(null)
    setErrorEmail(null)
    try {
      const respuesta = await guardarDatosAdministrador({ ...nombre, email })
      if (respuesta.ok) {
        setGuardado({ nombre, email: guardado.email })
        setEmail(guardado.email)
        if (respuesta.emailPendiente) setEmailPendiente(respuesta.emailPendiente)
        setResultado({
          ok: true,
          texto: respuesta.emailPendiente
            ? `Cambios guardados. Te hemos enviado un enlace a ${respuesta.emailPendiente}: el correo no cambiará hasta que lo confirmes.`
            : 'Cambios guardados.',
        })
        router.refresh()
      } else {
        if (respuesta.errorEmail) {
          setErrorEmail(respuesta.errorEmail)
          setGuardado((anterior) => ({ ...anterior, nombre }))
          router.refresh()
        }
        setResultado({ ok: false, texto: respuesta.error })
      }
    } catch {
      setResultado({ ok: false, texto: 'No se han podido guardar los cambios. Comprueba la conexión e inténtalo de nuevo.' })
    } finally {
      setGuardando(false)
    }
  }

  async function pedirEnlaceContrasena() {
    setEnviandoEnlace(true)
    setEnlaceContrasena(null)
    try {
      const respuesta = await enviarEnlaceCambioContrasena()
      setEnlaceContrasena(
        respuesta.ok
          ? { ok: true, texto: 'Te hemos enviado un enlace a tu correo para crear una contraseña nueva (caduca en 1 hora).' }
          : { ok: false, texto: respuesta.error }
      )
    } catch {
      setEnlaceContrasena({ ok: false, texto: 'No se ha podido enviar el enlace. Inténtalo de nuevo.' })
    } finally {
      setEnviandoEnlace(false)
    }
  }

  function seleccionar(personaId: string) {
    setSeleccionadaId((actual) => (actual === personaId ? null : personaId))
    // En móvil el resumen va debajo: se lleva a la vista.
    if (window.matchMedia?.('(max-width: 1023px)').matches) {
      requestAnimationFrame(() => resumenRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
    }
  }

  return (
    // Como el mockup: un panel con la tarjeta de datos y la del resumen, y el
    // pie (Descartar/Guardar) a todo el ancho. En móvil el pie va justo
    // después de los datos y el resumen al final.
    <div className="grid gap-6 rounded-lg border border-line bg-surface p-4 md:p-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] lg:items-start">
      <section className="rounded-lg border border-line bg-surface p-4 md:p-6">
        <div>
          <h2 className="font-display text-xl font-bold uppercase tracking-wide text-ink">Administrador del club</h2>
          <p className="mt-1 text-sm font-body text-text-secondary">Gestiona los datos del administrador de la aplicación.</p>
        </div>

        <div className="mt-6 grid gap-6 md:grid-cols-2 md:gap-0">
          {/* Datos editables */}
          <div className="flex flex-col gap-5 md:pr-6">
            <div className="flex flex-col gap-2">
              <CamposNombreApellidos
                idPrefix="administrador"
                valor={nombre}
                onCambiar={(valor) => {
                  setNombre(valor)
                  setResultado(null)
                }}
              />
              {propia.tieneContrasena && propia.username && (
                <p className="text-sm font-body text-text-secondary">
                  Tu usuario de acceso es <span className="font-medium text-ink">{propia.username}</span>; se recalcula si cambias el nombre o
                  los apellidos.
                </p>
              )}
            </div>

            <FormField
              label="Correo electrónico"
              htmlFor="administrador-email"
              error={errorEmail ?? undefined}
              helper="Si lo cambias, te enviaremos un enlace al correo nuevo y no se aplicará hasta que lo confirmes."
            >
              <input
                id="administrador-email"
                type="email"
                autoComplete="email"
                value={email}
                aria-invalid={!!errorEmail}
                onChange={(e) => {
                  setEmail(e.target.value)
                  setErrorEmail(null)
                  setResultado(null)
                }}
                className={`${CLASE_INPUT} ${errorEmail ? 'border-danger' : 'border-line'}`}
              />
            </FormField>
            {emailPendiente && (
              <p className="flex items-start gap-2 text-sm font-body text-text-secondary">
                <Mail size={16} strokeWidth={1.75} className="mt-0.5 shrink-0 text-club" aria-hidden="true" />
                <span>
                  Pendiente de confirmar: <span className="font-medium text-ink">{emailPendiente}</span>. Abre el enlace que te hemos
                  enviado a esa dirección.
                </span>
              </p>
            )}
          </div>

          {/* Método de acceso (informativo) */}
          <div className="flex flex-col gap-4 border-t border-line pt-6 md:border-l md:border-t-0 md:pl-6 md:pt-0">
            <p className="text-sm font-medium font-body text-ink">Método de acceso</p>
            <ul aria-label="Métodos de acceso de tu cuenta" className="grid grid-cols-2 rounded-lg border border-line">
              <MetodoAcceso activo={propia.tieneGoogle} icono={<LogoGoogle size={16} />} etiqueta="Google" />
              <MetodoAcceso activo={propia.tieneContrasena} icono={<Lock size={16} aria-hidden="true" />} etiqueta="Contraseña" />
            </ul>
            <div className="flex items-start gap-3 rounded-lg border border-line bg-info/5 p-4">
              {propia.tieneGoogle ? (
                <LogoGoogle size={24} />
              ) : (
                <Lock size={24} strokeWidth={1.75} className="shrink-0 text-club" aria-hidden="true" />
              )}
              <p className="text-sm font-body text-text-secondary">{textoAcceso(propia)}</p>
            </div>
          </div>
        </div>

        <div className="mt-6 grid gap-6 border-t border-line pt-6 md:grid-cols-2 md:gap-0">
          <div className="flex items-start gap-3 rounded-lg bg-club/5 p-4 md:mr-6">
            <Shield size={20} strokeWidth={1.75} className="mt-0.5 shrink-0 text-club" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold font-body text-ink">En futuras versiones</p>
              <p className="mt-2 text-sm font-body text-text-secondary">
                Esta sección se ampliará para gestionar superusuarios, roles y permisos de acceso.
              </p>
            </div>
          </div>

          {propia.tieneContrasena && (
            <div className="flex flex-col items-start gap-2 border-t border-line pt-6 md:border-l md:border-t-0 md:pl-6 md:pt-0">
              <h3 className="text-sm font-semibold font-body text-ink">Cambiar contraseña</h3>
              <p className="text-sm font-body text-text-secondary">
                Te enviaremos un enlace a tu correo para que crees una contraseña nueva.
              </p>
              <SecondaryButton
                type="button"
                onClick={pedirEnlaceContrasena}
                disabled={enviandoEnlace || !propia.tieneEmailRecuperacion}
                className="mt-2 inline-flex items-center gap-2 text-sm"
              >
                <Lock size={16} aria-hidden="true" />
                {enviandoEnlace ? 'Enviando…' : 'Cambiar contraseña'}
              </SecondaryButton>
              {!propia.tieneEmailRecuperacion && (
                <p className="text-sm font-body text-text-secondary">Añade un correo a tu cuenta para poder recibir el enlace.</p>
              )}
              {enlaceContrasena && (
                <p role={enlaceContrasena.ok ? 'status' : 'alert'} className={`text-sm font-body ${enlaceContrasena.ok ? 'text-success' : 'text-danger'}`}>
                  {enlaceContrasena.texto}
                </p>
              )}
            </div>
          )}
        </div>

        <EquipoAdministracion
          equipo={equipo}
          seleccionadaId={seleccionadaId}
          onSeleccionar={seleccionar}
          onEditar={setEditando}
          onIrAPersonas={() => router.push('/admin/personas')}
        />

        <div className="mt-6 flex flex-col gap-1 rounded-lg bg-marfil px-3 py-2" aria-live="polite">
          <p className="flex items-center gap-2 text-sm font-body text-text-secondary">
            <Info size={16} strokeWidth={1.75} className="shrink-0" aria-hidden="true" />
            {hayCambios ? (
              <span className="font-medium text-ink">Tienes cambios sin guardar.</span>
            ) : (
              'Los cambios de tus datos se guardarán al hacer clic en "Guardar cambios".'
            )}
          </p>
          {resultado && (
            <p role={resultado.ok ? 'status' : 'alert'} className={`text-sm font-body ${resultado.ok ? 'text-success' : 'text-danger'}`}>
              {resultado.texto}
            </p>
          )}
        </div>
      </section>

      <div className="flex flex-col gap-2 border-t border-line pt-4 sm:flex-row sm:justify-end sm:gap-3 lg:col-span-2 lg:row-start-2">
        <SecondaryButton
          type="button"
          onClick={descartar}
          disabled={!hayCambios || guardando}
          className="inline-flex items-center justify-center gap-2 text-sm"
        >
          <RotateCcw size={16} aria-hidden="true" />
          Descartar cambios
        </SecondaryButton>
        <PrimaryButton
          type="button"
          onClick={guardar}
          disabled={!hayCambios || guardando}
          className="inline-flex items-center justify-center gap-2 text-sm"
        >
          <Save size={16} aria-hidden="true" />
          {guardando ? 'Guardando…' : 'Guardar cambios'}
        </PrimaryButton>
      </div>

      <aside ref={resumenRef} aria-label="Resumen" className="scroll-mt-4 lg:col-start-2 lg:row-start-1">
        <ResumenPersona
          persona={seleccionada ?? propia}
          propia={!seleccionada}
          onVolver={() => setSeleccionadaId(null)}
        />
      </aside>

      {editando && (
        <ModalEditarDatosPersonales
          persona={{
            personaId: editando.personaId,
            tieneCuenta: editando.tieneCuenta,
            nombrePila: editando.nombrePila,
            primerApellido: editando.primerApellido,
            segundoApellido: editando.segundoApellido,
            email: editando.email,
            username: editando.username,
            telefono: editando.telefono,
            email_contacto: editando.emailContacto,
            direccion: editando.direccion,
          }}
          onCerrar={() => setEditando(null)}
          onGuardado={() => {
            setEditando(null)
            router.refresh()
          }}
        />
      )}
    </div>
  )
}

function textoAcceso(persona: PersonaAdministracion): string {
  const usuario = persona.username ? ` (usuario ${persona.username})` : ''
  if (persona.tieneGoogle && persona.tieneContrasena) {
    return `Accedes con tu cuenta de Google o con tu usuario${usuario} y tu contraseña.`
  }
  if (persona.tieneGoogle) return 'Accedes con tu cuenta de Google. No es necesario configurar una contraseña.'
  if (persona.tieneContrasena) return `Accedes con tu usuario${usuario} y tu contraseña.`
  return 'Tu cuenta todavía no tiene ningún método de acceso activo.'
}

function MetodoAcceso({ activo, icono, etiqueta }: { activo: boolean; icono: React.ReactNode; etiqueta: string }) {
  return (
    <li
      aria-label={`${etiqueta}: ${activo ? 'activo' : 'no activo'}`}
      className={`flex h-11 items-center justify-center gap-2 rounded-lg text-sm font-semibold font-body ${
        activo ? 'bg-club text-white' : 'text-text-secondary'
      }`}
    >
      {activo && etiqueta === 'Google' ? (
        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-surface">{icono}</span>
      ) : (
        icono
      )}
      {etiqueta}
    </li>
  )
}

type EquipoAdministracionProps = {
  equipo: PersonaAdministracion[]
  seleccionadaId: string | null
  onSeleccionar: (personaId: string) => void
  onEditar: (persona: PersonaAdministracion) => void
  onIrAPersonas: () => void
}

function EquipoAdministracion({ equipo, seleccionadaId, onSeleccionar, onEditar, onIrAPersonas }: EquipoAdministracionProps) {
  return (
    <div className="mt-6 border-t border-line pt-6">
      <h3 className="font-display text-base font-bold uppercase tracking-wide text-ink">Equipo de administración</h3>
      <p className="mt-1 text-sm font-body text-text-secondary">
        Personas con acceso a la administración del club. Pulsa en una para ver su resumen y lo que puede hacer.
      </p>

      {equipo.length === 0 ? (
        <div className="mt-4">
          <EmptyState
            compacta
            icono={<Users size={32} strokeWidth={1.75} className="text-club" />}
            titulo="Nadie más en administración"
            descripcion="Da de alta secretaría, dirección técnica o material desde Personas."
            primario={{ label: 'Ir a Personas', onClick: onIrAPersonas }}
          />
        </div>
      ) : (
        <ul className="mt-4 divide-y divide-line rounded-lg border border-line">
          {equipo.map((persona) => {
            const activa = persona.personaId === seleccionadaId
            return (
              <li key={persona.personaId} className={`flex items-center gap-2 px-3 py-2 ${activa ? 'bg-club/5' : ''}`}>
                <button
                  type="button"
                  onClick={() => onSeleccionar(persona.personaId)}
                  aria-pressed={activa}
                  className="flex min-w-0 flex-1 flex-col items-start gap-1 rounded-lg py-1 text-left sm:flex-row sm:items-center sm:gap-3"
                >
                  <span className="min-w-0 truncate text-sm font-semibold font-body text-ink">{persona.nombre}</span>
                  <span className="flex flex-wrap gap-1">
                    {persona.roles.map((rol) => (
                      <StatusBadge key={rol} label={rol} tono="neutral" />
                    ))}
                  </span>
                  <span className="min-w-0 truncate text-sm font-body text-text-secondary sm:ml-auto">
                    {persona.tieneCuenta ? persona.email ?? persona.username : 'Sin cuenta'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => onEditar(persona)}
                  className="rounded-lg p-1.5 text-text-secondary hover:bg-marfil hover:text-ink"
                  aria-label={`Editar datos de ${persona.nombre}`}
                  title="Editar datos personales"
                >
                  <Pencil size={16} />
                </button>
                {persona.tieneCuenta && (
                  <BotonRestablecerContrasena
                    personaId={persona.personaId}
                    nombre={persona.nombre}
                    tieneEmailRecuperacion={persona.tieneEmailRecuperacion}
                  />
                )}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

function ResumenPersona({ persona, propia, onVolver }: { persona: PersonaAdministracion; propia: boolean; onVolver: () => void }) {
  const metodo = textoMetodo(persona)
  return (
    <section className="rounded-lg border border-line bg-surface p-4 md:p-6">
      <div className="flex items-start justify-between gap-2">
        <h2 className="font-display text-lg font-bold uppercase tracking-wide text-ink">
          {propia ? 'Resumen del administrador' : 'Resumen del usuario'}
        </h2>
        {!propia && (
          <button type="button" onClick={onVolver} className="text-sm font-body font-medium text-club hover:underline">
            Ver el mío
          </button>
        )}
      </div>

      <div className="mt-5 flex items-center gap-4">
        <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full border border-line bg-marfil">
          <span className="font-display text-xl font-bold text-text-secondary">{iniciales(persona)}</span>
        </div>
        <div className="min-w-0">
          <p className="truncate text-lg font-semibold font-body text-ink">{persona.nombre}</p>
          <p className="text-sm font-body text-text-secondary">{persona.roles.join(' · ')}</p>
        </div>
      </div>

      <dl className="mt-5 divide-y divide-line">
        <DatoResumen Icono={User} etiqueta="Nombre" valor={persona.nombre} />
        <DatoResumen Icono={Mail} etiqueta="Correo electrónico" valor={persona.email ?? 'Sin correo'} />
        <DatoResumen Icono={KeyRound} etiqueta="Método de acceso" valor={metodo} />
      </dl>

      <div className="mt-4">
        <h3 className="text-sm font-semibold font-body text-ink">Privilegios</h3>
        {persona.privilegios.puede.length > 0 ? (
          <ul aria-label="Puede" className="mt-2 flex flex-col gap-1.5">
            {persona.privilegios.puede.map((texto) => (
              <li key={texto} className="flex items-start gap-2 text-sm font-body text-ink">
                <Check size={16} className="mt-0.5 shrink-0 text-success" aria-hidden="true" />
                {texto}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm font-body text-text-secondary">
            {persona.tieneCuenta ? 'Su rol todavía no tiene ningún permiso en la aplicación.' : 'Sin cuenta: no accede a la aplicación.'}
          </p>
        )}
        {persona.privilegios.noPuede.length > 0 && (
          <ul aria-label="No puede" className="mt-3 flex flex-col gap-1.5">
            {persona.privilegios.noPuede.map((texto) => (
              <li key={texto} className="flex items-start gap-2 text-sm font-body text-text-secondary">
                <X size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                {texto}
              </li>
            ))}
          </ul>
        )}
      </div>

      {persona.tieneCuenta && (persona.tieneGoogle || persona.tieneContrasena) && (
        <div className="mt-5 flex items-start gap-3 rounded-lg bg-club/5 p-4">
          <Shield size={20} strokeWidth={1.75} className="mt-0.5 shrink-0 text-club" aria-hidden="true" />
          <div>
            <p className="text-sm font-semibold font-body text-ink">{propia ? 'Tu cuenta está protegida' : 'Cuenta protegida'}</p>
            <p className="mt-2 text-sm font-body text-text-secondary">
              {persona.tieneGoogle
                ? `${propia ? 'Usas' : 'Usa'} autenticación con Google, un acceso seguro y sencillo.`
                : 'La contraseña se guarda cifrada: nadie del club puede verla.'}
            </p>
          </div>
        </div>
      )}
    </section>
  )
}

function DatoResumen({ Icono, etiqueta, valor }: { Icono: typeof User; etiqueta: string; valor: string }) {
  return (
    <div className="flex items-start gap-3 py-3">
      <Icono size={20} strokeWidth={1.75} className="mt-0.5 shrink-0 text-club" aria-hidden="true" />
      <div className="min-w-0">
        <dt className="text-sm font-semibold font-body text-ink">{etiqueta}</dt>
        <dd className="mt-1 break-all text-sm font-body text-text-secondary">{valor}</dd>
      </div>
    </div>
  )
}
