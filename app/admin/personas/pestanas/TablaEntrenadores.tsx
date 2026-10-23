'use client'

import DataTable, { type DataTableColumna } from '@/components/ui/DataTable'
import { Users } from 'lucide-react'
import EmptyState from '@/components/ui/EmptyState'
import StatusBadge from '@/components/ui/StatusBadge'
import { formatoFecha } from '@/lib/formatoFecha'
import { useZonaClub } from '@/components/ProveedorZonaClub'
import type { Entrenador } from '@/lib/personas/listadoPersonas'
import { etiquetaEstado } from '../personasFiltros'
import { AccionesFilaPersona, type EstadoProcesando } from './AccionesFila'
import { CeldaNombre, TarjetaMovilPersona } from './CeldasPersona'

export default function TablaEntrenadores({ filas, procesandoId, setProcesandoId }: { filas: Entrenador[] } & EstadoProcesando) {
  const zona = useZonaClub()

  const columnas: DataTableColumna<Entrenador>[] = [
    { id: 'nombre', etiqueta: 'Nombre', ordenable: true, valorOrden: (e) => e.nombre, render: (e) => <CeldaNombre nombre={e.nombre} subtitulo={e.equipos.join(', ')} /> },
    { id: 'equipos', etiqueta: 'Equipos', ordenable: true, valorOrden: (e) => e.equipos.join(', '), render: (e) => e.equipos.join(', ') || '—' },
    { id: 'telefono', etiqueta: 'Teléfono', ordenable: true, valorOrden: (e) => e.telefono ?? '', render: (e) => e.telefono ?? '—' },
    { id: 'estado', etiqueta: 'Estado', ordenable: true, valorOrden: (e) => etiquetaEstado(e).label, render: (e) => <StatusBadge {...etiquetaEstado(e)} /> },
    { id: 'actividad', etiqueta: 'Última actividad', ordenable: true, valorOrden: (e) => e.ultimo_login_en ?? '', render: (e) => formatoFecha(e.ultimo_login_en, zona) },
    { id: 'incidencias', etiqueta: 'Incidencias', ordenable: true, valorOrden: (e) => e.incidencias, render: (e) => <StatusBadge label={String(e.incidencias)} tono={e.incidencias > 0 ? 'error' : 'neutral'} /> },
  ]

  const acciones = (e: Entrenador) => <AccionesFilaPersona persona={e} tramo="entrenadores" procesandoId={procesandoId} setProcesandoId={setProcesandoId} />

  return (
    <DataTable
      columnas={columnas}
      filas={filas}
      claveFila={(e) => e.id}
      accionesPorFila={acciones}
      filaHref={(e) => `/admin/personas/entrenadores/${e.id}`}
      renderMobile={(e) => (
        <TarjetaMovilPersona
          persona={e}
          subtitulo={e.equipos.join(', ')}
          etiquetaEquipos={`${e.equipos.length} equipo${e.equipos.length === 1 ? '' : 's'}`}
          incidencias={e.incidencias}
          href={`/admin/personas/entrenadores/${e.id}`}
          acciones={acciones(e)}
        />
      )}
      estadoVacio={<EmptyState sinMarco compacta icono={<Users size={32} className="text-club" aria-hidden="true" />} titulo="Sin resultados" descripcion="Ningún entrenador coincide con la búsqueda o los filtros." />}
    />
  )
}
