import { notFound } from 'next/navigation'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { comprobarPermiso, exigirPermiso } from '@/lib/auth/permisos'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import type { TemporadaResumen } from '@/lib/temporadas/datosTemporada'
import { obtenerTemporadas } from '@/lib/temporadas/obtenerTemporadas'
import {
  obtenerCatalogoOrganizadores,
  obtenerOrganizadoresDeTemporada,
  type OrganizadorDeTemporada,
} from '@/lib/temporadas/organizadoresDeTemporada'
import type { OrganizadorCatalogo } from '@/lib/temporadas/organizadoresTemporada'
import { obtenerEquiposDeTemporada, type EquipoTemporada } from '@/lib/temporadas/equiposDeTemporada'
import BloqueEquiposTemporada from './BloqueEquiposTemporada'
import CabeceraTemporadas from '../CabeceraTemporadas'
import FranjaTemporada from './FranjaTemporada'
import ConfiguracionTemporada from './ConfiguracionTemporada'
import type { EquipoOpcion } from '@/lib/partidos/gestionPartidos'
import {
  obtenerCatalogoCompeticiones,
  obtenerProveedoresDeTemporada,
  type CatalogoOpcion,
  type CompeticionRow,
  type ProveedorOpcion,
} from '@/lib/temporadas/competicionesDeTemporada'
import { obtenerCompeticionesDeTemporada } from '@/lib/temporadas/obtenerCompeticionesDeTemporada'
import BloqueCompeticionesTemporada from './BloqueCompeticionesTemporada'

export default async function PaginaDetalleTemporada({ params }: { params: Promise<{ id: string }> }) {
  await exigirPermiso('gestionarDeportivo')
  const { id } = await params
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) notFound()

  const {
    temporadas,
    temporada,
    equipos,
    equipoOpciones,
    competiciones,
    proveedores,
    catalogo,
    catalogoOrganizadores,
    organizadores,
  } = await conTransaccion(async (client) => {
    const vacio = {
      temporadas: [] as TemporadaResumen[],
      temporada: null as TemporadaResumen | null,
      equipos: [] as EquipoTemporada[],
      equipoOpciones: [] as EquipoOpcion[],
      competiciones: [] as CompeticionRow[],
      proveedores: [] as ProveedorOpcion[],
      catalogo: [] as CatalogoOpcion[],
      catalogoOrganizadores: [] as OrganizadorCatalogo[],
      organizadores: [] as OrganizadorDeTemporada[],
    }

    if (!(await comprobarPermiso(client, 'gestionarDeportivo'))) return vacio

    // Feature #749: todas, para el selector de la cabecera; la consultada sale de ahí.
    const temporadas = await obtenerTemporadas(client)
    const temporada = temporadas.find((t) => t.id === id) ?? null
    if (!temporada) return vacio

    // Feature #753: bloque «Equipos de la temporada» (con sus competiciones).
    const equipos = await obtenerEquiposDeTemporada(client, id)

    const equipoOpciones: EquipoOpcion[] = equipos.map((e) => ({
      id: e.id,
      nombre: e.nombre,
      entrenadorPrincipalId: e.entrenadorPrincipalId,
    }))

    // Feature #754: bloque «Competiciones de la temporada»; la clasificación
    // la pide su detalle al abrirse. Solo los organizadores habilitados en
    // la temporada (#750) se ofrecen al editar.
    const competiciones = await obtenerCompeticionesDeTemporada(client, id)
    const proveedores = await obtenerProveedoresDeTemporada(client, id)
    const catalogo = await obtenerCatalogoCompeticiones(client)

    return {
      temporadas,
      temporada,
      equipos,
      equipoOpciones,
      competiciones,
      proveedores,
      catalogo,
      // Feature #750: bloque «Organizadores» de la tarjeta de configuración.
      catalogoOrganizadores: await obtenerCatalogoOrganizadores(client),
      organizadores: await obtenerOrganizadoresDeTemporada(client, id),
    }
  }, usuarioId)

  if (!temporada) notFound()

  // Feature #749 (mockup `docs/mockups/seasons/Temporadas_Desktop.png`):
  // cabecera con selector, franja de la temporada y tres columnas
  // independientes (lección de `ResumenGridPrincipal`, bugfix #427) —
  // Configuración | Equipos (#753) | Competiciones (#754). Por debajo de
  // `xl` no caben tres: Competiciones pasa a ocupar la fila de abajo entera.
  return (
    <div className="flex flex-col gap-6">
      <CabeceraTemporadas temporadas={temporadas} seleccionada={temporada} />

      <FranjaTemporada temporada={temporada} />

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2 xl:grid-cols-3">
        <ConfiguracionTemporada
          key={temporada.id}
          temporada={temporada}
          catalogoOrganizadores={catalogoOrganizadores}
          organizadores={organizadores}
        />

        <div className="min-w-0">
          <BloqueEquiposTemporada temporadaId={temporada.id} temporadaCerrada={temporada.cerrada} equipos={equipos} />
        </div>

        <div className="min-w-0 lg:col-span-2 xl:col-span-1">
          <BloqueCompeticionesTemporada
            temporadaId={temporada.id}
            temporadaCerrada={temporada.cerrada}
            competiciones={competiciones}
            equipos={equipoOpciones}
            proveedores={proveedores}
            catalogo={catalogo}
          />
        </div>
      </div>
    </div>
  )
}
