import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import {
  obtenerEquiposEntrenador,
  obtenerMensajeVigenteEquipo,
  guardarMensajeEquipo,
  guardarMensajeEquipos,
  obtenerComunicadosVigentesEntrenador,
} from '@/lib/entrenador/gestionarMensajeEquipo'
import { LIMITE_CONTENIDO_MENSAJE } from '@/lib/entrenador/limiteMensaje'
import { construirFechaHora, fechaHoyEnZonaClub, sumarDias, ZONA_HORARIA_POR_DEFECTO } from '@/lib/zonaHoraria'
import { admin, crearPerfilDePrueba } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

// Zona del club de prueba (la que tiene `clubes.zona_horaria` por defecto).
const zona = ZONA_HORARIA_POR_DEFECTO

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
    // Siempre en el futuro respecto al reloj real: el CHECK
    // mensajes_equipo_vigencia_check exige expira_en > publicado_en (now()),
    // y una fecha fija acaba quedando en el pasado y rompe el test.
    const expiraFecha = sumarDias(fechaHoyEnZonaClub(zona).fechaISO, 7)

    await guardarMensajeEquipo(entrenadorId, {
      equipoId,
      titulo: 'Convocatoria',
      contenido: 'Trae la equipación completa',
      expiraFecha,
    })

    const vigente = await obtenerMensajeVigenteEquipo(entrenadorId, equipoId)
    expect(new Date(vigente!.expiraEn!).toISOString()).toBe(
      new Date(construirFechaHora(zona, sumarDias(expiraFecha, 1), '00:00')).toISOString()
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

async function mensajeDe(equipoId: string): Promise<string | null> {
  const { data } = await admin.from('mensajes_equipo_destinatarios').select('mensaje_id').eq('equipo_id', equipoId)
  return data?.[0]?.mensaje_id ?? null
}

describe('guardarMensajeEquipos (issue #527, varios destinatarios)', () => {
  it('publica un único comunicado compartido por todos los equipos elegidos', async () => {
    const entrenadorId = await crearEntrenadorDePrueba()
    const equipoA = await crearEquipoDePrueba({ entrenadorPrincipalId: entrenadorId })
    const equipoB = await crearEquipoDePrueba({ entrenadorSecundarioId: entrenadorId })

    const resultado = await guardarMensajeEquipos(entrenadorId, {
      equipoIds: [equipoA, equipoB],
      titulo: 'Camiseta blanca',
      contenido: 'Llevar camiseta blanca',
      expiraFecha: null,
    })

    expect(resultado.ok).toBe(true)
    const id = resultado.ok ? resultado.id : null
    expect(await mensajeDe(equipoA)).toBe(id)
    expect(await mensajeDe(equipoB)).toBe(id)
  })

  it('con los mismos destinatarios que el comunicado vigente, lo actualiza en el sitio', async () => {
    const entrenadorId = await crearEntrenadorDePrueba()
    const equipoA = await crearEquipoDePrueba({ entrenadorPrincipalId: entrenadorId })
    const equipoB = await crearEquipoDePrueba({ entrenadorPrincipalId: entrenadorId })

    const primero = await guardarMensajeEquipos(entrenadorId, { equipoIds: [equipoA, equipoB], titulo: 'Uno', contenido: 'A', expiraFecha: null })
    const segundo = await guardarMensajeEquipos(entrenadorId, { equipoIds: [equipoB, equipoA], titulo: 'Dos', contenido: 'B', expiraFecha: null })

    expect(primero.ok && segundo.ok && primero.id === segundo.id).toBe(true)
    expect((await obtenerMensajeVigenteEquipo(entrenadorId, equipoA))?.titulo).toBe('Dos')
  })

  it('sustituye el comunicado de los equipos elegidos, conserva el de los no elegidos y borra el que queda huérfano', async () => {
    const entrenadorId = await crearEntrenadorDePrueba()
    const equipoA = await crearEquipoDePrueba({ entrenadorPrincipalId: entrenadorId })
    const equipoB = await crearEquipoDePrueba({ entrenadorPrincipalId: entrenadorId })
    const equipoC = await crearEquipoDePrueba({ entrenadorPrincipalId: entrenadorId })

    const compartido = await guardarMensajeEquipos(entrenadorId, { equipoIds: [equipoA, equipoB], titulo: 'Compartido', contenido: 'AB', expiraFecha: null })
    const propioC = await guardarMensajeEquipos(entrenadorId, { equipoIds: [equipoC], titulo: 'Solo C', contenido: 'C', expiraFecha: null })

    const nuevo = await guardarMensajeEquipos(entrenadorId, { equipoIds: [equipoB, equipoC], titulo: 'Nuevo', contenido: 'BC', expiraFecha: null })
    expect(nuevo.ok).toBe(true)
    const nuevoId = nuevo.ok ? nuevo.id : null

    expect(await mensajeDe(equipoA)).toBe(compartido.ok ? compartido.id : null)
    expect((await obtenerMensajeVigenteEquipo(entrenadorId, equipoA))?.titulo).toBe('Compartido')
    expect(await mensajeDe(equipoB)).toBe(nuevoId)
    expect(await mensajeDe(equipoC)).toBe(nuevoId)

    const { data: huerfano } = await admin.from('mensajes_equipo').select('id').eq('id', propioC.ok ? propioC.id : '')
    expect(huerfano).toEqual([])
  })

  it('rechaza si alguno de los equipos no es suyo, sin tocar nada', async () => {
    const entrenadorId = await crearEntrenadorDePrueba()
    const propio = await crearEquipoDePrueba({ entrenadorPrincipalId: entrenadorId })
    const ajeno = await crearEquipoDePrueba()

    const resultado = await guardarMensajeEquipos(entrenadorId, { equipoIds: [propio, ajeno], titulo: 'Aviso', contenido: 'X', expiraFecha: null })

    expect(resultado.ok).toBe(false)
    expect(await mensajeDe(propio)).toBeNull()
  })

  it('rechaza sin destinatarios, sin título o con un contenido por encima del límite', async () => {
    const entrenadorId = await crearEntrenadorDePrueba()
    const equipoId = await crearEquipoDePrueba({ entrenadorPrincipalId: entrenadorId })

    expect((await guardarMensajeEquipos(entrenadorId, { equipoIds: [], titulo: 'A', contenido: 'B', expiraFecha: null })).ok).toBe(false)
    expect((await guardarMensajeEquipos(entrenadorId, { equipoIds: [equipoId], titulo: '  ', contenido: 'B', expiraFecha: null })).ok).toBe(false)
    expect(
      (await guardarMensajeEquipos(entrenadorId, {
        equipoIds: [equipoId],
        titulo: 'A',
        contenido: 'x'.repeat(LIMITE_CONTENIDO_MENSAJE + 1),
        expiraFecha: null,
      })).ok
    ).toBe(false)
    expect(await mensajeDe(equipoId)).toBeNull()
  })
})

describe('obtenerComunicadosVigentesEntrenador (issue #527)', () => {
  it('devuelve los comunicados vigentes de sus equipos con sus destinatarios, del más reciente al más antiguo', async () => {
    const entrenadorId = await crearEntrenadorDePrueba()
    const equipoA = await crearEquipoDePrueba({ entrenadorPrincipalId: entrenadorId })
    const equipoB = await crearEquipoDePrueba({ entrenadorPrincipalId: entrenadorId })
    const equipoC = await crearEquipoDePrueba({ entrenadorPrincipalId: entrenadorId })
    const ajeno = await crearEquipoDePrueba()

    await guardarMensajeEquipos(entrenadorId, { equipoIds: [equipoA, equipoB], titulo: 'Antiguo', contenido: 'AB', expiraFecha: null })
    await guardarMensajeEquipos(entrenadorId, { equipoIds: [equipoC], titulo: 'Reciente', contenido: 'C', expiraFecha: '2099-12-31' })

    const { data: expirado } = await admin
      .from('mensajes_equipo')
      .insert({ titulo: 'Expirado', contenido: 'X', publicado_en: '2020-01-01T00:00:00Z', expira_en: '2020-01-02T00:00:00Z' })
      .select('id')
      .single()
    await admin.from('mensajes_equipo_destinatarios').insert({ equipo_id: ajeno, mensaje_id: expirado!.id })

    const comunicados = await obtenerComunicadosVigentesEntrenador(entrenadorId)

    expect(comunicados.map((c) => c.titulo)).toEqual(['Reciente', 'Antiguo'])
    expect(comunicados[0].equipoIds).toEqual([equipoC])
    expect(comunicados[0].expiraEn).not.toBeNull()
    expect([...comunicados[1].equipoIds].sort()).toEqual([equipoA, equipoB].sort())
  })
})
