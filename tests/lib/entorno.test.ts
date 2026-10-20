import { describe, it, expect, vi, afterEach } from 'vitest'
import { validarEntorno, VARIABLES_OBLIGATORIAS } from '@/lib/entorno'

const completo = Object.fromEntries(VARIABLES_OBLIGATORIAS.map((n) => [n, 'valor']))

describe('validarEntorno', () => {
  afterEach(() => vi.restoreAllMocks())

  it('no falla con todas las obligatorias y avisa de las opcionales que faltan', () => {
    const aviso = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(() => validarEntorno(completo)).not.toThrow()
    expect(aviso).toHaveBeenCalledWith(expect.stringContaining('GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET'))
  })

  it('no avisa si las opcionales están definidas', () => {
    const aviso = vi.spyOn(console, 'warn').mockImplementation(() => {})
    validarEntorno({ ...completo, GOOGLE_CLIENT_ID: 'a', GOOGLE_CLIENT_SECRET: 'b' })
    expect(aviso).not.toHaveBeenCalled()
  })

  it('falla nombrando todas las obligatorias que faltan', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { SMTP_HOST, CRON_SECRET, ...resto } = completo
    void SMTP_HOST
    void CRON_SECRET
    expect(() => validarEntorno(resto)).toThrow(/SMTP_HOST, CRON_SECRET/)
  })

  it('trata una variable vacía o en blanco como ausente', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(() => validarEntorno({ ...completo, DATABASE_URL_APP: '  ' })).toThrow(/DATABASE_URL_APP/)
  })
})
