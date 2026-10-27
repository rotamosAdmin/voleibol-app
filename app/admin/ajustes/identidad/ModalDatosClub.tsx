'use client'

import { useState } from 'react'
import { Info } from 'lucide-react'
import Modal from '@/components/ui/Modal'
import FormField from '@/components/ui/FormField'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import {
  CAMPOS_OBLIGATORIOS,
  ETIQUETA_CAMPO_IDENTIDAD,
  LONGITUD_MAXIMA,
  LONGITUD_MAXIMA_ENLACE_RED,
  validarIdentidadClub,
  type CampoIdentidadClub,
  type DatosIdentidadClub,
} from '@/lib/identidadClub'
import { avisoNombreCortoNoEncaja } from '@/lib/partirNombreClub'
import { useZonaClub } from '@/components/ProveedorZonaClub'
import { fechaHoyEnZonaClub } from '@/lib/zonaHoraria'
import { CampoTexto } from '@/components/ui/Campo'

type Definicion = {
  campo: CampoIdentidadClub
  tipo?: 'text' | 'email' | 'tel' | 'date' | 'url'
  ayuda?: string
  autoComplete?: string
}

const SECCIONES: { titulo: string; campos: Definicion[] }[] = [
  {
    titulo: 'Nombre',
    campos: [
      { campo: 'nombre', autoComplete: 'organization' },
      {
        campo: 'nombreCorto',
        ayuda: 'Se muestra en grande en la cabecera y en el login; el resto del nombre oficial, encima en pequeño.',
      },
      {
        campo: 'nombreApp',
        ayuda: 'Cómo se llama la app al instalarla en el móvil. Si lo dejas vacío, se usa el nombre corto.',
      },
      { campo: 'subtitulo', ayuda: 'Por ejemplo, "Club de Voleibol".' },
    ],
  },
  {
    titulo: 'Contacto',
    campos: [
      { campo: 'ciudad', ayuda: 'Por ejemplo, "Collado Villalba, Madrid".' },
      { campo: 'emailContacto', tipo: 'email', autoComplete: 'email' },
      { campo: 'telefono', tipo: 'tel', autoComplete: 'tel' },
      { campo: 'web', tipo: 'url', ayuda: 'Por ejemplo, www.miclub.es' },
    ],
  },
  {
    titulo: 'Datos de registro',
    campos: [
      { campo: 'cif' },
      { campo: 'numeroRegistro' },
      { campo: 'fechaConstitucion', tipo: 'date' },
    ],
  },
  {
    titulo: 'Redes sociales',
    campos: [
      { campo: 'redInstagram', ayuda: 'Usuario o enlace al perfil.' },
      { campo: 'redX', ayuda: 'Usuario o enlace al perfil.' },
      { campo: 'redFacebook', ayuda: 'Usuario o enlace a la página.' },
      { campo: 'redYoutube', ayuda: 'Usuario o enlace al canal.' },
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
  const zona = useZonaClub()
  const [borrador, setBorrador] = useState<Borrador>(() => aBorrador(datos))
  const [errores, setErrores] = useState<Partial<Record<CampoIdentidadClub, string>>>(erroresIniciales ?? {})

  function aplicar(evento: React.FormEvent) {
    evento.preventDefault()
    const resultado = validarIdentidadClub(borrador, fechaHoyEnZonaClub(zona).fechaISO)
    if (!resultado.ok) {
      setErrores(resultado.errores)
      return
    }
    onAplicar(resultado.datos)
  }

  function campo({ campo, tipo = 'text', ayuda, autoComplete }: Definicion) {
    const etiqueta = ETIQUETA_CAMPO_IDENTIDAD[campo]
    const id = `club-${campo}`
    const obligatorio = CAMPOS_OBLIGATORIOS.includes(campo)
    const error = errores[campo]
    const maximo =
      campo === 'fechaConstitucion' ? undefined : campo.startsWith('red') ? LONGITUD_MAXIMA_ENLACE_RED : LONGITUD_MAXIMA[campo]
    return (
      <FormField key={campo} label={obligatorio ? `${etiqueta} *` : etiqueta} htmlFor={id} error={error} helper={ayuda}>
        <CampoTexto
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
          }} invalido={error}
        />
      </FormField>
    )
  }

  const errorDescripcion = errores.descripcion
  // Issue #725: aviso en vivo, no error — se puede aplicar igual.
  const avisoNombre = avisoNombreCortoNoEncaja(borrador.nombre, borrador.nombreCorto)

  return (
    <Modal titulo="Datos del club" onCerrar={onCerrar} ancho="lg" conCerrar>
      <form onSubmit={aplicar} noValidate className="flex flex-col gap-6">
        <p className="text-sm font-body text-text-secondary">Los campos con * son obligatorios.</p>
        {SECCIONES.map((seccion) => (
          <fieldset key={seccion.titulo} className="flex flex-col gap-4">
            <legend className="mb-3 font-display text-sm font-bold uppercase tracking-wide text-club">
              {seccion.titulo}
            </legend>
            {seccion.campos.map(campo)}
            {seccion.titulo === 'Nombre' && avisoNombre && (
              <p role="status" className="flex items-start gap-2 rounded-lg bg-competicion/15 px-3 py-2 text-sm font-body text-ink">
                <Info size={16} strokeWidth={1.75} className="mt-0.5 shrink-0" aria-hidden="true" />
                {avisoNombre}
              </p>
            )}
            {seccion.titulo === 'Contacto' && (
              <FormField
                label={ETIQUETA_CAMPO_IDENTIDAD.descripcion}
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
                  className={`w-full rounded-lg border bg-surface px-3 py-2 text-sm font-body text-ink focus:border-club foco-campo ${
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
