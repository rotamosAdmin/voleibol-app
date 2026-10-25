import { NextResponse } from 'next/server'
import { obtenerDatosPublicosLiga, type TipoDatosLiga } from './apiPublicaDb'
import { origenActual } from '@/lib/origenPeticion'

/**
 * Cuerpo común de las tres rutas públicas de liga (feature #834): 404 si la
 * liga o la edición no existen, 200 con caché HTTP corta si existen. Los
 * clientes pueden servirla un minuto sin preguntar y hasta cinco mientras se
 * revalida.
 */
const CACHE = 'public, s-maxage=60, stale-while-revalidate=300'

export async function respuestaApiLiga(
  tipo: TipoDatosLiga,
  params: Promise<{ liga: string; edicion: string }>
): Promise<NextResponse> {
  const { liga, edicion } = await params
  try {
    const datos = await obtenerDatosPublicosLiga(tipo as 'jornadas', liga, edicion, await origenActual())
    if (!datos) return NextResponse.json({ error: 'Liga o edición no encontrada' }, { status: 404 })
    return NextResponse.json(datos, { headers: { 'Cache-Control': CACHE } })
  } catch (error) {
    console.error(`Error en la API pública de liga (${tipo}):`, error)
    return NextResponse.json({ error: 'No se han podido obtener los datos' }, { status: 500 })
  }
}
