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
export default defineConfig({
  test: {
    projects: [
      {
        resolve: { tsconfigPaths: true },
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
          // max_connections. maxWorkers más abajo ataca la causa; este
          // valor queda como colchón adicional, no como el fix principal.
          testTimeout: 20000,
          maxWorkers: 3,
          // Vitest 5 exige `sequence.groupOrder` distinto entre proyectos
          // si tienen `maxWorkers` distinto (si no, error "different
          // maxWorkers but same groupOrder"). Efecto colateral que además
          // ayuda: al tener orden distinto, "integracion" y "componentes"
          // ya no compiten por CPU a la vez (ver comentario en
          // "componentes" sobre por qué esa contención también le afectaba
          // a él sin tocar red).
          sequence: { groupOrder: 0 },
          globalSetup: ['tests/setup/globalSetup.ts'],
          setupFiles: ['tests/setup/mockNextHeaders.ts'],
        },
      },
      {
        resolve: { tsconfigPaths: true },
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
        },
      },
    ],
  },
})