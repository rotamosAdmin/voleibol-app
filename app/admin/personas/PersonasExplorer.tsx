'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { User, Users, Home, Pencil, KeyRound, Trash2, RotateCcw, Phone, TriangleAlert, Camera, X } from 'lucide-react'
import AdminPageHeader from '@/components/ui/AdminPageHeader'
import SegmentTabs from '@/components/ui/SegmentTabs'
import FilterBar from '@/components/ui/FilterBar'
import DataTable, { type DataTableColumna } from '@/components/ui/DataTable'
import StatusBadge from '@/components/ui/StatusBadge'
import Modal from '@/components/ui/Modal'
import FormField from '@/components/ui/FormField'
import PrimaryButton from '@/components/ui/PrimaryButton'
import { CATEGORIAS, etiquetaDe } from '@/lib/clasificacionEquipos'
import FormularioEntrenador from './FormularioEntrenador'
import FormularioJugador from './FormularioJugador'
import FormularioFamilia from './FormularioFamilia'
import { actualizarDatosPersona, alternarActivoPersona, enviarEnlaceRestablecerContrasenaPersona, subirFotoPersona } from './actions'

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

function formatoFecha(iso: string | null) {
  if (!iso) return 'Nunca'
  return new Intl.DateTimeFormat('es-ES', {
    timeZone: 'Europe/Madrid',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso))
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
  const [edicion, setEdicion] = useState<{
    id: string
    nombre: string
    telefono: string
    dni: string
    email: string
    direccion: string
    foto: File | null
  } | null>(null)
  const [guardandoEdicion, setGuardandoEdicion] = useState(false)
  const [errorEdicion, setErrorEdicion] = useState<string | null>(null)
  const [procesandoId, setProcesandoId] = useState<string | null>(null)
  const [enlaceEnviadoId, setEnlaceEnviadoId] = useState<string | null>(null)
  const previsualizacionFoto = useMemo(() => (edicion?.foto ? URL.createObjectURL(edicion.foto) : null), [edicion?.foto])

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
            setEdicion({
              id: persona.id,
              nombre: persona.nombre,
              telefono: persona.telefono ?? '',
              dni: persona.dni ?? '',
              email: persona.email_contacto ?? '',
              direccion: persona.direccion ?? '',
              foto: null,
            })
            setErrorEdicion(null)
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

  function tarjetaMovil(persona: Persona, subtitulo: string, etiquetaEquipos: string, incidencias: number | null) {
    return (
      <div className="rounded-lg border border-line bg-surface p-3">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-info/10 text-sm font-medium text-info">
              {iniciales(persona.nombre)}
            </div>
            <div>
              <p className="font-medium text-ink">{persona.nombre}</p>
              {subtitulo && <p className="text-xs text-text-secondary">{subtitulo}</p>}
            </div>
          </div>
          <StatusBadge label={persona.activo ? 'Activo' : 'Inactivo'} tono={persona.activo ? 'exito' : 'neutral'} />
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-text-secondary">
          {persona.telefono && (
            <span className="flex items-center gap-1">
              <Phone size={14} />
              {persona.telefono}
            </span>
          )}
          <span className="flex items-center gap-1">
            <Users size={14} />
            {etiquetaEquipos}
          </span>
          {incidencias !== null && (
            <span className={`flex items-center gap-1 ${incidencias > 0 ? 'text-danger' : ''}`}>
              <TriangleAlert size={14} />
              {incidencias === 0 ? 'Sin incidencias' : `${incidencias} incidencia${incidencias > 1 ? 's' : ''}`}
            </span>
          )}
        </div>

        <div className="mt-3 flex items-center justify-end gap-1 border-t border-line pt-2">{accionesFila(persona)}</div>
      </div>
    )
  }

  async function guardarEdicion() {
    if (!edicion) return
    if (!edicion.nombre.trim()) {
      setErrorEdicion('El nombre no puede quedar vacío.')
      return
    }
    setGuardandoEdicion(true)

    if (edicion.foto) {
      const resultadoFoto = await subirFotoPersona(edicion.id, edicion.foto)
      if (!resultadoFoto.ok) {
        setGuardandoEdicion(false)
        setErrorEdicion(resultadoFoto.error)
        return
      }
    }

    const resultado = await actualizarDatosPersona(edicion.id, {
      nombre: edicion.nombre,
      telefono: edicion.telefono,
      dni: edicion.dni,
      email: edicion.email,
      direccion: edicion.direccion,
    })
    setGuardandoEdicion(false)
    if (!resultado.ok) {
      setErrorEdicion(resultado.error)
      return
    }
    setEdicion(null)
    router.refresh()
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
          renderMobile={(e) => tarjetaMovil(e, e.equipos.join(', '), `${e.equipos.length} equipo${e.equipos.length === 1 ? '' : 's'}`, e.incidencias)}
          estadoVacio={<p className="text-sm font-body text-text-secondary">No hay entrenadores que coincidan con la búsqueda o los filtros.</p>}
        />
      )}
      {!error && pestana === 'deportistas' && (
        <DataTable
          columnas={columnasDeportistas}
          filas={deportistasFiltrados}
          claveFila={(d) => d.id}
          accionesPorFila={accionesFila}
          renderMobile={(d) => tarjetaMovil(d, d.equipos.join(', '), d.equipos.join(', ') || '—', null)}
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
        <Modal titulo="Editar persona" onCerrar={() => setEdicion(null)}>
          <div className="flex flex-col gap-3">
            <FormField label="Nombre" htmlFor="edicion-nombre">
              <input
                id="edicion-nombre"
                value={edicion.nombre}
                onChange={(e) => setEdicion({ ...edicion, nombre: e.target.value })}
                className="h-11 rounded-lg border border-line px-3 text-sm font-body focus:border-club focus:outline-none"
              />
            </FormField>
            <FormField label="Teléfono" htmlFor="edicion-telefono">
              <input
                id="edicion-telefono"
                value={edicion.telefono}
                onChange={(e) => setEdicion({ ...edicion, telefono: e.target.value })}
                placeholder="600 123 123"
                className="h-11 rounded-lg border border-line px-3 text-sm font-body focus:border-club focus:outline-none"
              />
            </FormField>
            <FormField label="DNI" htmlFor="edicion-dni">
              <input
                id="edicion-dni"
                value={edicion.dni}
                onChange={(e) => setEdicion({ ...edicion, dni: e.target.value })}
                placeholder="12345678A"
                className="h-11 rounded-lg border border-line px-3 text-sm font-body focus:border-club focus:outline-none"
              />
            </FormField>
            <FormField label="Email de contacto" htmlFor="edicion-email">
              <input
                id="edicion-email"
                type="email"
                value={edicion.email}
                onChange={(e) => setEdicion({ ...edicion, email: e.target.value })}
                placeholder="contacto@email.com"
                className="h-11 rounded-lg border border-line px-3 text-sm font-body focus:border-club focus:outline-none"
              />
            </FormField>
            <FormField label="Dirección" htmlFor="edicion-direccion">
              <input
                id="edicion-direccion"
                value={edicion.direccion}
                onChange={(e) => setEdicion({ ...edicion, direccion: e.target.value })}
                placeholder="C/ Las Rozas, 12, Collado Villalba (Madrid)"
                className="h-11 rounded-lg border border-line px-3 text-sm font-body focus:border-club focus:outline-none"
              />
            </FormField>
            <FormField label="Foto de perfil" htmlFor="edicion-foto">
              {previsualizacionFoto ? (
                <div className="relative inline-block">
                  <img
                    src={previsualizacionFoto}
                    alt="Previsualización de la foto de perfil"
                    className="h-20 w-20 rounded-full border border-line object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => setEdicion({ ...edicion, foto: null })}
                    className="absolute -right-1 -top-1 flex h-6 w-6 items-center justify-center rounded-full bg-ink text-white"
                    aria-label="Quitar foto"
                  >
                    <X size={14} aria-hidden="true" />
                  </button>
                </div>
              ) : (
                <label
                  htmlFor="edicion-foto"
                  className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-line px-3 py-3 text-sm font-body text-text-secondary transition-colors hover:bg-marfil"
                >
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded bg-ink text-white">
                    <Camera size={14} aria-hidden="true" />
                  </span>
                  Cambiar foto
                  <input
                    id="edicion-foto"
                    type="file"
                    accept="image/*"
                    onChange={(e) => setEdicion({ ...edicion, foto: e.target.files?.[0] ?? null })}
                    className="hidden"
                  />
                </label>
              )}
            </FormField>
            {errorEdicion && <p className="text-sm font-body text-danger">{errorEdicion}</p>}
            <PrimaryButton type="button" onClick={guardarEdicion} disabled={guardandoEdicion} className="self-end">
              {guardandoEdicion ? 'Guardando…' : 'Guardar'}
            </PrimaryButton>
          </div>
        </Modal>
      )}
    </div>
  )
}
