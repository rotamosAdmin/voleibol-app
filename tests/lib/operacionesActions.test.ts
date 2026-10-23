import { randomUUID } from 'node:crypto'
import { refresh } from 'next/cache'
import { describe, it, expect, afterAll, vi, beforeEach } from 'vitest'
import {
  reasignarOperacion,
  obtenerHistorialOperacion,
  actualizarEstadoIncidencia,
  crearTarea,
  actualizarEstadoOperacion,
  resolverOperacionesEnMasa,
  eliminarOperacionesEnMasa,
  obtenerUrlFotoIncidencia,
  generarContrasenaTemporalDesdeSolicitud,
} from '@/app/admin/operaciones/actions'
import { MARCADOR_SOLICITUD_RESTABLECIMIENTO } from '@/lib/operaciones/solicitudRestablecimiento'
import { accionComo } from '../setup/peticionComo'
import { almacenCookiePeticion } from '../setup/mockNextHeaders'
import { admin, crearPerfilDePrueba, personaIdDe } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

// Storage mockeado (mismo criterio que tests/lib/incidenciasActions.test.ts):
// lo que se prueba es qué rutas pide borrar eliminarOperacionesEnMasa()
// (issue #567) y cuál pide firmar obtenerUrlFotoIncidencia() (techdebt
// #590), no el comportamiento de Storage en sí.
const storageFrom = vi.fn()
const storageRemove = vi.fn()
const storageCreateSignedUrl = vi.fn()
vi.mock('@/lib/supabaseAdmin', () => ({
  crearClienteSupabaseAdmin: () => ({
    storage: {
      from: (bucket: string) => {
        storageFrom(bucket)
        return { remove: storageRemove, createSignedUrl: storageCreateSignedUrl }
      },
    },
  }),
}))

beforeEach(() => {
  storageFrom.mockReset()
  storageRemove.mockReset().mockResolvedValue({ data: [], error: null })
  storageCreateSignedUrl.mockReset().mockResolvedValue({ data: { signedUrl: 'https://storage.test/firmada?token=t' }, error: null })
})

// Feature #333 (Fase 4, análisis #239): bandeja central de Operaciones.
// `historial_operaciones_responsable` existe desde la #331 sin ninguna
// función que la usara — estos tests cubren la primera escritura real
// (reasignarOperacion) y su lectura (obtenerHistorialOperacion).

async function crearOperacionDePrueba(): Promise<string> {
  const pabellonId = randomUUID()
  await admin.from('pabellones').insert({ id: pabellonId, nombre: `Pabellón de prueba ${pabellonId}` })
  limpieza.pabellon(pabellonId)

  // crear_operacion_para_incidencia() (trigger BEFORE INSERT, issue #332)
  // crea la fila de "operaciones" en el mismo INSERT, con el mismo id —
  // borrar_operacion_de_incidencia() (trigger AFTER DELETE) la borra junto
  // con la incidencia, y el FK CASCADE se lleva el historial detrás.
  const { data, error } = await admin
    .from('incidencias')
    .insert({ pabellon_id: pabellonId, tipo: 'otra', descripcion: 'Prueba bandeja operaciones' })
    .select('id, operacion_id')
    .single()
  if (error || !data) throw new Error(`No se pudo crear la incidencia de prueba: ${error?.message}`)
  limpieza.incidencia(data.id as string)
  return data.operacion_id as string
}

async function idPerfilPorEmail(email: string): Promise<string> {
  const { data, error } = await admin.from('usuarios').select('id').eq('email', email).single()
  if (error || !data) throw new Error(`No se encontró el perfil de "${email}": ${error?.message}`)
  return data.id as string
}

