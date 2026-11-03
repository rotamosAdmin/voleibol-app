// Lectura de CSV compartida por las importaciones de Administración
// (horarios planificados y, desde la feature #637, deportistas).

// Parser de CSV sencillo, admite campos entre comillas con el separador
// dentro. El separador se recibe como parámetro (";" para el formato
// español de Excel, "," para el formato internacional).
export function parsearCSV(texto: string, separador: string): string[][] {
  const filas: string[][] = []
  let fila: string[] = []
  let campo = ''
  let dentroComillas = false

  for (let i = 0; i < texto.length; i++) {
    const c = texto[i]
    if (dentroComillas) {
      if (c === '"' && texto[i + 1] === '"') { campo += '"'; i++ }
      else if (c === '"') { dentroComillas = false }
      else { campo += c }
    } else {
      if (c === '"') dentroComillas = true
      else if (c === separador) { fila.push(campo); campo = '' }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && texto[i + 1] === '\n') i++
        fila.push(campo); campo = ''
        if (fila.some((v) => v !== '')) filas.push(fila)
        fila = []
      } else { campo += c }
    }
  }
  if (campo !== '' || fila.length > 0) { fila.push(campo); filas.push(fila) }
  return filas
}

// Detecta si el archivo usa ";" (formato español/Excel) o "," (formato
// internacional), mirando solo la primera línea (la cabecera).
export function detectarSeparador(texto: string): string {
  const primeraLinea = texto.split(/\r?\n/)[0] ?? ''
  const puntosYComa = (primeraLinea.match(/;/g) ?? []).length
  const comas = (primeraLinea.match(/,/g) ?? []).length
  return puntosYComa >= comas ? ';' : ','
}

/**
 * Quita el BOM (marcador de codificación) si el archivo lo trae y lo parte
 * en filas con el separador detectado. La primera fila es la cabecera.
 */
export function leerCSV(contenido: string): string[][] {
  const textoLimpio = contenido.replace(/^﻿/, '')
  return parsearCSV(textoLimpio, detectarSeparador(textoLimpio))
}

/**
 * Celda de un CSV que genera la app (techdebt #1043): entre comillas, con
 * las comillas internas dobladas, y con un `'` delante si empieza por `=`,
 * `+`, `-`, `@`, tabulador o retorno, para que Excel no ejecute como fórmula
 * un nombre de equipo, pabellón o persona.
 */
export function celdaCSV(valor: string): string {
  const neutralizado = /^[=+\-@\t\r]/.test(valor) ? `'${valor}` : valor
  return `"${neutralizado.replace(/"/g, '""')}"`
}

/** Descarga en el navegador un CSV con BOM (para que Excel lea bien las tildes) y saltos de línea CRLF. */
export function descargarCSV(nombreArchivo: string, lineas: string[]) {
  const contenido = '﻿' + lineas.join('\r\n')
  const blob = new Blob([contenido], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const enlace = document.createElement('a')
  enlace.href = url
  enlace.download = nombreArchivo
  enlace.click()
  URL.revokeObjectURL(url)
}
