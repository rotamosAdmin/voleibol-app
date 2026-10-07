import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll, beforeAll } from 'vitest'
import { obtenerMiEquipoDeportista } from '@/lib/deportista/obtenerMiEquipoDeportista'
import { admin, crearPerfilDePrueba, idDeUsuarioDePrueba } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

// Feature #583 (RLS real): las lecturas corren en nombre de un usuario del club.
let usuarioPruebaId: string
beforeAll(async () => {
  usuarioPruebaId = await idDeUsuarioDePrueba('entrenadorPrincipal')
})

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

async function crearEquipoDePrueba(opciones: {
  categoria?: string | null
  genero?: string | null
  tipoLiga?: string | null
  entrenadorPrincipalId?: string | null
  entrenadorSecundarioId?: string | null
} = {}): Promise<string> {
  const id = randomUUID()
  await admin.from('equipos').insert({
    id,
    nombre: `Equipo de prueba ${id}`,
    categoria: opciones.categoria ?? null,
    genero: opciones.genero ?? null,
    tipo_liga: opciones.tipoLiga ?? null,
    entrenador_principal_id: opciones.entrenadorPrincipalId ?? null,
    entrenador_secundario_id: opciones.entrenadorSecundarioId ?? null,
  })
  limpieza.equipo(id)
  return id
}

// Sembrado por la migración de la #357 — mismo helper que
// tests/lib/obtenerProximoPartidoDeportista.test.ts.
async function obtenerProveedorId(code: string): Promise<string> {
  const { data, error } = await admin.from('proveedores_competicion').select('id').eq('code', code).single()
  if (error || !data) throw new Error(`No se pudo obtener el proveedor '${code}' sembrado: ${error?.message}`)
  return data.id as string
}

async function crearCompeticionDePrueba(
  equipoId: string,
  grupo: string | null,
  proveedorCode = 'manual'
): Promise<string> {
  const proveedorId = await obtenerProveedorId(proveedorCode)
  const { data, error } = await admin
    .from('competiciones')
    .insert({ equipo_id: equipoId, proveedor_id: proveedorId, external_id: `${proveedorCode}-${randomUUID()}`, grupo })
    .select('id')
    .single()
  if (error || !data) throw new Error(`No se pudo crear la competición de prueba: ${error?.message}`)
  return limpieza.competicion(data.id as string)
}

// `personas.nombre` tiene una restricción de unicidad — se añade un sufijo
// aleatorio al nombre "de negocio" para no chocar con otros ficheros de test
// (o con otras `it` de este mismo fichero) que puedan sembrar el mismo
// nombre en paralelo, conservando el nombre pedido como prefijo legible.
function nombreDePrueba(nombre: string): string {
  return `${nombre} ${randomUUID()}`
}

async function crearEntrenadorDePrueba(nombre: string): Promise<{ usuarioId: string; nombre: string }> {
  const nombreCompleto = nombreDePrueba(nombre)
  const usuarioId = await crearPerfilDePrueba(`entrenador-${randomUUID()}@test.local`, { rol: 'entrenador', nombre: nombreCompleto })
  limpieza.usuario(usuarioId)
  return { usuarioId, nombre: nombreCompleto }
}