describe('reasignarOperacion', () => {
  it('un admin puede cambiar el área responsable y el responsable, dejando rastro en el historial', async () => {
    const operacionId = await crearOperacionDePrueba()
    const idAdmin = await idPerfilPorEmail('admin@test.local')

    const { data: antes } = await admin.from('operaciones').select('area_responsable, responsable_id').eq('id', operacionId).single()
    expect(antes?.area_responsable).toBe('Administración')
    expect(antes?.responsable_id).toBeNull()

    vi.mocked(refresh).mockClear()
    const resultado = await accionComo('admin', () => reasignarOperacion(operacionId, 'Material', idAdmin))
    expect(resultado).toEqual({ ok: true })
    expect(refresh).toHaveBeenCalled()

    const { data: despues } = await admin.from('operaciones').select('area_responsable, responsable_id').eq('id', operacionId).single()
    expect(despues?.area_responsable).toBe('Material')
    expect(despues?.responsable_id).toBe(idAdmin)

    const historial = await accionComo('admin', () => obtenerHistorialOperacion(operacionId))
    expect(historial).toHaveLength(1)
    expect(historial[0].areaAnterior).toBe('Administración')
    expect(historial[0].areaNueva).toBe('Material')
    expect(historial[0].responsableAnteriorNombre).toBeNull()
    expect(historial[0].responsableNuevoNombre).toBe('admin@test.local')
    expect(historial[0].cambiadoPorNombre).toBe('admin@test.local')
  })

  it('reasignar a "Sin asignar" deja responsable_id en null', async () => {
    const operacionId = await crearOperacionDePrueba()
    const idAdmin = await idPerfilPorEmail('admin@test.local')

    await accionComo('admin', () => reasignarOperacion(operacionId, 'Material', idAdmin))
    vi.mocked(refresh).mockClear()
    const resultado = await accionComo('admin', () => reasignarOperacion(operacionId, 'Material', null))
    expect(resultado).toEqual({ ok: true })
    expect(refresh).toHaveBeenCalled()

    const { data } = await admin.from('operaciones').select('responsable_id').eq('id', operacionId).single()
    expect(data?.responsable_id).toBeNull()

    const historial = await accionComo('admin', () => obtenerHistorialOperacion(operacionId))
    expect(historial).toHaveLength(2)
  })

  it('un entrenador (no admin) NO puede reasignar', async () => {
    const operacionId = await crearOperacionDePrueba()

    vi.mocked(refresh).mockClear()
    const resultado = await accionComo('entrenadorPrincipal', () => reasignarOperacion(operacionId, 'Material', null))
    expect(resultado).toEqual({ ok: false, error: 'No tienes permiso para hacer esto.' })
    expect(refresh).not.toHaveBeenCalled()

    const { data } = await admin.from('operaciones').select('area_responsable').eq('id', operacionId).single()
    expect(data?.area_responsable).toBe('Administración')
  })

  it('sin sesión de usuario devuelve "No autenticado"', async () => {
    vi.mocked(refresh).mockClear()
    const resultado = await almacenCookiePeticion.run('', () => reasignarOperacion(randomUUID(), 'Material', null))
    expect(resultado).toEqual({ ok: false, error: 'Tu sesión ha caducado. Vuelve a iniciar sesión.' })
    expect(refresh).not.toHaveBeenCalled()
  })
})

describe('obtenerHistorialOperacion', () => {
  it('un entrenador (no admin) no ve el historial', async () => {
    const operacionId = await crearOperacionDePrueba()
    const idAdmin = await idPerfilPorEmail('admin@test.local')
    await accionComo('admin', () => reasignarOperacion(operacionId, 'Material', idAdmin))

    const historial = await accionComo('entrenadorPrincipal', () => obtenerHistorialOperacion(operacionId))
    expect(historial).toEqual([])
  })
})

// Trasladado de tests/lib/incidenciasActions.test.ts (issue #333: la
// pantalla dedicada /admin/incidencias desaparece, actualizarEstadoIncidencia
// se traslada a app/admin/operaciones/actions.ts). `operacionId` sirve
// también como id de la incidencia — crear_operacion_para_incidencia() los
// iguala al crearla.
describe('actualizarEstadoIncidencia', () => {
  it('un admin puede cambiar el estado de una incidencia, y se propaga a "operaciones"', async () => {
    const operacionId = await crearOperacionDePrueba()

    vi.mocked(refresh).mockClear()
    const resultado = await accionComo('admin', () => actualizarEstadoIncidencia(operacionId, 'resuelta'))
    expect(resultado).toEqual({ ok: true })
    expect(refresh).toHaveBeenCalled()

    const { data } = await admin.from('incidencias').select('estado, resuelta_por').eq('id', operacionId).single()
    expect(data?.estado).toBe('resuelta')
    expect(data?.resuelta_por).not.toBeNull()

    // Techdebt #332: registrar_resolucion_incidencia() propaga la
    // resolución a la fila de "operaciones" correspondiente.
    const { data: operacion } = await admin
      .from('operaciones')
      .select('estado, resuelta_por, resuelta_en')
      .eq('id', operacionId)
      .single()
    expect(operacion?.estado).toBe('resuelta')
    expect(operacion?.resuelta_por).toBe(data?.resuelta_por)
    expect(operacion?.resuelta_en).not.toBeNull()
  })

  it('un entrenador (no admin) NO puede cambiar el estado de una incidencia', async () => {
    const operacionId = await crearOperacionDePrueba()

    vi.mocked(refresh).mockClear()
    const resultado = await accionComo('entrenadorPrincipal', () => actualizarEstadoIncidencia(operacionId, 'resuelta'))
    expect(resultado).toEqual({ ok: false, error: 'No tienes permiso para hacer esto.' })
    expect(refresh).not.toHaveBeenCalled()

    const { data } = await admin.from('incidencias').select('estado').eq('id', operacionId).single()
    expect(data?.estado).toBe('abierta')
  })

  it('sin sesión de usuario devuelve "No autenticado"', async () => {
    vi.mocked(refresh).mockClear()
    const resultado = await almacenCookiePeticion.run('', () => actualizarEstadoIncidencia(randomUUID(), 'resuelta'))
    expect(resultado).toEqual({ ok: false, error: 'Tu sesión ha caducado. Vuelve a iniciar sesión.' })
    expect(refresh).not.toHaveBeenCalled()
  })
})

