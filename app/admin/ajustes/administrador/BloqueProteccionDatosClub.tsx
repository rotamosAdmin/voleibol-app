'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Info, Pencil } from 'lucide-react'
import Modal from '@/components/ui/Modal'
import FormField from '@/components/ui/FormField'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import { LONGITUD_MAXIMA_EMAIL_PROTECCION_DATOS } from '@/lib/compliance/validarEmailProteccionDatos'
import { guardarEmailProteccionDatos } from './actions'

type Props = { email: string | null }

/**
 * Email de protección de datos del club (feature #879): el contacto que
 * muestra la política de privacidad. Se edita en un `Modal`, no inline (mismo
 * patrón que `ModalDatosClub`), y guardar publica una versión nueva de la
 * política, por lo que el modal avisa de que todos tendrán que volver a leerla.
 */
export default function BloqueProteccionDatosClub({ email }: Props) {
  const router = useRouter()
  const [editando, setEditando] = useState(false)
  const [valor, setValor] = useState('')
  const [errorCampo, setErrorCampo] = useState<string | undefined>()
  const [error, setError] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)

  function abrir() {
    setValor(email ?? '')
    setErrorCampo(undefined)
    setError(null)
    setEditando(true)
  }

  async function guardar(evento: React.FormEvent) {
    evento.preventDefault()
    setGuardando(true)
    setErrorCampo(undefined)
    setError(null)
    const resultado = await guardarEmailProteccionDatos(valor)
    setGuardando(false)
    if (!resultado.ok) {
      setErrorCampo(resultado.errorEmail)
      setError(resultado.errorEmail ? null : resultado.error)
      return
    }
    setEditando(false)
    router.refresh()
  }

  return (
    <div className="mt-6 border-t border-line pt-6">
      <h3 className="font-display text-base font-bold uppercase tracking-wide text-ink">Protección de datos</h3>
      <p className="mt-1 text-sm font-body text-text-secondary">
        Contacto para ejercer los derechos sobre los datos personales. Aparece en la política de privacidad.
      </p>
      <div className="mt-4 flex items-center gap-2 rounded-lg border border-line px-3 py-2">
        <span className="min-w-0 flex-1 truncate text-sm font-body text-ink">{email ?? 'Sin configurar'}</span>
        <button
          type="button"
          onClick={abrir}
          className="rounded-lg p-1.5 text-text-secondary hover:bg-marfil hover:text-ink"
          aria-label="Editar email de protección de datos"
          title="Editar email de protección de datos"
        >
          <Pencil size={16} />
        </button>
      </div>

      {editando && (
        <Modal titulo="Email de protección de datos" onCerrar={() => setEditando(false)} ancho="md" conCerrar>
          <form onSubmit={guardar} noValidate className="flex flex-col gap-4">
            <FormField label="Email *" htmlFor="email-proteccion-datos" error={errorCampo}>
              <input
                id="email-proteccion-datos"
                type="email"
                value={valor}
                maxLength={LONGITUD_MAXIMA_EMAIL_PROTECCION_DATOS}
                required
                autoComplete="off"
                aria-invalid={!!errorCampo}
                onChange={(e) => {
                  setValor(e.target.value)
                  setErrorCampo(undefined)
                }}
                className={`h-11 w-full rounded-lg border bg-surface px-3 text-sm font-body text-ink focus:border-club focus:outline-none ${
                  errorCampo ? 'border-danger' : 'border-line'
                }`}
              />
            </FormField>
            <p className="flex items-start gap-2 rounded-lg bg-competicion/15 px-3 py-2 text-sm font-body text-ink">
              <Info size={16} strokeWidth={1.75} className="mt-0.5 shrink-0" aria-hidden="true" />
              Al guardar se publica una versión nueva de la política de privacidad y todas las personas tendrán que
              volver a leerla.
            </p>
            {error && (
              <p role="alert" className="text-sm font-body text-danger">
                {error}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <SecondaryButton type="button" onClick={() => setEditando(false)}>
                Cancelar
              </SecondaryButton>
              <PrimaryButton type="submit" disabled={guardando}>
                {guardando ? 'Guardando…' : 'Guardar'}
              </PrimaryButton>
            </div>
          </form>
        </Modal>
      )}
    </div>
  )
}
