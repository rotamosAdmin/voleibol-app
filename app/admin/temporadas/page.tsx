import { redirect } from 'next/navigation'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { comprobarPermiso, exigirPermiso } from '@/lib/auth/permisos'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import type { TemporadaResumen } from '@/lib/temporadas/datosTemporada'
import { obtenerTemporadas } from '@/lib/temporadas/obtenerTemporadas'
import CabeceraTemporadas from './CabeceraTemporadas'
import SinTemporadaActiva from './SinTemporadaActiva'

/**
 * Entrada de Temporadas (feature #749): lleva a la ficha de la temporada
 * activa (`/admin/temporadas/[id]`, ruta que se conserva porque la enlazan
 * las fichas de deportista y entrenador). Sin temporada activa, la cabecera
 * con el selector y un `EmptyState` para crear o activar una.
 */
export default async function PaginaTemporadas() {
  await exigirPermiso('gestionarDeportivo')
  const usuarioId = await obtenerUsuarioActual()

  const temporadas = usuarioId
    ? await conTransaccion(async (client) => {
        if (!(await comprobarPermiso(client, 'gestionarDeportivo'))) return [] as TemporadaResumen[]
        return obtenerTemporadas(client)
      }, usuarioId)
    : ([] as TemporadaResumen[])

  const activa = temporadas.find((t) => t.activa)
  if (activa) redirect(`/admin/temporadas/${activa.id}`)

  return (
    <div className="flex flex-col gap-6">
      <CabeceraTemporadas temporadas={temporadas} seleccionada={null} />
      <SinTemporadaActiva activables={temporadas.filter((t) => !t.cerrada)} />
    </div>
  )
}
