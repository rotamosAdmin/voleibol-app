'use client'

import type { CSSProperties } from 'react'
import { CalendarDays, Home, MapPin, Sun, Users } from 'lucide-react'
import AppHeader from '@/components/ui/AppHeader'
import AdminSidebar from '@/components/ui/AdminSidebar'
import KpiCard from '@/components/ui/KpiCard'
import BloqueHoyEnElClub from '@/components/resumen/BloqueHoyEnElClub'
import type { Club } from '@/lib/club'
import type { AgendaHoyEntrada } from '@/lib/resumen/obtenerAgendaHoy'
import { variablesPaleta, type PaletaClub } from '@/lib/paletaClub'

// Datos de ejemplo: la vista previa enseña cómo quedan los colores en los
// componentes reales del Resumen, no la actividad real del club.
const ENLACES_EJEMPLO = [
  { href: '/admin', label: 'Resumen', icon: <Home size={20} strokeWidth={1.75} /> },
  { href: '/admin/temporadas', label: 'Temporadas', icon: <CalendarDays size={20} strokeWidth={1.75} /> },
  { href: '/admin/pabellones', label: 'Pabellones y canchas', icon: <MapPin size={20} strokeWidth={1.75} /> },
  { href: '/admin/personas', label: 'Personas', icon: <Users size={20} strokeWidth={1.75} /> },
]

const AGENDA_EJEMPLO: AgendaHoyEntrada[] = [
  {
    id: 'ejemplo-entrenamiento',
    inicioMinutos: 960,
    horaInicio: '16:00',
    horaFin: '17:30',
    equipoNombre: 'Infantil A',
    lugar: 'Pabellón municipal · Cancha 1',
    pabellonId: null,
    tipo: 'entrenamiento',
    detalle: 'Entrenamiento',
  },
  {
    id: 'ejemplo-partido',
    inicioMinutos: 1110,
    horaInicio: '18:30',
    horaFin: '20:30',
    equipoNombre: 'Cadete A',
    lugar: 'Pabellón municipal · Cancha 1',
    pabellonId: null,
    tipo: 'partido',
    detalle: 'Partido',
  },
]

type VistaPreviaAparienciaProps = {
  paleta: PaletaClub
  club: Pick<Club, 'nombre' | 'nombreCorto' | 'escudoUrl'>
  nombreUsuario: string | null
}

/**
 * "Vista previa" de Ajustes › Apariencia (feature #673): cabecera, sidebar,
 * KPIs y "Hoy en el club" reales, dentro de un contenedor que redefine los
 * tokens de color con la paleta pendiente — las clases de los componentes
 * (`bg-club`, `text-ink`…) leen esas variables, así que se ven con los
 * colores sin guardar. `inert`: es una imagen, no se navega desde ella.
 */
export default function VistaPreviaApariencia({ paleta, club, nombreUsuario }: VistaPreviaAparienciaProps) {
  return (
    <div
      inert
      data-testid="vista-previa-apariencia"
      style={variablesPaleta(paleta) as CSSProperties}
      className="h-[360px] overflow-hidden rounded-lg border border-line bg-marfil text-ink"
    >
      <AppHeader club={club} />
      <div className="flex h-full">
        <aside className="hidden w-52 shrink-0 border-r border-line bg-surface p-3 sm:block">
          <AdminSidebar items={ENLACES_EJEMPLO} />
        </aside>
        <div className="min-w-0 flex-1 space-y-4 p-4">
          <div className="flex items-start gap-3">
            <Sun size={28} strokeWidth={1.75} className="text-club" aria-hidden="true" />
            <div>
              <p className="font-body text-xl font-bold text-ink">Buenos días{nombreUsuario ? `, ${nombreUsuario}` : ''}</p>
              <p className="mt-1 font-body text-sm text-text-secondary">Aquí tienes un resumen de la actividad del club.</p>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <KpiCard icono={<Users size={20} />} titulo="Equipos activos" valor={27} subtitulo="en la temporada actual" />
            <KpiCard icono={<CalendarDays size={20} />} titulo="Actividad hoy" valor={18} subtitulo="15 entrenamientos · 3 partidos" />
          </div>
          <BloqueHoyEnElClub fechaLarga="Lunes, 22 de septiembre" entradas={AGENDA_EJEMPLO} hrefCuadrante="/admin/cuadrante" />
        </div>
      </div>
    </div>
  )
}
