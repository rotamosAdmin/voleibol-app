import { CalendarDays } from 'lucide-react'
import { esEquipoDescanso, TEXTO_DESCANSA_JORNADA } from '@/lib/partidos/descanso'
import EmptyState from '@/components/ui/EmptyState'
import Modal from '@/components/ui/Modal'
import StatusBadge from '@/components/ui/StatusBadge'
import type { DiaMiSemanaEntrenador, EventoMiSemanaEntrenador } from '@/lib/entrenador/obtenerMiSemanaEntrenador'
import { diaSemanaDe } from '@/lib/zonaHoraria'

const NOMBRES_DIA_LARGO = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado']
const MESES_CORTOS = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC']

/** "Lunes 22 SEP" */
export function tituloDiaSemana(fecha: string): string {
  const diaSemana = diaSemanaDe(fecha)
  return `${NOMBRES_DIA_LARGO[diaSemana]} ${Number(fecha.slice(8, 10))} ${MESES_CORTOS[Number(fecha.slice(5, 7)) - 1]}`
}

export function textoEventos(n: number): string {
  return `${n} ${n === 1 ? 'evento' : 'eventos'}`
}

/**
 * Detalle de un día de una semana (entrenamientos y partidos) en un `Modal`:
 * hora, equipo y tipo de cada evento, cancelados incluidos pero marcados (no
 * cuentan en "N eventos"). Extraído de "Mi semana" de Entrenador (issue
 * #533) para reutilizarlo tal cual en "Esta semana" del Resumen de
 * Administración (bugfix #618).
 */
export default function DetalleDiaSemanaModal({ dia, onCerrar }: { dia: DiaMiSemanaEntrenador; onCerrar: () => void }) {
  const activos = dia.eventos.filter((e) => !e.cancelado)

  return (
    <Modal titulo={tituloDiaSemana(dia.fecha)} onCerrar={onCerrar} ancho="md" conCerrar>
      {dia.eventos.length === 0 ? (
        <EmptyState
          compacta
          icono={<CalendarDays size={32} className="text-club" />}
          titulo="Descanso"
          descripcion="Sin entrenamientos ni partidos este día."
        />
      ) : (
        <>
          <p className="pb-3 font-body text-sm text-text-secondary">{textoEventos(activos.length)}</p>
          <ul className="flex flex-col divide-y divide-line rounded-lg border border-line">
            {dia.eventos.map((evento, i) => (
              <FilaEvento key={evento.eventoId ?? `${evento.tipo}-${evento.horaInicio}-${i}`} evento={evento} />
            ))}
          </ul>
        </>
      )}
    </Modal>
  )
}

function FilaEvento({ evento }: { evento: EventoMiSemanaEntrenador }) {
  const esPartido = evento.tipo === 'partido'

  return (
    <li className={`flex items-center gap-3 px-3 py-2.5 ${evento.cancelado ? 'opacity-60' : ''}`}>
      <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${esPartido ? 'bg-competicion' : 'bg-club'}`} aria-hidden="true" />
      <span className="w-12 shrink-0 font-body text-sm font-semibold text-ink">{evento.horaInicio}</span>
      <span className="min-w-0 flex-1 font-body text-sm">
        <span className="font-semibold text-ink">{evento.equipoNombre}</span>
        <span className="text-text-secondary">
          {' · '}
          {esPartido ? (esEquipoDescanso(evento.rival) ? TEXTO_DESCANSA_JORNADA : `Partido${evento.rival ? ` vs ${evento.rival}` : ''}`) : 'Entrenamiento'}
        </span>
      </span>
      {evento.cancelado && <StatusBadge label="Cancelado" tono="error" />}
    </li>
  )
}
