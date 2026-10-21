import { redirect } from 'next/navigation'
import { CalendarDays } from 'lucide-react'
import PageHeader from '@/components/ui/PageHeader'
import EmptyState from '@/components/ui/EmptyState'
import WeekGrid from '@/components/ui/WeekGrid'
import TrainingCard from '@/components/ui/TrainingCard'
import LeyendaTiposLiga from '@/components/cuadrante/LeyendaTiposLiga'
import SelectorSemanaCuadrante from '@/components/cuadrante/SelectorSemanaCuadrante'
import EtiquetaDiaCuadrante from '@/components/cuadrante/EtiquetaDiaCuadrante'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { obtenerIdentidad } from '@/lib/auth/roles'
import { obtenerFichaDeportista } from '@/lib/deportista/obtenerFichaDeportista'
import { obtenerSemanaEntrenamientos, lunesDeLaSemana } from '@/lib/calendario/obtenerSemanaEntrenamientos'
import { fechaHoyEnZonaClub, sumarDias } from '@/lib/zonaHoraria'
import { obtenerZonaClub } from '@/lib/club'
import { rangoSemana } from '@/lib/formatoFecha'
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

  const zona = await obtenerZonaClub()
  const { fechaISO: hoy } = fechaHoyEnZonaClub(zona)
  const inicioSemana = sp.inicio || lunesDeLaSemana(hoy)
  const finSemana = sumarDias(inicioSemana, 6)
  const hrefSemana = (inicio: string) => `/deportista/calendario?inicio=${inicio}`
  const rangoTexto =
    rangoSemana(inicioSemana, finSemana)

  const { dias: diasDatos, error } = await obtenerSemanaEntrenamientos(equipoIds, inicioSemana, usuarioId, [identidad.personaId])
  const hayEventos = diasDatos.some((d) => d.eventos.length > 0)
  const dias = diasDatos.map((d) => ({
    fecha: d.fecha,
    esHoy: d.esHoy,
    esFinDeSemana: d.esFinDeSemana,
    etiqueta: <EtiquetaDiaCuadrante fecha={d.fecha} esHoy={d.esHoy} />,
    eventos: d.eventos.map((e) => ({
      id: e.id,
      inicioMinutos: e.inicioMinutos,
      finMinutos: e.finMinutos,
      contenido: (
        <TrainingCard
          horaInicio={e.horaInicio}
          horaRango={e.horaRango}
          equipoNombre={e.equipoNombre}
          pabellonNombre={e.pabellonNombre}
          canchaNombre={e.canchaNombre}
          colorFondo={e.colorFondo}
          colorBorde={e.colorBorde}
          entrenadorEtiqueta={e.entrenadorEtiqueta}
          entrenadorVisible
          esPuntual={e.esPuntual}
          cancelada={e.cancelada}
          motivoCancelacion={e.motivoCancelacion}
        />
      ),
    })),
  }))

  return (
    <div className="flex flex-col gap-6">
      <PageHeader titulo="Calendario" subtitulo="Entrenamientos y partidos de tus equipos, semana a semana" />

      {equipoIds.length === 0 ? (
        <EmptyState
          icono={<CalendarDays size={48} className="text-club" />}
          titulo="Sin equipo todavía"
          descripcion="Todavía no perteneces a ningún equipo, así que no hay entrenamientos ni partidos que mostrar aquí."
        />
      ) : (
        <>
          <SelectorSemanaCuadrante
            rangoTexto={rangoTexto}
            hrefAnterior={hrefSemana(sumarDias(inicioSemana, -7))}
            hrefSiguiente={hrefSemana(sumarDias(inicioSemana, 7))}
            hrefHoy="/deportista/calendario"
          />

          {error && <p className="text-sm font-body text-danger">No se ha podido cargar el calendario: {error}</p>}

          <LeyendaTiposLiga />

          {hayEventos ? (
            <WeekGrid dias={dias} />
          ) : (
            <EmptyState
              icono={<CalendarDays size={48} className="text-club" />}
              titulo="Sin entrenamientos ni partidos esta semana"
              descripcion="No hay entrenamientos ni partidos previstos para tu equipo en estos días."
            />
          )}
        </>
      )}
    </div>
  )
}
