import { connection } from 'next/server'
import { obtenerPatrocinadoresAMostrar } from '@/lib/obtenerPatrocinadores'
import { datosSeguros } from '@/lib/actions/erroresBD'
import type { PatrocinadorContacto } from '@/lib/patrocinadores'
import BotonPatrocinadores from './BotonPatrocinadores'

/**
 * «Patrocinadores» de la cabecera de Admin, Entrenador, Deportista y Familia
 * (feature #814): los layouts lo pasan en `acciones` de `AppLayout`, a la
 * izquierda del usuario, dentro de su propio `<Suspense fallback={null}>`
 * para que la cabecera no espere a esta consulta. Sin patrocinadores activos
 * no pinta nada, y un error al cargarlos tampoco (se registra). Los cambios
 * de Ajustes › Patrocinadores llegan con su `revalidatePath('/', 'layout')`.
 */
export default async function PatrocinadoresCabecera() {
  // Feature #819: con «Orden aleatorio», un orden nuevo en cada petición.
  await connection()
  let patrocinadores: PatrocinadorContacto[]
  try {
    patrocinadores = (await obtenerPatrocinadoresAMostrar()).map(
      ({ id, nombre, logoUrl, web, descripcion, direccion, personaContacto, email, telefono, destinoLogo, accionContacto }) => ({
        id, nombre, logoUrl, web, descripcion, direccion, personaContacto, email, telefono, destinoLogo, accionContacto,
      })
    )
  } catch (error) {
    console.error('No se pudieron cargar los patrocinadores de la cabecera:', datosSeguros(error))
    return null
  }
  if (patrocinadores.length === 0) return null
  return <BotonPatrocinadores patrocinadores={patrocinadores} />
}
