import FormField from '@/components/ui/FormField'
import CamposBalones, { type TextosBalones } from '../CamposBalones'
import { CLASE_CAMPO } from './estilos'

type Props = {
  idPrefix: string
  numeroCanchas: 1 | 2
  onCambiarNumero: (numero: 1 | 2) => void
  balonesA: TextosBalones
  balonesB: TextosBalones
  onCambiarBalonesA: (textos: TextosBalones) => void
  onCambiarBalonesB: (textos: TextosBalones) => void
}

/** Alta: canchas iniciales (como en el antiguo FormularioPabellon). */
export default function CanchasInicialesPabellon({ idPrefix, numeroCanchas, onCambiarNumero, balonesA, balonesB, onCambiarBalonesA, onCambiarBalonesB }: Props) {
  return (
    <fieldset className="flex flex-col gap-3 rounded-lg border border-line p-3">
      <legend className="px-1 text-sm font-semibold font-body text-club">Canchas iniciales</legend>
      <FormField label="Número de canchas" htmlFor={`${idPrefix}-num-canchas`}>
        <select
          id={`${idPrefix}-num-canchas`}
          value={numeroCanchas}
          onChange={(e) => onCambiarNumero(Number(e.target.value) as 1 | 2)}
          className={CLASE_CAMPO}
        >
          <option value={1}>1 cancha</option>
          <option value={2}>2 canchas</option>
        </select>
      </FormField>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-body font-semibold text-ink">
          {numeroCanchas === 1 ? 'Balones asignados' : 'Balones asignados · Cancha 1'}
        </legend>
        <CamposBalones idPrefix={`${idPrefix}-a`} textos={balonesA} onCambio={(tipo, texto) => onCambiarBalonesA({ ...balonesA, [tipo]: texto })} />
      </fieldset>
      {numeroCanchas === 2 && (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-body font-semibold text-ink">Balones asignados · Cancha 2</legend>
          <CamposBalones idPrefix={`${idPrefix}-b`} textos={balonesB} onCambio={(tipo, texto) => onCambiarBalonesB({ ...balonesB, [tipo]: texto })} />
        </fieldset>
      )}
      <p className="text-xs font-body text-text-secondary">Los balones V5000 solo se usan con equipos de liga Nacional — déjalo vacío si no aplica.</p>
    </fieldset>
  )
}
