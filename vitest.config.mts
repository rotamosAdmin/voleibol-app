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
          testTimeout: 15000, // los tests hablan por red con Supabase local; 5s por defecto se queda corto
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
        },
      },
    ],
  },
})