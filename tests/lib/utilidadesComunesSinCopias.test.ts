import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

// Techdebt #910: utilidades que viven en un solo sitio (docs/ARCHITECTURE.md
// §Patrones «Utilidades comunes»). Este test falla si el código las vuelve a
// copiar:
// - la duración por defecto de un entrenamiento es
//   `DURACION_ENTRENAMIENTO_POR_DEFECTO_MINUTOS`, nunca un `?? 90` suelto;
// - el día de la semana de una fecha de calendario es `diaSemanaDe` (`lib/zonaHoraria.ts`)
//   y el formato dd/mm/aaaa `fechaCortaDeDia` (`lib/formatoFecha.ts`): ningún
//   componente define su propio formateo ni reescribe `new Date(…T12:00:00).getDay()`;
// - el estilo del campo de formulario vive en `components/ui/Campo.tsx`
//   (`CampoTexto`, `CampoSelect`, `CampoAreaTexto`, `claseCampo()`);
// - `aMinutos`, `minutosAHora`, `duracionEnMinutos` y `seSolapanHorarios`
//   viven en `lib/minutosHorario.ts` y no se reescriben en cada pantalla;
// - el formato de un email (`esEmailValido`, `validarEmailOpcional`) vive en
//   `lib/validacionEmail.ts` (techdebt #1037).

const RAICES = ['app', 'lib', 'components', 'layout']

function ficheros(dir: string): string[] {
  return readdirSync(dir).flatMap((nombre) => {
    const ruta = join(dir, nombre)
    if (statSync(ruta).isDirectory()) return ficheros(ruta)
    return /\.(ts|tsx)$/.test(nombre) ? [ruta] : []
  })
}

const FUENTES = RAICES.flatMap((raiz) => ficheros(join(process.cwd(), raiz))).map((ruta) => ({
  ruta: relative(process.cwd(), ruta).replace(/\\/g, '/'),
  texto: readFileSync(ruta, 'utf-8'),
}))

function infractores(patron: RegExp, excepto: string[] = []): string[] {
  return FUENTES.filter((f) => !excepto.includes(f.ruta) && patron.test(f.texto)).map((f) => f.ruta)
}

describe('utilidades comunes sin copias', () => {
  it('nadie escribe la duración por defecto de un entrenamiento como `?? 90`', () => {
    expect(infractores(/(\?\?|\|\|)\s*90\b/, ['lib/duracionEntrenamiento.ts'])).toEqual([])
  })

  it('nadie calcula el día de la semana de una fecha con `new Date(…T12:00:00).getDay()`', () => {
    expect(infractores(/new Date\(`[^`]*T12:00:00`\)\.getDay\(\)/)).toEqual([])
  })

  it('nadie define su propio formateo dd/mm/aaaa de una fecha ISO', () => {
    expect(infractores(/split\('-'\)[^\n]*\n[^\n]*\$\{dia\}\/\$\{mes\}\/\$\{anio\}/, ['lib/formatoFecha.ts'])).toEqual([])
  })

  it('ningún campo de formulario repite a mano la clase del campo estándar', () => {
    expect(infractores(/h-11 w-full rounded-lg border border-line bg-surface px-3/, ['components/ui/Campo.tsx'])).toEqual([])
  })

  it('las pantallas sin sesión usan CampoTexto (fondo blanco), no un input con la clase a mano (feature #1003)', () => {
    const PANTALLAS = ['login', 'recuperar-contrasena', 'restablecer-contrasena', 'aceptar-invitacion', 'cambiar-contrasena-inicial']
    const infractoresPantallas = PANTALLAS.flatMap((p) =>
      readdirSync(join(process.cwd(), 'app', p))
        .filter((n) => n.endsWith('.tsx'))
        .map((n) => join('app', p, n))
        .filter((ruta) => /<input(?![^>]*type="checkbox")/.test(readFileSync(join(process.cwd(), ruta), 'utf-8')))
    )
    expect(infractoresPantallas).toEqual([])
  })

  it('el formato de un email solo se decide en lib/validacionEmail.ts (techdebt #1037)', () => {
    // Ni una expresión regular propia (`[^\s@]+@…`) ni una función que valide emails con otro nombre.
    expect(infractores(/\[\^\\s@\]/, ['lib/validacionEmail.ts'])).toEqual([])
    expect(infractores(/\.includes\(['"]@['"]\)/)).toEqual([])
    expect(infractores(/(?:function|const)\s+(?:esEmailValido|validarEmailOpcional|validarEmailCuenta|FORMATO_EMAIL|RE_EMAIL)\b/, ['lib/validacionEmail.ts'])).toEqual([])
  })

  it('un nombre visible en `from` no se concatena con comillas: `remitente()` devuelve un objeto', () => {
    expect(infractores(/from:\s*`"/)).toEqual([])
    expect(infractores(/`"\$\{[^}]*\}"\s*</)).toEqual([])
  })

  it('la aritmética de minutos y el solapamiento de horarios solo se definen en lib/minutosHorario.ts', () => {
    expect(
      infractores(/function (aMinutos|minutosAHora|duracionEnMinutos|seSolapanHorarios)\b/, ['lib/minutosHorario.ts'])
    ).toEqual([])
  })
})
