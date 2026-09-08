import nodemailer from 'nodemailer'

// Configuración SMTP compartida por todo email saliente del sistema
// (lib/notificarIncidencia.ts, lib/auth/recuperacion.ts) para no duplicarla.
export function crearTransportador() {
  return nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 587,
    secure: false,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASSWORD,
    },
  })
}
