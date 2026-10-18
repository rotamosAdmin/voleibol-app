'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ChevronLeft, Pencil, Trash2, Trophy, Users } from 'lucide-react'
import AdminPageHeader from '@/components/ui/AdminPageHeader'
import FilterBar from '@/components/ui/FilterBar'
import DataTable, { type DataTableColumna } from '@/components/ui/DataTable'
import DataCard, { type DataCardDato } from '@/components/ui/DataCard'
import EmptyState from '@/components/ui/EmptyState'
import Modal from '@/components/ui/Modal'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import StatusBadge from '@/components/ui/StatusBadge'
import VolleyballIcon from '@/components/ui/VolleyballIcon'
import { TIPOS_LIGA, CATEGORIAS, GENEROS, etiquetaDe, claseTipoLiga } from '@/lib/clasificacionEquipos'
import { filtrarEquipos, tieneCompeticion, type EquipoTemporada, type FiltroCompeticion } from '@/lib/temporadas/equiposDeTemporada'
import { borrarEquipo } from './actions'
import FormularioEquipo from './FormularioEquipo'

type FiltrosBarra = { tipoLiga: string; categoria: string; genero: string; competicion: FiltroCompeticion }

function entrenadores(equipo: EquipoTemporada): string {
  if (!equipo.entrenadorPrincipal) return 'Sin entrenador principal'
  return equipo.entrenadorSecundario ? `${equipo.entrenadorPrincipal} · 2º: ${equipo.entrenadorSecundario}` : equipo.entrenadorPrincipal
}

function sinClasificar(equipo: EquipoTemporada): boolean {
  return !equipo.tipoLiga || !equipo.categoria || !equipo.genero
}

/**
 * Listado completo de equipos de una temporada (feature #753): mismo
 * patrón que `PersonasExplorer` — `AdminPageHeader` (buscador + «Nuevo
 * equipo»), `FilterBar` y `DataTable` con tarjetas `DataCard` en móvil.
 * Los filtros arrancan de la URL (`?competicion=sin` desde el KPI del
 * bloque de la temporada; `?nuevo=1` abre el alta desde su estado vacío).
 * Alta, edición y borrado van en `Modal`; en una temporada cerrada no hay
 * ninguna de las tres (y el servidor las rechaza con `errorTemporadaCerrada`).
 */
