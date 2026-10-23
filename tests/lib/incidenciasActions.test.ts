import { randomUUID } from 'node:crypto'
import { describe, it, expect, vi, beforeEach, afterAll } from 'vitest'
import { cargarContextoIncidencia, crearIncidencia } from '@/app/entrenador/incidencia/nueva/actions'
import { crearSesion } from '@/lib/auth/sesion'
import { accionComo, construirCookieSesion } from '../setup/peticionComo'
import { almacenCookiePeticion } from '../setup/mockNextHeaders'
import { admin, crearPerfilDePrueba } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'
import { dimensiones, jpegConExif, pngDePrueba, tieneExif } from '../setup/fotosDePrueba'
import { ERROR_FOTO_NO_VALIDA } from '@/lib/fotoIncidenciaSubida'

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

// La subida de la foto (issue #181) usa crearClienteSupabaseAdmin() —
// Storage local no tiene el bucket "incidencias" configurado (a diferencia
// de Producción, ver issue #912), así que se mockea aquí en vez de subir
// de verdad; lo que cubren estos tests es la lógica propia de
// crearIncidencia() (qué guarda en foto_ruta/foto_error según lo que
// devuelva Storage), no el comportamiento de Storage en sí.
const storageUpload = vi.fn()
const storageRemove = vi.fn()
vi.mock('@/lib/supabaseAdmin', () => ({
  crearClienteSupabaseAdmin: () => ({
    storage: { from: () => ({ upload: storageUpload, remove: storageRemove }) },
  }),
}))

// Techdebt #906: el servidor decide por el contenido de la foto, no por el tipo declarado.
async function fotoValida() {
  return new File([new Uint8Array(await jpegConExif(800, 600))], 'foto.jpg', { type: 'image/jpeg' })
}

beforeEach(() => {
  storageUpload.mockReset().mockResolvedValue({ error: null })
  storageRemove.mockReset().mockResolvedValue({ error: null })
})

// Regresión de la techdebt #156 (119.8, mismo patrón que #151-155): tras pasar
// cargarContextoIncidencia/crearIncidencia de supabase.from()/.rpc() a SQL
// directo vía lib/db/conTransaccion(), este test cubre que el chequeo de
// permisos (puede_reportar_incidencia() replicado a mano para leer/crear, ya
// que no es una RPC sino la condición de una policy de INSERT) sigue dando
// el mismo resultado caso a caso — sesión, partido y general — que antes vía
// RLS. actualizarEstadoIncidencia() se cubre en tests/lib/operacionesActions.test.ts
// desde que la issue #333 retiró /admin/incidencias y trasladó esa acción a
// app/admin/operaciones/actions.ts.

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

