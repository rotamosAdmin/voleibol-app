import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

// Techdebt #904: lo que CLAUDE.md y docs/DESIGN.md prohíben y que el código
// cumple, se comprueba aquí para que no vuelva (los colores, en
// `clasesColorTokens.test.ts`). Las excepciones tienen su motivo en la lista.

const RAIZ = process.cwd()
const CARPETAS = ['app', 'components', 'layout', 'lib']

function archivosFuente(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entrada) => {
    const ruta = join(dir, entrada.name)
    if (entrada.isDirectory()) return archivosFuente(ruta)
    return /\.tsx?$/.test(entrada.name) ? [ruta] : []
  })
}

/** Código sin comentarios (los comentarios hablan de `confirm()` o `shadow` sin usarlos). */
function sinComentarios(texto: string): string {
  return texto.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' ')).replace(/(^|[^:'"`])\/\/.*$/gm, '$1')
}

function infracciones(regla: (ruta: string, codigo: string) => string[]): string[] {
  return CARPETAS.flatMap((dir) =>
    archivosFuente(join(RAIZ, dir)).flatMap((archivo) => {
      const ruta = relative(RAIZ, archivo).split(sep).join('/')
      return regla(ruta, sinComentarios(readFileSync(archivo, 'utf8'))).map((i) => `${ruta}: ${i}`)
    }),
  )
}

/** Sombras permitidas: solo modales y popovers (CLAUDE.md «Sin sombras salvo modales y popovers»). */
const CON_SOMBRA = [
  'components/ui/Modal.tsx',
  'components/ui/MenuAcciones.tsx',
  'components/ui/MenuUsuario.tsx',
  'components/ui/SelectorMultiple.tsx',
  'components/ui/TextoRecortado.tsx',
  'components/ui/TrainingCard.tsx',
  'app/admin/pabellones/MenuFilaPabellon.tsx',
]

/**
 * `confirm()` del navegador: el aviso de cambios sin guardar al navegar es
 * síncrono por naturaleza (docs/DESIGN.md «Confirmaciones»).
 */
const CON_CONFIRM_NATIVO = ['lib/useAvisoCambiosSinGuardar.ts']

const TRAZOS_PERMITIDOS = new Set(['1.5', '1.75', '2.25', '2.5'])

/** Contenido de la expresión `{...}` que empieza en `inicio` (la llave de apertura ya consumida). */
function expresionHastaLlave(codigo: string, inicio: number): string {
  let nivel = 1
  for (let i = inicio; i < codigo.length; i++) {
    if (codigo[i] === '{') nivel++
    if (codigo[i] === '}' && --nivel === 0) return codigo.slice(inicio, i)
  }
  return codigo.slice(inicio)
}

describe('Design System (techdebt #904)', () => {
  it('ninguna confirmación usa confirm()/alert() del navegador: ModalConfirmacion / useConfirmacion', () => {
    expect(
      infracciones((ruta, codigo) =>
        CON_CONFIRM_NATIVO.includes(ruta) ? [] : (codigo.match(/(?<![\w.$])(?:window\.)?(?:confirm|alert)\(/g) ?? []),
      ),
    ).toEqual([])
  })

  it('radio máximo 8px: nada de rounded-xl o mayor', () => {
    expect(infracciones((_, codigo) => codigo.match(/\brounded(?:-[a-z]+)?-(?:xl|2xl|3xl)\b/g) ?? [])).toEqual([])
  })

  it('sin sombras salvo modales y popovers', () => {
    expect(
      infracciones((ruta, codigo) => (CON_SOMBRA.includes(ruta) ? [] : (codigo.match(/(?<![\w-])shadow(?:-[a-z0-9]+)*\b/g) ?? []))),
    ).toEqual([])
  })

  it('iconos únicamente de lucide-react', () => {
    const otras = /from\s+['"](?:react-icons[^'"]*|@heroicons[^'"]*|@radix-ui\/react-icons|@tabler[^'"]*|@phosphor-icons[^'"]*|@fortawesome[^'"]*|@mui\/icons-material[^'"]*|bootstrap-icons[^'"]*)['"]/g
    expect(infracciones((_, codigo) => codigo.match(otras) ?? [])).toEqual([])
  })

  it('strokeWidth solo con los valores documentados en DESIGN.md §5 (1.5, 1.75, 2.25 y 2.5)', () => {
    expect(
      infracciones((_, codigo) =>
        [...codigo.matchAll(/strokeWidth=\{?\s*([0-9.]+)/g)].map((m) => m[1]).filter((v) => !TRAZOS_PERMITIDOS.has(v)).map((v) => `strokeWidth=${v}`),
      ),
    ).toEqual([])
  })

  it('un estado vacío de DataTable es un EmptyState (o null si lo pinta quien la contiene)', () => {
    expect(
      infracciones((ruta, codigo) => {
        if (ruta === 'components/ui/DataTable.tsx') return []
        return [...codigo.matchAll(/\bestadoVacio=\{/g)]
          .map((m) => expresionHastaLlave(codigo, m.index + m[0].length).trim())
          .filter((expresion) => expresion !== 'null' && !expresion.includes('<EmptyState'))
          .map((expresion) => `estadoVacio sin EmptyState: ${expresion.slice(0, 60)}`)
      }),
    ).toEqual([])
  })
})
