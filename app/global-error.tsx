'use client'

import PantallaError from '@/components/ui/PantallaError'
import './globals.css'

// Reemplaza al layout raíz cuando es este el que falla (p. ej. la base no
// responde al leer el club), así que lleva su propio `<html>` y `<body>`,
// sin paleta del club ni fuentes (techdebt #900).
export default function ErrorGlobal({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <html lang="es">
      <body className="antialiased">
        <PantallaError error={error} onReintentar={retry} />
      </body>
    </html>
  )
}
