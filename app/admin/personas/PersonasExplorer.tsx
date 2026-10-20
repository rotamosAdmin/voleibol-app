'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { User, Users, Home, Pencil, Trash2, RotateCcw, Phone, TriangleAlert, Whistle } from 'lucide-react'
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
import FormularioDeportista from './FormularioDeportista'
import ModalAltaCompletada, { type AltaCompletada } from './ModalAltaCompletada'
import FormularioFamilia from './FormularioFamilia'
import { type PersonaVinculable } from './SelectorPersonaExistente'
import { alternarActivoPersona, alternarActivoFamilia } from './actions'
import BotonRestablecerContrasena from './BotonRestablecerContrasena'
import { useZonaClub } from '@/components/ProveedorZonaClub'

export type Entrenador = {
  id: string
  persona_id: string
  nombre: string
  telefono: string | null
  email_contacto: string | null
  direccion: string | null
  email: string | null
  username: string | null
  activo: boolean
  ultimo_login_en: string | null
  /** Baja lógica (feature #585). */
  fecha_baja: string | null
  /** Feature #646: la llave envía el enlace (true) o genera una contraseña temporal (false). */
  tiene_email_recuperacion?: boolean
  equipos: string[]
  temporadas: string[]
  incidencias: number
}

/**
 * `id` es `personas.id` (feature #579): un deportista menor de 14 no tiene
 * cuenta, así que `usuario_id` puede ser `null` — entonces `activo` no
 * aplica (sale `true`) y no hay acciones de acceso.
 */
export type Deportista = {
  id: string
  usuario_id: string | null
  nombre: string
  telefono: string | null
  email_contacto: string | null
  direccion: string | null
  email: string | null
  username: string | null
  activo: boolean
  ultimo_login_en: string | null
  /** Baja lógica (feature #585). */
  fecha_baja: string | null
  /** Feature #646: la llave envía el enlace (true) o genera una contraseña temporal (false). */
  tiene_email_recuperacion?: boolean
  equipos: string[]
  categorias: string[]
  temporadas: string[]
}

/**
 * Árbitro (feature #875): persona con cuenta y rol `arbitro`; `id` es el de su
 * cuenta, como el entrenador. `competiciones` son las ediciones de liga que
 * tiene asignadas («Liga · Temporada») y `asignaciones` su número.
 */
export type Arbitro = {
  id: string
  persona_id: string
  nombre: string
  telefono: string | null
  email_contacto: string | null
  direccion: string | null
  email: string | null
  username: string | null
  activo: boolean
  ultimo_login_en: string | null
  /** Baja lógica (feature #585). */
  fecha_baja: string | null
  /** Feature #646: la llave envía el enlace (true) o genera una contraseña temporal (false). */
  tiene_email_recuperacion?: boolean
  asignaciones: number
  competiciones: string[]
}

type TutorFamilia = {
  nombre: string
  telefono: string | null
  email: string | null
  username: string | null
  esContactoPrincipal: boolean
}

export type Familia = {
  id: string
  /** Agregado — "Familia <apellidos de los tutores>" (ver lib/familia/nombreFamilia.ts). */
  nombre: string
  activo: boolean
  tutores: TutorFamilia[]
  contactoPrincipal: TutorFamilia | null
  hijos: string[]
  equipos: string[]
  temporadas: string[]
}

// Familia queda fuera de esta unión (issue #303): ya no es una fila por
// persona con email/estado propios, sino una unidad con varios tutores — se
// gestiona con sus propias funciones de filtrado/columnas/acciones más abajo.
type Persona = Entrenador | Deportista | Arbitro

/** Cuenta de la persona: el id de un entrenador ya es el de su cuenta. */
function usuarioIdDe(persona: Persona): string | null {
  return 'usuario_id' in persona ? persona.usuario_id : persona.id
}

function etiquetaEstado(persona: Persona): { label: string; tono: 'exito' | 'neutral' } {
  if (persona.fecha_baja) return { label: 'De baja', tono: 'neutral' }
  if (usuarioIdDe(persona) === null) return { label: 'Sin cuenta', tono: 'neutral' }
  return persona.activo ? { label: 'Activo', tono: 'exito' } : { label: 'Inactivo', tono: 'neutral' }
}

