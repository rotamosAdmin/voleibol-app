import { randomUUID } from 'node:crypto'
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { crearPerfilDePrueba, personaIdDe } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'
import { conTransaccionPropietario } from '../setup/conTransaccionPropietario'
import { filasVisibles } from '../setup/rlsDePrueba'
import { MARCADOR_SOLICITUD_RESTABLECIMIENTO } from '@/lib/operaciones/solicitudRestablecimiento'

// Techdebt #983 (fase 3 de #892): RLS real en incidencias, operaciones e
// historiales. Por tabla, lectura y escritura de al menos un rol permitido y
// uno denegado; lo que se escribe como usuario se deshace (`filasVisibles`).

const limpieza = registroDeLimpieza()
const RLS = /row-level security/

const u = {} as Record<'admin' | 'entrenador' | 'deportista' | 'tutor' | 'secretaria' | 'directorTecnico' | 'material', string>
let sesionId: string
let equipoId: string
let incidenciaId: string
let solicitudTutor: string
let solicitudRestablecimiento: string
let competicionId: string
let proveedorId: string
const historial = {} as Record<string, string>

beforeAll(async () => {
  const roles = {
    admin: 'admin',
    entrenador: 'entrenador',
    deportista: 'deportista',
    tutor: 'tutor',
    secretaria: 'secretaria',
    directorTecnico: 'director_tecnico',
    material: 'responsable_material',
  } as const
  for (const [clave, rol] of Object.entries(roles)) {
    u[clave as keyof typeof u] = limpieza.usuario(await crearPerfilDePrueba(`rls-983-${clave}-${randomUUID()}@test.local`, { rol }))
  }
  const personaDeportista = await personaIdDe(u.deportista)

  await conTransaccionPropietario(async (client) => {
    const uno = async (sql: string, parametros: unknown[]) => (await client.query<{ id: string }>(sql, parametros)).rows[0].id
    equipoId = limpieza.equipo(await uno('insert into equipos (nombre, entrenador_principal_id) values ($1, $2) returning id', [`Equipo RLS 983 ${randomUUID()}`, u.entrenador]))
    const eventoId = await uno(`insert into eventos (tipo, equipo_id, fecha_hora, duracion_minutos) values ('entrenamiento', $1, now() - interval '1 day', 90) returning id`, [equipoId])
    sesionId = await uno('insert into sesiones (evento_id, entrenador_asignado_id) values ($1, $2) returning id', [eventoId, u.entrenador])

    incidenciaId = limpieza.incidencia(
      await uno(`select crear_incidencia('material', 'RLS 983', $2, p_sesion_id => $1) as id`, [sesionId, u.entrenador])
    )
    solicitudTutor = limpieza.operacion(
      await uno(`insert into operaciones (tipo, area_responsable, descripcion, creador_id) values ('solicitud', 'Administración', 'RLS 983', $1) returning id`, [u.tutor])
    )
    solicitudRestablecimiento = limpieza.operacion(
      await uno(`insert into operaciones (tipo, area_responsable, descripcion, persona_id) values ('solicitud', 'Administración', $1, $2) returning id`, [
        `${MARCADOR_SOLICITUD_RESTABLECIMIENTO} RLS 983`,
        personaDeportista,
      ])
    )

    proveedorId = (await client.query<{ id: string }>(`select id from proveedores_competicion where code = 'manual'`)).rows[0].id
    competicionId = limpieza.competicion(
      await uno('insert into competiciones (equipo_id, proveedor_id, external_id, temporada_externa) values ($1, $2, $3, $4) returning id', [
        equipoId,
        proveedorId,
        `rls-983-${randomUUID()}`,
        'rls-983',
      ])
    )

    historial.historial_balones = await uno(`insert into historial_balones (sesion_id, campo, valor_nuevo) values ($1, 'balones_recibidos', 5) returning id`, [sesionId])
    historial.historial_cancelaciones = await uno(`insert into historial_cancelaciones (accion, motivo, equipo_id) values ('cancelada', 'otros', $1) returning id`, [equipoId])
    historial.historial_cierres_automaticos = await uno(`insert into historial_cierres_automaticos (sesion_id, comentario) values ($1, 'RLS 983') returning id`, [sesionId])
    historial.historial_operaciones_responsable = await uno(`insert into historial_operaciones_responsable (operacion_id, area_nueva) values ($1, 'Material') returning id`, [solicitudTutor])
    historial.historial_reasignaciones = await uno('insert into historial_reasignaciones (sesion_id, equipo_id) values ($1, $2) returning id', [sesionId, equipoId])
    historial.historial_sincronizaciones_competicion = await uno(
      `insert into historial_sincronizaciones_competicion (competicion_id, proveedor_id, resultado) values ($1, $2, 'exito') returning id`,
      [competicionId, proveedorId]
    )
  })
})

