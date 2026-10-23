import { randomUUID } from 'node:crypto'
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { crearPerfilDePrueba } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'
import { conTransaccionPropietario } from '../setup/conTransaccionPropietario'
import { filasVisibles } from '../setup/rlsDePrueba'

// Techdebt #985 (fase 5 de #892): RLS real en el catálogo y la
// configuración. Por tabla: la ve cualquier usuario del club y nadie sin
// club; la escribe solo quien la gestiona. Cada caso modifica una fila sin
// cambiarla (`set columna = columna`) y cuenta cuántas alcanza; todo se
// deshace (`filasVisibles`).

const limpieza = registroDeLimpieza()

type Rol = 'admin' | 'material' | 'directorTecnico' | 'entrenador' | 'deportista'
const u = {} as Record<Rol, string>
const SIN_CLUB = randomUUID()
const ids = {} as Record<string, string>
const escudo = { proveedor: 'rls985', club: randomUUID() }

// tabla → condición que localiza la fila de prueba (`$1`, su id) y quién puede escribirla.
// `escritura`, para la tabla que no admite modificar filas (se prueba un alta).
type Caso = { donde: string; id?: string; columna: string; escriben: Rol[]; escritura?: string }
const ADMIN: Rol[] = ['admin']
const DEPORTIVO: Rol[] = ['admin', 'directorTecnico']
const CASOS: Record<string, () => Caso> = {
  clubes: () => ({ donde: 'id = (select id from clubes limit 1)', columna: 'nombre', escriben: ADMIN }),
  // Una versión publicada es inmutable (trigger): se prueba publicar otra.
  textos_legales: () => ({
    donde: 'id = (select id from textos_legales limit 1)',
    columna: 'contenido',
    escriben: ADMIN,
    escritura: `insert into textos_legales (tipo, version, contenido, hash) values ('privacidad', ${100_000 + Math.floor(Math.random() * 100_000)}, 'RLS 985', 'rls-985')`,
  }),
  configuracion_alertas: () => ({ donde: 'codigo = (select codigo from configuracion_alertas limit 1)', columna: 'activa', escriben: ADMIN }),
  pabellones: () => ({ donde: 'id = $1', id: ids.pabellon, columna: 'nombre', escriben: ADMIN }),
  canchas: () => ({ donde: 'id = $1', id: ids.cancha, columna: 'nombre', escriben: ADMIN }),
  pabellon_checklist_items: () => ({ donde: 'id = $1', id: ids.checklist, columna: 'texto', escriben: ADMIN }),
  patrocinadores: () => ({ donde: 'id = $1', id: ids.patrocinador, columna: 'nombre', escriben: ADMIN }),
  canchas_balones: () => ({ donde: 'cancha_id = $1', id: ids.cancha, columna: 'cantidad', escriben: ['admin', 'material'] }),
  cierres_pabellon: () => ({ donde: 'id = $1', id: ids.cierre, columna: 'fecha', escriben: ['admin', 'material', 'directorTecnico', 'entrenador'] }),
  cierres_pabellon_items: () => ({ donde: 'cierre_id = $1', id: ids.cierre, columna: 'texto', escriben: ['admin', 'material', 'directorTecnico', 'entrenador'] }),
  equipos: () => ({ donde: 'id = $1', id: ids.equipo, columna: 'nombre', escriben: DEPORTIVO }),
  temporadas: () => ({ donde: 'id = $1', id: ids.temporada, columna: 'nombre', escriben: DEPORTIVO }),
  temporada_organizadores: () => ({ donde: 'temporada_id = $1', id: ids.temporada, columna: 'configuracion', escriben: DEPORTIVO }),
  proveedores_competicion: () => ({ donde: 'id = $1', id: ids.liga, columna: 'nombre', escriben: DEPORTIVO }),
  competiciones: () => ({ donde: 'id = $1', id: ids.competicion, columna: 'external_id', escriben: DEPORTIVO }),
  clasificaciones: () => ({ donde: 'competicion_id = $1', id: ids.competicion, columna: 'equipo_nombre', escriben: DEPORTIVO }),
  catalogo_competiciones_proveedor: () => ({ donde: 'id = $1', id: ids.catalogo, columna: 'external_id', escriben: DEPORTIVO }),
  escudos_clubes: () => ({ donde: `proveedor_code = '${escudo.proveedor}'`, columna: 'club_id_externo', escriben: ['admin', 'material', 'directorTecnico', 'entrenador', 'deportista'] }),
}

