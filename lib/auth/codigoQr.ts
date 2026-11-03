import qrcode from 'qrcode-generator'

/** Un código QR como trazado SVG: `tamano` módulos de lado y un `path` con un cuadrado por módulo oscuro. */
export type CodigoQr = { tamano: number; path: string }

/**
 * QR del enlace `otpauth://` del alta de la verificación en dos pasos
 * (techdebt #1056). Se calcula en el servidor y se pinta como un `<svg>`
 * normal: ni imagen de otro origen ni `data:` que la CSP tenga que admitir.
 * Corrección de errores baja: se lee en una pantalla, sin manchas ni
 * dobleces, y así el QR tiene menos módulos, más grandes para la cámara.
 */
export function codigoQr(texto: string): CodigoQr {
  const qr = qrcode(0, 'L')
  qr.addData(texto)
  qr.make()
  const tamano = qr.getModuleCount()
  let path = ''
  for (let fila = 0; fila < tamano; fila++) {
    for (let columna = 0; columna < tamano; columna++) {
      if (qr.isDark(fila, columna)) path += `M${columna} ${fila}h1v1h-1z`
    }
  }
  return { tamano, path }
}
