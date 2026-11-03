import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

// Dos proyectos con entornos distintos, en vez de una única configuración
// (techdebt #68): "integracion" son los tests ya existentes (tests/rpc,
// tests/api...), que hablan por red con Supabase local real y por eso
// necesitan `environment: 'node'`; "componentes" son los tests funcionales
// de componentes React nuevos, que necesitan DOM (jsdom) y mockean el
// cliente de Supabase en vez de hablar con uno real. Un config raíz que
// declara `projects` se convierte en un contenedor — no ejecuta tests por sí
// mismo, cada entrada de `projects` es autónoma (necesita su propio
// `resolve`, techdebt #184 — resolución nativa de `paths` de tsconfig.json,
// sin el plugin `vite-tsconfig-paths`).
// Bugfix #889: toda la suite corre en UTC, como los procesos de Vercel. Así
// un formateo de servidor sin `timeZone` falla aquí en vez de en Producción.
// Se fija al cargar la config, antes de que arranquen los workers.
process.env.TZ = 'UTC'

// Techdebt #1043: `lib/db/pool.ts`, `lib/supabaseAdmin.ts` y los módulos con
// secretos importan `server-only`, que fuera del entorno `react-server` de
// Next lanza al importarse. Los tests son código de servidor: se resuelve a
// su módulo vacío, como hace Next en los componentes de servidor.
const serverOnlyVacio = fileURLToPath(new URL('./node_modules/server-only/empty.js', import.meta.url))
const resolve = { tsconfigPaths: true, alias: { 'server-only': serverOnlyVacio } }

export default defineConfig({
  test: {
    projects: [
      {
        resolve,
        test: {
          name: 'integracion',
          environment: 'node',
          include: ['tests/**/*.test.ts'],
          // Los tests hablan por red con Supabase local; 5s por defecto se
          // queda corto (base original: 15000). bugfix #264: el timeout
          // intermitente en generarSesiones.test.ts era contención real —
          // con `isolate: true` (default), cada archivo que importa
          // lib/db/pool.ts crea su propio Pool, y con hasta 8 hilos en
          // paralelo (uno por CPU) eso multiplicaba conexiones contra el
          // Postgres local (sin pooler en local) hasta acercarse a
          // max_connections.
          testTimeout: 20000,
          // `maxWorkers: 1` (antes 3, issue #385): varios ficheros de
          // tests/lib/*.test.ts leen un agregado GLOBAL sin filtrar por
          // equipo (ej. obtenerResumenSemanal, obtenerEquiposActivos,
          // obtenerProximosPartidos — ver sus propios comentarios) en dos
          // instantes distintos ("antes"/"después") y comparan la
          // diferencia exacta. Con más de un worker, otro fichero
          // ejecutándose en paralelo puede crear o borrar en ese hueco un
          // horario/equipo que también cuenta para ese mismo agregado (p.
          // ej. cualquier horario recurrente de lunes, sin límite temporal
          // superior, afecta a CUALQUIER semana que se consulte, no solo a
          // "la semana actual") y el delta deja de cuadrar en cualquier
          // dirección — visto repetidas veces en CI pese a intentos previos
          // de aislar la fecha de prueba (PR de la issue #383, y de nuevo
          // en la #385). Con un solo worker, los ficheros de test
          // nunca se solapan y esta clase de fallo deja de ser posible, no
          // solo menos probable — el coste medido es +57s (77s → 135s) en
          // la suite completa de "integracion", que se acepta a cambio de
          // no volver a investigar el mismo fallo intermitente. Si en el
          // futuro se necesita paralelismo de nuevo, la alternativa real es
          // aislamiento transaccional por test (rollback automático), no
          // otro ajuste puntual de fecha/delta en un test concreto.
          maxWorkers: 1,
          // Vitest 5 exige `sequence.groupOrder` distinto entre proyectos
          // si tienen `maxWorkers` distinto (si no, error "different
          // maxWorkers but same groupOrder"). Efecto colateral que además
          // ayuda: al tener orden distinto, "integracion" y "componentes"
          // ya no compiten por CPU a la vez (ver comentario en
          // "componentes" sobre por qué esa contención también le afectaba
          // a él sin tocar red).
          //
          // No se toca `pool` aquí (techdebt #270): ese cambio apunta al
          // coste de recrear jsdom por archivo en "componentes", y este
          // proyecto habla con Supabase local por red — `vmThreads` en un
          // proyecto que abre Pools de pg por archivo es una variable sin
          // evaluar y no vale la pena mezclarla con la ganancia de
          // "componentes", que es independiente.
          sequence: { groupOrder: 0 },
          globalSetup: ['tests/setup/globalSetup.ts'],
          setupFiles: ['tests/setup/mockNextHeaders.ts', 'tests/setup/mockNextCache.ts', 'tests/setup/sinRedContrasenasFiltradas.ts'],
        },
      },
      {
        resolve,
        test: {
          name: 'componentes',
          environment: 'jsdom',
          include: ['tests/components/**/*.test.tsx'],
          setupFiles: ['tests/components/setup/setupTests.ts'],
          // bugfix #264: timeouts intermitentes con el default de 5000ms,
          // no por ningún bug de estos componentes (revisados a fondo, sin
          // condición de carrera real) sino porque `npm run test` corría
          // este proyecto a la vez que "integracion" — cuando ese otro
          // proyecto saturaba las 8 CPUs con hilos hablando con Supabase
          // local (ver maxWorkers de "integracion"), este proyecto (puro
          // CPU: render de React + jsdom, sin red) se quedaba sin CPU el
          // tiempo suficiente para superar el timeout. Con groupOrder más
          // alto que "integracion" (más abajo), ahora corre después en vez
          // de a la vez, así que ya no compiten por CPU; este valor queda
          // como colchón adicional.
          testTimeout: 10000,
          sequence: { groupOrder: 1 },
          // techdebt #270: jsdom se recreaba una vez por archivo (62
          // archivos, 44% del tiempo de este proyecto según el aviso de
          // Vitest). `vmThreads` crea jsdom una vez por worker en vez de
          // una vez por archivo, manteniendo el aislamiento por archivo
          // (a diferencia de `isolate: false`, que además comparte el
          // registro de módulos y se descartó por el riesgo de
          // contaminación entre archivos — ver la issue). setupTests.ts no
          // guarda estado a nivel de módulo (solo hooks per-test), así que
          // no hay nada que ese registro compartido pudiera filtrar de
          // todos modos, pero se mantiene `vmThreads` en vez de
          // `isolate: false` por ser la opción más conservadora del aviso.
          pool: 'vmThreads',
        },
      },
    ],
  },
})