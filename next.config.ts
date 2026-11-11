import type { NextConfig } from "next";
import { version } from "./package.json";
import { CABECERAS_FIJAS, RUTAS_CON_TOKEN } from "./lib/cabecerasSeguridad";

const nextConfig: NextConfig = {
  // Versión y fecha de compilación que muestran Ajustes › Identidad y el pie
  // de las pantallas previas al login (lib/versionAplicacion.ts): se fijan al
  // compilar, no al servir (con `npm run dev`, la fecha es la del arranque).
  // `version` de package.json se sube en cada versión publicada
  // (docs/WORKFLOW.md §«Publicar una versión»).
  env: {
    APP_VERSION: version,
    APP_FECHA_COMPILACION: new Date().toISOString(),
  },
  logging: {
    // Next.js 16 activa esto por defecto: en `npm run dev` imprime en la
    // terminal cada llamada a una Server Action con sus argumentos
    // literales, sin ninguna ocultación — incluidas las contraseñas en
    // claro que reciben iniciarSesion()/restablecerContrasena()/
    // aceptarInvitacion() (issue #195). Solo afecta a desarrollo
    // (NODE_ENV === 'development'), nunca a `next start`.
    serverFunctions: false,
  },
  experimental: {
    agentUpgrade: "security",
    // La caché en disco de Turbopack para `npm run dev` (.next/dev, activa
    // por defecto en Next.js 16) se reutiliza entre arranques y, al
    // reutilizarla, las rutas dinámicas de /admin/temporadas/[id]/... devolvían
    // "Página no encontrada" con datos válidos (reportado durante la
    // feature #579): con la caché recién creada funcionaba, tras reiniciar
    // volvía el 404. Solo afecta a desarrollo; `next build` no cambia.
    turbopackFileSystemCacheForDev: false,
  },
  // La CA de Supabase se lee con `fs` al crear el pool (lib/db/conexionSegura.ts):
  // el trazado de ficheros no la ve sola y sin ella no hay conexión a Postgres.
  // `**` y no `/*`: este último no casa con `/` ni con el proxy.
  outputFileTracingIncludes: {
    "**": ["./certificados/supabase-ca.crt"],
  },
  // Los tipos se comprueban en CI (job «Tipos y compilación»: `tsc --noEmit`),
  // no en `next build`: repetirlos en el build de Vercel agotaba la memoria del
  // contenedor (bugfix #1052). Lo vigila tests/lib/tiposSoloEnCi.test.ts.
  typescript: { ignoreBuildErrors: true },
  // Sin `X-Powered-By: Next.js`: no se anuncia el framework.
  poweredByHeader: false,
  // Cabeceras de seguridad (techdebt #891, lib/cabecerasSeguridad.ts). La CSP
  // no va aquí: lleva un nonce por petición y la pone proxy.ts. Si una ruta
  // casa con varias reglas, gana la última: las de token van detrás.
  async headers() {
    return [
      { source: "/:path*", headers: CABECERAS_FIJAS },
      ...RUTAS_CON_TOKEN.map((ruta) => ({
        source: ruta,
        headers: [{ key: "Referrer-Policy", value: "no-referrer" }],
      })),
    ];
  },
};

/**
 * Web pública de partidos (feature #728, `npm run build:web-publica`):
 * exportación estática solo de las páginas `*.publica.tsx` (`app/[club]/`,
 * `app/layout.publica.tsx`), sin `proxy.ts`, API ni Server Actions — se
 * publica en GitHub Pages (`rotamos.github.io/<slug>/`). Carpeta y
 * `tsconfig` propios para no pisar los de la app (`next build` reescribe el
 * `tsconfig` que usa). `NEXT_PUBLIC_WEB_PUBLICA` cambia la URL de los
 * escudos a los ficheros descargados (`lib/competiciones/urlEscudo.ts`).
 */
const configWebPublica: NextConfig = {
  output: "export",
  distDir: ".next-web-publica",
  pageExtensions: ["publica.tsx"],
  trailingSlash: true,
  env: { NEXT_PUBLIC_WEB_PUBLICA: "1" },
  typescript: { tsconfigPath: "tsconfig.web-publica.json" },
};

export default process.env.WEB_PUBLICA === "1" ? configWebPublica : nextConfig;
