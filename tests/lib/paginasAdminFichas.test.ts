import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import PaginaFichaDeportista from '@/app/admin/personas/deportistas/[id]/page'
import PaginaFichaEntrenador from '@/app/admin/personas/entrenadores/[id]/page'
import PaginaFichaFamilia from '@/app/admin/personas/familias/[id]/page'
import PaginaFichaArbitro from '@/app/admin/personas/arbitros/[id]/page'
import PaginaReasignaciones from '@/app/admin/reasignaciones/page'
import PaginaCompeticiones from '@/app/admin/temporadas/[id]/competiciones/page'
import PaginaPartido from '@/app/entrenador/partido/[id]/page'
import { accionComo } from '../setup/peticionComo'
import { admin, crearPerfilDePrueba, idDeUsuarioDePrueba, personaIdDe } from '../setup/seedUsuarios'
import { contieneTexto } from '../setup/contieneTexto'
import { conTransaccionPropietario } from '../setup/conTransaccionPropietario'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

// Red de seguridad de la techdebt #967 (sacar el SQL de las páginas a lib/):
// las páginas que no tenían test de integración leen sus datos de verdad.

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

async function esperaNotFound(fn: () => Promise<unknown>): Promise<void> {
  try {
    await fn()
  } catch (error: unknown) {
    if ((error as { digest?: unknown })?.digest === 'NEXT_HTTP_ERROR_FALLBACK;404') return
    throw error
  }
  throw new Error('Se esperaba notFound() y no se ha producido')
}

async function crearEquipoDePrueba(datos: { entrenadorPrincipalId?: string; temporadaId?: string } = {}): Promise<{ id: string; nombre: string }> {
  const id = randomUUID()
  const nombre = `Equipo de prueba ${id}`
  const { error } = await admin.from('equipos').insert({
    id,
    nombre,
    entrenador_principal_id: datos.entrenadorPrincipalId ?? null,
    ...(datos.temporadaId ? { temporada_id: datos.temporadaId } : {}),
  })
  if (error) throw error
  limpieza.equipo(id)
  return { id, nombre }
}

async function crearCanchaDePrueba(): Promise<string> {
  const pabellonId = randomUUID()
  const canchaId = randomUUID()
  await admin.from('pabellones').insert({ id: pabellonId, nombre: `Pabellón de prueba ${pabellonId}` })
  limpieza.pabellon(pabellonId)
  await admin.from('canchas').insert({ id: canchaId, pabellon_id: pabellonId, nombre: `Cancha de prueba ${canchaId}` })
  return canchaId
}

async function crearTemporadaDePrueba(): Promise<{ id: string; nombre: string }> {
  const nombre = `Temporada de prueba ${randomUUID()}`
  const { data } = await admin
    .from('temporadas')
    .insert({ nombre, fecha_inicio: '2030-09-01', fecha_fin: '2031-06-30', activa: false })
    .select('id')
    .single()
  return { id: limpieza.temporada(data!.id as string), nombre }
}

