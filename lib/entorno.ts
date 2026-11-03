// Validación de las variables de entorno al arrancar el servidor (techdebt
// #902). Antes cada módulo leía `process.env.X` cuando lo necesitaba, así que
// una variable que faltase en el hosting solo se notaba cuando un usuario
// llegaba a esa función (p. ej. la primera recuperación de contraseña sin
// SMTP). `instrumentation.ts` llama a `validarEntorno()` una vez al arrancar.

/** Sin ellas la app no funciona: el arranque en Producción falla. */
export const VARIABLES_OBLIGATORIAS = [
  'DATABASE_URL_APP',
  'NEXT_PUBLIC_SUPABASE_URL',
  'SUPABASE_SERVICE_ROLE_KEY',
  'SMTP_HOST',
  'SMTP_PORT',
  'SMTP_USER',
  'SMTP_PASSWORD',
  'SMTP_FROM',
  'CRON_SECRET',
  // Origen de los enlaces de los emails y del login con Google
  // (`origenActual()`, lib/origenPeticion.ts).
  'APP_URL',
  // Clave del cifrado de los secretos de la verificación en dos pasos
  // (lib/auth/cifradoTotp.ts): sin ella, los roles de gestión no podrían
  // activarla ni entrar.
  'TOTP_CLAVE_CIFRADO',
] as const

/** Funcionalidad opcional: si faltan, el arranque sigue y se avisa. */
export const VARIABLES_OPCIONALES = ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'] as const

type Entorno = Record<string, string | undefined>

function faltan(nombres: readonly string[], env: Entorno): string[] {
  return nombres.filter((nombre) => !env[nombre]?.trim())
}

export function validarEntorno(env: Entorno = process.env): void {
  const opcionales = faltan(VARIABLES_OPCIONALES, env)
  if (opcionales.length > 0) {
    console.warn(
      `Variables de entorno opcionales sin definir: ${opcionales.join(', ')} (el acceso con Google no funcionará).`
    )
  }

  const obligatorias = faltan(VARIABLES_OBLIGATORIAS, env)
  if (obligatorias.length > 0) {
    throw new Error(
      `Faltan variables de entorno obligatorias: ${obligatorias.join(', ')}. Defínelas en el hosting antes de arrancar (docs/ARCHITECTURE.md, «Variables de entorno»).`
    )
  }
}
