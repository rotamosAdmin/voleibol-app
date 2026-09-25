import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import { registrarRespuestaAsistenciaDeportista } from '@/lib/deportista/registrarRespuestaAsistenciaDeportista'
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

async function crearEventoDePrueba(equipoId: string): Promise<string> {
  const { data, error } = await admin
    .from('eventos')
    .insert({ tipo: 'entrenamiento', equipo_id: equipoId, fecha_hora: new Date().toISOString() })
    .select('id')
    .single()
  if (error || !data) throw new Error(`No se pudo crear el evento de prueba: ${error?.message}`)
  return data.id as string
}

async function crearDeportistaDePrueba(equipoId: string, opciones: { fechaBaja?: string } = {}): Promise<string> {
  const usuarioId = await crearPerfilDePrueba(`deportista-${randomUUID()}@test.local`, { rol: 'deportista' })
  limpieza.usuario(usuarioId)
  const { data: usuario } = await admin.from('usuarios').select('persona_id').eq('id', usuarioId).single()
  const { error } = await admin.from('equipo_deportistas').insert({
    persona_id: usuario!.persona_id,
    equipo_id: equipoId,
    // `equipo_deportistas_fechas_check` exige fecha_baja >= fecha_alta — fijar
    // ambas en el pasado (en vez de solo fecha_baja) para simular una baja
    // ya cerrada sin violar la constraint (fecha_alta por defecto es hoy).
    fecha_alta: opciones.fechaBaja ? '2019-01-01' : undefined,
    fecha_baja: opciones.fechaBaja ?? null,
  })
  if (error) throw new Error(`No se pudo dar de alta al deportista de prueba: ${error.message}`)
  return usuarioId
}

describe('registrarRespuestaAsistenciaDeportista', () => {
  it('registra una respuesta nueva', async () => {
    const equipoId = await crearEquipoDePrueba()
    const eventoId = await crearEventoDePrueba(equipoId)
    const usuarioId = await crearDeportistaDePrueba(equipoId)

    const resultado = await registrarRespuestaAsistenciaDeportista(usuarioId, eventoId, 'confirmado')

    expect(resultado.ok).toBe(true)
    if (resultado.ok) {
      expect(resultado.respuesta.estado).toBe('confirmado')
      expect(resultado.respuesta.eventoId).toBe(eventoId)
    }
  })

  it('una segunda llamada actualiza la respuesta existente en vez de duplicarla', async () => {
    const equipoId = await crearEquipoDePrueba()
    const eventoId = await crearEventoDePrueba(equipoId)
    const usuarioId = await crearDeportistaDePrueba(equipoId)

    await registrarRespuestaAsistenciaDeportista(usuarioId, eventoId, 'confirmado')
    const segunda = await registrarRespuestaAsistenciaDeportista(usuarioId, eventoId, 'rechazado', 'Lesión')

    expect(segunda.ok).toBe(true)
    if (segunda.ok) {
      expect(segunda.respuesta.estado).toBe('rechazado')
      expect(segunda.respuesta.motivo).toBe('Lesión')
    }

    const { data: filas } = await admin
      .from('asistencias_evento')
      .select('id')
      .eq('evento_id', eventoId)
      .eq('deportista_id', usuarioId)
    expect(filas).toHaveLength(1)
  })

  it('rechaza si el deportista no pertenece al equipo del evento', async () => {
    const equipoDelEvento = await crearEquipoDePrueba()
    const otroEquipo = await crearEquipoDePrueba()
    const eventoId = await crearEventoDePrueba(equipoDelEvento)
    const usuarioId = await crearDeportistaDePrueba(otroEquipo)

    const resultado = await registrarRespuestaAsistenciaDeportista(usuarioId, eventoId, 'confirmado')

    expect(resultado.ok).toBe(false)
  })

  it('rechaza si la alta del deportista en el equipo ya está de baja', async () => {
    const equipoId = await crearEquipoDePrueba()
    const eventoId = await crearEventoDePrueba(equipoId)
    const usuarioId = await crearDeportistaDePrueba(equipoId, { fechaBaja: '2020-01-01' })

    const resultado = await registrarRespuestaAsistenciaDeportista(usuarioId, eventoId, 'confirmado')

    expect(resultado.ok).toBe(false)
  })
})
