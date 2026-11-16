import type { ClientBase } from 'pg'
import { etiquetaCompeticion } from '@/lib/competiciones/etiquetaCompeticion'
import { mapearPartidoCalendario, type FilaPartidoCalendario } from '@/lib/deportista/obtenerCalendarioPartidosDeportista'
import { paletaDesdeBD } from '@/lib/paletaClub'
import type { PatrocinadorVisible } from '@/lib/patrocinadores'
import type { PartidoAdmin } from '@/lib/partidos/obtenerPartidosAdmin'
import type { ClasificacionDeEquipo } from '@/lib/competiciones/obtenerClasificaciones'
import { desgloseDeFilaBD, type DesgloseClasificacionBD } from '@/lib/competiciones/desgloseClasificacion'
import { VERSION_FORMATO_WEB_PUBLICA, type DatosWebPublica } from './formato'
import { marcarResultadosManuales } from '@/lib/competiciones/filaRivalClasificacion'
import { SQL_ORDEN_COMPETICIONES_WEB_PUBLICA } from '@/lib/competiciones/reglasCompeticion'
import { jornadaTerminada } from '@/lib/partidos/descanso'
import { mapearPartidoCompeticion, type FilaPartidoCompeticion } from '@/lib/competiciones/obtenerPartidosCompeticion'
import { clavesDeDerbi } from '@/lib/competiciones/derbis'

type FilaClub = {
  id: string
  nombre: string
  nombre_corto: string
  escudo_url: string | null
  paleta: unknown
  temporada_nombre: string | null
  patrocinadores_orden_aleatorio: boolean
  zona_horaria: string
}

type FilaPartidoPublico = FilaPartidoCalendario & {
  competicion_libre: string | null
  tiene_competicion: boolean
  competicion_nombre: string | null
  competicion_categoria: string | null
  competicion_genero: string | null
  competicion_division: string | null
}

type FilaClasificacionPublica = DesgloseClasificacionBD & {
  equipo_id: string
  competicion_id: string
  competicion_nombre: string | null
  competicion_categoria: string | null
  competicion_genero: string | null
  competicion_division: string | null
  competicion_grupo: string | null
  tipo_competicion: string | null
  proveedor_code: string | null
  equipo_nombre: string
  fila_equipo_id: string | null
  posicion: number | null
  puntos: number | null
  partidos_jugados: number | null
  partidos_ganados: number | null
  partidos_perdidos: number | null
  club_id_externo: string | null
}

export type ResultadoDatosWebPublica = {
  datos: DatosWebPublica
  /** `clubes.escudo_url` tal cual (`/escudo.png` o una URL del bucket `club`): el script lo descarga y fija `datos.club.escudoUrl`. */
  escudoClubOrigen: string | null
  /**
   * Patrocinadores activos en su orden (bugfix #823) con `logoUrl` tal cual
   * (URL del bucket `club`): el script copia cada logotipo y rellena
   * `datos.patrocinadores` solo con los que pudo copiar.
   */
  patrocinadoresOrigen: PatrocinadorVisible[]
}

/**
 * Datos de la web pública de un club (feature #728), leídos de las vistas
 * `web_publica_*` (migración `1791665925971_728-web-publica`) — las únicas
 * que puede leer el rol `web_publica`. Mismos tipos y conversión que la
 * app (`mapearPartidoCalendario`, `etiquetaCompeticion`, `paletaDesdeBD`),
 * para que `PartidosExplorer` y `ListaClasificaciones` los pinten tal cual.
 *
 * `clubId`: obligatorio solo si la base de datos tiene más de un club.
 */
