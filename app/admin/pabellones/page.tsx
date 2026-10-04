import { MapPin } from 'lucide-react'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { comprobarPermiso, exigirPermiso, puede } from '@/lib/auth/permisos'
import { ordenarCanchas } from '@/lib/ordenarCanchas'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import PageHeader from '@/components/ui/PageHeader'
import EmptyState from '@/components/ui/EmptyState'
import FormularioPabellon from './FormularioPabellon'
import FilaPabellon from './FilaPabellon'
import type { ProveedorFederacionOpcion } from './actions'

type CanchaConBalones = {
  id: string
  nombre: string
  pabellon_id: string
  balones_v4000: number
  balones_v5000: number
  disponible: boolean
  cierre_fecha_fin: string | null
}
type PabellonConCanchas = {
  id: string
  nombre: string
  direccion: string | null
  disponible: boolean
  cierre_fecha_fin: string | null
  sede_partidos: boolean
  proveedor_direccion_id: string | null
  proveedor_direccion_nombre: string | null
  pabellon_externo_id: string | null
  canchas: CanchaConBalones[]
}
type FilaSesionBalon = { cancha_id: string; tipo_balon: string; balones_perdidos: number | null }
type FilaPartidoBalon = { cancha_id: string; tipo_balon: string; balones_no_devueltos: number | null }

