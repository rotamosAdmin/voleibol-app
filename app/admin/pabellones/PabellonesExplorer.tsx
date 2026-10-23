'use client'

import { useMemo, useState } from 'react'
import { Building2, ChevronRight, CircleCheck, CircleX, MapPin, Pencil, Plus, Search, TriangleAlert } from 'lucide-react'
import DataTable, { type DataTableColumna } from '@/components/ui/DataTable'
import EmptyState from '@/components/ui/EmptyState'
import FilterBar from '@/components/ui/FilterBar'
import KpiCard from '@/components/ui/KpiCard'
import PageHeader from '@/components/ui/PageHeader'
import PrimaryButton from '@/components/ui/PrimaryButton'
import StatusBadge from '@/components/ui/StatusBadge'
import { resumenFaltantesPabellon, type ResumenFaltantes } from '@/lib/pabellones/faltantes'
import { TIPOS_PABELLON, etiquetaTipoPabellon } from '@/lib/pabellones/tipos'
import MenuFilaPabellon from './MenuFilaPabellon'
import type { PabellonPantalla } from './modelo'
import PanelPabellon from './PanelPabellon'
import type { ProveedorFederacionOpcion } from './pabellonesComun'

type FilaLista = PabellonPantalla & { resumen: ResumenFaltantes | null }

const FILTRO_ESTADO = [
  { value: 'todos', label: 'Todos' },
  { value: 'activos', label: 'Activos' },
  { value: 'inactivos', label: 'Inactivos' },
] as const
const FILTRO_ATENCION = { value: 'atencion', label: 'Requieren atención' } as const
const FILTRO_TIPO = [{ value: 'todos', label: 'Todos' }, ...TIPOS_PABELLON] as const

function normalizar(texto: string) {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
}

function textoCanchas(total: number) {
  return `${total} ${total === 1 ? 'cancha' : 'canchas'}`
}

function textoFaltan(resumen: ResumenFaltantes) {
  return `Faltan ${resumen.balonesFaltantes} ${resumen.balonesFaltantes === 1 ? 'balón' : 'balones'} en ${textoCanchas(resumen.canchasAfectadas)}`
}

function Miniatura({ fila, tamano }: { fila: FilaLista; tamano: string }) {
  return (
    <span className={`flex ${tamano} shrink-0 items-center justify-center overflow-hidden rounded-lg border border-line bg-marfil text-text-secondary`}>
      {fila.imagen_url ? (
        // eslint-disable-next-line @next/next/no-img-element -- imagen ya guardada en Storage
        <img src={fila.imagen_url} alt="" className="h-full w-full object-cover" />
      ) : (
        <Building2 size={20} strokeWidth={1.75} aria-hidden="true" />
      )}
    </span>
  )
}

// Feature #267: con `onVerAtencion` (listado de escritorio) el triángulo es un
// botón que abre el pabellón con el aviso y la incidencia a la vista; sin él
// (tarjeta móvil, que ya es un botón entero) es solo el indicador.
function EstadoPabellon({ fila, onVerAtencion }: { fila: FilaLista; onVerAtencion?: () => void }) {
  const aviso = fila.resumen && fila.resumen.canchasAfectadas > 0 ? fila.resumen : null
  const contenido = aviso && (
    <>
      <TriangleAlert size={14} className="shrink-0 text-danger" aria-hidden="true" />
      <StatusBadge label={textoCanchas(aviso.canchasAfectadas)} tono="error" />
      <span className="sr-only">con faltantes de balones: {textoFaltan(aviso)}</span>
    </>
  )
  return (
    <div className="flex flex-wrap items-center gap-2">
      <StatusBadge punto label={fila.disponible ? 'Activo' : 'Inactivo'} tono={fila.disponible ? 'exito' : 'error'} />
      {aviso &&
        (onVerAtencion ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onVerAtencion()
            }}
            title={`${textoFaltan(aviso)}. Pulsa para ver la incidencia`}
            aria-label={`Ver la incidencia de ${fila.nombre}: ${textoFaltan(aviso)}`}
            className="inline-flex items-center gap-1 rounded-lg hover:bg-danger/10"
          >
            {contenido}
          </button>
        ) : (
          <span className="inline-flex items-center gap-1" title={textoFaltan(aviso)}>
            {contenido}
          </span>
        ))}
    </div>
  )
}