afterAll(async () => {
  // Los historiales que no caen en cascada con el equipo, la sesión o la operación.
  await conTransaccionPropietario(async (client) => {
    await client.query('delete from historial_cancelaciones where id = $1', [historial.historial_cancelaciones])
    await client.query('delete from historial_reasignaciones where id = $1', [historial.historial_reasignaciones])
    await client.query('delete from historial_operaciones_responsable where id = $1', [historial.historial_operaciones_responsable])
  })
  await limpieza.limpiar()
})

describe('RLS real: incidencias', () => {
  const ver = 'select 1 from incidencias where id = $1'
  // El estado, la descripción y la ubicación viven en su operación (techdebt #996).
  const verOperacion = 'select 1 from operaciones where id = $1'

  it('las ve el personal del club, no deportistas ni familias', async () => {
    for (const usuario of [u.entrenador, u.directorTecnico, u.secretaria, u.material]) {
      expect(await filasVisibles(usuario, ver, [incidenciaId])).toBe(1)
      expect(await filasVisibles(usuario, verOperacion, [incidenciaId])).toBe(1)
    }
    for (const usuario of [u.deportista, u.tutor]) {
      expect(await filasVisibles(usuario, ver, [incidenciaId])).toBe(0)
      expect(await filasVisibles(usuario, verOperacion, [incidenciaId])).toBe(0)
    }
  })

  it('la reporta el entrenador de la sesión, no una deportista', async () => {
    const reportar = `select crear_incidencia('material', 'Nueva', $2, p_sesion_id => $1)`
    expect(await filasVisibles(u.entrenador, reportar, [sesionId, u.entrenador])).toBe(1)
    await expect(filasVisibles(u.deportista, reportar, [sesionId, u.deportista])).rejects.toThrow(RLS)
  })

  it('el detalle solo lo crea quien ha abierto su operación', async () => {
    const detalle = `insert into incidencias (id, operacion_id, tipo) values ($1, $1, 'material')`
    await expect(filasVisibles(u.entrenador, detalle, [solicitudTutor])).rejects.toThrow(RLS)
  })

  it('la resuelve quien entra en Operaciones, no el entrenador; la borra solo el admin', async () => {
    const resolver = `update operaciones set estado = 'resuelta' where id = $1`
    expect(await filasVisibles(u.material, resolver, [incidenciaId])).toBe(1)
    expect(await filasVisibles(u.entrenador, resolver, [incidenciaId])).toBe(0)

    const borrar = 'delete from operaciones where id = $1'
    expect(await filasVisibles(u.admin, borrar, [incidenciaId])).toBe(1)
    expect(await filasVisibles(u.directorTecnico, borrar, [incidenciaId])).toBe(0)
  })
})

