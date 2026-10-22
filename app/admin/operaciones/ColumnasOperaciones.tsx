import { TriangleAlert, Eye, Building2, Users, Flag, Camera } from 'lucide-react'
import type { DataTableColumna } from '@/components/ui/DataTable'
import DataCard, { type DataCardDato } from '@/components/ui/DataCard'
import StatusBadge from '@/components/ui/StatusBadge'
import { formatoFecha } from '@/lib/formatoFecha'
import { TIPO_INFO, TONOS_TIPO, subtipoDe, tonoPrioridad, type OperacionRow } from './modeloOperaciones'

function celdaTipo(op: OperacionRow) {
  const info = TIPO_INFO[op.tipo]
  const subtipo = subtipoDe(op)
  return (
    <div>
      <span className={`inline-flex items-center gap-1.5 rounded px-2 py-0.5 text-xs font-medium font-body ${TONOS_TIPO[info.tono]}`}>
        {info.icono}
        {info.etiqueta}
      </span>
      {subtipo && <p className="mt-1 text-xs text-text-secondary">{subtipo}</p>}
    </div>
  )
}

export function columnasOperaciones(zona: string): DataTableColumna<OperacionRow>[] {
  return [
    { id: 'tipo', etiqueta: 'Tipo', ordenable: true, valorOrden: (o) => o.tipo, render: celdaTipo },
    {
      id: 'descripcion',
      etiqueta: 'Descripción',
      render: (o) => (
        <div className="max-w-xs">
          <p className="flex items-center gap-1.5 truncate font-medium text-ink">
            {o.descripcion || '—'}
            {o.tieneFoto && <Camera size={14} className="shrink-0 text-text-secondary" aria-label="Con foto adjunta" />}
          </p>
          <p className="truncate text-xs text-text-secondary">{o.contexto}</p>
        </div>
      ),
    },
    { id: 'area', etiqueta: 'Área', ordenable: true, valorOrden: (o) => o.areaResponsable, render: (o) => o.areaResponsable },
    {
      id: 'responsable',
      etiqueta: 'Responsable',
      ordenable: true,
      valorOrden: (o) => o.responsableNombre ?? '',
      render: (o) => o.responsableNombre ?? <span className="text-text-secondary">Sin asignar</span>,
    },
    {
      id: 'prioridad',
      etiqueta: 'Prioridad',
      ordenable: true,
      valorOrden: (o) => o.prioridad ?? '',
      render: (o) => (o.prioridad ? <StatusBadge label={o.prioridad} tono={tonoPrioridad(o.prioridad)} /> : <span className="text-text-secondary">—</span>),
    },
    {
      id: 'estado',
      etiqueta: 'Estado',
      ordenable: true,
      valorOrden: (o) => (o.estado === 'abierta' ? 0 : 1),
      render: (o) => <StatusBadge label={o.estado === 'abierta' ? 'Abierta' : 'Resuelta'} tono={o.estado === 'abierta' ? 'advertencia' : 'exito'} />,
    },
    { id: 'fecha', etiqueta: 'Fecha', ordenable: true, valorOrden: (o) => o.fechaHora, render: (o) => formatoFecha(o.fechaHora, zona) },
  ]
}

export function AccionesFilaOperacion({ operacion, onGestionar }: { operacion: OperacionRow; onGestionar: (operacion: OperacionRow) => void }) {
  return (
    <button
      type="button"
      onClick={() => onGestionar(operacion)}
      className="rounded-lg p-1.5 text-text-secondary hover:bg-marfil hover:text-club"
      aria-label="Gestionar operación"
      title="Ver detalle, resolver o reasignar"
    >
      <Eye size={16} />
    </button>
  )
}

export function TarjetaMovilOperacion({ operacion, onGestionar }: { operacion: OperacionRow; onGestionar: (operacion: OperacionRow) => void }) {
  const info = TIPO_INFO[operacion.tipo]
  const subtipo = subtipoDe(operacion)
  const datos: DataCardDato[] = [
    { icono: <Building2 size={16} />, etiqueta: 'Área', valor: operacion.areaResponsable },
    { icono: <Users size={16} />, etiqueta: 'Responsable', valor: operacion.responsableNombre ?? 'Sin asignar' },
  ]
  if (subtipo) datos.push({ icono: <TriangleAlert size={16} />, etiqueta: 'Subtipo', valor: subtipo })
  if (operacion.prioridad) datos.push({ icono: <Flag size={16} />, etiqueta: 'Prioridad', valor: operacion.prioridad })
  if (operacion.tieneFoto) datos.push({ icono: <Camera size={16} />, etiqueta: 'Foto', valor: 'Adjunta' })

  return (
    <DataCard
      variante="compacta"
      iniciales={info.etiqueta.slice(0, 2).toUpperCase()}
      estadoLabel={operacion.estado === 'abierta' ? 'Abierta' : 'Resuelta'}
      tono={operacion.estado === 'abierta' ? 'advertencia' : 'exito'}
      nombre={operacion.descripcion || info.etiqueta}
      subtitulo={operacion.contexto}
      datos={datos}
      acciones={<AccionesFilaOperacion operacion={operacion} onGestionar={onGestionar} />}
    />
  )
}
