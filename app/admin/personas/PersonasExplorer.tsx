'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { User, Users, Home, Pencil, KeyRound, Trash2, RotateCcw, Phone, TriangleAlert } from 'lucide-react'
import AdminPageHeader from '@/components/ui/AdminPageHeader'
import SegmentTabs from '@/components/ui/SegmentTabs'
import FilterBar from '@/components/ui/FilterBar'
import DataTable, { type DataTableColumna } from '@/components/ui/DataTable'
import DataCard, { type DataCardDato } from '@/components/ui/DataCard'
import StatusBadge from '@/components/ui/StatusBadge'
import Modal from '@/components/ui/Modal'
import { CATEGORIAS, etiquetaDe } from '@/lib/clasificacionEquipos'
import { formatoFecha } from '@/lib/formatoFecha'
import FormularioEntrenador from './FormularioEntrenador'
import FormularioJugador from './FormularioJugador'
import FormularioFamilia from './FormularioFamilia'
import ModalEditarDatosPersonales from './ModalEditarDatosPersonales'
import { alternarActivoPersona, enviarEnlaceRestablecerContrasenaPersona } from './actions'

export type Entrenador = {
  id: string
  nombre: string
  telefono: string | null
  dni: string | null
  email_contacto: string | null
  direccion: string | null
  foto_url: string | null
  email: string
  activo: boolean
  ultimo_login_en: string | null
  equipos: string[]
  temporadas: string[]
  incidencias: number
}

export type Deportista = {
  id: string
  nombre: string
  telefono: string | null
  dni: string | null
  email_contacto: string | null
  direccion: string | null
  foto_url: string | null
  email: string
  activo: boolean
  ultimo_login_en: string | null
  equipos: string[]
  categorias: string[]
  temporadas: string[]
}

export type Familia = {
  id: string
  nombre: string
  telefono: string | null
  dni: string | null
  email_contacto: string | null
  direccion: string | null
  foto_url: string | null
  email: string
  activo: boolean
  ultimo_login_en: string | null
  hijos: string[]
  equipos: string[]
  temporadas: string[]
}

type Persona = Entrenador | Deportista | Familia

type PersonasExplorerProps = {
  entrenadoresIniciales: Entrenador[]
  deportistasIniciales: Deportista[]
  familiasIniciales: Familia[]
  jugadoresDisponibles: { id: string; nombre: string }[]
  error: string | null
}

type Pestana = 'entrenadores' | 'deportistas' | 'familias'

const TODOS = 'todos'

function iniciales(nombre: string) {
  return nombre.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase()
}

function coincideBusqueda(nombre: string, email: string, busqueda: string) {
  if (!busqueda.trim()) return true
  const q = busqueda.trim().toLowerCase()
  return nombre.toLowerCase().includes(q) || email.toLowerCase().includes(q)
}

function opcionesDe(valores: (string | null)[], etiquetaTodos: string) {
  const unicos = Array.from(new Set(valores.filter((v): v is string => !!v))).sort()
  return [{ value: TODOS, label: etiquetaTodos }, ...unicos.map((v) => ({ value: v, label: v }))]
}

