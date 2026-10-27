// Direcciones con forma «doble» que el analizador de nodemailer < 10.1.4
// entregaba a otro buzón (GHSA-8c8m-p3m8-cjg8, GHSA-m943-m63m-w62w,
// GHSA-85x2-q946-cp5h) y que ningún alta, importación ni cambio de email debe
// aceptar (techdebt #1037).
export const EMAILS_HOSTILES = [
  // Comentario anidado que termina antes de tiempo.
  'victima@club.es (uno (dos) intruso@otro.com)',
  'victima@club.es(a(b)c)@otro.com',
  // `;` dentro de comillas o de un comentario.
  '"victima@club.es;intruso@otro.com"@club.es',
  'victima@club.es (hola;intruso@otro.com)',
  // `>` en la parte local entrecomillada.
  '"victima>@otro.com"@club.es',
  '"a>b"@club.es',
  // Más de una dirección, nombre con dirección, saltos de línea.
  'uno@club.es,dos@otro.com',
  'Intruso <intruso@otro.com>',
  'uno@club.es\nBcc: intruso@otro.com',
  'uno@club.es\r\ndos@otro.com',
  // Sin forma de dirección.
  'a@b@club.es',
  '@club.es',
  'victima@',
  'victima@club',
  'victima@.club.es',
  'victima@club..es',
  'victima club@club.es',
]
