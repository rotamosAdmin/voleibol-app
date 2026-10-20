'use client'

import { useId, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Camera, ChevronDown, ChevronUp, ClipboardCheck, History, Plus, SquarePen, Trash2 } from 'lucide-react'
import FormField from '@/components/ui/FormField'
import Interruptor from '@/components/ui/Interruptor'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import { MAX_TEXTO_ITEM_CHECKLIST, type ItemChecklist } from '@/lib/pabellones/checklist'
import CierresPabellonModal from './CierresPabellonModal'
import { eliminarItemChecklist, guardarItemChecklist, moverItemChecklist, type ResultadoChecklist } from './checklistActions'

type Props = {
  pabellonId: string
  pabellonNombre: string
  items: ItemChecklist[]
  /** Sin permiso para editar el pabellón (director técnico, responsable de material): solo se consulta. */
  soloLectura: boolean
}

type Edicion = { id: string | null; texto: string; requiereFoto: boolean }

const CLASE_CAMPO =
  'h-11 w-full rounded-lg border border-line bg-surface px-3 text-sm font-body text-ink focus:border-club focus:outline-none'
const CLASE_ICONO =
  'flex h-9 w-9 items-center justify-center rounded-lg text-club hover:bg-marfil disabled:opacity-40 disabled:hover:bg-transparent'

/**
 * Feature #450: checklist de cierre del pabellón en el panel «Editar
 * pabellón». Depende del pabellón, no de la cancha. Cada elemento es un texto
 * y, si se marca, exige foto (con la hora del servidor) para darlo por
 * cumplido. Sin elementos, el pabellón no pide checklist al cerrar.
 */
export default function ChecklistPabellon({ pabellonId, pabellonNombre, items, soloLectura }: Props) {
  const idPrefix = useId()
  const router = useRouter()
  const [edicion, setEdicion] = useState<Edicion | null>(null)
  const [procesando, setProcesando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [verCierres, setVerCierres] = useState(false)

  async function ejecutar(accion: () => Promise<ResultadoChecklist>): Promise<boolean> {
    setProcesando(true)
    setError(null)
    const resultado = await accion()
    setProcesando(false)
    if (!resultado.ok) {
      setError(resultado.error)
      return false
    }
    router.refresh()
    return true
  }

  async function guardar(evento: React.FormEvent) {
    evento.preventDefault()
    if (!edicion) return
    const hecho = await ejecutar(() => guardarItemChecklist(pabellonId, edicion.id, edicion.texto, edicion.requiereFoto))
    if (hecho) setEdicion(null)
  }

  return (
    <section aria-label="Checklist de cierre" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 font-body text-base font-bold text-ink">
          <ClipboardCheck size={20} strokeWidth={1.75} className="text-club" aria-hidden="true" />
          Checklist de cierre ({items.length})
        </h3>
        <div className="flex flex-wrap items-center gap-2">
          <SecondaryButton type="button" onClick={() => setVerCierres(true)} className="flex h-9 items-center gap-1.5 px-3 text-sm">
            <History size={16} aria-hidden="true" />
            Ver cierres
          </SecondaryButton>
          {!soloLectura && !edicion && (
            <PrimaryButton
              type="button"
              onClick={() => setEdicion({ id: null, texto: '', requiereFoto: false })}
              className="flex h-9 items-center gap-1.5 px-3 text-sm"
            >
              <Plus size={16} aria-hidden="true" />
              Añadir elemento
            </PrimaryButton>
          )}
        </div>
      </div>
      <p className="font-body text-xs text-text-secondary">
        Lo que hay que comprobar al cerrar el último entrenamiento o partido del día en este pabellón. Sin elementos, no se pide.
      </p>

      {items.length === 0 && !edicion ? (
        <p className="rounded-lg border border-line p-3 text-sm font-body text-text-secondary">Este pabellón no tiene checklist de cierre.</p>
      ) : (
        <ul className="flex flex-col gap-2 rounded-lg border border-line p-2">
          {items.map((item, indice) => (
            <li key={item.id} className="flex items-center gap-2 rounded-lg border border-line bg-surface p-2 pl-3">
              <span className="min-w-0 flex-1 font-body text-sm text-ink">{item.texto}</span>
              {item.requiereFoto && (
                <span className="flex shrink-0 items-center gap-1 font-body text-xs text-text-secondary">
                  <Camera size={14} aria-hidden="true" />
                  Foto
                </span>
              )}
              {!soloLectura && (
                <div className="flex shrink-0 items-center">
                  <button
                    type="button"
                    className={CLASE_ICONO}
                    disabled={procesando || indice === 0}
                    aria-label={`Subir «${item.texto}»`}
                    onClick={() => ejecutar(() => moverItemChecklist(pabellonId, item.id, 'arriba'))}
                  >
                    <ChevronUp size={18} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className={CLASE_ICONO}
                    disabled={procesando || indice === items.length - 1}
                    aria-label={`Bajar «${item.texto}»`}
                    onClick={() => ejecutar(() => moverItemChecklist(pabellonId, item.id, 'abajo'))}
                  >
                    <ChevronDown size={18} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className={CLASE_ICONO}
                    disabled={procesando}
                    aria-label={`Editar «${item.texto}»`}
                    onClick={() => setEdicion({ id: item.id, texto: item.texto, requiereFoto: item.requiereFoto })}
                  >
                    <SquarePen size={18} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className={`${CLASE_ICONO} text-danger`}
                    disabled={procesando}
                    aria-label={`Eliminar «${item.texto}»`}
                    onClick={() => ejecutar(() => eliminarItemChecklist(pabellonId, item.id))}
                  >
                    <Trash2 size={18} aria-hidden="true" />
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {edicion && (
        <form onSubmit={guardar} className="flex flex-col gap-3 rounded-lg border border-line p-3">
          <FormField label={edicion.id ? 'Editar elemento' : 'Nuevo elemento'} htmlFor={`${idPrefix}-texto`} tonoEtiqueta="club">
            <input
              id={`${idPrefix}-texto`}
              value={edicion.texto}
              maxLength={MAX_TEXTO_ITEM_CHECKLIST}
              onChange={(e) => setEdicion({ ...edicion, texto: e.target.value })}
              placeholder="Puerta de entrada bien cerrada"
              className={CLASE_CAMPO}
            />
          </FormField>
          <Interruptor activo={edicion.requiereFoto} onCambiar={(v) => setEdicion({ ...edicion, requiereFoto: v })} etiqueta="Pedir foto" />
          <div className="flex justify-end gap-2">
            <SecondaryButton type="button" onClick={() => setEdicion(null)} disabled={procesando}>
              Cancelar
            </SecondaryButton>
            <PrimaryButton type="submit" disabled={procesando || !edicion.texto.trim()}>
              {procesando ? 'Guardando…' : edicion.id ? 'Guardar' : 'Añadir'}
            </PrimaryButton>
          </div>
        </form>
      )}

      {error && (
        <p role="alert" className="font-body text-sm text-danger">
          {error}
        </p>
      )}
      {verCierres && <CierresPabellonModal pabellonId={pabellonId} pabellonNombre={pabellonNombre} onCerrar={() => setVerCierres(false)} />}
    </section>
  )
}
