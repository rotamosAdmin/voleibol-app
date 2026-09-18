import { randomUUID } from 'node:crypto'
import { describe, it, expect, vi, beforeEach, afterAll } from 'vitest'
import { actualizarEstadoIncidencia } from '@/app/admin/incidencias/actions'
import { cargarContextoIncidencia, crearIncidencia } from '@/app/entrenador/incidencia/nueva/actions'
import { accionComo } from '../setup/peticionComo'
import { almacenCookiePeticion } from '../setup/mockNextHeaders'
import { admin } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

// La subida de la foto (issue #181) usa crearClienteSupabaseAdmin() —
// Storage local no tiene el bucket "incidencias" configurado (a diferencia
// de Producción, ver docs/TODO.md), así que se mockea aquí en vez de subir
// de verdad; lo que cubren estos tests es la lógica propia de
// crearIncidencia() (qué guarda en foto_url/foto_error según lo que
// devuelva Storage), no el comportamiento de Storage en sí.
const storageUpload = vi.fn()
const storageGetPublicUrl = vi.fn()
vi.mock('@/lib/supabaseAdmin', () => ({
  crearClienteSupabaseAdmin: () => ({
    storage: { from: () => ({ upload: storageUpload, getPublicUrl: storageGetPublicUrl }) },
  }),
}))

beforeEach(() => {
  storageUpload.mockReset().mockResolvedValue({ error: null })
  storageGetPublicUrl.mockReset().mockReturnValue({ data: { publicUrl: 'https://storage.test/incidencias/foto.jpg' } })
})

// Regresión de la techdebt #156 (119.8, mismo patrón que #151-155): tras pasar
// actualizarEstadoIncidencia/cargarContextoIncidencia/crearIncidencia de
// supabase.from()/.rpc() a SQL directo vía lib/db/conTransaccion(), este test
// cubre que el chequeo de permisos (es_admin() para resolver, y
// puede_reportar_incidencia() replicado a mano para leer/crear, ya que no es
// una RPC sino la condición de una policy de INSERT) sigue dando el mismo
// resultado caso a caso — sesión, partido y general — que antes vía RLS.

async function crearCanchaDePrueba(): Promise<string> {
  const pabellonId = randomUUID()
  const canchaId = randomUUID()

  await admin.from('pabellones').insert({ id: pabellonId, nombre: `Pabellón de prueba ${pabellonId}` })
  await admin.from('canchas').insert({ id: canchaId, pabellon_id: pabellonId, nombre: `Cancha de prueba ${canchaId}` })
  limpieza.pabellon(pabellonId)

  return canchaId
}

async function crearEquipoDePrueba(entrenadorPrincipalId: string): Promise<string> {
  const id = randomUUID()
  const { error } = await admin
    .from('equipos')
    .insert({ id, nombre: `Equipo de prueba ${id}`, entrenador_principal_id: entrenadorPrincipalId })
  if (error) throw error
  return limpieza.equipo(id)
}

async function idPerfilPorEmail(email: string): Promise<string> {
  const { data, error } = await admin.from('usuarios').select('id').eq('email', email).single()
  if (error || !data) throw new Error(`No se encontró el perfil de "${email}": ${error?.message}`)
  return data.id as string
}

// Issue #325 (Fase 3, contract): equipo_id/cancha_id/fecha_hora/
// duracion_minutos viven ahora en eventos, no en sesiones.
async function crearSesionDePrueba(equipoId: string, canchaId: string, entrenadorId: string): Promise<string> {
  const { data: evento, error: errorEvento } = await admin
    .from('eventos')
    .insert({
      tipo: 'entrenamiento',
      equipo_id: equipoId,
      cancha_id: canchaId,
      // Relativa a "ahora" (no una fecha fija): una fecha fija en el pasado
      // acaba entrando, tarde o temprano, en la ventana de más de 60 min de
      // cerrarSesionesVencidas() (issue #32), que la cerraría en mitad de
      // este test si corre en paralelo con tests/lib/cerrarSesionesVencidas.test.ts.
      fecha_hora: new Date(Date.now() + 60 * 60_000).toISOString(),
      duracion_minutos: 90,
    })
    .select('id')
    .single()
  if (errorEvento || !evento) throw new Error(`No se pudo crear el evento de prueba: ${errorEvento?.message}`)

  const { data, error } = await admin
    .from('sesiones')
    .insert({
      evento_id: evento.id,
      entrenador_asignado_id: entrenadorId,
      entrenador_real_id: entrenadorId,
      estado: 'pendiente',
    })
    .select('id')
    .single()
  if (error || !data) throw new Error(`No se pudo crear la sesión de prueba: ${error?.message}`)
  return data.id as string
}

