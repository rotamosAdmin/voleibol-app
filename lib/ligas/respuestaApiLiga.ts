import { NextResponse } from 'next/server'
import { obtenerDatosPublicosLiga, type TipoDatosLiga } from './apiPublicaDb'
import { origenActual } from '@/lib/origenPeticion'
import { datosSeguros } from '@/lib/actions/erroresBD'

/**
 * Cuerpo común de las tres rutas públicas de liga (feature #834): 404 si la
 * liga o la edición no existen, 200 con caché HTTP corta si existen. Los
 * clientes pueden servirla un minuto sin preguntar y hasta cinco mientras se
 * revalida. El 404 también se guarda un minuto (techdebt #1039): una edición
 * inexistente pedida en bucle no llega a la base más de una vez por minuto y
 * por URL; sin `stale-while-revalidate`, para que una edición recién creada
 * aparezca enseguida.
 */
const CACHE = 'public, s-maxage=60, stale-while-revalidate=300'
const CACHE_NO_ENCONTRADA = 'public, s-maxage=60'

export async function respuestaApiLiga(
  tipo: TipoDatosLiga,
  params: Promise<{ liga: string; edicion: string }>
): Promise<NextResponse> {
  const { liga, edicion } = await params
  try {
    const datos = await obtenerDatosPublicosLiga(tipo as 'jornadas', liga, edicion, await origenActual())
    if (!datos) {
      return NextResponse.json({ error: 'Liga o edición no encontrada' }, { status: 404, headers: { 'Cache-Control': CACHE_NO_ENCONTRADA } })
    }
    return NextResponse.json(datos, { headers: { 'Cache-Control': CACHE } })
  } catch (error) {
    console.error(`Error en la API pública de liga (${tipo}):`, datosSeguros(error))
    return NextResponse.json({ error: 'No se han podido obtener los datos' }, { status: 500 })
  }
}