// Feature #334 (Fase 4, análisis #290): primer tipo de operación además de
// incidencia, con inserción y resolución propias directamente sobre
// "operaciones" — a diferencia de crearIncidencia/actualizarEstadoIncidencia,
// que pasan por "incidencias" y se propagan por trigger.
describe('crearTarea', () => {
  it('un admin puede crear una tarea, con creador_id fijado a quien la crea', async () => {
    const resultado = await accionComo('admin', () =>
      crearTarea({ descripcion: 'Comprar una red nueva', areaResponsable: 'Material', prioridad: 'Alta' })
    )
    expect(resultado.ok).toBe(true)
    if (!resultado.ok) return
    limpieza.operacion(resultado.id)

    const idAdmin = await idPerfilPorEmail('admin@test.local')
    const { data } = await admin
      .from('operaciones')
      .select('tipo, estado, area_responsable, prioridad, descripcion, creador_id')
      .eq('id', resultado.id)
      .single()
    expect(data?.tipo).toBe('tarea')
    expect(data?.estado).toBe('abierta')
    expect(data?.area_responsable).toBe('Material')
    expect(data?.prioridad).toBe('Alta')
    expect(data?.descripcion).toBe('Comprar una red nueva')
    expect(data?.creador_id).toBe(idAdmin)
  })

  it('sin prioridad, la deja en null', async () => {
    const resultado = await accionComo('admin', () =>
      crearTarea({ descripcion: 'Revisar el material de la sala', areaResponsable: 'Material', prioridad: null })
    )
    expect(resultado.ok).toBe(true)
    if (!resultado.ok) return
    limpieza.operacion(resultado.id)

    const { data } = await admin.from('operaciones').select('prioridad').eq('id', resultado.id).single()
    expect(data?.prioridad).toBeNull()
  })

  it('con descripción vacía, devuelve error y no crea nada', async () => {
    vi.mocked(refresh).mockClear()
    const resultado = await accionComo('admin', () => crearTarea({ descripcion: '   ', areaResponsable: 'Material', prioridad: null }))
    expect(resultado).toEqual({ ok: false, error: 'Describe la tarea.' })
    expect(refresh).not.toHaveBeenCalled()
  })

  it('un entrenador (no admin) NO puede crear una tarea', async () => {
    const resultado = await accionComo('entrenadorPrincipal', () =>
      crearTarea({ descripcion: 'Comprar una red nueva', areaResponsable: 'Material', prioridad: null })
    )
    expect(resultado).toEqual({ ok: false, error: 'No tienes permiso para hacer esto.' })
  })

  it('sin sesión de usuario devuelve "No autenticado"', async () => {
    const resultado = await almacenCookiePeticion.run('', () =>
      crearTarea({ descripcion: 'Comprar una red nueva', areaResponsable: 'Material', prioridad: null })
    )
    expect(resultado).toEqual({ ok: false, error: 'Tu sesión ha caducado. Vuelve a iniciar sesión.' })
  })
})

