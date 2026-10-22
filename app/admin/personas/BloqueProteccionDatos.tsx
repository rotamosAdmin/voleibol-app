'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Download, FileLock, RotateCcw, Trash2, UserMinus } from 'lucide-react'
import InfoBlock, { InfoBlockCampo } from '@/components/ui/InfoBlock'
import Modal from '@/components/ui/Modal'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import StatusBadge from '@/components/ui/StatusBadge'
import { darDeBajaPersona, exportarDatosPersona, reactivarPersona, suprimirPersona } from './actions'

type Confirmacion = 'baja' | 'reactivar' | 'suprimir'

/**
 * Baja, supresión y exportación de los datos de una persona (feature #585,
 * compliance/09): bloque al final de la ficha, con cada acción confirmada
 * en un `Modal`. `puedeSuprimir` (permiso `suprimirPersonas`, solo admin)
 * muestra la supresión; la secretaria da de baja y exporta.
 *
 * En la ficha de familia hay un bloque por tutor (no tienen ficha propia):
 * `titulo` lleva su nombre y, tras suprimir, `volverTrasSuprimir = false`
 * se queda en la familia en vez de volver a la lista.
 */
export default function BloqueProteccionDatos({
  personaId,
  nombre,
  fechaBaja,
  puedeSuprimir,
  titulo = 'Protección de datos',
  volverTrasSuprimir = true,
}: {
  personaId: string
  nombre: string
  fechaBaja: string | null
  puedeSuprimir: boolean
  titulo?: string
  volverTrasSuprimir?: boolean
}) {
  const router = useRouter()
  const [confirmando, setConfirmando] = useState<Confirmacion | null>(null)
  const [procesando, setProcesando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [nombreEscrito, setNombreEscrito] = useState('')

  function abrir(confirmacion: Confirmacion) {
    setError(null)
    setNombreEscrito('')
    setConfirmando(confirmacion)
  }

  async function exportar() {
    setError(null)
    setProcesando(true)
    const resultado = await exportarDatosPersona(personaId)
    setProcesando(false)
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
  }

  async function confirmar() {
    if (!confirmando) return
    setProcesando(true)
    const accion = { baja: darDeBajaPersona, reactivar: reactivarPersona, suprimir: suprimirPersona }[confirmando]
    const resultado = await accion(personaId)
    setProcesando(false)
    if (!resultado.ok) {
      setError(resultado.error)
      return
    }
    const eraSupresion = confirmando === 'suprimir'
    setConfirmando(null)
    // Suprimida, la persona ya no tiene ficha (sin roles).
    if (eraSupresion && volverTrasSuprimir) router.push('/admin/personas')
    // refresh-cliente: baja, reactivación y supresión comparten salida (`router.push` al suprimir); sus acciones no recargan
    else router.refresh()
  }

  return (
    <>
      <InfoBlock icono={<FileLock size={18} aria-hidden="true" />} titulo={titulo} columnas={2}>
        <InfoBlockCampo icono={<FileLock size={16} aria-hidden="true" />} etiqueta="Situación">
          {fechaBaja ? (
            <StatusBadge label={`De baja desde el ${fechaBaja.split('-').reverse().join('/')}`} tono="neutral" />
          ) : (
            <StatusBadge label="De alta" tono="exito" />
          )}
        </InfoBlockCampo>
        <div className="flex flex-wrap items-start gap-2 md:col-span-2">
          <SecondaryButton type="button" onClick={exportar} disabled={procesando} className="flex items-center gap-2">
            <Download size={16} aria-hidden="true" />
            Exportar datos
          </SecondaryButton>
          {fechaBaja ? (
            <SecondaryButton type="button" onClick={() => abrir('reactivar')} disabled={procesando} className="flex items-center gap-2">
              <RotateCcw size={16} aria-hidden="true" />
              Reactivar
            </SecondaryButton>
          ) : (
            <SecondaryButton type="button" onClick={() => abrir('baja')} disabled={procesando} className="flex items-center gap-2">
              <UserMinus size={16} aria-hidden="true" />
              Dar de baja
            </SecondaryButton>
          )}
          {puedeSuprimir && (
            <SecondaryButton
              type="button"
              onClick={() => abrir('suprimir')}
              disabled={procesando}
              className="flex items-center gap-2"
            >
              <Trash2 size={16} className="text-danger" aria-hidden="true" />
              <span className="text-danger">Suprimir datos</span>
            </SecondaryButton>
          )}
        </div>
        {error && !confirmando && (
          <p role="alert" className="font-body text-sm text-danger md:col-span-2">
            {error}
          </p>
        )}
      </InfoBlock>

      {confirmando && (
        <Modal titulo={TITULOS[confirmando]} onCerrar={() => !procesando && setConfirmando(null)} ancho="md" conCerrar>
          <div className="flex flex-col gap-4 font-body text-sm text-ink">
            {confirmando === 'baja' && (
              <p>
                <strong>{nombre}</strong> dejará de tener acceso a la aplicación y saldrá de los equipos en los que sigue de alta.
                Sus datos se conservan como histórico y se suprimirán solos cuando venza el plazo de conservación (5 años).
              </p>
            )}
            {confirmando === 'reactivar' && (
              <p>
                <strong>{nombre}</strong> volverá a estar de alta y, si tiene cuenta, recuperará el acceso. Los equipos no se recuperan:
                dale de alta de nuevo desde cada equipo.
              </p>
            )}
            {confirmando === 'suprimir' && (
              <>
                <p>
                  Se borrarán su cuenta, su DNI, sus datos de contacto y sus vínculos familiares, y su nombre se sustituirá por
                  «Persona suprimida» y un código en el histórico de equipos y asistencias. <strong>No se puede deshacer.</strong>
                </p>
                <p className="text-text-secondary">
                  Una copia bloqueada se conserva fuera de la aplicación, solo a disposición de jueces, tribunales y la autoridad de
                  protección de datos, y se borra a los 5 años de la baja.
                </p>
                <label className="flex flex-col gap-1">
                  <span className="text-text-secondary">
                    Escribe <strong className="text-ink">{nombre}</strong> para confirmar
                  </span>
                  <input
                    type="text"
                    value={nombreEscrito}
                    onChange={(e) => setNombreEscrito(e.target.value)}
                    className="h-11 rounded-lg border border-line bg-surface px-3 text-ink"
                    aria-label="Nombre de la persona"
                  />
                </label>
              </>
            )}
            {error && (
              <p role="alert" className="text-danger">
                {error}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <SecondaryButton type="button" onClick={() => setConfirmando(null)} disabled={procesando}>
                Cancelar
              </SecondaryButton>
              <PrimaryButton
                type="button"
                tono={confirmando === 'suprimir' ? 'peligro' : 'club'}
                onClick={confirmar}
                disabled={procesando || (confirmando === 'suprimir' && nombreEscrito.trim() !== nombre.trim())}
              >
                {ETIQUETAS_CONFIRMAR[confirmando]}
              </PrimaryButton>
            </div>
          </div>
        </Modal>
      )}
    </>
  )
}

const TITULOS: Record<Confirmacion, string> = {
  baja: 'Dar de baja',
  reactivar: 'Reactivar',
  suprimir: 'Suprimir datos personales',
}

const ETIQUETAS_CONFIRMAR: Record<Confirmacion, string> = {
  baja: 'Dar de baja',
  reactivar: 'Reactivar',
  suprimir: 'Suprimir definitivamente',
}
