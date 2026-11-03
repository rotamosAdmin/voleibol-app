import { connection } from 'next/server'
import { obtenerPatrocinadoresAMostrar } from '@/lib/obtenerPatrocinadores'
import { datosSeguros } from '@/lib/actions/erroresBD'
import type { PatrocinadorVisible } from '@/lib/patrocinadores'
import FranjaPatrocinadores from './FranjaPatrocinadores'

/**
 * Franja de patrocinadores al final de las pantallas de Admin, Entrenador,
 * Deportista y Familia (feature #815, opción «Footer» del mockup
 * `docs/mockups/ads/Visualizacion_Patrocinadores.png`): los layouts lo
 * pasan en `patrocinadores` de `AppLayout`, en su propio
 * `<Suspense fallback={null}>`, para que el contenido no espere a esta
 * consulta. Va en el flujo de la página, no flota.
 *
 * La franja la pinta `FranjaPatrocinadores` (también en la web pública,
 * bugfix #823): sin patrocinadores activos, o si fallan al cargarse (se
 * registra), no pinta nada y no queda una franja vacía. Al navegador solo le llega lo necesario
 * para el logotipo, no el contacto.
 */
export default async function PatrocinadoresPie() {
  // Feature #819: con «Orden aleatorio», un orden nuevo en cada petición.
  await connection()
  let patrocinadores: PatrocinadorVisible[]
  try {
    patrocinadores = (await obtenerPatrocinadoresAMostrar()).map(
      ({ id, nombre, logoUrl, web, destinoLogo }) => ({ id, nombre, logoUrl, web, destinoLogo })
    )
  } catch (error) {
    console.error('No se pudieron cargar los patrocinadores del pie:', datosSeguros(error))
    return null
  }
  if (patrocinadores.length === 0) return null
  return <FranjaPatrocinadores patrocinadores={patrocinadores} />
}
