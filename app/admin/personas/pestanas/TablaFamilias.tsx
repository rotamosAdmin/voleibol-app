'use client'

import DataTable, { type DataTableColumna } from '@/components/ui/DataTable'
import { Users } from 'lucide-react'
import EmptyState from '@/components/ui/EmptyState'
import StatusBadge from '@/components/ui/StatusBadge'
import type { Familia } from '@/lib/personas/listadoPersonas'
import { AccionesFilaFamilia, type EstadoProcesando } from './AccionesFila'
import { CeldaContactoPrincipal, CeldaFamilia, TarjetaMovilFamilia } from './CeldasPersona'

const columnas: DataTableColumna<Familia>[] = [
  { id: 'nombre', etiqueta: 'Familia', ordenable: true, valorOrden: (f) => f.nombre, render: (f) => <CeldaFamilia familia={f} /> },
  { id: 'hijos', etiqueta: 'Hijos', ordenable: true, valorOrden: (f) => f.hijos.join(', '), render: (f) => f.hijos.join(', ') || '—' },
  { id: 'equipos', etiqueta: 'Equipos', ordenable: true, valorOrden: (f) => f.equipos.join(', '), render: (f) => f.equipos.join(', ') || '—' },
  { id: 'contacto', etiqueta: 'Contacto principal', ordenable: true, valorOrden: (f) => f.contactoPrincipal?.nombre ?? '', render: (f) => <CeldaContactoPrincipal familia={f} /> },
  { id: 'estado', etiqueta: 'Estado', ordenable: true, valorOrden: (f) => (f.activo ? 1 : 0), render: (f) => <StatusBadge label={f.activo ? 'Activa' : 'Inactiva'} tono={f.activo ? 'exito' : 'neutral'} /> },
]

export default function TablaFamilias({ filas, procesandoId, setProcesandoId }: { filas: Familia[] } & EstadoProcesando) {
  const acciones = (f: Familia) => <AccionesFilaFamilia familia={f} procesandoId={procesandoId} setProcesandoId={setProcesandoId} />

  return (
    <DataTable
      columnas={columnas}
      filas={filas}
      claveFila={(f) => f.id}
      accionesPorFila={acciones}
      filaHref={(f) => `/admin/personas/familias/${f.id}`}
      renderMobile={(f) => <TarjetaMovilFamilia familia={f} acciones={acciones(f)} />}
      estadoVacio={<EmptyState sinMarco compacta icono={<Users size={32} className="text-club" aria-hidden="true" />} titulo="Sin resultados" descripcion="Ninguna familia coincide con la búsqueda o los filtros." />}
    />
  )
}
