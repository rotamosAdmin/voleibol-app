'use client'

import { useState } from 'react'
import { KeyRound, ShieldOff } from 'lucide-react'
import SecondaryButton from '@/components/ui/SecondaryButton'
import StatusBadge from '@/components/ui/StatusBadge'
import type { EstadoSegundoFactor } from '@/lib/auth/segundoFactor'
import { desactivarSegundoFactorPropio, regenerarCodigosSegundoFactor } from '@/lib/actions/segundoFactor'
import AltaSegundoFactor from './AltaSegundoFactor'
import ModalCodigoSegundoFactor from './ModalCodigoSegundoFactor'

type Modal = 'codigos' | 'desactivar' | null

/**
 * «Verificación en dos pasos» de Mi cuenta (techdebt #1056): el estado, el
 * alta y, activada, códigos de recuperación nuevos o desactivarla (no si su
 * rol la tiene obligatoria). Las acciones recargan la pantalla (`refresh()`).
 */
export default function SegundoFactorCuenta({ estado, className = '' }: { estado: EstadoSegundoFactor; className?: string }) {
  const [modal, setModal] = useState<Modal>(null)
  // El alta enseña los códigos de recuperación aunque la recarga ya la dé por activada.
  const [enAlta, setEnAlta] = useState(false)

  return (
    <div className={`flex flex-col items-start gap-2 ${className}`}>
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-sm font-semibold font-body text-ink">Verificación en dos pasos</h3>
        <StatusBadge label={estado.activo ? 'Activada' : 'Desactivada'} tono={estado.activo ? 'exito' : 'neutral'} />
      </div>
      <p className="text-sm font-body text-text-secondary">
        {estado.obligatorio
          ? 'Tu cuenta gestiona datos del club: al entrar, además de la contraseña, te pedimos un código de la app de tu móvil.'
          : 'Además de la contraseña, al entrar te pediremos un código de la app de tu móvil.'}
      </p>

      {!estado.activo || enAlta ? (
        <div className="mt-2 w-full">
          <AltaSegundoFactor textoTerminar="Hecho" onEmpezado={() => setEnAlta(true)} onTerminado={() => setEnAlta(false)} />
        </div>
      ) : (
        <>
          <p className="text-sm font-body text-text-secondary">
            {estado.codigosRestantes === 1
              ? 'Te queda 1 código de recuperación.'
              : `Te quedan ${estado.codigosRestantes} códigos de recuperación.`}
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <SecondaryButton type="button" onClick={() => setModal('codigos')} className="inline-flex items-center gap-2 text-sm">
              <KeyRound size={16} aria-hidden="true" />
              Códigos nuevos
            </SecondaryButton>
            {!estado.obligatorio && (
              <SecondaryButton type="button" onClick={() => setModal('desactivar')} className="inline-flex items-center gap-2 text-sm">
                <ShieldOff size={16} aria-hidden="true" />
                Desactivar
              </SecondaryButton>
            )}
          </div>
        </>
      )}

      {modal === 'codigos' && (
        <ModalCodigoSegundoFactor
          titulo="Códigos de recuperación nuevos"
          descripcion="Escribe un código de la app para generar códigos nuevos. Los que tenías dejarán de valer."
          accion="Generar"
          tono="club"
          enviar={regenerarCodigosSegundoFactor}
          onCerrar={() => setModal(null)}
        />
      )}
      {modal === 'desactivar' && (
        <ModalCodigoSegundoFactor
          titulo="Desactivar la verificación en dos pasos"
          descripcion="Escribe un código de la app para desactivarla. Después podrás entrar solo con tu contraseña."
          accion="Desactivar"
          tono="peligro"
          enviar={desactivarSegundoFactorPropio}
          onCerrar={() => setModal(null)}
        />
      )}
    </div>
  )
}