// `avisosBalones` en falso (datos de balones sin cargar) apaga todos los
// avisos de faltantes: sin esos datos no hay forma de calcularlos bien.
// `soloLectura` / `soloBalones` (features #603/#604) se pasan tal cual al
// panel, que es quien decide qué se puede editar.
export default function PabellonesExplorer({
  pabellones,
  proveedores,
  avisosBalones,
  soloLectura,
  soloBalones,
  enlaceOperaciones = false,
}: {
  pabellones: PabellonPantalla[]
  proveedores: ProveedorFederacionOpcion[]
  avisosBalones: boolean
  soloLectura: boolean
  soloBalones: boolean
  enlaceOperaciones?: boolean
}) {
  const [busqueda, setBusqueda] = useState('')
  const [filtros, setFiltros] = useState({ estado: 'todos', tipo: 'todos' })
  // `abierto`: id del pabellón en el panel; 'nuevo' = alta; null = cerrado.
  const [abierto, setAbierto] = useState<string | 'nuevo' | null>(null)
  // Feature #267: el pabellón se abrió desde el triángulo de advertencia.
  const [desdeAviso, setDesdeAviso] = useState(false)
  const abrir = (id: string | 'nuevo' | null, conAviso = false) => {
    setDesdeAviso(conAviso)
    setAbierto(id)
  }

  const filas: FilaLista[] = useMemo(
    () => pabellones.map((p) => ({ ...p, resumen: avisosBalones ? resumenFaltantesPabellon(p.canchas) : null })),
    [pabellones, avisosBalones]
  )

  const requiereAtencion = (f: FilaLista) => (f.resumen?.canchasAfectadas ?? 0) > 0
  const activos = filas.filter((f) => f.disponible).length
  const conAtencion = filas.filter(requiereAtencion).length

  const visibles = useMemo(() => {
    const termino = normalizar(busqueda.trim())
    return filas.filter((f) => {
      if (filtros.estado === 'activos' && !f.disponible) return false
      if (filtros.estado === 'inactivos' && f.disponible) return false
      if (filtros.estado === 'atencion' && !requiereAtencion(f)) return false
      if (filtros.tipo !== 'todos' && f.tipo !== filtros.tipo) return false
      if (!termino) return true
      return normalizar(f.nombre).includes(termino) || normalizar(f.direccion ?? '').includes(termino)
    })
  }, [filas, busqueda, filtros])

  const pabellonAbierto = abierto && abierto !== 'nuevo' ? (pabellones.find((p) => p.id === abierto) ?? null) : null
  const accion = soloLectura && !soloBalones ? 'Ver' : 'Editar'

  const columnas: DataTableColumna<FilaLista>[] = [
    {
      id: 'nombre',
      etiqueta: 'Nombre',
      ordenable: true,
      valorOrden: (f) => normalizar(f.nombre),
      render: (f) => (
        <span className="flex items-center gap-3">
          <Miniatura fila={f} tamano="h-14 w-14" />
          <span className="font-body text-sm font-semibold text-ink">{f.nombre}</span>
        </span>
      ),
    },
    {
      id: 'tipo',
      etiqueta: 'Tipo',
      render: (f) => (
        <span className="flex items-center gap-2 text-text-secondary">
          <Building2 size={18} strokeWidth={1.75} className="shrink-0 text-club" aria-hidden="true" />
          {etiquetaTipoPabellon(f.tipo)}
        </span>
      ),
    },
    {
      id: 'canchas',
      etiqueta: 'Canchas',
      ordenable: true,
      valorOrden: (f) => f.canchas.length,
      render: (f) => <span className="tabular-nums">{f.canchas.length}</span>,
    },
    {
      id: 'direccion',
      etiqueta: 'Dirección',
      render: (f) =>
        f.direccion ? (
          <span className="flex items-start gap-2 text-text-secondary">
            <MapPin size={16} className="mt-0.5 shrink-0 text-club" aria-hidden="true" />
            {f.direccion}
          </span>
        ) : (
          <span className="text-text-secondary">Sin dirección</span>
        ),
    },
    { id: 'estado', etiqueta: 'Estado', render: (f) => <EstadoPabellon fila={f} onVerAtencion={() => abrir(f.id, true)} /> },
  ]

  return (
    <div className="space-y-4">
      <PageHeader
        titulo="Pabellones y canchas"
        subtitulo="Gestiona los pabellones y canchas de tu club."
        icono={<MapPin size={36} strokeWidth={1.75} className="text-club" aria-hidden="true" />}
        tipografiaTitulo="texto"
        sinSeparador
      />

      <FilterBar
        inicio={
          <div className="relative min-w-[220px] flex-1 basis-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-club" size={18} aria-hidden="true" />
            <input
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Buscar por nombre, dirección o localidad…"
              aria-label="Buscar pabellones"
              className="h-11 w-full rounded-lg border border-line bg-surface pl-10 pr-3 text-sm font-body focus:border-club focus:outline-none"
            />
          </div>
        }
        filtros={[
          { id: 'estado', etiqueta: 'Estado', opciones: avisosBalones ? [...FILTRO_ESTADO, FILTRO_ATENCION] : FILTRO_ESTADO },
          { id: 'tipo', etiqueta: 'Tipo', opciones: FILTRO_TIPO },
        ]}
        valores={filtros}
        onCambiar={(id, valor) => setFiltros((anteriores) => ({ ...anteriores, [id]: valor }))}
        fin={
          !soloLectura && (
            <PrimaryButton type="button" onClick={() => abrir('nuevo')} className="flex items-center justify-center gap-2">
              <Plus size={18} aria-hidden="true" />
              Nuevo pabellón
            </PrimaryButton>
          )
        }
      />

      <div className="rounded-lg border border-line bg-surface p-3">
        <div className={`grid gap-3 ${avisosBalones ? 'grid-cols-3 lg:grid-cols-4' : 'grid-cols-3'}`}>
          <KpiCard icono={<Building2 size={20} />} titulo="Total pabellones" valor={filas.length} />
          <KpiCard icono={<CircleCheck size={20} />} titulo="Pabellones activos" valor={activos} />
          <div className={avisosBalones ? 'hidden lg:block' : ''}>
            <KpiCard icono={<CircleX size={20} />} titulo="Pabellones inactivos" valor={filas.length - activos} />
          </div>
          {avisosBalones && (
            <KpiCard
              icono={<TriangleAlert size={20} />}
              titulo="Requieren atención"
              valor={conAtencion}
              estado={conAtencion > 0 ? 'error' : 'normal'}
              resaltada
            />
          )}
        </div>
        {!avisosBalones && (
          <p className="mt-2 text-xs font-body text-text-secondary">
            No se ha podido comprobar la disponibilidad de balones, así que no se muestran avisos de atención.
          </p>
        )}
      </div>

      <DataTable
        columnas={columnas}
        filas={visibles}
        claveFila={(f) => f.id}
        alPulsarFila={(f) => abrir(f.id)}
        cabecera="texto"
        unidades="pabellones"
        accionesPorFila={(f) => (
          <>
            <button
              type="button"
              onClick={() => abrir(f.id)}
              aria-label={`${accion} ${f.nombre} y consultar sus canchas`}
              title={`${accion} y consultar canchas`}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-line text-club hover:bg-marfil"
            >
              <Pencil size={16} aria-hidden="true" />
            </button>
            <MenuFilaPabellon pabellon={f} soloLectura={soloLectura} onAbrir={() => abrir(f.id)} />
          </>
        )}
        renderMobile={(f) => (
          <button
            type="button"
            onClick={() => abrir(f.id, requiereAtencion(f))}
            aria-label={`${accion} ${f.nombre} y consultar sus canchas`}
            className={`w-full rounded-lg border p-3 text-left ${requiereAtencion(f) ? 'border-danger/40 bg-danger/10' : 'border-line bg-surface'}`}
          >
            <span className="flex items-center gap-3">
              <Miniatura fila={f} tamano="h-12 w-12" />
              <span className="min-w-0 flex-1">
                <span className="block font-body text-sm font-semibold leading-tight text-ink">{f.nombre}</span>
                <span className="mt-0.5 flex items-center gap-1 font-body text-xs text-text-secondary">
                  <Building2 size={14} aria-hidden="true" />
                  {etiquetaTipoPabellon(f.tipo)}
                </span>
              </span>
              <EstadoPabellon fila={f} />
              <ChevronRight size={18} className="shrink-0 text-club" aria-hidden="true" />
            </span>
            {f.resumen && f.resumen.faltantes.length > 0 && (
              <span className="mt-2 flex items-start gap-1.5 font-body text-xs text-danger">
                <TriangleAlert size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
                <span>
                  {f.resumen.faltantes.map((x) => `${x.canchaNombre} (${x.tipo}: ${x.disponibles} / ${x.asignados}, faltan ${x.faltan})`).join(' · ')}
                </span>
              </span>
            )}
          </button>
        )}
        estadoVacio={
          <EmptyState
            compacta
            icono={<MapPin size={32} className="text-club" aria-hidden="true" />}
            titulo={pabellones.length === 0 ? 'Sin pabellones' : 'Sin resultados'}
            descripcion={
              pabellones.length === 0
                ? `Todavía no hay pabellones creados.${soloLectura ? '' : ' Añade el primero con «Nuevo pabellón».'}`
                : 'Ningún pabellón coincide con la búsqueda o los filtros.'
            }
          />
        }
      />

      {abierto === 'nuevo' && !soloLectura && (
        <PanelPabellon
          key="nuevo"
          pabellon={null}
          proveedores={proveedores}
          avisosBalones={avisosBalones}
          soloLectura={soloLectura}
          soloBalones={soloBalones}
          onCerrar={() => abrir(null)}
        />
      )}
      {pabellonAbierto && (
        <PanelPabellon
          key={`${pabellonAbierto.id}-${desdeAviso}`}
          pabellon={pabellonAbierto}
          proveedores={proveedores}
          avisosBalones={avisosBalones}
          soloLectura={soloLectura}
          soloBalones={soloBalones}
          enlaceOperaciones={enlaceOperaciones}
          atencionInicial={desdeAviso}
          onCerrar={() => abrir(null)}
        />
      )}
    </div>
  )
}
