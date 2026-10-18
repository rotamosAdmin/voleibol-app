'use client'

import Modal from '@/components/ui/Modal'
import PrimaryButton from '@/components/ui/PrimaryButton'
import ContrasenaTemporalGenerada from './ContrasenaTemporalGenerada'

/** Lo que el formulario de alta le entrega al modal de fin de alta. */
export type AltaCompletada = {
  /** Nombre de la persona dada de alta. */
  nombre: string
  /** Usuario de la cuenta; `null` si no se ha creado cuenta. */
  username: string | null
  /** Email al que se ha enviado la invitación; `null` si no lo hay. */
  email: string | null
  /** Contraseña temporal (cuenta sin email); se muestra una sola vez. */
  contrasenaTemporal: string | null
  /** Texto propio cuando no es un alta nueva (p. ej. «ya es también deportista»). */
  mensaje?: string
}

/**
 * Fin de un alta de persona (feature #851 · seguimiento): sustituye al
 * formulario, que antes se quedaba abierto. Dice que el alta ha ido bien y,
 * si se creó cuenta, el usuario y/o el email y, sin email, la contraseña
 * temporal (una sola vez, con «Copiar»). Sin cuenta —como un menor de 14—
 * solo confirma el alta.
 */
export default function ModalAltaCompletada({ alta, onCerrar }: { alta: AltaCompletada; onCerrar: () => void }) {
  const conCuenta = alta.username !== null

  return (
    <Modal titulo="Alta completada" onCerrar={onCerrar} conCerrar>
      <div className="flex flex-col gap-4">
        <p className="text-sm font-body text-ink">
          {alta.mensaje ?? (
            <>
              <span className="font-medium">{alta.nombre}</span> se ha dado de alta correctamente
              {conCuenta ? '.' : ', sin cuenta de acceso.'}
            </>
          )}
        </p>

        {conCuenta && (
          <dl className="flex flex-col gap-2 rounded-lg border border-line bg-marfil px-3 py-2 text-sm font-body">
            <div className="flex flex-wrap gap-x-2">
              <dt className="text-text-secondary">Usuario:</dt>
              <dd className="font-medium text-ink">{alta.username}</dd>
            </div>
            {alta.email && (
              <div className="flex flex-wrap gap-x-2">
                <dt className="text-text-secondary">Email:</dt>
                <dd className="font-medium text-ink">{alta.email}</dd>
              </div>
            )}
          </dl>
        )}

        {conCuenta && alta.email && (
          <p className="text-sm font-body text-text-secondary">
            Se le ha enviado una invitación a ese email para que cree su contraseña.
          </p>
        )}

        {alta.contrasenaTemporal ? (
          <>
            <p className="text-sm font-body text-text-secondary">
              Contraseña temporal. Hazla llegar por otro medio: tendrá que cambiarla en su primer inicio de sesión.
            </p>
            <ContrasenaTemporalGenerada contrasena={alta.contrasenaTemporal}>
              <PrimaryButton type="button" onClick={onCerrar}>
                Cerrar
              </PrimaryButton>
            </ContrasenaTemporalGenerada>
          </>
        ) : (
          <div className="flex justify-end">
            <PrimaryButton type="button" onClick={onCerrar}>
              Cerrar
            </PrimaryButton>
          </div>
        )}
      </div>
    </Modal>
  )
}
