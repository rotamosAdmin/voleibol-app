import { connection } from 'next/server'
import { obtenerPatrocinadoresAMostrar } from '@/lib/obtenerPatrocinadores'
import { datosSeguros } from '@/lib/actions/erroresBD'
import type { PatrocinadorVisible } from '@/lib/patrocinadores'
import CarruselPatrocinadores from './CarruselPatrocinadores'

/**
 * Patrocinadores activos bajo el formulario de login (feature #813, mockup
 * `docs/mockups/ads/Patrocinadores_Login.png`). La página lo monta en su
 * propio `<Suspense fallback={null}>`: el formulario no espera a esta
 * consulta. Sin patrocinadores activos no pinta nada, y un error al
 * cargarlos tampoco (se registra y el login sigue funcionando).
 *
 * Al navegador solo le llega lo necesario para el logotipo, no el contacto.
 */
export default async function PatrocinadoresLogin() {
  // Feature #819: con «Orden aleatorio», un orden nuevo en cada petición.
  await connection()
  let patrocinadores: PatrocinadorVisible[]
  try {
    patrocinadores = (await obtenerPatrocinadoresAMostrar()).map(
      ({ id, nombre, logoUrl, web, destinoLogo }) => ({ id, nombre, logoUrl, web, destinoLogo })
    )
  } catch (error) {
    console.error('No se pudieron cargar los patrocinadores del login:', datosSeguros(error))
    return null
  }
  if (patrocinadores.length === 0) return null
  return <CarruselPatrocinadores patrocinadores={patrocinadores} />
}