async function crearPartidoDePrueba(equipoId: string, canchaId: string, entrenadorId: string): Promise<string> {
  const { data, error } = await admin
    .from('partidos')
    .insert({
      equipo_id: equipoId,
      cancha_id: canchaId,
      entrenador_id: entrenadorId,
      rival: 'Rival de prueba',
      fecha_hora: '2026-06-21T10:00:00.000Z',
    })
    .select('id')
    .single()
  if (error || !data) throw new Error(`No se pudo crear el partido de prueba: ${error?.message}`)
  return data.id as string
}

describe('crearIncidencia', () => {
  it('el entrenador principal del equipo puede reportar una incidencia de su propia sesión', async () => {
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba(idPrincipal)
    const sesionId = await crearSesionDePrueba(equipoId, canchaId, idPrincipal)

    const resultado = await accionComo('entrenadorPrincipal', () =>
      crearIncidencia({
        sesionId,
        partidoId: null,
        pabellonId: null,
        canchaId: null,
        tipo: 'red',
        descripcion: 'Red rota',
        foto: null,
        fotoErrorPrevio: null,
      })
    )
    expect(resultado).toEqual({ ok: true, id: expect.any(String), avisoFoto: null })

    const { data: creada } = await admin.from('incidencias').select('id, operacion_id, reportado_por, tipo').eq('sesion_id', sesionId).single()
    expect(creada?.reportado_por).toBe(idPrincipal)
    expect(creada?.tipo).toBe('red')

    // Techdebt #332: el trigger crear_operacion_para_incidencia() debe crear
    // la cabecera en "operaciones" en el mismo INSERT, con el mismo id.
    const { data: operacion } = await admin
      .from('operaciones')
      .select('id, tipo, estado, area_responsable, creador_id, sesion_id')
      .eq('id', creada?.operacion_id)
      .single()
    expect(operacion?.id).toBe(creada?.id)
    expect(operacion?.tipo).toBe('incidencia')
    expect(operacion?.estado).toBe('abierta')
    expect(operacion?.area_responsable).toBe('Administración')
    expect(operacion?.creador_id).toBe(idPrincipal)
    expect(operacion?.sesion_id).toBe(sesionId)
  })

  it('un entrenador ajeno a la sesión NO puede reportar una incidencia sobre ella', async () => {
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba(idPrincipal)
    const sesionId = await crearSesionDePrueba(equipoId, canchaId, idPrincipal)

    const resultado = await accionComo('entrenadorAjeno', () =>
      crearIncidencia({
        sesionId,
        partidoId: null,
        pabellonId: null,
        canchaId: null,
        tipo: 'red',
        descripcion: null,
        foto: null,
        fotoErrorPrevio: null,
      })
    )
    expect(resultado.ok).toBe(false)
    if (!resultado.ok) expect(resultado.error).toMatch(/permiso/i)

    const { data: noCreada } = await admin.from('incidencias').select('id').eq('sesion_id', sesionId).maybeSingle()
    expect(noCreada).toBeNull()
  })

  it('el entrenador de un partido puede reportar una incidencia sobre él', async () => {
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba(idPrincipal)
    const partidoId = await crearPartidoDePrueba(equipoId, canchaId, idPrincipal)

    const resultado = await accionComo('entrenadorPrincipal', () =>
      crearIncidencia({
        sesionId: null,
        partidoId,
        pabellonId: null,
        canchaId: null,
        tipo: 'material',
        descripcion: null,
        foto: null,
        fotoErrorPrevio: null,
      })
    )
    expect(resultado).toEqual({ ok: true, id: expect.any(String), avisoFoto: null })
  })

  it('cualquier entrenador autenticado puede reportar una incidencia general (sin sesión ni partido)', async () => {
    const pabellonId = randomUUID()
    await admin.from('pabellones').insert({ id: pabellonId, nombre: `Pabellón general ${pabellonId}` })
    limpieza.pabellon(pabellonId)

    const resultado = await accionComo('entrenadorAjeno', () =>
      crearIncidencia({
        sesionId: null,
        partidoId: null,
        pabellonId,
        canchaId: null,
        tipo: 'otra',
        descripcion: 'Farola fundida',
        foto: null,
        fotoErrorPrevio: null,
      })
    )
    expect(resultado).toEqual({ ok: true, id: expect.any(String), avisoFoto: null })
  })

  it('sin sesión de usuario devuelve "No autenticado" sin llegar a comprobar el permiso', async () => {
    const resultado = await almacenCookiePeticion.run('', () =>
      crearIncidencia({
        sesionId: randomUUID(),
        partidoId: null,
        pabellonId: null,
        canchaId: null,
        tipo: 'red',
        descripcion: null,
        foto: null,
        fotoErrorPrevio: null,
      })
    )
    expect(resultado).toEqual({ ok: false, error: 'No autenticado' })
  })
})