export default async function PaginaPabellones() {
  // Feature #603: el director técnico (`verPabellones` sin `gestionarClub`)
  // los ve en solo lectura; las actions siguen pidiendo `gestionarClub`.
  // Feature #604: el responsable de material (`gestionarBalones`) edita
  // además el inventario de balones de cada cancha, y nada más.
  const identidad = await exigirPermiso('verPabellones')
  const soloLectura = !puede(identidad, 'gestionarClub')
  const soloBalones = soloLectura && puede(identidad, 'gestionarBalones')
  const usuarioId = await obtenerUsuarioActual()

  const { pabellones, perdidosEntrenos, noDevueltosPartidos, proveedores, error } = usuarioId
    ? await conTransaccion(async (client) => {
        if (!(await comprobarPermiso(client, 'verPabellones'))) {
          return {
            pabellones: [] as PabellonConCanchas[],
            perdidosEntrenos: [] as FilaSesionBalon[],
            noDevueltosPartidos: [] as FilaPartidoBalon[],
            proveedores: [] as ProveedorFederacionOpcion[],
            error: { message: 'Solo un administrador puede ver esto' },
          }
        }

        const { rows: pabellonesRows } = await client.query<{
          id: string
          nombre: string
          direccion: string | null
          disponible: boolean
          cierre_fecha_fin: string | null
          sede_partidos: boolean
          proveedor_direccion_id: string | null
          proveedor_direccion_nombre: string | null
          pabellon_externo_id: string | null
        }>(
          `select p.id, p.nombre, p.direccion, p.disponible, p.cierre_fecha_fin, p.sede_partidos,
                  p.proveedor_direccion_id, pc.nombre as proveedor_direccion_nombre, p.pabellon_externo_id
             from pabellones p
             left join proveedores_competicion pc on pc.id = p.proveedor_direccion_id
            order by p.nombre`
        )
        const { rows: canchasRows } = await client.query<CanchaConBalones>(
          'select id, nombre, pabellon_id, balones_v4000, balones_v5000, disponible, cierre_fecha_fin from canchas'
        )
        const pabellones = pabellonesRows.map((p) => ({
          ...p,
          canchas: canchasRows.filter((c) => c.pabellon_id === p.id),
        }))

        const { rows: perdidosEntrenos } = await client.query<FilaSesionBalon>(
          `select e.cancha_id, s.tipo_balon, s.balones_perdidos
           from sesiones s
           join eventos e on e.id = s.evento_id`
        )
        const { rows: noDevueltosPartidos } = await client.query<FilaPartidoBalon>(
          `select e.cancha_id, p.tipo_balon, p.balones_no_devueltos
           from partidos p
           join eventos e on e.id = p.evento_id
           where e.cancha_id is not null`
        )

        // Solo proveedores tipo "federacion" (FMVB/RFEVB) tienen catálogo de
        // pabellones del club (issue #509) — "manual"/"csv" no encajan aquí,
        // a diferencia del selector de Competiciones que sí los ofrece.
        const { rows: proveedores } = await client.query<ProveedorFederacionOpcion>(
          `select id, code, nombre from proveedores_competicion
            where activo = true and tipo = 'federacion'
            order by nombre`
        )

        return {
          pabellones,
          perdidosEntrenos,
          noDevueltosPartidos,
          proveedores,
          error: null as { message: string } | null,
        }
      }, usuarioId)
    : {
        pabellones: [] as PabellonConCanchas[],
        perdidosEntrenos: [] as FilaSesionBalon[],
        noDevueltosPartidos: [] as FilaPartidoBalon[],
        proveedores: [] as ProveedorFederacionOpcion[],
        error: null as { message: string } | null,
      }

  // Sumamos, por cancha Y por tipo de balón, todo lo perdido en
  // entrenamientos y partidos, para calcular cuántos quedan disponibles
  // ahora mismo de cada tipo.
  const perdidosV4000 = new Map<string, number>()
  const perdidosV5000 = new Map<string, number>()

  function sumar(mapa: Map<string, number>, canchaId: string, cantidad: number) {
    mapa.set(canchaId, (mapa.get(canchaId) ?? 0) + cantidad)
  }

  for (const s of perdidosEntrenos ?? []) {
    const mapa = s.tipo_balon === 'v5000' ? perdidosV5000 : perdidosV4000
    sumar(mapa, s.cancha_id, s.balones_perdidos ?? 0)
  }
  for (const p of noDevueltosPartidos ?? []) {
    const mapa = p.tipo_balon === 'v5000' ? perdidosV5000 : perdidosV4000
    sumar(mapa, p.cancha_id, p.balones_no_devueltos ?? 0)
  }

  const pabellonesConDisponibles = (pabellones ?? []).map((pabellon) => ({
    ...pabellon,
    canchas: ordenarCanchas(pabellon.canchas).map((cancha) => ({
      ...cancha,
      disponiblesV4000: cancha.balones_v4000 - (perdidosV4000.get(cancha.id) ?? 0),
      disponiblesV5000: cancha.balones_v5000 - (perdidosV5000.get(cancha.id) ?? 0),
      // Cerrar un pabellón no toca las filas de "canchas" (issue #258,
      // análisis #257) — la disponibilidad real de cada cancha se calcula
      // aquí, no se guarda.
      efectivamenteDisponible: pabellon.disponible && cancha.disponible,
    })),
  }))

  return (
    <div>
      <PageHeader titulo="Pabellones y canchas" icono={<MapPin size={28} className="text-club" aria-hidden="true" />} />

      {!soloLectura && (
        <div className="mt-6">
          <FormularioPabellon proveedores={proveedores ?? []} />
        </div>
      )}

      <div className="mt-6 space-y-4">
        {error && (
          <p className="text-sm font-body text-danger">
            No se han podido cargar los pabellones: {error.message}
          </p>
        )}

        {!error && pabellonesConDisponibles.length === 0 && (
          <EmptyState
            compacta
            icono={<MapPin size={32} className="text-club" aria-hidden="true" />}
            titulo="Sin pabellones"
            descripcion={`Todavía no hay pabellones creados.${soloLectura ? '' : ' Añade el primero arriba.'}`}
          />
        )}

        {pabellonesConDisponibles.map((pabellon) => (
          <FilaPabellon key={pabellon.id} pabellon={pabellon} proveedores={proveedores ?? []} soloLectura={soloLectura} soloBalones={soloBalones} />
        ))}
      </div>
    </div>
  )
}

