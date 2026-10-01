'use client'

import { useState } from 'react'
import MisEquiposEntrenador from './MisEquiposEntrenador'
import AsistenciaEquipoEntrenador from './AsistenciaEquipoEntrenador'
import ClasificacionEntrenador from './ClasificacionEntrenador'
import type { EquipoConDetalleEntrenador } from '@/lib/entrenador/obtenerMisEquiposEntrenador'
import type { ResumenAsistenciaEntrenador } from '@/lib/entrenador/obtenerResumenAsistenciaEntrenador'
import type { AsistenciaJugadora } from '@/lib/entrenador/obtenerAsistenciaEventoEntrenador'
import type { MiEquipoDeportista } from '@/lib/deportista/obtenerMiEquipoDeportista'
import type { ClasificacionDeEquipo } from '@/lib/competiciones/obtenerClasificaciones'
import type { ResultadosDeEquipo } from '@/lib/competiciones/obtenerResultados'

type BloqueEquiposEntrenadorProps = {
  equipos: EquipoConDetalleEntrenador[]
  resumenAsistencia: ResumenAsistenciaEntrenador
  clasificaciones: ClasificacionDeEquipo[]
  resultados: ResultadosDeEquipo[]
  /** Server Action `cargarDetalleEquipoEntrenador` (app/entrenador/actions.ts). */
  onCargarDetalle: (equipoId: string) => Promise<MiEquipoDeportista | null>
  /** Server Action `cargarAsistenciaEventoEntrenador` (app/entrenador/actions.ts). */
  onCargarAsistenciaEvento: (eventoId: string) => Promise<AsistenciaJugadora[] | null>
}

/**
 * Zona central del dashboard de Entrenador (issue #525): "Mis equipos" y
 * "Clasificación" en una columna, "Asistencia del equipo" en la otra, como
 * en `VentanaEntrenador_Desktop.png`. Guarda el filtro de equipo compartido
 * por los tres bloques (`null` = "Todos los equipos"); ningún otro bloque
 * del dashboard lo usa (épica #506: "no existe un equipo activo global").
 *
 * Cada columna es su propia caja (nunca filas compartidas con
 * `row-span`, ver docs/DESIGN.md §"Resumen (épica #377)"). Las alturas se
 * igualan solo con CSS: el grid estira ambas columnas y el último bloque
 * de cada una ocupa el sobrante (`flex-1`).
 */
export default function BloqueEquiposEntrenador({
  equipos,
  resumenAsistencia,
  clasificaciones,
  resultados,
  onCargarDetalle,
  onCargarAsistenciaEvento,
}: BloqueEquiposEntrenadorProps) {
  const [equipoSeleccionadoId, setEquipoSeleccionadoId] = useState<string | null>(null)

  return (
    <div className="grid flex-1 grid-cols-1 gap-4 md:grid-cols-2">
      <div className="flex min-w-0 flex-col gap-4">
        <MisEquiposEntrenador
          equipos={equipos}
          equipoSeleccionadoId={equipoSeleccionadoId}
          onSeleccionar={setEquipoSeleccionadoId}
          onCargarDetalle={onCargarDetalle}
        />
        <div className="flex flex-1 flex-col [&>*]:flex-1">
          <ClasificacionEntrenador
            clasificaciones={clasificaciones}
            resultados={resultados}
            equipos={equipos}
            equipoSeleccionadoId={equipoSeleccionadoId}
            onSeleccionar={setEquipoSeleccionadoId}
          />
        </div>
      </div>
      <div className="flex min-w-0 flex-col [&>*]:flex-1">
        <AsistenciaEquipoEntrenador
          resumen={resumenAsistencia}
          equipos={equipos}
          equipoSeleccionadoId={equipoSeleccionadoId}
          onSeleccionar={setEquipoSeleccionadoId}
          onCargarAsistenciaEvento={onCargarAsistenciaEvento}
        />
      </div>
    </div>
  )
}
