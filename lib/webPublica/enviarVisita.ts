/** Páginas de la web pública que cuentan visitas. */
export const PAGINAS_VISITAS = ['partidos', 'clasificacion'] as const
export type PaginaVisitas = (typeof PAGINAS_VISITAS)[number]

export function esPaginaVisitas(valor: unknown): valor is PaginaVisitas {
  return (PAGINAS_VISITAS as readonly unknown[]).includes(valor)
}

/**
 * Avisa a la app de que se ha abierto una página de la web pública (feature
 * #774). Sin cookies ni almacenamiento: solo el slug y la página, en una
 * petición `no-cors` de cuerpo `text/plain` (una petición simple, sin
 * preflight ni cabeceras CORS) y sin credenciales. Si falla, la web sigue
 * igual: ni se espera ni se muestra nada.
 */
export function enviarVisitaWebPublica(appUrl: string | undefined, slug: string, pagina: PaginaVisitas): void {
  if (!appUrl) return
  try {
    fetch(`${appUrl.replace(/\/+$/, '')}/api/visitas-web-publica`, {
      method: 'POST',
      mode: 'no-cors',
      credentials: 'omit',
      keepalive: true,
      headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
      body: JSON.stringify({ slug, pagina }),
    }).catch(() => {})
  } catch {
    // Sin red o navegador sin `fetch`: la visita no se cuenta.
  }
}
