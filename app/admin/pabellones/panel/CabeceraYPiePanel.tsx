import { CirclePlus, Save, SquarePen, Trash2, X } from 'lucide-react'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'

export function CabeceraPanelPabellon({ creando, bloqueado, onCerrar }: { creando: boolean; bloqueado: boolean; onCerrar: () => void }) {
  return (
    <div className="-mx-4 -mt-4 mb-4 flex items-center gap-3 border-b border-line px-4 py-3">
      {creando ? (
        <CirclePlus size={28} strokeWidth={1.75} className="shrink-0 text-club" aria-hidden="true" />
      ) : (
        <SquarePen size={28} strokeWidth={1.75} className="shrink-0 text-club" aria-hidden="true" />
      )}
      <h2 className="flex-1 font-body text-xl font-bold leading-tight text-ink">{creando ? 'Nuevo pabellón' : bloqueado ? 'Pabellón' : 'Editar pabellón'}</h2>
      <button
        type="button"
        onClick={onCerrar}
        aria-label="Cerrar"
        className="flex h-11 w-11 items-center justify-center rounded-lg text-club hover:bg-marfil"
      >
        <X size={22} strokeWidth={1.75} aria-hidden="true" />
      </button>
    </div>
  )
}

type PropsPie = {
  creando: boolean
  idFormulario: string
  procesando: boolean
  guardando: boolean
  soloBalones: boolean
  onBorrar: () => void
}

export function PiePanelPabellon({ creando, idFormulario, procesando, guardando, soloBalones, onBorrar }: PropsPie) {
  return (
    <div className="flex items-center gap-3">
      {!creando && (
        <SecondaryButton
          type="button"
          disabled={procesando}
          onClick={onBorrar}
          className="flex items-center justify-center gap-2 border-danger/50 text-danger hover:bg-danger/10"
        >
          <Trash2 size={18} aria-hidden="true" />
          Eliminar
        </SecondaryButton>
      )}
      <PrimaryButton type="submit" form={idFormulario} disabled={guardando || soloBalones} className="flex flex-1 items-center justify-center gap-2">
        <Save size={18} aria-hidden="true" />
        {guardando ? 'Guardando…' : creando ? 'Crear pabellón' : 'Guardar cambios'}
      </PrimaryButton>
    </div>
  )
}
