'use client'

import { useEffect, useRef, useState } from 'react'
import Modal from '@/components/ui/Modal'
import FormField from '@/components/ui/FormField'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import { motivoImagenNoValida } from '@/lib/formatoImagenClub'
import { reducirImagenClub } from '@/lib/reducirImagenClub'
import {
  CAMPOS_OBLIGATORIOS_PATROCINADOR,
  ETIQUETA_CAMPO_PATROCINADOR,
  LONGITUD_MAXIMA_PATROCINADOR,
  OPCIONES_ACCION_CONTACTO,
  OPCIONES_DESTINO_LOGO,
  validarPatrocinador,
  type CampoPatrocinador,
  type CampoTextoPatrocinador,
  type Patrocinador,
} from '@/lib/patrocinadores'
import BloqueImagenClub from '../identidad/BloqueImagenClub'
import { guardarPatrocinador } from './actions'

const CLASE_CAMPO =
  'h-11 w-full rounded-lg border bg-surface px-3 text-sm font-body text-ink focus:border-club focus:outline-none'

type Definicion = { campo: CampoTextoPatrocinador; tipo?: 'text' | 'email' | 'tel' | 'url'; ayuda?: string; autoComplete?: string }

const SECCIONES: { titulo: string; campos: Definicion[] }[] = [
  {
    titulo: 'Patrocinador',
    campos: [
      { campo: 'nombre', autoComplete: 'organization' },
      { campo: 'descripcion', ayuda: 'Por ejemplo, "Material deportivo y equipamiento".' },
      { campo: 'web', tipo: 'url', ayuda: 'Por ejemplo, www.patrocinador.es' },
    ],
  },
  {
    titulo: 'Contacto',
    campos: [
      { campo: 'direccion', ayuda: 'Por ejemplo, "C/ Deporte, 12 - Collado Villalba".' },
      { campo: 'personaContacto', autoComplete: 'name' },
      { campo: 'email', tipo: 'email', autoComplete: 'email' },
      { campo: 'telefono', tipo: 'tel', autoComplete: 'tel' },
    ],
  },
]

type Borrador = Record<CampoTextoPatrocinador, string> & Pick<Patrocinador, 'destinoLogo' | 'accionContacto'>
type Errores = Partial<Record<CampoPatrocinador | 'logo', string>>

function aBorrador(patrocinador: Patrocinador | null): Borrador {
  return {
    nombre: patrocinador?.nombre ?? '',
    descripcion: patrocinador?.descripcion ?? '',
    web: patrocinador?.web ?? '',
    direccion: patrocinador?.direccion ?? '',
    personaContacto: patrocinador?.personaContacto ?? '',
    email: patrocinador?.email ?? '',
    telefono: patrocinador?.telefono ?? '',
    destinoLogo: patrocinador?.destinoLogo ?? 'web',
    accionContacto: patrocinador?.accionContacto ?? 'web',
  }
}

type ModalPatrocinadorProps = {
  /** `null`: alta («Añadir patrocinador»). */
  patrocinador: Patrocinador | null
  onGuardado: (patrocinadores: Patrocinador[], mensaje: string) => void
  onCerrar: () => void
}

/**
 * Alta y edición de un patrocinador (feature #812): el lápiz y «Añadir
 * patrocinador» de Ajustes › Patrocinadores, en un `Modal` como los datos
 * del club (`ModalDatosClub`). Guarda directamente, sin "Guardar cambios"
 * de pestaña. El logotipo reutiliza `BloqueImagenClub` (reducido en el
 * navegador, validado y subido al bucket `club` en el servidor).
 */
