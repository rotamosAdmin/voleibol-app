import SecondaryButton from '@/components/ui/SecondaryButton'
import PrimaryButton from '@/components/ui/PrimaryButton'
import { DIAS_SEMANA } from '@/lib/diasSemana'
import type { Pabellon } from '@/lib/pabellonCancha'
import SelectorPabellonCancha from '@/components/ui/SelectorPabellonCancha'

type Props = {
  diaSemana: string
  hora: string
  horaFin: string
  pabellones: Pabellon[]
  pabellonId: string
  canchaId: string
  entrenadores: { id: string; nombre: string }[]
  entrenadorId: string
  vigenteDesde: string
  vigenteHasta: string
  finTemporada: string
  procesando: boolean
  onDiaSemana: (valor: string) => void
  onHoraInicio: (valor: string) => void
  onHoraFin: (valor: string) => void
  onPabellon: (id: string) => void
  onCancha: (id: string) => void
  onEntrenador: (id: string) => void
  onVigenteDesde: (fecha: string) => void
  onVigenteHasta: (fecha: string) => void
  onGuardar: () => void
  onCancelar: () => void
}

const CLASE = 'border border-line rounded-md px-2 py-1.5 text-sm'

/** Fila de campos de un horario en edición: día, horas, cancha, entrenador y vigencia, con Guardar/Cancelar. */
export default function CamposEdicionHorario(p: Props) {
  return (
    <div className="flex flex-wrap gap-2 items-end">
      <select value={p.diaSemana} onChange={(e) => p.onDiaSemana(e.target.value)} className={CLASE}>
        {DIAS_SEMANA.map((d) => <option key={d.valor} value={d.valor}>{d.etiqueta}</option>)}
      </select>
      <input type="time" step={60} value={p.hora} onChange={(e) => p.onHoraInicio(e.target.value)} className={`${CLASE} w-28`} />
      <input type="time" step={60} value={p.horaFin} onChange={(e) => p.onHoraFin(e.target.value)} className={`${CLASE} w-28`} title="Hora de fin" />
      <SelectorPabellonCancha
        pabellones={p.pabellones}
        pabellonId={p.pabellonId}
        canchaId={p.canchaId}
        onChangePabellon={p.onPabellon}
        onChangeCancha={p.onCancha}
        variante="sin-etiqueta"
        ocultarCanchaSiUnica
      />
      <select value={p.entrenadorId} onChange={(e) => p.onEntrenador(e.target.value)} className={CLASE}>
        <option value="">Entrenador…</option>
        {p.entrenadores.map((en) => <option key={en.id} value={en.id}>{en.nombre}</option>)}
      </select>
      <input type="date" value={p.vigenteDesde} onChange={(e) => p.onVigenteDesde(e.target.value)} className={CLASE} title="Desde" />
      <input type="date" value={p.vigenteHasta} max={p.finTemporada} onChange={(e) => p.onVigenteHasta(e.target.value)} className={CLASE} title="Hasta" />
      <PrimaryButton type="button" onClick={p.onGuardar} disabled={p.procesando}>
        Guardar
      </PrimaryButton>
      <SecondaryButton type="button" onClick={p.onCancelar}>Cancelar</SecondaryButton>
    </div>
  )
}
