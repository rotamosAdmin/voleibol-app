const VISIBLES = 4

/**
 * DNI enmascarado (feature #581, épica #572 · Compliance RGPD): se muestra
 * así a todos los roles, incluso a los autorizados; completo solo al editar
 * (`obtenerDniPersona`, app/admin/personas/actions.ts). Deja a la vista los
 * 4 últimos caracteres, suficientes para distinguir a dos personas sin
 * exponer el documento: `12345678A` → `•••••678A`.
 */
export function enmascararDni(dni: string | null): string | null {
  const limpio = dni?.trim()
  if (!limpio) return null
  if (limpio.length <= VISIBLES) return '•'.repeat(limpio.length)
  return '•'.repeat(limpio.length - VISIBLES) + limpio.slice(-VISIBLES)
}
