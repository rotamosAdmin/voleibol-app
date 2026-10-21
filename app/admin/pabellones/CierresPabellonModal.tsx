'use client'

import { useEffect, useState } from 'react'
import { Camera, CircleCheck, ClipboardCheck, TriangleAlert } from 'lucide-react'
import EmptyState from '@/components/ui/EmptyState'
import Modal from '@/components/ui/Modal'
import StatusBadge from '@/components/ui/StatusBadge'
import { cargarCierresPabellon, type DiaCierresConFotos } from './checklistActions'
import { formatoFecha, formatearDiaCalendario } from '@/lib/formatoFecha'
import { useZonaClub } from '@/components/ProveedorZonaClub'

type Props = {
  pabellonId: string
  pabellonNombre: string
  onCerrar: () => void
}

function etiquetaFecha(fechaISO: string): string {
  return formatearDiaCalendario(fechaISO, { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' })
}

function EstadoDia({ dia }: { dia: DiaCierresConFotos }) {
  if (dia.cierre?.estado === 'completado') return <StatusBadge label="Completada" tono="exito" punto />
  if (dia.cierre) return <StatusBadge label="Pendiente" tono="advertencia" punto />
  return <StatusBadge label="Sin checklist" tono="error" punto />
}

/**
 * Feature #450: «Cierres» de un pabellón — el histórico de sus checklists de
 * cierre día a día (quién, cuándo, qué se marcó y las fotos con su hora) y
 * los entrenamientos que cerró el sistema porque nadie los cerró (#32). Un
 * día con entrenamientos cerrados por el sistema y sin checklist completada
 * es un día en que nadie cerró el pabellón.
 */
export default function CierresPabellonModal({ pabellonId, pabellonNombre, onCerrar }: Props) {
  const zona = useZonaClub()
  const [dias, setDias] = useState<DiaCierresConFotos[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  // Foto abierta en una modal pequeña (no en otra pestaña).
  const [foto, setFoto] = useState<{ url: string; texto: string } | null>(null)

  useEffect(() => {
    let vigente = true
    cargarCierresPabellon(pabellonId).then((resultado) => {
      if (!vigente) return
      if (resultado.ok) setDias(resultado.dias)
      else setError(resultado.error)
    })
    return () => {
      vigente = false
    }
  }, [pabellonId])

  return (
    <Modal titulo={`Cierres · ${pabellonNombre}`} onCerrar={onCerrar} ancho="lg" conCerrar>
      <div className="flex flex-col gap-4 pr-8">
        {error && (
          <p role="alert" className="font-body text-sm text-danger">
            {error}
          </p>
        )}
        {!dias && !error && <p className="font-body text-sm text-text-secondary">Cargando…</p>}
        {dias && dias.length === 0 && (
          <EmptyState
            icono={<ClipboardCheck size={48} strokeWidth={1.75} className="text-club" aria-hidden="true" />}
            titulo="Todavía no hay cierres"
            descripcion="Aquí aparecerán las checklists de cierre de este pabellón y los entrenamientos que cierre el sistema."
          />
        )}
        {dias?.map((dia) => (
          <section key={dia.fecha} aria-label={etiquetaFecha(dia.fecha)} className="rounded-lg border border-line bg-surface p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-body text-sm font-bold capitalize text-ink">{etiquetaFecha(dia.fecha)}</h3>
              <EstadoDia dia={dia} />
            </div>

            {dia.cierre?.estado === 'completado' && (
              <p className="mt-1 font-body text-xs text-text-secondary">
                Completada por {dia.cierre.completadoPorNombre ?? 'persona suprimida'}
                {dia.cierre.completadoEn && ` · ${formatoFecha(dia.cierre.completadoEn, zona)}`}
              </p>
            )}
            {dia.cierre?.estado === 'pendiente' && (
              <p className="mt-1 font-body text-xs text-text-secondary">Pendiente de {dia.cierre.asignadoNombre ?? 'persona suprimida'}.</p>
            )}
            {!dia.cierre && <p className="mt-1 font-body text-xs text-text-secondary">Nadie ha completado la checklist de este día.</p>}

            {dia.cierre && dia.cierre.items.length > 0 && (
              <ul className="mt-2 flex flex-col gap-1.5">
                {dia.cierre.items.map((item) => (
                  <li key={item.id} className="flex items-start gap-2 font-body text-sm text-ink">
                    <CircleCheck size={16} className="mt-0.5 shrink-0 text-club" aria-hidden="true" />
                    <span className="min-w-0 flex-1">{item.texto}</span>
                    {item.fotoRuta &&
                      (item.fotoUrl ? (
                        <button
                          type="button"
                          onClick={() => setFoto({ url: item.fotoUrl!, texto: item.texto })}
                          className="flex shrink-0 items-center gap-1 font-body text-xs font-medium text-club underline"
                        >
                          <Camera size={14} aria-hidden="true" />
                          Foto{item.fotoEn && ` · ${formatoFecha(item.fotoEn, zona)}`}
                        </button>
                      ) : (
                        <span className="flex shrink-0 items-center gap-1 font-body text-xs text-text-secondary">
                          <Camera size={14} aria-hidden="true" />
                          Foto no disponible
                        </span>
                      ))}
                    {item.requiereFoto && !item.fotoRuta && (
                      <span className="flex shrink-0 items-center gap-1 font-body text-xs text-text-secondary">
                        <Camera size={14} aria-hidden="true" />
                        Foto borrada al mes
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}

            {dia.cerradasAutomaticamente.length > 0 && (
              <div className="mt-3 rounded-lg border border-competicion/60 bg-competicion/10 p-2">
                <p className="flex items-center gap-2 font-body text-xs font-semibold text-ink">
                  <TriangleAlert size={16} className="shrink-0" aria-hidden="true" />
                  Cerrados por el sistema (nadie los cerró)
                </p>
                <ul className="mt-1 list-disc pl-6 font-body text-xs text-ink">
                  {dia.cerradasAutomaticamente.map((s) => (
                    <li key={s.sesionId}>
                      {s.equipo} · {s.hora}
                      {s.entrenador && ` · ${s.entrenador}`}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        ))}
      </div>
      {foto && (
        <Modal titulo={`Foto · ${foto.texto}`} onCerrar={() => setFoto(null)} ancho="sm" conCerrar>
          <p className="mb-2 pr-8 font-body text-sm font-semibold text-ink">{foto.texto}</p>
          {/* eslint-disable-next-line @next/next/no-img-element -- URL firmada del bucket privado */}
          <img src={foto.url} alt={`Foto de «${foto.texto}»`} className="max-h-[70vh] w-full rounded-lg border border-line object-contain" />
        </Modal>
      )}
    </Modal>
  )
}
