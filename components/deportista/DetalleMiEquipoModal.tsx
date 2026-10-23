'use client'

import { useState } from 'react'
import { ChevronDown, ChevronUp, ChevronsUpDown, Phone, Users } from 'lucide-react'
import Modal from '@/components/ui/Modal'
import EmptyState from '@/components/ui/EmptyState'
import SegmentTabs from '@/components/ui/SegmentTabs'
import { InfoBlockCampo } from '@/components/ui/InfoBlock'
import VolleyballIcon from '@/components/ui/VolleyballIcon'
import DistintivoCapitania from '@/components/ui/DistintivoCapitania'
import { CRITERIOS_PLANTILLA, ordenarPlantilla, siguienteOrdenPlantilla, type OrdenPlantilla } from '@/lib/ordenPlantilla'
import { CATEGORIAS, GENEROS, TIPOS_LIGA, etiquetaDe } from '@/lib/clasificacionEquipos'
import { POSICIONES } from '@/lib/posicionesDeportista'
import type { ContactoDeportista, MiEquipoDeportista } from '@/lib/deportista/obtenerMiEquipoDeportista'
import { EscudoMiEquipo, iniciales } from './MiEquipoCard'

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
 * `docs/mockups/components/detalleMiEquipo.png` (issue #441, épica #430).
 * Reutiliza `Modal` (issue #203) sin su `titulo` estándar, mismo criterio
 * que `DetalleProximoPartidoModal`/`DetalleProximoEntrenamientoModal`.
 *
 * Mismas tres pestañas que `MiEquipoCard`, pero sin recorte de 5: la lista
 * completa de jugadores/cuerpo técnico. La posición de cada jugador combina
 * `POSICIONES` (`lib/posicionesDeportista.ts`, issue #281) en vez del texto
 * literal gendered del mockup ("Colocadora", "Líbero"…) — mismo criterio ya
 * fijado en ese catálogo (etiquetas inclusivas "/a") y reutilizado en la
 * ficha de deportista de Administración.
 *
 * Ancho `md` (issue #479, corrige la #441) — mismo criterio que
 * `DetalleClasificacionModal` (issue #477): contenido con listas completas,
 * el `max-w-sm` por defecto se quedaba estrecho.
 *
 * Issue #504: el dorsal pasa a ser la primera columna de `ListaJugadores`
 * (antes iba al final, como en el mockup) y la fila de la propia jugadora
 * (`jugador.esYo`) se resalta con `bg-club/10` — mismo criterio ya usado en
 * la fila propia de la tabla de `ClasificacionCard`. Ambos cambios se piden
 * explícitos en la issue y sustituyen, a propósito, lo que documentaba antes
 * `docs/DESIGN.md` sobre este modal ("todos los avatares son iguales").
 *
 * Corrección sobre la #504: el avatar de cada jugadora usa el mismo criterio
 * de color que la fila de avatares de `MiEquipoCard` (verde sólido para
 * `esYo`, gris para el resto) en vez de verde sólido para todas — si no,
 * destacar la fila entera con `bg-club/10` no se notaba porque el propio
 * avatar ya era idéntico al de cualquier otra jugadora. Y `first:pt-0
 * last:pb-0` (pensado solo para no añadir aire de más arriba/abajo de la
 * lista) se quita: al recortar el padding de un extremo justo cuando esa
 * fila era además la resaltada, el fondo `bg-club/10` quedaba descuadrado
 * (topaba con el borde del círculo en vez de dejar el mismo margen que
 * arriba) — el padding uniforme en todas las filas es el precio a pagar por
 * mantener el resaltado simétrico en cualquier posición.
 *
 * Feature #605: abierto desde "Mis equipos" del entrenador, cada jugadora
 * muestra además su edad y el teléfono de sus tutores (`jugador.contacto`).
 */
export default function DetalleMiEquipoModal({ equipo, onCerrar }: DetalleMiEquipoModalProps) {
  const [pestana, setPestana] = useState<Pestana>('jugadores')

  const subtitulo = [etiquetaDe(CATEGORIAS, equipo.categoria), equipo.grupo].filter(Boolean).join(' · ')

  return (
    <Modal etiqueta={`Equipo ${equipo.nombre}`} onCerrar={onCerrar} ancho="md" conCerrar>
      <div className="flex items-center gap-3 pr-8">
        <EscudoMiEquipo escudoUrl={equipo.escudoUrl} tamano="modal" />
        <div className="min-w-0">
          <h2 className="truncate font-body text-base font-bold text-ink">{equipo.nombre}</h2>
          <p className="truncate font-body text-sm text-text-secondary">{subtitulo}</p>
        </div>
      </div>

      <div className="mt-4">
        <SegmentTabs variante="subrayado" opciones={PESTANAS} activa={pestana} onCambiar={(id) => setPestana(id as Pestana)} />
      </div>

      <div className="mt-4 max-h-96 overflow-y-auto">
        {pestana === 'jugadores' && <ListaJugadores jugadores={equipo.jugadores} generoEquipo={equipo.genero} />}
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

/**
 * Feature #640: la plantilla se ordena por dorsal (por defecto), nombre o
 * fecha de alta pulsando el criterio — mismo aspecto y ciclo que las
 * cabeceras ordenables de `DataTable`, sin desplegable "Ordenar por".
 */
function ListaJugadores({ jugadores, generoEquipo }: { jugadores: MiEquipoDeportista['jugadores']; generoEquipo: string | null }) {
  const [orden, setOrden] = useState<OrdenPlantilla | null>(null)

  if (jugadores.length === 0) {
    return <EmptyState sinMarco compacta icono={<Users size={32} className="text-club" aria-hidden="true" />} titulo="Sin jugadores" descripcion="Todavía no hay jugadores dados de alta." />
  }

  const ordenados = ordenarPlantilla(jugadores, orden, (j) => ({ nombre: j.nombre, dorsal: j.dorsal, fechaAlta: j.fechaAlta }), 'dorsal')

  return (
    <div>
      <div className="sticky top-0 z-10 flex items-center gap-4 border-b border-line bg-surface px-2 pb-2">
        {CRITERIOS_PLANTILLA.map((criterio) => (
          <button
            key={criterio.id}
            type="button"
            onClick={() => setOrden((actual) => siguienteOrdenPlantilla(actual, criterio.id))}
            aria-label={`Ordenar por ${criterio.etiqueta.toLowerCase()}`}
            className="flex items-center gap-1 font-body text-xs font-semibold uppercase tracking-wide text-text-secondary hover:text-ink"
          >
            {criterio.etiqueta}
            {orden?.criterio === criterio.id ? (
              orden.direccion === 'asc' ? <ChevronUp size={14} /> : <ChevronDown size={14} />
            ) : (
              <ChevronsUpDown size={14} className="text-line" />
            )}
          </button>
        ))}
      </div>
      <div className="divide-y divide-line">
        {ordenados.map((jugador) => (
          <div
            key={jugador.personaId}
            className={`flex items-center gap-3 rounded-lg px-2 py-3 ${jugador.esYo ? 'bg-club/10' : ''}`}
          >
            <span className="w-6 shrink-0 text-center font-body text-sm text-text-secondary">{jugador.dorsal ?? ''}</span>
            <span
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full font-body text-sm font-bold ${
                jugador.esYo ? 'bg-club text-white' : 'border border-line bg-line/40 text-text-secondary'
              }`}
              aria-hidden="true"
            >
              {iniciales(jugador.nombre)}
            </span>
            <div className="min-w-0 flex-1">
              <p className="flex min-w-0 items-center gap-2 font-body text-sm font-bold text-ink">
                <span className="truncate">{jugador.nombre}</span>
                {jugador.capitania && <DistintivoCapitania capitania={jugador.capitania} generoEquipo={generoEquipo} />}
              </p>
              {combinarPosiciones(jugador.posiciones) && (
                <p className="truncate font-body text-xs text-club">{combinarPosiciones(jugador.posiciones)}</p>
              )}
              {jugador.contacto && <ContactoJugador contacto={jugador.contacto} />}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

/**
 * Feature #605: edad y teléfono de los tutores, solo en el detalle de equipo
 * del entrenador (`contacto` nunca llega a la vista Deportista). Mismo
 * enlace `tel:` con `Phone` que `DataCard`/`PersonHeader`.
 */
function ContactoJugador({ contacto }: { contacto: ContactoDeportista }) {
  return (
    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 font-body text-xs text-text-secondary">
      {contacto.edad !== null && <span>{contacto.edad} años</span>}
      {contacto.telefonosTutores.length === 0 ? (
        <span>Sin teléfono de tutor</span>
      ) : (
        contacto.telefonosTutores.map((telefono) => (
          <a key={telefono} href={`tel:${telefono}`} className="flex items-center gap-1 hover:text-ink">
            <Phone size={14} strokeWidth={1.75} className="shrink-0" aria-hidden="true" />
            <span className="sr-only">Teléfono del tutor: </span>
            {telefono}
          </a>
        ))
      )}
    </div>
  )
}

function ListaCuerpoTecnico({ cuerpoTecnico }: { cuerpoTecnico: MiEquipoDeportista['cuerpoTecnico'] }) {
  if (cuerpoTecnico.length === 0) {
    return <EmptyState sinMarco compacta icono={<Users size={32} className="text-club" aria-hidden="true" />} titulo="Sin entrenadores" descripcion="Todavía no hay entrenadores asignados." />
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
