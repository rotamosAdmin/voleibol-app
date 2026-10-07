import { describe, it, expect } from 'vitest'
import { ordenarPlantilla, siguienteOrdenPlantilla, type DatosOrdenPlantilla } from '@/lib/ordenPlantilla'

// Feature #640: plantilla ordenable por dorsal, nombre o fecha de alta.
const PLANTILLA: DatosOrdenPlantilla[] = [
  { nombre: 'Bea', dorsal: 9, fechaAlta: '2026-09-03' },
  { nombre: 'ana', dorsal: null, fechaAlta: '2026-09-01' },
  { nombre: 'Álvaro', dorsal: 12, fechaAlta: '2026-09-02' },
  { nombre: 'Cris', dorsal: 1, fechaAlta: '2026-09-02' },
]

const nombres = (filas: DatosOrdenPlantilla[]) => filas.map((f) => f.nombre)
const ordenar = (orden: Parameters<typeof ordenarPlantilla>[1], porDefecto: 'dorsal' | 'nombre' = 'nombre') =>
  nombres(ordenarPlantilla(PLANTILLA, orden, (f) => f, porDefecto))

describe('ordenarPlantilla', () => {
  it('por nombre, sin distinguir mayúsculas ni tildes', () => {
    expect(ordenar({ criterio: 'nombre', direccion: 'asc' })).toEqual(['Álvaro', 'ana', 'Bea', 'Cris'])
    expect(ordenar({ criterio: 'nombre', direccion: 'desc' })).toEqual(['Cris', 'Bea', 'ana', 'Álvaro'])
  })

  it('por dorsal, con los que no tienen dorsal siempre al final', () => {
    expect(ordenar({ criterio: 'dorsal', direccion: 'asc' })).toEqual(['Cris', 'Bea', 'Álvaro', 'ana'])
    expect(ordenar({ criterio: 'dorsal', direccion: 'desc' })).toEqual(['Álvaro', 'Bea', 'Cris', 'ana'])
  })

  it('por fecha de alta, desempatando por nombre', () => {
    expect(ordenar({ criterio: 'fechaAlta', direccion: 'asc' })).toEqual(['ana', 'Álvaro', 'Cris', 'Bea'])
    expect(ordenar({ criterio: 'fechaAlta', direccion: 'desc' })).toEqual(['Bea', 'Álvaro', 'Cris', 'ana'])
  })

  it('sin orden elegido usa el criterio por defecto ascendente, sin modificar la lista original', () => {
    const copia = [...PLANTILLA]
    expect(ordenar(null, 'dorsal')).toEqual(['Cris', 'Bea', 'Álvaro', 'ana'])
    expect(PLANTILLA).toEqual(copia)
  })
})

describe('siguienteOrdenPlantilla', () => {
  it('cicla ascendente → descendente → por defecto, y un criterio nuevo empieza en ascendente', () => {
    const asc = siguienteOrdenPlantilla(null, 'dorsal')
    expect(asc).toEqual({ criterio: 'dorsal', direccion: 'asc' })
    const desc = siguienteOrdenPlantilla(asc, 'dorsal')
    expect(desc).toEqual({ criterio: 'dorsal', direccion: 'desc' })
    expect(siguienteOrdenPlantilla(desc, 'dorsal')).toBeNull()
    expect(siguienteOrdenPlantilla(desc, 'nombre')).toEqual({ criterio: 'nombre', direccion: 'asc' })
  })
})
