import { datosSeguros } from '@/lib/actions/erroresBD'
import { esBot } from '@/lib/webPublica/esBot'
import { esPaginaVisitas } from '@/lib/webPublica/enviarVisita'
import { ORIGEN_WEB_PUBLICA } from '@/lib/webPublica/formato'
import { registrarVisita } from '@/lib/webPublica/visitas'

const MAXIMO_CUERPO = 512

const sinContenido = () => new Response(null, { status: 204 })

async function leerCuerpo(peticion: Request): Promise<{ slug?: unknown; pagina?: unknown } | null> {
  try {
    const texto = await peticion.text()
    if (texto.length > MAXIMO_CUERPO) return null
    const cuerpo: unknown = JSON.parse(texto)
    return cuerpo && typeof cuerpo === 'object' ? (cuerpo as { slug?: unknown; pagina?: unknown }) : null
  } catch {
    return null
  }
}

// Contador de visitas de la web pública (feature #774). Pública a propósito:
// la llama el navegador de quien abre `rotamos.github.io/<slug>/`, sin sesión.
// Solo admite sumar una visita (no devuelve datos) y descarta con 204, sin
// tocar la base, lo que no sea una visita del club: otro origen, un
// rastreador, otro slug u otra página. El recuento es orientativo; no se
// guarda nada de quien visita (el user agent y el origen solo se miran).
export async function POST(peticion: Request) {
  const slugClub = process.env.WEB_PUBLICA_SLUG?.trim()
  if (!slugClub) return sinContenido()
  if (peticion.headers.get('origin') !== ORIGEN_WEB_PUBLICA) return sinContenido()
  if (esBot(peticion.headers.get('user-agent'))) return sinContenido()

  const cuerpo = await leerCuerpo(peticion)
  if (!cuerpo || cuerpo.slug !== slugClub || !esPaginaVisitas(cuerpo.pagina)) return sinContenido()

  try {
    await registrarVisita(cuerpo.pagina)
  } catch (error) {
    console.error('Error al registrar una visita de la web pública:', datosSeguros(error))
    return new Response(null, { status: 500 })
  }
  return sinContenido()
}
