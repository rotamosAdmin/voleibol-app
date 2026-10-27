import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import nodemailer from 'nodemailer'
import '../setup/config'
import { remitente } from '@/lib/email/transportador'

// Techdebt #1037: con nodemailer real (sin mock), un nombre de club con `"` o
// `<>` no rompe la cabecera `From` ni añade otra dirección.
let smtpFrom: string | undefined

beforeEach(() => {
  smtpFrom = process.env.SMTP_FROM
  process.env.SMTP_FROM = 'avisos@club.es'
})

afterEach(() => {
  if (smtpFrom === undefined) delete process.env.SMTP_FROM
  else process.env.SMTP_FROM = smtpFrom
})

async function cabeceraFrom(nombreClub: string): Promise<string> {
  const transportador = nodemailer.createTransport({ streamTransport: true, buffer: true })
  const info = await transportador.sendMail({ from: remitente(nombreClub), to: 'ana@club.es', subject: 'Prueba', text: 'Hola' })
  const mensaje = (info as unknown as { message: Buffer }).message.toString()
  return mensaje.match(/^From: (.*(?:\r?\n[ \t].*)*)/m)![1]
}

describe('remitente en la cabecera From', () => {
  it('un nombre normal sale tal cual', async () => {
    expect(await cabeceraFrom('Club Voleibol Collado Villalba')).toBe('Club Voleibol Collado Villalba <avisos@club.es>')
  })

  it('las comillas y los ángulos del nombre se escapan: la única dirección es SMTP_FROM', async () => {
    const from = await cabeceraFrom('Club "Los Mejores" <intruso@otro.com>')
    expect(from).toMatch(/<avisos@club\.es>$/)
    expect(from.startsWith('"')).toBe(true)
    // El `@` de la dirección falsa queda dentro del nombre entrecomillado.
    expect(from.replace(/"(?:[^"\\]|\\.)*"/, '')).toBe(' <avisos@club.es>')
  })
})
