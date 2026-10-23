import Link from 'next/link'
import { exigirPermiso } from '@/lib/auth/permisos'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { ordenarPabellonesConCanchas } from '@/lib/ordenarCanchas'
import { cargarCuadranteAdmin } from '@/lib/calendario/cargarCuadranteAdmin'
import { agruparPartidosAdminPorFecha, agruparPuntualesAdminPorFecha } from '@/lib/calendario/entradasCuadranteAdmin'
import { entradasRecurrentesDelDia, mapaSesionesPorOcurrencia } from '@/lib/calendario/construirSemanaCuadrante'
import {
  filtrarEntradasCuadrante,
  filtrosDeCuadrante,
  semanaSolicitada,
  type ParametrosUrlCuadrante,
} from '@/lib/calendario/parametrosCuadrante'
import VistaCuadrante, { diasDelCuadrante } from '@/components/cuadrante/VistaCuadrante'
import { tarjetaEntradaCuadranteAdmin, type EntradaCuadranteAdmin } from './TarjetaEntradaCuadranteAdmin'

const CLASE_ENLACE_CSV =
  'flex h-9 w-full items-center justify-center rounded-lg border border-line bg-surface px-3 text-sm font-medium font-body text-ink hover:bg-marfil sm:w-auto sm:justify-start'

export default async function PaginaCuadrante({ searchParams }: { searchParams: Promise<ParametrosUrlCuadrante> }) {
  await exigirPermiso('gestionarDeportivo')
  const sp = await searchParams
  const { zona, hoy, inicioSemana, finSemana, diasDeLaSemana } = await semanaSolicitada(sp.inicio)
  const { filtros, sufijo } = filtrosDeCuadrante(sp)

  const usuarioId = await obtenerUsuarioActual()

  // Las lecturas de la página en una sola transacción (techdebt #899).
  const [entrenadoresFiltro, datos] = await cargarCuadranteAdmin({ usuarioId, zona, inicioSemana, finSemana })

  const { pabellonesFiltroSinOrdenar, horarios, puntuales, partidos, ocurrenciasCanceladas, sesionesMaterializadas, nombrePorEntrenadorId } = datos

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
      ...(filtros.mostrarPartidos ? partidosPorFecha.get(fecha) ?? [] : []),
    ]

    return filtrarEntradasCuadrante(todas, filtros)
  }

  return (
    <VistaCuadrante
      basePath="/admin/cuadrante"
      subtitulo="Entrenamientos de todos los equipos, semana a semana"
      inicioSemana={inicioSemana}
      sufijoFiltros={sufijo}
      filtros={filtros}
      pabellones={ordenarPabellonesConCanchas(pabellonesFiltroSinOrdenar) ?? []}
      entrenadores={entrenadoresFiltro ?? []}
      dias={diasDelCuadrante({ diasDeLaSemana, hoy, entradasDelDia, tarjeta: tarjetaEntradaCuadranteAdmin })}
      error={datos.error?.message}
      antesDeLaRejilla={
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          <a href="/api/exportar-horarios" className={CLASE_ENLACE_CSV}>
            Exportar la plantilla semanal completa (CSV)
          </a>
          <Link href="/admin/cuadrante/importar" className={CLASE_ENLACE_CSV}>
            Importar horarios planificados desde CSV
          </Link>
        </div>
      }
      despuesDeLaRejilla={
        <p className="text-xs font-body text-text-secondary">
          Los horarios planificados se crean y editan desde la ficha de cada equipo, dentro de su temporada, en{' '}
          <Link href="/admin/temporadas" className="underline">Temporadas</Link>.
        </p>
      }
    />
  )
}
