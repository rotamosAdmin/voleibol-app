import { randomUUID } from 'node:crypto'
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { borrarUsuarioDePrueba, crearPerfilDePrueba, idDeUsuarioDePrueba } from '../setup/seedUsuarios'
import { ejecutarComo } from '../setup/ejecutarComo'
import { conTransaccionPropietario } from '../setup/conTransaccionPropietario'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

// Techdebt #893: una columna «entrenador» o «responsable» solo admite un
// usuario activo con el rol adecuado, por cualquier vía (las funciones
// reasignar_* y los triggers validar_* de cada tabla). Las filas que ya
// existían no se revalidan, y una sesión acepta siempre el entrenador
// habitual de su horario (lo hereda de él).


const limpieza = registroDeLimpieza()
const usuariosCreados: string[] = []
afterAll(async () => {
  await limpieza.limpiar()
  for (const id of usuariosCreados) await borrarUsuarioDePrueba(id)
})

let adminId: string
let principalId: string
let secundarioId: string
let directorId: string
let deportistaId: string
let desactivadoId: string
let canchaId: string

async function crearUsuario(rol: 'entrenador' | 'deportista', activo = true): Promise<string> {
  const id = await crearPerfilDePrueba(`validar-893-${randomUUID()}@test.local`, { rol, activo })
  usuariosCreados.push(id)
  return id
}

beforeAll(async () => {
  adminId = await idDeUsuarioDePrueba('admin')
  principalId = await idDeUsuarioDePrueba('entrenadorPrincipal')
  secundarioId = await idDeUsuarioDePrueba('entrenadorSecundario')
  directorId = await idDeUsuarioDePrueba('directorTecnico')
  deportistaId = await crearUsuario('deportista')
  desactivadoId = await crearUsuario('entrenador', false)
  const pabellonId = randomUUID()
  canchaId = randomUUID()
  await propietario('insert into pabellones (id, nombre) values ($1, $2)', [pabellonId, `Pabellón 893 ${pabellonId}`])
  limpieza.pabellon(pabellonId)
  await propietario('insert into canchas (id, pabellon_id, nombre) values ($1, $2, $3)', [canchaId, pabellonId, 'Cancha 893'])
})

function propietario<T>(sql: string, params: unknown[]): Promise<T[]> {
  return conTransaccionPropietario(async (client) => (await client.query(sql, params)).rows as T[])
}

async function capturar(promesa: Promise<unknown>): Promise<string | null> {
  try {
    await promesa
    return null
  } catch (e) {
    return (e as Error).message
  }
}

async function crearEquipo(principal: string | null = principalId): Promise<string> {
  const id = randomUUID()
  await propietario('insert into equipos (id, nombre, entrenador_principal_id) values ($1, $2, $3)', [id, `Equipo 893 ${id}`, principal])
  return limpieza.equipo(id)
}

async function crearHorario(equipoId: string, habitualId: string): Promise<string> {
  const [fila] = await propietario<{ id: string }>(
    `insert into horarios_planificados (equipo_id, cancha_id, dia_semana, hora_inicio, duracion_minutos, entrenador_habitual_id)
     values ($1, $2, 1, '18:00', 90, $3) returning id`,
    [equipoId, canchaId, habitualId]
  )
  return fila.id
}

async function crearSesion(equipoId: string, entrenadorId: string, horarioId: string | null = null): Promise<string> {
  const [evento] = await propietario<{ id: string }>(
    `insert into eventos (tipo, equipo_id, cancha_id, fecha_hora, duracion_minutos, horario_planificado_id)
     values ('entrenamiento', $1, $2, now() + interval '2 hours', 90, $3) returning id`,
    [equipoId, canchaId, horarioId]
  )
  const [sesion] = await propietario<{ id: string }>(
    `insert into sesiones (evento_id, entrenador_asignado_id, entrenador_real_id, estado)
     values ($1, $2, $2, 'pendiente') returning id`,
    [evento.id, entrenadorId]
  )
  return sesion.id
}

async function crearPartido(equipoId: string): Promise<string> {
  const [evento] = await propietario<{ id: string }>(
    `insert into eventos (tipo, equipo_id, fecha_hora) values ('partido', $1, now() + interval '3 days') returning id`,
    [equipoId]
  )
  const [partido] = await propietario<{ id: string }>(
    `insert into partidos (evento_id, rival, es_local, lugar, estado)
     values ($1, $2, false, $3, 'confirmado') returning id`,
    [evento.id, `Rival ${randomUUID()}`, `Pabellón rival ${randomUUID()}`]
  )
  return partido.id
}

