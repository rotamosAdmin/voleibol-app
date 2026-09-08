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
};

export default nextConfig;
