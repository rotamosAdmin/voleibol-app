import { describe, it, expect } from 'vitest'
import { casarPabellonClub, normalizarLugar } from '@/lib/partidos/casarPabellonClub'

// Feature #841: el lugar que llega del proveedor ("pabellón, dirección") se
// casa con un pabellón del club; si no casa, el partido no ocupa nada.

const KIKE = { id: 'kike', nombre: 'Kike Blanco', direccion: 'C/ Río, 2, Torrelodones' }
const MUNICIPAL = { id: 'municipal', nombre: 'Pabellón Municipal', direccion: 'Av. de España 10, Collado Villalba' }

describe('normalizarLugar', () => {
  it('quita tildes, signos y espacios, y conserva dígitos', () => {
    expect(normalizarLugar('Pabellón Nº 2, C/ Río')).toBe('pabellonn2crio')
  })
  it('null y vacío dan cadena vacía', () => {
    expect(normalizarLugar(null)).toBe('')
    expect(normalizarLugar('  ')).toBe('')
  })
})

describe('casarPabellonClub', () => {
  it('casa por el nombre del pabellón, sin importar mayúsculas ni tildes', () => {
    expect(casarPabellonClub('PABELLON KIKE BLANCO, C/ RIO 2', [KIKE, MUNICIPAL])).toBe('kike')
  })

  it('casa por la dirección cuando el nombre del proveedor es distinto', () => {
    expect(casarPabellonClub('Polideportivo Torrelodones, C/ Río, 2, Torrelodones', [KIKE, MUNICIPAL])).toBe('kike')
  })

  it('no casa con un pabellón ajeno ni sin lugar', () => {
    expect(casarPabellonClub('Pabellón Los Pinos, C/ Mayor 5', [KIKE, MUNICIPAL])).toBeNull()
    expect(casarPabellonClub(null, [KIKE])).toBeNull()
    expect(casarPabellonClub('', [KIKE])).toBeNull()
  })

  it('con varios candidatos gana el de nombre más largo', () => {
    const general = { id: 'general', nombre: 'Pabellón', direccion: null }
    expect(casarPabellonClub('Pabellón Municipal, Av. de España 10', [general, MUNICIPAL])).toBe('municipal')
  })

  it('un empate no elige ninguno: no se inventa nada', () => {
    const a = { id: 'a', nombre: 'Sala Norte', direccion: null }
    const b = { id: 'b', nombre: 'Sala Norte', direccion: null }
    expect(casarPabellonClub('Sala Norte', [a, b])).toBeNull()
  })

  it('un pabellón sin nombre ni dirección útiles nunca casa', () => {
    expect(casarPabellonClub('cualquier cosa', [{ id: 'x', nombre: ' ', direccion: null }])).toBeNull()
  })
})
