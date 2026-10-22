import type { ReactNode } from 'react'
import { Users, Phone, TriangleAlert } from 'lucide-react'
import DataCard, { type DataCardDato } from '@/components/ui/DataCard'
import type { Familia } from '@/lib/personas/listadoPersonas'
import { etiquetaEstado, iniciales, type Persona } from '../personasFiltros'

function Avatar({ nombre }: { nombre: string }) {
  return (
    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-info/10 text-xs font-medium text-info">
      {iniciales(nombre)}
    </div>
  )
}

export function CeldaNombre({ nombre, subtitulo }: { nombre: string; subtitulo: string }) {
  return (
    <div className="flex items-center gap-3">
      <Avatar nombre={nombre} />
      <div>
        <p className="font-medium text-ink">{nombre}</p>
        {subtitulo && <p className="text-xs text-text-secondary">{subtitulo}</p>}
      </div>
    </div>
  )
}

export function CeldaFamilia({ familia }: { familia: Familia }) {
  return (
    <div className="flex items-center gap-3">
      <Avatar nombre={familia.nombre} />
      <div>
        <p className="font-medium text-ink">{familia.nombre}</p>
        {familia.hijos.length > 0 && <p className="text-xs text-text-secondary">{familia.hijos.join(', ')}</p>}
      </div>
    </div>
  )
}

export function CeldaContactoPrincipal({ familia }: { familia: Familia }) {
  if (!familia.contactoPrincipal) return <span className="text-text-secondary">—</span>
  return (
    <div>
      <p className="font-medium text-ink">{familia.contactoPrincipal.nombre}</p>
      <p className="text-xs text-text-secondary">
        {[familia.contactoPrincipal.telefono, familia.contactoPrincipal.email].filter(Boolean).join(' · ')}
      </p>
    </div>
  )
}

export function TarjetaMovilPersona({
  persona,
  subtitulo,
  etiquetaEquipos,
  incidencias,
  href,
  etiquetaDato = 'Equipos',
  acciones,
}: {
  persona: Persona
  subtitulo: string
  etiquetaEquipos: string
  incidencias: number | null
  href?: string
  etiquetaDato?: string
  acciones: ReactNode
}) {
  const datos: DataCardDato[] = [{ icono: <Users size={16} />, etiqueta: etiquetaDato, valor: etiquetaEquipos }]
  if (persona.telefono) datos.push({ icono: <Phone size={16} />, etiqueta: 'Teléfono', valor: persona.telefono })
  if (incidencias !== null) {
    datos.push({
      icono: <TriangleAlert size={16} className={incidencias > 0 ? 'text-danger' : undefined} />,
      etiqueta: 'Incidencias',
      valor: incidencias === 0 ? 'Sin incidencias' : `${incidencias} incidencia${incidencias > 1 ? 's' : ''}`,
    })
  }

  const estado = etiquetaEstado(persona)
  return (
    <DataCard
      variante="compacta"
      iniciales={iniciales(persona.nombre)}
      estadoLabel={estado.label}
      tono={estado.tono}
      nombre={persona.nombre}
      subtitulo={subtitulo}
      href={href}
      datos={datos}
      acciones={acciones}
    />
  )
}

export function TarjetaMovilFamilia({ familia, acciones }: { familia: Familia; acciones: ReactNode }) {
  const datos: DataCardDato[] = [{ icono: <Users size={16} />, etiqueta: 'Hijos', valor: familia.hijos.join(', ') || '—' }]
  if (familia.contactoPrincipal) {
    datos.push({ icono: <Phone size={16} />, etiqueta: 'Contacto principal', valor: familia.contactoPrincipal.nombre })
  }

  return (
    <DataCard
      variante="compacta"
      iniciales={iniciales(familia.nombre)}
      estadoLabel={familia.activo ? 'Activa' : 'Inactiva'}
      tono={familia.activo ? 'exito' : 'neutral'}
      nombre={familia.nombre}
      subtitulo={familia.equipos.join(', ')}
      href={`/admin/personas/familias/${familia.id}`}
      datos={datos}
      acciones={acciones}
    />
  )
}
