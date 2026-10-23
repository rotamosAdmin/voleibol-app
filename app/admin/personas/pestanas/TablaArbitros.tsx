'use client'

import DataTable, { type DataTableColumna } from '@/components/ui/DataTable'
import { Users } from 'lucide-react'
import EmptyState from '@/components/ui/EmptyState'
import StatusBadge from '@/components/ui/StatusBadge'
import { formatoFecha } from '@/lib/formatoFecha'
import { useZonaClub } from '@/components/ProveedorZonaClub'
import type { Arbitro } from '@/lib/personas/listadoPersonas'
import { etiquetaEstado, textoAsignaciones } from '../personasFiltros'
import { AccionesFilaPersona, type EstadoProcesando } from './AccionesFila'
import { CeldaNombre, TarjetaMovilPersona } from './CeldasPersona'

export default function TablaArbitros({ filas, procesandoId, setProcesandoId }: { filas: Arbitro[] } & EstadoProcesando) {
  const zona = useZonaClub()

  const columnas: DataTableColumna<Arbitro>[] = [
    { id: 'nombre', etiqueta: 'Nombre', ordenable: true, valorOrden: (a) => a.nombre, render: (a) => <CeldaNombre nombre={a.nombre} subtitulo={a.competiciones.join(', ')} /> },
    {
      id: 'asignaciones',
      etiqueta: 'Asignaciones',
      ordenable: true,
      valorOrden: (a) => a.asignaciones,
      render: (a) => (a.asignaciones === 0 ? <span className="text-text-secondary">Sin asignaciones</span> : textoAsignaciones(a.asignaciones)),
    },
    { id: 'telefono', etiqueta: 'Teléfono', ordenable: true, valorOrden: (a) => a.telefono ?? '', render: (a) => a.telefono ?? '—' },
    { id: 'estado', etiqueta: 'Estado', ordenable: true, valorOrden: (a) => etiquetaEstado(a).label, render: (a) => <StatusBadge {...etiquetaEstado(a)} /> },
    { id: 'actividad', etiqueta: 'Última actividad', ordenable: true, valorOrden: (a) => a.ultimo_login_en ?? '', render: (a) => formatoFecha(a.ultimo_login_en, zona) },
  ]

  const acciones = (a: Arbitro) => <AccionesFilaPersona persona={a} tramo="arbitros" procesandoId={procesandoId} setProcesandoId={setProcesandoId} />

  return (
    <DataTable
      columnas={columnas}
      filas={filas}
      claveFila={(a) => a.id}
      accionesPorFila={acciones}
      filaHref={(a) => `/admin/personas/arbitros/${a.id}`}
      renderMobile={(a) => (
        <TarjetaMovilPersona
          persona={a}
          subtitulo={a.competiciones.join(', ')}
          etiquetaEquipos={a.asignaciones === 0 ? 'Sin asignaciones' : textoAsignaciones(a.asignaciones)}
          incidencias={null}
          href={`/admin/personas/arbitros/${a.id}`}
          etiquetaDato="Arbitra"
          acciones={acciones(a)}
        />
      )}
      estadoVacio={<EmptyState sinMarco compacta icono={<Users size={32} className="text-club" aria-hidden="true" />} titulo="Sin resultados" descripcion="Ningún árbitro coincide con la búsqueda o los filtros." />}
    />
  )
}
