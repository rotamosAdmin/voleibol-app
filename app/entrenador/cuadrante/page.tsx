import { redirect } from 'next/navigation'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { ordenarPabellonesConCanchas } from '@/lib/ordenarCanchas'
import { cargarCuadranteEntrenador } from '@/lib/calendario/cargarCuadranteEntrenador'
import {
  agruparPartidosPorFecha,
  agruparPuntualesPorFecha,
} from '@/lib/calendario/entradasCuadranteEntrenador'
import { entradasRecurrentesDelDia, mapaSesionesPorOcurrencia } from '@/lib/calendario/construirSemanaCuadrante'
import {
  filtrarEntradasCuadrante,
  filtrosDeCuadrante,
  semanaSolicitada,
  type ParametrosUrlCuadrante,
} from '@/lib/calendario/parametrosCuadrante'
import VistaCuadrante, { diasDelCuadrante } from '@/components/cuadrante/VistaCuadrante'
import { tarjetaEntradaCuadrante, type EntradaCuadrante } from './TarjetaEntradaCuadrante'
import { exigirPermiso } from '@/lib/auth/permisos'

export default async function PaginaCuadranteEntrenador({ searchParams }: { searchParams: Promise<ParametrosUrlCuadrante> }) {
  await exigirPermiso('accederEntrenador')
  const sp = await searchParams
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) redirect('/login')

  const { zona, hoy, inicioSemana, finSemana, diasDeLaSemana } = await semanaSolicitada(sp.inicio)
  const { filtros, sufijo } = filtrosDeCuadrante(sp)

  const {
    pabellonesFiltroSinOrdenar,
    horarios,
    ocurrenciasCanceladas,
    sesionesMaterializadas,
    partidos,
    puntuales,
    entrenadoresFiltro,
    nombrePorEntrenadorId,
    huecoLibrePorSesion,
    huecoLibrePorOcurrencia,
  } = await cargarCuadranteEntrenador({ usuarioId, zona, inicioSemana, finSemana })

  const motivoOcurrenciaPorClave = new Map(
    ocurrenciasCanceladas.map((o) => [`${o.horario_planificado_id}_${o.fecha}`, o.motivo] as const)
  )
  const sesionesPorOcurrencia = mapaSesionesPorOcurrencia(sesionesMaterializadas, zona)

  const puntualesPorFecha = agruparPuntualesPorFecha(puntuales, { zona, nombrePorEntrenadorId, huecoLibrePorSesion })
  const partidosPorFecha = agruparPartidosPorFecha(partidos, { zona, nombrePorEntrenadorId })

  function entradasDelDia(fecha: string) {
    const recurrentesDelDia = entradasRecurrentesDelDia(fecha, horarios, {
      sesionesPorOcurrencia,
      motivoOcurrenciaPorClave,
      nombrePorEntrenadorId,
      huecoLibrePorSesion,
      huecoLibrePorOcurrencia,
      paraAcciones: true,
      zona,
    })

    const todas: EntradaCuadrante[] = [
      ...recurrentesDelDia,
      ...(puntualesPorFecha.get(fecha) ?? []),
      ...(filtros.mostrarPartidos ? partidosPorFecha.get(fecha) ?? [] : []),
    ]

    return filtrarEntradasCuadrante(todas, filtros)
  }

  return (
    <VistaCuadrante
      basePath="/entrenador/cuadrante"
      subtitulo="Entrenamientos de tus equipos, semana a semana"
      inicioSemana={inicioSemana}
      sufijoFiltros={sufijo}
      filtros={filtros}
      pabellones={ordenarPabellonesConCanchas(pabellonesFiltroSinOrdenar) ?? []}
      entrenadores={entrenadoresFiltro ?? []}
      dias={diasDelCuadrante({ diasDeLaSemana, hoy, entradasDelDia, tarjeta: (e) => tarjetaEntradaCuadrante(e, usuarioId) })}
    />
  )
}
