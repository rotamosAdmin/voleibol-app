import { useRef } from 'react'
import { ImageOff, ImagePlus } from 'lucide-react'

type Props = {
  /** Vista previa local (blob) o imagen ya guardada en Storage. */
  imagen: string | null
  nombre: string
  editable: boolean
  procesando: boolean
  onElegir: (archivo: File) => void
}

export default function ImagenPabellon({ imagen, nombre, editable, procesando, onElegir }: Props) {
  const entradaImagen = useRef<HTMLInputElement>(null)

  return (
    <div className="relative h-[120px] overflow-hidden rounded-lg border border-line bg-marfil">
      {imagen ? (
        // eslint-disable-next-line @next/next/no-img-element -- vista previa local (blob) o imagen ya guardada en Storage
        <img src={imagen} alt={`Imagen de ${nombre || 'el pabellón'}`} className="h-full w-full object-cover" />
      ) : (
        <span className="flex h-full flex-col items-center justify-center gap-1 text-text-secondary">
          <ImageOff size={28} strokeWidth={1.75} aria-hidden="true" />
          <span className="text-xs font-body">Sin imagen</span>
        </span>
      )}
      {editable && (
        <>
          <input
            ref={entradaImagen}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="sr-only"
            aria-label="Imagen del pabellón: elegir archivo"
            onChange={(e) => {
              const archivo = e.target.files?.[0]
              e.target.value = ''
              if (archivo) onElegir(archivo)
            }}
          />
          <button
            type="button"
            disabled={procesando}
            onClick={() => entradaImagen.current?.click()}
            className="absolute bottom-3 right-3 flex h-9 items-center gap-2 rounded-lg border border-line bg-surface px-3 font-body text-sm font-medium text-club hover:bg-marfil disabled:opacity-50"
          >
            <ImagePlus size={16} aria-hidden="true" />
            {procesando ? 'Procesando…' : imagen ? 'Cambiar imagen' : 'Subir imagen'}
          </button>
        </>
      )}
    </div>
  )
}