export async function obtenerDatosWebPublica(
  client: ClientBase,
  clubId: string | null,
  ahora: Date = new Date()
): Promise<ResultadoDatosWebPublica> {
  const { rows: clubes } = await client.query<FilaClub>(
    `select id, nombre, nombre_corto, escudo_url, paleta, temporada_nombre, patrocinadores_orden_aleatorio, zona_horaria
       from web_publica_club
      where $1::uuid is null or id = $1::uuid`,
    [clubId]
  )
  if (clubes.length === 0) throw new Error(clubId ? `No existe el club ${clubId}.` : 'No hay ningún club en la base de datos.')
  if (clubes.length > 1) throw new Error('Hay más de un club en la base de datos: indica cuál con su id.')
  const club = clubes[0]

  // En serie: un mismo cliente de `pg` no admite consultas simultáneas.
  const { rows: equipos } = await client.query<{ id: string; nombre: string }>(
    'select id, nombre from web_publica_equipos where club_id = $1',
    [club.id]
  )
  const { rows: filasPartidos } = await client.query<FilaPartidoPublico>(
    'select * from web_publica_partidos where club_id = $1 order by fecha_hora asc',
    [club.id]
  )
  const { rows: filasClasificacion } = await client.query<FilaClasificacionPublica>(
    // Bugfix #1030: las competiciones de cada equipo, la vigente primero (el `Map` de abajo conserva el orden).
    `select * from web_publica_clasificaciones where club_id = $1 order by ${SQL_ORDEN_COMPETICIONES_WEB_PUBLICA}, posicion`,
    [club.id]
  )
  const { rows: filasPartidosCompeticion } = await client.query<FilaPartidoCompeticion & { proveedor_code: string }>(
    'select * from web_publica_partidos_competicion where club_id = $1 order by competicion_id, fecha_hora',
    [club.id]
  )
  const { rows: patrocinadoresOrigen } = await client.query<PatrocinadorVisible>(
    `select id, nombre, logo_url as "logoUrl", web, destino_logo as "destinoLogo"
       from web_publica_patrocinadores
      where club_id = $1
      order by orden, nombre`,
    [club.id]
  )

  const partidosCompeticion = filasPartidosCompeticion.map(mapearPartidoCompeticion)

  // Feature #1089: los partidos entre dos equipos del club (la misma clave en la competición de cada
  // equipo) llevan su clave; la web enseña uno solo y destaca también al rival. La clave sale del id del
  // partido en el proveedor (`web_publica_partidos_competicion`), sin datos de personas.
  const clavePorPartido = new Map<string, string>()
  for (const f of filasPartidosCompeticion) if (f.partido_id) clavePorPartido.set(f.partido_id, `${f.proveedor_code}:${f.external_id}`)
  const derbis = clavesDeDerbi(
    filasPartidos.flatMap((p) => {
      const clave = clavePorPartido.get(p.id)
      return clave ? [{ clave, rival: p.rival, clubIdExterno: p.club_id_externo, rivalClubIdExterno: p.rival_club_id_externo }] : []
    })
  )

  const partidos: PartidoAdmin[] = filasPartidos.map((p) => ({
    ...mapearPartidoCalendario(p),
    // ISO estricto: el formato de Postgres (`2026-10-12 10:00:00+00`) no lo
    // entiende `new Date()` en todos los navegadores (Safari de iPhone).
    fechaHora: new Date(p.fecha_hora).toISOString(),
    respuestaActual: null,
    convocatoria: null,
    competicionEtiqueta: p.tiene_competicion
      ? etiquetaCompeticion({
          nombre: p.competicion_nombre,
          categoria: p.competicion_categoria,
          genero: p.competicion_genero,
          division: p.competicion_division,
          grupo: p.competicion_grupo,
          tipoCompeticion: p.tipo_competicion,
        })
      : p.competicion_libre || null,
    resultadoSincronizable: false,
    // Feature #870
    jornadaTerminada: jornadaTerminada(p.competicion_id ?? null, p.jornada ?? null, partidosCompeticion),
    derbiClave: derbis.has(clavePorPartido.get(p.id) ?? '') ? clavePorPartido.get(p.id)! : null,
    entrenadorId: null,
    entrenadorNombre: null,
  }))

  const porCompeticion = new Map<string, ClasificacionDeEquipo>()
  for (const f of filasClasificacion) {
    let clasificacion = porCompeticion.get(f.competicion_id)
    if (!clasificacion) {
      clasificacion = {
        equipoId: f.equipo_id,
        competicionId: f.competicion_id,
        competicionEtiqueta: etiquetaCompeticion({
          nombre: f.competicion_nombre,
          categoria: f.competicion_categoria,
          genero: f.competicion_genero,
          division: f.competicion_division,
          grupo: f.competicion_grupo,
          tipoCompeticion: f.tipo_competicion,
        }),
        filas: [],
      }
      porCompeticion.set(f.competicion_id, clasificacion)
    }
    clasificacion.filas.push({
      equipoNombre: f.equipo_nombre,
      equipoId: f.fila_equipo_id,
      posicion: f.posicion,
      puntos: f.puntos,
      partidosJugados: f.partidos_jugados,
      partidosGanados: f.partidos_ganados,
      partidosPerdidos: f.partidos_perdidos,
      ...desgloseDeFilaBD(f),
      clubIdExterno: f.club_id_externo,
      proveedorCode: f.proveedor_code,
    })
  }

  return {
    datos: {
      version: VERSION_FORMATO_WEB_PUBLICA,
      generadoEn: ahora.toISOString(),
      club: {
        nombre: club.nombre,
        nombreCorto: club.nombre_corto,
        escudoUrl: null,
        paleta: club.paleta === null ? null : paletaDesdeBD(club.paleta),
        patrocinadoresOrdenAleatorio: club.patrocinadores_orden_aleatorio,
        zonaHoraria: club.zona_horaria,
      },
      temporadaNombre: club.temporada_nombre,
      equipos: [...equipos].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')),
      partidos,
      // Feature #799: asterisco de resultados manuales, como en la app.
      clasificaciones: [...porCompeticion.values()].map((c) => ({
        ...c,
        filas: marcarResultadosManuales(
          c.filas,
          partidos.filter((p) => p.resultadoManual && p.competicionId === c.competicionId)
        ),
      })),
      patrocinadores: [],
      partidosCompeticion,
    },
    escudoClubOrigen: club.escudo_url,
    patrocinadoresOrigen,
  }
}

