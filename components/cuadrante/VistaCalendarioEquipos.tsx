import { CalendarDays } from 'lucide-react'
import PageHeader from '@/components/ui/PageHeader'
import EmptyState from '@/components/ui/EmptyState'
import WeekGrid from '@/components/ui/WeekGrid'
import TrainingCard from '@/components/ui/TrainingCard'
import LeyendaTiposLiga from '@/components/cuadrante/LeyendaTiposLiga'
import SelectorSemanaCuadrante from '@/components/cuadrante/SelectorSemanaCuadrante'
import EtiquetaDiaCuadrante from '@/components/cuadrante/EtiquetaDiaCuadrante'
import { sumarDias } from '@/lib/zonaHoraria'
import { rangoSemana } from '@/lib/formatoFecha'
import type { DiaSemana } from '@/lib/calendario/obtenerSemanaEntrenamientos'

/**
 * Pantalla «Calendario» de Deportista y Familia: la misma semana de
 * entrenamientos y partidos de los equipos de quien mira (los suyos, o los de
 * sus hijos). Cada área aporta los textos de su caso y, si no hay equipos
 * que mostrar, el estado vacío (`sinEquipos`, con `EmptyState`); la carga y
 * a quién pertenecen los eventos las decide la página.
 */
export default function VistaCalendarioEquipos({
  basePath,
  subtitulo,
  inicioSemana,
  dias: diasDatos,
  error,
  sinEquipos,
  descripcionSinEventos,
}: {
  basePath: string
  subtitulo: string
  inicioSemana: string
  dias: DiaSemana[]
  error?: string | null
  /** Hay algo por lo que no se puede mostrar el calendario (sin equipo, sin hijos…): su estado vacío. */
  sinEquipos?: { titulo: string; descripcion: string }
  descripcionSinEventos: string
}) {
  const hrefSemana = (inicio: string) => `${basePath}?inicio=${inicio}`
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
      <PageHeader titulo="Calendario" subtitulo={subtitulo} />

      {sinEquipos ? (
        <EmptyState icono={<CalendarDays size={48} className="text-club" />} titulo={sinEquipos.titulo} descripcion={sinEquipos.descripcion} />
      ) : (
        <>
          <SelectorSemanaCuadrante
            rangoTexto={rangoSemana(inicioSemana, sumarDias(inicioSemana, 6))}
            hrefAnterior={hrefSemana(sumarDias(inicioSemana, -7))}
            hrefSiguiente={hrefSemana(sumarDias(inicioSemana, 7))}
            hrefHoy={basePath}
          />

          {error && <p className="text-sm font-body text-danger">No se ha podido cargar el calendario: {error}</p>}

          <LeyendaTiposLiga />

          {hayEventos ? (
            <WeekGrid dias={dias} />
          ) : (
            <EmptyState
              icono={<CalendarDays size={48} className="text-club" />}
              titulo="Sin entrenamientos ni partidos esta semana"
              descripcion={descripcionSinEventos}
            />
          )}
        </>
      )}
    </div>
  )
}