describe('PaginaFichaDeportista', () => {
  it('un admin ve al deportista, su equipo, su tutor y su hermano', async () => {
    const nombre = `Deportista ${randomUUID()}`
    const usuarioId = limpieza.usuario(await crearPerfilDePrueba(`deportista-${randomUUID()}@test.local`, { nombre, rol: 'deportista' }))
    const personaId = await personaIdDe(usuarioId)
    const nombreHermano = `Hermano ${randomUUID()}`
    const hermanoPersonaId = await personaIdDe(
      limpieza.usuario(await crearPerfilDePrueba(`hermano-${randomUUID()}@test.local`, { nombre: nombreHermano, rol: 'deportista' }))
    )
    const nombreTutor = `Tutor ${randomUUID()}`
    const tutorPersonaId = await personaIdDe(
      limpieza.usuario(await crearPerfilDePrueba(`tutor-${randomUUID()}@test.local`, { nombre: nombreTutor, rol: 'tutor' }))
    )
    const equipo = await crearEquipoDePrueba()
    await admin.from('equipo_deportistas').insert({ persona_id: personaId, equipo_id: equipo.id, dorsal_camiseta: 7 })
    await conTransaccionPropietario(async (client) => {
      const { rows } = await client.query<{ id: string }>('insert into familias (club_id) values (club_unico_id()) returning id')
      limpieza.familia(rows[0].id)
      await client.query('insert into familia_tutores (familia_id, persona_id, es_contacto_principal) values ($1, $2, true)', [rows[0].id, tutorPersonaId])
      await client.query('insert into familiares_deportista (familia_id, persona_deportista_id) values ($1, $2), ($1, $3)', [
        rows[0].id,
        personaId,
        hermanoPersonaId,
      ])
    })

    const elemento = await accionComo('admin', () => PaginaFichaDeportista({ params: Promise.resolve({ id: personaId }) }))
    expect(contieneTexto(elemento, nombre)).toBe(true)
    expect(contieneTexto(elemento, equipo.nombre)).toBe(true)
    expect(contieneTexto(elemento, nombreTutor)).toBe(true)
    expect(contieneTexto(elemento, nombreHermano)).toBe(true)
  })

  it('un deportista que es tutor ve la familia de la que es tutor y a sus hijos (bugfix #1073)', async () => {
    const apellido = `Apellido${randomUUID().slice(0, 8)}`
    const usuarioId = limpieza.usuario(
      await crearPerfilDePrueba(`tutor-deportista-${randomUUID()}@test.local`, { nombre: `Tutor ${apellido}`, rol: 'deportista' })
    )
    const personaId = await personaIdDe(usuarioId)
    const nombreHijo = `Hijo ${randomUUID()}`
    const hijoPersonaId = await personaIdDe(
      limpieza.usuario(await crearPerfilDePrueba(`hijo-${randomUUID()}@test.local`, { nombre: nombreHijo, rol: 'deportista' }))
    )
    await conTransaccionPropietario(async (client) => {
      await client.query('update personas set primer_apellido = $2 where id = $1', [personaId, apellido])
      const { rows } = await client.query<{ id: string }>('insert into familias (club_id) values (club_unico_id()) returning id')
      limpieza.familia(rows[0].id)
      await client.query('insert into familia_tutores (familia_id, persona_id, es_contacto_principal) values ($1, $2, true)', [rows[0].id, personaId])
      await client.query('insert into familiares_deportista (familia_id, persona_deportista_id) values ($1, $2)', [rows[0].id, hijoPersonaId])
    })

    const elemento = await accionComo('admin', () => PaginaFichaDeportista({ params: Promise.resolve({ id: personaId }) }))
    expect(contieneTexto(elemento, `Familia ${apellido}`)).toBe(true)
    expect(contieneTexto(elemento, nombreHijo)).toBe(true)
  })

  it('un id que no es de un deportista da 404', async () => {
    const idEntrenador = await personaIdDe(await idDeUsuarioDePrueba('entrenadorPrincipal'))
    await esperaNotFound(() => accionComo('admin', () => PaginaFichaDeportista({ params: Promise.resolve({ id: idEntrenador }) })))
  })
})

describe('PaginaFichaEntrenador', () => {
  it('un admin ve al entrenador y sus equipos', async () => {
    const idPrincipal = await idDeUsuarioDePrueba('entrenadorPrincipal')
    const equipo = await crearEquipoDePrueba({ entrenadorPrincipalId: idPrincipal })

    const elemento = await accionComo('admin', () => PaginaFichaEntrenador({ params: Promise.resolve({ id: idPrincipal }) }))
    expect(contieneTexto(elemento, 'principal@test.local')).toBe(true)
    expect(contieneTexto(elemento, equipo.nombre)).toBe(true)
  })

  it('el id de alguien que no es entrenador da 404', async () => {
    const idAdmin = await idDeUsuarioDePrueba('admin')
    await esperaNotFound(() => accionComo('admin', () => PaginaFichaEntrenador({ params: Promise.resolve({ id: idAdmin }) })))
  })
})

describe('PaginaFichaFamilia', () => {
  it('una secretaria ve los tutores y los hijos de la familia', async () => {
    const nombreTutor = `Tutor ${randomUUID()}`
    const nombreHijo = `Hijo ${randomUUID()}`
    const tutorPersonaId = await personaIdDe(
      limpieza.usuario(await crearPerfilDePrueba(`tutor-${randomUUID()}@test.local`, { nombre: nombreTutor, rol: 'tutor' }))
    )
    const hijoPersonaId = await personaIdDe(
      limpieza.usuario(await crearPerfilDePrueba(`hijo-${randomUUID()}@test.local`, { nombre: nombreHijo, rol: 'deportista' }))
    )
    const familiaId = await conTransaccionPropietario(async (client) => {
      const { rows } = await client.query<{ id: string }>('insert into familias (club_id) values (club_unico_id()) returning id')
      limpieza.familia(rows[0].id)
      await client.query('insert into familia_tutores (familia_id, persona_id, es_contacto_principal) values ($1, $2, true)', [rows[0].id, tutorPersonaId])
      await client.query('insert into familiares_deportista (familia_id, persona_deportista_id) values ($1, $2)', [rows[0].id, hijoPersonaId])
      return rows[0].id
    })

    const elemento = await accionComo('secretaria', () => PaginaFichaFamilia({ params: Promise.resolve({ id: familiaId }) }))
    expect(contieneTexto(elemento, nombreTutor)).toBe(true)
    expect(contieneTexto(elemento, nombreHijo)).toBe(true)
  })

  it('una familia que no existe da 404', async () => {
    await esperaNotFound(() => accionComo('admin', () => PaginaFichaFamilia({ params: Promise.resolve({ id: randomUUID() }) })))
  })
})

