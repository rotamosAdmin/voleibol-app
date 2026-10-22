import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import { asignarEquipoDeportista, cambiarEquipoDeportista } from '@/app/admin/personas/deportistas/[id]/actions'
import { añadirDeportistaAEquipo } from '@/app/admin/temporadas/[id]/equipos/[equipoId]/deportistasActions'
import { ficharComoDeportista } from '@/app/admin/personas/familias/[id]/actions'
import { accionComo } from '../setup/peticionComo'
import { admin } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

// Feature #638: asignar/cambiar el equipo de un deportista desde su ficha, y
// la regla "un solo equipo por temporada" en todas las vías de alta — ficha
// del deportista, ficha del equipo y fichar desde la familia (la importación
// CSV pasa por el mismo `darDeAltaEnEquipo`, y solo crea personas nuevas,
// así que no puede llegar con un equipo previo).

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

/** Equipo de la temporada activa (DEFAULT `temporada_activa_id()`), o de una temporada de prueba aparte. */
async function crearEquipo(opciones: { temporada?: 'otra-abierta' | 'cerrada' } = {}): Promise<string> {
  let temporadaId: string | undefined
  if (opciones.temporada) {
    temporadaId = randomUUID()
    const { error } = await admin.from('temporadas').insert({
      id: temporadaId,
      nombre: `Temporada de prueba ${temporadaId}`,
      fecha_inicio: '2020-09-01',
      fecha_fin: '2021-06-30',
      activa: false,
    })
    if (error) throw new Error(`No se pudo crear la temporada de prueba: ${error.message}`)
    limpieza.temporada(temporadaId)
  }

  const id = randomUUID()
  const { error } = await admin.from('equipos').insert({ id, nombre: `Equipo de prueba ${id}`, ...(temporadaId ? { temporada_id: temporadaId } : {}) })
  if (error) throw new Error(`No se pudo crear el equipo de prueba: ${error.message}`)
  limpieza.equipo(id)

  if (opciones.temporada === 'cerrada') {
    const { error: errorCierre } = await admin
      .from('temporadas')
      .update({ cerrada: true, cerrada_en: new Date().toISOString() })
      .eq('id', temporadaId!)
    if (errorCierre) throw new Error(`No se pudo cerrar la temporada de prueba: ${errorCierre.message}`)
  }
  return id
}

async function crearDeportista(): Promise<string> {
  const { data, error } = await admin.from('personas').insert({ primer_apellido: '', nombre_pila: `Deportista de prueba ${randomUUID()}` }).select('id').single()
  if (error || !data) throw new Error(`No se pudo crear la persona de prueba: ${error?.message}`)
  limpieza.persona(data.id as string)
  const { error: errorRol } = await admin.from('persona_roles').insert({ persona_id: data.id, rol: 'deportista' })
  if (errorRol) throw new Error(`No se pudo asignar el rol deportista: ${errorRol.message}`)
  return data.id as string
}

async function sembrarAlta(personaId: string, equipoId: string): Promise<string> {
  const { data, error } = await admin
    .from('equipo_deportistas')
    .insert({ persona_id: personaId, equipo_id: equipoId, dorsal_camiseta: 7 })
    .select('id')
    .single()
  if (error || !data) throw new Error(`No se pudo sembrar el alta de prueba: ${error?.message}`)
  return data.id as string
}

async function altasDe(personaId: string) {
  const { data, error } = await admin
    .from('equipo_deportistas')
    .select('id, equipo_id, fecha_baja, dorsal_camiseta, equipo_deportista_posiciones(posicion, es_principal)')
    .eq('persona_id', personaId)
  if (error) throw error
  return data ?? []
}

describe('asignarEquipoDeportista', () => {
  it('un admin asigna equipo con dorsal y posiciones a un deportista sin equipo', async () => {
    const equipoId = await crearEquipo()
    const personaId = await crearDeportista()

    const resultado = await accionComo('admin', () =>
      asignarEquipoDeportista(personaId, equipoId, 10, [
        { posicion: 'central', esPrincipal: true },
        { posicion: 'opuesto', esPrincipal: false },
      ])
    )
    expect(resultado).toEqual({ ok: true })

    const altas = await altasDe(personaId)
    expect(altas).toHaveLength(1)
    expect(altas[0]).toMatchObject({ equipo_id: equipoId, fecha_baja: null, dorsal_camiseta: 10 })
    expect(altas[0].equipo_deportista_posiciones).toHaveLength(2)
  })

  it('rechaza un segundo equipo en la misma temporada', async () => {
    const equipoA = await crearEquipo()
    const equipoB = await crearEquipo()
    const personaId = await crearDeportista()
    await sembrarAlta(personaId, equipoA)

    const resultado = await accionComo('admin', () => asignarEquipoDeportista(personaId, equipoB, null, []))
    expect(resultado.ok).toBe(false)
    if (!resultado.ok) expect(resultado.error).toMatch(/un equipo por temporada/)
    expect((await altasDe(personaId)).filter((a) => a.fecha_baja === null)).toHaveLength(1)
  })

  it('un alta activa en otra temporada no impide asignar equipo en la activa', async () => {
    const equipoOtraTemporada = await crearEquipo({ temporada: 'otra-abierta' })
    const equipoActivo = await crearEquipo()
    const personaId = await crearDeportista()
    await sembrarAlta(personaId, equipoOtraTemporada)

    const resultado = await accionComo('admin', () => asignarEquipoDeportista(personaId, equipoActivo, null, []))
    expect(resultado).toEqual({ ok: true })
  })

  it('solo admite equipos de la temporada activa', async () => {
    const equipoOtraTemporada = await crearEquipo({ temporada: 'otra-abierta' })
    const personaId = await crearDeportista()

    const resultado = await accionComo('admin', () => asignarEquipoDeportista(personaId, equipoOtraTemporada, null, []))
    expect(resultado.ok).toBe(false)
    if (!resultado.ok) expect(resultado.error).toMatch(/temporada activa/)
    expect(await altasDe(personaId)).toHaveLength(0)
  })

  it('la secretaria (sin gestionarDeportivo) y el director técnico (sin gestionarPersonas) no pueden', async () => {
    const equipoId = await crearEquipo()
    const personaId = await crearDeportista()

    for (const usuario of ['secretaria', 'directorTecnico', 'entrenadorPrincipal'] as const) {
      const resultado = await accionComo(usuario, () => asignarEquipoDeportista(personaId, equipoId, null, []))
      expect(resultado.ok).toBe(false)
    }
    expect(await altasDe(personaId)).toHaveLength(0)
  })
})

