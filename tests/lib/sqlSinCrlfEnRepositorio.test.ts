import { describe, it, expect } from 'vitest'
import { execFileSync } from 'node:child_process'

// `.gitattributes` fija `*.sql text eol=lf`, pero un `.sql` que entra en el
// índice con CRLF se queda así: su copia de trabajo, ya en LF, aparece
// modificada para siempre en `git status` y tapa los cambios reales. Le pasó
// a `docs/schema.sql` con el volcado de una base local sembrada con CRLF
// (docs/CI.md §«Saltos de línea en las migraciones»), y la comprobación del
// esquema en CI no lo ve porque normaliza los saltos de línea. Este test mira
// el índice, no la copia de trabajo: un volcado local con CRLF que Git va a
// normalizar al añadirlo no lo hace fallar.

function sqlConCrlfEnIndice(): string[] {
  const salida = execFileSync('git', ['ls-files', '--eol', '--', '*.sql'], { encoding: 'utf8' })
  return salida
    .split('\n')
    .filter((linea) => /^i\/(crlf|mixed)\b/.test(linea))
    .map((linea) => linea.split('\t')[1])
}

describe('ficheros .sql del repositorio sin CRLF', () => {
  it('ningún .sql está en el índice con CRLF (arreglo: git add --renormalize <fichero>)', () => {
    expect(sqlConCrlfEnIndice()).toEqual([])
  })
})
