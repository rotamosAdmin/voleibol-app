'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import StatusBadge from '@/components/ui/StatusBadge'
import FormField from '@/components/ui/FormField'
import { POSICIONES } from '@/lib/posicionesJugador'
import { añadirJugadorAEquipo, darDeBajaJugador } from './actions'
import ModalDorsalPosiciones, { type PosicionJugador } from './ModalDorsalPosiciones'

export type Jugador = {
  id: string
  personaId: string
  nombre: string
  fechaAlta: string
  fechaBaja: string | null
  dorsalCamiseta: number | null
  posiciones: PosicionJugador[]
}

function etiquetaPosicion(valor: string): string {
  return POSICIONES.find((p) => p.valor === valor)?.etiqueta ?? valor
}

export type PersonaJugador = { id: string; nombre: string }

// fechaAlta/fechaBaja son "YYYY-MM-DD" (columnas date, sin componente de
// hora ni zona horaria — lib/db/pool.ts las deja como texto) — se formatean
// por texto, sin pasar por Date, para no arrastrar ningún desplazamiento de
// zona horaria sobre una fecha de calendario pura.
function formatearFecha(iso: string): string {
  const [anio, mes, dia] = iso.split('-')
  return `${dia}/${mes}/${anio}`
}

export default function JugadoresEquipo({
  equipoId,
  jugadores,
  disponibles,
}: {
  equipoId: string
  jugadores: Jugador[]
  disponibles: PersonaJugador[]
}) {
  const [personaId, setPersonaId] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [procesando, setProcesando] = useState(false)
  const [editando, setEditando] = useState<Jugador | null>(null)
  const router = useRouter()

  const activos = jugadores.filter((j) => !j.fechaBaja)
  const historicos = jugadores.filter((j) => j.fechaBaja)

  async function añadir(evento: React.FormEvent) {
    evento.preventDefault()
    if (!personaId) {
      setError('Selecciona un jugador.')
      return
    }

    setError(null)
    setProcesando(true)

    const resultado = await añadirJugadorAEquipo(equipoId, personaId)

    setProcesando(false)

    if (!resultado.ok) {
      setError(resultado.error)
      return
    }

    setPersonaId('')
    router.refresh()
  }

  async function darDeBaja(equipoJugadorId: string) {
    if (!confirm('¿Dar de baja a este jugador del equipo?')) return
    setProcesando(true)
    setError(null)

    const resultado = await darDeBajaJugador(equipoJugadorId)

    setProcesando(false)

    if (!resultado.ok) {
      setError(resultado.error)
      return
    }

    router.refresh()
  }

  return (
    <div>
      <div className="bg-surface border border-line rounded-lg divide-y divide-line mb-2">
        {jugadores.length === 0 && (
          <p className="p-4 text-sm font-body text-text-secondary">
            Este equipo todavía no tiene jugadores dados de alta.
          </p>
        )}
        {[...activos, ...historicos].map((j) => {
          const posicionPrincipal = j.posiciones.find((p) => p.esPrincipal)
          const otrasPosiciones = j.posiciones.filter((p) => !p.esPrincipal)
          return (
            <div key={j.id} className="p-4 flex justify-between items-center gap-3">
              <div className="flex flex-col gap-0.5">
                <span className="text-sm font-body text-ink">
                  {j.dorsalCamiseta !== null && <span className="font-medium">#{j.dorsalCamiseta} · </span>}
                  {j.nombre}
                </span>
                {j.posiciones.length > 0 && (
                  <span className="text-xs font-body text-text-secondary">
                    {posicionPrincipal && etiquetaPosicion(posicionPrincipal.posicion)}
                    {otrasPosiciones.length > 0 &&
                      (posicionPrincipal ? ' · ' : '') + otrasPosiciones.map((p) => etiquetaPosicion(p.posicion)).join(', ')}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-3 shrink-0">
                {j.fechaBaja ? (
                  <StatusBadge tono="neutral" label={`Baja el ${formatearFecha(j.fechaBaja)}`} />
                ) : (
                  <>
                    <StatusBadge tono="exito" label={`Alta el ${formatearFecha(j.fechaAlta)}`} />
                    <SecondaryButton
                      type="button"
                      onClick={() => setEditando(j)}
                      disabled={procesando}
                      className="h-auto px-3 py-1.5 text-xs"
                    >
                      Editar
                    </SecondaryButton>
                    <SecondaryButton
                      type="button"
                      onClick={() => darDeBaja(j.id)}
                      disabled={procesando}
                      className="h-auto px-3 py-1.5 text-xs"
                    >
                      Dar de baja
                    </SecondaryButton>
                  </>
                )}
              </div>
            </div>
          )
        })}
      </div>

      {editando && (
        <ModalDorsalPosiciones
          equipoJugadorId={editando.id}
          nombre={editando.nombre}
          dorsalCamiseta={editando.dorsalCamiseta}
          posiciones={editando.posiciones}
          onCerrar={() => setEditando(null)}
          onGuardado={() => {
            setEditando(null)
            router.refresh()
          }}
        />
      )}

      {disponibles.length > 0 && (
        <form onSubmit={añadir} className="bg-surface border border-line rounded-lg p-4 flex flex-wrap gap-3 items-end">
          <FormField label="Añadir jugador" htmlFor="jugador-a-anadir">
            <select
              id="jugador-a-anadir"
              value={personaId}
              onChange={(e) => setPersonaId(e.target.value)}
              className="h-11 rounded-lg border border-line px-3 text-sm font-body text-ink focus:border-club"
            >
              <option value="">Selecciona…</option>
              {disponibles.map((p) => (
                <option key={p.id} value={p.id}>{p.nombre}</option>
              ))}
            </select>
          </FormField>
          <PrimaryButton type="submit" disabled={procesando}>
            {procesando ? 'Añadiendo…' : 'Añadir'}
          </PrimaryButton>
        </form>
      )}

      {error && <p className="text-sm font-body text-danger mt-2">{error}</p>}
    </div>
  )
}
