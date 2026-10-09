'use client'

import { useState } from 'react'
import Modal from '@/components/ui/Modal'
import FormField from '@/components/ui/FormField'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import {
  CAMPOS_OBLIGATORIOS,
  LONGITUD_MAXIMA,
  LONGITUD_MAXIMA_ENLACE_RED,
  validarIdentidadClub,
  type CampoIdentidadClub,
  type DatosIdentidadClub,
} from '@/lib/identidadClub'

const CLASE_CAMPO =
  'h-11 w-full rounded-lg border bg-surface px-3 text-sm font-body text-ink focus:border-club focus:outline-none'

type Definicion = {
  campo: CampoIdentidadClub
  etiqueta: string
  tipo?: 'text' | 'email' | 'tel' | 'date' | 'url'
  ayuda?: string
  autoComplete?: string
}

const SECCIONES: { titulo: string; campos: Definicion[] }[] = [
  {
    titulo: 'Nombre',
    campos: [
      { campo: 'nombre', etiqueta: 'Nombre oficial', autoComplete: 'organization' },
      {
        campo: 'nombreCorto',
        etiqueta: 'Nombre corto',
        ayuda: 'Se muestra en grande en la cabecera y en el login; el resto del nombre oficial, encima en pequeño.',
      },
      { campo: 'subtitulo', etiqueta: 'Subtítulo', ayuda: 'Por ejemplo, "Club de Voleibol".' },
    ],
  },
  {
    titulo: 'Contacto',
    campos: [
      { campo: 'ciudad', etiqueta: 'Ciudad', ayuda: 'Por ejemplo, "Collado Villalba, Madrid".' },
      { campo: 'emailContacto', etiqueta: 'Email de contacto', tipo: 'email', autoComplete: 'email' },
      { campo: 'telefono', etiqueta: 'Teléfono', tipo: 'tel', autoComplete: 'tel' },
      { campo: 'web', etiqueta: 'Web', tipo: 'url', ayuda: 'Por ejemplo, www.miclub.es' },
    ],
  },
  {
    titulo: 'Datos de registro',
    campos: [
      { campo: 'cif', etiqueta: 'CIF' },
      { campo: 'numeroRegistro', etiqueta: 'Nº de registro' },
      { campo: 'fechaConstitucion', etiqueta: 'Fecha de constitución', tipo: 'date' },
    ],
  },
  {
    titulo: 'Redes sociales',
    campos: [
      { campo: 'redInstagram', etiqueta: 'Instagram', ayuda: 'Usuario o enlace al perfil.' },
      { campo: 'redX', etiqueta: 'X', ayuda: 'Usuario o enlace al perfil.' },
      { campo: 'redFacebook', etiqueta: 'Facebook', ayuda: 'Usuario o enlace a la página.' },
      { campo: 'redYoutube', etiqueta: 'YouTube', ayuda: 'Usuario o enlace al canal.' },
    ],
  },
]

type Borrador = Record<CampoIdentidadClub, string>
type Errores = Partial<Record<CampoIdentidadClub, string>>

/** Errores sin el de ese campo (se quita al corregirlo). */
function sinCampo(errores: Errores, campo: CampoIdentidadClub): Errores {
  const resto = { ...errores }
  delete resto[campo]
  return resto
}

function aBorrador(datos: DatosIdentidadClub): Borrador {
  return Object.fromEntries(Object.entries(datos).map(([campo, valor]) => [campo, valor ?? ''])) as Borrador
}

type ModalDatosClubProps = {
  datos: DatosIdentidadClub
  /** Errores que ha devuelto el servidor al guardar, para mostrarlos junto a su campo. */
  erroresIniciales?: Partial<Record<CampoIdentidadClub, string>>
  onAplicar: (datos: DatosIdentidadClub) => void
  onCerrar: () => void
}