export default function ModalPatrocinador({ patrocinador, onGuardado, onCerrar }: ModalPatrocinadorProps) {
  const [borrador, setBorrador] = useState<Borrador>(() => aBorrador(patrocinador))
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

  function quitarError(campo: keyof Errores) {
    setErrores((anteriores) => {
      const resto = { ...anteriores }
      delete resto[campo]
      return resto
    })
  }

  async function elegirLogo(archivo: File) {
    setError(null)
    const motivo = motivoImagenNoValida(archivo)
    if (motivo) {
      setErrores((anteriores) => ({ ...anteriores, logo: motivo }))
      return
    }
    quitarError('logo')
    setProcesandoLogo(true)
    const reducida = await reducirImagenClub(archivo, 'patrocinador')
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
    const validacion = validarPatrocinador(borrador)
    const sinLogo = !patrocinador && !logo
    if (!validacion.ok || sinLogo) {
      setErrores({ ...(validacion.ok ? {} : validacion.errores), ...(sinLogo ? { logo: 'El logotipo es obligatorio.' } : {}) })
      return
    }
    setGuardando(true)
    const formData = new FormData()
    formData.set('datos', JSON.stringify(validacion.datos))
    if (logo) formData.set('logo', logo.blob, 'logo.png')
    try {
      const respuesta = await guardarPatrocinador(patrocinador?.id ?? null, formData)
      if (respuesta.ok) {
        onGuardado(respuesta.patrocinadores, patrocinador ? 'Patrocinador actualizado.' : 'Patrocinador añadido.')
        return
      }
      setError(respuesta.error)
      if (respuesta.errores) setErrores(respuesta.errores)
    } catch {
      setError('No se han podido guardar los cambios. Comprueba la conexión e inténtalo de nuevo.')
    } finally {
      setGuardando(false)
    }
  }

  function campo({ campo, tipo = 'text', ayuda, autoComplete }: Definicion) {
    const id = `patrocinador-${campo}`
    const obligatorio = CAMPOS_OBLIGATORIOS_PATROCINADOR.includes(campo)
    const etiqueta = ETIQUETA_CAMPO_PATROCINADOR[campo]
    const errorCampo = errores[campo]
    return (
      <FormField
        key={campo}
        label={obligatorio ? `${etiqueta} *` : `${etiqueta} (opcional)`}
        htmlFor={id}
        error={errorCampo}
        helper={ayuda}
      >
        <input
          id={id}
          type={tipo}
          value={borrador[campo]}
          maxLength={LONGITUD_MAXIMA_PATROCINADOR[campo]}
          required={obligatorio}
          autoComplete={autoComplete}
          aria-invalid={!!errorCampo}
          onChange={(e) => {
            setBorrador((anterior) => ({ ...anterior, [campo]: e.target.value }))
            if (errorCampo) quitarError(campo)
          }}
          className={`${CLASE_CAMPO} ${errorCampo ? 'border-danger' : 'border-line'}`}
        />
      </FormField>
    )
  }

  function selector<C extends 'destinoLogo' | 'accionContacto'>(
    nombre: C,
    opciones: { valor: Borrador[C]; etiqueta: string }[],
    ayuda: string
  ) {
    const id = `patrocinador-${nombre}`
    const errorCampo = errores[nombre]
    return (
      <FormField label={`${ETIQUETA_CAMPO_PATROCINADOR[nombre]} *`} htmlFor={id} error={errorCampo} helper={ayuda}>
        <select
          id={id}
          value={borrador[nombre]}
          aria-invalid={!!errorCampo}
          onChange={(e) => {
            setBorrador((anterior) => ({ ...anterior, [nombre]: e.target.value }))
            if (errorCampo) quitarError(nombre)
          }}
          className={`${CLASE_CAMPO} ${errorCampo ? 'border-danger' : 'border-line'}`}
        >
          {opciones.map((opcion) => (
            <option key={opcion.valor} value={opcion.valor}>
              {opcion.etiqueta}
            </option>
          ))}
        </select>
      </FormField>
    )
  }

  return (
    <Modal titulo={patrocinador ? 'Editar patrocinador' : 'Añadir patrocinador'} onCerrar={() => !guardando && onCerrar()} ancho="lg" conCerrar>
      <form onSubmit={guardar} noValidate className="flex flex-col gap-6">
        <p className="text-sm font-body text-text-secondary">Los campos con * son obligatorios.</p>
        <BloqueImagenClub
          tipo="patrocinador"
          vistaPrevia={logo?.vistaPrevia ?? patrocinador?.logoUrl ?? null}
          pendiente={logo !== null}
          procesando={procesandoLogo}
          error={errores.logo ?? null}
          onElegir={elegirLogo}
          obligatorio
        />
        {SECCIONES.map((seccion) => (
          <fieldset key={seccion.titulo} className="flex flex-col gap-4">
            <legend className="mb-3 font-display text-sm font-bold uppercase tracking-wide text-club">{seccion.titulo}</legend>
            {seccion.campos.map(campo)}
          </fieldset>
        ))}
        <fieldset className="flex flex-col gap-4">
          <legend className="mb-3 font-display text-sm font-bold uppercase tracking-wide text-club">Enlaces</legend>
          {selector('destinoLogo', OPCIONES_DESTINO_LOGO, 'Qué ocurre al pulsar el logotipo del patrocinador.')}
          {selector('accionContacto', OPCIONES_ACCION_CONTACTO, 'Qué abre el enlace de contacto del patrocinador.')}
        </fieldset>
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