export default function EquiposExplorer({
  temporada,
  equipos,
  filtrosIniciales,
  abrirAlta,
}: {
  temporada: { id: string; nombre: string; cerrada: boolean }
  equipos: EquipoTemporada[]
  filtrosIniciales: FiltrosBarra
  abrirAlta: boolean
}) {
  const router = useRouter()
  const [busqueda, setBusqueda] = useState('')
  const [filtros, setFiltros] = useState<FiltrosBarra>(filtrosIniciales)
  const [modalAlta, setModalAlta] = useState(abrirAlta && !temporada.cerrada)
  const [editando, setEditando] = useState<EquipoTemporada | null>(null)
  const [borrando, setBorrando] = useState<EquipoTemporada | null>(null)
  const [errorBorrado, setErrorBorrado] = useState<string | null>(null)
  const [procesando, setProcesando] = useState(false)
  // Feature #782: la `X` de «Nuevo/Editar equipo» no cierra mientras el formulario guarda (su «Cancelar» está deshabilitado).
  const [guardandoEquipo, setGuardandoEquipo] = useState(false)

  const filas = filtrarEquipos(equipos, { busqueda, ...filtros })
  const hrefTemporada = `/admin/temporadas/${temporada.id}`
  const hrefEquipo = (e: EquipoTemporada) => `${hrefTemporada}/equipos/${e.id}`

  function alGuardar() {
    setModalAlta(false)
    setEditando(null)
    router.refresh()
  }

  function cerrarBorrado() {
    setBorrando(null)
    setErrorBorrado(null)
  }

  async function confirmarBorrado() {
    if (!borrando) return
    setProcesando(true)
    setErrorBorrado(null)
    const resultado = await borrarEquipo(borrando.id, borrando.nombre)
    setProcesando(false)
    if (!resultado.ok) {
      setErrorBorrado(resultado.error)
      return
    }
    setBorrando(null)
    router.refresh()
  }

  // Feature #754: al listado de competiciones de la temporada filtrado por el equipo.
  function competicion(equipo: EquipoTemporada) {
    if (!tieneCompeticion(equipo)) return <StatusBadge label="Sin competición" tono="advertencia" />
    return (
      <span className="flex flex-col gap-0.5">
        {equipo.competiciones.map((c) => (
          <Link
            key={c.id}
            href={`${hrefTemporada}/competiciones?equipo=${equipo.id}`}
            onClick={(evento) => evento.stopPropagation()}
            className="text-info hover:underline"
          >
            {c.etiqueta}
          </Link>
        ))}
      </span>
    )
  }

  const columnas: DataTableColumna<EquipoTemporada>[] = [
    {
      id: 'nombre',
      etiqueta: 'Equipo',
      ordenable: true,
      valorOrden: (e) => e.nombre,
      render: (e) => (
        <span className="flex items-center gap-2">
          <VolleyballIcon size={18} className="shrink-0 text-ink" aria-hidden="true" />
          <span className="min-w-0">
            <span className="block font-medium text-ink">{e.nombre}</span>
            {sinClasificar(e) && <StatusBadge label="Faltan datos por rellenar" tono="error" />}
          </span>
        </span>
      ),
    },
    {
      id: 'tipoLiga',
      etiqueta: 'Tipo de liga',
      ordenable: true,
      valorOrden: (e) => etiquetaDe(TIPOS_LIGA, e.tipoLiga),
      render: (e) => <span className={`rounded-md px-2 py-0.5 text-xs ${claseTipoLiga(e.tipoLiga)}`}>{etiquetaDe(TIPOS_LIGA, e.tipoLiga)}</span>,
    },
    {
      id: 'categoria',
      etiqueta: 'Categoría',
      ordenable: true,
      valorOrden: (e) => CATEGORIAS.findIndex((c) => c.valor === e.categoria),
      render: (e) => etiquetaDe(CATEGORIAS, e.categoria),
    },
    { id: 'genero', etiqueta: 'Género', ordenable: true, valorOrden: (e) => etiquetaDe(GENEROS, e.genero), render: (e) => etiquetaDe(GENEROS, e.genero) },
    { id: 'entrenadores', etiqueta: 'Entrenadores', ordenable: true, valorOrden: entrenadores, render: (e) => <span className="text-text-secondary">{entrenadores(e)}</span> },
    { id: 'competicion', etiqueta: 'Competición', render: competicion },
  ]

  function accionesFila(equipo: EquipoTemporada) {
    if (temporada.cerrada) return null
    return (
      <>
        <button
          type="button"
          onClick={() => setEditando(equipo)}
          className="rounded-lg p-1.5 text-text-secondary hover:bg-marfil hover:text-ink"
          aria-label={`Editar ${equipo.nombre}`}
          title="Editar"
        >
          <Pencil size={16} />
        </button>
        <button
          type="button"
          onClick={() => setBorrando(equipo)}
          className="rounded-lg p-1.5 text-danger hover:bg-marfil"
          aria-label={`Borrar ${equipo.nombre}`}
          title="Borrar"
        >
          <Trash2 size={16} />
        </button>
      </>
    )
  }

  function tarjetaMovil(equipo: EquipoTemporada) {
    const datos: DataCardDato[] = [
      { icono: <Users size={16} />, etiqueta: 'Entrenadores', valor: entrenadores(equipo) },
      {
        icono: <Trophy size={16} />,
        etiqueta: 'Competición',
        valor: tieneCompeticion(equipo) ? equipo.competiciones.map((c) => c.etiqueta).join(', ') : 'Sin competición',
      },
    ]
    return (
      <DataCard
        variante="compacta"
        iniciales={equipo.nombre.slice(0, 2).toUpperCase()}
        estadoLabel={sinClasificar(equipo) ? 'Faltan datos por rellenar' : etiquetaDe(TIPOS_LIGA, equipo.tipoLiga)}
        tono={sinClasificar(equipo) ? 'error' : 'neutral'}
        nombre={equipo.nombre}
        subtitulo={[etiquetaDe(CATEGORIAS, equipo.categoria), etiquetaDe(GENEROS, equipo.genero)].join(' · ')}
        href={hrefEquipo(equipo)}
        datos={datos}
        acciones={temporada.cerrada ? undefined : accionesFila(equipo)}
      />
    )
  }

  const opciones = (lista: readonly { valor: string; etiqueta: string }[], todos: string) => [
    { value: '', label: todos },
    ...lista.map((item) => ({ value: item.valor, label: item.etiqueta })),
  ]

  return (
    <div className="flex flex-col gap-6">
      <Link href={hrefTemporada} className="flex items-center gap-1 self-start font-body text-sm text-text-secondary hover:text-ink">
        <ChevronLeft size={16} aria-hidden="true" />
        {temporada.nombre}
      </Link>

      <AdminPageHeader
        titulo="Equipos"
        subtitulo={`${temporada.nombre}${temporada.cerrada ? ' · cerrada, solo consulta' : ''}`}
        buscarValor={busqueda}
        buscarPlaceholder="Buscar equipo…"
        onBuscarChange={setBusqueda}
        botonLabel={temporada.cerrada ? undefined : 'Nuevo equipo'}
        onBotonClick={temporada.cerrada ? undefined : () => setModalAlta(true)}
      />

      <FilterBar
        filtros={[
          { id: 'tipoLiga', etiqueta: 'Tipo de liga', opciones: opciones(TIPOS_LIGA, 'Todos') },
          { id: 'categoria', etiqueta: 'Categoría', opciones: opciones(CATEGORIAS, 'Todas') },
          { id: 'genero', etiqueta: 'Género', opciones: opciones(GENEROS, 'Todos') },
          {
            id: 'competicion',
            etiqueta: 'Competición',
            opciones: [
              { value: '', label: 'Todas' },
              { value: 'con', label: 'Con competición' },
              { value: 'sin', label: 'Sin competición' },
            ],
          },
        ]}
        valores={filtros}
        onCambiar={(id, valor) => setFiltros((f) => ({ ...f, [id]: valor }))}
        resultados={filas.length}
      />

      {equipos.length === 0 ? (
        <EmptyState
          icono={<VolleyballIcon size={48} className="text-club" />}
          titulo="Sin equipos"
          descripcion="Todavía no hay ningún equipo en esta temporada."
          primario={temporada.cerrada ? undefined : { label: 'Nuevo equipo', onClick: () => setModalAlta(true) }}
        />
      ) : (
        <DataTable
          columnas={columnas}
          filas={filas}
          claveFila={(e) => e.id}
          accionesPorFila={temporada.cerrada ? undefined : accionesFila}
          filaHref={hrefEquipo}
          renderMobile={tarjetaMovil}
          pageSize={20}
          estadoVacio={<p className="font-body text-sm text-text-secondary">Ningún equipo coincide con la búsqueda o los filtros.</p>}
        />
      )}

      {modalAlta && (
        <Modal titulo="Nuevo equipo" onCerrar={() => !guardandoEquipo && setModalAlta(false)} ancho="md" conCerrar>
          <FormularioEquipo temporadaId={temporada.id} onGuardado={alGuardar} onCancelar={() => setModalAlta(false)} onGuardando={setGuardandoEquipo} />
        </Modal>
      )}

      {editando && (
        <Modal titulo="Editar equipo" onCerrar={() => !guardandoEquipo && setEditando(null)} ancho="md" conCerrar>
          <FormularioEquipo temporadaId={temporada.id} equipo={editando} onGuardado={alGuardar} onCancelar={() => setEditando(null)} onGuardando={setGuardandoEquipo} />
        </Modal>
      )}

      {borrando && (
        <Modal titulo="Borrar equipo" onCerrar={() => !procesando && cerrarBorrado()} conCerrar>
          <div className="flex flex-col gap-4">
            <p className="font-body text-sm text-ink">
              ¿Borrar el equipo «{borrando.nombre}»? Esta acción no se puede deshacer.
            </p>
            {errorBorrado && <p className="font-body text-sm text-danger">{errorBorrado}</p>}
            <div className="flex justify-end gap-2">
              <SecondaryButton type="button" onClick={cerrarBorrado} disabled={procesando}>
                Cancelar
              </SecondaryButton>
              <PrimaryButton type="button" tono="peligro" onClick={confirmarBorrado} disabled={procesando}>
                {procesando ? 'Borrando…' : 'Borrar'}
              </PrimaryButton>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}