describe('cambiarEquipoDeportista', () => {
  it('cierra el alta anterior (queda en el historial) y crea la nueva con su dorsal y posiciones', async () => {
    const equipoA = await crearEquipo()
    const equipoB = await crearEquipo()
    const personaId = await crearDeportista()
    const altaA = await sembrarAlta(personaId, equipoA)

    const resultado = await accionComo('admin', () =>
      cambiarEquipoDeportista(altaA, equipoB, 4, [{ posicion: 'libero', esPrincipal: true }])
    )
    expect(resultado).toEqual({ ok: true })

    const altas = await altasDe(personaId)
    expect(altas).toHaveLength(2)
    const anterior = altas.find((a) => a.id === altaA)!
    const nueva = altas.find((a) => a.id !== altaA)!
    expect(anterior.fecha_baja).not.toBeNull()
    expect(nueva).toMatchObject({ equipo_id: equipoB, fecha_baja: null, dorsal_camiseta: 4 })
    expect(nueva.equipo_deportista_posiciones).toEqual([{ posicion: 'libero', es_principal: true }])
  })

  it('si el alta nueva falla, conserva el equipo anterior', async () => {
    const equipoA = await crearEquipo()
    const equipoB = await crearEquipo()
    const personaId = await crearDeportista()
    const altaA = await sembrarAlta(personaId, equipoA)

    // Posición repetida: viola la PK de equipo_deportista_posiciones al insertar la nueva alta.
    const resultado = await accionComo('admin', () =>
      cambiarEquipoDeportista(altaA, equipoB, null, [
        { posicion: 'central', esPrincipal: true },
        { posicion: 'central', esPrincipal: false },
      ])
    )
    expect(resultado.ok).toBe(false)

    const altas = await altasDe(personaId)
    expect(altas).toHaveLength(1)
    expect(altas[0]).toMatchObject({ id: altaA, fecha_baja: null })
  })

  it('rechaza cambiar al mismo equipo', async () => {
    const equipoA = await crearEquipo()
    const personaId = await crearDeportista()
    const altaA = await sembrarAlta(personaId, equipoA)

    const resultado = await accionComo('admin', () => cambiarEquipoDeportista(altaA, equipoA, null, []))
    expect(resultado.ok).toBe(false)
    expect((await altasDe(personaId))[0].fecha_baja).toBeNull()
  })

  it('no toca un alta de una temporada cerrada', async () => {
    const equipoCerrado = await crearEquipo({ temporada: 'cerrada' })
    const equipoActivo = await crearEquipo()
    const personaId = await crearDeportista()
    const altaCerrada = await sembrarAlta(personaId, equipoCerrado)

    const resultado = await accionComo('admin', () => cambiarEquipoDeportista(altaCerrada, equipoActivo, null, []))
    expect(resultado.ok).toBe(false)
    if (!resultado.ok) expect(resultado.error).toMatch(/cerrada/)

    const altas = await altasDe(personaId)
    expect(altas).toHaveLength(1)
    expect(altas[0].fecha_baja).toBeNull()
  })

  it('un entrenador no puede cambiar de equipo a un deportista', async () => {
    const equipoA = await crearEquipo()
    const equipoB = await crearEquipo()
    const personaId = await crearDeportista()
    const altaA = await sembrarAlta(personaId, equipoA)

    const resultado = await accionComo('entrenadorPrincipal', () => cambiarEquipoDeportista(altaA, equipoB, null, []))
    expect(resultado.ok).toBe(false)
    expect(await altasDe(personaId)).toHaveLength(1)
  })
})

describe('ficharComoDeportista (ficha de la familia) aplica la misma regla', () => {
  it('rechaza fichar en un segundo equipo de la misma temporada', async () => {
    const equipoA = await crearEquipo()
    const equipoB = await crearEquipo()
    const personaId = await crearDeportista()
    await sembrarAlta(personaId, equipoA)

    const resultado = await accionComo('admin', () => ficharComoDeportista(personaId, equipoB))
    expect(resultado.ok).toBe(false)
    if (!resultado.ok) expect(resultado.error).toMatch(/un equipo por temporada/)
    expect((await altasDe(personaId)).filter((a) => a.fecha_baja === null)).toHaveLength(1)
  })
})

describe('añadirDeportistaAEquipo (ficha del equipo) aplica la misma regla', () => {
  it('rechaza dar de alta en un segundo equipo de la misma temporada', async () => {
    const equipoA = await crearEquipo()
    const equipoB = await crearEquipo()
    const personaId = await crearDeportista()
    await sembrarAlta(personaId, equipoA)

    const resultado = await accionComo('admin', () => añadirDeportistaAEquipo(equipoB, personaId))
    expect(resultado.ok).toBe(false)
    if (!resultado.ok) expect(resultado.error).toMatch(/un equipo por temporada/)
  })
})
