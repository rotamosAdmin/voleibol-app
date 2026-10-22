'use client'

import { useEffect, useState } from 'react'
import FormField from '@/components/ui/FormField'
import { explorarCatalogoAction, buscarCompeticionPorIdAction, type NivelCatalogoCompleto } from '../competicionesCatalogoActions'
import type { CompeticionCatalogoDTO, OpcionCatalogoExterno } from '@/lib/competiciones/proveedores/CompetitionProvider'

type ExploradorCatalogoCompletoProps = {
  proveedorId: string
  onEncontrada: (competicion: CompeticionCatalogoDTO) => void
  onCancelar: () => void
}

type NivelSelectProps = {
  id: string
  label: string
  valor: string
  opciones: OpcionCatalogoExterno[]
  onChange: (id: string) => void
  disabled?: boolean
}

function NivelSelect({ id, label, valor, opciones, onChange, disabled }: NivelSelectProps) {
  return (
    <FormField label={label} htmlFor={id}>
      <select
        id={id}
        value={valor}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled || opciones.length === 0}
        className="h-11 w-full rounded-lg border border-line bg-surface px-3 text-sm font-body focus:border-club focus:outline-none disabled:opacity-50"
      >
        <option value="">Selecciona…</option>
        {opciones.map((o) => (
          <option key={o.id} value={o.id}>
            {o.nombre}
          </option>
        ))}
      </select>
    </FormField>
  )
}

/**
 * Exploración en cascada del catálogo COMPLETO de un proveedor (issue #524)
 * — Tipo → Competición → División → Fase → Grupo, igual que el propio
 * buscador público de la federación (fmvoley.com/clasificaciones-y-resultados):
 * vía de escape cuando "Actualizar catálogo" (limitado a lo que el proveedor
 * asocia al club) no trae una competición que el club sí tiene de verdad.
 * Sin campos de texto libre ni ids que el admin tenga que conocer — solo
 * elegir de listas cortas, un nivel a la vez. Deliberadamente NO carga el
 * catálogo entero de golpe: comprobado contra la API real de FMVB, un solo
 * tipo de competición ("Federadas") ya son ~275 grupos en 167 llamadas
 * encadenadas.
 *
 * Al elegir el grupo final, se resuelve y cachea con
 * `buscarCompeticionPorIdAction()` — el mismo mecanismo que ya usa
 * `FormularioCompeticion` para el catálogo normal, así que la competición
 * queda disponible en el desplegable de siempre tras refrescar.
 */
export default function ExploradorCatalogoCompleto({ proveedorId, onEncontrada, onCancelar }: ExploradorCatalogoCompletoProps) {
  const [tipos, setTipos] = useState<OpcionCatalogoExterno[]>([])
  const [competiciones, setCompeticiones] = useState<OpcionCatalogoExterno[]>([])
  const [divisiones, setDivisiones] = useState<OpcionCatalogoExterno[]>([])
  const [fases, setFases] = useState<OpcionCatalogoExterno[]>([])
  const [grupos, setGrupos] = useState<OpcionCatalogoExterno[]>([])

  const [tipoId, setTipoId] = useState('')
  const [competicionId, setCompeticionId] = useState('')
  const [divisionId, setDivisionId] = useState('')
  const [faseId, setFaseId] = useState('')
  const [grupoId, setGrupoId] = useState('')

  // Arranca cargando: al montar se piden los tipos (efecto de abajo).
  const [cargando, setCargando] = useState(true)
  const [aplicando, setAplicando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function cargarOpciones(nivel: NivelCatalogoCompleto, idPadre: string): Promise<OpcionCatalogoExterno[]> {
    setCargando(true)
    setError(null)
    const resultado = await explorarCatalogoAction(proveedorId, nivel, idPadre)
    setCargando(false)
    if (!resultado.ok) {
      setError(resultado.error)
      return []
    }
    return resultado.opciones
  }

  // Solo al montar — proveedorId no cambia mientras este componente vive
  // (FormularioCompeticion lo desmonta al cerrar el explorador). El estado
  // se actualiza solo en la respuesta, no de forma síncrona en el efecto
  // (techdebt #760, react-hooks/set-state-in-effect).
  useEffect(() => {
    let cancelado = false
    explorarCatalogoAction(proveedorId, 'tipos', '').then((resultado) => {
      if (cancelado) return
      setCargando(false)
      if (resultado.ok) setTipos(resultado.opciones)
      else setError(resultado.error)
    })
    return () => {
      cancelado = true
    }
  }, [proveedorId])

  async function elegirTipo(id: string) {
    setTipoId(id)
    setCompeticionId('')
    setDivisionId('')
    setFaseId('')
    setGrupoId('')
    setCompeticiones([])
    setDivisiones([])
    setFases([])
    setGrupos([])
    if (id) setCompeticiones(await cargarOpciones('competiciones', id))
  }

  async function elegirCompeticion(id: string) {
    setCompeticionId(id)
    setDivisionId('')
    setFaseId('')
    setGrupoId('')
    setDivisiones([])
    setFases([])
    setGrupos([])
    if (id) setDivisiones(await cargarOpciones('divisiones', id))
  }

  async function elegirDivision(id: string) {
    setDivisionId(id)
    setFaseId('')
    setGrupoId('')
    setFases([])
    setGrupos([])
    if (id) setFases(await cargarOpciones('fases', id))
  }

  async function elegirFase(id: string) {
    setFaseId(id)
    setGrupoId('')
    setGrupos([])
    if (id) setGrupos(await cargarOpciones('grupos', id))
  }

  async function elegirGrupo(idElegido: string) {
    setGrupoId(idElegido)
    if (!idElegido) return
    setError(null)
    setAplicando(true)
    const resultado = await buscarCompeticionPorIdAction(proveedorId, idElegido)
    setAplicando(false)
    if (!resultado.ok) {
      setError(resultado.error)
      return
    }
    onEncontrada(resultado.competicion)
  }

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-line p-3">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium font-body text-ink">Buscar en el catálogo completo de la federación</p>
        <button type="button" onClick={onCancelar} className="font-body text-sm text-text-secondary underline">
          Cancelar
        </button>
      </div>

      <NivelSelect id="explorador-tipo" label="Tipo" valor={tipoId} opciones={tipos} onChange={elegirTipo} />

      {tipoId && (
        <NivelSelect id="explorador-competicion" label="Competición" valor={competicionId} opciones={competiciones} onChange={elegirCompeticion} />
      )}

      {competicionId && (
        <NivelSelect id="explorador-division" label="División" valor={divisionId} opciones={divisiones} onChange={elegirDivision} />
      )}

      {divisionId && <NivelSelect id="explorador-fase" label="Fase" valor={faseId} opciones={fases} onChange={elegirFase} />}

      {faseId && (
        <NivelSelect id="explorador-grupo" label="Grupo" valor={grupoId} opciones={grupos} onChange={elegirGrupo} disabled={aplicando} />
      )}

      {(cargando || aplicando) && <p className="font-body text-sm text-text-secondary">Cargando…</p>}
      {error && <p className="font-body text-sm text-danger">{error}</p>}
    </div>
  )
}