beforeAll(async () => {
  const roles = { admin: 'admin', material: 'responsable_material', directorTecnico: 'director_tecnico', entrenador: 'entrenador', deportista: 'deportista' } as const
  for (const [clave, rol] of Object.entries(roles)) {
    u[clave as Rol] = limpieza.usuario(await crearPerfilDePrueba(`rls-985-${clave}-${randomUUID()}@test.local`, { rol }))
  }

  await conTransaccionPropietario(async (client) => {
    const uno = async (sql: string, parametros: unknown[] = []) => (await client.query<{ id: string }>(sql, parametros)).rows[0].id
    ids.pabellon = limpieza.pabellon(await uno('insert into pabellones (nombre) values ($1) returning id', [`Pabellón RLS 985 ${randomUUID()}`]))
    ids.cancha = await uno(`insert into canchas (pabellon_id, nombre) values ($1, 'Pista RLS 985') returning id`, [ids.pabellon])
    await client.query(`insert into canchas_balones (cancha_id, tipo_balon, cantidad) values ($1, 'v5000', 3)`, [ids.cancha])
    ids.checklist = await uno(`insert into pabellon_checklist_items (pabellon_id, texto) values ($1, 'Apagar luces') returning id`, [ids.pabellon])
    ids.cierre = await uno(`insert into cierres_pabellon (pabellon_id, fecha) values ($1, '2033-01-01') returning id`, [ids.pabellon])
    await client.query(`insert into cierres_pabellon_items (cierre_id, texto, requiere_foto, orden) values ($1, 'Apagar luces', false, 1)`, [ids.cierre])
    ids.patrocinador = limpieza.patrocinador(
      await uno(`insert into patrocinadores (nombre, logo_url, web, orden) values ('Patrocinador RLS 985', 'http://x/l.png', 'http://x', 999) returning id`)
    )
    ids.temporada = limpieza.temporada(
      await uno(`insert into temporadas (nombre, fecha_inicio, fecha_fin, activa, cerrada) values ($1, '2033-09-01', '2034-06-30', false, false) returning id`, [`Temporada RLS 985 ${randomUUID()}`])
    )
    ids.equipo = limpieza.equipo(await uno('insert into equipos (nombre, temporada_id) values ($1, $2) returning id', [`Equipo RLS 985 ${randomUUID()}`, ids.temporada]))
    ids.liga = limpieza.liga(
      await uno(`insert into proveedores_competicion (code, nombre, tipo, adaptador, activo) values ($1, $2, 'liga', 'liga', true) returning id`, [
        `rls985-${randomUUID().slice(0, 8)}`,
        `Liga RLS 985 ${randomUUID()}`,
      ])
    )
    await client.query(`insert into temporada_organizadores (temporada_id, proveedor_id, configuracion) values ($1, $2, '{}')`, [ids.temporada, ids.liga])
    ids.competicion = limpieza.competicion(
      await uno('insert into competiciones (equipo_id, proveedor_id, external_id, temporada_externa) values ($1, $2, $3, $4) returning id', [ids.equipo, ids.liga, `rls-985-${randomUUID()}`, 'rls-985'])
    )
    await client.query(`insert into clasificaciones (competicion_id, equipo_nombre) values ($1, 'Equipo RLS 985')`, [ids.competicion])
    ids.catalogo = await uno(`insert into catalogo_competiciones_proveedor (proveedor_id, external_id, temporada_externa) values ($1, $2, 'rls-985') returning id`, [
      ids.liga,
      `rls-985-${randomUUID()}`,
    ])
    await client.query('insert into escudos_clubes (proveedor_code, club_id_externo) values ($1, $2)', [escudo.proveedor, escudo.club])
  })
})

afterAll(async () => {
  // Lo que no cae en cascada con el pabellón, la liga o la competición.
  await conTransaccionPropietario(async (client) => {
    await client.query('delete from escudos_clubes where proveedor_code = $1', [escudo.proveedor])
    await client.query('delete from catalogo_competiciones_proveedor where id = $1', [ids.catalogo])
    await client.query('delete from cierres_pabellon where id = $1', [ids.cierre])
    await client.query('delete from pabellon_checklist_items where id = $1', [ids.checklist])
    await client.query('delete from canchas_balones where cancha_id = $1', [ids.cancha])
  })
  await limpieza.limpiar()
})

describe.each(Object.keys(CASOS))('RLS real: %s', (tabla) => {
  it('la ve cualquier usuario del club, no quien no tiene club', async () => {
    const { donde, id } = CASOS[tabla]()
    const consulta = `select 1 from ${tabla} where ${donde}`
    expect(await filasVisibles(u.deportista, consulta, id ? [id] : [])).toBe(1)
    expect(await filasVisibles(SIN_CLUB, consulta, id ? [id] : [])).toBe(0)
  })

  it('la escribe solo quien la gestiona', async () => {
    const { donde, id, columna, escriben, escritura } = CASOS[tabla]()
    const cambio = escritura ?? `update ${tabla} set ${columna} = ${columna} where ${donde}`
    const parametros = escritura || !id ? [] : [id]
    for (const rol of Object.keys(u) as Rol[]) {
      const esperado = escriben.includes(rol) ? 1 : 0
      // Un alta denegada no da 0 filas: la rechaza el RLS.
      const filas = await filasVisibles(u[rol], cambio, parametros).catch((error: Error) => {
        if (/row-level security/.test(error.message)) return 0
        throw error
      })
      expect({ rol, filas }).toEqual({ rol, filas: esperado })
    }
  })
})
