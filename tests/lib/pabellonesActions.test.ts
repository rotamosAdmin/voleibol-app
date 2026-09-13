import { randomUUID } from 'node:crypto'
import { describe, it, expect } from 'vitest'
import {
  crearPabellon,
  actualizarPabellon,
  borrarPabellon,
  crearCancha,
  actualizarCancha,
  borrarCancha,
} from '@/app/admin/pabellones/actions'
import { accionComo } from '../setup/peticionComo'
import { admin } from '../setup/seedUsuarios'

// Regresión de la techdebt #153 (mismo patrón que #151/#152,
// tests/lib/entrenadoresActions.test.ts / tests/lib/equiposActions.test.ts):
// `pabellones`/`canchas` solo estaban protegidas por las policies RLS "Solo
// admin gestiona pabellones"/"Solo admin gestiona canchas". Al migrar su
// acceso a lib/db/ (conexión como "postgres", que Postgres exime de RLS por
// ser el dueño de la tabla — ver docs/DATABASE.md) esa protección desapareció
// y hubo que añadir el chequeo de rol explícito en el propio código — este
// test cubre justo eso, para las 6 funciones de alcance de la #153.

async function crearPabellonDePrueba(): Promise<{ id: string; nombre: string }> {
  const id = randomUUID()
  const nombre = `Pabellón de prueba ${id}`
  const { error } = await admin.from('pabellones').insert({ id, nombre })
  if (error) throw error
  return { id, nombre }
}

async function crearCanchaDePrueba(pabellonId: string): Promise<{ id: string; nombre: string }> {
  const id = randomUUID()
  const nombre = `Cancha de prueba ${id}`
  const { error } = await admin.from('canchas').insert({ id, pabellon_id: pabellonId, nombre })
  if (error) throw error
  return { id, nombre }
}

describe('crearPabellon / actualizarPabellon / borrarPabellon', () => {
  it('un admin puede crear (con canchas), editar y borrar un pabellón', async () => {
    const nombre = `Pabellón de prueba ${randomUUID()}`

    const creado = await accionComo('admin', () =>
      crearPabellon(nombre, 'Calle Falsa 123', [
        { nombre: 'Pista 1', balonesV4000: 2, balonesV5000: 1 },
        { nombre: 'Pista 2', balonesV4000: 0, balonesV5000: 3 },
      ])
    )
    expect(creado).toEqual({ ok: true })

    const { data: fila } = await admin
      .from('pabellones')
      .select('id, club_id, canchas(id, nombre)')
      .eq('nombre', nombre)
      .single()
    expect(fila).toBeTruthy()
    expect(fila?.club_id).toBeTruthy()
    expect(fila?.canchas).toHaveLength(2)

    const editado = await accionComo('admin', () => actualizarPabellon(fila!.id, nombre, 'Calle Nueva 456'))
    expect(editado).toEqual({ ok: true })

    const { data: filaEditada } = await admin.from('pabellones').select('direccion').eq('id', fila!.id).single()
    expect(filaEditada?.direccion).toBe('Calle Nueva 456')

    const borrado = await accionComo('admin', () => borrarPabellon(fila!.id, nombre))
    expect(borrado).toEqual({ ok: true })
  })

  it('un entrenador (no admin) NO puede crear, editar ni borrar un pabellón', async () => {
    const { id: pabellonId, nombre } = await crearPabellonDePrueba()

    const creado = await accionComo('entrenadorPrincipal', () =>
      crearPabellon(`Intruso ${randomUUID()}`, '', [])
    )
    expect(creado.ok).toBe(false)
    if (!creado.ok) expect(creado.error).toMatch(/administrador/i)

    const editado = await accionComo('entrenadorPrincipal', () =>
      actualizarPabellon(pabellonId, 'Nombre no autorizado', '')
    )
    expect(editado.ok).toBe(false)
    if (!editado.ok) expect(editado.error).toMatch(/administrador/i)

    const borrado = await accionComo('entrenadorPrincipal', () => borrarPabellon(pabellonId, nombre))
    expect(borrado.ok).toBe(false)
    if (!borrado.ok) expect(borrado.error).toMatch(/administrador/i)

    const { data: sigueAhi } = await admin.from('pabellones').select('nombre').eq('id', pabellonId).single()
    expect(sigueAhi?.nombre).toBe(nombre)
  })

  it('borrar un pabellón con una cancha que tiene horarios asociados falla con un mensaje legible', async () => {
    const { id: pabellonId, nombre } = await crearPabellonDePrueba()
    const { id: canchaId } = await crearCanchaDePrueba(pabellonId)
    const { data: equipo, error: errorEquipo } = await admin
      .from('equipos')
      .insert({ nombre: `Equipo de prueba ${randomUUID()}` })
      .select('id')
      .single()
    if (errorEquipo || !equipo) throw new Error(`No se pudo crear el equipo de prueba: ${errorEquipo?.message}`)

    const { error: errorHorario } = await admin
      .from('horarios_planificados')
      .insert({ equipo_id: equipo.id, cancha_id: canchaId, dia_semana: 1, hora_inicio: '10:00' })
    if (errorHorario) throw new Error(`No se pudo crear el horario de prueba: ${errorHorario.message}`)

    const borrado = await accionComo('admin', () => borrarPabellon(pabellonId, nombre))
    expect(borrado.ok).toBe(false)
    if (!borrado.ok) expect(borrado.error).toMatch(/todavía tiene entrenamientos/i)
  })
})

