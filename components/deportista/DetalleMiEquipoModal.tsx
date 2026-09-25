'use client'

import { useState } from 'react'
import { Shield } from 'lucide-react'
import Modal from '@/components/ui/Modal'
import SegmentTabs from '@/components/ui/SegmentTabs'
import { InfoBlockCampo } from '@/components/ui/InfoBlock'
import VolleyballIcon from '@/components/ui/VolleyballIcon'
import { CATEGORIAS, GENEROS, TIPOS_LIGA, etiquetaDe } from '@/lib/clasificacionEquipos'
import { POSICIONES } from '@/lib/posicionesDeportista'
import type { MiEquipoDeportista } from '@/lib/deportista/obtenerMiEquipoDeportista'
import { iniciales } from './MiEquipoCard'

type DetalleMiEquipoModalProps = {
  equipo: MiEquipoDeportista
  onCerrar: () => void
}

type Pestana = 'jugadores' | 'tecnico' | 'informacion'

const PESTANAS: { id: Pestana; etiqueta: string }[] = [
  { id: 'jugadores', etiqueta: 'Jugadores' },
  { id: 'tecnico', etiqueta: 'Cuerpo técnico' },
  { id: 'informacion', etiqueta: 'Información' },
]

function combinarPosiciones(posiciones: MiEquipoDeportista['jugadores'][number]['posiciones']): string | null {
  if (posiciones.length === 0) return null
  const principal = posiciones.find((p) => p.esPrincipal)
  const otras = posiciones.filter((p) => !p.esPrincipal)
  const ordenadas = principal ? [principal, ...otras] : otras
  return ordenadas.map((p) => etiquetaDe(POSICIONES, p.posicion)).join(' · ')
}

/**
 * Modal de detalle de "Mi equipo" — componente contractual, ver mockup
 * `public/components/detalleMiEquipo.png` (issue #441, épica #430).
 * Reutiliza `Modal` (issue #203) sin su `titulo` estándar, mismo criterio
 * que `DetalleProximoPartidoModal`/`DetalleProximoEntrenamientoModal`.
 *
 * Mismas tres pestañas que `MiEquipoCard`, pero sin recorte de 5: la lista
 * completa de jugadores/cuerpo técnico. La posición de cada jugador combina
 * `POSICIONES` (`lib/posicionesDeportista.ts`, issue #281) en vez del texto
 * literal gendered del mockup ("Colocadora", "Líbero"…) — mismo criterio ya
 * fijado en ese catálogo (etiquetas inclusivas "/a") y reutilizado en la
 * ficha de deportista de Administración.
 */
export default function DetalleMiEquipoModal({ equipo, onCerrar }: DetalleMiEquipoModalProps) {
  const [pestana, setPestana] = useState<Pestana>('jugadores')

  const subtitulo = [etiquetaDe(CATEGORIAS, equipo.categoria), equipo.grupo].filter(Boolean).join(' · ')

  return (
    <Modal onCerrar={onCerrar}>
      <div className="flex items-center gap-3">
        {equipo.escudoUrl ? (
          <img src={equipo.escudoUrl} alt="" className="h-12 w-12 shrink-0 rounded-lg object-contain" />
        ) : (
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-line/40 text-text-secondary" aria-hidden="true">
            <Shield size={24} strokeWidth={1.75} />
          </span>
        )}
        <div className="min-w-0">
          <h2 className="truncate font-body text-base font-bold text-ink">{equipo.nombre}</h2>
          <p className="truncate font-body text-sm text-text-secondary">{subtitulo}</p>
        </div>
      </div>

      <div className="mt-4">
        <SegmentTabs variante="subrayado" opciones={PESTANAS} activa={pestana} onCambiar={(id) => setPestana(id as Pestana)} />
      </div>

      <div className="mt-4 max-h-96 overflow-y-auto">
        {pestana === 'jugadores' && <ListaJugadores jugadores={equipo.jugadores} />}
        {pestana === 'tecnico' && <ListaCuerpoTecnico cuerpoTecnico={equipo.cuerpoTecnico} />}
        {pestana === 'informacion' && (
          <div className="flex flex-col gap-3">
            <InfoBlockCampo icono={<VolleyballIcon size={16} />} etiqueta="Categoría">
              {etiquetaDe(CATEGORIAS, equipo.categoria)}
            </InfoBlockCampo>
            <InfoBlockCampo icono={<VolleyballIcon size={16} />} etiqueta="Género">
              {etiquetaDe(GENEROS, equipo.genero)}
            </InfoBlockCampo>
            {equipo.grupo && (
              <InfoBlockCampo icono={<VolleyballIcon size={16} />} etiqueta="Grupo">
                {equipo.grupo}
              </InfoBlockCampo>
            )}
            <InfoBlockCampo icono={<VolleyballIcon size={16} />} etiqueta="Tipo de liga">
              {etiquetaDe(TIPOS_LIGA, equipo.tipoLiga)}
            </InfoBlockCampo>
          </div>
        )}
      </div>
    </Modal>
  )
}

function ListaJugadores({ jugadores }: { jugadores: MiEquipoDeportista['jugadores'] }) {
  if (jugadores.length === 0) {
    return <p className="font-body text-sm text-text-secondary">Todavía no hay jugadores dados de alta.</p>
  }

  return (
    <div className="divide-y divide-line">
      {jugadores.map((jugador) => (
        <div key={jugador.personaId} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-club text-white font-body text-sm font-bold" aria-hidden="true">
            {iniciales(jugador.nombre)}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate font-body text-sm font-bold text-ink">{jugador.nombre}</p>
            {combinarPosiciones(jugador.posiciones) && (
              <p className="truncate font-body text-xs text-club">{combinarPosiciones(jugador.posiciones)}</p>
            )}
          </div>
          {jugador.dorsal !== null && <span className="shrink-0 font-body text-sm text-text-secondary">{jugador.dorsal}</span>}
        </div>
      ))}
    </div>
  )
}

function ListaCuerpoTecnico({ cuerpoTecnico }: { cuerpoTecnico: MiEquipoDeportista['cuerpoTecnico'] }) {
  if (cuerpoTecnico.length === 0) {
    return <p className="font-body text-sm text-text-secondary">Todavía no hay entrenadores asignados.</p>
  }

  return (
    <div className="divide-y divide-line">
      {cuerpoTecnico.map((miembro) => (
        <div key={miembro.rol} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-club text-white font-body text-sm font-bold" aria-hidden="true">
            {iniciales(miembro.nombre)}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate font-body text-sm font-bold text-ink">{miembro.nombre}</p>
            <p className="truncate font-body text-xs text-club">
              {miembro.rol === 'principal' ? 'Entrenador/a principal' : 'Entrenador/a secundario/a'}
            </p>
          </div>
        </div>
      ))}
    </div>
  )
}
