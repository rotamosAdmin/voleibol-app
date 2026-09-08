import { createHash } from 'node:crypto'

// Hash rápido (no derivación lenta tipo scrypt) para tokens aleatorios de
// alta entropía (sesión, recuperación, invitación) — a diferencia de una
// contraseña (lib/auth/contrasena.ts), aquí no hay que defenderse de fuerza
// bruta sobre el propio valor, solo evitar guardar el token en claro en la
// base de datos. Compartido por lib/auth/sesion.ts y lib/auth/tokens.ts (y,
// desde la sub-issue 120.2, por proxy.ts) para no duplicar la consulta ni el
// hash.
export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}
