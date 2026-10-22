import { randomUUID } from 'node:crypto'
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { crearPerfilDePrueba, personaIdDe } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'
import { conTransaccionPropietario } from '../setup/conTransaccionPropietario'
import { crearClubAjenoConAdmin, filasVisibles } from '../setup/rlsDePrueba'

// Techdebt #982 (fase 2 de #892): RLS real en plantillas, posiciones,
// asistencias, convocatorias y mensajes del entrenador. Por tabla, lectura y
// escritura de al menos un rol permitido y uno denegado. Todo lo que se
// escribe como usuario se deshace (`filasVisibles`).

const limpieza = registroDeLimpieza()

let entrenador: string // principal del equipo
let otroEntrenador: string // entrenador del club, de otro equipo
let deportista: string // alta activa en el equipo
let tutor: string // familia de la deportista
let otraDeportista: string // del club, sin alta en el equipo
let secretaria: string
let directorTecnico: string
let adminAjeno: string
let borrarClubAjeno: () => Promise<void>

let personaDeportista: string
let equipoId: string
let altaId: string
let eventoId: string
let partidoId: string
let mensajeId: string
let mensajeSinDestino: string

beforeAll(async () => {
  entrenador = limpieza.usuario(await crearPerfilDePrueba(`rls-982-entrenador-${randomUUID()}@test.local`, { rol: 'entrenador' }))
  otroEntrenador = limpieza.usuario(await crearPerfilDePrueba(`rls-982-otro-${randomUUID()}@test.local`, { rol: 'entrenador' }))
  deportista = limpieza.usuario(await crearPerfilDePrueba(`rls-982-deportista-${randomUUID()}@test.local`, { rol: 'deportista' }))
  tutor = limpieza.usuario(await crearPerfilDePrueba(`rls-982-tutor-${randomUUID()}@test.local`, { rol: 'tutor' }))
  otraDeportista = limpieza.usuario(await crearPerfilDePrueba(`rls-982-otra-${randomUUID()}@test.local`, { rol: 'deportista' }))
  secretaria = limpieza.usuario(await crearPerfilDePrueba(`rls-982-secretaria-${randomUUID()}@test.local`, { rol: 'secretaria' }))
  directorTecnico = limpieza.usuario(await crearPerfilDePrueba(`rls-982-dt-${randomUUID()}@test.local`, { rol: 'director_tecnico' }))
  personaDeportista = await personaIdDe(deportista)
  const personaTutor = await personaIdDe(tutor)

  await conTransaccionPropietario(async (client) => {
    const clubId = (await client.query<{ club_id: string }>('select club_id from personas where id = $1', [personaDeportista])).rows[0].club_id
    equipoId = limpieza.equipo(
      (
        await client.query<{ id: string }>(
          'insert into equipos (nombre, entrenador_principal_id, club_id) values ($1, $2, $3) returning id',
          [`Equipo RLS 982 ${randomUUID()}`, entrenador, clubId]
        )
      ).rows[0].id
    )
    altaId = (
      await client.query<{ id: string }>('insert into equipo_deportistas (persona_id, equipo_id) values ($1, $2) returning id', [
        personaDeportista,
        equipoId,
      ])
    ).rows[0].id
    await client.query(`insert into equipo_deportista_posiciones (equipo_deportista_id, posicion) values ($1, 'central')`, [altaId])

    const familiaId = limpieza.familia(
      (await client.query<{ id: string }>('insert into familias (club_id) values ($1) returning id', [clubId])).rows[0].id
    )
    await client.query('insert into familia_tutores (familia_id, persona_id) values ($1, $2)', [familiaId, personaTutor])
    await client.query('insert into familiares_deportista (familia_id, persona_deportista_id) values ($1, $2)', [familiaId, personaDeportista])

    eventoId = (
      await client.query<{ id: string }>(
        `insert into eventos (tipo, equipo_id, fecha_hora, duracion_minutos) values ('partido', $1, now() + interval '3 days', 90) returning id`,
        [equipoId]
      )
    ).rows[0].id
    partidoId = (
      await client.query<{ id: string }>(`insert into partidos (evento_id, es_local, rival) values ($1, true, 'Rival RLS') returning id`, [eventoId])
    ).rows[0].id
    await client.query(`insert into asistencias_evento (evento_id, deportista_id, estado, motivo) values ($1, $2, 'rechazado', 'Lesión')`, [
      eventoId,
      personaDeportista,
    ])
    await client.query('insert into convocatorias_partido (partido_id, deportista_id, club_id) values ($1, $2, $3)', [
      partidoId,
      personaDeportista,
      clubId,
    ])

    mensajeId = limpieza.mensaje(
      (
        await client.query<{ id: string }>(`insert into mensajes_equipo (entrenador_id, titulo, contenido) values ($1, 'RLS', 'Mensaje') returning id`, [
          entrenador,
        ])
      ).rows[0].id
    )
    await client.query('insert into mensajes_equipo_destinatarios (equipo_id, mensaje_id) values ($1, $2)', [equipoId, mensajeId])
    await client.query('insert into mensajes_equipo_lecturas (mensaje_id, usuario_id) values ($1, $2)', [mensajeId, deportista])
    // Comunicado que se ha quedado sin equipos (otro entrenador acaba de sustituirlo).
    mensajeSinDestino = limpieza.mensaje(
      (
        await client.query<{ id: string }>(`insert into mensajes_equipo (entrenador_id, titulo, contenido) values ($1, 'RLS', 'Huérfano') returning id`, [
          entrenador,
        ])
      ).rows[0].id
    )
  })

  const ajeno = await crearClubAjenoConAdmin()
  adminAjeno = ajeno.adminId
  borrarClubAjeno = ajeno.borrar
})

