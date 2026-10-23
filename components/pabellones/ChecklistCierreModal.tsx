'use client'

import { useEffect, useState } from 'react'
import { ArrowRight, Camera, CircleCheck, ClipboardCheck, X } from 'lucide-react'
import Modal from '@/components/ui/Modal'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import { FORMATOS_FOTO_ADMITIDOS, FORMATOS_FOTO_ETIQUETA, TAMANO_MAXIMO_ORIGINAL_FOTO_MB, motivoFotoNoValida } from '@/lib/formatoFotoIncidencia'
import { reducirFoto } from '@/lib/reducirImagen'
import { itemsSinCompletar, type MarcaChecklist } from '@/lib/pabellones/checklist'
import {
  cargarChecklistCierre,
  completarChecklistCierre,
  reasignarChecklistCierre,
  subirFotoChecklist,
  type DatosChecklistCierre,
  type ObjetivoCierre,
} from '@/app/entrenador/cierre-pabellon/actions'
import { formatoFecha } from '@/lib/formatoFecha'
import { useZonaClub } from '@/components/ProveedorZonaClub'

type Props = {
  objetivo: ObjetivoCierre
  /** Cierra el modal sin cerrar la actividad (la «X»). */
  onCerrar: () => void
  /** La checklist se ha completado y la actividad se ha cerrado. */
  onCompletado: () => void
  /** La checklist se ha pasado a otro entrenador; la actividad propia ya está cerrada. */
  onReasignado: () => void
}

type FotoElegida = { ruta: string; subidaEn: string }

/**
 * Feature #450: checklist de cierre del pabellón. Se abre al cerrar la última
 * actividad del día en el pabellón; hasta marcar todos los elementos (y subir
 * la foto de los que la piden) no se puede cerrar. La hora de cada foto es la
 * del servidor al subirla, en la zona del club. «Reasignar» la pasa a otro
 * entrenador del último turno.
 */
