import { MapPin } from 'lucide-react'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { comprobarPermiso, exigirPermiso, puede } from '@/lib/auth/permisos'
import { ordenarCanchas } from '@/lib/ordenarCanchas'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import PageHeader from '@/components/ui/PageHeader'
import PabellonesExplorer from './PabellonesExplorer'
import type { TipoPabellon } from '@/lib/pabellones/tipos'
import type { ProveedorFederacionOpcion } from './actions'
import type { BalonesAsignados } from '@/lib/pabellones/tiposBalon'
import type { ItemChecklist } from '@/lib/pabellones/checklist'
import type { IncidenciaBalonesPabellon } from './modelo'

type CanchaConBalones = {
  id: string
  nombre: string
  pabellon_id: string
  disponible: boolean
  cierre_fecha_fin: string | null
}
type FilaBalonAsignado = { cancha_id: string; tipo_balon: string; cantidad: number }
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
  tipo: TipoPabellon
  descripcion: string | null
  imagen_url: string | null
  canchas: CanchaConBalones[]
}
type FilaChecklist = { id: string; pabellon_id: string; texto: string; requiere_foto: boolean; orden: number }
type FilaSesionBalon = { cancha_id: string; tipo_balon: string; balones_perdidos: number | null }
type FilaPartidoBalon = { cancha_id: string; tipo_balon: string; balones_no_devueltos: number | null }
// Feature #267: incidencias de balones abiertas, y las ya repuestas de fin/partido (devuelven balones al resolverse).
type FilaIncidenciaBalones = {
  id: string
  pabellon_id: string | null
  cancha_id: string
  tipo_balon: string
  balones_faltantes: number
  origen_balones: 'inicio' | 'fin' | 'partido'
  estado: 'abierta' | 'resuelta'
  descripcion: string | null
  fecha_hora: string
}

