'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import FormField from '@/components/ui/FormField'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import CampoEmailCuenta from './CampoEmailCuenta'
import type { AltaCompletada } from './ModalAltaCompletada'
import CamposNombreApellidos, {
  NOMBRE_APELLIDOS_VACIO,
  cuerpoNombreApellidos,
  faltaNombreApellidos,
} from './CamposNombreApellidos'
import { EDAD_MINIMA_CUENTA_PROPIA, interpretarFechaNacimiento, puedeTenerCuentaPropia } from '@/lib/fechaNacimiento'
import { describirPersonaNombreParecido, type PersonaNombreParecido } from '@/lib/personas/posiblesDuplicados'
import { useZonaClub } from '@/components/ProveedorZonaClub'
import { fechaHoyEnZonaClub } from '@/lib/zonaHoraria'

/**
 * Alta de deportista. Feature #579 (art. 7 LOPDGDD): fecha de nacimiento
 * (año o fecha completa) y cuenta opcional — un menor de 14 no puede
 * tenerla, así que la casilla se deshabilita mientras la fecha no demuestre
 * que ya los ha cumplido. El servidor lo vuelve a comprobar.
 *
 * Feature #622: la fecha es opcional (no siempre se conoce: la categoría no
 * la delata). Sin ella aparece "Ha cumplido 14 años", lo único que hace
 * falta saber para la cuenta propia.
 *
 * Bugfix #668: si ya hay alguien con el nombre y apellidos iguales o casi
 * iguales (erratas), el servidor no crea nada y el formulario pregunta si
 * es la misma persona (se le añade el rol de deportista: una entrenadora
 * que también juega) u otra (homónimo: se crea igualmente).
 *
 * Al terminar el alta ya no se queda abierto con el formulario vacío: avisa
 * con `onAltaCompletada` (usuario, email y contraseña temporal si hay cuenta)
 * y quien lo monta cierra el alta y muestra `ModalAltaCompletada`.
 */
