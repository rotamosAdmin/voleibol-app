import type { SetLiga } from '@/lib/ligas/resultadoPartidoLiga'

/**
 * Tabla de sets de un partido de liga (feature #876, mockup
 * `docs/mockups/league/Referee_Match_Detail_Mobile.png`): una columna por set
 * posible y una fila por equipo; `-` en los sets que aún no existen.
 */
export default function TablaSetsLiga({
  sets,
  totalSets,
  localNombre,
  visitanteNombre,
}: {
  sets: readonly SetLiga[]
  totalSets: number
  localNombre: string
  visitanteNombre: string
}) {
  const columnas = Array.from({ length: totalSets }, (_, i) => i)
  const fila = (nombre: string, lado: 'local' | 'visitante') => (
    <tr className="border-t border-line">
      <th scope="row" className="max-w-[9rem] truncate py-2 pr-2 text-left font-body text-sm font-medium text-ink">
        {nombre}
      </th>
      {columnas.map((i) => (
        <td key={i} className="py-2 text-center font-body text-sm font-semibold text-ink">
          {sets[i] ? sets[i][lado] : '-'}
        </td>
      ))}
    </tr>
  )

  return (
    <table className="w-full table-fixed border-collapse">
      <caption className="sr-only">Puntos de cada set</caption>
      <thead>
        <tr>
          <th scope="col" className="w-2/5 py-1 text-left font-body text-xs font-normal text-text-secondary">
            <span className="sr-only">Equipo</span>
          </th>
          {columnas.map((i) => (
            <th key={i} scope="col" className="py-1 text-center font-body text-xs font-normal text-text-secondary">
              Set {i + 1}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {fila(localNombre, 'local')}
        {fila(visitanteNombre, 'visitante')}
      </tbody>
    </table>
  )
}