export default function ChecklistCierreModal({ objetivo, onCerrar, onCompletado, onReasignado }: Props) {
  const zona = useZonaClub()
  const [datos, setDatos] = useState<DatosChecklistCierre | null>(null)
  const [errorCarga, setErrorCarga] = useState<string | null>(null)
  const [marcados, setMarcados] = useState<Record<string, boolean>>({})
  const [fotos, setFotos] = useState<Record<string, FotoElegida | undefined>>({})
  const [subiendo, setSubiendo] = useState<string | null>(null)
  const [errorFoto, setErrorFoto] = useState<{ itemId: string; mensaje: string } | null>(null)
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [reasignando, setReasignando] = useState(false)
  const [companeroId, setCompaneroId] = useState('')

  useEffect(() => {
    let vigente = true
    cargarChecklistCierre(objetivo).then((resultado) => {
      if (!vigente) return
      if (resultado.ok) setDatos(resultado)
      else setErrorCarga(resultado.error)
    })
    return () => {
      vigente = false
    }
    // Solo al abrir: el objetivo no cambia mientras el modal está montado.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const marcas: Record<string, MarcaChecklist> = {}
  for (const item of datos?.items ?? []) {
    marcas[item.id] = { marcado: !!marcados[item.id], fotoRuta: fotos[item.id]?.ruta ?? null }
  }
  const pendientes = datos ? itemsSinCompletar(datos.items, marcas) : []
  const completa = !!datos && pendientes.length === 0

  async function elegirFoto(itemId: string, archivo: File) {
    if (!datos) return
    setErrorFoto(null)
    const motivo = motivoFotoNoValida(archivo)
    if (motivo) {
      setErrorFoto({ itemId, mensaje: motivo })
      return
    }
    setSubiendo(itemId)
    // Techdebt #906: se reduce en el navegador (JPEG, 1600 px) para caber en
    // el envío; el servidor la recodifica sin EXIF.
    const reducida = await reducirFoto(archivo)
    if (!reducida.ok) {
      setSubiendo(null)
      setErrorFoto({ itemId, mensaje: reducida.error })
      return
    }
    const formData = new FormData()
    formData.set('pabellonId', datos.pabellonId)
    formData.set('fecha', datos.fecha)
    formData.set('foto', reducida.foto)
    const resultado = await subirFotoChecklist(formData)
    setSubiendo(null)
    if (!resultado.ok) {
      setErrorFoto({ itemId, mensaje: resultado.error })
      return
    }
    setFotos((f) => ({ ...f, [itemId]: { ruta: resultado.ruta, subidaEn: resultado.subidaEn } }))
  }

  async function completar() {
    if (!completa || enviando) return
    setEnviando(true)
    setError(null)
    const resultado = await completarChecklistCierre(objetivo, marcas)
    setEnviando(false)
    if (!resultado.ok) {
      setError(resultado.error)
      return
    }
    onCompletado()
  }

  async function reasignar() {
    if (!companeroId || enviando) return
    setEnviando(true)
    setError(null)
    const resultado = await reasignarChecklistCierre(objetivo, companeroId)
    setEnviando(false)
    if (!resultado.ok) {
      setError(resultado.error)
      return
    }
    onReasignado()
  }

  const pie = datos && (
    <div className="flex flex-col gap-3">
      {error && (
        <p role="alert" className="font-body text-sm text-danger">
          {error}
        </p>
      )}
      {reasignando ? (
        <div className="flex flex-col gap-2">
          <label htmlFor="companero-checklist" className="font-body text-sm font-semibold text-ink">
            Reasignar a
          </label>
          <select
            id="companero-checklist"
            value={companeroId}
            onChange={(e) => setCompaneroId(e.target.value)}
            className="h-11 w-full rounded-lg border border-line bg-surface px-3 font-body text-sm text-ink focus:border-club focus:outline-none"
          >
            <option value="">Elige un entrenador del último turno</option>
            {datos.companeros.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre}
              </option>
            ))}
          </select>
          <div className="flex gap-3">
            <SecondaryButton type="button" onClick={() => setReasignando(false)} disabled={enviando} className="flex-1">
              Volver
            </SecondaryButton>
            <PrimaryButton type="button" onClick={reasignar} disabled={!companeroId || enviando} className="flex flex-1 items-center justify-center gap-2">
              <ArrowRight size={18} aria-hidden="true" />
              {enviando ? 'Reasignando…' : 'Reasignar'}
            </PrimaryButton>
          </div>
        </div>
      ) : (
        <>
          <PrimaryButton type="button" onClick={completar} disabled={!completa || enviando} className="flex w-full items-center justify-center gap-2">
            <ClipboardCheck size={18} aria-hidden="true" />
            {enviando ? 'Guardando…' : objetivo.tipo === 'pendiente' ? 'Completar checklist' : 'Completar y cerrar'}
          </PrimaryButton>
          {!completa && (
            <p className="text-center font-body text-xs text-text-secondary">
              Faltan {pendientes.length} de {datos.items.length} elementos por completar.
            </p>
          )}
          {datos.companeros.length > 0 && (
            <SecondaryButton type="button" onClick={() => setReasignando(true)} disabled={enviando} className="flex w-full items-center justify-center gap-2">
              <ArrowRight size={18} aria-hidden="true" />
              Reasignar checklist
            </SecondaryButton>
          )}
        </>
      )}
    </div>
  )

  return (
    <Modal titulo="Checklist de cierre" onCerrar={onCerrar} ancho="md" conCerrar>
      <div className="flex flex-col gap-4 pr-8">
        {errorCarga && (
          <p role="alert" className="font-body text-sm text-danger">
            {errorCarga}
          </p>
        )}
        {!datos && !errorCarga && <p className="font-body text-sm text-text-secondary">Cargando…</p>}
        {datos && (
          <>
            <p className="font-body text-sm text-text-secondary">
              Eres el último en cerrar en <span className="font-semibold text-ink">{datos.pabellonNombre}</span>. Comprueba todo antes de dar el cierre por hecho.
            </p>
            <ul className="flex flex-col gap-2">
              {datos.items.map((item) => {
                const foto = fotos[item.id]
                return (
                  <li key={item.id} className="rounded-lg border border-line p-3">
                    <label className="flex items-start gap-3 font-body text-sm text-ink">
                      <input
                        type="checkbox"
                        checked={!!marcados[item.id]}
                        onChange={(e) => setMarcados((m) => ({ ...m, [item.id]: e.target.checked }))}
                        className="mt-0.5 h-5 w-5 shrink-0 rounded border-line"
                      />
                      <span>{item.texto}</span>
                    </label>
                    {item.requiereFoto && (
                      <div className="mt-2 pl-8">
                        {foto ? (
                          <p className="flex items-center gap-2 font-body text-xs text-text-secondary">
                            <CircleCheck size={16} className="shrink-0 text-club" aria-hidden="true" />
                            Foto subida · {formatoFecha(foto.subidaEn, zona)}
                            <button
                              type="button"
                              onClick={() => setFotos((f) => ({ ...f, [item.id]: undefined }))}
                              aria-label={`Quitar la foto de ${item.texto}`}
                              className="flex h-6 w-6 items-center justify-center rounded-full bg-ink text-white"
                            >
                              <X size={14} aria-hidden="true" />
                            </button>
                          </p>
                        ) : (
                          <label className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-line px-3 py-2 font-body text-sm text-text-secondary hover:bg-marfil">
                            <Camera size={16} aria-hidden="true" />
                            {subiendo === item.id ? 'Subiendo…' : 'Añadir foto (obligatoria)'}
                            <input
                              type="file"
                              accept={FORMATOS_FOTO_ADMITIDOS.join(',')}
                              capture="environment"
                              disabled={subiendo !== null}
                              aria-label={`Foto de ${item.texto}`}
                              onChange={(e) => {
                                const archivo = e.target.files?.[0]
                                e.target.value = ''
                                if (archivo) void elegirFoto(item.id, archivo)
                              }}
                              className="hidden"
                            />
                          </label>
                        )}
                        {errorFoto?.itemId === item.id ? (
                          <p role="alert" className="mt-1 font-body text-xs text-danger">
                            {errorFoto.mensaje}
                          </p>
                        ) : (
                          !foto && (
                            <p className="mt-1 font-body text-xs text-text-secondary">
                              {FORMATOS_FOTO_ETIQUETA} · máximo {TAMANO_MAXIMO_ORIGINAL_FOTO_MB} MB
                            </p>
                          )
                        )}
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
            {pie}
          </>
        )}
      </div>
    </Modal>
  )
}
