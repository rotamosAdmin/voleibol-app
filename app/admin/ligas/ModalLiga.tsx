'use client'

import { useEffect, useRef, useState } from 'react'
import Modal from '@/components/ui/Modal'
import FormField from '@/components/ui/FormField'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import { motivoImagenNoValida } from '@/lib/formatoImagenClub'
import { reducirImagenClub } from '@/lib/reducirImagenClub'
import { LONGITUD_MAXIMA_NOMBRE_LIGA, validarNombreLiga } from '@/lib/ligas/reglasLiga'
import type { Liga } from '@/lib/ligas/ligasDeClub'
import BloqueImagenClub from '../ajustes/identidad/BloqueImagenClub'
import { guardarLiga } from './actions'

const CLASE_CAMPO =
  'h-11 w-full rounded-lg border bg-surface px-3 text-sm font-body text-ink focus:border-club focus:outline-none'

type Errores = { nombre?: string; logo?: string }

/**
 * Alta y edición de una liga (feature #828): nombre y logotipo, en un `Modal`
 * como el de patrocinadores. El logotipo reutiliza `BloqueImagenClub`
 * (reducido en el navegador, validado y subido al bucket `club` en el
 * servidor); es obligatorio al crear y se conserva al editar sin archivo nuevo.
 */
export default function ModalLiga({
  liga,
  onGuardado,
  onCerrar,
}: {
  /** `null`: alta. */
  liga: Liga | null
  onGuardado: (mensaje: string) => void
  onCerrar: () => void
}) {
  const [nombre, setNombre] = useState(liga?.nombre ?? '')
  const [errores, setErrores] = useState<Errores>({})
  const [logo, setLogo] = useState<{ blob: Blob; vistaPrevia: string } | null>(null)
  const [procesandoLogo, setProcesandoLogo] = useState(false)
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Vista previa local (`blob:`) viva, para liberarla al sustituirla o cerrar.
  const vistaLocal = useRef<string | null>(null)
  useEffect(() => () => {
    if (vistaLocal.current) URL.revokeObjectURL(vistaLocal.current)
  }, [])

  async function elegirLogo(archivo: File) {
    setError(null)
    const motivo = motivoImagenNoValida(archivo)
    if (motivo) {
      setErrores((anteriores) => ({ ...anteriores, logo: motivo }))
      return
    }
    setErrores(({ logo: _logo, ...resto }) => resto)
    setProcesandoLogo(true)
    const reducida = await reducirImagenClub(archivo, 'liga')
    setProcesandoLogo(false)
    if (!reducida.ok) {
      setErrores((anteriores) => ({ ...anteriores, logo: reducida.error }))
      return
    }
    if (vistaLocal.current) URL.revokeObjectURL(vistaLocal.current)
    const url = URL.createObjectURL(reducida.imagen)
    vistaLocal.current = url
    setLogo({ blob: reducida.imagen, vistaPrevia: url })
  }

  async function guardar(evento: React.FormEvent) {
    evento.preventDefault()
    if (guardando) return
    setError(null)
    const validacion = validarNombreLiga(nombre)
    const sinLogo = !liga && !logo
    if (!validacion.ok || sinLogo) {
      setErrores({
        ...(validacion.ok ? {} : { nombre: validacion.error }),
        ...(sinLogo ? { logo: 'El logotipo es obligatorio.' } : {}),
      })
      return
    }
    setGuardando(true)
    const formData = new FormData()
    formData.set('nombre', validacion.nombre)
    if (logo) formData.set('logo', logo.blob, 'logo.png')
    try {
      const respuesta = await guardarLiga(liga?.id ?? null, formData)
      if (respuesta.ok) {
        onGuardado(liga ? 'Liga actualizada.' : 'Liga creada.')
        return
      }
      setError(respuesta.error)
      if (respuesta.errores) setErrores({ nombre: respuesta.errores.nombre, logo: respuesta.errores.logo })
    } catch {
      setError('No se han podido guardar los cambios. Comprueba la conexión e inténtalo de nuevo.')
    } finally {
      setGuardando(false)
    }
  }

  return (
    <Modal titulo={liga ? 'Editar liga' : 'Nueva liga'} onCerrar={() => !guardando && onCerrar()} ancho="md" conCerrar>
      <form onSubmit={guardar} noValidate className="flex flex-col gap-6">
        <p className="text-sm font-body text-text-secondary">Los campos con * son obligatorios.</p>
        <BloqueImagenClub
          tipo="liga"
          vistaPrevia={logo?.vistaPrevia ?? liga?.logoUrl ?? null}
          pendiente={logo !== null}
          procesando={procesandoLogo}
          error={errores.logo ?? null}
          onElegir={elegirLogo}
          obligatorio
        />
        <FormField label="Nombre *" htmlFor="liga-nombre" error={errores.nombre}>
          <input
            id="liga-nombre"
            type="text"
            value={nombre}
            maxLength={LONGITUD_MAXIMA_NOMBRE_LIGA}
            required
            aria-invalid={!!errores.nombre}
            onChange={(e) => {
              setNombre(e.target.value)
              if (errores.nombre) setErrores(({ nombre: _nombre, ...resto }) => resto)
            }}
            className={`${CLASE_CAMPO} ${errores.nombre ? 'border-danger' : 'border-line'}`}
          />
        </FormField>
        {error && (
          <p role="alert" className="text-sm font-body text-danger">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <SecondaryButton type="button" onClick={onCerrar} disabled={guardando}>
            Cancelar
          </SecondaryButton>
          <PrimaryButton type="submit" disabled={guardando || procesandoLogo}>
            {guardando ? 'Guardando…' : 'Guardar'}
          </PrimaryButton>
        </div>
      </form>
    </Modal>
  )
}
