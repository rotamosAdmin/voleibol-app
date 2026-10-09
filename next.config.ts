import type { NextConfig } from "next";
import { version } from "./package.json";

const nextConfig: NextConfig = {
  // Bloque "Versión de la aplicación" de Ajustes › Identidad (feature #672):
  // se fijan al compilar, no al servir. Con `npm run dev`, la fecha es la del
  // arranque del servidor. Al desplegar en Vercel (issue #571) hay que subir
  // `version` en package.json en cada versión publicada.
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
    // La caché en disco de Turbopack para `npm run dev` (.next/dev, activa
    // por defecto en Next.js 16) se reutiliza entre arranques y, al
    // reutilizarla, las rutas dinámicas de /admin/temporadas/[id]/... devolvían
    // "Página no encontrada" con datos válidos (reportado durante la
    // feature #579): con la caché recién creada funcionaba, tras reiniciar
    // volvía el 404. Solo afecta a desarrollo; `next build` no cambia.
    turbopackFileSystemCacheForDev: false,
  },
};

export default nextConfig;
