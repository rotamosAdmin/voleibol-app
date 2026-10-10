'use client'

import { useState } from 'react'
import { Download, Info } from 'lucide-react'
import SecondaryButton from '@/components/ui/SecondaryButton'
import { exportarConfiguracionClub } from './actions'

/**
 * "Exportar configuración" de Ajustes › Identidad (feature #677 · mockup
 * `public/Mocks/adjustments/Identidad_Desktop.png`, franja sobre "Guardar
 * cambios"). Descarga el JSON de lib/configuracionPortable.ts con los
 * valores guardados de Identidad, Apariencia y General: si hay cambios
 * pendientes en la pestaña, se avisa de que no van incluidos.
 */
export default function BloqueExportarConfiguracion({ hayCambios }: { hayCambios: boolean }) {
  const [exportando, setExportando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function exportar() {
    if (exportando) return
    setExportando(true)
    setError(null)
    try {
      const resultado = await exportarConfiguracionClub()
      if (!resultado.ok) {
        setError(resultado.error)
        return
      }
      const url = URL.createObjectURL(new Blob([resultado.contenido], { type: 'application/json' }))
      const enlace = document.createElement('a')
      enlace.href = url
      enlace.download = resultado.nombreArchivo
      enlace.click()
      URL.revokeObjectURL(url)
    } catch {
      setError('No se ha podido exportar la configuración. Comprueba la conexión e inténtalo de nuevo.')
    } finally {
      setExportando(false)
    }
  }

  return (
    <div className="mt-8 flex flex-col gap-2 border-t border-line pt-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <p className="flex flex-1 items-center gap-2 rounded-lg bg-club/5 px-3 py-2 text-sm font-body text-text-secondary">
          <Info size={16} strokeWidth={1.75} className="shrink-0" aria-hidden="true" />
          {hayCambios
            ? 'Se exporta la configuración guardada: los cambios sin guardar no se incluyen.'
            : 'Exporta la identidad, la apariencia y los ajustes generales del club para configurar otra instalación.'}
        </p>
        <SecondaryButton
          type="button"
          onClick={exportar}
          disabled={exportando}
          className="inline-flex shrink-0 items-center justify-center gap-2 text-sm"
        >
          <Download size={16} aria-hidden="true" />
          {exportando ? 'Exportando…' : 'Exportar configuración'}
        </SecondaryButton>
      </div>
      {error && (
        <p role="alert" className="text-sm font-body text-danger">
          {error}
        </p>
      )}
    </div>
  )
}
