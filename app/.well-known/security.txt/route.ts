import { contenidoSecurityTxt } from '@/lib/securityTxt'

// Público y sin base de datos (techdebt #1043): contacto para avisar de
// vulnerabilidades. `Expires` se calcula en cada petición; un día de caché
// basta.
export function GET() {
  return new Response(contenidoSecurityTxt(), {
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=86400' },
  })
}
