'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { RefreshCw } from 'lucide-react'
import FormField from '@/components/ui/FormField'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import {
  crearCompeticion,
  actualizarCompeticion,
  actualizarReglasCompeticion,
  actualizarCatalogoDeProveedor,
  type DatosCompeticion,
} from '../competicionesActions'
import {
  ETIQUETA_MODALIDAD,
  MODALIDADES,
  etiquetaSets,
  opcionesSets,
  setsPorDefecto,
  type Modalidad,
  type ReglasCompeticion,
  type SetsPorPartido,
} from '@/lib/competiciones/reglasCompeticion'
import ExploradorCatalogoCompleto from './ExploradorCatalogoCompleto'
import type { CompeticionCatalogoDTO } from '@/lib/competiciones/proveedores/CompetitionProvider'
import type { EquipoOpcion } from '@/lib/partidos/gestionPartidos'
import type { ProveedorOpcion, CatalogoOpcion, CompeticionRow } from '@/lib/temporadas/competicionesDeTemporada'

const PROVEEDOR_MANUAL = 'manual'
const SIN_SELECCION = ''
const SIN_NUMERO_FIJO = 'sin-numero-fijo'

const CLASE_SELECT =
  'h-11 w-full rounded-lg border border-line bg-surface px-3 text-sm font-body focus:border-club focus:outline-none disabled:opacity-50'

function valorSets(sets: SetsPorPartido): string {
  return sets === null ? SIN_NUMERO_FIJO : String(sets)
}

function setsDeValor(valor: string): SetsPorPartido {
  return valor === SIN_NUMERO_FIJO ? null : (Number(valor) as 5 | 3)
}

function claveCatalogo(opcion: { temporadaExterna: string; externalId: string }): string {
  return `${opcion.temporadaExterna}||${opcion.externalId}`
}

function etiquetaCatalogo(opcion: CatalogoOpcion): string {
  const base = [opcion.categoria, opcion.genero, opcion.division, opcion.grupo].filter(Boolean).join(' · ') || opcion.externalId
  // Issue #513: aunque el desplegable de tipo ya filtra por tipo elegido,
  // repetirlo aquí evita que la opción vuelva a ser indistinguible de otra
  // igual de un tipo distinto en cuanto se mira fuera del propio formulario
  // (p. ej. al revisar visualmente antes de confirmar).
  return opcion.tipoCompeticion ? `${opcion.tipoCompeticion} · ${base}` : base
}

type FormularioCompeticionProps = {
  /** Feature #751: temporada de cuyos datos del club sale el catálogo («Actualizar catálogo»). */
  temporadaId: string
  equipos: EquipoOpcion[]
  proveedores: ProveedorOpcion[]
  catalogo: CatalogoOpcion[]
  /** Presente en modo edición (issue #489) — el equipo queda fijo y el resto de campos se precargan. */
  competicion?: CompeticionRow
  onCreado: () => void
}

/**
 * Alta y edición de competición (issues #359/#489) — equipo + proveedor; si
 * el proveedor no es manual, selector sobre el catálogo cacheado
 * (`catalogo_competiciones_proveedor`, con acción "Actualizar catálogo"
 * antes de poder elegir); si es manual, los mismos campos en texto libre,
 * como ya se hace hoy a mano con `partidos`.
 *
 * En modo edición (`competicion` presente) el equipo queda fijo — cambiarlo
 * equivale a borrar y crear otro enlace (issue #490) — y, si el proveedor
 * tiene catálogo, no se preselecciona ninguna entrada: se obliga a
 * reelegirla explícitamente (la propia issue #489 lo pide así), sin asumir
 * que la entrada original siga existiendo tal cual en el catálogo cacheado.
 *
 * Feature #764: modalidad, sets por partido (playa solo a 3) y fecha de fin
 * opcional. Si la competición ya tiene partidos finalizados, el enlace no se
 * puede editar (#489) y el formulario muestra solo esos tres campos
 * (`actualizarReglasCompeticion`).
 */
