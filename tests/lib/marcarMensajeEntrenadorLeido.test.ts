import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import { marcarMensajeEntrenadorLeido } from '@/lib/deportista/marcarMensajeEntrenadorLeido'
import { admin, crearPerfilDePrueba } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

async function crearEquipoDePrueba(): Promise<string> {
  const id = randomUUID()
  await admin.from('equipos').insert({ id, nombre: `Equipo de prueba ${id}` })
  limpieza.equipo(id)
  return id
}

async function crearMensajeDePrueba(equipoId: string): Promise<string> {
  const { data, error } = await admin
    .from('mensajes_equipo')
    .insert({ titulo: 'Aviso', contenido: 'Contenido de prueba' })
    .select('id')
    .single()
  if (error || !data) throw new Error(`No se pudo crear el mensaje de prueba: ${error?.message}`)
  const { error: errorDestinatario } = await admin
    .from('mensajes_equipo_destinatarios')
    .insert({ equipo_id: equipoId, mensaje_id: data.id })
  if (errorDestinatario) throw new Error(`No se pudo vincular el mensaje de prueba: ${errorDestinatario.message}`)
  return data.id as string
}

async function crearDeportistaDePrueba(equipoId: string): Promise<string> {
  const usuarioId = await crearPerfilDePrueba(`deportista-${randomUUID()}@test.local`, { rol: 'deportista' })
  limpieza.usuario(usuarioId)
  const { data: usuario } = await admin.from('usuarios').select('persona_id').eq('id', usuarioId).single()
  const { error } = await admin.from('equipo_deportistas').insert({ persona_id: usuario!.persona_id, equipo_id: equipoId })
  if (error) throw new Error(`No se pudo dar de alta al deportista de prueba: ${error.message}`)
  return usuarioId
}

async function existeLectura(mensajeId: string, usuarioId: string): Promise<boolean> {
  const { data } = await admin
    .from('mensajes_equipo_lecturas')
    .select('id')
    .eq('mensaje_id', mensajeId)
    .eq('usuario_id', usuarioId)
  return (data?.length ?? 0) > 0
}

describe('marcarMensajeEntrenadorLeido', () => {
  it('marca como leído un mensaje del propio equipo', async () => {
    const equipoId = await crearEquipoDePrueba()
    const mensajeId = await crearMensajeDePrueba(equipoId)
    const usuarioId = await crearDeportistaDePrueba(equipoId)

    await marcarMensajeEntrenadorLeido(usuarioId, mensajeId)

    expect(await existeLectura(mensajeId, usuarioId)).toBe(true)
  })

  it('una segunda llamada no falla ni duplica la marca', async () => {
    const equipoId = await crearEquipoDePrueba()
    const mensajeId = await crearMensajeDePrueba(equipoId)
    const usuarioId = await crearDeportistaDePrueba(equipoId)

    await marcarMensajeEntrenadorLeido(usuarioId, mensajeId)
    await marcarMensajeEntrenadorLeido(usuarioId, mensajeId)

    const { data } = await admin
      .from('mensajes_equipo_lecturas')
      .select('id')
      .eq('mensaje_id', mensajeId)
      .eq('usuario_id', usuarioId)
    expect(data).toHaveLength(1)
  })

  it('no marca nada si el deportista no pertenece al equipo del mensaje', async () => {
    const equipoDelMensaje = await crearEquipoDePrueba()
    const otroEquipo = await crearEquipoDePrueba()
    const mensajeId = await crearMensajeDePrueba(equipoDelMensaje)
    const usuarioId = await crearDeportistaDePrueba(otroEquipo)

    await marcarMensajeEntrenadorLeido(usuarioId, mensajeId)

    expect(await existeLectura(mensajeId, usuarioId)).toBe(false)
  })
})