/**
 * Edición de los datos del club de Ajustes › Identidad (feature #672): el
 * botón "Editar" que pide la issue, en un `Modal` y no inline (mismo patrón
 * que `MensajeEntrenadorEditable`). "Aplicar" solo cambia la pestaña,
 * normalizado (web con https://, email en minúsculas, redes como usuario);
 * se persiste con "Guardar cambios".
 */
export default function ModalDatosClub({ datos, erroresIniciales, onAplicar, onCerrar }: ModalDatosClubProps) {
  const [borrador, setBorrador] = useState<Borrador>(() => aBorrador(datos))
  const [errores, setErrores] = useState<Partial<Record<CampoIdentidadClub, string>>>(erroresIniciales ?? {})

  function aplicar(evento: React.FormEvent) {
    evento.preventDefault()
    const resultado = validarIdentidadClub(borrador)
    if (!resultado.ok) {
      setErrores(resultado.errores)
      return
    }
    onAplicar(resultado.datos)
  }

  function campo({ campo, etiqueta, tipo = 'text', ayuda, autoComplete }: Definicion) {
    const id = `club-${campo}`
    const obligatorio = CAMPOS_OBLIGATORIOS.includes(campo)
    const error = errores[campo]
    const maximo =
      campo === 'fechaConstitucion' ? undefined : campo.startsWith('red') ? LONGITUD_MAXIMA_ENLACE_RED : LONGITUD_MAXIMA[campo]
    return (
      <FormField key={campo} label={obligatorio ? `${etiqueta} *` : etiqueta} htmlFor={id} error={error} helper={ayuda}>
        <input
          id={id}
          type={tipo}
          value={borrador[campo]}
          maxLength={maximo}
          required={obligatorio}
          autoComplete={autoComplete}
          aria-invalid={!!error}
          onChange={(e) => {
            setBorrador((anterior) => ({ ...anterior, [campo]: e.target.value }))
            if (error) setErrores((anteriores) => sinCampo(anteriores, campo))
          }}
          className={`${CLASE_CAMPO} ${error ? 'border-danger' : 'border-line'}`}
        />
      </FormField>
    )
  }

  const errorDescripcion = errores.descripcion

  return (
    <Modal titulo="Datos del club" onCerrar={onCerrar} ancho="lg">
      <form onSubmit={aplicar} noValidate className="flex flex-col gap-6">
        <p className="text-sm font-body text-text-secondary">Los campos con * son obligatorios.</p>
        {SECCIONES.map((seccion) => (
          <fieldset key={seccion.titulo} className="flex flex-col gap-4">
            <legend className="mb-3 font-display text-sm font-bold uppercase tracking-wide text-club">
              {seccion.titulo}
            </legend>
            {seccion.campos.map(campo)}
            {seccion.titulo === 'Contacto' && (
              <FormField
                label="Descripción"
                htmlFor="club-descripcion"
                error={errorDescripcion}
                helper={`${borrador.descripcion.length}/${LONGITUD_MAXIMA.descripcion}`}
              >
                <textarea
                  id="club-descripcion"
                  rows={4}
                  value={borrador.descripcion}
                  maxLength={LONGITUD_MAXIMA.descripcion}
                  aria-invalid={!!errorDescripcion}
                  onChange={(e) => {
                    setBorrador((anterior) => ({ ...anterior, descripcion: e.target.value }))
                    if (errorDescripcion) setErrores((anteriores) => sinCampo(anteriores, 'descripcion'))
                  }}
                  className={`w-full rounded-lg border bg-surface px-3 py-2 text-sm font-body text-ink focus:border-club focus:outline-none ${
                    errorDescripcion ? 'border-danger' : 'border-line'
                  }`}
                />
              </FormField>
            )}
          </fieldset>
        ))}
        <div className="flex justify-end gap-2">
          <SecondaryButton type="button" onClick={onCerrar}>
            Cancelar
          </SecondaryButton>
          <PrimaryButton type="submit">Aplicar</PrimaryButton>
        </div>
      </form>
    </Modal>
  )
}
