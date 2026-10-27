import nodemailer from 'nodemailer'

// Configuración SMTP compartida por todo email saliente del sistema
// (lib/notificarIncidencia.ts, lib/auth/recuperacion.ts,
// lib/auth/invitacion.ts) para no duplicarla.
//
// Techdebt #586: el proveedor sale de variables de entorno, no del código
// (antes, smtp.gmail.com con un Gmail personal sin DPA). Hoy es Brevo
// (smtp-relay.brevo.com, UE, DPA en sus condiciones) — ver
// compliance/05-proveedores-subencargados.md. Si falta alguna variable se
// falla con un error claro, en vez de que nodemailer intente localhost.
function variableObligatoria(nombre: string): string {
  const valor = process.env[nombre]
  if (!valor) throw new Error(`Falta la variable de entorno ${nombre} (envío de email)`)
  return valor
}

export function crearTransportador() {
  return nodemailer.createTransport({
    host: variableObligatoria('SMTP_HOST'),
    port: Number(variableObligatoria('SMTP_PORT')),
    secure: false,
    // STARTTLS obligatorio: sin él, nodemailer seguiría en claro si un
    // intermediario quita el anuncio de STARTTLS del servidor, y enviaría
    // la contraseña de SMTP y los enlaces de invitación y restablecimiento.
    requireTLS: true,
    auth: {
      user: variableObligatoria('SMTP_USER'),
      pass: variableObligatoria('SMTP_PASSWORD'),
    },
  })
}

// Cabecera `from` de todo email saliente. Con un proveedor SMTP real, el
// usuario de acceso (SMTP_USER) no es la dirección remitente: SMTP_FROM es
// la dirección verificada en el proveedor. El nombre visible es solo el del
// club (feature #733: antes "Gestión {club}"); Rotamos va en el pie
// (plantilla.ts). Va como objeto, no como texto con comillas: nodemailer
// escapa el nombre, y un club llamado con `"` o `<` no rompe la cabecera.
export function remitente(nombreClub: string): { name: string; address: string } {
  return { name: nombreClub, address: variableObligatoria('SMTP_FROM') }
}
