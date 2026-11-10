import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

// Techdebt #906: una imagen que sube una persona no llega a Storage tal cual:
// pasa antes por `sharp` (contenido real, sin EXIF/GPS, tamaño acotado). Este
// test recorre app/, lib/, components/ y layout/ y falla si un fichero llama
// a `.upload(` de Storage sin importar uno de los procesadores. Ver
// docs/ARCHITECTURE.md §Patrones («Imágenes y fotos que sube una persona»).

const PROCESADORES: { marca: string; descripcion: string }[] = [
  { marca: 'procesarFotoIncidencia', descripcion: 'fotos de incidencias y cierres (lib/fotoIncidenciaSubida.ts)' },
  { marca: "from './recodificarImagen'", descripcion: 'imágenes del club (lib/imagenesClub.ts)' },
  { marca: 'normalizarEscudo', descripcion: 'escudos de federación (lib/competiciones/normalizarEscudo.ts)' },
]

/** Subidas que no son imágenes, con su motivo. */
const SIN_IMAGENES: Record<string, string> = {
  'lib/competiciones/proveedores/almacenClupik.ts': 'el marcador vacío de una carpeta del bucket `clupik` (feature #1063); las páginas las sube la admin',
}

const relativa = (ruta: string) => ruta.slice(process.cwd().length + 1).replace(/\\/g, '/')

function ficheros(dir: string): string[] {
  return readdirSync(dir).flatMap((nombre) => {
    const ruta = join(dir, nombre)
    if (statSync(ruta).isDirectory()) return ficheros(ruta)
    return /\.tsx?$/.test(nombre) ? [ruta] : []
  })
}

describe('subidas a Storage (techdebt #906)', () => {
  const subidas = ['app', 'lib', 'components', 'layout']
    .flatMap((dir) => ficheros(join(process.cwd(), dir)))
    .filter((ruta) => /\.upload\(/.test(readFileSync(ruta, 'utf8')))

  it('encuentra las subidas conocidas (el recorrido no está vacío)', () => {
    expect(subidas.length).toBeGreaterThanOrEqual(4)
  })

  it('las excepciones siguen subiendo algo', () => {
    for (const excepcion of Object.keys(SIN_IMAGENES)) expect(subidas.map(relativa)).toContain(excepcion)
  })

  it.each(subidas.map((ruta) => [relativa(ruta), ruta]).filter(([nombre]) => !(nombre in SIN_IMAGENES)))(
    '%s sube solo imágenes procesadas',
    (_nombre, ruta) => {
      const texto = readFileSync(ruta, 'utf8')
      const procesador = PROCESADORES.find((p) => texto.includes(p.marca))
      expect(
        procesador,
        `${_nombre} llama a .upload( sin pasar por un procesador de imágenes (${PROCESADORES.map((p) => p.descripcion).join('; ')}). ` +
          'Una subida nueva reutiliza uno de ellos o añade el suyo con sharp (sin EXIF, contenido real).'
      ).toBeDefined()
    }
  )
})

// Techdebt #1043: el tope de píxeles (`limitInputPixels`) vale para toda
// imagen que abre `sharp`, también escudos e iconos: solo
// lib/recodificarImagen.ts importa `sharp`, y el resto usa `abrirImagen`.
describe('sharp siempre con tope de píxeles (techdebt #1043)', () => {
  it('solo lib/recodificarImagen.ts importa sharp', () => {
    const conSharp = ['app', 'lib', 'components', 'layout', 'scripts']
      .flatMap((dir) => ficheros(join(process.cwd(), dir)))
      .filter((ruta) => /from ['"]sharp['"]|require\(['"]sharp['"]\)/.test(readFileSync(ruta, 'utf8')))
      .map((ruta) => ruta.slice(process.cwd().length + 1).replace(/\\/g, '/'))
    expect(conSharp).toEqual(['lib/recodificarImagen.ts'])
  })
})
