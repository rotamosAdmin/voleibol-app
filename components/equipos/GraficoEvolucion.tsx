import type { PuntoEvolucion } from '@/lib/equipos/informacionEquipo'

type GraficoEvolucionProps = {
  titulo: string
  puntos: PuntoEvolucion[]
  /** Qué se dibuja: los puntos acumulados (crece) o la posición (la 1ª arriba). */
  magnitud: 'puntos' | 'posicion'
}

const ANCHO = 320
const ALTO = 140
const MARGEN = { izquierda: 28, derecha: 12, arriba: 12, abajo: 24 }

/** Marcas del eje vertical sin repetir números ni pasar de ~5. */
function marcas(minimo: number, maximo: number): number[] {
  const paso = Math.max(1, Math.ceil((maximo - minimo) / 4))
  const valores: number[] = []
  for (let v = minimo; v <= maximo; v += paso) valores.push(v)
  if (valores[valores.length - 1] !== maximo) valores.push(maximo)
  return valores
}

/**
 * Feature #1066: línea de un valor jornada a jornada, en SVG propio (sin
 * librería de gráficos). Los colores salen de los tokens de `@theme`
 * (`stroke-club`, `text-text-secondary`, `stroke-line`). Con `posicion` el
 * eje va invertido: la 1ª posición arriba. Se acompaña de una tabla para
 * lectores de pantalla.
 */
export default function GraficoEvolucion({ titulo, puntos, magnitud }: GraficoEvolucionProps) {
  if (puntos.length === 0) return null
  const valor = (p: PuntoEvolucion) => (magnitud === 'puntos' ? p.puntos : p.posicion)
  const valores = puntos.map(valor)
  // Puntos: de 0 al máximo. Posición: de la 1ª a la última de la clasificación.
  const ejeMinimo = magnitud === 'puntos' ? 0 : 1
  const ejeMaximo = Math.max(...valores, magnitud === 'puntos' ? 1 : puntos[puntos.length - 1].totalEquipos, ejeMinimo + 1)

  const anchoUtil = ANCHO - MARGEN.izquierda - MARGEN.derecha
  const altoUtil = ALTO - MARGEN.arriba - MARGEN.abajo
  const x = (i: number) => MARGEN.izquierda + (puntos.length === 1 ? anchoUtil / 2 : (i / (puntos.length - 1)) * anchoUtil)
  const rango = Math.max(ejeMaximo - ejeMinimo, 1)
  const y = (v: number) => {
    const fraccion = (v - ejeMinimo) / rango
    return MARGEN.arriba + (magnitud === 'puntos' ? 1 - fraccion : fraccion) * altoUtil
  }
  const camino = puntos.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)} ${y(valor(p)).toFixed(1)}`).join(' ')
  // Una etiqueta de jornada cada tantas como quepan.
  const cadaCuantas = Math.max(1, Math.ceil(puntos.length / 8))

  return (
    <figure className="min-w-0">
      <figcaption className="mb-1 font-body text-sm font-bold text-ink">{titulo}</figcaption>
      <svg viewBox={`0 0 ${ANCHO} ${ALTO}`} className="h-auto w-full" role="img" aria-label={titulo}>
        {marcas(ejeMinimo, ejeMaximo).map((m) => (
          <g key={m}>
            <line x1={MARGEN.izquierda} x2={ANCHO - MARGEN.derecha} y1={y(m)} y2={y(m)} className="stroke-line stroke-1" />
            <text x={MARGEN.izquierda - 6} y={y(m)} textAnchor="end" dominantBaseline="middle" className="fill-text-secondary font-body" fontSize={10}>
              {m}
            </text>
          </g>
        ))}
        <path d={camino} fill="none" className="stroke-club" strokeWidth={2.25} strokeLinejoin="round" strokeLinecap="round" />
        {puntos.map((p, i) => (
          <g key={p.jornada}>
            <circle cx={x(i)} cy={y(valor(p))} r={3.5} className="fill-club stroke-surface" strokeWidth={1.5} />
            {i % cadaCuantas === 0 && (
              <text x={x(i)} y={ALTO - 8} textAnchor="middle" className="fill-text-secondary font-body" fontSize={10}>
                {p.jornada}
              </text>
            )}
          </g>
        ))}
      </svg>
      <table className="sr-only">
        <caption>{titulo}</caption>
        <thead>
          <tr>
            <th scope="col">Jornada</th>
            <th scope="col">{magnitud === 'puntos' ? 'Puntos' : 'Posición'}</th>
          </tr>
        </thead>
        <tbody>
          {puntos.map((p) => (
            <tr key={p.jornada}>
              <th scope="row">{p.jornada}</th>
              <td>{valor(p)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  )
}