/** Pares proveedor/id de club de todos los escudos que pinta la web (partidos y clasificaciones), sin repetir. */
export function escudosNecesarios(datos: DatosWebPublica): { proveedorCode: string; clubIdExterno: string }[] {
  const pares = new Map<string, { proveedorCode: string; clubIdExterno: string }>()
  const anadir = (proveedorCode: string | null, clubIdExterno: string | null) => {
    if (proveedorCode && clubIdExterno) pares.set(`${proveedorCode}/${clubIdExterno}`, { proveedorCode, clubIdExterno })
  }
  for (const p of datos.partidos) {
    if (p.origen !== 'sincronizado') continue
    anadir(p.proveedorCode, p.clubIdExterno)
    anadir(p.proveedorCode, p.rivalClubIdExterno)
  }
  for (const c of datos.clasificaciones) for (const f of c.filas) anadir(f.proveedorCode, f.clubIdExterno)
  // Feature #868: los escudos de los resultados de la jornada y del historial del rival.
  const proveedorDeCompeticion = new Map<string, string | null>()
  for (const c of datos.clasificaciones) proveedorDeCompeticion.set(c.competicionId, c.filas[0]?.proveedorCode ?? null)
  for (const p of datos.partidos) if (p.competicionId) proveedorDeCompeticion.set(p.competicionId, p.proveedorCode)
  for (const p of datos.partidosCompeticion ?? []) {
    const proveedorCode = proveedorDeCompeticion.get(p.competicionId) ?? null
    anadir(proveedorCode, p.local.clubIdExterno)
    anadir(proveedorCode, p.visitante.clubIdExterno)
  }
  return [...pares.values()]
}

export type EscudoGuardadoWebPublica = { proveedorCode: string; clubIdExterno: string; url: string }

/**
 * URLs públicas de los escudos ya guardados por la app (bucket `escudos`,
 * vista `web_publica_escudos` — techdebt #738) de esos pares. Los que la app
 * aún no tiene guardados no salen: la web pública nunca pide nada a la
 * federación.
 */
export async function escudosGuardadosWebPublica(
  cliente: ClientBase,
  pares: { proveedorCode: string; clubIdExterno: string }[]
): Promise<EscudoGuardadoWebPublica[]> {
  if (pares.length === 0) return []
  const { rows } = await cliente.query<{ proveedor_code: string; club_id_externo: string; url: string }>(
    `select e.proveedor_code, e.club_id_externo, e.url
       from web_publica_escudos e
       join unnest($1::text[], $2::text[]) as p(proveedor_code, club_id_externo)
         on p.proveedor_code = e.proveedor_code and p.club_id_externo = e.club_id_externo`,
    [pares.map((p) => p.proveedorCode), pares.map((p) => p.clubIdExterno)]
  )
  return rows.map((f) => ({ proveedorCode: f.proveedor_code, clubIdExterno: f.club_id_externo, url: f.url }))
}
