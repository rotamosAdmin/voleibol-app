import { describe, it, expect, vi, beforeEach } from 'vitest'
import { traducirErrorBD, datosSeguros, errorDeAccion, mensajeDeSincronizacion, ErrorDeNegocio, ERROR_GENERICO, ERROR_SESION_CADUCADA, ERROR_SIN_PERMISO } from '@/lib/actions/erroresBD'
import { enteroNoNegativo, esUuid } from '@/lib/validacion'

// Techdebt #894: envoltorio común de Server Actions y traducción de errores.
// Sin base de datos: `conTransaccion`, la sesión y los permisos van simulados.

const mocks = vi.hoisted(() => ({
  obtenerUsuarioActual: vi.fn(),
  comprobarPermiso: vi.fn(),
  conTransaccion: vi.fn(),
}))

vi.mock('@/lib/auth/sesion', () => ({ obtenerUsuarioActual: mocks.obtenerUsuarioActual }))
vi.mock('@/lib/auth/permisos', () => ({ comprobarPermiso: mocks.comprobarPermiso }))
vi.mock('@/lib/db/conTransaccion', () => ({ conTransaccion: mocks.conTransaccion }))

import { accionConPermiso } from '@/lib/actions/accion'

const errorPg = (code: string, message = 'duplicate key value violates unique constraint "x_email_key"\nKey (email)=(ana@x.es) already exists.') =>
  Object.assign(new Error(message), { code, constraint: 'x_email_key', detail: 'Key (email)=(ana@x.es) already exists.' })