describe('crearIncidencia — subida de foto (issue #181)', () => {
  async function crearIncidenciaGeneralConFoto(datos: { foto: File | null; fotoErrorPrevio: string | null }) {
    const pabellonId = randomUUID()
    await admin.from('pabellones').insert({ id: pabellonId, nombre: `Pabellón de prueba ${pabellonId}` })
    limpieza.pabellon(pabellonId)

    return accionComo('entrenadorAjeno', () =>
      crearIncidencia({
        sesionId: null,
        partidoId: null,
        pabellonId,
        canchaId: null,
        tipo: 'otra',
        descripcion: null,
        ...datos,
      })
    )
  }

  async function fotoUrlYErrorDe(resultado: Awaited<ReturnType<typeof crearIncidenciaGeneralConFoto>>) {
    if (!resultado.ok) throw new Error('Se esperaba ok:true')
    const { data } = await admin
      .from('incidencias')
      .select('foto_url, foto_error')
      .eq('id', resultado.id)
      .single()
    return data as { foto_url: string | null; foto_error: string | null }
  }

  it('subida correcta: guarda foto_url y no hay aviso', async () => {
    const foto = new File(['contenido'], 'foto.jpg', { type: 'image/jpeg' })

    const resultado = await crearIncidenciaGeneralConFoto({ foto, fotoErrorPrevio: null })

    expect(resultado).toEqual({ ok: true, id: expect.any(String), avisoFoto: null })
    expect(storageUpload).toHaveBeenCalledTimes(1)
    const fila = await fotoUrlYErrorDe(resultado)
    expect(fila.foto_url).toBe('https://storage.test/incidencias/foto.jpg')
    expect(fila.foto_error).toBeNull()
  })

  it('Storage falla al subir: la incidencia se crea igualmente con foto_error y un aviso', async () => {
    storageUpload.mockResolvedValue({ error: { message: 'fallo de red' } })
    const foto = new File(['contenido'], 'foto.jpg', { type: 'image/jpeg' })

    const resultado = await crearIncidenciaGeneralConFoto({ foto, fotoErrorPrevio: null })

    expect(resultado).toEqual({ ok: true, id: expect.any(String), avisoFoto: 'No se ha podido subir: fallo de red' })
    const fila = await fotoUrlYErrorDe(resultado)
    expect(fila.foto_url).toBeNull()
    expect(fila.foto_error).toBe('No se ha podido subir: fallo de red')
  })

  it('foto rechazada en el cliente (formato/tamaño): no intenta subir, pasa el motivo tal cual', async () => {
    const resultado = await crearIncidenciaGeneralConFoto({
      foto: null,
      fotoErrorPrevio: 'Formato no admitido (application/pdf). Usa JPG, PNG, WEBP o HEIC.',
    })

    expect(resultado).toEqual({
      ok: true,
      id: expect.any(String),
      avisoFoto: 'Formato no admitido (application/pdf). Usa JPG, PNG, WEBP o HEIC.',
    })
    expect(storageUpload).not.toHaveBeenCalled()
    const fila = await fotoUrlYErrorDe(resultado)
    expect(fila.foto_url).toBeNull()
    expect(fila.foto_error).toBe('Formato no admitido (application/pdf). Usa JPG, PNG, WEBP o HEIC.')
  })
})

