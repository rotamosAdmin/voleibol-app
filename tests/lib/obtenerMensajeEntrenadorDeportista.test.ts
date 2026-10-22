import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll, beforeAll } from 'vitest'
import { obtenerMensajeEntrenadorDeportista } from '@/lib/deportista/obtenerMensajeEntrenadorDeportista'
import { admin, crearPerfilDePrueba, personaIdDe } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

// Feature #583 (RLS real): las lecturas corren en nombre de un usuario del
// club; desde la techdebt #982, una deportista con alta en los equipos que
// consulta (como en su dashboard), la única que ve sus mensajes.
let usuarioPruebaId: string
let personaPruebaId: string
beforeAll(async () => {
  usuarioPruebaId = limpieza.usuario(await crearPerfilDePrueba(`deportista-mensaje-${randomUUID()}@test.local`, { rol: 'deportista' }))
  personaPruebaId = await personaIdDe(usuarioPruebaId)
})

async function crearEquipoDePrueba(): Promise<string> {
  const id = randomUUID()
  await admin.from('equipos').insert({ id, nombre: `Equipo de prueba ${id}` })
  limpieza.equipo(id)
  const { error } = await admin.from('equipo_deportistas').insert({ persona_id: personaPruebaId, equipo_id: id })
  if (error) throw new Error(`No se pudo dar de alta en el equipo de prueba: ${error.message}`)
  return id
}

async function crearMensajeDePrueba(opciones: {
  equipoId: string
  entrenadorId?: string | null
  titulo?: string
  publicadoEn?: string
  expiraEn?: string | null
  activo?: boolean
}): Promise<void> {
  const { data, error } = await admin
    .from('mensajes_equipo')
    .insert({
      entrenador_id: opciones.entrenadorId ?? null,
      titulo: opciones.titulo ?? `Mensaje de prueba ${randomUUID()}`,
      contenido: 'Contenido de prueba',
      publicado_en: opciones.publicadoEn ?? new Date().toISOString(),
      expira_en: opciones.expiraEn ?? null,
    })
    .select('id')
    .single()
  if (error || !data) throw new Error(`No se pudo crear el mensaje de prueba: ${error?.message}`)
  limpieza.mensaje(data.id as string)

  // `activo: false` simula un mensaje sin destinatario (issue #507: la
  // "actividad" ya no es una columna de mensajes_equipo, es la propia
  // existencia de la fila en mensajes_equipo_destinatarios).
  if (opciones.activo ?? true) {
    const { error: errorDestinatario } = await admin
      .from('mensajes_equipo_destinatarios')
      .insert({ equipo_id: opciones.equipoId, mensaje_id: data.id })
    if (errorDestinatario) throw new Error(`No se pudo vincular el mensaje de prueba: ${errorDestinatario.message}`)
  }
}

describe('obtenerMensajeEntrenadorDeportista', () => {
  it('sin equipoIds, devuelve null sin consultar', async () => {
    expect(await obtenerMensajeEntrenadorDeportista([], usuarioPruebaId)).toBeNull()
  })

  it('devuelve el mensaje activo y vigente más reciente entre los equipos del deportista', async () => {
    // Un equipo tiene como mucho un destinatario activo a la vez (issue
    // #507): dos mensajes "a la vez" solo se pueden representar con dos
    // equipos distintos, y el deportista pertenece a ambos.
    const equipoAntiguo = await crearEquipoDePrueba()
    const equipoReciente = await crearEquipoDePrueba()
    await crearMensajeDePrueba({ equipoId: equipoAntiguo, titulo: 'Antiguo', publicadoEn: new Date(Date.now() - 60_000).toISOString() })
    await crearMensajeDePrueba({ equipoId: equipoReciente, titulo: 'Reciente', publicadoEn: new Date().toISOString() })

    const mensaje = await obtenerMensajeEntrenadorDeportista([equipoAntiguo, equipoReciente], usuarioPruebaId)

    expect(mensaje?.titulo).toBe('Reciente')
  })

  it('un mensaje inactivo no aparece', async () => {
    const equipoId = await crearEquipoDePrueba()
    await crearMensajeDePrueba({ equipoId, activo: false })

    expect(await obtenerMensajeEntrenadorDeportista([equipoId], usuarioPruebaId)).toBeNull()
  })

  it('un mensaje ya expirado no aparece', async () => {
    const equipoId = await crearEquipoDePrueba()
    await crearMensajeDePrueba({
      equipoId,
      publicadoEn: new Date(Date.now() - 120_000).toISOString(),
      expiraEn: new Date(Date.now() - 60_000).toISOString(),
    })

    expect(await obtenerMensajeEntrenadorDeportista([equipoId], usuarioPruebaId)).toBeNull()
  })

  it('un mensaje sin expira_en sigue vigente', async () => {
    const equipoId = await crearEquipoDePrueba()
    await crearMensajeDePrueba({ equipoId, titulo: 'Sin caducidad', expiraEn: null })

    const mensaje = await obtenerMensajeEntrenadorDeportista([equipoId], usuarioPruebaId)
    expect(mensaje?.titulo).toBe('Sin caducidad')
  })

  it('resuelve el nombre del entrenador autor', async () => {
    const equipoId = await crearEquipoDePrueba()
    const entrenadorId = await crearPerfilDePrueba(`entrenador-mensaje-${randomUUID()}@test.local`, {
      nombre: 'Entrenador de prueba',
      rol: 'entrenador',
    })
    limpieza.usuario(entrenadorId)
    await crearMensajeDePrueba({ equipoId, entrenadorId })

    const mensaje = await obtenerMensajeEntrenadorDeportista([equipoId], usuarioPruebaId)
    expect(mensaje?.entrenadorNombre).toBe('Entrenador de prueba')
  })

  it('un mensaje de otro equipo no aparece', async () => {
    const equipoPropio = await crearEquipoDePrueba()
    const equipoAjeno = await crearEquipoDePrueba()
    await crearMensajeDePrueba({ equipoId: equipoAjeno })

    expect(await obtenerMensajeEntrenadorDeportista([equipoPropio], usuarioPruebaId)).toBeNull()
  })

  it('leido es false sin marca de lectura del usuario', async () => {
    const equipoId = await crearEquipoDePrueba()
    await crearMensajeDePrueba({ equipoId })
    const usuarioId = await crearPerfilDePrueba(`deportista-mensaje-${randomUUID()}@test.local`, { rol: 'deportista' })
    limpieza.usuario(usuarioId)
    await admin.from('equipo_deportistas').insert({ persona_id: await personaIdDe(usuarioId), equipo_id: equipoId })

    const mensaje = await obtenerMensajeEntrenadorDeportista([equipoId], usuarioId)
    expect(mensaje?.leido).toBe(false)
  })

  it('leido es true cuando el usuario ya tiene marca de lectura', async () => {
    const equipoId = await crearEquipoDePrueba()
    await crearMensajeDePrueba({ equipoId })
    const usuarioId = await crearPerfilDePrueba(`deportista-mensaje-${randomUUID()}@test.local`, { rol: 'deportista' })
    limpieza.usuario(usuarioId)
    await admin.from('equipo_deportistas').insert({ persona_id: await personaIdDe(usuarioId), equipo_id: equipoId })

    const primeraLectura = await obtenerMensajeEntrenadorDeportista([equipoId], usuarioId)
    await admin.from('mensajes_equipo_lecturas').insert({ mensaje_id: primeraLectura!.id, usuario_id: usuarioId })

    const mensaje = await obtenerMensajeEntrenadorDeportista([equipoId], usuarioId)
    expect(mensaje?.leido).toBe(true)
  })
})
