// Solo para GitHub Actions (.github/workflows/tests.yml, techdebt #898): deja un
// volcado de `supabase db dump --schema public` en una forma comparable.
//
// Quita los objetos de `pgmigrations` (la tabla de control de node-pg-migrate:
// vive en `public`, pero es metadato de la herramienta, no esquema de la app —
// docs/CI.md, techdebt #414/#800) y colapsa las líneas en blanco repetidas.
// Se aplica a los dos lados de la comparación, así que no importa si
// docs/schema.sql ya la trae quitada a mano o no.
//
// Una sentencia se quita entera (hasta la línea que acaba en `;`) si empieza
// con CREATE/ALTER/GRANT/REVOKE y su primera línea nombra `pgmigrations`. Las
// menciones dentro del cuerpo de una función ($$ … $$) son código de la app y
// se dejan.
//
// Uso: node normalizarEsquema.mjs <entrada.sql> <salida.sql>

import { readFileSync, writeFileSync } from 'node:fs'

const [entrada, salida] = process.argv.slice(2)
if (!entrada || !salida) {
  console.error('Uso: node normalizarEsquema.mjs <entrada.sql> <salida.sql>')
  process.exit(2)
}

const INICIO_SENTENCIA = /^(CREATE|ALTER|GRANT|REVOKE|COMMENT ON)\b/
const lineas = readFileSync(entrada, 'utf8').replace(/\r\n/g, '\n').split('\n')

const resultado = []
let dentroDeCuerpo = false
let quitando = false

for (const linea of lineas) {
  if (quitando) {
    if (linea.trimEnd().endsWith(';')) quitando = false
    continue
  }
  if (!dentroDeCuerpo && INICIO_SENTENCIA.test(linea) && /\bpgmigrations/.test(linea)) {
    quitando = !linea.trimEnd().endsWith(';')
    continue
  }
  // Alterna al abrir y cerrar cada cuerpo $$ … $$ o $_$ … $_$ (un número impar
  // de delimitadores en la línea).
  if (((linea.match(/\$[A-Za-z_]*\$/g) ?? []).length % 2) === 1) dentroDeCuerpo = !dentroDeCuerpo
  resultado.push(linea.trimEnd())
}

const texto = resultado.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd() + '\n'
writeFileSync(salida, texto)