/** Valor del filtro "Estado" de entrenadores y deportistas (feature #585: también "De baja"). */
function estadoFiltro(persona: Persona): 'activo' | 'inactivo' | 'baja' {
  if (persona.fecha_baja) return 'baja'
  return persona.activo ? 'activo' : 'inactivo'
}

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

const TODOS = 'todos'

/** «1 asignación», «3 asignaciones». */
function textoAsignaciones(n: number): string {
  return `${n} ${n === 1 ? 'asignación' : 'asignaciones'}`
}

function iniciales(nombre: string) {
  return nombre.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase()
}

function coincideBusqueda(nombre: string, email: string | null, username: string | null, busqueda: string) {
  if (!busqueda.trim()) return true
  const q = busqueda.trim().toLowerCase()
  return nombre.toLowerCase().includes(q) || !!email?.toLowerCase().includes(q) || !!username?.toLowerCase().includes(q)
}

function coincideBusquedaFamilia(familia: Familia, busqueda: string) {
  if (!busqueda.trim()) return true
  const q = busqueda.trim().toLowerCase()
  return (
    familia.nombre.toLowerCase().includes(q) ||
    familia.hijos.some((h) => h.toLowerCase().includes(q)) ||
    familia.tutores.some(
      (t) => t.nombre.toLowerCase().includes(q) || !!t.email?.toLowerCase().includes(q) || !!t.username?.toLowerCase().includes(q)
    )
  )
}

