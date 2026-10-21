'use client'

import PantallaError from '@/components/ui/PantallaError'

// Fallos fuera de un área (login, privacidad…) y de los layouts de área, que
// su propio `error.tsx` no cubre (techdebt #900).
export default function ErrorApp({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return <PantallaError error={error} onReintentar={retry} />
}
