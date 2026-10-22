import { notificarConflictoResuelto } from '@/lib/notificarIncidencia'
import { enSegundoPlano } from '@/lib/segundoPlano'

export type ResultadoEquipoFicha = { ok: true } | { ok: false; error: string }

export const ERROR_NO_ADMIN = 'Solo un administrador puede hacer esto.'

export async function avisarIncidenciasResueltas(incidenciasResueltas: { incidencia_id: string }[]) {
  for (const fila of incidenciasResueltas) {
    enSegundoPlano('notificarConflictoResuelto', () => notificarConflictoResuelto(fila.incidencia_id))
  }
}