describe('traducirErrorBD', () => {
  it('traduce los códigos de integridad sin enseñar la estructura ni los valores', () => {
    for (const codigo of ['23505', '23503', '23514', '23502', '22P02']) {
      const texto = traducirErrorBD(errorPg(codigo))
      expect(texto).not.toMatch(/ana@x\.es|x_email_key|violates|Key \(/)
    }
    expect(traducirErrorBD(errorPg('23505'))).toBe('Ya existe un registro con esos datos.')
  })

  it('deja pasar el texto de un raise exception propio (P0001)', () => {
    expect(traducirErrorBD(errorPg('P0001', 'No se puede reasignar un entrenamiento cancelado'))).toBe('No se puede reasignar un entrenamiento cancelado')
  })

  it('deja pasar un ErrorDeNegocio y los raise con errcode propio, pero no un check de tabla', () => {
    expect(traducirErrorBD(new ErrorDeNegocio('Esa temporada está cerrada.'))).toBe('Esa temporada está cerrada.')
    expect(traducirErrorBD(Object.assign(new Error('El responsable debe ser una persona activa'), { code: '23514' }))).toBe('El responsable debe ser una persona activa')
    expect(traducirErrorBD(Object.assign(new Error('new row for relation "t" violates check constraint "c"'), { code: '23514', constraint: 'c' }))).toBe('Alguno de los datos no es válido.')
  })

  it('devuelve el mensaje genérico para cualquier otro error', () => {
    expect(traducirErrorBD(new Error('connection refused 10.0.0.1:5432'))).toBe(ERROR_GENERICO)
    expect(traducirErrorBD(errorPg('XX000'), 'No se ha podido crear.')).toBe('No se ha podido crear.')
    expect(traducirErrorBD('cadena')).toBe(ERROR_GENERICO)
    expect(traducirErrorBD(null)).toBe(ERROR_GENERICO)
  })
})

describe('datosSeguros', () => {
  it('solo expone tipo, código y restricción', () => {
    const datos = datosSeguros(errorPg('23505'))
    expect(datos).toEqual({ tipo: 'Error', codigo: '23505', restriccion: 'x_email_key' })
    expect(JSON.stringify(datos)).not.toMatch(/ana@x\.es/)
  })
})

describe('errorDeAccion y mensajeDeSincronizacion', () => {
  it('errorDeAccion traduce, aplica el texto de duplicado y no registra el message', () => {
    const registro = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(errorDeAccion(errorPg('23505'), 'No se ha podido guardar', { duplicado: 'Ya existe.' })).toEqual({ ok: false, error: 'Ya existe.' })
    expect(errorDeAccion(new Error('boom 10.0.0.1'), 'No se ha podido guardar')).toEqual({ ok: false, error: 'No se ha podido guardar. Inténtalo de nuevo.' })
    expect(errorDeAccion(new ErrorDeNegocio('Esa temporada está cerrada.'), 'No se ha podido guardar')).toEqual({ ok: false, error: 'Esa temporada está cerrada.' })
    expect(JSON.stringify(registro.mock.calls)).not.toMatch(/ana@x\.es|10\.0\.0\.1/)
  })

  it('mensajeDeSincronizacion enseña el error del proveedor pero no el de la base', () => {
    expect(mensajeDeSincronizacion(new Error('FMVB respondió 500 en /x'))).toBe('FMVB respondió 500 en /x')
    expect(mensajeDeSincronizacion(errorPg('23505'))).toBe('Ya existe un registro con esos datos.')
  })
})

describe('accionConPermiso', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    mocks.obtenerUsuarioActual.mockResolvedValue('usuario-1')
    mocks.comprobarPermiso.mockResolvedValue(true)
    mocks.conTransaccion.mockImplementation(async (fn: (client: unknown) => Promise<unknown>) => fn({}))
  })

  it('sin sesión devuelve el mensaje único de sesión caducada y no abre transacción', async () => {
    mocks.obtenerUsuarioActual.mockResolvedValue(null)
    const r = await accionConPermiso('gestionarClub', async () => ({ ok: true }), { contexto: 'x' })
    expect(r).toEqual({ ok: false, error: ERROR_SESION_CADUCADA })
    expect(mocks.conTransaccion).not.toHaveBeenCalled()
  })

  it('sin permiso devuelve el error de permiso y no ejecuta la acción', async () => {
    mocks.comprobarPermiso.mockResolvedValue(false)
    const fn = vi.fn()
    expect(await accionConPermiso('gestionarClub', fn, { contexto: 'x' })).toEqual({ ok: false, error: ERROR_SIN_PERMISO })
    expect(await accionConPermiso('gestionarClub', fn, { contexto: 'x', errorSinPermiso: 'Solo admin.' })).toEqual({ ok: false, error: 'Solo admin.' })
    expect(fn).not.toHaveBeenCalled()
  })

  it('con permiso devuelve el resultado de la acción y le pasa el usuario', async () => {
    const r = await accionConPermiso('gestionarClub', async (_client, usuarioId) => ({ ok: true as const, usuarioId }), { contexto: 'x' })
    expect(r).toEqual({ ok: true, usuarioId: 'usuario-1' })
    expect(mocks.comprobarPermiso).toHaveBeenCalledWith({}, 'gestionarClub')
  })

  it('un error de la base sale traducido y el log no lleva message ni detail', async () => {
    const r = await accionConPermiso('gestionarClub', async () => { throw errorPg('23505') }, { contexto: 'Error al guardar:' })
    expect(r).toEqual({ ok: false, error: 'Ya existe un registro con esos datos.' })
    const registrado = JSON.stringify(vi.mocked(console.error).mock.calls)
    expect(registrado).toContain('23505')
    expect(registrado).not.toMatch(/ana@x\.es|Key \(email\)|violates/)
  })

  it('un error desconocido usa el genérico de la acción, o la traducción propia si la hay', async () => {
    const lanza = async () => { throw new Error('boom 10.0.0.1') }
    expect(await accionConPermiso('gestionarClub', lanza, { contexto: 'x', errorGenerico: 'No se ha podido crear.' })).toEqual({ ok: false, error: 'No se ha podido crear.' })
    expect(await accionConPermiso('gestionarClub', lanza, { contexto: 'x', traducirError: () => 'Texto propio.' })).toEqual({ ok: false, error: 'Texto propio.' })
  })
})

describe('validacion', () => {
  it('esUuid', () => {
    expect(esUuid('3f2b8c1e-9a4d-4e6b-8c7a-1d2e3f4a5b6c')).toBe(true)
    expect(esUuid('no-es-uuid')).toBe(false)
    expect(esUuid(null)).toBe(false)
    expect(esUuid(123)).toBe(false)
  })

  it('enteroNoNegativo', () => {
    expect(enteroNoNegativo(0)).toBe(true)
    expect(enteroNoNegativo(7)).toBe(true)
    expect(enteroNoNegativo(-1)).toBe(false)
    expect(enteroNoNegativo(1.5)).toBe(false)
    expect(enteroNoNegativo('3')).toBe(false)
    expect(enteroNoNegativo(Number.NaN)).toBe(false)
  })
})
