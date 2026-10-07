'use client'

import { useEffect, useState, type ReactNode } from 'react'
import { Users } from 'lucide-react'
import EmptyState from '@/components/ui/EmptyState'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import StatusBadge from '@/components/ui/StatusBadge'
import { CATEGORIAS, etiquetaDe } from '@/lib/clasificacionEquipos'
import type {
  ConvocatoriaPartido,
  DeportistaConvocatoria,
  DeportistaOtroEquipo,
  ResultadoGuardarConvocatoria,
} from '@/lib/entrenador/convocatoriaPartido'

type ConvocatoriaPartidoEntrenadorProps = {
  partidoId: string
  /** Server Action `cargarConvocatoriaPartido` (app/entrenador/actions.ts); `null` si el partido no es de sus equipos. */
  onCargar: (partidoId: string) => Promise<ConvocatoriaPartido | null>
  /** Server Action `guardarConvocatoriaPartidoEntrenador` (app/entrenador/actions.ts). */
  onGuardar: (partidoId: string, personaIds: string[]) => Promise<ResultadoGuardarConvocatoria>
  /** Server Action `cargarConvocablesOtrosEquipos` (app/entrenador/actions.ts, feature #630); sin ella no se ofrece buscar en otros equipos. */
  onBuscarOtrosEquipos?: (partidoId: string) => Promise<DeportistaOtroEquipo[] | null>
}

type Carga = { estado: 'cargando' } | { estado: 'error' } | { estado: 'ok'; convocatoria: ConvocatoriaPartido }

type CargaOtros = { estado: 'cerrada' } | { estado: 'cargando' } | { estado: 'error' } | { estado: 'ok'; deportistas: DeportistaOtroEquipo[] }

const AVISO_SOLAPE: Record<NonNullable<DeportistaOtroEquipo['solape']>, string> = {
  partido: 'Tiene partido con su equipo a esa hora',
  entrenamiento: 'Tiene entrenamiento con su equipo a esa hora',
}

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
 *
 * Feature #630: bajo la lista del equipo, "Buscar deportistas de otros
 * equipos" carga las convocables de categorías inferiores (mismas filas, con
 * su equipo y categoría y, si su equipo tiene algo a esa hora, un aviso que
 * no impide convocarla). Las ya convocadas de otros equipos se listan
 * siempre, aunque no se busque, para no perderlas al editar.
 */
export default function ConvocatoriaPartidoEntrenador({ partidoId, onCargar, onGuardar, onBuscarOtrosEquipos }: ConvocatoriaPartidoEntrenadorProps) {
  const [carga, setCarga] = useState<Carga>({ estado: 'cargando' })
  const [desplegada, setDesplegada] = useState(false)
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set())
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [guardada, setGuardada] = useState(false)
  const [otros, setOtros] = useState<CargaOtros>({ estado: 'cerrada' })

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
    setMarcadas(
      new Set([...convocatoria.deportistas, ...convocatoria.otrosEquipos].filter((d) => d.convocada).map((d) => d.personaId))
    )
    setError(null)
    setGuardada(false)
    setOtros({ estado: 'cerrada' })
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

  async function alternarOtrosEquipos(buscar: boolean) {
    if (!buscar || !onBuscarOtrosEquipos) {
      setOtros({ estado: 'cerrada' })
      return
    }
    setOtros({ estado: 'cargando' })
    try {
      const deportistas = await onBuscarOtrosEquipos(partidoId)
      setOtros(deportistas ? { estado: 'ok', deportistas } : { estado: 'error' })
    } catch {
      setOtros({ estado: 'error' })
    }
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
              ? `${carga.convocatoria.deportistas.filter((d) => d.convocada).length} de ${carga.convocatoria.deportistas.length} deportistas en convocatoria${textoOtrosEquipos(carga.convocatoria.otrosEquipos.length)}.`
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
        <ListaDesplegada
          convocatoria={carga.convocatoria}
          marcadas={marcadas}
          otros={otros}
          buscarDisponible={Boolean(onBuscarOtrosEquipos)}
          guardando={guardando}
          error={error}
          onAlternar={alternar}
          onAlternarOtrosEquipos={alternarOtrosEquipos}
          onCancelar={() => setDesplegada(false)}
          onGuardar={guardar}
        />
      )}
    </>
  )
}

function textoOtrosEquipos(n: number): string {
  return n > 0 ? ` (+${n} de otros equipos)` : ''
}

type ListaDesplegadaProps = {
  convocatoria: ConvocatoriaPartido
  marcadas: Set<string>
  otros: CargaOtros
  buscarDisponible: boolean
  guardando: boolean
  error: string | null
  onAlternar: (personaId: string) => void
  onAlternarOtrosEquipos: (buscar: boolean) => void
  onCancelar: () => void
  onGuardar: () => void
}

