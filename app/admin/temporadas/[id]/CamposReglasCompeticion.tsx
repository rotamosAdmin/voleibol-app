import FormField from '@/components/ui/FormField'
import {
  ETIQUETA_MODALIDAD,
  MODALIDADES,
  etiquetaSets,
  opcionesSets,
  type Modalidad,
  type SetsPorPartido,
} from '@/lib/competiciones/reglasCompeticion'

const SIN_NUMERO_FIJO = 'sin-numero-fijo'

export const CLASE_SELECT =
  'h-11 w-full rounded-lg border border-line bg-surface px-3 text-sm font-body focus:border-club focus:outline-none disabled:opacity-50'

function valorSets(sets: SetsPorPartido): string {
  return sets === null ? SIN_NUMERO_FIJO : String(sets)
}

function setsDeValor(valor: string): SetsPorPartido {
  return valor === SIN_NUMERO_FIJO ? null : (Number(valor) as 5 | 3)
}

type Props = {
  modalidad: Modalidad
  setsPorPartido: SetsPorPartido
  fechaFin: string
  onModalidad: (modalidad: Modalidad) => void
  onSets: (sets: SetsPorPartido) => void
  onFechaFin: (fecha: string) => void
}

/** Feature #764: modalidad, sets por partido (playa solo a 3) y fecha de fin opcional. */
export default function CamposReglasCompeticion({ modalidad, setsPorPartido, fechaFin, onModalidad, onSets, onFechaFin }: Props) {
  return (
    <>
      <div className="flex gap-3">
        <div className="min-w-0 flex-1">
          <FormField label="Modalidad" htmlFor="competicion-modalidad">
            <select id="competicion-modalidad" value={modalidad} onChange={(e) => onModalidad(e.target.value as Modalidad)} className={CLASE_SELECT}>
              {MODALIDADES.map((m) => (
                <option key={m} value={m}>
                  {ETIQUETA_MODALIDAD[m]}
                </option>
              ))}
            </select>
          </FormField>
        </div>
        <div className="min-w-0 flex-1">
          <FormField label="Sets por partido" htmlFor="competicion-sets">
            <select
              id="competicion-sets"
              value={valorSets(setsPorPartido)}
              onChange={(e) => onSets(setsDeValor(e.target.value))}
              className={CLASE_SELECT}
            >
              {opcionesSets(modalidad).map((sets) => (
                <option key={valorSets(sets)} value={valorSets(sets)}>
                  {etiquetaSets(sets)}
                </option>
              ))}
            </select>
          </FormField>
        </div>
      </div>

      <FormField
        label="Fecha de fin"
        htmlFor="competicion-fecha-fin"
        helper="Opcional. Desde el día siguiente la competición ya no se sincroniza con el organizador."
      >
        <input
          id="competicion-fecha-fin"
          type="date"
          value={fechaFin}
          onChange={(e) => onFechaFin(e.target.value)}
          className="h-11 w-full rounded-lg border border-line bg-surface px-3 text-sm font-body focus:border-club focus:outline-none"
        />
      </FormField>
    </>
  )
}