async function crearJugadorDePrueba(
  equipoId: string,
  opciones: {
    nombre: string
    dorsal?: number | null
    posiciones?: { posicion: string; esPrincipal: boolean }[]
    capitania?: 'capitan' | 'subcapitan'
    fechaAlta?: string
  }
): Promise<{ usuarioId: string; personaId: string; nombre: string }> {
  const nombreCompleto = nombreDePrueba(opciones.nombre)
  const usuarioId = await crearPerfilDePrueba(`deportista-${randomUUID()}@test.local`, {
    rol: 'deportista',
    nombre: nombreCompleto,
  })
  limpieza.usuario(usuarioId)
  const { data: usuario } = await admin.from('usuarios').select('persona_id').eq('id', usuarioId).single()
  const personaId = usuario!.persona_id as string

  const { data: equipoDeportista } = await admin
    .from('equipo_deportistas')
    .insert({
      persona_id: personaId,
      equipo_id: equipoId,
      dorsal_camiseta: opciones.dorsal ?? null,
      capitania: opciones.capitania ?? null,
      ...(opciones.fechaAlta ? { fecha_alta: opciones.fechaAlta } : {}),
    })
    .select('id')
    .single()

  for (const p of opciones.posiciones ?? []) {
    await admin
      .from('equipo_deportista_posiciones')
      .insert({ equipo_deportista_id: equipoDeportista!.id, posicion: p.posicion, es_principal: p.esPrincipal })
  }

  return { usuarioId, personaId, nombre: nombreCompleto }
}

