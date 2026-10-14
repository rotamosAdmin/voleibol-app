'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { faltaNombreApellidos, type ValorNombreApellidos } from '@/app/admin/personas/CamposNombreApellidos'
import { useAvisoCambiosSinGuardar } from '@/lib/useAvisoCambiosSinGuardar'
import { enviarEnlaceCambioContrasena, guardarDatosCuentaPropia } from '@/lib/actions/cuentaPropia'
import type { CuentaPropia } from '@/lib/cuentaPropia'

export type Mensaje = { ok: boolean; texto: string }

function nombreDe(cuenta: CuentaPropia): ValorNombreApellidos {
  return { nombre: cuenta.nombrePila, primerApellido: cuenta.primerApellido, segundoApellido: cuenta.segundoApellido ?? '' }
}

const mismoNombre = (a: ValorNombreApellidos, b: ValorNombreApellidos) =>
  a.nombre.trim() === b.nombre.trim() &&
  a.primerApellido.trim() === b.primerApellido.trim() &&
  a.segundoApellido.trim() === b.segundoApellido.trim()

/**
 * Estado y acciones de la cuenta propia, compartidos por "Mi cuenta"
 * (feature #723) y Ajustes › Administrador (feature #675): nombre y
 * apellidos, correo con cambio verificado, "Descartar"/"Guardar cambios",
 * aviso al salir con cambios sin guardar y el enlace de "Cambiar
 * contraseña". Siempre la cuenta de la sesión: las acciones no reciben
 * ningún identificador.
 */
export function useCuentaPropia(cuenta: CuentaPropia, avisoSalir: string) {
  const router = useRouter()
  const [guardado, setGuardado] = useState({ nombre: nombreDe(cuenta), email: cuenta.email ?? '' })
  const [nombre, setNombreEstado] = useState(guardado.nombre)
  const [email, setEmailEstado] = useState(guardado.email)
  const [emailPendiente, setEmailPendiente] = useState(cuenta.emailPendiente)
  const [errorEmail, setErrorEmail] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [resultado, setResultado] = useState<Mensaje | null>(null)
  const [enlaceContrasena, setEnlaceContrasena] = useState<Mensaje | null>(null)
  const [enviandoEnlace, setEnviandoEnlace] = useState(false)

  const hayCambios = !mismoNombre(nombre, guardado.nombre) || email.trim() !== guardado.email
  useAvisoCambiosSinGuardar(hayCambios, avisoSalir)

  function setNombre(valor: ValorNombreApellidos) {
    setNombreEstado(valor)
    setResultado(null)
  }

  function setEmail(valor: string) {
    setEmailEstado(valor)
    setErrorEmail(null)
    setResultado(null)
  }

  function descartar() {
    setNombreEstado(guardado.nombre)
    setEmailEstado(guardado.email)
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
      const respuesta = await guardarDatosCuentaPropia({ ...nombre, email })
      if (respuesta.ok) {
        setGuardado({ nombre, email: guardado.email })
        setEmailEstado(guardado.email)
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

  return {
    nombre,
    setNombre,
    email,
    setEmail,
    emailPendiente,
    errorEmail,
    hayCambios,
    guardando,
    resultado,
    descartar,
    guardar,
    enlaceContrasena,
    enviandoEnlace,
    pedirEnlaceContrasena,
  }
}

export type EstadoCuentaPropia = ReturnType<typeof useCuentaPropia>
