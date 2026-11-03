'use client'

import { useState } from 'react'
import { Copy } from 'lucide-react'
import SecondaryButton from '@/components/ui/SecondaryButton'

/**
 * Los códigos de recuperación recién generados (techdebt #1056): se enseñan
 * una sola vez, al activar la verificación en dos pasos o al pedir unos
 * nuevos. Con «Copiar» para guardarlos en un gestor de contraseñas.
 */
export default function CodigosRecuperacion({ codigos }: { codigos: string[] }) {
  const [copiados, setCopiados] = useState(false)

  async function copiar() {
    try {
      await navigator.clipboard.writeText(codigos.join('\n'))
      setCopiados(true)
    } catch {
      setCopiados(false)
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <h3 className="text-sm font-semibold font-body text-ink">Códigos de recuperación</h3>
      <p className="text-sm font-body text-text-secondary">
        Guárdalos en un sitio seguro: si pierdes el móvil, cada código te deja entrar una vez. No se volverán a mostrar.
      </p>
      <ul aria-label="Códigos de recuperación" className="grid grid-cols-2 gap-2 rounded-lg border border-line bg-marfil p-4">
        {codigos.map((codigo) => (
          <li key={codigo} className="font-body text-sm font-medium tabular-nums tracking-wider text-ink">
            {codigo}
          </li>
        ))}
      </ul>
      <SecondaryButton type="button" onClick={copiar} className="inline-flex w-fit items-center gap-2 text-sm">
        <Copy size={16} aria-hidden="true" />
        {copiados ? 'Copiados' : 'Copiar'}
      </SecondaryButton>
    </div>
  )
}
