import type { NextConfig } from "next";

const nextConfig: NextConfig = {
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
