import { Search } from 'lucide-react'
import PageHeader from './PageHeader'
import PrimaryButton from './PrimaryButton'
import SecondaryButton from './SecondaryButton'

type AdminPageHeaderProps = {
  titulo: string
  subtitulo?: string
  buscarValor: string
  buscarPlaceholder: string
  onBuscarChange: (valor: string) => void
  /**
   * Botón de alta contextual — opcional (issue #333, bandeja de Operaciones):
   * una pantalla sin flujo de alta propio pasa solo el buscador, sin botón.
   * Tarea (issue #334) ya lo usa; alerta/solicitud (issues #335-336)
   * seguirán sin él hasta tener su propio flujo de creación.
   */
  botonLabel?: string
  onBotonClick?: () => void
  /**
   * Acción secundaria junto al botón de alta (feature #637, "Importar CSV"
   * en Personas → Deportistas) — opcional, con `SecondaryButton` para no
   * competir con el alta contextual.
   */
  accionSecundaria?: { label: string; onClick: () => void }
}

/**
 * Cabecera de las pantallas de listado del Administrador — issue #276,
 * mockup `F051_Personas_*.png`. Envuelve `PageHeader` (título + subtítulo +
 * borde inferior ya resueltos ahí) pasando el buscador y el botón de alta
 * contextual como `acciones`, en vez de duplicar ese marcado.
 *
 * Deliberadamente sin el desplegable "Estado" que muestra el mockup junto
 * al buscador en desktop/tablet (confirmado con el usuario): el único
 * filtro de Estado vive en `FilterBar`, para no tener dos controles
 * gobernando el mismo filtro.
 */
export default function AdminPageHeader({
  titulo,
  subtitulo,
  buscarValor,
  buscarPlaceholder,
  onBuscarChange,
  botonLabel,
  onBotonClick,
  accionSecundaria,
}: AdminPageHeaderProps) {
  return (
    <PageHeader
      titulo={titulo}
      subtitulo={subtitulo}
      acciones={
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-text-secondary" size={18} />
            <input
              value={buscarValor}
              onChange={(e) => onBuscarChange(e.target.value)}
              placeholder={buscarPlaceholder}
              className="h-11 w-full min-w-[220px] rounded-lg border border-line bg-surface pl-10 pr-3 text-sm font-body focus:border-club focus:outline-none"
            />
          </div>
          {accionSecundaria && (
            <SecondaryButton type="button" onClick={accionSecundaria.onClick}>
              {accionSecundaria.label}
            </SecondaryButton>
          )}
          {botonLabel && onBotonClick && (
            <PrimaryButton tono="accion" onClick={onBotonClick}>
              + {botonLabel}
            </PrimaryButton>
          )}
        </div>
      }
    />
  )
}
