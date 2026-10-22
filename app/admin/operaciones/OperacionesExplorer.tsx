'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Inbox, Info, Settings } from 'lucide-react'
import AdminPageHeader from '@/components/ui/AdminPageHeader'
import SegmentTabs from '@/components/ui/SegmentTabs'
import FilterBar from '@/components/ui/FilterBar'
import DataTable from '@/components/ui/DataTable'
import EmptyState from '@/components/ui/EmptyState'
import Modal from '@/components/ui/Modal'
import { resolverOperacionesEnMasa, eliminarOperacionesEnMasa } from './actions'
import ModalOperacion from './ModalOperacion'
import ModalNuevaTarea from './ModalNuevaTarea'
import ModalCriteriosAlerta from './ModalCriteriosAlerta'
import ModalConfigurarAlertas from './ModalConfigurarAlertas'
import { BarraAccionesMasivas, ModalEliminarOperaciones } from './AccionesMasivasOperaciones'
import { AccionesFilaOperacion, columnasOperaciones, TarjetaMovilOperacion } from './ColumnasOperaciones'
import {
  AREAS,
  SIN_PRIORIDAD,
  SUBTIPOS_INCIDENCIA,
  TIPO_INFO,
  TODOS,
  coincideBusqueda,
  opcionesPrioridad,
  type OperacionRow,
} from './modeloOperaciones'
import type { ConfiguracionAlerta } from '@/lib/operaciones/configuracionAlertas'
import { useZonaClub } from '@/components/ProveedorZonaClub'
import type { ResponsableDisponible } from '@/lib/operaciones/bandejaOperaciones'

export type { OperacionRow, ResponsableDisponible }
export { AREAS, SUBTIPOS_INCIDENCIA }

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

  const columnas = columnasOperaciones(zona)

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


      {!error && operacionesSeleccionadas.length > 0 && (
        <BarraAccionesMasivas
          seleccionadas={operacionesSeleccionadas.length}
          procesando={procesandoMasivo}
          error={errorMasivo}
          puedeAdministrar={puedeAdministrar}
          onQuitarSeleccion={() => setSeleccionadas([])}
          onResolver={() => ejecutarMasivo(resolverOperacionesEnMasa)}
          onEliminar={() => setConfirmandoEliminar(true)}
        />
      )}

      {!error && (
        <DataTable
          columnas={columnas}
          filas={operacionesFiltradas}
          claveFila={(o) => o.id}
          accionesPorFila={(op) => <AccionesFilaOperacion operacion={op} onGestionar={setOperacionSeleccionada} />}
          renderMobile={(op) => <TarjetaMovilOperacion operacion={op} onGestionar={setOperacionSeleccionada} />}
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
        <ModalEliminarOperaciones
          cantidad={operacionesSeleccionadas.length}
          incluyeAlertas={incluyeAlertas}
          procesando={procesandoMasivo}
          onConfirmar={() => ejecutarMasivo(eliminarOperacionesEnMasa)}
          onCerrar={() => setConfirmandoEliminar(false)}
        />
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
