import { redirect } from 'next/navigation'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { fechaHoyEnZonaClub, sumarDias } from '@/lib/zonaHoraria'
import { ordenarPabellonesConCanchas } from '@/lib/ordenarCanchas'
import { cargarCuadranteEntrenador } from '@/lib/calendario/cargarCuadranteEntrenador'
import {
  agruparPartidosPorFecha,
  agruparPuntualesPorFecha,
} from '@/lib/calendario/entradasCuadranteEntrenador'
import {
  lunesDeLaSemana,
  entradasRecurrentesDelDia,
  mapaSesionesPorOcurrencia,
  ocupaCancha,
} from '@/lib/calendario/construirSemanaCuadrante'
import PageHeader from '@/components/ui/PageHeader'
import WeekGrid from '@/components/ui/WeekGrid'
import SelectorSemanaCuadrante from '@/components/cuadrante/SelectorSemanaCuadrante'
import FiltrosCuadrante from '@/components/cuadrante/FiltrosCuadrante'
import LeyendaTiposLiga from '@/components/cuadrante/LeyendaTiposLiga'
import EtiquetaDiaCuadrante from '@/components/cuadrante/EtiquetaDiaCuadrante'
import { tarjetaEntradaCuadrante, type EntradaCuadrante } from './TarjetaEntradaCuadrante'
import { rangoSemana } from '@/lib/formatoFecha'
import { obtenerZonaClub } from '@/lib/club'
import { exigirPermiso } from '@/lib/auth/permisos'

export default async function PaginaCuadranteEntrenador({
  searchParams,
}: {
  searchParams: Promise<{ inicio?: string; pabellon?: string; cancha?: string; entrenador?: string; partidos?: string }>
}) {
  await exigirPermiso('accederEntrenador')
  const sp = await searchParams
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) redirect('/login')

  const zona = await obtenerZonaClub()
  const { fechaISO: hoy } = fechaHoyEnZonaClub(zona)
  const inicioSemana = sp.inicio || lunesDeLaSemana(hoy)
  const finSemana = sumarDias(inicioSemana, 6)
  const diasDeLaSemana = Array.from({ length: 7 }, (_, i) => sumarDias(inicioSemana, i))
  const pabellonFiltro = sp.pabellon || ''
  const canchaFiltro = sp.cancha || ''
  const entrenadorFiltro = sp.entrenador || ''
  // Los entrenamientos no se planifican en fin de semana — se ocultan por
  // defecto y solo se muestran (vacíos, hoy) si el usuario marca "Mostrar
  // partidos", pensado para cuando los partidos (fuera de alcance del
  // #203) empiecen a aparecer también aquí (issue #203, comprobación
  // manual).
  const mostrarPartidos = sp.partidos === '1'

  const sufijoFiltros =
    (pabellonFiltro ? `&pabellon=${pabellonFiltro}` : '') +
    (canchaFiltro ? `&cancha=${canchaFiltro}` : '') +
    (entrenadorFiltro ? `&entrenador=${entrenadorFiltro}` : '') +
    (mostrarPartidos ? '&partidos=1' : '')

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

  const pabellonesFiltro = ordenarPabellonesConCanchas(pabellonesFiltroSinOrdenar)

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
      ...(mostrarPartidos ? partidosPorFecha.get(fecha) ?? [] : []),
    ]

    return todas.filter((e) => {
      if (pabellonFiltro && e.cancha?.pabellones?.id !== pabellonFiltro) return false
      if (canchaFiltro && !ocupaCancha(e.cancha, canchaFiltro)) return false
      if (entrenadorFiltro && e.entrenadorId !== entrenadorFiltro) return false
      return true
    })
  }

  const hrefSemana = (inicio: string) => `/entrenador/cuadrante?inicio=${inicio}${sufijoFiltros}`
  const rangoTexto =
    rangoSemana(inicioSemana, finSemana)

  const dias = diasDeLaSemana.map((fecha) => {
    const entradas = entradasDelDia(fecha)
    const esHoy = fecha === hoy
    const diaSemanaNum = new Date(`${fecha}T12:00:00`).getDay()

    return {
      fecha,
      esHoy,
      esFinDeSemana: diaSemanaNum === 0 || diaSemanaNum === 6,
      etiqueta: <EtiquetaDiaCuadrante fecha={fecha} esHoy={esHoy} />,
      eventos: entradas.map((e) => ({
        id: `${e.tipo}-${e.id}`,
        inicioMinutos: e.inicioMinutos,
        finMinutos: e.finMinutos,
        contenido: tarjetaEntradaCuadrante(e, usuarioId),
      })),
    }
  })

  return (
    <div className="flex flex-col gap-6">
      <PageHeader titulo="Cuadrante" subtitulo="Entrenamientos de tus equipos, semana a semana" />

      <div className="flex flex-wrap items-end justify-between gap-4">
        <SelectorSemanaCuadrante
          rangoTexto={rangoTexto}
          hrefAnterior={hrefSemana(sumarDias(inicioSemana, -7))}
          hrefSiguiente={hrefSemana(sumarDias(inicioSemana, 7))}
          hrefHoy={`/entrenador/cuadrante${sufijoFiltros ? '?' + sufijoFiltros.slice(1) : ''}`}
        />

        <FiltrosCuadrante
          basePath="/entrenador/cuadrante"
          inicioSemana={inicioSemana}
          pabellones={pabellonesFiltro ?? []}
          entrenadores={entrenadoresFiltro ?? []}
          pabellonFiltro={pabellonFiltro}
          canchaFiltro={canchaFiltro}
          entrenadorFiltro={entrenadorFiltro}
          mostrarPartidos={mostrarPartidos}
        />
      </div>

      <LeyendaTiposLiga />

      <WeekGrid
        dias={mostrarPartidos ? dias : dias.filter((d) => !d.esFinDeSemana)}
        mensajeVacio={mostrarPartidos ? 'Sin entrenamientos ni partidos.' : undefined}
      />
    </div>
  )
}
