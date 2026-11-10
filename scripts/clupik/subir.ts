/**
 * `npm run clupik:subir -- <club> <carpeta de la temporada> [--comprobar] [--sin-sincronizar]`
 * (feature #1063): sube al bucket `clupik` del club las páginas de Clupik que
 * la admin ha guardado desde el navegador y sincroniza las competiciones de
 * Clupik.
 *
 *   1. Recorre la carpeta local (`<categoría>[/<fase>[/<grupo>]]/*.html`: la
 *      carpeta con las páginas es la competición, con o sin fases y grupos) y
 *      comprueba cada una como la app (`planSubida.ts`). Si algo no vale,
 *      lo dice y no sube nada. Con `--comprobar` se queda aquí.
 *   2. Sube a `<temporada activa>/<carpeta de la competición>/` las dos
 *      páginas de cada grupo como `calendario.html` y `clasificacion.html`
 *      (Storage crea las carpetas que falten) y borra las demás páginas de
 *      esa carpeta, de semanas anteriores.
 *   3. Avisa de los grupos que aún no están en el catálogo o no tienen
 *      competición enlazada (eso se hace en la app).
 *   4. Salvo con `--sin-sincronizar`, sincroniza las competiciones de Clupik
 *      de las temporadas abiertas por el camino de sistema, como el cron de
 *      las 16:00, y muestra el resultado de cada una.
 *
 * Usa las variables de `.env.local.<club>` (`SUPABASE_SERVICE_ROLE_KEY`,
 * `DATABASE_URL_APP`): no hacen falta claves S3. Nunca pide nada a Clupik.
 */
import { existsSync, statSync } from 'node:fs'
import path from 'node:path'
import { cargarClub, describirClub, ejecutar, ErrorEntornoClub } from '../club/entornoClub'
import { usarNavegacionDeServidorDeNext } from '../club/nextEnScripts'
import { planificarSubida, type PlanSubida } from './planSubida'

const USO = 'Uso: npm run clupik:subir -- <club> <carpeta de la temporada> [--comprobar] [--sin-sincronizar]'
const CALENDARIO = 'calendario.html'
const CLASIFICACION = 'clasificacion.html'

function mostrarPlan(plan: PlanSubida): void {
  for (const g of plan.grupos) console.log(`  ✓ ${g.carpeta}: ${g.partidos} partidos, ${g.equipos} equipos`)
  for (const v of plan.vacias) console.log(`  · ${v}: sin páginas, se salta`)
  for (const p of plan.problemas) console.log(`  ✖ ${p}`)
}