afterAll(async () => {
  await borrarClubAjeno()
  await limpieza.limpiar()
})

const RLS = /row-level security/

describe('RLS real: plantillas y posiciones', () => {
  const plantilla = 'select 1 from equipo_deportistas where id = $1'
  const posiciones = 'select 1 from equipo_deportista_posiciones where equipo_deportista_id = $1'

  it('las ve cualquier usuario del club, no el admin de otro club', async () => {
    expect(await filasVisibles(otraDeportista, plantilla, [altaId])).toBe(1)
    expect(await filasVisibles(otraDeportista, posiciones, [altaId])).toBe(1)
    expect(await filasVisibles(adminAjeno, plantilla, [altaId])).toBe(0)
    expect(await filasVisibles(adminAjeno, posiciones, [altaId])).toBe(0)
  })

  it('las editan dirección técnica y secretaría, no el entrenador', async () => {
    const dorsal = 'update equipo_deportistas set dorsal_camiseta = 7 where id = $1'
    expect(await filasVisibles(directorTecnico, dorsal, [altaId])).toBe(1)
    expect(await filasVisibles(secretaria, dorsal, [altaId])).toBe(1)
    expect(await filasVisibles(entrenador, dorsal, [altaId])).toBe(0)

    const posicion = `insert into equipo_deportista_posiciones (equipo_deportista_id, posicion) values ($1, 'libero')`
    expect(await filasVisibles(secretaria, posicion, [altaId])).toBe(1)
    await expect(filasVisibles(entrenador, posicion, [altaId])).rejects.toThrow(RLS)
  })
})

describe('RLS real: asistencias', () => {
  const consulta = 'select 1 from asistencias_evento where evento_id = $1 and deportista_id = $2'

  it('las ven la propia deportista, su familia, el entrenador del equipo y secretaría; no otra deportista ni otro entrenador', async () => {
    for (const usuario of [deportista, tutor, entrenador, secretaria]) {
      expect(await filasVisibles(usuario, consulta, [eventoId, personaDeportista])).toBe(1)
    }
    for (const usuario of [otraDeportista, otroEntrenador, adminAjeno]) {
      expect(await filasVisibles(usuario, consulta, [eventoId, personaDeportista])).toBe(0)
    }
  })

  it('responde la familia; otra deportista no puede responder por ella', async () => {
    const cambiar = `update asistencias_evento set estado = 'confirmado' where evento_id = $1 and deportista_id = $2`
    expect(await filasVisibles(tutor, cambiar, [eventoId, personaDeportista])).toBe(1)
    expect(await filasVisibles(otraDeportista, cambiar, [eventoId, personaDeportista])).toBe(0)

    const otraPersona = await personaIdDe(otraDeportista)
    const alta = `insert into asistencias_evento (evento_id, deportista_id, estado) values ($1, $2, 'confirmado')`
    expect(await filasVisibles(otraDeportista, alta, [eventoId, otraPersona])).toBe(1)
    await expect(filasVisibles(otraDeportista, alta, [eventoId, await personaIdDe(tutor)])).rejects.toThrow(RLS)
  })

  it('las retira el entrenador del equipo, no otro entrenador', async () => {
    const retirar = 'delete from asistencias_evento where evento_id = $1 and deportista_id = $2'
    expect(await filasVisibles(entrenador, retirar, [eventoId, personaDeportista])).toBe(1)
    expect(await filasVisibles(otroEntrenador, retirar, [eventoId, personaDeportista])).toBe(0)
  })
})

