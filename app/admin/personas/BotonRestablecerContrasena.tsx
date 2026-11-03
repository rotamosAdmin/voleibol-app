'use client'

import { useState } from 'react'
import { KeyRound } from 'lucide-react'
import ModalContrasenaTemporal from './ModalContrasenaTemporal'
import BotonQuitarSegundoFactor from './BotonQuitarSegundoFactor'
import { enviarEnlaceRestablecerContrasenaPersona, generarContrasenaTemporalPersona } from './cuentaPersonaActions'

type BotonRestablecerContrasenaProps = {
  personaId: string
  nombre: string
  /** Hay algún email al que enviar el enlace (propio, de contacto o de los tutores). */
  tieneEmailRecuperacion: boolean
  /** En la cabecera de una ficha (`PersonHeader`): botón cuadrado con borde, como el de "Más opciones". */
  enCabecera?: boolean
  /** La cuenta tiene la verificación en dos pasos activa: al lado va «Quitar verificación en dos pasos» (techdebt #1056). */
  tieneSegundoFactor?: boolean
}

/**
 * Llave de "Restablecer contraseña" de una cuenta activa (feature #646), en
 * la lista de Admin › Personas, en las fichas de entrenador y deportista y
 * en cada tutor de la ficha de familia. Con email de destino envía el
 * enlace de recuperación; sin él, abre `ModalContrasenaTemporal`. Con la
 * verificación en dos pasos activa, la acompaña `BotonQuitarSegundoFactor`.
 */
export default function BotonRestablecerContrasena({
  personaId,
  nombre,
  tieneEmailRecuperacion,
  enCabecera = false,
  tieneSegundoFactor = false,
}: BotonRestablecerContrasenaProps) {
  const [enviando, setEnviando] = useState(false)
  const [aviso, setAviso] = useState<string | null>(null)
  const [modalAbierto, setModalAbierto] = useState(false)

  async function alPulsar() {
    if (!tieneEmailRecuperacion) {
      setModalAbierto(true)
      return
    }
    setEnviando(true)
    const resultado = await enviarEnlaceRestablecerContrasenaPersona(personaId)
    setEnviando(false)
    setAviso(resultado.ok ? 'Enlace enviado' : resultado.error)
    setTimeout(() => setAviso(null), 4000)
  }

  const titulo = aviso ?? (tieneEmailRecuperacion ? 'Restablecer contraseña' : 'Generar contraseña temporal')
  const claseBoton = enCabecera
    ? 'flex h-9 w-9 items-center justify-center rounded-lg border border-line text-text-secondary hover:bg-marfil hover:text-ink disabled:opacity-50'
    : 'rounded-lg p-1.5 text-text-secondary hover:bg-marfil hover:text-ink disabled:opacity-50'

  return (
    <>
      <button type="button" disabled={enviando} onClick={alPulsar} className={claseBoton} aria-label={titulo} title={titulo}>
        <KeyRound size={16} />
      </button>
      {tieneSegundoFactor && <BotonQuitarSegundoFactor personaId={personaId} nombre={nombre} className={claseBoton} />}
      {modalAbierto && (
        <ModalContrasenaTemporal
          nombre={nombre}
          generar={() => generarContrasenaTemporalPersona(personaId)}
          onCerrar={() => setModalAbierto(false)}
        />
      )}
    </>
  )
}
