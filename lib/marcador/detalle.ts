import type { EstadoMarcador } from './cliente'
import type { DetalleMarcador, EventoCronologia } from './cronologia'

/** Más de lo que da un partido real: lo que pase de aquí no es una respuesta válida. */
export const MAXIMO_SETS = 20
const MAXIMO_EVENTOS = 5_000
const MAXIMO_PUNTOS = 200

const TIPOS: Record<string, EventoCronologia['tipo']> = {
  set_start: 'inicio_set',
  point: 'punto',
  timeout: 'tiempo_muerto',
  serve_change: 'cambio_saque',
  correction: 'correccion',
  set_end: 'fin_set',
}

class NoValido extends Error {}

function objeto(valor: unknown): Record<string, unknown> {
  if (typeof valor !== 'object' || valor === null) throw new NoValido()
  return valor as Record<string, unknown>
}

function lista(valor: unknown, maximo: number): unknown[] {
  if (!Array.isArray(valor) || valor.length > maximo) throw new NoValido()
  return valor
}

function entero(valor: unknown, minimo: number, maximo: number): number {
  if (!Number.isInteger(valor) || (valor as number) < minimo || (valor as number) > maximo) throw new NoValido()
  return valor as number
}

/** El equipo A es el local. */
function tanteo(valor: unknown, maximo = MAXIMO_PUNTOS) {
  const { A, B } = objeto(valor)
  return { local: entero(A, 0, maximo), visitante: entero(B, 0, maximo) }
}

function evento(valor: unknown): EventoCronologia[] {
  const { type, set, team, score, at, serviceError } = objeto(valor)
  const tipo = Object.hasOwn(TIPOS, String(type)) ? TIPOS[String(type)] : null
  // El contrato puede añadir tipos: el que no se conoce se deja fuera.
  if (!tipo) return []
  if (typeof at !== 'string' || Number.isNaN(Date.parse(at))) throw new NoValido()
  return [
    {
      tipo,
      set: entero(set, 1, MAXIMO_SETS),
      ...(team === 'A' ? { equipo: 'local' as const } : team === 'B' ? { equipo: 'visitante' as const } : {}),
      ...tanteo(score),
      en: new Date(at).toISOString(),
      ...(serviceError === true ? { falloSaque: true as const } : {}),
    },
  ]
}

/**
 * El detalle de un partido del marcador (contrato D1 y D5), campo a campo: lo
 * que no se conoce no se guarda, así que un dato de más nunca entra en la
 * base. `null` si no tiene la forma acordada.
 */
export function leerDetalleMarcador(datos: Pick<EstadoMarcador, 'setsWon' | 'sets' | 'startedAt' | 'timeline'>): DetalleMarcador | null {
  try {
    const ganados = tanteo(datos.setsWon, MAXIMO_SETS)
    const inicio = datos.startedAt === undefined ? null : objeto(datos.startedAt)
    return {
      setsLocal: ganados.local,
      setsVisitante: ganados.visitante,
      puntosSets: lista(datos.sets, MAXIMO_SETS).map((set, i) => {
        const { set: numero, score } = objeto(set)
        if (numero !== i + 1) throw new NoValido()
        return score === null ? null : tanteo(score)
      }),
      inicio: inicio && { set: entero(inicio.set, 1, MAXIMO_SETS), ...tanteo(inicio.score) },
      cronologia: lista(datos.timeline, MAXIMO_EVENTOS).flatMap(evento),
    }
  } catch (error) {
    if (error instanceof NoValido) return null
    throw error
  }
}