describe('actualizarEstadoOperacion', () => {
  async function crearTareaDePrueba(): Promise<string> {
    const resultado = await accionComo('admin', () =>
      crearTarea({ descripcion: 'Tarea de prueba', areaResponsable: 'Material', prioridad: null })
    )
    if (!resultado.ok) throw new Error('No se pudo crear la tarea de prueba: ' + resultado.error)
    return limpieza.operacion(resultado.id)
  }

  it('un admin puede marcarla resuelta, dejando rastro en resuelta_en/resuelta_por', async () => {
    const operacionId = await crearTareaDePrueba()

    vi.mocked(refresh).mockClear()
    const resultado = await accionComo('admin', () => actualizarEstadoOperacion(operacionId, 'resuelta'))
    expect(resultado).toEqual({ ok: true })
    expect(refresh).toHaveBeenCalled()

    const { data } = await admin.from('operaciones').select('estado, resuelta_en, resuelta_por').eq('id', operacionId).single()
    expect(data?.estado).toBe('resuelta')
    expect(data?.resuelta_en).not.toBeNull()
    expect(data?.resuelta_por).not.toBeNull()
  })

  it('reabrir limpia resuelta_en/resuelta_por', async () => {
    const operacionId = await crearTareaDePrueba()
    await accionComo('admin', () => actualizarEstadoOperacion(operacionId, 'resuelta'))

    vi.mocked(refresh).mockClear()
    const resultado = await accionComo('admin', () => actualizarEstadoOperacion(operacionId, 'abierta'))
    expect(resultado).toEqual({ ok: true })
    expect(refresh).toHaveBeenCalled()

    const { data } = await admin.from('operaciones').select('estado, resuelta_en, resuelta_por').eq('id', operacionId).single()
    expect(data?.estado).toBe('abierta')
    expect(data?.resuelta_en).toBeNull()
    expect(data?.resuelta_por).toBeNull()
  })

  it('un entrenador (no admin) NO puede cambiar el estado', async () => {
    const operacionId = await crearTareaDePrueba()

    vi.mocked(refresh).mockClear()
    const resultado = await accionComo('entrenadorPrincipal', () => actualizarEstadoOperacion(operacionId, 'resuelta'))
    expect(resultado).toEqual({ ok: false, error: 'No tienes permiso para hacer esto.' })
    expect(refresh).not.toHaveBeenCalled()

    const { data } = await admin.from('operaciones').select('estado').eq('id', operacionId).single()
    expect(data?.estado).toBe('abierta')
  })

  it('sin sesión de usuario devuelve "No autenticado"', async () => {
    vi.mocked(refresh).mockClear()
    const resultado = await almacenCookiePeticion.run('', () => actualizarEstadoOperacion(randomUUID(), 'resuelta'))
    expect(resultado).toEqual({ ok: false, error: 'Tu sesión ha caducado. Vuelve a iniciar sesión.' })
    expect(refresh).not.toHaveBeenCalled()
  })
})

async function crearTareaDePrueba(): Promise<string> {
  const resultado = await accionComo('admin', () =>
    crearTarea({ descripcion: 'Tarea de prueba acciones masivas', areaResponsable: 'Material', prioridad: null })
  )
  if (!resultado.ok) throw new Error(resultado.error)
  limpieza.operacion(resultado.id)
  return resultado.id
}

