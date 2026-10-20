'use client'

import { useRef } from 'react'
import { ImageOff, Trash2, Upload } from 'lucide-react'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import {
  CONFIGURACION_IMAGEN,
  FORMATOS_IMAGEN_CLUB,
  FORMATOS_IMAGEN_CLUB_ETIQUETA,
  TAMANO_MAXIMO_ORIGINAL_MB,
  type TipoImagenAlmacenada,
} from '@/lib/formatoImagenClub'

type BloqueImagenClubProps = {
  tipo: TipoImagenAlmacenada
  /** URL de la vista previa: la guardada o la recién elegida; `null` sin imagen. */
  vistaPrevia: string | null
  pendiente: boolean
  procesando: boolean
  error: string | null
  onElegir: (archivo: File) => void
  /** Sin ella no hay "Eliminar" (feature #812: el logotipo de un patrocinador es obligatorio). */
  onEliminar?: () => void
  /** Feature #812: marca la imagen con `*` en vez de "(opcional)". */
  obligatorio?: boolean
}

/**
 * Escudo o imagen del login en Ajustes › Identidad (feature #672, mockup
 * `docs/mockups/adjustments/Identidad_Desktop.png`): vista previa a la
 * izquierda y "Cambiar imagen" / "Eliminar" a la derecha. Elegir o eliminar
 * solo cambia la pestaña; se aplica con "Guardar cambios". También el
 * logotipo de un patrocinador (feature #812, `ModalPatrocinador`).
 */
export default function BloqueImagenClub({
  tipo,
  vistaPrevia,
  pendiente,
  procesando,
  error,
  onElegir,
  onEliminar,
  obligatorio = false,
}: BloqueImagenClubProps) {
  const entrada = useRef<HTMLInputElement>(null)
  const { etiqueta, recomendacion } = CONFIGURACION_IMAGEN[tipo]
  const idEntrada = `imagen-club-${tipo}`

  return (
    <div role="group" aria-label={etiqueta} className="flex flex-col gap-2">
      <p className="text-sm font-medium font-body text-ink">
        {obligatorio ? `${etiqueta} *` : etiqueta}{' '}
        {!obligatorio && <span className="font-normal text-text-secondary">(opcional)</span>}
        {pendiente && <span className="ml-2 text-xs font-normal text-text-secondary">· Cambio sin guardar</span>}
      </p>
      <div className="flex flex-col gap-3 rounded-lg border border-line p-3">
        <div className="flex flex-wrap items-center gap-4 xl:flex-nowrap">
          <div className="flex h-36 w-36 shrink-0 items-center justify-center overflow-hidden rounded border border-line bg-marfil">
            {vistaPrevia ? (
              // eslint-disable-next-line @next/next/no-img-element -- vista previa local (blob) o imagen ya guardada en Storage
              <img
                src={vistaPrevia}
                alt={`Vista previa: ${etiqueta.toLowerCase()}`}
                className={`h-full w-full ${tipo === 'login' ? 'object-cover' : 'object-contain p-2'}`}
              />
            ) : (
              <span className="flex flex-col items-center gap-1 text-text-secondary">
                <ImageOff size={28} strokeWidth={1.75} aria-hidden="true" />
                <span className="text-xs font-body">Sin imagen</span>
              </span>
            )}
          </div>
          <div className="flex flex-col gap-2">
            <input
              ref={entrada}
              id={idEntrada}
              type="file"
              accept={FORMATOS_IMAGEN_CLUB.join(',')}
              className="sr-only"
              aria-label={`${etiqueta}: elegir archivo`}
              onChange={(evento) => {
                const archivo = evento.target.files?.[0]
                // Vaciar el valor deja volver a elegir el mismo archivo tras descartar.
                evento.target.value = ''
                if (archivo) onElegir(archivo)
              }}
            />
            <PrimaryButton
              type="button"
              disabled={procesando}
              onClick={() => entrada.current?.click()}
              className="inline-flex items-center justify-center gap-2 text-sm"
            >
              <Upload size={16} aria-hidden="true" />
              {procesando ? 'Procesando…' : vistaPrevia ? 'Cambiar imagen' : 'Subir imagen'}
            </PrimaryButton>
            {onEliminar && (
              <SecondaryButton
                type="button"
                disabled={!vistaPrevia || procesando}
                onClick={onEliminar}
                className="inline-flex items-center justify-center gap-2 text-sm"
              >
                <Trash2 size={16} aria-hidden="true" />
                Eliminar
              </SecondaryButton>
            )}
          </div>
        </div>
        <p className="text-xs font-body text-text-secondary">
          {FORMATOS_IMAGEN_CLUB_ETIQUETA} · {recomendacion} · Máx. {TAMANO_MAXIMO_ORIGINAL_MB} MB
        </p>
        {error && (
          <p role="alert" className="text-sm font-body text-danger">
            {error}
          </p>
        )}
      </div>
    </div>
  )
}
