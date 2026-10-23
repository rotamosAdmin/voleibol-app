import { restosDeLigasDePrueba, borrarLigasDePrueba } from '../../tests/setup/limpiezaDatosPrueba'

// Bugfix #948: borra de la base LOCAL (la de `.env.test`, la misma que usa
// Vitest) las ligas de prueba que dejó una ejecución de tests cortada.
// Sin `--borrar` solo lista lo que borraría. Ver docs/TESTING.md
// §«Restos de ejecuciones cortadas».

async function main() {
  const borrar = process.argv.includes('--borrar')
  const restos = await restosDeLigasDePrueba()
  if (restos.length === 0) {
    console.log('No hay ligas de prueba en la base local.')
    return
  }
  for (const r of restos) console.log(`${r.id}  ${r.code}  ${r.creada_en}  ediciones: ${r.ediciones}`)
  if (!borrar) {
    console.log(`\n${restos.length} liga(s) de prueba. Para borrarlas: npm run limpiar:restos-prueba -- --borrar`)
    return
  }
  await borrarLigasDePrueba(restos.map((r) => r.id))
  console.log(`\nBorradas ${restos.length} liga(s) de prueba con sus ediciones.`)
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error)
    process.exit(1)
  })