describe('resolverOperacionesEnMasa (issue #567)', () => {
  it('un admin resuelve a la vez una incidencia y una tarea abiertas', async () => {
    const incidenciaId = await crearOperacionDePrueba()
    const tareaId = await crearTareaDePrueba()
    const idAdmin = await idPerfilPorEmail('admin@test.local')

    vi.mocked(refresh).mockClear()
    const resultado = await accionComo('admin', () => resolverOperacionesEnMasa([incidenciaId, tareaId]))
    expect(resultado).toEqual({ ok: true })
    expect(refresh).toHaveBeenCalled()

    const { data: incidencia } = await admin.from('incidencias').select('estado').eq('id', incidenciaId).single()
    expect(incidencia?.estado).toBe('resuelta')

    const { data: operaciones } = await admin
      .from('operaciones')
      .select('id, estado, resuelta_en, resuelta_por')
      .in('id', [incidenciaId, tareaId])
    expect(operaciones).toHaveLength(2)
    for (const op of operaciones ?? []) {
      expect(op.estado).toBe('resuelta')
      expect(op.resuelta_en).not.toBeNull()
      expect(op.resuelta_por).toBe(idAdmin)
    }
  })

  it('no toca las que ya estaban resueltas (conserva su resuelta_en)', async () => {
    const tareaId = await crearTareaDePrueba()
    await accionComo('admin', () => actualizarEstadoOperacion(tareaId, 'resuelta'))
    const { data: antes } = await admin.from('operaciones').select('resuelta_en').eq('id', tareaId).single()

    vi.mocked(refresh).mockClear()
    const resultado = await accionComo('admin', () => resolverOperacionesEnMasa([tareaId]))
    expect(resultado).toEqual({ ok: true })
    expect(refresh).toHaveBeenCalled()

    const { data: despues } = await admin.from('operaciones').select('resuelta_en').eq('id', tareaId).single()
    expect(despues?.resuelta_en).toBe(antes?.resuelta_en)
  })

  it('un entrenador (no admin) NO puede resolver en masa', async () => {
    const tareaId = await crearTareaDePrueba()

    vi.mocked(refresh).mockClear()
    const resultado = await accionComo('entrenadorPrincipal', () => resolverOperacionesEnMasa([tareaId]))
    expect(resultado).toEqual({ ok: false, error: 'No tienes permiso para hacer esto.' })
    expect(refresh).not.toHaveBeenCalled()

    const { data } = await admin.from('operaciones').select('estado').eq('id', tareaId).single()
    expect(data?.estado).toBe('abierta')
  })

  it('sin sesión de usuario devuelve "No autenticado"', async () => {
    vi.mocked(refresh).mockClear()
    const resultado = await almacenCookiePeticion.run('', () => resolverOperacionesEnMasa([randomUUID()]))
    expect(resultado).toEqual({ ok: false, error: 'Tu sesión ha caducado. Vuelve a iniciar sesión.' })
    expect(refresh).not.toHaveBeenCalled()
  })
})

describe('eliminarOperacionesEnMasa (issue #567)', () => {
  it('un admin elimina a la vez una incidencia (con su historial) y una tarea', async () => {
    const incidenciaId = await crearOperacionDePrueba()
    const tareaId = await crearTareaDePrueba()
    await accionComo('admin', () => reasignarOperacion(incidenciaId, 'Material', null))

    vi.mocked(refresh).mockClear()
    const resultado = await accionComo('admin', () => eliminarOperacionesEnMasa([incidenciaId, tareaId]))
    expect(resultado).toEqual({ ok: true })
    expect(refresh).toHaveBeenCalled()

    const { data: incidencias } = await admin.from('incidencias').select('id').eq('id', incidenciaId)
    expect(incidencias).toHaveLength(0)
    const { data: operaciones } = await admin.from('operaciones').select('id').in('id', [incidenciaId, tareaId])
    expect(operaciones).toHaveLength(0)
    const { data: historial } = await admin.from('historial_operaciones_responsable').select('id').eq('operacion_id', incidenciaId)
    expect(historial).toHaveLength(0)

    // Sin foto: no se llama a Storage.
    expect(storageRemove).not.toHaveBeenCalled()
  })

  it('borra del bucket "incidencias" la foto de una incidencia eliminada', async () => {
    const incidenciaId = await crearOperacionDePrueba()
    await admin
      .from('incidencias')
      .update({ foto_ruta: 'usuario-1/foto 1.jpg' })
      .eq('id', incidenciaId)

    vi.mocked(refresh).mockClear()
    const resultado = await accionComo('admin', () => eliminarOperacionesEnMasa([incidenciaId]))
    expect(resultado).toEqual({ ok: true })
    expect(refresh).toHaveBeenCalled()

    expect(storageFrom).toHaveBeenCalledWith('incidencias')
    expect(storageRemove).toHaveBeenCalledWith(['usuario-1/foto 1.jpg'])
  })

  it('si Storage falla, la eliminación sigue siendo correcta', async () => {
    storageRemove.mockRejectedValue(new Error('Storage caído'))
    const incidenciaId = await crearOperacionDePrueba()
    await admin
      .from('incidencias')
      .update({ foto_ruta: 'usuario-1/foto.jpg' })
      .eq('id', incidenciaId)

    vi.mocked(refresh).mockClear()
    const resultado = await accionComo('admin', () => eliminarOperacionesEnMasa([incidenciaId]))
    expect(resultado).toEqual({ ok: true })
    expect(refresh).toHaveBeenCalled()

    const { data } = await admin.from('operaciones').select('id').eq('id', incidenciaId)
    expect(data).toHaveLength(0)
  })

  it('un entrenador (no admin) NO puede eliminar en masa', async () => {
    const tareaId = await crearTareaDePrueba()

    vi.mocked(refresh).mockClear()
    const resultado = await accionComo('entrenadorPrincipal', () => eliminarOperacionesEnMasa([tareaId]))
    expect(resultado).toEqual({ ok: false, error: 'Solo un administrador puede hacer esto.' })
    expect(refresh).not.toHaveBeenCalled()

    const { data } = await admin.from('operaciones').select('id').eq('id', tareaId)
    expect(data).toHaveLength(1)
  })
})

