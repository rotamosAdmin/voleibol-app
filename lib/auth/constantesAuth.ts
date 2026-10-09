// Constantes de auth sin dependencias de Node (a diferencia de
// lib/auth/contrasena.ts, que usa node:crypto) — importable también desde
// componentes cliente, p. ej. SelectorMetodoAutenticacion.tsx (issue #502).

export type MetodoAutenticacion = 'email' | 'usuario' | 'ambos'
