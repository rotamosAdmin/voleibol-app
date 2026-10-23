import { redirect } from 'next/navigation'
import VistaCalendarioEquipos from '@/components/cuadrante/VistaCalendarioEquipos'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { obtenerIdentidad } from '@/lib/auth/roles'
import { obtenerFichaDeportista } from '@/lib/deportista/obtenerFichaDeportista'
import { obtenerSemanaEntrenamientos } from '@/lib/calendario/obtenerSemanaEntrenamientos'
import { semanaSolicitada } from '@/lib/calendario/parametrosCuadrante'
import { exigirPermiso } from '@/lib/auth/permisos'

export default async function PaginaCalendarioDeportista({
  searchParams,
}: {
  searchParams: Promise<{ inicio?: string }>
}) {
  await exigirPermiso('accederDeportista')
  const sp = await searchParams
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) redirect('/login')

  const identidad = await obtenerIdentidad(usuarioId)
  if (!identidad) redirect('/login')

  const ficha = await obtenerFichaDeportista(identidad.personaId, usuarioId)
  if (!ficha) redirect('/login')

  const equipoIds = ficha.equipos.map((e) => e.id)

  const { inicioSemana } = await semanaSolicitada(sp.inicio)
  const { dias, error } = await obtenerSemanaEntrenamientos(equipoIds, inicioSemana, usuarioId, [identidad.personaId])

  return (
    <VistaCalendarioEquipos
      basePath="/deportista/calendario"
      subtitulo="Entrenamientos y partidos de tus equipos, semana a semana"
      inicioSemana={inicioSemana}
      dias={dias}
      error={error}
      sinEquipos={
        equipoIds.length === 0
          ? {
              titulo: 'Sin equipo todavía',
              descripcion: 'Todavía no perteneces a ningún equipo, así que no hay entrenamientos ni partidos que mostrar aquí.',
            }
          : undefined
      }
      descripcionSinEventos="No hay entrenamientos ni partidos previstos para tu equipo en estos días."
    />
  )
}