describe('obtenerUrlFotoIncidencia (techdebt #590)', () => {
  it('un admin obtiene una URL firmada de la ruta guardada', async () => {
    const incidenciaId = await crearOperacionDePrueba()
    await admin.from('incidencias').update({ foto_ruta: 'usuario-1/foto.jpg' }).eq('id', incidenciaId)

    const url = await accionComo('admin', () => obtenerUrlFotoIncidencia(incidenciaId))

    expect(url).toBe('https://storage.test/firmada?token=t')
    expect(storageFrom).toHaveBeenCalledWith('incidencias')
    expect(storageCreateSignedUrl).toHaveBeenCalledWith('usuario-1/foto.jpg', expect.any(Number))
  })

  it('sin foto devuelve null sin llamar a Storage', async () => {
    const incidenciaId = await crearOperacionDePrueba()

    const url = await accionComo('admin', () => obtenerUrlFotoIncidencia(incidenciaId))

    expect(url).toBeNull()
    expect(storageCreateSignedUrl).not.toHaveBeenCalled()
  })

  it('si Storage no puede firmarla, devuelve null', async () => {
    storageCreateSignedUrl.mockResolvedValue({ data: null, error: { message: 'Object not found' } })
    const incidenciaId = await crearOperacionDePrueba()
    await admin.from('incidencias').update({ foto_ruta: 'usuario-1/foto.jpg' }).eq('id', incidenciaId)

    const url = await accionComo('admin', () => obtenerUrlFotoIncidencia(incidenciaId))

    expect(url).toBeNull()
  })

  it('un entrenador (no admin) NO obtiene la URL', async () => {
    const incidenciaId = await crearOperacionDePrueba()
    await admin.from('incidencias').update({ foto_ruta: 'usuario-1/foto.jpg' }).eq('id', incidenciaId)

    const url = await accionComo('entrenadorPrincipal', () => obtenerUrlFotoIncidencia(incidenciaId))

    expect(url).toBeNull()
    expect(storageCreateSignedUrl).not.toHaveBeenCalled()
  })
})

// Feature #603: el director técnico gestiona (resolver, reabrir, reasignar,
// crear tareas) solo las operaciones que le afectan — área "Dirección
// Técnica", asignadas a un director técnico o abiertas por uno —; eliminar
// sigue siendo solo del admin.
describe('director técnico (feature #603)', () => {
  async function crearTareaEnArea(area: string): Promise<string> {
    const { data } = await admin
      .from('operaciones')
      .insert({ tipo: 'tarea', area_responsable: area, descripcion: `Tarea de prueba ${randomUUID()}` })
      .select('id')
      .single()
    return limpieza.operacion(data!.id as string)
  }

  it('resuelve y reasigna una operación de Dirección Técnica', async () => {
    const operacionId = await crearTareaEnArea('Dirección Técnica')

    expect(await accionComo('directorTecnico', () => actualizarEstadoOperacion(operacionId, 'resuelta'))).toEqual({ ok: true })
    expect(await accionComo('directorTecnico', () => obtenerHistorialOperacion(operacionId))).toEqual([])
    expect(await accionComo('directorTecnico', () => reasignarOperacion(operacionId, 'Material', null))).toEqual({ ok: true })

    const { data } = await admin.from('operaciones').select('estado, area_responsable').eq('id', operacionId).single()
    expect(data).toEqual({ estado: 'resuelta', area_responsable: 'Material' })
  })

  it('no toca una operación que no le afecta', async () => {
    const operacionId = await crearTareaEnArea('Mantenimiento')

    expect(await accionComo('directorTecnico', () => actualizarEstadoOperacion(operacionId, 'resuelta'))).toEqual({
      ok: false,
      error: 'No tienes permiso para hacer esto.',
    })
    expect(await accionComo('directorTecnico', () => reasignarOperacion(operacionId, 'Dirección Técnica', null))).toEqual({
      ok: false,
      error: 'No tienes permiso para hacer esto.',
    })

    const { data } = await admin.from('operaciones').select('estado, area_responsable').eq('id', operacionId).single()
    expect(data).toEqual({ estado: 'abierta', area_responsable: 'Mantenimiento' })
  })

  it('no resuelve en masa si alguna de las operaciones no le afecta', async () => {
    const suya = await crearTareaEnArea('Dirección Técnica')
    const ajena = await crearTareaEnArea('Mantenimiento')

    vi.mocked(refresh).mockClear()
    const resultado = await accionComo('directorTecnico', () => resolverOperacionesEnMasa([suya, ajena]))
    expect(resultado).toEqual({ ok: false, error: 'No tienes permiso para hacer esto.' })
    expect(refresh).not.toHaveBeenCalled()

    const { data } = await admin.from('operaciones').select('estado').in('id', [suya, ajena])
    expect(data!.every((fila) => fila.estado === 'abierta')).toBe(true)
  })

  it('crea una tarea, que queda visible para él aunque sea de otra área', async () => {
    const resultado = await accionComo('directorTecnico', () =>
      crearTarea({ descripcion: 'Tarea del director técnico', areaResponsable: 'Material', prioridad: null })
    )
    if (!resultado.ok) throw new Error(resultado.error)
    limpieza.operacion(resultado.id)

    expect(await accionComo('directorTecnico', () => actualizarEstadoOperacion(resultado.id, 'resuelta'))).toEqual({ ok: true })
  })

  it('no elimina operaciones, ni siquiera las de su área', async () => {
    const operacionId = await crearTareaEnArea('Dirección Técnica')

    vi.mocked(refresh).mockClear()
    const resultado = await accionComo('directorTecnico', () => eliminarOperacionesEnMasa([operacionId]))
    expect(resultado).toEqual({ ok: false, error: 'Solo un administrador puede hacer esto.' })
    expect(refresh).not.toHaveBeenCalled()

    const { data } = await admin.from('operaciones').select('id').eq('id', operacionId)
    expect(data).toHaveLength(1)
  })
})