function ListaDesplegada({
  convocatoria,
  marcadas,
  otros,
  buscarDisponible,
  guardando,
  error,
  onAlternar,
  onAlternarOtrosEquipos,
  onCancelar,
  onGuardar,
}: ListaDesplegadaProps) {
  const plantilla = convocatoria.deportistas
  // Las ya convocadas primero (vienen de la convocatoria guardada); al buscar,
  // se suman las convocables que no estuvieran ya — con su aviso de solape.
  const deOtrosEquipos: DeportistaOtroEquipo[] =
    otros.estado === 'ok'
      ? [
          ...convocatoria.otrosEquipos.filter((g) => !otros.deportistas.some((d) => d.personaId === g.personaId)),
          ...otros.deportistas,
        ]
      : convocatoria.otrosEquipos
  const marcadasPlantilla = plantilla.filter((d) => marcadas.has(d.personaId)).length
  const marcadasOtros = deOtrosEquipos.filter((d) => marcadas.has(d.personaId)).length

  return (
    <>
      {plantilla.length === 0 ? (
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
            {plantilla.map((d) => (
              <FilaDeportista key={d.personaId} deportista={d} marcada={marcadas.has(d.personaId)} onAlternar={onAlternar} />
            ))}
          </ul>
          <p className="mt-2 font-body text-xs text-text-secondary">
            {marcadasPlantilla} de {plantilla.length} en convocatoria{textoOtrosEquipos(marcadasOtros)}
          </p>
        </>
      )}

      {buscarDisponible && (
        <label className="mt-4 flex cursor-pointer items-center gap-3 font-body text-sm text-ink">
          <input
            type="checkbox"
            checked={otros.estado !== 'cerrada'}
            onChange={(e) => onAlternarOtrosEquipos(e.target.checked)}
            className="rounded border-line"
          />
          Buscar deportistas de otros equipos
        </label>
      )}

      {otros.estado === 'cargando' && <p className="mt-2 font-body text-sm text-text-secondary">Buscando…</p>}
      {otros.estado === 'error' && <p className="mt-2 font-body text-sm text-danger">No se han podido cargar las deportistas de otros equipos.</p>}

      {deOtrosEquipos.length > 0 ? (
        <>
          <p className="mt-3 font-body text-sm font-bold text-ink">De otros equipos</p>
          <ul className="mt-2 rounded-lg border border-line">
            {deOtrosEquipos.map((d) => (
              <FilaDeportista key={d.personaId} deportista={d} marcada={marcadas.has(d.personaId)} onAlternar={onAlternar}>
                <span className="block truncate text-xs text-text-secondary">
                  {[d.equipoNombre, d.categoria ? etiquetaDe(CATEGORIAS, d.categoria) : null].filter(Boolean).join(' · ') || 'Sin equipo esta temporada'}
                </span>
                {d.solape && (
                  <span className="mt-1 block">
                    <StatusBadge label={AVISO_SOLAPE[d.solape]} tono="advertencia" />
                  </span>
                )}
              </FilaDeportista>
            ))}
          </ul>
        </>
      ) : (
        otros.estado === 'ok' && (
          <div className="mt-2">
            <EmptyState
              compacta
              icono={<Users size={22} strokeWidth={1.75} className="text-club" />}
              titulo="Sin deportistas convocables"
              descripcion="Ningún otro equipo de categoría inferior, mismo organizador y género tiene deportistas con alta activa."
            />
          </div>
        )
      )}

      {error && <p className="mt-3 font-body text-sm text-danger">{error}</p>}

      <div className="mt-4 grid grid-cols-2 gap-2">
        <SecondaryButton type="button" onClick={onCancelar} disabled={guardando}>
          Cancelar
        </SecondaryButton>
        <PrimaryButton type="button" onClick={onGuardar} disabled={guardando || (plantilla.length === 0 && deOtrosEquipos.length === 0)}>
          {guardando ? 'Guardando…' : 'Guardar'}
        </PrimaryButton>
      </div>
    </>
  )
}

function FilaDeportista({
  deportista,
  marcada,
  onAlternar,
  children,
}: {
  deportista: DeportistaConvocatoria
  marcada: boolean
  onAlternar: (personaId: string) => void
  children?: ReactNode
}) {
  return (
    <li className="border-b border-line last:border-b-0">
      <label className="flex cursor-pointer items-center gap-3 px-3 py-2.5 font-body text-sm text-ink">
        <input type="checkbox" checked={marcada} onChange={() => onAlternar(deportista.personaId)} className="rounded border-line" />
        <span className="min-w-0 flex-1">
          <span className="block truncate">{deportista.nombre}</span>
          {children}
        </span>
        {deportista.respuesta && (
          <StatusBadge
            label={deportista.respuesta === 'confirmado' ? 'Confirmado' : 'No asiste'}
            tono={deportista.respuesta === 'confirmado' ? 'exito' : 'error'}
          />
        )}
      </label>
    </li>
  )
}