ejecutar(async () => {
  const args = process.argv.slice(2)
  const opciones = new Set(args.filter((a) => a.startsWith('--')))
  const [nombre, carpeta] = args.filter((a) => !a.startsWith('--'))
  const desconocidas = [...opciones].filter((o) => o !== '--comprobar' && o !== '--sin-sincronizar')
  if (!carpeta || desconocidas.length > 0) throw new ErrorEntornoClub(USO)
  const dir = path.resolve(carpeta)
  if (!existsSync(dir) || !statSync(dir).isDirectory()) throw new ErrorEntornoClub(`No existe la carpeta ${dir}.`)

  const club = cargarClub(nombre, { requerirApp: true })
  if (!club.variables.SUPABASE_SERVICE_ROLE_KEY) throw new ErrorEntornoClub(`Falta SUPABASE_SERVICE_ROLE_KEY en ${path.basename(club.ruta)}.`)
  console.log(describirClub(club))

  console.log(`\nPáginas de ${dir}:`)
  const plan = planificarSubida(dir)
  mostrarPlan(plan)
  if (plan.problemas.length > 0) {
    console.log('\nNo se ha subido nada: corrige lo marcado con ✖ y vuelve a lanzarlo.')
    return 1
  }
  if (plan.grupos.length === 0) {
    console.log('\nNo hay ningún grupo con páginas que subir.')
    return 1
  }
  if (opciones.has('--comprobar')) return 0

  // Las variables del club antes de cargar nada que lea `process.env` (pool, Storage).
  Object.assign(process.env, club.variables)
  usarNavegacionDeServidorDeNext() // `sincronizarCompeticionesActivas` llega a `lib/auth/permisos.ts` (`redirect`)
  const { conTransaccionSistema } = await import('@/lib/db/conTransaccion')
  const { crearClienteSupabaseAdmin } = await import('@/lib/supabaseAdmin')
  const { BUCKET_CLUPIK } = await import('@/lib/competiciones/proveedores/almacenClupik')
  const { carpetaDeTemporada } = await import('@/lib/competiciones/proveedores/ClienteClupik')
  const { sincronizarCompeticionesActivas } = await import('@/lib/competiciones/sincronizarCompeticionesActivas')

  const { rows: temporadas } = await conTransaccionSistema((client) =>
    client.query<{ nombre: string }>('select nombre from temporadas where activa and not cerrada')
  )
  if (temporadas.length !== 1) throw new ErrorEntornoClub('El club no tiene una única temporada activa y abierta.')
  const temporada = carpetaDeTemporada(temporadas[0].nombre)

  console.log(`\nSubiendo a ${BUCKET_CLUPIK}/${temporada}/:`)
  const almacen = crearClienteSupabaseAdmin().storage.from(BUCKET_CLUPIK)
  for (const g of plan.grupos) {
    const destino = `${temporada}/${g.carpeta}`
    const { data: existentes, error: errorListado } = await almacen.list(destino)
    if (errorListado) throw new ErrorEntornoClub(`No se ha podido leer ${destino} en Storage: ${errorListado.message}`)
    for (const [nombreFichero, html] of [
      [CALENDARIO, g.calendario],
      [CLASIFICACION, g.clasificacion],
    ]) {
      const { error } = await almacen.upload(`${destino}/${nombreFichero}`, Buffer.from(html, 'utf-8'), {
        upsert: true,
        contentType: 'text/html; charset=utf-8',
      })
      if (error) throw new ErrorEntornoClub(`No se ha podido subir ${destino}/${nombreFichero}: ${error.message}`)
    }
    const viejas = (existentes ?? []).filter((f) => f.id !== null && /\.html?$/i.test(f.name) && f.name !== CALENDARIO && f.name !== CLASIFICACION)
    if (viejas.length > 0) await almacen.remove(viejas.map((f) => `${destino}/${f.name}`))
    console.log(`  ↑ ${g.carpeta}`)
  }

  const { rows: enlaces } = await conTransaccionSistema((client) =>
    client.query<{ external_id: string; en_catalogo: boolean; enlazada: boolean }>(
      `select g.external_id,
              exists(select 1 from catalogo_competiciones_proveedor cc where cc.proveedor_id = pc.id and cc.temporada_externa = $1 and cc.external_id = g.external_id) as en_catalogo,
              exists(select 1 from competiciones c where c.proveedor_id = pc.id and c.temporada_externa = $1 and c.external_id = g.external_id) as enlazada
         from unnest($2::text[]) as g(external_id)
         cross join proveedores_competicion pc
        where pc.adaptador = 'clupik' and pc.activo`,
      [temporada, plan.grupos.map((g) => g.carpeta)]
    )
  )
  const sinCatalogo = enlaces.filter((e) => !e.en_catalogo).map((e) => e.external_id)
  const sinEnlazar = enlaces.filter((e) => e.en_catalogo && !e.enlazada).map((e) => e.external_id)
  if (sinCatalogo.length > 0) console.log(`\nGrupos nuevos (en la app, «Actualizar catálogo» y enlázalos): ${sinCatalogo.join(', ')}`)
  if (sinEnlazar.length > 0) console.log(`\nGrupos sin competición enlazada: ${sinEnlazar.join(', ')}`)

  if (opciones.has('--sin-sincronizar')) return 0

  console.log('\nSincronizando las competiciones de Clupik:')
  const resultados = await sincronizarCompeticionesActivas('clupik')
  const ids = resultados.map((r) => r.competicionId)
  const { rows: nombres } = await conTransaccionSistema((client) =>
    client.query<{ id: string; nombre: string }>(
      `select c.id, eq.nombre || ' · ' || c.external_id as nombre from competiciones c join equipos eq on eq.id = c.equipo_id where c.id = any($1::uuid[])`,
      [ids]
    )
  )
  const nombreDe = new Map(nombres.map((n) => [n.id, n.nombre]))
  for (const { competicionId, resultado } of resultados) {
    console.log(resultado.ok ? `  ✓ ${nombreDe.get(competicionId)}` : `  ✖ ${nombreDe.get(competicionId)}: ${resultado.error}`)
  }
  if (resultados.length === 0) console.log('  (ninguna competición de Clupik enlazada)')
  return resultados.every((r) => r.resultado.ok) ? 0 : 1
})
