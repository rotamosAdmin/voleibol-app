import { redirect } from 'next/navigation'
import VistaCalendarioEquipos from '@/components/cuadrante/VistaCalendarioEquipos'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { obtenerIdentidad } from '@/lib/auth/roles'
import { obtenerHijosFamilia } from '@/lib/familia/obtenerHijosFamilia'
import { obtenerSemanaEntrenamientos } from '@/lib/calendario/obtenerSemanaEntrenamientos'
import { semanaSolicitada } from '@/lib/calendario/parametrosCuadrante'
import { exigirPermiso } from '@/lib/auth/permisos'

export default async function PaginaCalendarioFamilia({
  searchParams,
}: {
  searchParams: Promise<{ inicio?: string }>
}) {
  await exigirPermiso('accederFamilia')
  const sp = await searchParams
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) redirect('/login')

  const identidad = await obtenerIdentidad(usuarioId)
  if (!identidad) redirect('/login')

  const hijos = await obtenerHijosFamilia(identidad.personaId, usuarioId)
  // Deduplicado: dos hermanos en el mismo equipo comparten el mismo
  // entrenamiento, no dos tarjetas iguales.
  const equipoIds = [...new Set(hijos.flatMap((h) => h.equipos.map((e) => e.id)))]

  const { inicioSemana } = await semanaSolicitada(sp.inicio)
  const { dias, error } = await obtenerSemanaEntrenamientos(
    equipoIds,
    inicioSemana,
    usuarioId,
    hijos.map((h) => h.id)
  )

  return (
    <VistaCalendarioEquipos
      basePath="/familia/calendario"
      subtitulo="Entrenamientos y partidos de tus hijos/as, semana a semana"
      inicioSemana={inicioSemana}
      dias={dias}
      error={error}
      sinEquipos={
        hijos.length === 0
          ? {
              titulo: 'Sin hijos vinculados',
              descripcion: 'Todavía no tienes ningún hijo/a vinculado, así que no hay entrenamientos ni partidos que mostrar aquí.',
            }
          : equipoIds.length === 0
            ? {
                titulo: 'Sin equipo todavía',
                descripcion: 'Tus hijos/as todavía no pertenecen a ningún equipo, así que no hay entrenamientos ni partidos que mostrar aquí.',
              }
            : undefined
      }
      descripcionSinEventos="No hay entrenamientos ni partidos previstos para tus hijos/as en estos días."
    />
  )
}
