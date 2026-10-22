export type ResultadoNotificacion =
  | { ok: true; aviso?: string }
  | { ok: false; status: number; error: string }

// Issue #92: con 2+ destinatarios ninguna dirección debe quedar visible para
// los demás — todas van en CCO y "Para" queda vacío (correo válido, mismo
// comportamiento que permite Gmail al enviar solo con copia oculta). Con 1
// solo destinatario se mantiene el comportamiento anterior (va en "Para").
export function destinatariosParaEnvio(direcciones: string[]): { to?: string; bcc?: string } {
  if (direcciones.length <= 1) {
    return { to: direcciones[0] }
  }
  return { bcc: direcciones.join(',') }
}
