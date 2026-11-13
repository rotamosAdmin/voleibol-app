import { describe, it, expect, vi } from 'vitest'
import { direccionesValidas, esEmailValido, LONGITUD_MAXIMA_EMAIL, validarEmailOpcional } from '@/lib/validacionEmail'
import { solicitarCambioEmail } from '@/lib/auth/cambioEmail'
import { validarAltaDeportista } from '@/lib/deportista/altaDeportista'
import { leerDatosTutor } from '@/lib/familia/altaTutor'
import { validarClubLiga } from '@/lib/ligas/clubesLigaValidacion'
import { validarEmailProteccionDatos } from '@/lib/compliance/validarEmailProteccionDatos'
import { validarIdentidadClub } from '@/lib/identidadClub'
import { destinatariosParaEnvio } from '@/lib/notificacionesComun'
import { EMAILS_HOSTILES } from '../setup/emailsHostiles'

// Techdebt #1037: un solo criterio de email para toda la app.

vi.mock('@/lib/db/conTransaccion', () => ({
  conTransaccion: vi.fn(async () => {
    throw new Error('un email no válido no debe llegar a la base')
  }),
  conTransaccionSistema: vi.fn(),
}))

const HOY = '2026-10-27'
const VALIDOS = [
  'ana@test.local',
  'ana.ruiz@club.es',
  'ana+liga@club.es',
  "o'brien@club.es",
  'ana_ruiz-2@sub.dominio.club.es',
  'josé@club.es',
  'ANA@CLUB.ES',
  'a@b.co',
]

describe('esEmailValido', () => {
  it.each(VALIDOS)('acepta %s', (email) => {
    expect(esEmailValido(email)).toBe(true)
  })

  it.each(EMAILS_HOSTILES)('rechaza %j', (email) => {
    expect(esEmailValido(email)).toBe(false)
  })

  it('rechaza lo que pasa de la longitud máxima y la parte local de más de 64', () => {
    expect(esEmailValido(`${'a'.repeat(65)}@club.es`)).toBe(false)
    expect(esEmailValido(`a@${'b'.repeat(LONGITUD_MAXIMA_EMAIL)}.es`)).toBe(false)
  })

  it('rechaza puntos al principio, al final o repetidos en la parte local', () => {
    for (const email of ['.ana@club.es', 'ana.@club.es', 'a..na@club.es']) expect(esEmailValido(email)).toBe(false)
  })
})

describe('validarEmailOpcional', () => {
  it('recorta el email', () => {
    expect(validarEmailOpcional(' ana@test.local ')).toEqual({ ok: true, email: 'ana@test.local' })
  })

  it('vacío, ausente o no texto: sin email', () => {
    for (const entrada of ['  ', '', undefined, null, 42]) expect(validarEmailOpcional(entrada)).toEqual({ ok: true, email: null })
  })

  it.each(EMAILS_HOSTILES)('rechaza %j', (email) => {
    expect(validarEmailOpcional(email).ok).toBe(false)
  })
})

describe('direccionesValidas y destinatariosParaEnvio', () => {
  it('descartan las direcciones guardadas que no cumplen, antes de llegar a nodemailer', () => {
    expect(direccionesValidas(['ana@club.es', 'a@club.es,intruso@otro.com', 'luis@club.es'])).toEqual(['ana@club.es', 'luis@club.es'])
    expect(destinatariosParaEnvio(['ana@club.es', 'a@club.es,intruso@otro.com'])).toEqual({ to: 'ana@club.es' })
    expect(destinatariosParaEnvio(['ana@club.es', 'luis@club.es'])).toEqual({ bcc: 'ana@club.es,luis@club.es' })
    expect(destinatariosParaEnvio(['"a>b"@club.es'])).toEqual({ to: undefined })
  })
})

describe('todas las entradas de email usan el mismo criterio', () => {
  it.each(EMAILS_HOSTILES)('rechazan %j: alta de deportista, de tutor, cambio de email, contacto del club, protección de datos y club de liga', async (email) => {
    expect(validarAltaDeportista({ nombre: 'Ana', primerApellido: 'Ruiz', mayorDe14SinFecha: true, crearCuenta: true, email }, HOY).error).toBeTruthy()

    const tutor = leerDatosTutor({ nombre: 'Ana', primerApellido: 'Ruiz', email })
    expect(tutor.ok).toBe(false)
    if (!tutor.ok) expect(tutor.respuesta.status).toBe(400)

    const cuenta = '00000000-0000-4000-8000-000000000000'
    expect(await solicitarCambioEmail(cuenta, cuenta, email)).toEqual({
      ok: false,
      error: 'Escribe un correo electrónico válido.',
    })

    expect(validarEmailProteccionDatos(email).ok).toBe(false)
    expect(validarClubLiga({ nombre: 'Club', contactoEmail: email }).ok).toBe(false)
    const identidad = validarIdentidadClub({ emailContacto: email }, HOY)
    expect(identidad.ok).toBe(false)
    if (!identidad.ok) expect(identidad.errores.emailContacto).toBeTruthy()
  })

  it('aceptan una dirección normal', () => {
    expect(validarAltaDeportista({ nombre: 'Ana', primerApellido: 'Ruiz', mayorDe14SinFecha: true, crearCuenta: true, email: 'ana@club.es' }, HOY).error).toBeNull()
    expect(leerDatosTutor({ nombre: 'Ana', primerApellido: 'Ruiz', email: 'ana@club.es' }).ok).toBe(true)
  })
})