// Feature #604: el responsable de material, mismo patrón que el director
// técnico con el área "Material" — más las incidencias de subtipo
// `material`, que el trigger mete en "Administración".
describe('responsable de material (feature #604)', () => {
  async function crearTareaEnArea(area: string): Promise<string> {
    const { data } = await admin
      .from('operaciones')
      .insert({ tipo: 'tarea', area_responsable: area, descripcion: `Tarea de prueba ${randomUUID()}` })
      .select('id')
      .single()
    return limpieza.operacion(data!.id as string)
  }

  async function crearIncidenciaDeSubtipo(tipo: 'material' | 'red'): Promise<string> {
    const pabellonId = randomUUID()
    await admin.from('pabellones').insert({ id: pabellonId, nombre: `Pabellón de prueba ${pabellonId}` })
    limpieza.pabellon(pabellonId)
    const { data, error } = await admin
      .from('incidencias')
      .insert({ pabellon_id: pabellonId, tipo, descripcion: `Incidencia de ${tipo}` })
      .select('id, operacion_id')
      .single()
    if (error || !data) throw new Error(`No se pudo crear la incidencia de prueba: ${error?.message}`)
    limpieza.incidencia(data.id as string)
    return data.operacion_id as string
  }

  it('resuelve una tarea del área Material', async () => {
    const operacionId = await crearTareaEnArea('Material')
    expect(await accionComo('responsableMaterial', () => actualizarEstadoOperacion(operacionId, 'resuelta'))).toEqual({ ok: true })
  })

  it('resuelve una incidencia de subtipo material aunque esté en el área Administración', async () => {
    const operacionId = await crearIncidenciaDeSubtipo('material')
    const { data } = await admin.from('operaciones').select('area_responsable').eq('id', operacionId).single()
    expect(data!.area_responsable).toBe('Administración')

    expect(await accionComo('responsableMaterial', () => actualizarEstadoIncidencia(operacionId, 'resuelta'))).toEqual({ ok: true })
  })

  it('no toca otras incidencias ni las operaciones de Dirección Técnica', async () => {
    const red = await crearIncidenciaDeSubtipo('red')
    const tecnica = await crearTareaEnArea('Dirección Técnica')

    expect(await accionComo('responsableMaterial', () => actualizarEstadoIncidencia(red, 'resuelta'))).toEqual({
      ok: false,
      error: 'No tienes permiso para hacer esto.',
    })
    expect(await accionComo('responsableMaterial', () => actualizarEstadoOperacion(tecnica, 'resuelta'))).toEqual({
      ok: false,
      error: 'No tienes permiso para hacer esto.',
    })
  })

  it('el director técnico no ve las incidencias de material', async () => {
    const operacionId = await crearIncidenciaDeSubtipo('material')
    expect(await accionComo('directorTecnico', () => actualizarEstadoIncidencia(operacionId, 'resuelta'))).toEqual({
      ok: false,
      error: 'No tienes permiso para hacer esto.',
    })
  })

  it('ve una operación asignada a un responsable de material', async () => {
    const operacionId = await crearTareaEnArea('Mantenimiento')
    const responsableId = await idPerfilPorEmail('responsable-material@test.local')
    await admin.from('operaciones').update({ responsable_id: responsableId }).eq('id', operacionId)

    expect(await accionComo('responsableMaterial', () => actualizarEstadoOperacion(operacionId, 'resuelta'))).toEqual({ ok: true })
  })

  it('no elimina operaciones, ni siquiera las de su área', async () => {
    const operacionId = await crearTareaEnArea('Material')
    vi.mocked(refresh).mockClear()
    const resultado = await accionComo('responsableMaterial', () => eliminarOperacionesEnMasa([operacionId]))
    expect(resultado).toEqual({ ok: false, error: 'Solo un administrador puede hacer esto.' })
    expect(refresh).not.toHaveBeenCalled()
  })
})

