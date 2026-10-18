import { describe, it, expect } from 'vitest'
import {
  MAX_TEXTO_ITEM_CHECKLIST,
  horaSubidaDeRutaFotoCierre,
  itemsSinCompletar,
  rutaFotoCierre,
  validarTextoItemChecklist,
  type ItemChecklist,
} from '@/lib/pabellones/checklist'

const PABELLON = '11111111-1111-4111-8111-111111111111'
const UUID = '22222222-2222-4222-8222-222222222222'

const items: ItemChecklist[] = [
  { id: 'a', texto: 'Puerta cerrada', requiereFoto: true, orden: 1 },
  { id: 'b', texto: 'Luces apagadas', requiereFoto: false, orden: 2 },
]

describe('validarTextoItemChecklist', () => {
  it('recorta el texto y lo acepta', () => {
    expect(validarTextoItemChecklist('  Luces apagadas ')).toEqual({ ok: true, valor: 'Luces apagadas' })
  })
  it('rechaza el texto vacío o solo espacios', () => {
    expect(validarTextoItemChecklist('   ').ok).toBe(false)
  })
  it('rechaza el texto demasiado largo', () => {
    expect(validarTextoItemChecklist('x'.repeat(MAX_TEXTO_ITEM_CHECKLIST + 1)).ok).toBe(false)
    expect(validarTextoItemChecklist('x'.repeat(MAX_TEXTO_ITEM_CHECKLIST)).ok).toBe(true)
  })
})

describe('itemsSinCompletar', () => {
  it('lista los elementos sin marcar', () => {
    expect(itemsSinCompletar(items, {}).map((i) => i.id)).toEqual(['a', 'b'])
  })
  it('un elemento que pide foto no está completo solo con marcarlo', () => {
    const pendientes = itemsSinCompletar(items, {
      a: { marcado: true, fotoRuta: null },
      b: { marcado: true, fotoRuta: null },
    })
    expect(pendientes.map((i) => i.id)).toEqual(['a'])
  })
  it('una foto sin marcar el elemento tampoco lo completa', () => {
    const pendientes = itemsSinCompletar(items, { a: { marcado: false, fotoRuta: 'x' }, b: { marcado: true, fotoRuta: null } })
    expect(pendientes.map((i) => i.id)).toEqual(['a'])
  })
  it('no queda nada pendiente con todo marcado y la foto subida', () => {
    expect(itemsSinCompletar(items, { a: { marcado: true, fotoRuta: 'x' }, b: { marcado: true, fotoRuta: null } })).toEqual([])
  })
})

describe('ruta de la foto de cierre', () => {
  it('lleva la hora de subida y se puede leer de vuelta', () => {
    const ruta = rutaFotoCierre(PABELLON, '2026-10-18', 1792000000000, UUID, 'jpg')
    expect(horaSubidaDeRutaFotoCierre(ruta, PABELLON, '2026-10-18')).toEqual(new Date(1792000000000))
  })
  it('rechaza una ruta de otro pabellón, de otro día o que no es de cierre', () => {
    const ruta = rutaFotoCierre(PABELLON, '2026-10-18', 1792000000000, UUID, 'jpg')
    expect(horaSubidaDeRutaFotoCierre(ruta, UUID, '2026-10-18')).toBeNull()
    expect(horaSubidaDeRutaFotoCierre(ruta, PABELLON, '2026-10-19')).toBeNull()
    expect(horaSubidaDeRutaFotoCierre(`incidencias/${UUID}.jpg`, PABELLON, '2026-10-18')).toBeNull()
    expect(horaSubidaDeRutaFotoCierre(`cierres/${PABELLON}/2026-10-18/../x.jpg`, PABELLON, '2026-10-18')).toBeNull()
  })
})