describe('reasignar_sesion / reasignar_partido', () => {
  it('reasignar una sesión a un deportista o a un entrenador desactivado da error y no la cambia', async () => {
    const equipoId = await crearEquipo()
    const sesionId = await crearSesion(equipoId, principalId)

    for (const destino of [deportistaId, desactivadoId]) {
      const { error } = await ejecutarComo(adminId, (client) => client.query('select reasignar_sesion($1, $2)', [sesionId, destino]))
      expect(error?.message).toContain('Solo se puede reasignar a un entrenador activo')
    }
    const [sesion] = await propietario<{ entrenador_real_id: string }>('select entrenador_real_id from sesiones where id = $1', [sesionId])
    expect(sesion.entrenador_real_id).toBe(principalId)
  })

  it('reasignar una sesión a un entrenador activo sigue funcionando', async () => {
    const equipoId = await crearEquipo()
    const sesionId = await crearSesion(equipoId, principalId)

    const { error } = await ejecutarComo(principalId, (client) => client.query('select reasignar_sesion($1, $2)', [sesionId, secundarioId]))
    expect(error).toBeNull()
  })

  it('reasignar un partido a un deportista o a un entrenador desactivado da error', async () => {
    const equipoId = await crearEquipo()
    const partidoId = await crearPartido(equipoId)

    for (const destino of [deportistaId, desactivadoId]) {
      const { error } = await ejecutarComo(adminId, (client) => client.query('select reasignar_partido($1, $2)', [partidoId, destino]))
      expect(error?.message).toContain('Solo se puede reasignar a un entrenador activo')
    }
    const { error } = await ejecutarComo(adminId, (client) => client.query('select reasignar_partido($1, $2)', [partidoId, secundarioId]))
    expect(error).toBeNull()
  })
})

describe('triggers validar_* (cualquier vía de escritura)', () => {
  it('equipos: el principal o el segundo deben ser entrenadores activos', async () => {
    const equipoId = await crearEquipo()

    expect(await capturar(propietario('update equipos set entrenador_principal_id = $1 where id = $2', [deportistaId, equipoId]))).toContain(
      'entrenador principal debe ser un entrenador activo'
    )
    expect(await capturar(propietario('update equipos set entrenador_secundario_id = $1 where id = $2', [desactivadoId, equipoId]))).toContain(
      'segundo entrenador debe ser un entrenador activo'
    )
    expect(await capturar(propietario('update equipos set entrenador_secundario_id = $1 where id = $2', [secundarioId, equipoId]))).toBeNull()
  })

  it('horarios_planificados: el entrenador habitual debe ser un entrenador activo', async () => {
    const equipoId = await crearEquipo()

    expect(await capturar(crearHorario(equipoId, deportistaId))).toContain('entrenador habitual debe ser un entrenador activo')
    const horarioId = await crearHorario(equipoId, principalId)
    expect(
      await capturar(propietario('update horarios_planificados set entrenador_habitual_id = $1 where id = $2', [desactivadoId, horarioId]))
    ).toContain('entrenador habitual debe ser un entrenador activo')
  })

  it('sesiones: un UPDATE directo a un deportista da error', async () => {
    const equipoId = await crearEquipo()
    const sesionId = await crearSesion(equipoId, principalId)

    expect(await capturar(propietario('update sesiones set entrenador_real_id = $1 where id = $2', [deportistaId, sesionId]))).toContain(
      'Solo se puede reasignar a un entrenador activo'
    )
  })

  it('sesiones: acepta el entrenador habitual de su horario aunque ya no esté activo (lo hereda)', async () => {
    const equipoId = await crearEquipo()
    const habitualId = await crearUsuario('entrenador')
    const horarioId = await crearHorario(equipoId, habitualId)
    const sesionId = await crearSesion(equipoId, principalId, horarioId)
    await propietario('update usuarios set activo = false where id = $1', [habitualId])

    expect(
      await capturar(
        propietario('update sesiones set entrenador_asignado_id = $1, entrenador_real_id = $1 where id = $2', [habitualId, sesionId])
      )
    ).toBeNull()
  })

  it('partidos: entrenador_id acepta el principal del equipo; entrenador_real_id solo entrenadores activos', async () => {
    const equipoId = await crearEquipo()
    const partidoId = await crearPartido(equipoId)
    const [partido] = await propietario<{ entrenador_id: string }>('select entrenador_id from partidos where id = $1', [partidoId])
    expect(partido.entrenador_id).toBe(principalId)

    expect(await capturar(propietario('update partidos set entrenador_id = $1 where id = $2', [deportistaId, partidoId]))).toContain(
      'entrenador del partido debe ser un entrenador activo'
    )
    expect(await capturar(propietario('update partidos set entrenador_real_id = $1 where id = $2', [desactivadoId, partidoId]))).toContain(
      'Solo se puede reasignar a un entrenador activo'
    )
  })

  it('operaciones: el responsable debe tener acceso a Operaciones', async () => {
    const [operacion] = await propietario<{ id: string }>(
      `insert into operaciones (tipo, area_responsable, descripcion) values ('tarea', 'Material', 'Prueba #893') returning id`,
      []
    )
    limpieza.operacion(operacion.id)

    expect(await capturar(propietario('update operaciones set responsable_id = $1 where id = $2', [principalId, operacion.id]))).toContain(
      'El responsable debe ser una persona activa con acceso a Operaciones'
    )
    expect(await capturar(propietario('update operaciones set responsable_id = $1 where id = $2', [directorId, operacion.id]))).toBeNull()
  })

  it('una fila existente cuyo entrenador se desactivó se sigue pudiendo editar', async () => {
    const entrenadorId = await crearUsuario('entrenador')
    const equipoId = await crearEquipo(entrenadorId)
    await propietario('update usuarios set activo = false where id = $1', [entrenadorId])

    expect(
      await capturar(propietario('update equipos set nombre = $1, entrenador_principal_id = $2 where id = $3', [`Equipo 893 ${randomUUID()}`, entrenadorId, equipoId]))
    ).toBeNull()
  })
})
