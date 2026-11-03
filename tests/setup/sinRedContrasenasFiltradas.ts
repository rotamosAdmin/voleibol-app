/**
 * Los tests no consultan Have I Been Pwned de verdad (techdebt #1042): fijar
 * una contraseña (`comprobarContrasenaElegida`) pide su rango por red, y en
 * CI eso haría depender los tests de un servicio externo. Aquí `fetch`
 * responde a esa URL con un rango vacío (ninguna contraseña filtrada) y deja
 * pasar el resto. Un test que necesite otra respuesta la da con
 * `vi.stubGlobal('fetch', …)`, que sustituye a este envoltorio mientras dura.
 * Cargado como setupFile del proyecto «integracion».
 */
const URL_HIBP = 'https://api.pwnedpasswords.com/'
const fetchReal = globalThis.fetch

function urlDe(entrada: Parameters<typeof fetch>[0]): string {
  if (typeof entrada === 'string') return entrada
  return entrada instanceof URL ? entrada.href : entrada.url
}

globalThis.fetch = ((entrada: Parameters<typeof fetch>[0], init?: RequestInit) =>
  urlDe(entrada).startsWith(URL_HIBP) ? Promise.resolve(new Response('', { status: 200 })) : fetchReal(entrada, init)) as typeof fetch