export default function FormularioDeportista({ onAltaCompletada }: { onAltaCompletada: (alta: AltaCompletada) => void }) {
  const zona = useZonaClub()
  const hoy = fechaHoyEnZonaClub(zona).fechaISO
  const [nombre, setNombre] = useState(NOMBRE_APELLIDOS_VACIO)
  const [fechaNacimiento, setFechaNacimiento] = useState('')
  const [mayorDe14, setMayorDe14] = useState(false)
  const [crearCuenta, setCrearCuenta] = useState(false)
  const [email, setEmail] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [posiblesDuplicados, setPosiblesDuplicados] = useState<PersonaNombreParecido[]>([])
  const router = useRouter()

  const fecha = interpretarFechaNacimiento(fechaNacimiento, hoy)
  const sinFecha = !fechaNacimiento.trim()
  const mayorDe14SinFecha = sinFecha && mayorDe14
  const admiteCuenta = !fecha.error && puedeTenerCuentaPropia(fecha.fecha?.fechaISO ?? null, mayorDe14SinFecha, hoy)
  const conCuenta = crearCuenta && admiteCuenta

  function cambiarNombre(valor: typeof nombre) {
    setNombre(valor)
    setPosiblesDuplicados([])
  }

  function completar(alta: AltaCompletada) {
    setPosiblesDuplicados([])
    // refresh-cliente: viene de un `fetch` a un Route Handler; `refresh()` solo funciona dentro de una Server Action
    router.refresh()
    onAltaCompletada(alta)
  }

  async function guardar(evento: React.FormEvent | null, confirmarHomonimo = false) {
    evento?.preventDefault()

    const falta = faltaNombreApellidos(nombre)
    if (falta) {
      setError(falta)
      return
    }
    if (fecha.error) {
      setError(fecha.error)
      return
    }

    setError(null)
    setGuardando(true)

    const respuesta = await fetch('/api/deportistas', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...cuerpoNombreApellidos(nombre),
        fechaNacimiento: fechaNacimiento.trim(),
        mayorDe14SinFecha,
        crearCuenta: conCuenta,
        email: email.trim(),
        confirmarHomonimo,
      }),
    })

    const resultado = await respuesta.json()
    setGuardando(false)

    if (respuesta.status === 409 && resultado.posiblesDuplicados) {
      setPosiblesDuplicados(resultado.posiblesDuplicados)
      return
    }
    if (!respuesta.ok) {
      setError(resultado.error ?? 'No se ha podido dar de alta al deportista.')
      return
    }

    completar({
      nombre: [nombre.nombre, nombre.primerApellido, nombre.segundoApellido].map((p) => p.trim()).filter(Boolean).join(' '),
      username: conCuenta ? (resultado.username ?? null) : null,
      email: conCuenta && email.trim() ? email.trim() : null,
      contrasenaTemporal: resultado.contrasenaTemporal ?? null,
    })
  }

  async function añadirRol(persona: PersonaNombreParecido) {
    setError(null)
    setGuardando(true)
    const respuesta = await fetch('/api/deportistas', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ personaExistenteId: persona.id }),
    })
    const resultado = await respuesta.json()
    setGuardando(false)

    if (!respuesta.ok) {
      setError(resultado.error ?? 'No se ha podido añadir el rol de deportista.')
      return
    }
    completar({
      nombre: persona.nombre,
      username: null,
      email: null,
      contrasenaTemporal: null,
      mensaje: `${persona.nombre} ya es también deportista.`,
    })
  }

  return (
    <form onSubmit={guardar} className="flex flex-col gap-3">
      <CamposNombreApellidos idPrefix="deportista" valor={nombre} onCambiar={cambiarNombre} />

      <FormField
        label="Fecha de nacimiento"
        htmlFor="deportista-fecha-nacimiento"
        helper="Opcional. Año (2012) o fecha completa (01/07/2012). Con solo el año se asume el 31/12."
      >
        <input
          id="deportista-fecha-nacimiento"
          value={fechaNacimiento}
          onChange={(e) => setFechaNacimiento(e.target.value)}
          placeholder="2012"
          inputMode="numeric"
          className="h-11 rounded-lg border border-line px-3 text-sm font-body focus:border-club focus:outline-none"
        />
      </FormField>

      {sinFecha && (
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

      <div className="flex flex-col gap-1">
        <label className="flex items-center gap-2 text-sm font-body text-ink">
          <input
            type="checkbox"
            checked={conCuenta}
            disabled={!admiteCuenta}
            onChange={(e) => setCrearCuenta(e.target.checked)}
            className="rounded border-line"
          />
          Crear cuenta de acceso
        </label>
        {fecha.fecha && !admiteCuenta && (
          <p className="text-sm font-body text-text-secondary">
            Menor de {EDAD_MINIMA_CUENTA_PROPIA} años: no puede tener cuenta propia.
          </p>
        )}
        {sinFecha && !admiteCuenta && (
          <p className="text-sm font-body text-text-secondary">
            Sin fecha de nacimiento, solo puede tener cuenta si ha cumplido {EDAD_MINIMA_CUENTA_PROPIA} años.
          </p>
        )}
      </div>

      {conCuenta && (
        <CampoEmailCuenta idPrefix="deportista" email={email} onCambiarEmail={setEmail} />
      )}

      {error && <p className="text-sm font-body text-danger">{error}</p>}

      {posiblesDuplicados.length > 0 ? (
        <div className="flex flex-col gap-3 rounded-lg border border-line bg-marfil p-3">
          <p className="text-sm font-body text-ink">
            Ya existe una persona con un nombre igual o muy parecido. ¿Es la misma?
          </p>
          {posiblesDuplicados.map((persona) => (
            <div key={persona.id} className="flex flex-col gap-2">
              <p className="text-sm font-body text-text-secondary">{describirPersonaNombreParecido(persona)}</p>
              {persona.roles.includes('deportista') ? (
                <p className="text-sm font-body text-text-secondary">Ya es deportista.</p>
              ) : (
                <SecondaryButton type="button" disabled={guardando} onClick={() => añadirRol(persona)} className="self-start">
                  Es la misma persona: añadir rol de deportista
                </SecondaryButton>
              )}
            </div>
          ))}
          <PrimaryButton type="button" disabled={guardando} onClick={() => guardar(null, true)} className="self-end">
            {guardando ? 'Guardando…' : 'Es otra persona: crear igualmente'}
          </PrimaryButton>
        </div>
      ) : (
        <PrimaryButton type="submit" disabled={guardando} className="self-end">
          {guardando ? 'Guardando…' : conCuenta ? 'Invitar deportista' : 'Dar de alta'}
        </PrimaryButton>
      )}
    </form>
  )
}
