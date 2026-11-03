'use client'

import { useState } from 'react'
import { LogOut } from 'lucide-react'
import ModalConfirmacion from '@/components/ui/ModalConfirmacion'
import SecondaryButton from '@/components/ui/SecondaryButton'
import { cerrarOtrasSesionesCuentaPropia } from '@/lib/actions/cuentaPropia'

function textoCerradas(cerradas: number): string {
  if (cerradas === 0) return 'No tenías sesiones abiertas en otros dispositivos.'
  if (cerradas === 1) return 'Se ha cerrado 1 sesión en otros dispositivos.'
  return `Se han cerrado ${cerradas} sesiones en otros dispositivos.`
}

/**
 * «Cerrar las demás sesiones» de Mi cuenta (feature #1057): con confirmación,
 * cierra la sesión de la cuenta en todos los demás dispositivos sin cambiar
 * la contraseña. No lista las sesiones (no se guardan dispositivo ni IP, ver
 * `docs/DECISIONES.md`): solo dice cuántas ha cerrado. Para cualquier cuenta,
 * con o sin contraseña.
 */
export default function CerrarOtrasSesionesCuenta({ className = '' }: { className?: string }) {
  const [modalAbierto, setModalAbierto] = useState(false)
  const [aviso, setAviso] = useState<string | null>(null)

  async function cerrar() {
    const resultado = await cerrarOtrasSesionesCuentaPropia()
    if (!resultado.ok) return { error: resultado.error }
    setModalAbierto(false)
    setAviso(textoCerradas(resultado.cerradas))
  }

  return (
    <div className={`flex flex-col items-start gap-2 ${className}`}>
      <h3 className="text-sm font-semibold font-body text-ink">Sesiones en otros dispositivos</h3>
      <p className="text-sm font-body text-text-secondary">
        Cierra tu sesión en el resto de dispositivos, por ejemplo si has perdido el móvil o has entrado desde un ordenador compartido. Esta sesión sigue abierta.
      </p>
      <SecondaryButton
        type="button"
        onClick={() => {
          setAviso(null)
          setModalAbierto(true)
        }}
        className="mt-2 inline-flex items-center gap-2 text-sm"
      >
        <LogOut size={16} aria-hidden="true" />
        Cerrar las demás sesiones
      </SecondaryButton>
      {aviso && (
        <p role="status" className="text-sm font-body text-success">
          {aviso}
        </p>
      )}

      {modalAbierto && (
        <ModalConfirmacion
          titulo="Cerrar las demás sesiones"
          mensaje="Se cerrará tu sesión en todos los demás dispositivos: en ellos tendrás que volver a iniciar sesión. Esta sesión sigue abierta."
          accion="Cerrar sesiones"
          tono="club"
          onConfirmar={cerrar}
          onCerrar={() => setModalAbierto(false)}
        />
      )}
    </div>
  )
}
