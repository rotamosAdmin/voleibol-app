'use client'

import { useState } from 'react'
import { Trophy } from 'lucide-react'
import Modal from '@/components/ui/Modal'
import EmptyState from '@/components/ui/EmptyState'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import FormField from '@/components/ui/FormField'
import { ETIQUETA_NIVEL, type NivelAsignacion } from '@/lib/ligas/arbitrosLiga'
import type { EdicionAsignable } from '@/lib/ligas/arbitrosLigaDb'
import { asignarArbitroLiga } from '@/app/admin/ligas/arbitrosActions'
import { diaMesHora } from '@/lib/formatoFecha'
import { useZonaClub } from '@/components/ProveedorZonaClub'
import { CampoSelect } from '@/components/ui/Campo'

/**
 * Asignar competiciones a un árbitro desde su ficha (feature #875, épica
 * #871): una edición de liga completa, una jornada o partidos concretos de una
 * jornada. Solo se ofrecen ediciones de temporadas abiertas y partidos que
 * aún se pueden arbitrar; lo que el árbitro ya tenía se ignora al guardar.
 */
export default function ModalAsignarArbitro({
  personaId,
  ediciones,
  onGuardado,
  onCerrar,
}: {
  personaId: string
  ediciones: EdicionAsignable[]
  onGuardado: (mensaje: string) => void
  onCerrar: () => void
}) {
  const zona = useZonaClub()
  const [edicionId, setEdicionId] = useState(ediciones[0]?.id ?? '')
  const [nivel, setNivel] = useState<NivelAsignacion>('edicion')
  const edicion = ediciones.find((e) => e.id === edicionId)
  const [jornadaId, setJornadaId] = useState('')
  const [partidoIds, setPartidoIds] = useState<string[]>([])
  const [procesando, setProcesando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const jornada = edicion?.jornadas.find((j) => j.id === jornadaId) ?? null

  function cambiarEdicion(id: string) {
    setEdicionId(id)
    setJornadaId('')
    setPartidoIds([])
  }

  function cambiarJornada(id: string) {
    setJornadaId(id)
    setPartidoIds([])
  }

  function alternarPartido(id: string) {
    setPartidoIds((actual) => (actual.includes(id) ? actual.filter((p) => p !== id) : [...actual, id]))
  }

  async function guardar() {
    if (procesando) return
    const objetivos = nivel === 'edicion' ? [edicionId] : nivel === 'jornada' ? [jornadaId] : partidoIds
    if (nivel === 'jornada' && !jornadaId) return setError('Elige la jornada.')
    if (nivel === 'partido' && partidoIds.length === 0) return setError('Elige al menos un partido.')
    if (!edicionId) return setError('Elige la edición.')
    setProcesando(true)
    setError(null)
    try {
      const resultado = await asignarArbitroLiga(personaId, nivel, objetivos)
      if (resultado.ok) {
        onGuardado('Asignación guardada.')
        return
      }
      setError(resultado.error)
    } catch {
      setError('No se han podido guardar los cambios. Comprueba la conexión e inténtalo de nuevo.')
    } finally {
      setProcesando(false)
    }
  }

  return (
    <Modal titulo="Asignar competición" onCerrar={() => !procesando && onCerrar()} conCerrar>
      <div className="flex flex-col gap-4">
        {ediciones.length === 0 ? (
          <EmptyState sinMarco compacta icono={<Trophy size={32} className="text-club" aria-hidden="true" />} titulo="Sin ediciones" descripcion="No hay ediciones de liga en temporadas abiertas a las que asignar al árbitro." />
        ) : (
          <>
            <FormField label="Edición *" htmlFor="asignar-edicion">
              <CampoSelect id="asignar-edicion" value={edicionId} onChange={(e) => cambiarEdicion(e.target.value)}>
                {ediciones.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.ligaNombre} · {e.temporadaNombre}
                  </option>
                ))}
              </CampoSelect>
            </FormField>

            <FormField label="Qué arbitra *" htmlFor="asignar-nivel">
              <CampoSelect id="asignar-nivel" value={nivel} onChange={(e) => setNivel(e.target.value as NivelAsignacion)}>
                <option value="edicion">{ETIQUETA_NIVEL.edicion} (también las jornadas que se creen)</option>
                <option value="jornada">Una jornada</option>
                <option value="partido">Partidos concretos</option>
              </CampoSelect>
            </FormField>

            {nivel !== 'edicion' && (
              <FormField label="Jornada *" htmlFor="asignar-jornada">
                <CampoSelect id="asignar-jornada" value={jornadaId} onChange={(e) => cambiarJornada(e.target.value)}>
                  <option value="">Elige una jornada</option>
                  {edicion?.jornadas.map((j) => (
                    <option key={j.id} value={j.id}>
                      Jornada {j.numero}
                    </option>
                  ))}
                </CampoSelect>
              </FormField>
            )}

            {nivel === 'partido' && jornada && (
              <fieldset className="flex flex-col gap-2" disabled={procesando}>
                <legend className="mb-1 font-body text-sm font-medium text-ink">Partidos *</legend>
                {jornada.partidos.length === 0 ? (
                  <p className="font-body text-sm text-text-secondary">Esta jornada no tiene partidos pendientes.</p>
                ) : (
                  jornada.partidos.map((p) => (
                    <label key={p.id} className="flex min-h-11 items-center gap-2 rounded-lg border border-line px-3 font-body text-sm text-ink">
                      <input type="checkbox" checked={partidoIds.includes(p.id)} onChange={() => alternarPartido(p.id)} />
                      <span>
                        {p.local} - {p.visitante}
                      </span>
                      <span className="text-text-secondary">· {diaMesHora(p.fechaHora, zona)}</span>
                    </label>
                  ))
                )}
              </fieldset>
            )}
          </>
        )}

        {error && (
          <p role="alert" className="font-body text-sm text-danger">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <SecondaryButton type="button" onClick={onCerrar} disabled={procesando}>
            Cancelar
          </SecondaryButton>
          <PrimaryButton type="button" onClick={guardar} disabled={procesando || ediciones.length === 0}>
            {procesando ? 'Guardando…' : 'Asignar'}
          </PrimaryButton>
        </div>
      </div>
    </Modal>
  )
}
