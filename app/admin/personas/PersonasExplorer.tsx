'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { User, Users, Home, Whistle } from 'lucide-react'
import AdminPageHeader from '@/components/ui/AdminPageHeader'
import SegmentTabs from '@/components/ui/SegmentTabs'
import FilterBar from '@/components/ui/FilterBar'
import Modal from '@/components/ui/Modal'
import { CATEGORIAS } from '@/lib/clasificacionEquipos'
import FormularioEntrenador from './FormularioEntrenador'
import FormularioDeportista from './FormularioDeportista'
import ModalAltaCompletada, { type AltaCompletada } from './ModalAltaCompletada'
import FormularioFamilia from './FormularioFamilia'
import { type PersonaVinculable } from './SelectorPersonaExistente'
import TablaEntrenadores from './pestanas/TablaEntrenadores'
import TablaArbitros from './pestanas/TablaArbitros'
import TablaDeportistas from './pestanas/TablaDeportistas'
import TablaFamilias from './pestanas/TablaFamilias'
import {
  TODOS,
  ESTADO_OPCIONES,
  ESTADO_OPCIONES_PERSONAS,
  coincideBusqueda,
  coincideBusquedaFamilia,
  estadoFiltro,
  opcionesDe,
} from './personasFiltros'
import type { Arbitro, Deportista, Entrenador, Familia } from '@/lib/personas/listadoPersonas'

export type { Arbitro, Deportista, Entrenador, Familia }

type PersonasExplorerProps = {
  entrenadoresIniciales: Entrenador[]
  arbitrosIniciales?: Arbitro[]
  deportistasIniciales: Deportista[]
  familiasIniciales: Familia[]
  deportistasDisponibles: { id: string; nombre: string }[]
  personasVinculables: PersonaVinculable[]
  /** Permiso `gestionarAdministradores` (feature #581): ofrecer el alta de admins y secretarias. */
  puedeAltaAdministracion?: boolean
  /** `gestionarPersonas` + `gestionarDeportivo` (feature #637): ofrecer "Importar CSV" en Deportistas. */
  puedeImportarDeportistas?: boolean
  error: string | null
}

type Pestana = 'entrenadores' | 'arbitros' | 'deportistas' | 'familias'

const FILTROS_INICIALES = { equipo: TODOS, temporada: TODOS, estado: TODOS, categoria: TODOS, competicion: TODOS }

