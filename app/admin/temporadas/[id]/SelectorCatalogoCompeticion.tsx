import { RefreshCw } from 'lucide-react'
import FormField from '@/components/ui/FormField'
import SecondaryButton from '@/components/ui/SecondaryButton'
import type { CompeticionCatalogoDTO } from '@/lib/competiciones/proveedores/CompetitionProvider'
import type { CatalogoOpcion } from '@/lib/temporadas/competicionesDeTemporada'
import { CampoSelect } from '@/components/ui/Campo'
import { claveCatalogo, etiquetaCatalogo, SIN_SELECCION } from './datosFormularioCompeticion'
import ExploradorCatalogoCompleto from './ExploradorCatalogoCompleto'

type Props = {
  proveedorId: string
  /** Catálogo del proveedor, sin filtrar por tipo. */
  catalogoDelProveedor: CatalogoOpcion[]
  tiposDelProveedor: string[]
  /** Catálogo ya filtrado por el tipo elegido (todo si el proveedor no distingue tipos). */
  catalogoDelTipo: CatalogoOpcion[]
  tipoSeleccionado: string
  catalogoSeleccionado: string
  actualizandoCatalogo: boolean
  exploradorAbierto: boolean
  onTipo: (tipo: string) => void
  onCatalogo: (clave: string) => void
  onActualizarCatalogo: () => void
  onAbrirExplorador: () => void
  onCerrarExplorador: () => void
  onEncontrada: (competicion: CompeticionCatalogoDTO) => void
  /** Si se ofrece buscar en todo el catálogo del organizador (issue #524); Clupik no tiene más que el suyo. */
  conExplorador?: boolean
}

/** Proveedor con catálogo: tipo de competición (issue #501), competición del catálogo y búsqueda en toda la federación (issue #524). */
export default function SelectorCatalogoCompeticion({
  proveedorId,
  catalogoDelProveedor,
  tiposDelProveedor,
  catalogoDelTipo,
  tipoSeleccionado,
  catalogoSeleccionado,
  actualizandoCatalogo,
  exploradorAbierto,
  onTipo,
  onCatalogo,
  onActualizarCatalogo,
  onAbrirExplorador,
  onCerrarExplorador,
  onEncontrada,
  conExplorador = true,
}: Props) {
  return (
    <>
      {tiposDelProveedor.length > 0 && (
        <FormField label="Tipo de competición" htmlFor="competicion-tipo">
          <CampoSelect id="competicion-tipo" value={tipoSeleccionado} onChange={(e) => onTipo(e.target.value)}>
            <option value={SIN_SELECCION}>Selecciona…</option>
            {tiposDelProveedor.map((tipo) => (
              <option key={tipo} value={tipo}>
                {tipo}
              </option>
            ))}
          </CampoSelect>
        </FormField>
      )}

      <FormField
        label="Competición del catálogo"
        htmlFor="competicion-catalogo"
        helper={catalogoDelProveedor.length === 0 ? 'Sin catálogo todavía — actualízalo para poder elegir.' : undefined}
      >
        <div className="flex gap-2">
          <CampoSelect
            id="competicion-catalogo"
            value={catalogoSeleccionado}
            onChange={(e) => onCatalogo(e.target.value)}
            disabled={catalogoDelProveedor.length === 0 || (tiposDelProveedor.length > 0 && !tipoSeleccionado)}
          >
            <option value={SIN_SELECCION}>Selecciona…</option>
            {catalogoDelTipo.map((c) => (
              <option key={claveCatalogo(c)} value={claveCatalogo(c)}>
                {etiquetaCatalogo(c)}
              </option>
            ))}
          </CampoSelect>
          <SecondaryButton type="button" onClick={onActualizarCatalogo} disabled={actualizandoCatalogo} className="flex shrink-0 items-center gap-2">
            <RefreshCw size={16} className={actualizandoCatalogo ? 'animate-spin' : ''} aria-hidden="true" />
            {actualizandoCatalogo ? 'Actualizando…' : 'Actualizar catálogo'}
          </SecondaryButton>
        </div>
      </FormField>

      {/* Issue #524: la federación puede no tener registrada la relación
          equipo↔club↔grupo (ver la propia issue), así que "Actualizar
          catálogo" no siempre trae una competición que el club sí tiene
          de verdad — esta es la vía para encontrarla igualmente, sin
          necesidad de conocer ningún id. */}
      {!conExplorador ? null : !exploradorAbierto ? (
        <button type="button" onClick={onAbrirExplorador} className="self-start font-body text-sm font-medium text-club underline">
          ¿No aparece tu competición? Buscar en toda la federación
        </button>
      ) : (
        <ExploradorCatalogoCompleto proveedorId={proveedorId} onEncontrada={onEncontrada} onCancelar={onCerrarExplorador} />
      )}
    </>
  )
}
