'use client'

import PantallaError from '@/components/ui/PantallaError'

export default function ErrorArea({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return <PantallaError error={error} onReintentar={retry} />
}