export default function FormularioCompeticion({ temporadaId, equipos, proveedores, catalogo, competicion, onCreado }: FormularioCompeticionProps) {
  const router = useRouter()
  const [equipoId, setEquipoId] = useState(competicion?.equipoId ?? equipos[0]?.id ?? '')
  const [proveedorId, setProveedorId] = useState(competicion?.proveedorId ?? proveedores[0]?.id ?? '')
  const [tipoSeleccionado, setTipoSeleccionado] = useState(SIN_SELECCION)
  const [catalogoSeleccionado, setCatalogoSeleccionado] = useState(SIN_SELECCION)
  const [categoria, setCategoria] = useState(competicion?.categoria ?? '')
  const [genero, setGenero] = useState(competicion?.genero ?? '')
  const [division, setDivision] = useState(competicion?.division ?? '')
  const [grupo, setGrupo] = useState(competicion?.grupo ?? '')
  const [nombre, setNombre] = useState(competicion?.nombre ?? '')
  const [modalidad, setModalidad] = useState<Modalidad>(competicion?.modalidad ?? 'pista')
  const [setsPorPartido, setSetsPorPartido] = useState<SetsPorPartido>(competicion ? competicion.setsPorPartido : 5)
  const [fechaFin, setFechaFin] = useState(competicion?.fechaFin ?? '')
  const soloReglas = !!competicion?.tienePartidoFinalizado
  const [error, setError] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [actualizandoCatalogo, setActualizandoCatalogo] = useState(false)
  // Issue #524: explorador del catálogo completo de la federación, vía de
  // escape cuando "Actualizar catálogo" (limitado a lo que el proveedor
  // asocia al club) no trae una competición que el club sí tiene de verdad.
  // Oculto tras un enlace hasta que el admin lo necesita, para no complicar
  // el caso normal (seleccionar del catálogo ya cargado).
  const [exploradorAbierto, setExploradorAbierto] = useState(false)

  const proveedor = proveedores.find((p) => p.id === proveedorId)
  const esManual = !proveedor || proveedor.code === PROVEEDOR_MANUAL
  const catalogoDelProveedor = catalogo.filter((c) => c.proveedorId === proveedorId)
  // Issue #501: si el catálogo del proveedor distingue tipo de competición
  // (FMVB: "Federadas"/"Copa CAM"/...), se elige primero el tipo y el
  // desplegable de competición se filtra a ese tipo — igual que hace la
  // propia intranet de FMVB. Si el catálogo no trae ese dato (proveedor sin
  // el concepto, o caché sin refrescar desde antes de esta issue), se cae al
  // único desplegable de siempre, sin el paso de tipo.
  const tiposDelProveedor = [...new Set(catalogoDelProveedor.map((c) => c.tipoCompeticion).filter((t): t is string => !!t))].sort((a, b) =>
    a.localeCompare(b)
  )
  const catalogoDelTipo = tiposDelProveedor.length > 0 ? catalogoDelProveedor.filter((c) => c.tipoCompeticion === tipoSeleccionado) : catalogoDelProveedor

  async function actualizarCatalogo() {
    setActualizandoCatalogo(true)
    setError(null)
    const resultado = await actualizarCatalogoDeProveedor(proveedorId, temporadaId)
    setActualizandoCatalogo(false)

    if (!resultado.ok) {
      setError(resultado.error)
      return
    }
    router.refresh()
  }

  // Issue #524: al encontrar una competición con ExploradorCatalogoCompleto,
  // ya ha quedado añadida a catalogo_competiciones_proveedor
  // (CompetitionService.buscarCompeticionPorId, disparado por el propio
  // explorador): al refrescar, el desplegable normal ya la ofrece — solo
  // falta preseleccionarla, igual que si el admin la hubiera elegido allí.
  function alEncontrarEnExplorador(competicionEncontrada: CompeticionCatalogoDTO) {
    setTipoSeleccionado(competicionEncontrada.tipoCompeticion ?? SIN_SELECCION)
    setCatalogoSeleccionado(claveCatalogo(competicionEncontrada))
    setExploradorAbierto(false)
    router.refresh()
  }

  function cambiarModalidad(nueva: Modalidad) {
    setModalidad(nueva)
    // Cada modalidad arranca con sus sets por defecto (pista 5, playa 3);
    // «sin número fijo» se respeta, existe en las dos.
    if (setsPorPartido !== null) setSetsPorPartido(setsPorDefecto(nueva))
  }

  async function crear(evento: React.FormEvent) {
    evento.preventDefault()

    const reglas: ReglasCompeticion = { modalidad, setsPorPartido, fechaFin: fechaFin || null }

    if (competicion && soloReglas) {
      setError(null)
      setGuardando(true)
      const resultado = await actualizarReglasCompeticion(competicion.id, reglas)
      setGuardando(false)
      if (!resultado.ok) {
        setError(resultado.error)
        return
      }
      onCreado()
      return
    }

    if (!equipoId || !proveedorId) {
      setError('Selecciona el equipo y el proveedor.')
      return
    }
    if (!esManual && tiposDelProveedor.length > 0 && !tipoSeleccionado) {
      setError('Selecciona el tipo de competición.')
      return
    }
    if (!esManual && !catalogoSeleccionado) {
      setError('Selecciona una competición del catálogo (o actualízalo si está vacío).')
      return
    }

    const elegida = catalogoDelProveedor.find((c) => claveCatalogo(c) === catalogoSeleccionado)

    setError(null)
    setGuardando(true)

    const datos: DatosCompeticion = esManual
      ? {
          equipoId,
          proveedorId,
          externalId: null,
          temporadaExterna: null,
          categoria: categoria.trim() || null,
          genero: genero.trim() || null,
          division: division.trim() || null,
          grupo: grupo.trim() || null,
          nombre: nombre.trim() || null,
          tipoCompeticion: null,
          ...reglas,
        }
      : {
          equipoId,
          proveedorId,
          externalId: elegida?.externalId ?? null,
          temporadaExterna: elegida?.temporadaExterna ?? null,
          categoria: elegida?.categoria ?? null,
          genero: elegida?.genero ?? null,
          division: elegida?.division ?? null,
          grupo: elegida?.grupo ?? null,
          nombre: nombre.trim() || null,
          tipoCompeticion: elegida?.tipoCompeticion ?? null,
          ...reglas,
        }

    const resultado = competicion ? await actualizarCompeticion(competicion.id, datos) : await crearCompeticion(datos)
    setGuardando(false)

    if (!resultado.ok) {
      setError(resultado.error)
      return
    }
    onCreado()
  }

  const camposReglas = (
    <>
      <div className="flex gap-3">
        <div className="min-w-0 flex-1">
          <FormField label="Modalidad" htmlFor="competicion-modalidad">
            <select
              id="competicion-modalidad"
              value={modalidad}
              onChange={(e) => cambiarModalidad(e.target.value as Modalidad)}
              className={CLASE_SELECT}
            >
              {MODALIDADES.map((m) => (
                <option key={m} value={m}>
                  {ETIQUETA_MODALIDAD[m]}
                </option>
              ))}
            </select>
          </FormField>
        </div>
        <div className="min-w-0 flex-1">
          <FormField label="Sets por partido" htmlFor="competicion-sets">
            <select
              id="competicion-sets"
              value={valorSets(setsPorPartido)}
              onChange={(e) => setSetsPorPartido(setsDeValor(e.target.value))}
              className={CLASE_SELECT}
            >
              {opcionesSets(modalidad).map((sets) => (
                <option key={valorSets(sets)} value={valorSets(sets)}>
                  {etiquetaSets(sets)}
                </option>
              ))}
            </select>
          </FormField>
        </div>
      </div>

      <FormField
        label="Fecha de fin"
        htmlFor="competicion-fecha-fin"
        helper="Opcional. Desde el día siguiente la competición ya no se sincroniza con el organizador."
      >
        <input
          id="competicion-fecha-fin"
          type="date"
          value={fechaFin}
          onChange={(e) => setFechaFin(e.target.value)}
          className="h-11 w-full rounded-lg border border-line bg-surface px-3 text-sm font-body focus:border-club focus:outline-none"
        />
      </FormField>
    </>
  )

  if (soloReglas) {
    return (
      <form onSubmit={crear} className="flex max-h-[75vh] flex-col gap-3 overflow-y-auto pr-1">
        <p className="font-body text-sm text-text-secondary">
          Ya hay partidos finalizados bajo esta competición: el enlace con el organizador no se puede cambiar, solo la
          modalidad, los sets y la fecha de fin.
        </p>
        {camposReglas}
        {error && <p className="text-sm font-body text-danger">{error}</p>}
        <PrimaryButton type="submit" tono="accion" disabled={guardando} className="self-end">
          {guardando ? 'Guardando…' : 'Guardar cambios'}
        </PrimaryButton>
      </form>
    )
  }

  return (
    <form onSubmit={crear} className="flex max-h-[75vh] flex-col gap-3 overflow-y-auto pr-1">
      <FormField
        label="Equipo"
        htmlFor="competicion-equipo"
        helper={competicion ? 'El equipo no se puede cambiar — para eso hay que borrar y crear otro enlace.' : undefined}
      >
        <select
          id="competicion-equipo"
          value={equipoId}
          onChange={(e) => setEquipoId(e.target.value)}
          disabled={!!competicion}
          className="h-11 w-full rounded-lg border border-line bg-surface px-3 text-sm font-body focus:border-club focus:outline-none disabled:opacity-50"
        >
          {equipos.map((eq) => (
            <option key={eq.id} value={eq.id}>
              {eq.nombre}
            </option>
          ))}
        </select>
      </FormField>

      <FormField label="Proveedor" htmlFor="competicion-proveedor">
        <select
          id="competicion-proveedor"
          value={proveedorId}
          onChange={(e) => {
            setProveedorId(e.target.value)
            setTipoSeleccionado(SIN_SELECCION)
            setCatalogoSeleccionado(SIN_SELECCION)
            setExploradorAbierto(false)
          }}
          className="h-11 w-full rounded-lg border border-line bg-surface px-3 text-sm font-body focus:border-club focus:outline-none"
        >
          {proveedores.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nombre}
            </option>
          ))}
        </select>
      </FormField>

      {esManual ? (
        <>
          <div className="flex gap-3">
            <div className="min-w-0 flex-1">
              <FormField label="Categoría" htmlFor="competicion-categoria">
                <input
                  id="competicion-categoria"
                  type="text"
                  value={categoria}
                  onChange={(e) => setCategoria(e.target.value)}
                  placeholder="Opcional"
                  className="h-11 w-full rounded-lg border border-line px-3 text-sm font-body focus:border-club focus:outline-none"
                />
              </FormField>
            </div>
            <div className="min-w-0 flex-1">
              <FormField label="Género" htmlFor="competicion-genero">
                <input
                  id="competicion-genero"
                  type="text"
                  value={genero}
                  onChange={(e) => setGenero(e.target.value)}
                  placeholder="Opcional"
                  className="h-11 w-full rounded-lg border border-line px-3 text-sm font-body focus:border-club focus:outline-none"
                />
              </FormField>
            </div>
          </div>

          <div className="flex gap-3">
            <div className="min-w-0 flex-1">
              <FormField label="División" htmlFor="competicion-division">
                <input
                  id="competicion-division"
                  type="text"
                  value={division}
                  onChange={(e) => setDivision(e.target.value)}
                  placeholder="Opcional"
                  className="h-11 w-full rounded-lg border border-line px-3 text-sm font-body focus:border-club focus:outline-none"
                />
              </FormField>
            </div>
            <div className="min-w-0 flex-1">
              <FormField label="Grupo" htmlFor="competicion-grupo">
                <input
                  id="competicion-grupo"
                  type="text"
                  value={grupo}
                  onChange={(e) => setGrupo(e.target.value)}
                  placeholder="Opcional"
                  className="h-11 w-full rounded-lg border border-line px-3 text-sm font-body focus:border-club focus:outline-none"
                />
              </FormField>
            </div>
          </div>
        </>
      ) : (
        <>
          {tiposDelProveedor.length > 0 && (
            <FormField label="Tipo de competición" htmlFor="competicion-tipo">
              <select
                id="competicion-tipo"
                value={tipoSeleccionado}
                onChange={(e) => {
                  setTipoSeleccionado(e.target.value)
                  setCatalogoSeleccionado(SIN_SELECCION)
                }}
                className="h-11 w-full rounded-lg border border-line bg-surface px-3 text-sm font-body focus:border-club focus:outline-none"
              >
                <option value={SIN_SELECCION}>Selecciona…</option>
                {tiposDelProveedor.map((tipo) => (
                  <option key={tipo} value={tipo}>
                    {tipo}
                  </option>
                ))}
              </select>
            </FormField>
          )}

          <FormField
            label="Competición del catálogo"
            htmlFor="competicion-catalogo"
            helper={catalogoDelProveedor.length === 0 ? 'Sin catálogo todavía — actualízalo para poder elegir.' : undefined}
          >
            <div className="flex gap-2">
              <select
                id="competicion-catalogo"
                value={catalogoSeleccionado}
                onChange={(e) => setCatalogoSeleccionado(e.target.value)}
                disabled={catalogoDelProveedor.length === 0 || (tiposDelProveedor.length > 0 && !tipoSeleccionado)}
                className="h-11 w-full rounded-lg border border-line bg-surface px-3 text-sm font-body focus:border-club focus:outline-none disabled:opacity-50"
              >
                <option value={SIN_SELECCION}>Selecciona…</option>
                {catalogoDelTipo.map((c) => (
                  <option key={claveCatalogo(c)} value={claveCatalogo(c)}>
                    {etiquetaCatalogo(c)}
                  </option>
                ))}
              </select>
              <SecondaryButton
                type="button"
                onClick={actualizarCatalogo}
                disabled={actualizandoCatalogo}
                className="flex shrink-0 items-center gap-2"
              >
                <RefreshCw size={16} className={actualizandoCatalogo ? 'animate-spin' : ''} aria-hidden="true" />
                {actualizandoCatalogo ? 'Actualizando…' : 'Actualizar catálogo'}
              </SecondaryButton>
            </div>
          </FormField>

          {/* Issue #524: la federación puede no tener registrada la relación
              equipo↔club↔grupo (ver la propia issue), así que "Actualizar
              catálogo" no siempre trae una competición que el club sí tiene
              de verdad — esta es la vía para encontrarla igualmente, sin
              necesidad de conocer ningún id. */}
          {!exploradorAbierto ? (
            <button
              type="button"
              onClick={() => setExploradorAbierto(true)}
              className="self-start font-body text-sm font-medium text-club underline"
            >
              ¿No aparece tu competición? Buscar en toda la federación
            </button>
          ) : (
            <ExploradorCatalogoCompleto
              proveedorId={proveedorId}
              onEncontrada={alEncontrarEnExplorador}
              onCancelar={() => setExploradorAbierto(false)}
            />
          )}
        </>
      )}

      <FormField label="Nombre" htmlFor="competicion-nombre">
        <input
          id="competicion-nombre"
          type="text"
          value={nombre}
          onChange={(e) => setNombre(e.target.value)}
          placeholder="Opcional, para identificarla en el listado"
          className="h-11 w-full rounded-lg border border-line px-3 text-sm font-body focus:border-club focus:outline-none"
        />
      </FormField>

      {camposReglas}

      {error && <p className="text-sm font-body text-danger">{error}</p>}

      <PrimaryButton type="submit" tono="accion" disabled={guardando} className="self-end">
        {competicion ? (guardando ? 'Guardando…' : 'Guardar cambios') : guardando ? 'Creando…' : 'Crear competición'}
      </PrimaryButton>
    </form>
  )
}