export default function PersonasExplorer({
  entrenadoresIniciales,
  arbitrosIniciales = [],
  deportistasIniciales,
  familiasIniciales,
  deportistasDisponibles,
  personasVinculables,
  puedeAltaAdministracion = false,
  puedeImportarDeportistas = false,
  error,
}: PersonasExplorerProps) {
  const router = useRouter()
  const [pestana, setPestana] = useState<Pestana>('entrenadores')
  const [busqueda, setBusqueda] = useState('')
  const [filtros, setFiltros] = useState<Record<string, string>>(FILTROS_INICIALES)
  const [modalAltaAbierto, setModalAltaAbierto] = useState(false)
  const [altaCompletada, setAltaCompletada] = useState<AltaCompletada | null>(null)
  const [procesandoId, setProcesandoId] = useState<string | null>(null)

  function cambiarPestana(id: string) {
    setPestana(id as Pestana)
    setBusqueda('')
    setFiltros(FILTROS_INICIALES)
  }

  const entrenadoresFiltrados = useMemo(
    () =>
      entrenadoresIniciales.filter(
        (e) =>
          coincideBusqueda(e.nombre, e.email, e.username, busqueda) &&
          (filtros.equipo === TODOS || e.equipos.includes(filtros.equipo)) &&
          (filtros.temporada === TODOS || e.temporadas.includes(filtros.temporada)) &&
          (filtros.estado === TODOS || filtros.estado === estadoFiltro(e))
      ),
    [entrenadoresIniciales, busqueda, filtros]
  )

  const arbitrosFiltrados = useMemo(
    () =>
      arbitrosIniciales.filter(
        (a) =>
          coincideBusqueda(a.nombre, a.email, a.username, busqueda) &&
          (filtros.competicion === TODOS || a.competiciones.includes(filtros.competicion)) &&
          (filtros.estado === TODOS || filtros.estado === estadoFiltro(a))
      ),
    [arbitrosIniciales, busqueda, filtros]
  )

  const deportistasFiltrados = useMemo(
    () =>
      deportistasIniciales.filter(
        (d) =>
          coincideBusqueda(d.nombre, d.email, d.username, busqueda) &&
          (filtros.equipo === TODOS || d.equipos.includes(filtros.equipo)) &&
          (filtros.temporada === TODOS || d.temporadas.includes(filtros.temporada)) &&
          (filtros.categoria === TODOS || d.categorias.includes(filtros.categoria)) &&
          (filtros.estado === TODOS || filtros.estado === estadoFiltro(d))
      ),
    [deportistasIniciales, busqueda, filtros]
  )

  const familiasFiltradas = useMemo(
    () =>
      familiasIniciales.filter(
        (f) =>
          coincideBusquedaFamilia(f, busqueda) &&
          (filtros.equipo === TODOS || f.equipos.includes(filtros.equipo)) &&
          (filtros.temporada === TODOS || f.temporadas.includes(filtros.temporada)) &&
          (filtros.estado === TODOS || (filtros.estado === 'activo') === f.activo)
      ),
    [familiasIniciales, busqueda, filtros]
  )

  function alCerrarAlta() {
    setModalAltaAbierto(false)
    // refresh-cliente: viene de un `fetch` a un Route Handler; `refresh()` solo funciona dentro de una Server Action
    router.refresh()
  }

  const contenidoPorPestana = {
    entrenadores: {
      botonLabel: 'Nuevo entrenador',
      buscarPlaceholder: 'Buscar entrenador…',
      filas: entrenadoresFiltrados,
      filtros: [
        { id: 'equipo', etiqueta: 'Equipo', opciones: opcionesDe(entrenadoresIniciales.flatMap((e) => e.equipos), 'Todos') },
        { id: 'temporada', etiqueta: 'Temporada', opciones: opcionesDe(entrenadoresIniciales.flatMap((e) => e.temporadas), 'Todas') },
        { id: 'estado', etiqueta: 'Estado', opciones: ESTADO_OPCIONES_PERSONAS },
      ],
      formulario: <FormularioEntrenador puedeAltaAdministracion={puedeAltaAdministracion} />,
    },
    arbitros: {
      botonLabel: 'Nuevo árbitro',
      buscarPlaceholder: 'Buscar árbitro…',
      filas: arbitrosFiltrados,
      filtros: [
        { id: 'competicion', etiqueta: 'Competición', opciones: opcionesDe(arbitrosIniciales.flatMap((a) => a.competiciones), 'Todas') },
        { id: 'estado', etiqueta: 'Estado', opciones: ESTADO_OPCIONES_PERSONAS },
      ],
      formulario: <FormularioEntrenador rolFijo="arbitro" />,
    },
    deportistas: {
      botonLabel: 'Nuevo deportista',
      buscarPlaceholder: 'Buscar deportista…',
      filas: deportistasFiltrados,
      filtros: [
        { id: 'temporada', etiqueta: 'Temporada', opciones: opcionesDe(deportistasIniciales.flatMap((d) => d.temporadas), 'Todas') },
        { id: 'categoria', etiqueta: 'Categoría', opciones: [{ value: TODOS, label: 'Todas' }, ...CATEGORIAS.map((c) => ({ value: c.valor, label: c.etiqueta }))] },
        { id: 'equipo', etiqueta: 'Equipo', opciones: opcionesDe(deportistasIniciales.flatMap((d) => d.equipos), 'Todos') },
        { id: 'estado', etiqueta: 'Estado', opciones: ESTADO_OPCIONES_PERSONAS },
      ],
      formulario: (
        <FormularioDeportista
          onAltaCompletada={(alta) => {
            setModalAltaAbierto(false)
            setAltaCompletada(alta)
          }}
        />
      ),
    },
    familias: {
      botonLabel: 'Nueva familia',
      buscarPlaceholder: 'Buscar familia…',
      filas: familiasFiltradas,
      filtros: [
        { id: 'equipo', etiqueta: 'Equipo', opciones: opcionesDe(familiasIniciales.flatMap((f) => f.equipos), 'Todos') },
        { id: 'temporada', etiqueta: 'Temporada', opciones: opcionesDe(familiasIniciales.flatMap((f) => f.temporadas), 'Todas') },
        { id: 'estado', etiqueta: 'Estado', opciones: ESTADO_OPCIONES },
      ],
      formulario: <FormularioFamilia deportistasDisponibles={deportistasDisponibles} personasVinculables={personasVinculables} />,
    },
  } as const

  const actual = contenidoPorPestana[pestana]
  const estadoProcesando = { procesandoId, setProcesandoId }

  return (
    <div className="flex flex-col gap-6">
      <AdminPageHeader
        titulo="Personas"
        subtitulo="Gestiona todo el equipo del club"
        buscarValor={busqueda}
        buscarPlaceholder={actual.buscarPlaceholder}
        onBuscarChange={setBusqueda}
        botonLabel={actual.botonLabel}
        onBotonClick={() => setModalAltaAbierto(true)}
        accionSecundaria={
          pestana === 'deportistas' && puedeImportarDeportistas
            ? { label: 'Importar CSV', onClick: () => router.push('/admin/personas/importar') }
            : undefined
        }
      />

      <SegmentTabs
        variante="bloque"
        activa={pestana}
        onCambiar={cambiarPestana}
        opciones={[
          { id: 'entrenadores', etiqueta: 'Entrenadores', icono: <User size={20} strokeWidth={1.75} /> },
          { id: 'arbitros', etiqueta: 'Árbitros', icono: <Whistle size={20} strokeWidth={1.75} /> },
          { id: 'deportistas', etiqueta: 'Deportistas', icono: <Users size={20} strokeWidth={1.75} /> },
          { id: 'familias', etiqueta: 'Familias', icono: <Home size={20} strokeWidth={1.75} /> },
        ]}
      />

      <FilterBar
        filtros={actual.filtros}
        valores={filtros}
        onCambiar={(id, valor) => setFiltros((f) => ({ ...f, [id]: valor }))}
        resultados={actual.filas.length}
      />

      {error && <p className="text-sm font-body text-danger">No se han podido cargar las personas: {error}</p>}

      {!error && pestana === 'entrenadores' && <TablaEntrenadores filas={entrenadoresFiltrados} {...estadoProcesando} />}
      {!error && pestana === 'arbitros' && <TablaArbitros filas={arbitrosFiltrados} {...estadoProcesando} />}
      {!error && pestana === 'deportistas' && <TablaDeportistas filas={deportistasFiltrados} {...estadoProcesando} />}
      {!error && pestana === 'familias' && <TablaFamilias filas={familiasFiltradas} {...estadoProcesando} />}

      {modalAltaAbierto && (
        <Modal titulo={actual.botonLabel} onCerrar={alCerrarAlta} conCerrar>
          {actual.formulario}
        </Modal>
      )}
      {altaCompletada && <ModalAltaCompletada alta={altaCompletada} onCerrar={() => setAltaCompletada(null)} />}
    </div>
  )
}
