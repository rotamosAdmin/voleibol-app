'use client'

import { ReactNode, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { TriangleAlert, ListChecks, Bell, Send, Inbox, Eye, Building2, Users, Flag, Camera, Info, CheckCheck, Trash2, Settings } from 'lucide-react'
import AdminPageHeader from '@/components/ui/AdminPageHeader'
import SegmentTabs from '@/components/ui/SegmentTabs'
import FilterBar from '@/components/ui/FilterBar'
import DataTable, { type DataTableColumna } from '@/components/ui/DataTable'
import DataCard, { type DataCardDato } from '@/components/ui/DataCard'
import StatusBadge from '@/components/ui/StatusBadge'
import EmptyState from '@/components/ui/EmptyState'
import { formatoFecha } from '@/lib/formatoFecha'
import Modal from '@/components/ui/Modal'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import { resolverOperacionesEnMasa, eliminarOperacionesEnMasa } from './actions'
import ModalOperacion from './ModalOperacion'
import ModalNuevaTarea from './ModalNuevaTarea'
import ModalCriteriosAlerta from './ModalCriteriosAlerta'
import ModalConfigurarAlertas from './ModalConfigurarAlertas'
import type { ConfiguracionAlerta } from '@/lib/operaciones/configuracionAlertas'
import { useZonaClub } from '@/components/ProveedorZonaClub'
import type { ResponsableDisponible } from '@/lib/operaciones/bandejaOperaciones'

export type OperacionRow = {
  id: string
  tipo: 'incidencia' | 'tarea' | 'alerta' | 'solicitud'
  estado: 'abierta' | 'resuelta'
  prioridad: string | null
  areaResponsable: string
  responsableId: string | null
  responsableNombre: string | null
  creadorNombre: string | null
  fechaHora: string
  descripcion: string | null
  contexto: string
  resueltaEn: string | null
  resueltaPorNombre: string | null
  /** Solo para tipo='incidencia' (docs/DATABASE.md: sin equivalente en "operaciones" para el resto de tipos). */
  incidenciaSubtipo: string | null
  // La foto (bucket privado, techdebt #590) no viaja con la fila: el modal
  // pide su URL firmada al abrirse (`obtenerUrlFotoIncidencia`).
  tieneFoto: boolean
  fotoError: string | null
  /**
   * Feature #646: solicitud de restablecimiento de contraseña abierta y
   * quien mira tiene `gestionarPersonas` — el detalle ofrece "Generar
   * contraseña temporal" (opcional: los datos de prueba antiguos no lo traen).
   */
  contrasenaTemporalDisponible?: boolean
}

export type { ResponsableDisponible }

type OperacionesExplorerProps = {
  operacionesIniciales: OperacionRow[]
  responsablesDisponibles: ResponsableDisponible[]
  error: string | null
  /** Tipo preseleccionado desde `?tipo=` (issue #381: enlaces desde el Resumen). Se ignora si no es un tipo conocido. */
  tipoInicial?: string
  /** Estado activa/inactiva de cada alerta automática (feature #570, modal "Configurar alertas"). */
  configuracionAlertas?: ConfiguracionAlerta[]
  /**
   * Eliminar y "Configurar alertas" (feature #603): solo para quien tiene
   * `gestionarClub` (el admin); el director técnico resuelve y reasigna,
   * pero no ve esas dos acciones.
   */
  puedeAdministrar?: boolean
}

const TODOS = 'todos'
const SIN_PRIORIDAD = 'sin-prioridad'

// Lista fija (CHECK "operaciones_area_responsable_check" de docs/schema.sql)
// — "hoy todo cae en Admin" (decisión del análisis #290), el filtro ya deja
// preparada la restricción por rol cuando existan más roles con acceso real.
export const AREAS = ['Dirección', 'Dirección Técnica', 'Administración', 'Tesorería', 'Material', 'Comunicación', 'Mantenimiento'] as const

// Subtipo fino de una incidencia (incidencias.tipo) — trasladado de la
// antigua /admin/incidencias (issue #333). Distinto de operaciones.tipo,
// que es solo el discriminador grueso incidencia/tarea/alerta/solicitud.
export const SUBTIPOS_INCIDENCIA: Record<string, string> = {
  red: 'Red',
  poste: 'Poste',
  material: 'Material',
  otra: 'Otra',
  conflicto_horario: 'Conflicto de horario',
  cierre_recurso: 'Cierre de instalación',
}

const TIPO_INFO: Record<OperacionRow['tipo'], { etiqueta: string; icono: ReactNode; tono: 'error' | 'info' | 'advertencia' | 'neutral' }> = {
  // TriangleAlert es el icono contractual de incidencias (docs/DESIGN.md) —
  // tarea/alerta/solicitud (issues #334-336) no tienen icono fijado
  // todavía, elegidos aquí sin pisar ningún icono ya reservado.
  incidencia: { etiqueta: 'Incidencia', icono: <TriangleAlert size={14} />, tono: 'error' },
  tarea: { etiqueta: 'Tarea', icono: <ListChecks size={14} />, tono: 'info' },
  alerta: { etiqueta: 'Alerta', icono: <Bell size={14} />, tono: 'advertencia' },
  solicitud: { etiqueta: 'Solicitud', icono: <Send size={14} />, tono: 'neutral' },
}

const TONOS_TIPO: Record<string, string> = {
  error: 'bg-danger/10 text-danger',
  info: 'bg-info/10 text-info',
  advertencia: 'bg-competicion/20 text-ink',
  neutral: 'bg-line/40 text-text-secondary',
}

function tonoPrioridad(valor: string): 'error' | 'advertencia' | 'neutral' {
  const v = valor.toLowerCase()
  if (v === 'alta') return 'error'
  if (v === 'media') return 'advertencia'
  return 'neutral'
}

function coincideBusqueda(op: OperacionRow, busqueda: string) {
  if (!busqueda.trim()) return true
  const q = busqueda.trim().toLowerCase()
  return (op.descripcion ?? '').toLowerCase().includes(q) || op.contexto.toLowerCase().includes(q)
}

function opcionesPrioridad(valores: (string | null)[]) {
  const unicas = Array.from(new Set(valores.filter((v): v is string => !!v))).sort()
  const opciones: { value: string; label: string }[] = [{ value: TODOS, label: 'Todas' }, ...unicas.map((v) => ({ value: v, label: v }))]
  if (valores.some((v) => !v)) opciones.push({ value: SIN_PRIORIDAD, label: 'Sin prioridad' })
  return opciones
}

function celdaTipo(op: OperacionRow) {
  const info = TIPO_INFO[op.tipo]
  const subtipo = op.tipo === 'incidencia' && op.incidenciaSubtipo ? SUBTIPOS_INCIDENCIA[op.incidenciaSubtipo] ?? op.incidenciaSubtipo : null
  return (
    <div>
      <span className={`inline-flex items-center gap-1.5 rounded px-2 py-0.5 text-xs font-medium font-body ${TONOS_TIPO[info.tono]}`}>
        {info.icono}
        {info.etiqueta}
      </span>
      {subtipo && <p className="mt-1 text-xs text-text-secondary">{subtipo}</p>}
    </div>
  )
}

export default function OperacionesExplorer({
  operacionesIniciales,
  responsablesDisponibles,
  error,
  tipoInicial,
  configuracionAlertas = [],
  puedeAdministrar = true,
}: OperacionesExplorerProps) {
  const zona = useZonaClub()
  const router = useRouter()
  const [tipo, setTipo] = useState<string>(tipoInicial && tipoInicial in TIPO_INFO ? tipoInicial : TODOS)
  // Abiertas por defecto (issue #333, mismo criterio que tenía la antigua
  // /admin/incidencias): una bandeja de trabajo pendiente debe abrir
  // mostrando lo pendiente, no todo el histórico ya resuelto.
  const [filtros, setFiltros] = useState<Record<string, string>>({ estado: 'abierta', prioridad: TODOS, area: TODOS, subtipo: TODOS })
  const [busqueda, setBusqueda] = useState('')
  const [operacionSeleccionada, setOperacionSeleccionada] = useState<OperacionRow | null>(null)
  const [modalNuevaTareaAbierto, setModalNuevaTareaAbierto] = useState(false)
  const [modalCriteriosAbierto, setModalCriteriosAbierto] = useState(false)
  const [modalConfigurarAlertasAbierto, setModalConfigurarAlertasAbierto] = useState(false)
  // Copia local (feature #570): reabrir el modal justo después de guardar,
  // antes de que `router.refresh()` traiga las props nuevas, no debe
  // mostrar el estado anterior.
  const [configuracionAlertasActual, setConfiguracionAlertasActual] = useState(configuracionAlertas)
  const [seleccionadas, setSeleccionadas] = useState<string[]>([])
  const [confirmandoEliminar, setConfirmandoEliminar] = useState(false)
  const [procesandoMasivo, setProcesandoMasivo] = useState(false)
  const [errorMasivo, setErrorMasivo] = useState<string | null>(null)

  // Botón de alta solo con sentido en "Todas" o en la propia pestaña de
  // Tarea (issue #334): alerta (issue #336) sigue sin flujo de creación.
  // Solicitud (issue #335) ya tiene el suyo, pero fuera de Admin
  // (app/entrenador/solicitud/nueva, app/familia/solicitud/nueva) — este
  // botón sigue siendo solo para tarea. Incidencia tampoco se crea desde
  // Admin.
  const puedeCrearTarea = tipo === TODOS || tipo === 'tarea'

  const operacionesFiltradas = useMemo(
    () =>
      operacionesIniciales.filter(
        (o) =>
          (tipo === TODOS || o.tipo === tipo) &&
          (filtros.estado === TODOS || o.estado === filtros.estado) &&
          (filtros.area === TODOS || o.areaResponsable === filtros.area) &&
          (filtros.prioridad === TODOS || (filtros.prioridad === SIN_PRIORIDAD ? !o.prioridad : o.prioridad === filtros.prioridad)) &&
          (filtros.subtipo === TODOS || o.incidenciaSubtipo === filtros.subtipo) &&
          coincideBusqueda(o, busqueda)
      ),
    [operacionesIniciales, tipo, filtros, busqueda]
  )

  // Acciones masivas (issue #567): solo cuentan las seleccionadas que
  // siguen visibles con el tipo/filtros/búsqueda actuales — cambiar de
  // filtro nunca deja aplicar una acción sobre filas que ya no se ven.
  const operacionesSeleccionadas = useMemo(() => {
    const ids = new Set(seleccionadas)
    return operacionesFiltradas.filter((o) => ids.has(o.id))
  }, [operacionesFiltradas, seleccionadas])
  const idsSeleccionados = operacionesSeleccionadas.map((o) => o.id)
  const incluyeAlertas = operacionesSeleccionadas.some((o) => o.tipo === 'alerta')

  async function ejecutarMasivo(accion: (ids: string[]) => ReturnType<typeof resolverOperacionesEnMasa>) {
    setProcesandoMasivo(true)
    setErrorMasivo(null)
    const resultado = await accion(idsSeleccionados)
    setProcesandoMasivo(false)
    setConfirmandoEliminar(false)

    if (!resultado.ok) {
      setErrorMasivo(resultado.error)
      return
    }
    setSeleccionadas([])
    router.refresh()
  }

  const columnas: DataTableColumna<OperacionRow>[] = [
    { id: 'tipo', etiqueta: 'Tipo', ordenable: true, valorOrden: (o) => o.tipo, render: celdaTipo },
    {
      id: 'descripcion',
      etiqueta: 'Descripción',
      render: (o) => (
        <div className="max-w-xs">
          <p className="flex items-center gap-1.5 truncate font-medium text-ink">
            {o.descripcion || '—'}
            {o.tieneFoto && <Camera size={14} className="shrink-0 text-text-secondary" aria-label="Con foto adjunta" />}
          </p>
          <p className="truncate text-xs text-text-secondary">{o.contexto}</p>
        </div>
      ),
    },
    { id: 'area', etiqueta: 'Área', ordenable: true, valorOrden: (o) => o.areaResponsable, render: (o) => o.areaResponsable },
    {
      id: 'responsable',
      etiqueta: 'Responsable',
      ordenable: true,
      valorOrden: (o) => o.responsableNombre ?? '',
      render: (o) => o.responsableNombre ?? <span className="text-text-secondary">Sin asignar</span>,
    },
    {
      id: 'prioridad',
      etiqueta: 'Prioridad',
      ordenable: true,
      valorOrden: (o) => o.prioridad ?? '',
      render: (o) => (o.prioridad ? <StatusBadge label={o.prioridad} tono={tonoPrioridad(o.prioridad)} /> : <span className="text-text-secondary">—</span>),
    },
    {
      id: 'estado',
      etiqueta: 'Estado',
      ordenable: true,
      valorOrden: (o) => (o.estado === 'abierta' ? 0 : 1),
      render: (o) => <StatusBadge label={o.estado === 'abierta' ? 'Abierta' : 'Resuelta'} tono={o.estado === 'abierta' ? 'advertencia' : 'exito'} />,
    },
    { id: 'fecha', etiqueta: 'Fecha', ordenable: true, valorOrden: (o) => o.fechaHora, render: (o) => formatoFecha(o.fechaHora, zona) },
  ]

  function accionesFila(op: OperacionRow) {
    return (
      <button
        type="button"
        onClick={() => setOperacionSeleccionada(op)}
        className="rounded-lg p-1.5 text-text-secondary hover:bg-marfil hover:text-club"
        aria-label="Gestionar operación"
        title="Ver detalle, resolver o reasignar"
      >
        <Eye size={16} />
      </button>
    )
  }

  function tarjetaMovil(op: OperacionRow) {
    const info = TIPO_INFO[op.tipo]
    const subtipo = op.tipo === 'incidencia' && op.incidenciaSubtipo ? SUBTIPOS_INCIDENCIA[op.incidenciaSubtipo] ?? op.incidenciaSubtipo : null
    const datos: DataCardDato[] = [
      { icono: <Building2 size={16} />, etiqueta: 'Área', valor: op.areaResponsable },
      { icono: <Users size={16} />, etiqueta: 'Responsable', valor: op.responsableNombre ?? 'Sin asignar' },
    ]
    if (subtipo) datos.push({ icono: <TriangleAlert size={16} />, etiqueta: 'Subtipo', valor: subtipo })
    if (op.prioridad) datos.push({ icono: <Flag size={16} />, etiqueta: 'Prioridad', valor: op.prioridad })
    if (op.tieneFoto) datos.push({ icono: <Camera size={16} />, etiqueta: 'Foto', valor: 'Adjunta' })

    return (
      <DataCard
        variante="compacta"
        iniciales={info.etiqueta.slice(0, 2).toUpperCase()}
        estadoLabel={op.estado === 'abierta' ? 'Abierta' : 'Resuelta'}
        tono={op.estado === 'abierta' ? 'advertencia' : 'exito'}
        nombre={op.descripcion || info.etiqueta}
        subtitulo={op.contexto}
        datos={datos}
        acciones={accionesFila(op)}
      />
    )
  }

  const filtrosBarra = [
    {
      id: 'estado',
      etiqueta: 'Estado',
      opciones: [
        { value: TODOS, label: 'Todos' },
        { value: 'abierta', label: 'Abiertas' },
        { value: 'resuelta', label: 'Resueltas' },
      ],
    },
    { id: 'area', etiqueta: 'Área responsable', opciones: [{ value: TODOS, label: 'Todas' }, ...AREAS.map((a) => ({ value: a, label: a }))] },
    { id: 'prioridad', etiqueta: 'Prioridad', opciones: opcionesPrioridad(operacionesIniciales.map((o) => o.prioridad)) },
    // Solo tiene sentido dentro del tipo Incidencia — un filtro de subtipo
    // vacío en el resto de tipos no aportaría nada (issue #333).
    ...(tipo === 'incidencia'
      ? [
          {
            id: 'subtipo',
            etiqueta: 'Subtipo',
            opciones: [{ value: TODOS, label: 'Todos' }, ...Object.entries(SUBTIPOS_INCIDENCIA).map(([value, label]) => ({ value, label }))],
          },
        ]
      : []),
  ]

  return (
    <div className="flex flex-col gap-6">
      <AdminPageHeader
        titulo="Operaciones"
        subtitulo="Bandeja central de incidencias, tareas, alertas y solicitudes"
        buscarValor={busqueda}
        buscarPlaceholder="Buscar por descripción o contexto…"
        onBuscarChange={setBusqueda}
        botonLabel={puedeCrearTarea ? 'Nueva tarea' : undefined}
        onBotonClick={puedeCrearTarea ? () => setModalNuevaTareaAbierto(true) : undefined}
      />

      <SegmentTabs
        activa={tipo}
        onCambiar={setTipo}
        opciones={[
          { id: TODOS, etiqueta: 'Todas', icono: <Inbox size={18} /> },
          ...(Object.keys(TIPO_INFO) as OperacionRow['tipo'][]).map((t) => ({ id: t, etiqueta: TIPO_INFO[t].etiqueta, icono: TIPO_INFO[t].icono })),
        ]}
      />

      {tipo === 'alerta' && (
        <div className="-mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
          <button
            type="button"
            onClick={() => setModalCriteriosAbierto(true)}
            className="flex w-fit items-center gap-1.5 text-xs font-medium font-body text-club hover:underline"
          >
            <Info size={14} aria-hidden="true" />
            Criterios de alerta
          </button>
          {puedeAdministrar && (
            <button
              type="button"
              onClick={() => setModalConfigurarAlertasAbierto(true)}
              className="flex w-fit items-center gap-1.5 text-xs font-medium font-body text-club hover:underline"
            >
              <Settings size={14} aria-hidden="true" />
              Configurar alertas
            </button>
          )}
        </div>
      )}

      <FilterBar filtros={filtrosBarra} valores={filtros} onCambiar={(id, valor) => setFiltros((f) => ({ ...f, [id]: valor }))} resultados={operacionesFiltradas.length} />

      {error && <p className="text-sm font-body text-danger">No se han podido cargar las operaciones: {error}</p>}

      {!error && operacionesSeleccionadas.length > 0 && (
        <div className="flex flex-col gap-3 rounded-lg border border-line bg-surface px-4 py-3 md:flex-row md:items-center">
          <p className="text-sm font-medium font-body text-ink">
            {operacionesSeleccionadas.length} {operacionesSeleccionadas.length === 1 ? 'seleccionada' : 'seleccionadas'}
          </p>
          <div className="flex flex-wrap items-center gap-2 md:ml-auto">
            <button
              type="button"
              onClick={() => setSeleccionadas([])}
              disabled={procesandoMasivo}
              className="px-2 text-sm font-medium font-body text-text-secondary hover:text-ink disabled:opacity-50"
            >
              Quitar selección
            </button>
            <SecondaryButton type="button" onClick={() => ejecutarMasivo(resolverOperacionesEnMasa)} disabled={procesandoMasivo} className="flex items-center gap-2">
              <CheckCheck size={16} className="text-club" aria-hidden="true" />
              Marcar resueltas
            </SecondaryButton>
            {puedeAdministrar && (
              <SecondaryButton type="button" onClick={() => setConfirmandoEliminar(true)} disabled={procesandoMasivo} className="flex items-center gap-2">
                <Trash2 size={16} className="text-danger" aria-hidden="true" />
                <span className="text-danger">Eliminar</span>
              </SecondaryButton>
            )}
          </div>
          {errorMasivo && <p className="text-sm font-body text-danger md:basis-full">{errorMasivo}</p>}
        </div>
      )}

      {!error && (
        <DataTable
          columnas={columnas}
          filas={operacionesFiltradas}
          claveFila={(o) => o.id}
          accionesPorFila={accionesFila}
          renderMobile={tarjetaMovil}
          seleccion={{ seleccionadas: idsSeleccionados, onCambiar: setSeleccionadas, etiquetaFila: (o) => o.descripcion || TIPO_INFO[o.tipo].etiqueta }}
          estadoVacio={
            <EmptyState
              icono={<Inbox size={48} className="text-club" aria-hidden="true" />}
              titulo={operacionesIniciales.length === 0 ? 'Bandeja vacía' : 'Sin resultados'}
              descripcion={
                operacionesIniciales.length === 0
                  ? 'No hay incidencias, tareas, alertas ni solicitudes registradas todavía.'
                  : 'Prueba a cambiar el tipo o los filtros seleccionados.'
              }
            />
          }
        />
      )}

      {operacionSeleccionada && (
        <ModalOperacion
          operacion={operacionSeleccionada}
          responsablesDisponibles={responsablesDisponibles}
          onCerrar={() => setOperacionSeleccionada(null)}
          onGuardado={() => {
            setOperacionSeleccionada(null)
            router.refresh()
          }}
        />
      )}

      {modalNuevaTareaAbierto && (
        <Modal titulo="Nueva tarea" onCerrar={() => setModalNuevaTareaAbierto(false)} conCerrar>
          <ModalNuevaTarea
            onCreada={() => {
              setModalNuevaTareaAbierto(false)
              router.refresh()
            }}
          />
        </Modal>
      )}

      {confirmandoEliminar && (
        <Modal titulo="Eliminar operaciones" onCerrar={() => !procesandoMasivo && setConfirmandoEliminar(false)} conCerrar>
          <div className="flex flex-col gap-4">
            <p className="text-sm font-body text-ink">
              ¿Eliminar {operacionesSeleccionadas.length === 1 ? '1 operación' : `${operacionesSeleccionadas.length} operaciones`}? Esta acción no se puede deshacer.
            </p>
            {incluyeAlertas && (
              <p className="flex items-start gap-1.5 rounded-md bg-competicion/20 px-2 py-1.5 text-xs font-body text-ink">
                <Bell size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
                Las alertas de entrenamiento insuficiente de esta semana se vuelven a generar al recargar la bandeja si la condición se sigue cumpliendo. Para quitarlas de la bandeja, márcalas resueltas.
              </p>
            )}
            <div className="flex justify-end gap-2">
              <SecondaryButton type="button" onClick={() => setConfirmandoEliminar(false)} disabled={procesandoMasivo}>
                Cancelar
              </SecondaryButton>
              <PrimaryButton type="button" tono="peligro" onClick={() => ejecutarMasivo(eliminarOperacionesEnMasa)} disabled={procesandoMasivo}>
                Eliminar
              </PrimaryButton>
            </div>
          </div>
        </Modal>
      )}

      {modalCriteriosAbierto && (
        <Modal titulo="Criterios de alerta" onCerrar={() => setModalCriteriosAbierto(false)} conCerrar>
          <ModalCriteriosAlerta />
        </Modal>
      )}

      {modalConfigurarAlertasAbierto && (
        <Modal titulo="Configurar alertas" onCerrar={() => setModalConfigurarAlertasAbierto(false)} conCerrar>
          <ModalConfigurarAlertas
            configuracionInicial={configuracionAlertasActual}
            onCancelar={() => setModalConfigurarAlertasAbierto(false)}
            onGuardado={(configuracion) => {
              setConfiguracionAlertasActual(configuracion)
              setModalConfigurarAlertasAbierto(false)
              router.refresh()
            }}
          />
        </Modal>
      )}
    </div>
  )
}
