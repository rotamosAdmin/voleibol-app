import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import { obtenerDashboardDeportista } from '@/lib/deportista/obtenerDashboardDeportista'
import { admin, crearPerfilDePrueba } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'
import { fechaHoyEnZonaClub, construirFechaHora, sumarDias, ZONA_HORARIA_POR_DEFECTO } from '@/lib/zonaHoraria'

// Zona del club de prueba (la que tiene `clubes.zona_horaria` por defecto).
const zona = ZONA_HORARIA_POR_DEFECTO

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

async function crearEquipoDePrueba(): Promise<string> {
  const id = randomUUID()
  await admin.from('equipos').insert({ id, nombre: `Equipo de prueba ${id}` })
  limpieza.equipo(id)
  return id
}

async function crearDeportistaDePrueba(): Promise<{ usuarioId: string; personaId: string; nombre: string }> {
  const id = randomUUID()
  const nombre = `Deportista de prueba ${id}`
  const usuarioId = await crearPerfilDePrueba(`deportista-dashboard-${id}@test.local`, { nombre, rol: 'deportista' })
  limpieza.usuario(usuarioId)
  const { data } = await admin.from('usuarios').select('persona_id').eq('id', usuarioId).single()
  return { usuarioId, personaId: data!.persona_id as string, nombre }
}

describe('obtenerDashboardDeportista', () => {
  it('persona inexistente: devuelve null', async () => {
    expect(await obtenerDashboardDeportista(randomUUID(), randomUUID())).toBeNull()
  })

  it('sin ningún equipo, devuelve el nombre con todos los bloques vacíos', async () => {
    const { usuarioId, personaId, nombre } = await crearDeportistaDePrueba()

    const dashboard = await obtenerDashboardDeportista(usuarioId, personaId)

    expect(dashboard).toMatchObject({
      nombre,
      equipos: [],
      proximoEntrenamiento: null,
      proximoPartido: null,
      clasificaciones: [],
      resultados: [],
      mensajeEntrenador: null,
      miEquipo: null,
    })
  })

  it('agrega próximo partido y mensaje del entrenador del equipo con alta activa', async () => {
    const { usuarioId, personaId } = await crearDeportistaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    await admin.from('equipo_deportistas').insert({ persona_id: personaId, equipo_id: equipoId })

    const { fechaISO: hoy } = fechaHoyEnZonaClub(zona)
    const { data: evento } = await admin
      .from('eventos')
      .insert({
        tipo: 'partido',
        equipo_id: equipoId,
        fecha_hora: construirFechaHora(zona, sumarDias(hoy, 1), '18:00'),
        duracion_minutos: 90,
      })
      .select('id')
      .single()
    await admin.from('partidos').insert({ evento_id: evento!.id, es_local: true, rival: 'Rival del dashboard' })
    const { data: mensaje } = await admin
      .from('mensajes_equipo')
      .insert({ titulo: 'Aviso del dashboard', contenido: 'Contenido', publicado_en: new Date().toISOString() })
      .select('id')
      .single()
    await admin.from('mensajes_equipo_destinatarios').insert({ equipo_id: equipoId, mensaje_id: mensaje!.id })

    const dashboard = await obtenerDashboardDeportista(usuarioId, personaId)

    expect(dashboard?.equipos.map((e) => e.id)).toEqual([equipoId])
    expect(dashboard?.proximoPartido).toMatchObject({ rival: 'Rival del dashboard' })
    expect(dashboard?.mensajeEntrenador).toMatchObject({ titulo: 'Aviso del dashboard' })
    expect(dashboard?.miEquipo).toMatchObject({ id: equipoId })
  })
})
