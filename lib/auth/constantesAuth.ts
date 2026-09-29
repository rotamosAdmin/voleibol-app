// Constantes de auth sin dependencias de Node (a diferencia de
// lib/auth/contrasena.ts, que usa node:crypto) — importable también desde
// componentes cliente, p. ej. SelectorMetodoAutenticacion.tsx (issue #502).

export type MetodoAutenticacion = 'email' | 'usuario' | 'ambos'

/**
 * Contraseña inicial fija para una cuenta dada de alta solo con usuario
 * (sin email) — no hay a quién enviar un enlace de invitación, así que se
 * crea ya con esta contraseña y `debe_cambiar_contrasena = true` (proxy.ts
 * bloquea cualquier pantalla hasta que la cambie por una propia).
 */
export const CONTRASENA_INICIAL_POR_DEFECTO = 'PASSWORD'