describe('PaginaFichaArbitro', () => {
  it('un admin ve al árbitro', async () => {
    const nombre = `Árbitro ${randomUUID()}`
    const usuarioId = limpieza.usuario(await crearPerfilDePrueba(`arbitro-${randomUUID()}@test.local`, { nombre, rol: 'arbitro' }))

    const elemento = await accionComo('admin', () => PaginaFichaArbitro({ params: Promise.resolve({ id: usuarioId }) }))
    expect(contieneTexto(elemento, nombre)).toBe(true)
  })

  it('el id de un entrenador da 404', async () => {
    const idPrincipal = await idDeUsuarioDePrueba('entrenadorPrincipal')
    await esperaNotFound(() => accionComo('admin', () => PaginaFichaArbitro({ params: Promise.resolve({ id: idPrincipal }) })))
  })
})

describe('PaginaReasignaciones', () => {
  async function crearReasignacionDePrueba(): Promise<string> {
    const idPrincipal = await idDeUsuarioDePrueba('entrenadorPrincipal')
    const idSecundario = await idDeUsuarioDePrueba('entrenadorSecundario')
    const equipo = await crearEquipoDePrueba({ entrenadorPrincipalId: idPrincipal })
    const canchaId = await crearCanchaDePrueba()
    const { data: evento } = await admin
      .from('eventos')
      .insert({ tipo: 'entrenamiento', equipo_id: equipo.id, cancha_id: canchaId, fecha_hora: new Date(Date.now() + 60 * 60_000).toISOString(), duracion_minutos: 90 })
      .select('id')
      .single()
    const { data: sesion } = await admin
      .from('sesiones')
      .insert({ evento_id: evento!.id, entrenador_asignado_id: idPrincipal, entrenador_real_id: idSecundario })
      .select('id')
      .single()
    // sesion_id en cascada: la fila cae al borrar el equipo de prueba.
    await admin.from('historial_reasignaciones').insert({
      sesion_id: sesion!.id,
      equipo_id: equipo.id,
      entrenador_anterior_id: idPrincipal,
      entrenador_nuevo_id: idSecundario,
    })
    return equipo.nombre
  }

  it('un admin ve la reasignación de hoy y el filtro por otro entrenador la oculta', async () => {
    const nombreEquipo = await crearReasignacionDePrueba()
    const idAjeno = await idDeUsuarioDePrueba('entrenadorAjeno')

    const elemento = await accionComo('admin', () => PaginaReasignaciones({ searchParams: Promise.resolve({}) }))
    expect(contieneTexto(elemento, nombreEquipo)).toBe(true)

    const filtrado = await accionComo('admin', () => PaginaReasignaciones({ searchParams: Promise.resolve({ entrenador: idAjeno }) }))
    expect(contieneTexto(filtrado, nombreEquipo)).toBe(false)
  })
})

describe('PaginaCompeticiones (de una temporada)', () => {
  it('un admin ve la temporada de la URL', async () => {
    const temporada = await crearTemporadaDePrueba()
    const elemento = await accionComo('admin', () =>
      PaginaCompeticiones({ params: Promise.resolve({ id: temporada.id }), searchParams: Promise.resolve({}) })
    )
    expect(contieneTexto(elemento, temporada.nombre)).toBe(true)
  })

  it('una temporada que no existe da 404', async () => {
    await esperaNotFound(() =>
      accionComo('admin', () => PaginaCompeticiones({ params: Promise.resolve({ id: randomUUID() }), searchParams: Promise.resolve({}) }))
    )
  })
})

describe('PaginaPartido (entrenador)', () => {
  async function crearPartidoDePrueba(): Promise<{ id: string; rival: string }> {
    const idPrincipal = await idDeUsuarioDePrueba('entrenadorPrincipal')
    const equipo = await crearEquipoDePrueba({ entrenadorPrincipalId: idPrincipal })
    const { data: evento } = await admin
      .from('eventos')
      .insert({ tipo: 'partido', equipo_id: equipo.id, fecha_hora: new Date(Date.now() + 24 * 60 * 60_000).toISOString() })
      .select('id')
      .single()
    const rival = `Rival ${randomUUID()}`
    const { data: partido } = await admin.from('partidos').insert({ evento_id: evento!.id, es_local: false, rival }).select('id').single()
    return { id: partido!.id as string, rival }
  }

  it('el principal del equipo ve el partido', async () => {
    const partido = await crearPartidoDePrueba()
    const elemento = await accionComo('entrenadorPrincipal', () => PaginaPartido({ params: Promise.resolve({ id: partido.id }) }))
    expect(contieneTexto(elemento, partido.rival)).toBe(true)
  })

  it('un entrenador ajeno al partido recibe 404', async () => {
    const partido = await crearPartidoDePrueba()
    await esperaNotFound(() => accionComo('entrenadorAjeno', () => PaginaPartido({ params: Promise.resolve({ id: partido.id }) })))
  })
})