describe('RLS real: operaciones', () => {
  const ver = 'select 1 from operaciones where id = $1'

  it('cada uno ve las suyas; Operaciones, todas; secretaría, las de personas de su club', async () => {
    expect(await filasVisibles(u.tutor, ver, [solicitudTutor])).toBe(1)
    expect(await filasVisibles(u.directorTecnico, ver, [solicitudTutor])).toBe(1)
    expect(await filasVisibles(u.entrenador, ver, [solicitudTutor])).toBe(0)
    expect(await filasVisibles(u.deportista, ver, [solicitudTutor])).toBe(0)
    expect(await filasVisibles(u.secretaria, ver, [solicitudRestablecimiento])).toBe(1)
    expect(await filasVisibles(u.secretaria, ver, [solicitudTutor])).toBe(0)
  })

  it('crean tareas Operaciones, solicitudes entrenadores y familias, y alertas Operaciones', async () => {
    const tarea = `insert into operaciones (tipo, area_responsable, descripcion, creador_id) values ('tarea', 'Material', 'T', $1)`
    expect(await filasVisibles(u.directorTecnico, tarea, [u.directorTecnico])).toBe(1)
    await expect(filasVisibles(u.entrenador, tarea, [u.entrenador])).rejects.toThrow(RLS)

    const solicitud = `insert into operaciones (tipo, area_responsable, descripcion, creador_id) values ('solicitud', 'Administración', 'S', $1)`
    expect(await filasVisibles(u.tutor, solicitud, [u.tutor])).toBe(1)
    await expect(filasVisibles(u.deportista, solicitud, [u.deportista])).rejects.toThrow(RLS)

    const alerta = `insert into operaciones (tipo, area_responsable, descripcion) select 'alerta', 'Material', 'A' where $1::uuid is not null`
    expect(await filasVisibles(u.material, alerta, [u.material])).toBe(1)
    await expect(filasVisibles(u.entrenador, alerta, [u.entrenador])).rejects.toThrow(RLS)
  })

  it('las resuelve Operaciones y secretaría las de restablecimiento; las borra solo el admin', async () => {
    const resolver = `update operaciones set estado = 'resuelta' where id = $1`
    expect(await filasVisibles(u.material, resolver, [solicitudTutor])).toBe(1)
    expect(await filasVisibles(u.tutor, resolver, [solicitudTutor])).toBe(0)
    expect(await filasVisibles(u.secretaria, resolver, [solicitudRestablecimiento])).toBe(1)
    expect(await filasVisibles(u.secretaria, resolver, [solicitudTutor])).toBe(0)

    const borrar = 'delete from operaciones where id = $1'
    expect(await filasVisibles(u.admin, borrar, [solicitudTutor])).toBe(1)
    expect(await filasVisibles(u.directorTecnico, borrar, [solicitudTutor])).toBe(0)
  })
})

describe('RLS real: historiales', () => {
  // Quién ve cada historial (el resto de roles del fichero, no).
  const LECTORES: Record<string, (keyof typeof u)[]> = {
    historial_balones: ['admin'],
    historial_cancelaciones: ['admin'],
    historial_cierres_automaticos: ['admin', 'entrenador', 'secretaria', 'directorTecnico', 'material'],
    historial_operaciones_responsable: ['admin', 'directorTecnico', 'material'],
    historial_reasignaciones: ['admin', 'directorTecnico', 'secretaria'],
    historial_sincronizaciones_competicion: ['admin', 'directorTecnico'],
  }

  it.each(Object.keys(LECTORES))('%s: lo ven solo quienes lo gestionan', async (tabla) => {
    for (const clave of Object.keys(u) as (keyof typeof u)[]) {
      const esperado = LECTORES[tabla].includes(clave) ? 1 : 0
      expect({ clave, filas: await filasVisibles(u[clave], `select 1 from ${tabla} where id = $1`, [historial[tabla]]) }).toEqual({ clave, filas: esperado })
    }
  })

  it('escriben quien hace la acción o el sistema: responsables (Operaciones), sincronizaciones (deportivo), cierres (solo el sistema)', async () => {
    const responsable = `insert into historial_operaciones_responsable (operacion_id, area_nueva) values ($1, 'Material')`
    expect(await filasVisibles(u.material, responsable, [solicitudTutor])).toBe(1)
    await expect(filasVisibles(u.entrenador, responsable, [solicitudTutor])).rejects.toThrow(RLS)

    const sincronizacion = `insert into historial_sincronizaciones_competicion (competicion_id, proveedor_id, resultado) values ($1, $2, 'exito')`
    expect(await filasVisibles(u.directorTecnico, sincronizacion, [competicionId, proveedorId])).toBe(1)
    await expect(filasVisibles(u.entrenador, sincronizacion, [competicionId, proveedorId])).rejects.toThrow(RLS)

    await expect(
      filasVisibles(u.admin, `insert into historial_cierres_automaticos (sesion_id, comentario) values ($1, 'x')`, [sesionId])
    ).rejects.toThrow(RLS)
    await expect(
      filasVisibles(u.admin, `insert into historial_balones (sesion_id, campo) values ($1, 'balones_recibidos')`, [sesionId])
    ).rejects.toThrow(RLS)
  })
})