function opcionesDe(valores: (string | null)[], etiquetaTodos: string) {
  const unicos = Array.from(new Set(valores.filter((v): v is string => !!v))).sort()
  return [{ value: TODOS, label: etiquetaTodos }, ...unicos.map((v) => ({ value: v, label: v }))]
}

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
  const zona = useZonaClub()
  const router = useRouter()
  const [pestana, setPestana] = useState<Pestana>('entrenadores')
  const [busqueda, setBusqueda] = useState('')
  const [filtros, setFiltros] = useState<Record<string, string>>({ equipo: TODOS, temporada: TODOS, estado: TODOS, categoria: TODOS, competicion: TODOS })
  const [modalAltaAbierto, setModalAltaAbierto] = useState(false)
  const [altaCompletada, setAltaCompletada] = useState<AltaCompletada | null>(null)
  const [procesandoId, setProcesandoId] = useState<string | null>(null)

  function cambiarPestana(id: string) {
    setPestana(id as Pestana)
    setBusqueda('')
    setFiltros({ equipo: TODOS, temporada: TODOS, estado: TODOS, categoria: TODOS, competicion: TODOS })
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

  const ESTADO_OPCIONES = [
    { value: TODOS, label: 'Todos' },
    { value: 'activo', label: 'Activo' },
    { value: 'inactivo', label: 'Inactivo' },
  ]

  const ESTADO_OPCIONES_PERSONAS = [...ESTADO_OPCIONES, { value: 'baja', label: 'De baja' }]

  function accionesFila(persona: Persona) {
    const enviando = procesandoId === persona.id
    const cuentaId = usuarioIdDe(persona)
    return (
      <>
        <button
          type="button"
          onClick={() => {
            // Entrenadores (issue #297) y Deportistas (issue #300) tienen
            // ficha dedicada — el lápiz lleva ahí igual que la fila, en vez
            // de editar en un modal sobre la lista; los campos solo se
            // editan ya desde la ficha.
            if (pestana === 'entrenadores') router.push(`/admin/personas/entrenadores/${persona.id}`)
            else if (pestana === 'arbitros') router.push(`/admin/personas/arbitros/${persona.id}`)
            else router.push(`/admin/personas/deportistas/${persona.id}`)
          }}
          className="rounded-lg p-1.5 text-text-secondary hover:bg-marfil hover:text-ink"
          aria-label="Editar"
        >
          <Pencil size={16} />
        </button>
        {/* Feature #646: en toda cuenta activa — con email de destino envía el
            enlace; sin él, genera una contraseña temporal. */}
        {cuentaId && persona.activo && !persona.fecha_baja && (
          <BotonRestablecerContrasena
            personaId={'persona_id' in persona ? persona.persona_id : persona.id}
            nombre={persona.nombre}
            tieneEmailRecuperacion={persona.tiene_email_recuperacion === true}
          />
        )}
        {/* De baja (feature #585), el acceso se recupera reactivando desde la ficha. */}
        {cuentaId && !persona.fecha_baja && (
          <button
            type="button"
            disabled={enviando}
            onClick={async () => {
              setProcesandoId(persona.id)
              const resultado = await alternarActivoPersona(cuentaId, !persona.activo)
              setProcesandoId(null)
              if (resultado.ok) router.refresh()
            }}
            className={`rounded-lg p-1.5 hover:bg-marfil disabled:opacity-50 ${persona.activo ? 'text-danger hover:text-danger' : 'text-success hover:text-success'}`}
            aria-label={persona.activo ? 'Desactivar' : 'Reactivar'}
            title={persona.activo ? 'Desactivar' : 'Reactivar'}
          >
            {persona.activo ? <Trash2 size={16} /> : <RotateCcw size={16} />}
          </button>
        )}
      </>
    )
  }

  // Familia ya no es una persona con email/estado propios (issue #303): el
  // lápiz siempre lleva a la ficha nueva, y activar/desactivar alterna
  // familias.activo en cascada sobre todos sus tutores — no tiene sentido
  // "restablecer contraseña" en la fila cuando puede haber varios tutores.
  function accionesFilaFamilia(familia: Familia) {
    const enviando = procesandoId === familia.id
    return (
      <>
        <button
          type="button"
          onClick={() => router.push(`/admin/personas/familias/${familia.id}`)}
          className="rounded-lg p-1.5 text-text-secondary hover:bg-marfil hover:text-ink"
          aria-label="Editar"
        >
          <Pencil size={16} />
        </button>
        <button
          type="button"
          disabled={enviando}
          onClick={async () => {
            if (familia.activo && !confirm(`¿Seguro que quieres desactivar la familia "${familia.nombre}"? Se desactivará también el acceso de todos sus tutores.`)) {
              return
            }
            setProcesandoId(familia.id)
            const resultado = await alternarActivoFamilia(familia.id, !familia.activo)
            setProcesandoId(null)
            if (resultado.ok) router.refresh()
          }}
          className={`rounded-lg p-1.5 hover:bg-marfil disabled:opacity-50 ${familia.activo ? 'text-danger hover:text-danger' : 'text-success hover:text-success'}`}
          aria-label={familia.activo ? 'Desactivar' : 'Reactivar'}
          title={familia.activo ? 'Desactivar' : 'Reactivar'}
        >
          {familia.activo ? <Trash2 size={16} /> : <RotateCcw size={16} />}
        </button>
      </>
    )
  }

  function celdaFamilia(familia: Familia) {
    return (
      <div className="flex items-center gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-info/10 text-xs font-medium text-info">
          {iniciales(familia.nombre)}
        </div>
        <div>
          <p className="font-medium text-ink">{familia.nombre}</p>
          {familia.hijos.length > 0 && <p className="text-xs text-text-secondary">{familia.hijos.join(', ')}</p>}
        </div>
      </div>
    )
  }

  function celdaContactoPrincipal(familia: Familia) {
    if (!familia.contactoPrincipal) return <span className="text-text-secondary">—</span>
    return (
      <div>
        <p className="font-medium text-ink">{familia.contactoPrincipal.nombre}</p>
        <p className="text-xs text-text-secondary">
          {[familia.contactoPrincipal.telefono, familia.contactoPrincipal.email].filter(Boolean).join(' · ')}
        </p>
      </div>
    )
  }

  function tarjetaMovilFamilia(familia: Familia) {
    const datos: DataCardDato[] = [{ icono: <Users size={16} />, etiqueta: 'Hijos', valor: familia.hijos.join(', ') || '—' }]
    if (familia.contactoPrincipal) {
      datos.push({ icono: <Phone size={16} />, etiqueta: 'Contacto principal', valor: familia.contactoPrincipal.nombre })
    }

    return (
      <DataCard
        variante="compacta"
        iniciales={iniciales(familia.nombre)}
        estadoLabel={familia.activo ? 'Activa' : 'Inactiva'}
        tono={familia.activo ? 'exito' : 'neutral'}
        nombre={familia.nombre}
        subtitulo={familia.equipos.join(', ')}
        href={`/admin/personas/familias/${familia.id}`}
        datos={datos}
        acciones={accionesFilaFamilia(familia)}
      />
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

  function tarjetaMovil(persona: Persona, subtitulo: string, etiquetaEquipos: string, incidencias: number | null, href?: string, etiquetaDato = 'Equipos') {
    const datos: DataCardDato[] = [{ icono: <Users size={16} />, etiqueta: etiquetaDato, valor: etiquetaEquipos }]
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
        iniciales={iniciales(persona.nombre)}
        estadoLabel={etiquetaEstado(persona).label}
        tono={etiquetaEstado(persona).tono}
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
    { id: 'estado', etiqueta: 'Estado', ordenable: true, valorOrden: (e) => etiquetaEstado(e).label, render: (e) => <StatusBadge {...etiquetaEstado(e)} /> },
    { id: 'actividad', etiqueta: 'Última actividad', ordenable: true, valorOrden: (e) => e.ultimo_login_en ?? '', render: (e) => formatoFecha(e.ultimo_login_en, zona) },
    { id: 'incidencias', etiqueta: 'Incidencias', ordenable: true, valorOrden: (e) => e.incidencias, render: (e) => <StatusBadge label={String(e.incidencias)} tono={e.incidencias > 0 ? 'error' : 'neutral'} /> },
  ]

  const columnasArbitros: DataTableColumna<Arbitro>[] = [
    { id: 'nombre', etiqueta: 'Nombre', ordenable: true, valorOrden: (a) => a.nombre, render: (a) => celdaNombre(a, a.competiciones.join(', ')) },
    {
      id: 'asignaciones',
      etiqueta: 'Asignaciones',
      ordenable: true,
      valorOrden: (a) => a.asignaciones,
      render: (a) => (a.asignaciones === 0 ? <span className="text-text-secondary">Sin asignaciones</span> : textoAsignaciones(a.asignaciones)),
    },
    { id: 'telefono', etiqueta: 'Teléfono', ordenable: true, valorOrden: (a) => a.telefono ?? '', render: (a) => a.telefono ?? '—' },
    { id: 'estado', etiqueta: 'Estado', ordenable: true, valorOrden: (a) => etiquetaEstado(a).label, render: (a) => <StatusBadge {...etiquetaEstado(a)} /> },
    { id: 'actividad', etiqueta: 'Última actividad', ordenable: true, valorOrden: (a) => a.ultimo_login_en ?? '', render: (a) => formatoFecha(a.ultimo_login_en, zona) },
  ]

  const columnasDeportistas: DataTableColumna<Deportista>[] = [
    { id: 'nombre', etiqueta: 'Nombre', ordenable: true, valorOrden: (d) => d.nombre, render: (d) => celdaNombre(d, d.equipos.join(', ')) },
    { id: 'equipo', etiqueta: 'Equipo', ordenable: true, valorOrden: (d) => d.equipos.join(', '), render: (d) => d.equipos.join(', ') || '—' },
    { id: 'categoria', etiqueta: 'Categoría', ordenable: true, valorOrden: (d) => d.categorias.join(', '), render: (d) => d.categorias.map((c) => etiquetaDe(CATEGORIAS, c)).join(', ') || '—' },
    { id: 'temporada', etiqueta: 'Temporada', ordenable: true, valorOrden: (d) => d.temporadas.join(', '), render: (d) => d.temporadas.join(', ') || '—' },
    { id: 'telefono', etiqueta: 'Teléfono', ordenable: true, valorOrden: (d) => d.telefono ?? '', render: (d) => d.telefono ?? '—' },
    { id: 'estado', etiqueta: 'Estado', ordenable: true, valorOrden: (d) => etiquetaEstado(d).label, render: (d) => <StatusBadge {...etiquetaEstado(d)} /> },
    { id: 'actividad', etiqueta: 'Última actividad', ordenable: true, valorOrden: (d) => d.ultimo_login_en ?? '', render: (d) => formatoFecha(d.ultimo_login_en, zona) },
    { id: 'incidencias', etiqueta: 'Incidencias', render: () => <span className="text-text-secondary">—</span> },
  ]

  const columnasFamilias: DataTableColumna<Familia>[] = [
    { id: 'nombre', etiqueta: 'Familia', ordenable: true, valorOrden: (f) => f.nombre, render: (f) => celdaFamilia(f) },
    { id: 'hijos', etiqueta: 'Hijos', ordenable: true, valorOrden: (f) => f.hijos.join(', '), render: (f) => f.hijos.join(', ') || '—' },
    { id: 'equipos', etiqueta: 'Equipos', ordenable: true, valorOrden: (f) => f.equipos.join(', '), render: (f) => f.equipos.join(', ') || '—' },
    { id: 'contacto', etiqueta: 'Contacto principal', ordenable: true, valorOrden: (f) => f.contactoPrincipal?.nombre ?? '', render: (f) => celdaContactoPrincipal(f) },
    { id: 'estado', etiqueta: 'Estado', ordenable: true, valorOrden: (f) => (f.activo ? 1 : 0), render: (f) => <StatusBadge label={f.activo ? 'Activa' : 'Inactiva'} tono={f.activo ? 'exito' : 'neutral'} /> },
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
        { id: 'estado', etiqueta: 'Estado', opciones: ESTADO_OPCIONES_PERSONAS },
      ],
      formulario: <FormularioEntrenador puedeAltaAdministracion={puedeAltaAdministracion} />,
    },
    arbitros: {
      botonLabel: 'Nuevo árbitro',
      buscarPlaceholder: 'Buscar árbitro…',
      filas: arbitrosFiltrados,
      columnas: columnasArbitros,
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
      columnas: columnasDeportistas,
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
      columnas: columnasFamilias,
      filtros: [
        { id: 'equipo', etiqueta: 'Equipo', opciones: opcionesDe(familiasIniciales.flatMap((f) => f.equipos), 'Todos') },
        { id: 'temporada', etiqueta: 'Temporada', opciones: opcionesDe(familiasIniciales.flatMap((f) => f.temporadas), 'Todas') },
        { id: 'estado', etiqueta: 'Estado', opciones: ESTADO_OPCIONES },
      ],
      formulario: <FormularioFamilia deportistasDisponibles={deportistasDisponibles} personasVinculables={personasVinculables} />,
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
        accionSecundaria={
          pestana === 'deportistas' && puedeImportarDeportistas
            ? { label: 'Importar CSV', onClick: () => router.push('/admin/personas/importar') }
            : undefined
        }
      />

      <SegmentTabs
        activa={pestana}
        onCambiar={cambiarPestana}
        opciones={[
          { id: 'entrenadores', etiqueta: 'Entrenadores', icono: <User size={18} /> },
          { id: 'arbitros', etiqueta: 'Árbitros', icono: <Whistle size={18} /> },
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
      {!error && pestana === 'arbitros' && (
        <DataTable
          columnas={columnasArbitros}
          filas={arbitrosFiltrados}
          claveFila={(a) => a.id}
          accionesPorFila={accionesFila}
          filaHref={(a) => `/admin/personas/arbitros/${a.id}`}
          renderMobile={(a) =>
            tarjetaMovil(
              a,
              a.competiciones.join(', '),
              a.asignaciones === 0 ? 'Sin asignaciones' : textoAsignaciones(a.asignaciones),
              null,
              `/admin/personas/arbitros/${a.id}`,
              'Arbitra'
            )
          }
          estadoVacio={<p className="text-sm font-body text-text-secondary">No hay árbitros que coincidan con la búsqueda o los filtros.</p>}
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
          accionesPorFila={accionesFilaFamilia}
          filaHref={(f) => `/admin/personas/familias/${f.id}`}
          renderMobile={tarjetaMovilFamilia}
          estadoVacio={<p className="text-sm font-body text-text-secondary">No hay familias que coincidan con la búsqueda o los filtros.</p>}
        />
      )}

      {modalAltaAbierto && (
        <Modal titulo={actual.botonLabel} onCerrar={alCerrarAlta} conCerrar>
          {actual.formulario}
        </Modal>
      )}
      {altaCompletada && <ModalAltaCompletada alta={altaCompletada} onCerrar={() => setAltaCompletada(null)} />}
    </div>
  )
}
