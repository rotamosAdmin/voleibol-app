import { fechaHoyEnZonaClub } from './zonaHoraria'

/** Edad desde la que un menor puede tener cuenta propia (art. 7 LOPDGDD). */
export const EDAD_MINIMA_CUENTA_PROPIA = 14

export type FechaNacimiento = { fechaISO: string; soloAnio: boolean }

const REGEX_ANIO = /^(\d{4})$/
const REGEX_FECHA = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/

/**
 * Interpreta la fecha de nacimiento tal como la escribe el admin: solo el
 * año ("2012", el dato básico de la categoría federativa) o la fecha
 * completa ("01/07/2012"). Con solo el año se asume el 31/12 (feature #579):
 * es el día en que cumple años lo más tarde posible, así que nunca se le
 * atribuye una edad mayor que la real. Vacío es válido (`fecha: null`,
 * feature #622): no siempre se conoce.
 */
export function interpretarFechaNacimiento(
  texto: string,
  hoyISO: string = fechaHoyEnZonaClub().fechaISO
): { fecha: FechaNacimiento | null; error: null } | { fecha: null; error: string } {
  const limpio = texto.trim()
  const error = (mensaje: string) => ({ fecha: null, error: mensaje })

  if (!limpio) return { fecha: null, error: null }

  let fecha: FechaNacimiento
  const soloAnio = REGEX_ANIO.exec(limpio)
  const completa = REGEX_FECHA.exec(limpio)

  if (soloAnio) {
    fecha = { fechaISO: `${soloAnio[1]}-12-31`, soloAnio: true }
  } else if (completa) {
    const [, dia, mes, anio] = completa
    const fechaISO = `${anio}-${mes.padStart(2, '0')}-${dia.padStart(2, '0')}`
    const comprobacion = new Date(`${fechaISO}T00:00:00Z`)
    if (Number.isNaN(comprobacion.getTime()) || comprobacion.toISOString().slice(0, 10) !== fechaISO) {
      return error('La fecha de nacimiento no existe.')
    }
    fecha = { fechaISO, soloAnio: false }
  } else {
    return error('Escribe la fecha de nacimiento como año (2012) o fecha completa (01/07/2012).')
  }

  const anio = Number(fecha.fechaISO.slice(0, 4))
  if (anio < 1900 || fecha.fechaISO.slice(0, 4) > hoyISO.slice(0, 4) || (!fecha.soloAnio && fecha.fechaISO > hoyISO)) {
    return error('La fecha de nacimiento no puede ser futura ni anterior a 1900.')
  }

  return { fecha, error: null }
}

/** Años cumplidos en `hoyISO` (ambas fechas en formato "AAAA-MM-DD"). */
export function calcularEdad(fechaISO: string, hoyISO: string = fechaHoyEnZonaClub().fechaISO): number {
  const edad = Number(hoyISO.slice(0, 4)) - Number(fechaISO.slice(0, 4))
  return hoyISO.slice(5) < fechaISO.slice(5) ? edad - 1 : edad
}

/**
 * Un menor de 14 no puede tener cuenta propia (art. 7 LOPDGDD). Sin fecha
 * cuenta como menor, mismo criterio que el acuse de la #578: tratarlo como
 * mayor sin saberlo es el error que no se puede deshacer — salvo que el
 * admin haya declarado que ya los ha cumplido (`mayorDe14SinFecha`,
 * feature #622). Con fecha, la declaración no cuenta: manda la fecha.
 */
export function puedeTenerCuentaPropia(
  fechaISO: string | null,
  mayorDe14SinFecha: boolean,
  hoyISO: string = fechaHoyEnZonaClub().fechaISO
): boolean {
  if (fechaISO === null) return mayorDe14SinFecha
  return calcularEdad(fechaISO, hoyISO) >= EDAD_MINIMA_CUENTA_PROPIA
}

/** "2012" si solo se conoce el año; si no, "01/07/2012". */
export function formatearFechaNacimiento(fechaISO: string, soloAnio: boolean): string {
  const [anio, mes, dia] = fechaISO.slice(0, 10).split('-')
  return soloAnio ? anio : `${dia}/${mes}/${anio}`
}
