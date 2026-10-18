'use client'

import { useState } from 'react'
import Modal from '@/components/ui/Modal'
import FormField from '@/components/ui/FormField'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import type { EdicionLiga, Liga, TemporadaOpcion } from '@/lib/ligas/ligasDeClub'
import {
  ETIQUETA_REGLA_LIGA,
  REGLAS_LIGA_POR_DEFECTO,
  SETS_PARTIDO_PERMITIDOS,
  validarReglasLiga,
  type CampoReglaLiga,
  type ErroresReglasLiga,
} from '@/lib/ligas/reglasLiga'
import { actualizarEdicionLiga, guardarEdicionLiga } from './actions'

const CLASE_CAMPO =
  'h-11 w-full rounded-lg border bg-surface px-3 text-sm font-body text-ink focus:border-club focus:outline-none'

const CAMPOS_NUMERICOS: { campo: Exclude<CampoReglaLiga, 'setsPartido'>; ayuda?: string }[] = [
  { campo: 'puntosSet' },
  { campo: 'puntosSetDecisivo', ayuda: 'Puntos del último set cuando se llega al desempate.' },
  { campo: 'diferenciaMinima', ayuda: 'Ventaja mínima de puntos para cerrar un set.' },
  { campo: 'duracionPartidoMin', ayuda: 'Se usa para reservar la cancha de cada partido.' },
]

type Borrador = Record<CampoReglaLiga, string>

function aBorrador(reglas: EdicionLiga['reglas']): Borrador {
  return {
    setsPartido: String(reglas.setsPartido),
    puntosSet: String(reglas.puntosSet),
    puntosSetDecisivo: String(reglas.puntosSetDecisivo),
    diferenciaMinima: String(reglas.diferenciaMinima),
    duracionPartidoMin: String(reglas.duracionPartidoMin),
  }
}

/**
 * Alta y edición de la edición de una liga en una temporada (feature #828):
 * sus reglas de juego, en un `Modal`. Al crear se elige la temporada (solo
 * las abiertas y sin edición todavía); al editar la temporada queda fija. El
 * formato es solo ida (ida y vuelta es la fase II, #238), así que no se elige.
 */
export default function ModalEdicionLiga({
  liga,
  edicion,
  temporadas,
  onGuardado,
  onCerrar,
}: {
  liga: Liga
  /** `null`: alta de una edición nueva. */
  edicion: EdicionLiga | null
  temporadas: TemporadaOpcion[]
  onGuardado: (mensaje: string) => void
  onCerrar: () => void
}) {
  const disponibles = temporadas.filter((t) => !t.cerrada && !liga.ediciones.some((e) => e.temporadaId === t.id))
  const [temporadaId, setTemporadaId] = useState(disponibles[0]?.id ?? '')
  const [borrador, setBorrador] = useState<Borrador>(aBorrador(edicion?.reglas ?? REGLAS_LIGA_POR_DEFECTO))
  const [errores, setErrores] = useState<ErroresReglasLiga>({})
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function cambiar(campo: CampoReglaLiga, valor: string) {
    setBorrador((anterior) => ({ ...anterior, [campo]: valor }))
    if (errores[campo]) setErrores(({ [campo]: _quitado, ...resto }) => resto)
  }

  async function guardar(evento: React.FormEvent) {
    evento.preventDefault()
    if (guardando) return
    setError(null)
    if (!edicion && !temporadaId) {
      setError('Elige la temporada de la edición.')
      return
    }
    const validacion = validarReglasLiga(borrador)
    if (!validacion.ok) {
      setErrores(validacion.errores)
      return
    }
    setGuardando(true)
    try {
      const respuesta = edicion
        ? await actualizarEdicionLiga(edicion.id, validacion.reglas)
        : await guardarEdicionLiga(liga.id, temporadaId, validacion.reglas)
      if (respuesta.ok) {
        onGuardado(edicion ? 'Edición actualizada.' : 'Edición creada.')
        return
      }
      setError(respuesta.error)
      if (respuesta.errores) setErrores(respuesta.errores)
    } catch {
      setError('No se han podido guardar los cambios. Comprueba la conexión e inténtalo de nuevo.')
    } finally {
      setGuardando(false)
    }
  }

  const sinTemporadas = !edicion && disponibles.length === 0

  return (
    <Modal titulo={edicion ? `Editar edición · ${edicion.temporadaNombre}` : `Nueva edición · ${liga.nombre}`} onCerrar={() => !guardando && onCerrar()} ancho="md" conCerrar>
      <form onSubmit={guardar} noValidate className="flex flex-col gap-4">
        {!edicion && (
          <FormField
            label="Temporada *"
            htmlFor="edicion-temporada"
            helper={sinTemporadas ? 'No hay temporadas abiertas sin una edición de esta liga.' : undefined}
          >
            <select
              id="edicion-temporada"
              value={temporadaId}
              disabled={sinTemporadas}
              onChange={(e) => setTemporadaId(e.target.value)}
              className={`${CLASE_CAMPO} border-line`}
            >
              {disponibles.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.nombre}
                </option>
              ))}
            </select>
          </FormField>
        )}

        <fieldset className="flex flex-col gap-4">
          <legend className="mb-3 font-display text-sm font-bold uppercase tracking-wide text-club">Reglas del partido</legend>
          <FormField label={`${ETIQUETA_REGLA_LIGA.setsPartido} *`} htmlFor="regla-setsPartido" error={errores.setsPartido} helper="Formato solo ida: cada cruce se juega como mucho una vez.">
            <select
              id="regla-setsPartido"
              value={borrador.setsPartido}
              aria-invalid={!!errores.setsPartido}
              onChange={(e) => cambiar('setsPartido', e.target.value)}
              className={`${CLASE_CAMPO} ${errores.setsPartido ? 'border-danger' : 'border-line'}`}
            >
              {SETS_PARTIDO_PERMITIDOS.map((sets) => (
                <option key={sets} value={sets}>
                  {sets}
                </option>
              ))}
            </select>
          </FormField>
          {CAMPOS_NUMERICOS.map(({ campo, ayuda }) => (
            <FormField key={campo} label={`${ETIQUETA_REGLA_LIGA[campo]} *`} htmlFor={`regla-${campo}`} error={errores[campo]} helper={ayuda}>
              <input
                id={`regla-${campo}`}
                type="number"
                inputMode="numeric"
                value={borrador[campo]}
                aria-invalid={!!errores[campo]}
                onChange={(e) => cambiar(campo, e.target.value)}
                className={`${CLASE_CAMPO} ${errores[campo] ? 'border-danger' : 'border-line'}`}
              />
            </FormField>
          ))}
        </fieldset>

        {error && (
          <p role="alert" className="text-sm font-body text-danger">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <SecondaryButton type="button" onClick={onCerrar} disabled={guardando}>
            Cancelar
          </SecondaryButton>
          <PrimaryButton type="submit" disabled={guardando || sinTemporadas}>
            {guardando ? 'Guardando…' : 'Guardar'}
          </PrimaryButton>
        </div>
      </form>
    </Modal>
  )
}
