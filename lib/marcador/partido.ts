import 'server-only'
import type { PoolClient } from 'pg'
import { SQL_DERBI_CLAVE, derbisDeLasClaves } from '@/lib/competiciones/derbis'
import type { NuevoPartidoMarcador } from './cliente'
import type { PartidoConMarcador, RelacionMarcador } from './plazos'

/** Longitud máxima del nombre de un equipo en el marcador. */
const MAXIMO_NOMBRE_EQUIPO = 100
/** Longitud máxima de la dirección de un escudo en el marcador. */
const MAXIMO_DIRECCION_ESCUDO = 500

/** Un partido visto desde el marcador, para quien tiene la sesión. */
export type ContextoMarcador = {
  partido: PartidoConMarcador & { estado: string }
  relacion: RelacionMarcador | null
  /** Las filas de `partidos` de este mismo partido: dos si es un derbi, una si no. La primera es la que lleva el marcador. */
  partidoIds: string[]
  /** Local y visitante. */
  equipos: { local: EquipoMarcador; visitante: EquipoMarcador }
  bestOf: NuevoPartidoMarcador['bestOf']
}

type EquipoMarcador = { nombre: string; propio: boolean; escudoUrl: string | null }

type FilaPartido = {
  id: string
  rival: string
  es_local: boolean
  estado: string
  fecha_por_confirmar: boolean
  fecha_hora: string
  equipo_nombre: string
  competicion_id: string | null
  sets_por_partido: number | null
  derbi_clave: string | null
  relacion: RelacionMarcador | null
  club_escudo_url: string | null
  rival_escudo_url: string | null
}

const SELECT_PARTIDO = `select d.id, d.rival, d.es_local, d.estado, d.fecha_por_confirmar, d.fecha_hora, d.equipo_nombre,
       d.competicion_id, c.sets_por_partido, ${SQL_DERBI_CLAVE}, relacion_marcador_partido(d.id) as relacion,
       (select escudo_url from clubes where id = club_unico_id()) as club_escudo_url, e.url as rival_escudo_url
  from partidos_detalle d
  join partidos p on p.id = d.id
  left join competiciones c on c.id = p.competicion_id
  left join proveedores_competicion pc on pc.id = c.proveedor_id
  left join escudos_clubes e on e.proveedor_code = pc.code and e.club_id_externo = p.rival_club_id_externo`

/**
 * El partido con lo que hace falta para anotarlo o seguirlo, o `null` si no
 * existe. Con la sesión de quien lo pide: `relacion` sale de
 * `relacion_marcador_partido()`.
 *
 * Un derbi son dos filas de `partidos` y un solo marcador: vale lo que pueda
 * hacer con cualquiera de las dos, y se da por finalizado en cuanto lo esté una.
 */
export async function obtenerContextoMarcador(client: PoolClient, partidoId: string): Promise<ContextoMarcador | null> {
  const {
    rows: [pedido],
  } = await client.query<FilaPartido>(`${SELECT_PARTIDO} where d.id = $1`, [partidoId])
  if (!pedido) return null

  const copias = await copiasDelPartido(client, pedido)
  const relaciones = copias.map((c) => c.relacion)
  const finalizado = copias.some((c) => c.estado === 'finalizado')

  return {
    partido: {
      id: pedido.id,
      estado: finalizado ? 'finalizado' : pedido.estado,
      fechaHora: pedido.fecha_hora,
      fechaPorConfirmar: pedido.fecha_por_confirmar,
      rival: pedido.rival,
    },
    relacion: relaciones.includes('anotar') ? 'anotar' : relaciones.includes('seguir') ? 'seguir' : null,
    partidoIds: copias.map((c) => c.id),
    equipos: equiposDelPartido(copias),
    bestOf: setsDelPartido(pedido),
  }
}

async function copiasDelPartido(client: PoolClient, pedido: FilaPartido): Promise<FilaPartido[]> {
  const clave = pedido.derbi_clave
  if (!clave || !(await derbisDeLasClaves(client, [clave])).has(clave)) return [pedido]
  const separador = clave.indexOf(':')
  const { rows } = await client.query<FilaPartido>(
    `${SELECT_PARTIDO} where p.external_id = $2 and c.proveedor_id = $1::uuid order by d.id`,
    [clave.slice(0, separador), clave.slice(separador + 1)]
  )
  return rows.length > 0 ? rows : [pedido]
}

/** En un derbi cada fila trae el nombre de su equipo en el club; en el resto, el visitante o el local es el rival. */
function equiposDelPartido(copias: FilaPartido[]): ContextoMarcador['equipos'] {
  const equipo = (deLocal: boolean): EquipoMarcador => {
    const propia = copias.find((c) => c.es_local === deLocal)
    return propia
      ? { nombre: propia.equipo_nombre, propio: true, escudoUrl: propia.club_escudo_url }
      : { nombre: copias[0].rival, propio: false, escudoUrl: copias[0].rival_escudo_url }
  }
  return { local: equipo(true), visitante: equipo(false) }
}

/** Sin competición no se sabe y va a 5; una competición «sin número fijo» son amistosos. */
function setsDelPartido({ competicion_id, sets_por_partido }: FilaPartido): NuevoPartidoMarcador['bestOf'] {
  if (!competicion_id) return 5
  if (sets_por_partido === null) return 'friendly'
  return sets_por_partido === 3 ? 3 : 5
}

/**
 * Los equipos como los pide el marcador, el local primero. Solo nombres de
 * equipo, nunca de personas. El color del club va en el equipo propio; en un
 * derbi, solo en el local, para que se distingan. El escudo, solo el ya
 * guardado: aquí no se pide nada a la federación.
 */
export function equiposParaMarcador({ local, visitante }: ContextoMarcador['equipos'], colorClub: string): NuevoPartidoMarcador['teams'] {
  const equipo = ({ nombre, escudoUrl }: EquipoMarcador, conColor: boolean) => ({
    name: nombre.trim().slice(0, MAXIMO_NOMBRE_EQUIPO),
    ...(conColor ? { color: colorClub.toLowerCase() } : {}),
    ...(escudoEnviable(escudoUrl) ? { logoUrl: escudoUrl } : {}),
  })
  return { A: equipo(local, local.propio), B: equipo(visitante, visitante.propio && !local.propio) }
}

/**
 * Solo direcciones del almacenamiento público de la instalación, las que
 * admite el marcador: el escudo inicial (`/escudo.png`, de `public/`) no va.
 */
function escudoEnviable(url: string | null): url is string {
  const almacen = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/`
  return !!url && url.startsWith(almacen) && url.length <= MAXIMO_DIRECCION_ESCUDO
}