describe('obtenerMiEquipoDeportista', () => {
  it('sin equipoIds, devuelve null sin consultar', async () => {
    expect(await obtenerMiEquipoDeportista([], randomUUID(), usuarioPruebaId)).toBeNull()
  })

  it('toma el primer equipo de la lista cuando hay varios (issue #441: sin mockup que contemple varios a la vez)', async () => {
    const equipoUno = await crearEquipoDePrueba({ categoria: 'cadete' })
    const equipoDos = await crearEquipoDePrueba({ categoria: 'senior' })

    const miEquipo = await obtenerMiEquipoDeportista([equipoUno, equipoDos], randomUUID(), usuarioPruebaId)

    expect(miEquipo!.id).toBe(equipoUno)
  })

  it('devuelve categoría/género/tipo de liga del equipo', async () => {
    const equipoId = await crearEquipoDePrueba({ categoria: 'cadete', genero: 'femenino', tipoLiga: 'federado' })

    const miEquipo = await obtenerMiEquipoDeportista([equipoId], randomUUID(), usuarioPruebaId)

    expect(miEquipo).toMatchObject({ categoria: 'cadete', genero: 'femenino', tipoLiga: 'federado' })
  })

  it('sin competición enlazada, el escudo es el respaldo manual del club único (no hay escudo por equipo)', async () => {
    const original = process.env.FMVB_CLUB_ID
    process.env.FMVB_CLUB_ID = '21'
    try {
      const equipoId = await crearEquipoDePrueba()
      const { data: club } = await admin.from('clubes').select('escudo_url').single()

      const miEquipo = await obtenerMiEquipoDeportista([equipoId], randomUUID(), usuarioPruebaId)

      expect(miEquipo!.escudoUrl).toBe(club!.escudo_url)
    } finally {
      if (original === undefined) delete process.env.FMVB_CLUB_ID
      else process.env.FMVB_CLUB_ID = original
    }
  })

  it('con competición enlazada a fmvb y FMVB_CLUB_ID configurado, el escudo es el del proxy de escudos (issue #479)', async () => {
    const original = process.env.FMVB_CLUB_ID
    process.env.FMVB_CLUB_ID = '21'
    try {
      const equipoId = await crearEquipoDePrueba()
      await crearCompeticionDePrueba(equipoId, null, 'fmvb')

      const miEquipo = await obtenerMiEquipoDeportista([equipoId], randomUUID(), usuarioPruebaId)

      expect(miEquipo!.escudoUrl).toBe('/api/escudos/fmvb/21')
    } finally {
      if (original === undefined) delete process.env.FMVB_CLUB_ID
      else process.env.FMVB_CLUB_ID = original
    }
  })

  // Issue #505: con competición enlazada a rfevb y RFEVB_CLUB_ID configurado,
  // el escudo es el del proxy de escudos con proveedor rfevb.
  it('con competición enlazada a rfevb y RFEVB_CLUB_ID configurado, el escudo es el del proxy de escudos', async () => {
    const original = process.env.RFEVB_CLUB_ID
    process.env.RFEVB_CLUB_ID = '9371'
    try {
      const equipoId = await crearEquipoDePrueba()
      await crearCompeticionDePrueba(equipoId, null, 'rfevb')

      const miEquipo = await obtenerMiEquipoDeportista([equipoId], randomUUID(), usuarioPruebaId)

      expect(miEquipo!.escudoUrl).toBe('/api/escudos/rfevb/9371')
    } finally {
      if (original === undefined) delete process.env.RFEVB_CLUB_ID
      else process.env.RFEVB_CLUB_ID = original
    }
  })

  // Issue #505: un club con equipos en varias federaciones no debe mostrar
  // siempre el escudo de la primera que se configure — tiene que ser el
  // proveedor de la competición real de este equipo. Antes de la #505,
  // FMVB_CLUB_ID por sí solo ya bastaba, sin mirar la competición.
  it('con FMVB_CLUB_ID configurado pero competición enlazada a rfevb (sin RFEVB_CLUB_ID), cae al respaldo manual', async () => {
    const original = process.env.FMVB_CLUB_ID
    process.env.FMVB_CLUB_ID = '21'
    try {
      const equipoId = await crearEquipoDePrueba()
      await crearCompeticionDePrueba(equipoId, null, 'rfevb')
      const { data: club } = await admin.from('clubes').select('escudo_url').single()

      const miEquipo = await obtenerMiEquipoDeportista([equipoId], randomUUID(), usuarioPruebaId)

      expect(miEquipo!.escudoUrl).toBe(club!.escudo_url)
    } finally {
      if (original === undefined) delete process.env.FMVB_CLUB_ID
      else process.env.FMVB_CLUB_ID = original
    }
  })

  it('sin competición enlazada, el grupo es null', async () => {
    const equipoId = await crearEquipoDePrueba()

    const miEquipo = await obtenerMiEquipoDeportista([equipoId], randomUUID(), usuarioPruebaId)

    expect(miEquipo!.grupo).toBeNull()
  })

  it('con competición sincronizada enlazada, devuelve su grupo', async () => {
    const equipoId = await crearEquipoDePrueba()
    await crearCompeticionDePrueba(equipoId, 'Grupo A')

    const miEquipo = await obtenerMiEquipoDeportista([equipoId], randomUUID(), usuarioPruebaId)

    expect(miEquipo!.grupo).toBe('Grupo A')
  })

  it('los jugadores se ordenan por dorsal ascendente, sin dorsal al final', async () => {
    const equipoId = await crearEquipoDePrueba()
    const sara = await crearJugadorDePrueba(equipoId, { nombre: 'Sara Vila', dorsal: 10 })
    const lucia = await crearJugadorDePrueba(equipoId, { nombre: 'Lucía Ruiz', dorsal: 4 })
    const sinDorsal = await crearJugadorDePrueba(equipoId, { nombre: 'Sin Dorsal', dorsal: null })

    const miEquipo = await obtenerMiEquipoDeportista([equipoId], randomUUID(), usuarioPruebaId)

    expect(miEquipo!.jugadores.map((j) => j.nombre)).toEqual([lucia.nombre, sara.nombre, sinDorsal.nombre])
  })

  it('combina las posiciones de cada jugador, con esPrincipal', async () => {
    const equipoId = await crearEquipoDePrueba()
    await crearJugadorDePrueba(equipoId, {
      nombre: 'Lucía Ruiz',
      dorsal: 4,
      posiciones: [{ posicion: 'libero', esPrincipal: true }],
    })

    const miEquipo = await obtenerMiEquipoDeportista([equipoId], randomUUID(), usuarioPruebaId)

    expect(miEquipo!.jugadores[0].posiciones).toEqual([{ posicion: 'libero', esPrincipal: true }])
  })

  it('feature #640: devuelve la capitanía y la fecha de alta de cada jugador', async () => {
    const equipoId = await crearEquipoDePrueba()
    const capitana = await crearJugadorDePrueba(equipoId, { nombre: 'Capitana', dorsal: 4, capitania: 'capitan', fechaAlta: '2025-09-01' })
    const sinCargo = await crearJugadorDePrueba(equipoId, { nombre: 'Sin cargo', dorsal: 6, fechaAlta: '2025-10-15' })

    const miEquipo = await obtenerMiEquipoDeportista([equipoId], randomUUID(), usuarioPruebaId)

    const porNombre = Object.fromEntries(miEquipo!.jugadores.map((j) => [j.nombre, { capitania: j.capitania, fechaAlta: j.fechaAlta }]))
    expect(porNombre).toEqual({
      [capitana.nombre]: { capitania: 'capitan', fechaAlta: '2025-09-01' },
      [sinCargo.nombre]: { capitania: null, fechaAlta: '2025-10-15' },
    })
  })

  it('issue #441: marca esYo solo en el jugador cuya personaId coincide con la del deportista logueado', async () => {
    const equipoId = await crearEquipoDePrueba()
    const yo = await crearJugadorDePrueba(equipoId, { nombre: 'Lucía Ruiz', dorsal: 4 })
    const otra = await crearJugadorDePrueba(equipoId, { nombre: 'Marta Pérez', dorsal: 6 })

    const miEquipo = await obtenerMiEquipoDeportista([equipoId], yo.personaId, usuarioPruebaId)

    const porNombre = Object.fromEntries(miEquipo!.jugadores.map((j) => [j.nombre, j.esYo]))
    expect(porNombre).toEqual({ [yo.nombre]: true, [otra.nombre]: false })
  })

  it('un jugador dado de baja no aparece', async () => {
    const equipoId = await crearEquipoDePrueba()
    const { personaId } = await crearJugadorDePrueba(equipoId, { nombre: 'De baja', dorsal: 1 })
    const hoy = new Date().toISOString().slice(0, 10)
    const { error } = await admin
      .from('equipo_deportistas')
      .update({ fecha_baja: hoy })
      .eq('persona_id', personaId)
      .eq('equipo_id', equipoId)
    if (error) throw error

    const miEquipo = await obtenerMiEquipoDeportista([equipoId], randomUUID(), usuarioPruebaId)

    expect(miEquipo!.jugadores).toHaveLength(0)
  })

  it('sin entrenadores asignados, el cuerpo técnico está vacío', async () => {
    const equipoId = await crearEquipoDePrueba()

    const miEquipo = await obtenerMiEquipoDeportista([equipoId], randomUUID(), usuarioPruebaId)

    expect(miEquipo!.cuerpoTecnico).toEqual([])
  })

  it('issue #441: cuerpo técnico devuelve principal y secundario, con su rol', async () => {
    const principal = await crearEntrenadorDePrueba('Marta Gómez')
    const secundario = await crearEntrenadorDePrueba('Javier Ruiz')
    const equipoId = await crearEquipoDePrueba({
      entrenadorPrincipalId: principal.usuarioId,
      entrenadorSecundarioId: secundario.usuarioId,
    })

    const miEquipo = await obtenerMiEquipoDeportista([equipoId], randomUUID(), usuarioPruebaId)

    expect(miEquipo!.cuerpoTecnico).toEqual([
      { rol: 'principal', nombre: principal.nombre },
      { rol: 'secundario', nombre: secundario.nombre },
    ])
  })

  it('sin entrenador secundario, solo devuelve el principal', async () => {
    const principal = await crearEntrenadorDePrueba('Marta Gómez')
    const equipoId = await crearEquipoDePrueba({ entrenadorPrincipalId: principal.usuarioId })

    const miEquipo = await obtenerMiEquipoDeportista([equipoId], randomUUID(), usuarioPruebaId)

    expect(miEquipo!.cuerpoTecnico).toEqual([{ rol: 'principal', nombre: principal.nombre }])
  })
})
