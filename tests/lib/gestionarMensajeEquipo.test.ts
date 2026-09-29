import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import {
  obtenerEquiposEntrenador,
  obtenerMensajeVigenteEquipo,
  guardarMensajeEquipo,
} from '@/lib/entrenador/gestionarMensajeEquipo'
import { construirFechaHora, sumarDias } from '@/lib/zonaHoraria'
import { admin, crearPerfilDePrueba } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

async function crearEquipoDePrueba(
  opciones: { entrenadorPrincipalId?: string; entrenadorSecundarioId?: string } = {}
): Promise<string> {
  const id = randomUUID()
  await admin.from('equipos').insert({
    id,
    nombre: `Equipo de prueba ${id}`,
    entrenador_principal_id: opciones.entrenadorPrincipalId ?? null,
    entrenador_secundario_id: opciones.entrenadorSecundarioId ?? null,
  })
  limpieza.equipo(id)
  return id
}

async function crearEntrenadorDePrueba(): Promise<string> {
  const usuarioId = await crearPerfilDePrueba(`entrenador-${randomUUID()}@test.local`, { rol: 'entrenador' })
  limpieza.usuario(usuarioId)
  return usuarioId
}

describe('obtenerEquiposEntrenador', () => {
  it('devuelve los equipos donde es principal o secundario, sin los ajenos', async () => {
    const entrenadorId = await crearEntrenadorDePrueba()
    const otroEntrenadorId = await crearEntrenadorDePrueba()
    const comoPrincipal = await crearEquipoDePrueba({ entrenadorPrincipalId: entrenadorId })
    const comoSecundario = await crearEquipoDePrueba({ entrenadorSecundarioId: entrenadorId })
    await crearEquipoDePrueba({ entrenadorPrincipalId: otroEntrenadorId })

    const equipos = await obtenerEquiposEntrenador(entrenadorId)

    expect(equipos.map((e) => e.id).sort()).toEqual([comoPrincipal, comoSecundario].sort())
  })
})

describe('guardarMensajeEquipo / obtenerMensajeVigenteEquipo', () => {
  it('rechaza si el usuario no es entrenador del equipo', async () => {
    const entrenadorId = await crearEntrenadorDePrueba()
    const equipoId = await crearEquipoDePrueba()

    const resultado = await guardarMensajeEquipo(entrenadorId, {
      equipoId,
      titulo: 'Aviso',
      contenido: 'Contenido',
      expiraFecha: null,
    })

    expect(resultado.ok).toBe(false)
  })

  it('inserta un mensaje nuevo si no hay ninguno vigente', async () => {
    const entrenadorId = await crearEntrenadorDePrueba()
    const equipoId = await crearEquipoDePrueba({ entrenadorPrincipalId: entrenadorId })

    const resultado = await guardarMensajeEquipo(entrenadorId, {
      equipoId,
      titulo: 'Cambio de horario',
      contenido: 'El jueves entrenamos a las 18:00',
      expiraFecha: null,
    })

    expect(resultado.ok).toBe(true)

    const vigente = await obtenerMensajeVigenteEquipo(entrenadorId, equipoId)
    expect(vigente?.titulo).toBe('Cambio de horario')
  })

  it('una segunda llamada actualiza el mensaje vigente en vez de crear uno nuevo', async () => {
    const entrenadorId = await crearEntrenadorDePrueba()
    const equipoId = await crearEquipoDePrueba({ entrenadorPrincipalId: entrenadorId })

    await guardarMensajeEquipo(entrenadorId, { equipoId, titulo: 'Primero', contenido: 'A', expiraFecha: null })
    await guardarMensajeEquipo(entrenadorId, { equipoId, titulo: 'Segundo', contenido: 'B', expiraFecha: null })

    const vigente = await obtenerMensajeVigenteEquipo(entrenadorId, equipoId)
    expect(vigente?.titulo).toBe('Segundo')

    const { data: destinatarios } = await admin.from('mensajes_equipo_destinatarios').select('mensaje_id').eq('equipo_id', equipoId)
    expect(destinatarios).toHaveLength(1)
  })

  it('si el mensaje vigente está compartido con otro equipo, guardar no lo muta: crea uno nuevo solo para este equipo', async () => {
    const entrenadorId = await crearEntrenadorDePrueba()
    const equipoA = await crearEquipoDePrueba({ entrenadorPrincipalId: entrenadorId })
    const equipoC = await crearEquipoDePrueba()

    const { data: compartido } = await admin
      .from('mensajes_equipo')
      .insert({ titulo: 'Comunicado compartido', contenido: 'Contenido' })
      .select('id')
      .single()
    await admin.from('mensajes_equipo_destinatarios').insert([
      { equipo_id: equipoA, mensaje_id: compartido!.id },
      { equipo_id: equipoC, mensaje_id: compartido!.id },
    ])

    const resultado = await guardarMensajeEquipo(entrenadorId, {
      equipoId: equipoA,
      titulo: 'Solo para A',
      contenido: 'Contenido nuevo',
      expiraFecha: null,
    })
    expect(resultado.ok).toBe(true)

    // El equipo C conserva el comunicado compartido original, intacto.
    const { data: mensajeCompartido } = await admin.from('mensajes_equipo').select('titulo').eq('id', compartido!.id).single()
    expect(mensajeCompartido?.titulo).toBe('Comunicado compartido')
    const { data: destinatariosC } = await admin.from('mensajes_equipo_destinatarios').select('mensaje_id').eq('equipo_id', equipoC)
    expect(destinatariosC).toEqual([{ mensaje_id: compartido!.id }])

    // El equipo A ve un mensaje nuevo, distinto del compartido.
    const vigenteA = await obtenerMensajeVigenteEquipo(entrenadorId, equipoA)
    expect(vigenteA?.titulo).toBe('Solo para A')
    expect(vigenteA?.id).not.toBe(compartido!.id)
  })

  it('acepta una fecha límite y la convierte al inicio del día siguiente', async () => {
    const entrenadorId = await crearEntrenadorDePrueba()
    const equipoId = await crearEquipoDePrueba({ entrenadorPrincipalId: entrenadorId })

    await guardarMensajeEquipo(entrenadorId, {
      equipoId,
      titulo: 'Convocatoria',
      contenido: 'Trae la equipación completa',
      expiraFecha: '2026-10-05',
    })

    const vigente = await obtenerMensajeVigenteEquipo(entrenadorId, equipoId)
    expect(new Date(vigente!.expiraEn!).toISOString()).toBe(
      new Date(construirFechaHora(sumarDias('2026-10-05', 1), '00:00')).toISOString()
    )
  })

  it('obtenerMensajeVigenteEquipo devuelve null si el usuario no es entrenador del equipo', async () => {
    const entrenadorId = await crearEntrenadorDePrueba()
    const otroEntrenadorId = await crearEntrenadorDePrueba()
    const equipoId = await crearEquipoDePrueba({ entrenadorPrincipalId: entrenadorId })
    await guardarMensajeEquipo(entrenadorId, { equipoId, titulo: 'Aviso', contenido: 'Contenido', expiraFecha: null })

    expect(await obtenerMensajeVigenteEquipo(otroEntrenadorId, equipoId)).toBeNull()
  })
})
