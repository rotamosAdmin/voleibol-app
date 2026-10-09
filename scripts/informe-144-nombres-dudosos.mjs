// Feature #144: informe de las personas cuyo nombre partió la migración
// 1791533556086_144-nombre-apellidos-usuario de forma dudosa (segundo
// apellido = última palabra, primer apellido = penúltima, "de"/"del"/"de la"
// con el apellido que les sigue, el resto = nombre), para revisar solo esas
// a mano en vez de todas. Corregir el nombre o los apellidos desde la ficha
// recalcula el usuario (trigger `recalcular_username_nominal`).
//
// Solo lectura (un SELECT). Se ejecuta DESPUÉS de aplicar la migración:
//
//   node --env-file=.env.local scripts/informe-144-nombres-dudosos.mjs [salida.md]
//
// Usa DATABASE_URL — compruébalo antes: según .env.local puede ser local o
// Producción. Sin salida, escribe informe-144-nombres-dudosos.md.

import { writeFileSync } from 'node:fs'
import pg from 'pg'

const PARTICULAS = new Set(['de', 'del', 'la', 'las', 'los'])
// Palabras que suelen formar parte de un apellido o un nombre compuesto y
// que la regla de partición no contempla.
const CONECTORES_DUDOSOS = new Set(['y', 'e', 'i', 'san', 'santa', 'santo', 'da', 'das', 'do', 'dos', 'di', 'van', 'von', 'mac', 'mc'])

const salida = process.argv[2] ?? 'informe-144-nombres-dudosos.md'

function palabras(texto) {
  return (texto ?? '').trim().split(/\s+/).filter(Boolean)
}

function motivosDuda(p) {
  const motivos = []
  const todas = [...palabras(p.nombre_pila), ...palabras(p.primer_apellido), ...palabras(p.segundo_apellido)]

  if (!p.segundo_apellido) motivos.push('sin segundo apellido (el nombre completo tenía menos de tres palabras)')
  if (!p.primer_apellido) motivos.push('sin primer apellido')
  if (palabras(p.nombre_pila).length > 1) {
    motivos.push(
      `nombre de varias palabras ("${p.nombre_pila}"): correcto si es compuesto, pero puede que parte sea un apellido compuesto sin "de"`
    )
  }
  if (palabras(p.nombre_pila).some((w) => PARTICULAS.has(w.toLowerCase()))) {
    motivos.push('partícula dentro del nombre ("de", "del", "la"…): ¿nombre compuesto o apellido?')
  }
  const conectores = todas.filter((w) => CONECTORES_DUDOSOS.has(w.toLowerCase()))
  if (conectores.length > 0) motivos.push(`contiene ${conectores.map((w) => `"${w}"`).join(', ')} (posible apellido compuesto)`)
  for (const [etiqueta, valor] of [
    ['primer apellido', p.primer_apellido],
    ['segundo apellido', p.segundo_apellido],
  ]) {
    if (valor && /[^\p{L}\s'-]/u.test(valor)) motivos.push(`${etiqueta} con caracteres que no son letras ("${valor}")`)
    if (valor && valor.replace(/[^\p{L}]/gu, '').length > 0 && valor.replace(/[^\p{L}]/gu, '').length < 3) {
      motivos.push(`${etiqueta} muy corto ("${valor}")`)
    }
  }
  if (/[^\p{L}\s'-]/u.test(p.nombre_pila)) motivos.push(`nombre con caracteres que no son letras ("${p.nombre_pila}")`)
  return motivos
}

function celda(valor) {
  return (valor ?? '—').toString().replace(/\|/g, '\\|')
}

const client = new pg.Client({ connectionString: process.env.DATABASE_URL })
await client.connect()
let filas
try {
  ;({ rows: filas } = await client.query(
    `select p.nombre, p.nombre_pila, p.primer_apellido, p.segundo_apellido, u.username,
            array_to_string(array(select pr.rol from persona_roles pr where pr.persona_id = p.id order by pr.rol), ', ') as roles
       from personas p
       left join usuarios u on u.persona_id = p.id
      where p.suprimida_en is null
      order by p.nombre`
  ))
} finally {
  await client.end()
}

const dudosas = filas.map((p) => ({ ...p, motivos: motivosDuda(p) })).filter((p) => p.motivos.length > 0)
const conNumero = filas.filter((p) => p.username && /\d+$/.test(p.username))
const host = new URL(process.env.DATABASE_URL).hostname

const lineas = [
  '# Feature #144 · Nombres con partición dudosa',
  '',
  `Generado el ${new Date().toLocaleString('es-ES', { timeZone: 'Europe/Madrid' })} contra \`${host}\`.`,
  `Personas revisadas: ${filas.length} (sin contar las suprimidas). Dudosas: ${dudosas.length}.`,
  '',
  'Regla aplicada por la migración: segundo apellido = última palabra, primer apellido = penúltima,',
  '"de", "del" y "de la" (también "de las"/"de los") forman parte del apellido que les sigue y el resto es el nombre.',
  'Si alguna está mal, corrígela en Personas → ficha → Editar: el nombre de usuario se recalcula solo al guardar.',
  '',
  '## Particiones dudosas',
  '',
]
if (dudosas.length === 0) {
  lineas.push('Ninguna.')
} else {
  lineas.push('| Nombre completo | Nombre | Primer apellido | Segundo apellido | Usuario | Roles | Motivo |')
  lineas.push('|---|---|---|---|---|---|---|')
  for (const p of dudosas) {
    lineas.push(
      `| ${celda(p.nombre)} | ${celda(p.nombre_pila)} | ${celda(p.primer_apellido)} | ${celda(p.segundo_apellido)} | ${celda(p.username)} | ${celda(p.roles)} | ${celda(p.motivos.join('; '))} |`
    )
  }
}
lineas.push('', '## Usuarios con número (misma combinación que otra cuenta)', '')
if (conNumero.length === 0) {
  lineas.push('Ninguno.')
} else {
  lineas.push('Informativo: no son errores, pero si alguno se debe a una partición mal hecha, al corregirla puede quedarse sin número.', '')
  lineas.push('| Nombre completo | Usuario |')
  lineas.push('|---|---|')
  for (const p of conNumero) lineas.push(`| ${celda(p.nombre)} | ${celda(p.username)} |`)
}
lineas.push('')

writeFileSync(salida, lineas.join('\n'), 'utf8')
console.log(`Informe escrito en ${salida}: ${dudosas.length} dudosas de ${filas.length}.`)
