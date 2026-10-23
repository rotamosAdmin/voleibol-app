'use client'

import DataTable, { type DataTableColumna } from '@/components/ui/DataTable'
import { Users } from 'lucide-react'
import EmptyState from '@/components/ui/EmptyState'
import StatusBadge from '@/components/ui/StatusBadge'
import { CATEGORIAS, etiquetaDe } from '@/lib/clasificacionEquipos'
import { formatoFecha } from '@/lib/formatoFecha'
import { useZonaClub } from '@/components/ProveedorZonaClub'
import type { Deportista } from '@/lib/personas/listadoPersonas'
import { etiquetaEstado } from '../personasFiltros'
import { AccionesFilaPersona, type EstadoProcesando } from './AccionesFila'
import { CeldaNombre, TarjetaMovilPersona } from './CeldasPersona'

export default function TablaDeportistas({ filas, procesandoId, setProcesandoId }: { filas: Deportista[] } & EstadoProcesando) {
  const zona = useZonaClub()

  const columnas: DataTableColumna<Deportista>[] = [
    { id: 'nombre', etiqueta: 'Nombre', ordenable: true, valorOrden: (d) => d.nombre, render: (d) => <CeldaNombre nombre={d.nombre} subtitulo={d.equipos.join(', ')} /> },
    { id: 'equipo', etiqueta: 'Equipo', ordenable: true, valorOrden: (d) => d.equipos.join(', '), render: (d) => d.equipos.join(', ') || '—' },
    { id: 'categoria', etiqueta: 'Categoría', ordenable: true, valorOrden: (d) => d.categorias.join(', '), render: (d) => d.categorias.map((c) => etiquetaDe(CATEGORIAS, c)).join(', ') || '—' },
    { id: 'temporada', etiqueta: 'Temporada', ordenable: true, valorOrden: (d) => d.temporadas.join(', '), render: (d) => d.temporadas.join(', ') || '—' },
    { id: 'telefono', etiqueta: 'Teléfono', ordenable: true, valorOrden: (d) => d.telefono ?? '', render: (d) => d.telefono ?? '—' },
    { id: 'estado', etiqueta: 'Estado', ordenable: true, valorOrden: (d) => etiquetaEstado(d).label, render: (d) => <StatusBadge {...etiquetaEstado(d)} /> },
    { id: 'actividad', etiqueta: 'Última actividad', ordenable: true, valorOrden: (d) => d.ultimo_login_en ?? '', render: (d) => formatoFecha(d.ultimo_login_en, zona) },
    { id: 'incidencias', etiqueta: 'Incidencias', render: () => <span className="text-text-secondary">—</span> },
  ]

  const acciones = (d: Deportista) => <AccionesFilaPersona persona={d} tramo="deportistas" procesandoId={procesandoId} setProcesandoId={setProcesandoId} />

  return (
    <DataTable
      columnas={columnas}
      filas={filas}
      claveFila={(d) => d.id}
      accionesPorFila={acciones}
      filaHref={(d) => `/admin/personas/deportistas/${d.id}`}
      renderMobile={(d) => (
        <TarjetaMovilPersona
          persona={d}
          subtitulo={d.equipos.join(', ')}
          etiquetaEquipos={d.equipos.join(', ') || '—'}
          incidencias={null}
          href={`/admin/personas/deportistas/${d.id}`}
          acciones={acciones(d)}
        />
      )}
      estadoVacio={<EmptyState sinMarco compacta icono={<Users size={32} className="text-club" aria-hidden="true" />} titulo="Sin resultados" descripcion="Ningún deportista coincide con la búsqueda o los filtros." />}
    />
  )
}
