import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import nodemailer from 'nodemailer'
import '../setup/config'
import { crearTransportador, remitente } from '@/lib/email/transportador'

// Techdebt #586: el proveedor SMTP sale de variables de entorno (antes,
// smtp.gmail.com fijo en el código).
vi.mock('nodemailer', () => ({
  default: { createTransport: vi.fn() },
}))

const VARIABLES = ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASSWORD', 'SMTP_FROM'] as const
let copia: Record<string, string | undefined>

beforeEach(() => {
  copia = Object.fromEntries(VARIABLES.map((v) => [v, process.env[v]]))
  vi.mocked(nodemailer.createTransport).mockClear()
})

afterEach(() => {
  for (const v of VARIABLES) {
    if (copia[v] === undefined) delete process.env[v]
    else process.env[v] = copia[v]
  }
})

describe('crearTransportador', () => {
  it('usa host, puerto y credenciales de las variables de entorno', () => {
    process.env.SMTP_HOST = 'smtp-relay.brevo.com'
    process.env.SMTP_PORT = '587'
    process.env.SMTP_USER = 'login@smtp-brevo.com'
    process.env.SMTP_PASSWORD = 'clave'

    crearTransportador()

    expect(nodemailer.createTransport).toHaveBeenCalledWith({
      host: 'smtp-relay.brevo.com',
      port: 587,
      secure: false,
      requireTLS: true,
      auth: { user: 'login@smtp-brevo.com', pass: 'clave' },
    })
  })

  it.each(['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASSWORD'])(
    'falla con un error claro si falta %s',
    (variable) => {
      delete process.env[variable]
      expect(() => crearTransportador()).toThrow(variable)
      expect(nodemailer.createTransport).not.toHaveBeenCalled()
    }
  )
})

describe('remitente', () => {
  // Feature #733: el nombre visible es solo el del club, sin "Gestión".
  it('usa SMTP_FROM, no SMTP_USER, con el nombre del club', () => {
    process.env.SMTP_USER = 'login@smtp-brevo.com'
    process.env.SMTP_FROM = 'avisos@club.es'
    expect(remitente('Club de prueba')).toEqual({ name: 'Club de prueba', address: 'avisos@club.es' })
  })
  it('falla con un error claro si falta SMTP_FROM', () => {
    delete process.env.SMTP_FROM
    expect(() => remitente('Club de prueba')).toThrow('SMTP_FROM')
  })
})