describe('cargarContextoIncidencia', () => {
  it('devuelve el contexto de la sesión para quien tiene permiso de reportarla', async () => {
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba(idPrincipal)
    const sesionId = await crearSesionDePrueba(equipoId, canchaId, idPrincipal)

    const { contexto } = await accionComo('entrenadorPrincipal', () => cargarContextoIncidencia(sesionId, null))
    expect(contexto).not.toBeNull()
    expect(contexto?.entrenador).toBe('principal@test.local')
  })

  it('devuelve contexto null para quien NO tiene permiso de reportar esa sesión', async () => {
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba(idPrincipal)
    const sesionId = await crearSesionDePrueba(equipoId, canchaId, idPrincipal)

    const { contexto } = await accionComo('entrenadorAjeno', () => cargarContextoIncidencia(sesionId, null))
    expect(contexto).toBeNull()
  })

  it('devuelve el contexto del partido, con entrenador, para quien tiene permiso de reportarlo', async () => {
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba(idPrincipal)
    const partidoId = await crearPartidoDePrueba(equipoId, canchaId, idPrincipal)

    const { contexto } = await accionComo('entrenadorPrincipal', () => cargarContextoIncidencia(null, partidoId))
    expect(contexto).not.toBeNull()
    expect(contexto?.entrenador).toBe('principal@test.local')
  })

  it('sin sesión ni partido, devuelve la lista de pabellones con sus canchas', async () => {
    const canchaId = await crearCanchaDePrueba()

    const { contexto, pabellones } = await accionComo('entrenadorAjeno', () => cargarContextoIncidencia(null, null))
    expect(contexto).toBeNull()
    const idsCanchas = pabellones.flatMap((p) => p.canchas.map((c) => c.id))
    expect(idsCanchas).toContain(canchaId)
  })
})

describe('actualizarEstadoIncidencia', () => {
  async function crearIncidenciaGeneralDePrueba(): Promise<string> {
    const pabellonId = randomUUID()
    await admin.from('pabellones').insert({ id: pabellonId, nombre: `Pabellón de prueba ${pabellonId}` })
    limpieza.pabellon(pabellonId)
    const { data, error } = await admin
      .from('incidencias')
      .insert({ pabellon_id: pabellonId, tipo: 'otra', descripcion: 'Prueba' })
      .select('id')
      .single()
    if (error || !data) throw new Error(`No se pudo crear la incidencia de prueba: ${error?.message}`)
    return data.id as string
  }

  it('un admin puede cambiar el estado de una incidencia', async () => {
    const incidenciaId = await crearIncidenciaGeneralDePrueba()

    const resultado = await accionComo('admin', () => actualizarEstadoIncidencia(incidenciaId, 'resuelta'))
    expect(resultado).toEqual({ ok: true })

    const { data } = await admin.from('incidencias').select('estado, resuelta_por, operacion_id').eq('id', incidenciaId).single()
    expect(data?.estado).toBe('resuelta')
    expect(data?.resuelta_por).not.toBeNull()

    // Techdebt #332: registrar_resolucion_incidencia() propaga la resolución
    // a la fila de "operaciones" correspondiente.
    const { data: operacion } = await admin
      .from('operaciones')
      .select('estado, resuelta_por, resuelta_en')
      .eq('id', data?.operacion_id)
      .single()
    expect(operacion?.estado).toBe('resuelta')
    expect(operacion?.resuelta_por).toBe(data?.resuelta_por)
    expect(operacion?.resuelta_en).not.toBeNull()
  })

  it('un entrenador (no admin) NO puede cambiar el estado de una incidencia', async () => {
    const incidenciaId = await crearIncidenciaGeneralDePrueba()

    const resultado = await accionComo('entrenadorPrincipal', () => actualizarEstadoIncidencia(incidenciaId, 'resuelta'))
    expect(resultado).toEqual({ ok: false, error: 'Solo un administrador puede hacer esto.' })

    const { data } = await admin.from('incidencias').select('estado').eq('id', incidenciaId).single()
    expect(data?.estado).toBe('abierta')
  })

  it('sin sesión de usuario devuelve "No autenticado"', async () => {
    const resultado = await almacenCookiePeticion.run('', () => actualizarEstadoIncidencia(randomUUID(), 'resuelta'))
    expect(resultado).toEqual({ ok: false, error: 'No autenticado' })
  })
})
