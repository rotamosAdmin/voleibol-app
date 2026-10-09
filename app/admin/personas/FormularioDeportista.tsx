'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import FormField from '@/components/ui/FormField'
import PrimaryButton from '@/components/ui/PrimaryButton'
import ContrasenaTemporalGenerada from './ContrasenaTemporalGenerada'
import SelectorMetodoAutenticacion from './SelectorMetodoAutenticacion'
import type { MetodoAutenticacion } from '@/lib/auth/constantesAuth'
import { EDAD_MINIMA_CUENTA_PROPIA, interpretarFechaNacimiento, puedeTenerCuentaPropia } from '@/lib/fechaNacimiento'

/**
 * Alta de deportista. Feature #579 (art. 7 LOPDGDD): fecha de nacimiento
 * (año o fecha completa) y cuenta opcional — un menor de 14 no puede
 * tenerla, así que la casilla se deshabilita mientras la fecha no demuestre
 * que ya los ha cumplido. El servidor lo vuelve a comprobar.
 *
 * Feature #622: la fecha es opcional (no siempre se conoce: la categoría no
 * la delata). Sin ella aparece "Ha cumplido 14 años", lo único que hace
 * falta saber para la cuenta propia.
 */
export default function FormularioDeportista() {
  const [nombre, setNombre] = useState('')
  const [fechaNacimiento, setFechaNacimiento] = useState('')
  const [mayorDe14, setMayorDe14] = useState(false)
  const [crearCuenta, setCrearCuenta] = useState(false)
  const [metodo, setMetodo] = useState<MetodoAutenticacion>('email')
  const [email, setEmail] = useState('')
  const [username, setUsername] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [exito, setExito] = useState<string | null>(null)
  const [contrasenaTemporal, setContrasenaTemporal] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)
  const router = useRouter()

  const fecha = interpretarFechaNacimiento(fechaNacimiento)
  const sinFecha = !fechaNacimiento.trim()
  const mayorDe14SinFecha = sinFecha && mayorDe14
  const admiteCuenta = !fecha.error && puedeTenerCuentaPropia(fecha.fecha?.fechaISO ?? null, mayorDe14SinFecha)
  const conCuenta = crearCuenta && admiteCuenta

  async function guardar(evento: React.FormEvent) {
    evento.preventDefault()

    if (!nombre.trim()) {
      setError('Completa el nombre.')
      return
    }
    if (fecha.error) {
      setError(fecha.error)
      return
    }

    setError(null)
    setExito(null)
    setContrasenaTemporal(null)
    setGuardando(true)

    const respuesta = await fetch('/api/deportistas', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        nombre: nombre.trim(),
        fechaNacimiento: fechaNacimiento.trim(),
        mayorDe14SinFecha,
        crearCuenta: conCuenta,
        metodo,
        email: email.trim(),
        username: username.trim(),
      }),
    })

    const resultado = await respuesta.json()
    setGuardando(false)

    if (!respuesta.ok) {
      setError(resultado.error ?? 'No se ha podido dar de alta al deportista.')
      return
    }

    setExito(
      !conCuenta
        ? 'Deportista dado de alta sin cuenta.'
        : metodo === 'usuario'
          ? 'Cuenta creada. Hazle llegar esta contraseña temporal por otro medio: tendrá que cambiarla en su primer inicio de sesión.'
          : 'Invitación enviada. Recibirá un email para crear su contraseña.'
    )
    setContrasenaTemporal(resultado.contrasenaTemporal ?? null)
    setNombre('')
    setFechaNacimiento('')
    setMayorDe14(false)
    setCrearCuenta(false)
    setEmail('')
    setUsername('')
    setMetodo('email')
    router.refresh()
  }

  return (
    <form onSubmit={guardar} className="flex flex-col gap-3">
      <FormField label="Nombre" htmlFor="deportista-nombre">
        <input
          id="deportista-nombre"
          value={nombre}
          onChange={(e) => setNombre(e.target.value)}
          placeholder="Ana Ruiz"
          className="h-11 rounded-lg border border-line px-3 text-sm font-body focus:border-club focus:outline-none"
        />
      </FormField>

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
        <SelectorMetodoAutenticacion
          idPrefix="deportista"
          metodo={metodo}
          onCambiarMetodo={setMetodo}
          email={email}
          onCambiarEmail={setEmail}
          username={username}
          onCambiarUsername={setUsername}
        />
      )}

      {error && <p className="text-sm font-body text-danger">{error}</p>}
      {exito && <p className="text-sm font-body text-success">{exito}</p>}
      {contrasenaTemporal && <ContrasenaTemporalGenerada contrasena={contrasenaTemporal} />}

      <PrimaryButton type="submit" disabled={guardando} className="self-end">
        {guardando ? 'Guardando…' : conCuenta ? 'Invitar deportista' : 'Dar de alta'}
      </PrimaryButton>
    </form>
  )
}