describe('RLS real: convocatorias', () => {
  it('las ve el club, no el admin de otro club', async () => {
    const consulta = 'select 1 from convocatorias_partido where partido_id = $1'
    expect(await filasVisibles(otraDeportista, consulta, [partidoId])).toBe(1)
    expect(await filasVisibles(adminAjeno, consulta, [partidoId])).toBe(0)
  })

  it('convoca y desconvoca el entrenador del equipo, no otro entrenador', async () => {
    const otraPersona = await personaIdDe(otraDeportista)
    const convocar = 'insert into convocatorias_partido (partido_id, deportista_id) values ($1, $2)'
    expect(await filasVisibles(entrenador, convocar, [partidoId, otraPersona])).toBe(1)
    await expect(filasVisibles(otroEntrenador, convocar, [partidoId, otraPersona])).rejects.toThrow(RLS)

    const desconvocar = 'delete from convocatorias_partido where partido_id = $1'
    expect(await filasVisibles(entrenador, desconvocar, [partidoId])).toBe(1)
    expect(await filasVisibles(otroEntrenador, desconvocar, [partidoId])).toBe(0)
  })
})

describe('RLS real: mensajes del entrenador', () => {
  const mensaje = 'select 1 from mensajes_equipo where id = $1'

  it('los ven el autor, la deportista del equipo y su familia; no otra deportista', async () => {
    for (const usuario of [entrenador, deportista, tutor]) expect(await filasVisibles(usuario, mensaje, [mensajeId])).toBe(1)
    expect(await filasVisibles(otraDeportista, mensaje, [mensajeId])).toBe(0)
    expect(await filasVisibles(otroEntrenador, mensaje, [mensajeId])).toBe(0)
  })

  it('publica un entrenador como autor, no una deportista ni en nombre de otro', async () => {
    const publicar = `insert into mensajes_equipo (entrenador_id, titulo, contenido) values ($1, 'Nuevo', 'Texto')`
    expect(await filasVisibles(otroEntrenador, publicar, [otroEntrenador])).toBe(1)
    await expect(filasVisibles(otroEntrenador, publicar, [entrenador])).rejects.toThrow(RLS)
    await expect(filasVisibles(deportista, publicar, [deportista])).rejects.toThrow(RLS)
  })

  it('lo edita un entrenador del equipo destinatario, no otro entrenador', async () => {
    const editar = `update mensajes_equipo set titulo = 'Editado' where id = $1`
    expect(await filasVisibles(entrenador, editar, [mensajeId])).toBe(1)
    expect(await filasVisibles(otroEntrenador, editar, [mensajeId])).toBe(0)
  })

  it('un mensaje sin destinatarios lo borra cualquier entrenador (al sustituir un comunicado ajeno), no una deportista', async () => {
    const borrar = 'delete from mensajes_equipo where id = $1'
    expect(await filasVisibles(otroEntrenador, borrar, [mensajeSinDestino])).toBe(1)
    expect(await filasVisibles(deportista, borrar, [mensajeSinDestino])).toBe(0)
  })

  it('los destinatarios los ve el club y los cambia el entrenador del equipo', async () => {
    expect(await filasVisibles(otraDeportista, 'select 1 from mensajes_equipo_destinatarios where mensaje_id = $1', [mensajeId])).toBe(1)
    const retirar = 'delete from mensajes_equipo_destinatarios where mensaje_id = $1'
    expect(await filasVisibles(entrenador, retirar, [mensajeId])).toBe(1)
    expect(await filasVisibles(otroEntrenador, retirar, [mensajeId])).toBe(0)
    await expect(
      filasVisibles(otroEntrenador, 'insert into mensajes_equipo_destinatarios (equipo_id, mensaje_id) values ($1, $2)', [equipoId, mensajeId])
    ).rejects.toThrow(RLS)
  })

  it('cada usuario ve y marca solo sus lecturas', async () => {
    const lecturas = 'select 1 from mensajes_equipo_lecturas where mensaje_id = $1'
    expect(await filasVisibles(deportista, lecturas, [mensajeId])).toBe(1)
    expect(await filasVisibles(entrenador, lecturas, [mensajeId])).toBe(0)

    const marcar = 'insert into mensajes_equipo_lecturas (mensaje_id, usuario_id) values ($1, $2)'
    expect(await filasVisibles(tutor, marcar, [mensajeId, tutor])).toBe(1)
    await expect(filasVisibles(tutor, marcar, [mensajeId, otraDeportista])).rejects.toThrow(RLS)
  })
})

describe('RLS real: las tablas de la fase 2 no conservan la política permisiva', () => {
  it('ninguna tiene "Acceso de la aplicación (RLS real pendiente)"', async () => {
    const { rows } = await conTransaccionPropietario((client) =>
      client.query(
        `select tablename from pg_policies
          where schemaname = 'public' and policyname = 'Acceso de la aplicación (RLS real pendiente)'
            and tablename = any($1)`,
        [['asistencias_evento', 'convocatorias_partido', 'mensajes_equipo', 'mensajes_equipo_destinatarios', 'mensajes_equipo_lecturas', 'equipo_deportistas', 'equipo_deportista_posiciones']]
      )
    )
    expect(rows).toEqual([])
  })
})