describe('crearCancha / actualizarCancha / borrarCancha', () => {
  it('un admin puede añadir, editar y borrar una cancha', async () => {
    const { id: pabellonId } = await crearPabellonDePrueba()
    const nombre = `Cancha de prueba ${randomUUID()}`

    const creada = await accionComo('admin', () => crearCancha(pabellonId, nombre, 4, 2))
    expect(creada).toEqual({ ok: true })

    const { data: fila } = await admin.from('canchas').select('id').eq('nombre', nombre).single()
    expect(fila).toBeTruthy()

    const editada = await accionComo('admin', () => actualizarCancha(fila!.id, nombre, 5, 6))
    expect(editada).toEqual({ ok: true })

    const { data: filaEditada } = await admin
      .from('canchas')
      .select('balones_v4000, balones_v5000')
      .eq('id', fila!.id)
      .single()
    expect(filaEditada?.balones_v4000).toBe(5)
    expect(filaEditada?.balones_v5000).toBe(6)

    const borrada = await accionComo('admin', () => borrarCancha(fila!.id, nombre))
    expect(borrada).toEqual({ ok: true })
  })

  it('un entrenador (no admin) NO puede añadir, editar ni borrar una cancha', async () => {
    const { id: pabellonId } = await crearPabellonDePrueba()
    const { id: canchaId, nombre } = await crearCanchaDePrueba(pabellonId)

    const creada = await accionComo('entrenadorPrincipal', () =>
      crearCancha(pabellonId, `Intrusa ${randomUUID()}`, 0, 0)
    )
    expect(creada.ok).toBe(false)
    if (!creada.ok) expect(creada.error).toMatch(/administrador/i)

    const editada = await accionComo('entrenadorPrincipal', () =>
      actualizarCancha(canchaId, 'Nombre no autorizado', 9, 9)
    )
    expect(editada.ok).toBe(false)
    if (!editada.ok) expect(editada.error).toMatch(/administrador/i)

    const borrada = await accionComo('entrenadorPrincipal', () => borrarCancha(canchaId, nombre))
    expect(borrada.ok).toBe(false)
    if (!borrada.ok) expect(borrada.error).toMatch(/administrador/i)

    const { data: sigueAhi } = await admin.from('canchas').select('nombre').eq('id', canchaId).single()
    expect(sigueAhi?.nombre).toBe(nombre)
  })
})
