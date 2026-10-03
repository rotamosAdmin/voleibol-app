/**
 * Navegación con carga completa de la página, sin el router del cliente.
 * Para salir de una pantalla a la que el proxy redirige (cambio de
 * contraseña inicial, acuse de privacidad): el router tiene cacheado que "/"
 * lleva a esa misma pantalla y un router.push('/') no saldría de ella. Una
 * carga nueva vuelve a pasar por proxy.ts. En su propio módulo para poder
 * simularla en los tests (jsdom no deja redefinir window.location).
 */
export function navegarConCargaCompleta(ruta: string): void {
  window.location.assign(ruta)
}