export default function PersonasExplorer({
  entrenadoresIniciales,
  deportistasIniciales,
  familiasIniciales,
  jugadoresDisponibles,
  error,
}: PersonasExplorerProps) {
  const router = useRouter()
  const [pestana, setPestana] = useState<Pestana>('entrenadores')
  const [busqueda, setBusqueda] = useState('')
  const [filtros, setFiltros] = useState<Record<string, string>>({ equipo: TODOS, temporada: TODOS, estado: TODOS, categoria: TODOS })
  const [modalAltaAbierto, setModalAltaAbierto] = useState(false)
  const [edicion, setEdicion] = useState<Persona | null>(null)
  const [procesandoId, setProcesandoId] = useState<string | null>(null)
  const [enlaceEnviadoId, setEnlaceEnviadoId] = useState<string | null>(null)

  function cambiarPestana(id: string) {
    setPestana(id as Pestana)
    setBusqueda('')
    setFiltros({ equipo: TODOS, temporada: TODOS, estado: TODOS, categoria: TODOS })
  }

  const entrenadoresFiltrados = useMemo(
    () =>
      entrenadoresIniciales.filter(
        (e) =>
          coincideBusqueda(e.nombre, e.email, busqueda) &&
          (filtros.equipo === TODOS || e.equipos.includes(filtros.equipo)) &&
          (filtros.temporada === TODOS || e.temporadas.includes(filtros.temporada)) &&
          (filtros.estado === TODOS || (filtros.estado === 'activo') === e.activo)
      ),
    [entrenadoresIniciales, busqueda, filtros]
  )

  const deportistasFiltrados = useMemo(
    () =>
      deportistasIniciales.filter(
        (d) =>
          coincideBusqueda(d.nombre, d.email, busqueda) &&
          (filtros.equipo === TODOS || d.equipos.includes(filtros.equipo)) &&
          (filtros.temporada === TODOS || d.temporadas.includes(filtros.temporada)) &&
          (filtros.categoria === TODOS || d.categorias.includes(filtros.categoria)) &&
          (filtros.estado === TODOS || (filtros.estado === 'activo') === d.activo)
      ),
    [deportistasIniciales, busqueda, filtros]
  )

  const familiasFiltradas = useMemo(
    () =>
      familiasIniciales.filter(
        (f) =>
          coincideBusqueda(f.nombre, f.email, busqueda) &&
          (filtros.equipo === TODOS || f.equipos.includes(filtros.equipo)) &&
          (filtros.temporada === TODOS || f.temporadas.includes(filtros.temporada)) &&
          (filtros.estado === TODOS || (filtros.estado === 'activo') === f.activo)
      ),
    [familiasIniciales, busqueda, filtros]
  )

  const ESTADO_OPCIONES = [
    { value: TODOS, label: 'Todos' },
    { value: 'activo', label: 'Activo' },
    { value: 'inactivo', label: 'Inactivo' },
  ]

  function accionesFila(persona: Persona) {
    const enviando = procesandoId === persona.id
    return (
      <>
        <button
          type="button"
          onClick={() => {
            // Entrenadores (issue #297) y Deportistas (issue #300) tienen
            // ficha dedicada — el lápiz lleva ahí igual que la fila, en vez
            // de editar en un modal sobre la lista; los campos solo se
            // editan ya desde la ficha. Familias aún no tiene ficha, sigue
            // con el modal.
            if (pestana === 'entrenadores') router.push(`/admin/personas/entrenadores/${persona.id}`)
            else if (pestana === 'deportistas') router.push(`/admin/personas/deportistas/${persona.id}`)
            else setEdicion(persona)
          }}
          className="rounded-lg p-1.5 text-text-secondary hover:bg-marfil hover:text-ink"
          aria-label="Editar"
        >
          <Pencil size={16} />
        </button>
        <button
          type="button"
          disabled={enviando}
          onClick={async () => {
            setProcesandoId(persona.id)
            const resultado = await enviarEnlaceRestablecerContrasenaPersona(persona.email)
            setProcesandoId(null)
            if (resultado.ok) {
              setEnlaceEnviadoId(persona.id)
              setTimeout(() => setEnlaceEnviadoId(null), 4000)
            }
          }}
          className="rounded-lg p-1.5 text-text-secondary hover:bg-marfil hover:text-ink disabled:opacity-50"
          aria-label="Restablecer contraseña"
          title={enlaceEnviadoId === persona.id ? 'Enlace enviado' : 'Restablecer contraseña'}
        >
          <KeyRound size={16} />
        </button>
        <button
          type="button"
          disabled={enviando}
          onClick={async () => {
            setProcesandoId(persona.id)
            const resultado = await alternarActivoPersona(persona.id, !persona.activo)
            setProcesandoId(null)
            if (resultado.ok) router.refresh()
          }}
          className={`rounded-lg p-1.5 hover:bg-marfil disabled:opacity-50 ${persona.activo ? 'text-danger hover:text-danger' : 'text-success hover:text-success'}`}
          aria-label={persona.activo ? 'Desactivar' : 'Reactivar'}
          title={persona.activo ? 'Desactivar' : 'Reactivar'}
        >
          {persona.activo ? <Trash2 size={16} /> : <RotateCcw size={16} />}
        </button>
      </>
    )
  }

  function celdaNombre(persona: Persona, subtitulo: string) {
    return (
      <div className="flex items-center gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-info/10 text-xs font-medium text-info">
          {iniciales(persona.nombre)}
        </div>
        <div>
          <p className="font-medium text-ink">{persona.nombre}</p>
          {subtitulo && <p className="text-xs text-text-secondary">{subtitulo}</p>}
        </div>
      </div>
    )
  }

  function tarjetaMovil(persona: Persona, subtitulo: string, etiquetaEquipos: string, incidencias: number | null, href?: string) {
    const datos: DataCardDato[] = [{ icono: <Users size={16} />, etiqueta: 'Equipos', valor: etiquetaEquipos }]
    if (persona.telefono) datos.push({ icono: <Phone size={16} />, etiqueta: 'Teléfono', valor: persona.telefono })
    if (incidencias !== null) {
      datos.push({
        icono: <TriangleAlert size={16} className={incidencias > 0 ? 'text-danger' : undefined} />,
        etiqueta: 'Incidencias',
        valor: incidencias === 0 ? 'Sin incidencias' : `${incidencias} incidencia${incidencias > 1 ? 's' : ''}`,
      })
    }

    return (
      <DataCard
        variante="compacta"
        foto={persona.foto_url}
        iniciales={iniciales(persona.nombre)}
        estadoLabel={persona.activo ? 'Activo' : 'Inactivo'}
        tono={persona.activo ? 'exito' : 'neutral'}
        nombre={persona.nombre}
        subtitulo={subtitulo}
        href={href}
        datos={datos}
        acciones={accionesFila(persona)}
      />
    )
  }

  function alCerrarAlta() {
    setModalAltaAbierto(false)
    router.refresh()
  }

  const columnasEntrenadores: DataTableColumna<Entrenador>[] = [
    { id: 'nombre', etiqueta: 'Nombre', ordenable: true, valorOrden: (e) => e.nombre, render: (e) => celdaNombre(e, e.equipos.join(', ')) },
    { id: 'equipos', etiqueta: 'Equipos', ordenable: true, valorOrden: (e) => e.equipos.join(', '), render: (e) => e.equipos.join(', ') || '—' },
    { id: 'telefono', etiqueta: 'Teléfono', ordenable: true, valorOrden: (e) => e.telefono ?? '', render: (e) => e.telefono ?? '—' },
    { id: 'estado', etiqueta: 'Estado', ordenable: true, valorOrden: (e) => (e.activo ? 1 : 0), render: (e) => <StatusBadge label={e.activo ? 'Activo' : 'Inactivo'} tono={e.activo ? 'exito' : 'neutral'} /> },
    { id: 'actividad', etiqueta: 'Última actividad', ordenable: true, valorOrden: (e) => e.ultimo_login_en ?? '', render: (e) => formatoFecha(e.ultimo_login_en) },
    { id: 'incidencias', etiqueta: 'Incidencias', ordenable: true, valorOrden: (e) => e.incidencias, render: (e) => <StatusBadge label={String(e.incidencias)} tono={e.incidencias > 0 ? 'error' : 'neutral'} /> },
  ]

  const columnasDeportistas: DataTableColumna<Deportista>[] = [
    { id: 'nombre', etiqueta: 'Nombre', ordenable: true, valorOrden: (d) => d.nombre, render: (d) => celdaNombre(d, d.equipos.join(', ')) },
    { id: 'equipo', etiqueta: 'Equipo', ordenable: true, valorOrden: (d) => d.equipos.join(', '), render: (d) => d.equipos.join(', ') || '—' },
    { id: 'categoria', etiqueta: 'Categoría', ordenable: true, valorOrden: (d) => d.categorias.join(', '), render: (d) => d.categorias.map((c) => etiquetaDe(CATEGORIAS, c)).join(', ') || '—' },
    { id: 'temporada', etiqueta: 'Temporada', ordenable: true, valorOrden: (d) => d.temporadas.join(', '), render: (d) => d.temporadas.join(', ') || '—' },
    { id: 'telefono', etiqueta: 'Teléfono', ordenable: true, valorOrden: (d) => d.telefono ?? '', render: (d) => d.telefono ?? '—' },
    { id: 'estado', etiqueta: 'Estado', ordenable: true, valorOrden: (d) => (d.activo ? 1 : 0), render: (d) => <StatusBadge label={d.activo ? 'Activo' : 'Inactivo'} tono={d.activo ? 'exito' : 'neutral'} /> },
    { id: 'actividad', etiqueta: 'Última actividad', ordenable: true, valorOrden: (d) => d.ultimo_login_en ?? '', render: (d) => formatoFecha(d.ultimo_login_en) },
    { id: 'incidencias', etiqueta: 'Incidencias', render: () => <span className="text-text-secondary">—</span> },
  ]

  const columnasFamilias: DataTableColumna<Familia>[] = [
    { id: 'nombre', etiqueta: 'Nombre', ordenable: true, valorOrden: (f) => f.nombre, render: (f) => celdaNombre(f, f.hijos.join(', ')) },
    { id: 'hijos', etiqueta: 'Hijos', ordenable: true, valorOrden: (f) => f.hijos.join(', '), render: (f) => f.hijos.join(', ') || '—' },
    { id: 'telefono', etiqueta: 'Teléfono', ordenable: true, valorOrden: (f) => f.telefono ?? '', render: (f) => f.telefono ?? '—' },
    { id: 'estado', etiqueta: 'Estado', ordenable: true, valorOrden: (f) => (f.activo ? 1 : 0), render: (f) => <StatusBadge label={f.activo ? 'Activo' : 'Inactivo'} tono={f.activo ? 'exito' : 'neutral'} /> },
    { id: 'actividad', etiqueta: 'Última actividad', ordenable: true, valorOrden: (f) => f.ultimo_login_en ?? '', render: (f) => formatoFecha(f.ultimo_login_en) },
    { id: 'incidencias', etiqueta: 'Incidencias', render: () => <span className="text-text-secondary">—</span> },
  ]

  const contenidoPorPestana = {
    entrenadores: {
      botonLabel: 'Nuevo entrenador',
      buscarPlaceholder: 'Buscar entrenador…',
      filas: entrenadoresFiltrados,
      columnas: columnasEntrenadores,
      filtros: [
        { id: 'equipo', etiqueta: 'Equipo', opciones: opcionesDe(entrenadoresIniciales.flatMap((e) => e.equipos), 'Todos') },
        { id: 'temporada', etiqueta: 'Temporada', opciones: opcionesDe(entrenadoresIniciales.flatMap((e) => e.temporadas), 'Todas') },
        { id: 'estado', etiqueta: 'Estado', opciones: ESTADO_OPCIONES },
      ],
      formulario: <FormularioEntrenador />,
    },
    deportistas: {
      botonLabel: 'Nuevo deportista',
      buscarPlaceholder: 'Buscar deportista…',
      filas: deportistasFiltrados,
      columnas: columnasDeportistas,
      filtros: [
        { id: 'temporada', etiqueta: 'Temporada', opciones: opcionesDe(deportistasIniciales.flatMap((d) => d.temporadas), 'Todas') },
        { id: 'categoria', etiqueta: 'Categoría', opciones: [{ value: TODOS, label: 'Todas' }, ...CATEGORIAS.map((c) => ({ value: c.valor, label: c.etiqueta }))] },
        { id: 'equipo', etiqueta: 'Equipo', opciones: opcionesDe(deportistasIniciales.flatMap((d) => d.equipos), 'Todos') },
        { id: 'estado', etiqueta: 'Estado', opciones: ESTADO_OPCIONES },
      ],
      formulario: <FormularioJugador />,
    },
    familias: {
      botonLabel: 'Nueva familia',
      buscarPlaceholder: 'Buscar familia…',
      filas: familiasFiltradas,
      columnas: columnasFamilias,
      filtros: [
        { id: 'equipo', etiqueta: 'Equipo', opciones: opcionesDe(familiasIniciales.flatMap((f) => f.equipos), 'Todos') },
        { id: 'temporada', etiqueta: 'Temporada', opciones: opcionesDe(familiasIniciales.flatMap((f) => f.temporadas), 'Todas') },
        { id: 'estado', etiqueta: 'Estado', opciones: ESTADO_OPCIONES },
      ],
      formulario: <FormularioFamilia jugadoresDisponibles={jugadoresDisponibles} />,
    },
  } as const

  const actual = contenidoPorPestana[pestana]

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
      />

      <SegmentTabs
        activa={pestana}
        onCambiar={cambiarPestana}
        opciones={[
          { id: 'entrenadores', etiqueta: 'Entrenadores', icono: <User size={18} /> },
          { id: 'deportistas', etiqueta: 'Deportistas', icono: <Users size={18} /> },
          { id: 'familias', etiqueta: 'Familias', icono: <Home size={18} /> },
        ]}
      />

      <FilterBar
        filtros={actual.filtros}
        valores={filtros}
        onCambiar={(id, valor) => setFiltros((f) => ({ ...f, [id]: valor }))}
        resultados={actual.filas.length}
      />

      {error && <p className="text-sm font-body text-danger">No se han podido cargar las personas: {error}</p>}

      {!error && pestana === 'entrenadores' && (
        <DataTable
          columnas={columnasEntrenadores}
          filas={entrenadoresFiltrados}
          claveFila={(e) => e.id}
          accionesPorFila={accionesFila}
          filaHref={(e) => `/admin/personas/entrenadores/${e.id}`}
          renderMobile={(e) =>
            tarjetaMovil(
              e,
              e.equipos.join(', '),
              `${e.equipos.length} equipo${e.equipos.length === 1 ? '' : 's'}`,
              e.incidencias,
              `/admin/personas/entrenadores/${e.id}`
            )
          }
          estadoVacio={<p className="text-sm font-body text-text-secondary">No hay entrenadores que coincidan con la búsqueda o los filtros.</p>}
        />
      )}
      {!error && pestana === 'deportistas' && (
        <DataTable
          columnas={columnasDeportistas}
          filas={deportistasFiltrados}
          claveFila={(d) => d.id}
          accionesPorFila={accionesFila}
          filaHref={(d) => `/admin/personas/deportistas/${d.id}`}
          renderMobile={(d) => tarjetaMovil(d, d.equipos.join(', '), d.equipos.join(', ') || '—', null, `/admin/personas/deportistas/${d.id}`)}
          estadoVacio={<p className="text-sm font-body text-text-secondary">No hay deportistas que coincidan con la búsqueda o los filtros.</p>}
        />
      )}
      {!error && pestana === 'familias' && (
        <DataTable
          columnas={columnasFamilias}
          filas={familiasFiltradas}
          claveFila={(f) => f.id}
          accionesPorFila={accionesFila}
          renderMobile={(f) => tarjetaMovil(f, f.hijos.join(', '), f.hijos.join(', ') || '—', null)}
          estadoVacio={<p className="text-sm font-body text-text-secondary">No hay familias que coincidan con la búsqueda o los filtros.</p>}
        />
      )}

      {modalAltaAbierto && (
        <Modal titulo={actual.botonLabel} onCerrar={alCerrarAlta}>
          {actual.formulario}
        </Modal>
      )}

      {edicion && (
        <ModalEditarDatosPersonales
          persona={edicion}
          onCerrar={() => setEdicion(null)}
          onGuardado={() => {
            setEdicion(null)
            router.refresh()
          }}
        />
      )}
    </div>
  )
}
