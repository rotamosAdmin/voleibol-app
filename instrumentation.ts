// Next.js llama a register() una vez al arrancar el servidor (techdebt #902).
// Solo valida en producción: en desarrollo y en los tests no hace falta tener
// todo configurado. La web pública estática (WEB_PUBLICA=1) no usa ninguna.
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return
  if (process.env.NODE_ENV !== 'production' || process.env.WEB_PUBLICA === '1') return

  const { validarEntorno } = await import('@/lib/entorno')
  validarEntorno()
}
