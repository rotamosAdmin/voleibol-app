export type EventoConHorario = {
  id: string
  inicioMinutos: number
  finMinutos: number
}

export type PosicionCarril = {
  carril: number
  /** Carriles totales del grupo — denominador para la posición (`left`). */
  totalCarriles: number
  /** Cuántos carriles consecutivos ocupa este evento en concreto, empezando en `carril` — numerador para el ancho. */
  carrilesOcupados: number
}

/**
 * Reparte eventos que coinciden total o parcialmente en el tiempo en
 * carriles verticales lado a lado (mismo algoritmo que usan las vistas de
 * día de los calendarios de eventos): se procesan por hora de inicio, cada
 * uno ocupa el primer carril ya libre a esa hora o abre uno nuevo. No
 * distingue de qué pabellón es cada evento — dos entrenamientos de
 * pabellones distintos que coincidan en horario se reparten igual que dos
 * del mismo pabellón (issue #203).
 *
 * El número de carriles del grupo (`totalCarriles`, para el `left`) es el
 * pico de solapes de todo el grupo conectado — pero el ANCHO
 * (`carrilesOcupados`) de cada evento se calcula aparte, expandiéndolo
 * hacia la derecha mientras los carriles siguientes sigan libres durante
 * todo su propio intervalo. Sin esto, un evento puntual que solape de
 * refilón dos franjas por lo demás independientes (p. ej. uno de 20:30 a
 * 22:15 que roza tanto la franja de las 17:00-21:00 como la muy cargada
 * de las 22:00) las fusiona en un único grupo conectado, y sin este
 * segundo paso TODOS los eventos del grupo heredarían el ancho estrecho
 * del tramo más cargado, aunque la mayoría no coincida realmente con esa
 * zona (issue #203, comprobación manual: tarjetas de las 17:00-21:00 de
 * un martes tan estrechas como las de las 22:00, sin que hubiera tantos
 * solapes reales en esa franja).
 *
 * Usada por components/ui/DiaColumnaCuadrante.tsx (compartido por
 * WeekGridDesktop y WeekGridMobile, issue #219) para calcular, por día, la
 * posición y el ancho de cada evento — de ahí el reparto de carriles que
 * evita que dos tarjetas se superpongan.
 */
export function calcularCarrilesEventos<T extends EventoConHorario>(eventos: T[]): Map<string, PosicionCarril> {
  const resultado = new Map<string, PosicionCarril>()
  const ordenados = [...eventos].sort((a, b) => a.inicioMinutos - b.inicioMinutos || a.finMinutos - b.finMinutos)

  let grupoActual: { evento: T; carril: number }[] = []
  let carrilesFin: number[] = []
  let grupoFinMax = -Infinity

  function seSolapan(a: EventoConHorario, b: EventoConHorario): boolean {
    return a.inicioMinutos < b.finMinutos && a.finMinutos > b.inicioMinutos
  }

  function cerrarGrupo() {
    const totalCarriles = carrilesFin.length
    for (const { evento, carril } of grupoActual) {
      let carrilMax = carril
      for (let c = carril + 1; c < totalCarriles; c++) {
        const ocupadoEnEseCarril = grupoActual.some(
          ({ evento: otro, carril: carrilOtro }) => carrilOtro === c && seSolapan(evento, otro)
        )
        if (ocupadoEnEseCarril) break
        carrilMax = c
      }
      resultado.set(evento.id, { carril, totalCarriles, carrilesOcupados: carrilMax - carril + 1 })
    }
    grupoActual = []
    carrilesFin = []
    grupoFinMax = -Infinity
  }

  for (const evento of ordenados) {
    if (grupoActual.length > 0 && evento.inicioMinutos >= grupoFinMax) cerrarGrupo()

    let carril = carrilesFin.findIndex((fin) => fin <= evento.inicioMinutos)
    if (carril === -1) {
      carril = carrilesFin.length
      carrilesFin.push(evento.finMinutos)
    } else {
      carrilesFin[carril] = evento.finMinutos
    }
    grupoActual.push({ evento, carril })
    grupoFinMax = Math.max(grupoFinMax, evento.finMinutos)
  }
  if (grupoActual.length > 0) cerrarGrupo()

  return resultado
}