// Issue #345: equipo_id/cancha_id/fecha_hora viven ahora en eventos, no en
// partidos — mismo patrón que crearSesionDePrueba.
async function crearPartidoDePrueba(equipoId: string, canchaId: string, entrenadorId: string): Promise<string> {
  const { data: evento, error: errorEvento } = await admin
    .from('eventos')
    .insert({
      tipo: 'partido',
      equipo_id: equipoId,
      cancha_id: canchaId,
      fecha_hora: '2026-06-21T10:00:00.000Z',
    })
    .select('id')
    .single()
  if (errorEvento || !evento) throw new Error(`No se pudo crear el evento de prueba: ${errorEvento?.message}`)

  const { data, error } = await admin
    .from('partidos')
    .insert({
      evento_id: evento.id,
      es_local: true,
      entrenador_id: entrenadorId,
      rival: 'Rival de prueba',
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
    expect(resultado).toEqual({ ok: false, error: 'Tu sesión ha caducado. Vuelve a iniciar sesión.' })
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

  async function fotoRutaYErrorDe(resultado: Awaited<ReturnType<typeof crearIncidenciaGeneralConFoto>>) {
    if (!resultado.ok) throw new Error('Se esperaba ok:true')
    const { data } = await admin
      .from('incidencias')
      .select('foto_ruta, foto_error')
      .eq('id', resultado.id)
      .single()
    return data as { foto_ruta: string | null; foto_error: string | null }
  }

  // Techdebt #590: bucket privado — se guarda la ruta del objeto (la misma
  // que se sube), nunca una URL pública.
  it('subida correcta: guarda en foto_ruta la ruta subida y no hay aviso', async () => {
    const foto = await fotoValida()

    const resultado = await crearIncidenciaGeneralConFoto({ foto, fotoErrorPrevio: null })

    expect(resultado).toEqual({ ok: true, id: expect.any(String), avisoFoto: null })
    expect(storageUpload).toHaveBeenCalledTimes(1)
    const fila = await fotoRutaYErrorDe(resultado)
    const rutaSubida = storageUpload.mock.calls[0][0] as string
    expect(rutaSubida).toMatch(/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.jpg$/)
    expect(fila.foto_ruta).toBe(rutaSubida)
    expect(fila.foto_error).toBeNull()
  })

  it('Storage falla al subir: la incidencia se crea igualmente con foto_error y un aviso', async () => {
    storageUpload.mockResolvedValue({ error: { message: 'fallo de red' } })
    const foto = await fotoValida()

    const resultado = await crearIncidenciaGeneralConFoto({ foto, fotoErrorPrevio: null })

    expect(resultado).toEqual({ ok: true, id: expect.any(String), avisoFoto: 'No se ha podido subir la foto. Inténtalo de nuevo.' })
    const fila = await fotoRutaYErrorDe(resultado)
    expect(fila.foto_ruta).toBeNull()
    expect(fila.foto_error).toBe('No se ha podido subir la foto. Inténtalo de nuevo.')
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
    const fila = await fotoRutaYErrorDe(resultado)
    expect(fila.foto_ruta).toBeNull()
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

// Bugfix #652 (auditoría #650): la foto se subía con la service role antes
// de comprobar el permiso, sin validar tipo ni tamaño en el servidor, y
// cualquier usuario con sesión —deportistas y familias incluidos— podía
// crear incidencias generales.
describe('bugfix #652 — autorización y validación de la foto', () => {
  async function comoPerfilDePrueba<T>(rol: 'deportista' | 'tutor', accion: () => Promise<T>): Promise<T> {
    const usuarioId = limpieza.usuario(await crearPerfilDePrueba(`${rol}-${randomUUID()}@test.local`, { rol }))
    const token = await crearSesion(usuarioId)
    return almacenCookiePeticion.run(construirCookieSesion(token), accion)
  }

  async function pabellonDePrueba(): Promise<string> {
    const pabellonId = randomUUID()
    await admin.from('pabellones').insert({ id: pabellonId, nombre: `Pabellón de prueba ${pabellonId}` })
    return limpieza.pabellon(pabellonId)
  }

  function datosGenerales(pabellonId: string, foto: File | null = null) {
    return {
      sesionId: null,
      partidoId: null,
      pabellonId,
      canchaId: null,
      tipo: 'otra',
      descripcion: 'Incidencia de prueba #652',
      foto,
      fotoErrorPrevio: null,
    }
  }

  async function incidenciasDelPabellon(pabellonId: string): Promise<number> {
    const { count } = await admin.from('incidencias').select('id', { count: 'exact', head: true }).eq('pabellon_id', pabellonId)
    return count ?? 0
  }

  it.each(['deportista', 'tutor'] as const)('un %s no puede crear una incidencia general ni subir su foto', async (rol) => {
    const pabellonId = await pabellonDePrueba()
    const foto = await fotoValida()

    const resultado = await comoPerfilDePrueba(rol, () => crearIncidencia(datosGenerales(pabellonId, foto)))

    expect(resultado).toEqual({ ok: false, error: 'No tienes permiso para reportar esta incidencia.' })
    expect(storageUpload).not.toHaveBeenCalled()
    expect(await incidenciasDelPabellon(pabellonId)).toBe(0)
  })

  it('un deportista no recibe los pabellones del formulario de incidencia general', async () => {
    await pabellonDePrueba()

    const resultado = await comoPerfilDePrueba('deportista', () => cargarContextoIncidencia(null, null))

    expect(resultado).toEqual({ contexto: null, pabellones: [] })
  })

  it('un entrenador sí recibe los pabellones del formulario de incidencia general', async () => {
    const pabellonId = await pabellonDePrueba()

    const resultado = await accionComo('entrenadorAjeno', () => cargarContextoIncidencia(null, null))

    expect(resultado.pabellones.some((p) => p.id === pabellonId)).toBe(true)
  })

  it.each(['secretaria', 'responsableMaterial'] as const)('%s (personal del club) puede crear una incidencia general', async (usuario) => {
    const pabellonId = await pabellonDePrueba()

    const resultado = await accionComo(usuario, () => crearIncidencia(datosGenerales(pabellonId)))

    expect(resultado).toEqual({ ok: true, id: expect.any(String), avisoFoto: null })
  })

  it('rechaza en el servidor un fichero que no es imagen, aunque declare image/jpeg, sin subirlo ni crear la incidencia', async () => {
    const pabellonId = await pabellonDePrueba()
    const foto = new File(['%PDF-1.4 no soy una foto'], 'foto.jpg', { type: 'image/jpeg' })

    const resultado = await accionComo('entrenadorAjeno', () => crearIncidencia(datosGenerales(pabellonId, foto)))

    expect(resultado).toEqual({ ok: false, error: ERROR_FOTO_NO_VALIDA })
    expect(storageUpload).not.toHaveBeenCalled()
    expect(await incidenciasDelPabellon(pabellonId)).toBe(0)
  })

  it('rechaza en el servidor una foto de más de 1 MB, sin subirla ni crear la incidencia', async () => {
    const pabellonId = await pabellonDePrueba()
    const foto = new File([new Uint8Array(1024 * 1024 + 1)], 'foto.jpg', { type: 'image/jpeg' })

    const resultado = await accionComo('entrenadorAjeno', () => crearIncidencia(datosGenerales(pabellonId, foto)))

    expect(resultado.ok).toBe(false)
    expect(storageUpload).not.toHaveBeenCalled()
    expect(await incidenciasDelPabellon(pabellonId)).toBe(0)
  })

  it('la extensión y el tipo del objeto salen de la foto recodificada, no del nombre ni del tipo que manda el cliente', async () => {
    const pabellonId = await pabellonDePrueba()
    const foto = new File([new Uint8Array(await pngDePrueba())], 'malicioso.html', { type: 'image/png' })

    const resultado = await accionComo('entrenadorAjeno', () => crearIncidencia(datosGenerales(pabellonId, foto)))

    expect(resultado.ok).toBe(true)
    expect(storageUpload.mock.calls[0][0]).toMatch(/\.jpg$/)
    expect(storageUpload.mock.calls[0][2]).toEqual({ contentType: 'image/jpeg' })
  })

  it('techdebt #906: sube la foto sin EXIF (GPS) y reducida a 1600 px', async () => {
    const pabellonId = await pabellonDePrueba()
    const original = await jpegConExif(3000, 2000)
    const foto = new File([new Uint8Array(original)], 'foto.jpg', { type: 'image/jpeg' })
    // Un 3000×2000 liso pesa poco: cabe en el límite de 1 MB del servidor.
    expect(foto.size).toBeLessThan(1024 * 1024)
    expect(await tieneExif(original)).toBe(true)

    const resultado = await accionComo('entrenadorAjeno', () => crearIncidencia(datosGenerales(pabellonId, foto)))

    expect(resultado.ok).toBe(true)
    const subido = storageUpload.mock.calls[0][1] as Buffer
    expect(await tieneExif(subido)).toBe(false)
    expect(await dimensiones(subido)).toEqual({ ancho: 1600, alto: 1067, formato: 'jpeg' })
  })

  it('si la incidencia no llega a crearse tras subir la foto, la borra de Storage', async () => {
    const pabellonId = await pabellonDePrueba()
    const foto = await fotoValida()

    // Cancha inexistente: el insert falla por la clave foránea.
    const resultado = await accionComo('entrenadorAjeno', () =>
      crearIncidencia({ ...datosGenerales(pabellonId, foto), canchaId: randomUUID() })
    )

    expect(resultado.ok).toBe(false)
    const rutaSubida = storageUpload.mock.calls[0][0] as string
    expect(storageRemove).toHaveBeenCalledWith([rutaSubida])
  })
})
