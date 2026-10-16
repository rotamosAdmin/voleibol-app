'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Pencil, Plus, Trash2, Trophy } from 'lucide-react'
import DataTable, { type DataTableColumna } from '@/components/ui/DataTable'
import EmptyState from '@/components/ui/EmptyState'
import PageHeader from '@/components/ui/PageHeader'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import type { EdicionLiga, Liga, TemporadaOpcion } from '@/lib/ligas/ligasDeClub'
import { resumenReglasLiga } from '@/lib/ligas/reglasLiga'
import ModalEdicionLiga from './ModalEdicionLiga'
import ModalLiga from './ModalLiga'
import ModalQuitarLiga from './ModalQuitarLiga'
import { eliminarLigaDeClub } from './actions'

type Mensaje = { ok: boolean; texto: string }

/** Modal abierto: `{ liga: null }` = alta de liga; sin `edicion` = edición nueva de esa liga. */
type Abierto =
  | { tipo: 'liga'; liga: Liga | null }
  | { tipo: 'borrar-liga'; liga: Liga }
  | { tipo: 'edicion'; liga: Liga; edicion: EdicionLiga | null }

/**
 * Torneos y Ligas (feature #828): cabecera con «Nueva liga» y, por cada liga,
 * su logotipo y nombre con «Nueva edición» y la tabla de sus ediciones por
 * temporada (temporada y reglas; cada fila abre su edición, con participantes y pabellones — feature #829). Alta y edición van en `Modal`; los datos se
 * recargan con `router.refresh()`. En una temporada cerrada la edición queda
 * de solo consulta (el servidor también lo rechaza).
 */
export default function LigasExplorer({ ligas, temporadas }: { ligas: Liga[]; temporadas: TemporadaOpcion[] }) {
  const router = useRouter()
  const [abierto, setAbierto] = useState<Abierto | null>(null)
  const [mensaje, setMensaje] = useState<Mensaje | null>(null)

  const cerradas = new Set(temporadas.filter((t) => t.cerrada).map((t) => t.id))

  function abrir(modal: Abierto) {
    setMensaje(null)
    setAbierto(modal)
  }

  function alGuardar(texto: string) {
    setAbierto(null)
    setMensaje({ ok: true, texto })
    router.refresh()
  }

  const columnas: DataTableColumna<EdicionLiga>[] = [
    { id: 'temporada', etiqueta: 'Temporada', render: (e) => <span className="font-medium text-ink">{e.temporadaNombre}</span> },
    { id: 'reglas', etiqueta: 'Reglas', render: (e) => <span className="text-text-secondary">{resumenReglasLiga(e.reglas)}</span> },
  ]

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        titulo="Torneos y ligas"
        subtitulo="Competiciones que organiza el club. Cada liga es un organizador más en las temporadas."
        acciones={
          <PrimaryButton tono="accion" onClick={() => abrir({ tipo: 'liga', liga: null })}>
            + Nueva liga
          </PrimaryButton>
        }
      />

      {mensaje && (
        <p role={mensaje.ok ? 'status' : 'alert'} className={`text-sm font-body ${mensaje.ok ? 'text-success' : 'text-danger'}`}>
          {mensaje.texto}
        </p>
      )}

      {ligas.length === 0 ? (
        <EmptyState
          icono={<Trophy size={48} strokeWidth={1.75} className="text-club" />}
          titulo="Sin ligas"
          descripcion="Crea la liga del club para organizar sus partidos y clasificación como una competición más."
          primario={{ label: 'Nueva liga', icono: <Plus size={16} aria-hidden="true" />, onClick: () => abrir({ tipo: 'liga', liga: null }) }}
        />
      ) : (
        ligas.map((liga) => (
          <section key={liga.id} aria-label={liga.nombre} className="flex flex-col gap-4 rounded-lg border border-line bg-surface p-4 md:p-6">
            {/* En móvil el título ocupa su fila y «Nueva edición» pasa debajo, a todo el ancho. */}
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4">
              <div className="flex min-w-0 flex-1 items-center gap-4">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center">
                  {liga.logoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element -- logotipo ya guardado en Storage
                    <img src={liga.logoUrl} alt={`Logotipo de ${liga.nombre}`} className="h-full w-full object-contain" />
                  ) : (
                    <Trophy size={32} strokeWidth={1.75} className="text-club" aria-hidden="true" />
                  )}
                </div>
                <h2 className="min-w-0 flex-1 font-display text-xl font-bold uppercase tracking-wide text-ink">{liga.nombre}</h2>
                <button
                  type="button"
                  aria-label={`Editar ${liga.nombre}`}
                  title="Editar"
                  onClick={() => abrir({ tipo: 'liga', liga })}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line bg-surface text-club hover:bg-marfil"
                >
                  <Pencil size={16} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label={`Borrar ${liga.nombre}`}
                  title="Borrar liga"
                  onClick={() => abrir({ tipo: 'borrar-liga', liga })}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line bg-surface text-danger hover:bg-marfil"
                >
                  <Trash2 size={16} aria-hidden="true" />
                </button>
              </div>
              <SecondaryButton type="button" onClick={() => abrir({ tipo: 'edicion', liga, edicion: null })} className="max-sm:w-full">
                + Nueva edición
              </SecondaryButton>
            </div>

            {liga.ediciones.length === 0 ? (
              <EmptyState
                compacta
                icono={<Trophy size={32} strokeWidth={1.75} className="text-club" />}
                titulo="Sin ediciones"
                descripcion="Crea la edición de la liga en una temporada para fijar sus reglas."
              />
            ) : (
              <DataTable
                columnas={columnas}
                filas={liga.ediciones}
                claveFila={(e) => e.id}
                cabecera="texto"
                accionesPorFila={(e) =>
                  cerradas.has(e.temporadaId) ? null : (
                    <button
                      type="button"
                      onClick={() => abrir({ tipo: 'edicion', liga, edicion: e })}
                      className="rounded-lg p-1.5 text-text-secondary hover:bg-marfil hover:text-ink"
                      aria-label={`Editar la edición ${e.temporadaNombre} de ${liga.nombre}`}
                      title="Editar"
                    >
                      <Pencil size={16} />
                    </button>
                  )
                }
                filaHref={(e) => `/admin/ligas/${liga.id}/${e.temporadaId}`}
                estadoVacio={null}
              />
            )}
          </section>
        ))
      )}

      {abierto?.tipo === 'liga' && <ModalLiga liga={abierto.liga} onGuardado={alGuardar} onCerrar={() => setAbierto(null)} />}
      {abierto?.tipo === 'borrar-liga' && (
        <ModalQuitarLiga
          titulo="Borrar liga"
          pregunta={`¿Borrar la liga «${abierto.liga.nombre}»? Se borran sus ediciones, clubs, equipos, pabellones y jornadas. Solo es posible si no tiene resultados confirmados.`}
          quitar={() => eliminarLigaDeClub(abierto.liga.id)}
          onQuitado={alGuardar}
          onCerrar={() => setAbierto(null)}
          accion="Borrar"
          mensajeHecho="Liga borrada."
        />
      )}
      {abierto?.tipo === 'edicion' && (
        <ModalEdicionLiga
          liga={abierto.liga}
          edicion={abierto.edicion}
          temporadas={temporadas}
          onGuardado={alGuardar}
          onCerrar={() => setAbierto(null)}
        />
      )}
    </div>
  )
}
