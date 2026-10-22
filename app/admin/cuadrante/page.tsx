import Link from 'next/link'
import { exigirPermiso } from '@/lib/auth/permisos'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { fechaHoyEnZonaClub, sumarDias } from '@/lib/zonaHoraria'
import { ordenarPabellonesConCanchas } from '@/lib/ordenarCanchas'
import { cargarCuadranteAdmin } from '@/lib/calendario/cargarCuadranteAdmin'
import { agruparPartidosAdminPorFecha, agruparPuntualesAdminPorFecha } from '@/lib/calendario/entradasCuadranteAdmin'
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
import { tarjetaEntradaCuadranteAdmin, type EntradaCuadranteAdmin } from './TarjetaEntradaCuadranteAdmin'
import { rangoSemana } from '@/lib/formatoFecha'
import { obtenerZonaClub } from '@/lib/club'

export default async function PaginaCuadrante({
  searchParams,
}: {
  searchParams: Promise<{ inicio?: string; pabellon?: string; cancha?: string; entrenador?: string; partidos?: string }>
}) {
  await exigirPermiso('gestionarDeportivo')
  const sp = await searchParams
  const zona = await obtenerZonaClub()
  const { fechaISO: hoy } = fechaHoyEnZonaClub(zona)
  const inicioSemana = sp.inicio || lunesDeLaSemana(hoy)
  const finSemana = sumarDias(inicioSemana, 6)
  const pabellonFiltro = sp.pabellon || ''
  const canchaFiltro = sp.cancha || ''
  const entrenadorFiltro = sp.entrenador || ''
  // Los entrenamientos recurrentes no se planifican en fin de semana, así
  // que un sábado/domingo sin ningún entrenamiento puntual tampoco se
  // muestra por defecto — solo aparece si el usuario marca "Mostrar
  // partidos" (pensado para cuando los partidos, fuera de alcance del
  // #203, empiecen a aparecer también aquí) o si ese día sí tiene algo real
  // que mostrar (un entrenamiento puntual sí se puede crear en fin de
  // semana y debe verse siempre, se marque o no "Mostrar partidos").
  const mostrarPartidos = sp.partidos === '1'

  const diasDeLaSemana = Array.from({ length: 7 }, (_, i) => sumarDias(inicioSemana, i))

  const sufijoFiltros =
    (pabellonFiltro ? `&pabellon=${pabellonFiltro}` : '') +
    (canchaFiltro ? `&cancha=${canchaFiltro}` : '') +
    (entrenadorFiltro ? `&entrenador=${entrenadorFiltro}` : '') +
    (mostrarPartidos ? '&partidos=1' : '')

  const usuarioId = await obtenerUsuarioActual()

  // Las lecturas de la página en una sola transacción (techdebt #899).
  const [entrenadoresFiltro, datos] = await cargarCuadranteAdmin({ usuarioId, zona, inicioSemana, finSemana })

  const { pabellonesFiltroSinOrdenar, horarios, puntuales, partidos, ocurrenciasCanceladas, sesionesMaterializadas, nombrePorEntrenadorId } = datos
  const pabellonesFiltro = ordenarPabellonesConCanchas(pabellonesFiltroSinOrdenar)
  const error = datos.error

  const ocurrenciasCanceladasPorClave = new Map(
    ocurrenciasCanceladas.map((o) => [`${o.horario_planificado_id}_${o.fecha}`, o.motivo] as const)
  )
  const sesionesPorOcurrencia = mapaSesionesPorOcurrencia(sesionesMaterializadas, zona)

  const puntualesPorFecha = agruparPuntualesAdminPorFecha(puntuales, { zona, nombrePorEntrenadorId })
  const partidosPorFecha = agruparPartidosAdminPorFecha(partidos, { zona, nombrePorEntrenadorId })

  function entradasDelDia(fecha: string) {
    const recurrentesDelDia = entradasRecurrentesDelDia(fecha, horarios, {
      sesionesPorOcurrencia,
      motivoOcurrenciaPorClave: ocurrenciasCanceladasPorClave,
      nombrePorEntrenadorId,
    })

    const todas: EntradaCuadranteAdmin[] = [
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

  const hrefSemana = (inicio: string) => `/admin/cuadrante?inicio=${inicio}${sufijoFiltros}`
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
        contenido: tarjetaEntradaCuadranteAdmin(e),
      })),
    }
  })

  return (
    <div className="flex flex-col gap-6">
      <PageHeader titulo="Cuadrante" subtitulo="Entrenamientos de todos los equipos, semana a semana" />

      <div className="flex flex-wrap items-end justify-between gap-4">
        <SelectorSemanaCuadrante
          rangoTexto={rangoTexto}
          hrefAnterior={hrefSemana(sumarDias(inicioSemana, -7))}
          hrefSiguiente={hrefSemana(sumarDias(inicioSemana, 7))}
          hrefHoy={`/admin/cuadrante${sufijoFiltros ? '?' + sufijoFiltros.slice(1) : ''}`}
        />

        <FiltrosCuadrante
          basePath="/admin/cuadrante"
          inicioSemana={inicioSemana}
          pabellones={pabellonesFiltro ?? []}
          entrenadores={entrenadoresFiltro ?? []}
          pabellonFiltro={pabellonFiltro}
          canchaFiltro={canchaFiltro}
          entrenadorFiltro={entrenadorFiltro}
          mostrarPartidos={mostrarPartidos}
        />
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <a
          href="/api/exportar-horarios"
          className="flex h-9 w-full items-center justify-center rounded-lg border border-line bg-surface px-3 text-sm font-medium font-body text-ink hover:bg-marfil sm:w-auto sm:justify-start"
        >
          Exportar la plantilla semanal completa (CSV)
        </a>
        <Link
          href="/admin/cuadrante/importar"
          className="flex h-9 w-full items-center justify-center rounded-lg border border-line bg-surface px-3 text-sm font-medium font-body text-ink hover:bg-marfil sm:w-auto sm:justify-start"
        >
          Importar horarios planificados desde CSV
        </Link>
      </div>

      {error && <p className="text-sm font-body text-danger">No se ha podido cargar el cuadrante: {error.message}</p>}

      <LeyendaTiposLiga />

      <WeekGrid
        dias={mostrarPartidos ? dias : dias.filter((d) => !d.esFinDeSemana || d.eventos.length > 0)}
        mensajeVacio={mostrarPartidos ? 'Sin entrenamientos ni partidos.' : undefined}
      />

      <p className="text-xs font-body text-text-secondary">
        Los horarios planificados se crean y editan desde la ficha de cada equipo, dentro de su temporada, en{' '}
        <Link href="/admin/temporadas" className="underline">Temporadas</Link>.
      </p>
    </div>
  )
}