// Feature #646: "Generar contraseña temporal" en el detalle de una solicitud
// de restablecimiento — la persona y el permiso los resuelve el servidor.
describe('generarContrasenaTemporalDesdeSolicitud', () => {
  async function crearSolicitudRestablecimiento(descripcion = `${MARCADOR_SOLICITUD_RESTABLECIMIENTO} de prueba`) {
    const usuarioId = limpieza.usuario(await crearPerfilDePrueba(`solicitud-${randomUUID()}@test.local`))
    const personaId = await personaIdDe(usuarioId)
    const { data, error } = await admin
      .from('operaciones')
      .insert({ tipo: 'solicitud', area_responsable: 'Administración', persona_id: personaId, descripcion })
      .select('id')
      .single()
    if (error || !data) throw new Error(error?.message)
    return { operacionId: limpieza.operacion(data.id), usuarioId }
  }

  it('el admin la genera: devuelve la contraseña y la solicitud queda resuelta', async () => {
    const { operacionId, usuarioId } = await crearSolicitudRestablecimiento()

    const resultado = await accionComo('admin', () => generarContrasenaTemporalDesdeSolicitud(operacionId))

    expect(resultado.ok).toBe(true)
    const { data: cuenta } = await admin.from('usuarios').select('debe_cambiar_contrasena').eq('id', usuarioId).single()
    expect(cuenta?.debe_cambiar_contrasena).toBe(true)
    const { data: operacion } = await admin.from('operaciones').select('estado').eq('id', operacionId).single()
    expect(operacion?.estado).toBe('resuelta')
  })

  it('una solicitud que no es de restablecimiento: no genera nada', async () => {
    const { operacionId } = await crearSolicitudRestablecimiento('Otra solicitud cualquiera')

    const resultado = await accionComo('admin', () => generarContrasenaTemporalDesdeSolicitud(operacionId))

    expect(resultado).toEqual({ ok: false, error: 'Esta operación no es una solicitud de restablecimiento abierta.' })
  })

  it('sin gestionarPersonas (director técnico) no genera nada', async () => {
    const { operacionId, usuarioId } = await crearSolicitudRestablecimiento()
    await admin.from('operaciones').update({ area_responsable: 'Dirección Técnica' }).eq('id', operacionId)

    const resultado = await accionComo('directorTecnico', () => generarContrasenaTemporalDesdeSolicitud(operacionId))

    expect(resultado).toEqual({ ok: false, error: 'No tienes permiso para hacer esto.' })
    const { data: cuenta } = await admin.from('usuarios').select('debe_cambiar_contrasena').eq('id', usuarioId).single()
    expect(cuenta?.debe_cambiar_contrasena).toBe(false)
  })

  it('sin sesión no genera nada', async () => {
    const { operacionId } = await crearSolicitudRestablecimiento()

    const resultado = await almacenCookiePeticion.run('', () => generarContrasenaTemporalDesdeSolicitud(operacionId))

    expect(resultado).toEqual({ ok: false, error: 'Tu sesión ha caducado. Vuelve a iniciar sesión.' })
  })
})