export default async function PaginaPabellones() {
  // Feature #603: el director técnico (`verPabellones` sin `gestionarClub`)
  // los ve en solo lectura; las actions siguen pidiendo `gestionarClub`.
  // Feature #604: el responsable de material (`gestionarBalones`) edita
  // además el inventario de balones de cada cancha, y nada más.
  const identidad = await exigirPermiso('verPabellones')
  const soloLectura = !puede(identidad, 'gestionarClub')
  const soloBalones = soloLectura && puede(identidad, 'gestionarBalones')
  const usuarioId = await obtenerUsuarioActual()

  const { pabellones, asignados, perdidosEntrenos, noDevueltosPartidos, incidenciasBalones, proveedores, itemsChecklist, error } = usuarioId
    ? await conTransaccion(async (client) => {
        if (!(await comprobarPermiso(client, 'verPabellones'))) {
          return {
            pabellones: [] as PabellonConCanchas[],
            asignados: [] as FilaBalonAsignado[],
            perdidosEntrenos: [] as FilaSesionBalon[],
            noDevueltosPartidos: [] as FilaPartidoBalon[],
            incidenciasBalones: [] as FilaIncidenciaBalones[],
            proveedores: [] as ProveedorFederacionOpcion[],
            itemsChecklist: [] as FilaChecklist[],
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
          tipo: TipoPabellon
          descripcion: string | null
          imagen_url: string | null
        }>(
          `select p.id, p.nombre, p.direccion, p.disponible, p.cierre_fecha_fin, p.sede_partidos,
                  p.proveedor_direccion_id, pc.nombre as proveedor_direccion_nombre, p.pabellon_externo_id,
                  p.tipo, p.descripcion, p.imagen_url
             from pabellones p
             left join proveedores_competicion pc on pc.id = p.proveedor_direccion_id
            order by p.nombre`
        )
        const { rows: canchasRows } = await client.query<CanchaConBalones>(
          'select id, nombre, pabellon_id, disponible, cierre_fecha_fin from canchas'
        )
        const { rows: asignados } = await client.query<FilaBalonAsignado>(
          'select cancha_id, tipo_balon, cantidad from canchas_balones'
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

        const { rows: incidenciasBalones } = await client.query<FilaIncidenciaBalones>(
          'select id, pabellon_id, cancha_id, tipo_balon, balones_faltantes, origen_balones, estado, descripcion, fecha_hora from incidencias_balones_pabellones()'
        )

        // Solo proveedores tipo "federacion" (FMVB/RFEVB) tienen catálogo de
        // pabellones del club (issue #509) — "manual"/"csv" no encajan aquí,
        // a diferencia del selector de Competiciones que sí los ofrece.
        const { rows: proveedores } = await client.query<ProveedorFederacionOpcion>(
          `select id, code, nombre from proveedores_competicion
            where activo = true and tipo = 'federacion'
            order by nombre`
        )

        // Feature #450: elementos de la checklist de cierre de cada pabellón.
        const { rows: itemsChecklist } = await client.query<FilaChecklist>(
          'select id, pabellon_id, texto, requiere_foto, orden from pabellon_checklist_items order by orden, created_at'
        )

        return {
          pabellones,
          itemsChecklist,
          asignados,
          perdidosEntrenos,
          noDevueltosPartidos,
          incidenciasBalones,
          proveedores,
          error: null as { message: string } | null,
        }
      }, usuarioId)
    : {
        pabellones: [] as PabellonConCanchas[],
        asignados: [] as FilaBalonAsignado[],
        perdidosEntrenos: [] as FilaSesionBalon[],
        noDevueltosPartidos: [] as FilaPartidoBalon[],
        incidenciasBalones: [] as FilaIncidenciaBalones[],
        proveedores: [] as ProveedorFederacionOpcion[],
        itemsChecklist: [] as FilaChecklist[],
        error: null as { message: string } | null,
      }

  // Cantidad esperada por cancha y tipo (solo los configurados) y, restando
  // todo lo perdido en entrenamientos y partidos, cuántos quedan de cada tipo.
  const balonesPorCancha = new Map<string, BalonesAsignados>()
  for (const fila of asignados ?? []) {
    balonesPorCancha.set(fila.cancha_id, { ...balonesPorCancha.get(fila.cancha_id), [fila.tipo_balon]: fila.cantidad })
  }
  const perdidos = new Map<string, number>()
  const clave = (canchaId: string, tipo: string) => `${canchaId}:${tipo}`

  for (const s of perdidosEntrenos ?? []) {
    perdidos.set(clave(s.cancha_id, s.tipo_balon), (perdidos.get(clave(s.cancha_id, s.tipo_balon)) ?? 0) + (s.balones_perdidos ?? 0))
  }
  for (const p of noDevueltosPartidos ?? []) {
    perdidos.set(clave(p.cancha_id, p.tipo_balon), (perdidos.get(clave(p.cancha_id, p.tipo_balon)) ?? 0) + (p.balones_no_devueltos ?? 0))
  }

  // Feature #267: lo que faltaba al iniciar un entrenamiento resta mientras la
  // incidencia siga abierta; lo perdido al terminar o en un partido ya está
  // restado arriba y se devuelve al resolverla (igual que balones_disponibles_cancha()).
  for (const i of incidenciasBalones ?? []) {
    const delta = i.origen_balones === 'inicio' ? (i.estado === 'abierta' ? i.balones_faltantes : 0) : i.estado === 'resuelta' ? -i.balones_faltantes : 0
    if (delta !== 0) perdidos.set(clave(i.cancha_id, i.tipo_balon), (perdidos.get(clave(i.cancha_id, i.tipo_balon)) ?? 0) + delta)
  }

  const pabellonesConDisponibles = (pabellones ?? []).map((pabellon) => ({
    ...pabellon,
    incidenciasBalones: (incidenciasBalones ?? [])
      .filter((i) => i.estado === 'abierta' && i.pabellon_id === pabellon.id)
      .map((i): IncidenciaBalonesPabellon => ({
        id: i.id,
        canchaId: i.cancha_id,
        tipoBalon: i.tipo_balon,
        faltantes: i.balones_faltantes,
        descripcion: i.descripcion ?? '',
        fecha: i.fecha_hora,
      })),
    checklist: (itemsChecklist ?? [])
      .filter((i) => i.pabellon_id === pabellon.id)
      .map((i): ItemChecklist => ({ id: i.id, texto: i.texto, requiereFoto: i.requiere_foto, orden: i.orden })),
    canchas: ordenarCanchas(pabellon.canchas).map((cancha) => {
      const balones = balonesPorCancha.get(cancha.id) ?? {}
      return {
        ...cancha,
        balones,
        disponibles: Object.fromEntries(
          Object.entries(balones).map(([tipo, cantidad]) => [tipo, (cantidad ?? 0) - (perdidos.get(clave(cancha.id, tipo)) ?? 0)])
        ),
        // Cerrar un pabellón no toca las filas de "canchas" (issue #258,
        // análisis #257) — la disponibilidad real de cada cancha se calcula
        // aquí, no se guarda.
        efectivamenteDisponible: pabellon.disponible && cancha.disponible,
      }
    }),
  }))

  // Sin sesión o con error, las consultas de balones no se han hecho: no se
  // calcula ningún faltante (el listado no avisa de lo que no puede saber).
  const avisosBalones = Boolean(usuarioId) && !error

  if (error) {
    return (
      <div>
        <PageHeader titulo="Pabellones y canchas" icono={<MapPin size={28} className="text-club" aria-hidden="true" />} />
        <p className="mt-6 text-sm font-body text-danger" role="alert">
          No se han podido cargar los pabellones: {error.message}
        </p>
      </div>
    )
  }

  return (
    <PabellonesExplorer
      pabellones={pabellonesConDisponibles}
      proveedores={proveedores ?? []}
      avisosBalones={avisosBalones}
      soloLectura={soloLectura}
      soloBalones={soloBalones}
      enlaceOperaciones={puede(identidad, 'accederOperaciones')}
    />
  )
}

