'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { CalendarDays, Pencil, Check } from 'lucide-react'
import PageHeader from '@/components/ui/PageHeader'
import PrimaryButton from '@/components/ui/PrimaryButton'
import Modal from '@/components/ui/Modal'
import DataTable, { type DataTableColumna } from '@/components/ui/DataTable'
import StatusBadge from '@/components/ui/StatusBadge'
import FormularioTemporada from './FormularioTemporada'
import { activarTemporada } from './actions'

export type Temporada = {
  id: string
  nombre: string
  fecha_inicio: string
  fecha_fin: string
  activa: boolean
  cerrada: boolean
  total_equipos: number
}

type TemporadasExplorerProps = {
  temporadasIniciales: Temporada[]
  error: string | null
}

// Fechas orientativas de tipo `date` (sin hora) — se formatean directamente
// desde el ISO ("AAAA-MM-DD"), sin pasar por `Date`/zona horaria, para no
// arriesgar un desplazamiento de día.
function formatoFechaSolo(fechaISO: string): string {
  const [anio, mes, dia] = fechaISO.split('-')
  return `${dia}/${mes}/${anio}`
}

export default function TemporadasExplorer({ temporadasIniciales, error }: TemporadasExplorerProps) {
  const router = useRouter()
  const [modalAltaAbierto, setModalAltaAbierto] = useState(false)
  const [activandoId, setActivandoId] = useState<string | null>(null)

  function alCerrarModalAlta() {
    setModalAltaAbierto(false)
    router.refresh()
  }

  async function activar(id: string) {
    setActivandoId(id)
    const resultado = await activarTemporada(id)
    setActivandoId(null)
    if (resultado.ok) router.refresh()
  }

  const columnas: DataTableColumna<Temporada>[] = [
    { id: 'nombre', etiqueta: 'Nombre', ordenable: true, valorOrden: (t) => t.nombre, render: (t) => <span className="font-medium text-ink">{t.nombre}</span> },
    { id: 'fecha_inicio', etiqueta: 'Fecha inicio', ordenable: true, valorOrden: (t) => t.fecha_inicio, render: (t) => formatoFechaSolo(t.fecha_inicio) },
    { id: 'fecha_fin', etiqueta: 'Fecha fin', ordenable: true, valorOrden: (t) => t.fecha_fin, render: (t) => formatoFechaSolo(t.fecha_fin) },
    { id: 'equipos', etiqueta: 'Equipos', ordenable: true, valorOrden: (t) => t.total_equipos, render: (t) => t.total_equipos },
    {
      id: 'estado',
      etiqueta: 'Estado',
      ordenable: true,
      valorOrden: (t) => (t.cerrada ? -1 : t.activa ? 1 : 0),
      render: (t) =>
        t.cerrada ? (
          <StatusBadge label="Cerrada" tono="neutral" />
        ) : (
          <StatusBadge label={t.activa ? 'Activa' : 'Inactiva'} tono={t.activa ? 'exito' : 'neutral'} />
        ),
    },
  ]

  function accionesFila(temporada: Temporada) {
    return (
      <>
        <button
          type="button"
          onClick={() => router.push(`/admin/temporadas/${temporada.id}`)}
          className="rounded-lg p-1.5 text-text-secondary hover:bg-marfil hover:text-ink"
          aria-label="Editar"
        >
          <Pencil size={16} />
        </button>
        {!temporada.activa && !temporada.cerrada && (
          <button
            type="button"
            disabled={activandoId === temporada.id}
            onClick={() => activar(temporada.id)}
            className="rounded-lg p-1.5 text-text-secondary hover:bg-marfil hover:text-success disabled:opacity-50"
            aria-label="Activar temporada"
            title="Activar temporada"
          >
            <Check size={16} />
          </button>
        )}
      </>
    )
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        titulo="Temporadas"
        subtitulo="Cursos deportivos del club"
        icono={<CalendarDays size={28} className="text-club" aria-hidden="true" />}
        acciones={
          <PrimaryButton tono="accion" onClick={() => setModalAltaAbierto(true)}>
            + Nueva temporada
          </PrimaryButton>
        }
      />

      {error && <p className="text-sm font-body text-danger">No se han podido cargar las temporadas: {error}</p>}

      {!error && (
        <DataTable
          columnas={columnas}
          filas={temporadasIniciales}
          claveFila={(t) => t.id}
          accionesPorFila={accionesFila}
          filaHref={(t) => `/admin/temporadas/${t.id}`}
          estadoVacio={<p className="text-sm font-body text-text-secondary">Todavía no hay temporadas creadas.</p>}
        />
      )}

      {modalAltaAbierto && (
        <Modal titulo="Nueva temporada" onCerrar={alCerrarModalAlta}>
          <FormularioTemporada onGuardado={alCerrarModalAlta} />
        </Modal>
      )}
    </div>
  )
}
