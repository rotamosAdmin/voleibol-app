import FormField from '@/components/ui/FormField'
import type { Pabellon } from '@/lib/pabellonCancha'
import type { ModoOcupacion } from '@/lib/partidos/useOcupacionPartido'
import { CampoSelect } from '@/components/ui/Campo'

type SelectorOcupacionPartidoProps = {
  pabellones: Pabellon[]
  pabellonId: string
  modo: ModoOcupacion
  canchaIds: string[]
  onChangePabellon: (id: string) => void
  onChangeModo: (modo: ModoOcupacion) => void
  onAlternarCancha: (id: string) => void
  idPrefix: string
}

/**
 * Feature #841: dónde juega un partido local del club. Por defecto ocupa el
 * pabellón completo; con varias canchas se puede elegir «Solo algunas
 * canchas» (poco frecuente). Mismos campos y estilo que
 * `SelectorPabellonCancha` en su variante de formulario.
 */
export default function SelectorOcupacionPartido({
  pabellones,
  pabellonId,
  modo,
  canchaIds,
  onChangePabellon,
  onChangeModo,
  onAlternarCancha,
  idPrefix,
}: SelectorOcupacionPartidoProps) {
  const canchasDelPabellon = pabellones.find((p) => p.id === pabellonId)?.canchas ?? []

  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-3">
        <div className="min-w-0 flex-1">
          <FormField label="Pabellón" htmlFor={`${idPrefix}pabellon`}>
            <CampoSelect id={`${idPrefix}pabellon`} value={pabellonId} onChange={(e) => onChangePabellon(e.target.value)}>
              <option value="">Selecciona…</option>
              {pabellones.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nombre}
                </option>
              ))}
            </CampoSelect>
          </FormField>
        </div>
        {canchasDelPabellon.length > 1 && (
          <div className="min-w-0 flex-1">
            <FormField label="Ocupa" htmlFor={`${idPrefix}ocupa`}>
              <CampoSelect id={`${idPrefix}ocupa`} value={modo} onChange={(e) => onChangeModo(e.target.value as ModoOcupacion)}>
                <option value="completo">Pabellón completo</option>
                <option value="algunas">Solo algunas canchas</option>
              </CampoSelect>
            </FormField>
          </div>
        )}
      </div>

      {canchasDelPabellon.length > 1 && modo === 'algunas' && (
        <fieldset className="flex flex-wrap gap-x-4 gap-y-2">
          <legend className="sr-only">Canchas que ocupa el partido</legend>
          {canchasDelPabellon.map((c) => (
            <label key={c.id} className="flex items-center gap-2 text-sm font-body text-ink">
              <input type="checkbox" checked={canchaIds.includes(c.id)} onChange={() => onAlternarCancha(c.id)} />
              {c.nombre}
            </label>
          ))}
        </fieldset>
      )}
    </div>
  )
}
