import { defineConfig } from 'vitest/config'
import tsconfigPaths from 'vite-tsconfig-paths'

export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    testTimeout: 15000, // los tests hablan por red con Supabase local; 5s por defecto se queda corto,
	globalSetup: ['tests/setup/globalSetup.ts'],
	setupFiles: ['tests/setup/mockNextHeaders.ts']
  },
})