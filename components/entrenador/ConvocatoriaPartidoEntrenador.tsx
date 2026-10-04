'use client'

import { useEffect, useState } from 'react'
import { Users } from 'lucide-react'
import EmptyState from '@/components/ui/EmptyState'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import StatusBadge from '@/components/ui/StatusBadge'
import type { ConvocatoriaPartido, ResultadoGuardarConvocatoria } from '@/lib/entrenador/convocatoriaPartido'

type ConvocatoriaPartidoEntrenadorProps = {
  partidoId: string
  /** Server Action `cargarConvocatoriaPartido` (app/entrenador/actions.ts); `null` si el partido no es de sus equipos. */
  onCargar: (partidoId: string) => Promise<ConvocatoriaPartido | null>
  /** Server Action `guardarConvocatoriaPartidoEntrenador` (app/entrenador/actions.ts). */
  onGuardar: (partidoId: string, personaIds: string[]) => Promise<ResultadoGuardarConvocatoria>
}

type Carga = { estado: 'cargando' } | { estado: 'error' } | { estado: 'ok'; convocatoria: ConvocatoriaPartido }

/**
 * Convocatoria de un partido en el detalle de "Próximos partidos" del
 * dashboard de Entrenador (feature #546, sin mockup). Va como `pie` de
 * `DetalleProximoPartidoModal` (`sinAsistencia`), en el mismo hueco que
 * ocupa "¿Asistirás?" en la vista Deportista, con la misma composición: `hr`,
 * título en negrita y contenido debajo.
 *
 * Carga la convocatoria al abrirse el detalle (para saber si el botón dice
 * "Generar" o "Editar"); el botón despliega la lista del equipo con una
 * casilla por deportista — sin convocatoria aún, vienen marcadas las que ya
 * confirmaron — y su respuesta actual con el mismo `StatusBadge` que la
 * tarjeta "Próximo partido". Al guardar, quien queda fuera pierde su
 * respuesta (se avisa en el propio texto). No hay "anular": solo editar.
 */
export default function ConvocatoriaPartidoEntrenador({ partidoId, onCargar, onGuardar }: ConvocatoriaPartidoEntrenadorProps) {
  const [carga, setCarga] = useState<Carga>({ estado: 'cargando' })
  const [desplegada, setDesplegada] = useState(false)
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set())
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [guardada, setGuardada] = useState(false)

  useEffect(() => {
    let vigente = true
    onCargar(partidoId)
      .then((convocatoria) => {
        if (vigente) setCarga(convocatoria ? { estado: 'ok', convocatoria } : { estado: 'error' })
      })
      .catch(() => {
        if (vigente) setCarga({ estado: 'error' })
      })
    return () => {
      vigente = false
    }
  }, [partidoId, onCargar])

  function desplegar(convocatoria: ConvocatoriaPartido) {
    setMarcadas(new Set(convocatoria.deportistas.filter((d) => d.convocada).map((d) => d.personaId)))
    setError(null)
    setGuardada(false)
    setDesplegada(true)
  }

  function alternar(personaId: string) {
    setMarcadas((actual) => {
      const nuevas = new Set(actual)
      if (nuevas.has(personaId)) nuevas.delete(personaId)
      else nuevas.add(personaId)
      return nuevas
    })
  }

  async function guardar() {
    setGuardando(true)
    setError(null)
    try {
      const resultado = await onGuardar(partidoId, [...marcadas])
      if (!resultado.ok) {
        setError(resultado.error)
        return
      }
      const recargada = await onCargar(partidoId)
      if (recargada) setCarga({ estado: 'ok', convocatoria: recargada })
      setDesplegada(false)
      setGuardada(true)
    } catch {
      setError('No se ha podido guardar la convocatoria.')
    } finally {
      setGuardando(false)
    }
  }

  return (
    <>
      <hr className="my-4 border-line" />

      <h3 className="font-body text-sm font-bold text-ink">Convocatoria</h3>

      {carga.estado === 'cargando' && <p className="mt-2 font-body text-sm text-text-secondary">Cargando…</p>}

      {carga.estado === 'error' && <p className="mt-2 font-body text-sm text-danger">No se ha podido cargar la convocatoria.</p>}

      {carga.estado === 'ok' && !desplegada && (
        <>
          <p className="mt-2 font-body text-sm text-text-secondary">
            {carga.convocatoria.generada
              ? `${carga.convocatoria.deportistas.filter((d) => d.convocada).length} de ${carga.convocatoria.deportistas.length} deportistas en convocatoria.`
              : 'Sin convocatoria: todo el equipo puede confirmar asistencia.'}
          </p>
          {guardada && <p className="mt-2 font-body text-sm text-success">Convocatoria guardada.</p>}
          <SecondaryButton
            type="button"
            onClick={() => desplegar(carga.convocatoria)}
            className="mt-3 flex w-full items-center justify-center gap-2"
          >
            <Users size={16} strokeWidth={1.75} aria-hidden="true" />
            {carga.convocatoria.generada ? 'Editar convocatoria' : 'Generar convocatoria'}
          </SecondaryButton>
        </>
      )}

      {carga.estado === 'ok' && desplegada && (
        <>
          {carga.convocatoria.deportistas.length === 0 ? (
            <div className="mt-2">
              <EmptyState
                compacta
                icono={<Users size={22} strokeWidth={1.75} className="text-club" />}
                titulo="Sin deportistas"
                descripcion="El equipo no tiene deportistas con alta activa."
              />
            </div>
          ) : (
            <>
              <p className="mt-2 font-body text-sm text-text-secondary">
                Marca a las deportistas convocadas. Quien quede fuera perderá su respuesta de asistencia.
              </p>
              <ul className="mt-2 rounded-lg border border-line">
                {carga.convocatoria.deportistas.map((d) => (
                  <li key={d.personaId} className="border-b border-line last:border-b-0">
                    <label className="flex cursor-pointer items-center gap-3 px-3 py-2.5 font-body text-sm text-ink">
                      <input
                        type="checkbox"
                        checked={marcadas.has(d.personaId)}
                        onChange={() => alternar(d.personaId)}
                        className="rounded border-line"
                      />
                      <span className="min-w-0 flex-1 truncate">{d.nombre}</span>
                      {d.respuesta && (
                        <StatusBadge
                          label={d.respuesta === 'confirmado' ? 'Confirmado' : 'No asiste'}
                          tono={d.respuesta === 'confirmado' ? 'exito' : 'error'}
                        />
                      )}
                    </label>
                  </li>
                ))}
              </ul>
              <p className="mt-2 font-body text-xs text-text-secondary">
                {marcadas.size} de {carga.convocatoria.deportistas.length} en convocatoria
              </p>
            </>
          )}

          {error && <p className="mt-3 font-body text-sm text-danger">{error}</p>}

          <div className="mt-4 grid grid-cols-2 gap-2">
            <SecondaryButton type="button" onClick={() => setDesplegada(false)} disabled={guardando}>
              Cancelar
            </SecondaryButton>
            <PrimaryButton
              type="button"
              onClick={guardar}
              disabled={guardando || carga.convocatoria.deportistas.length === 0}
            >
              {guardando ? 'Guardando…' : 'Guardar'}
            </PrimaryButton>
          </div>
        </>
      )}
    </>
  )
}
