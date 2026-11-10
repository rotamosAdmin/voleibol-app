'use client'

import { useState } from 'react'
import FormField from '@/components/ui/FormField'
import PrimaryButton from '@/components/ui/PrimaryButton'
import {
  crearCompeticion,
  actualizarCompeticion,
  actualizarReglasCompeticion,
} from '../competicionesCrudActions'
import { actualizarCatalogoDeProveedor } from '../competicionesCatalogoActions'
import { setsPorDefecto, type Modalidad, type ReglasCompeticion, type SetsPorPartido } from '@/lib/competiciones/reglasCompeticion'
import type { CompeticionCatalogoDTO } from '@/lib/competiciones/proveedores/CompetitionProvider'
import type { EquipoOpcion } from '@/lib/partidos/gestionPartidos'
import type { ProveedorOpcion, CatalogoOpcion, CompeticionRow } from '@/lib/temporadas/competicionesDeTemporada'
import CamposManualesCompeticion from './CamposManualesCompeticion'
import CamposReglasCompeticion from './CamposReglasCompeticion'
import SelectorCatalogoCompeticion from './SelectorCatalogoCompeticion'
import SelectorEquipoExterno from './SelectorEquipoExterno'
import { claveCatalogo, datosDeCompeticion, PROVEEDOR_MANUAL, SIN_SELECCION } from './datosFormularioCompeticion'
import { CampoSelect } from '@/components/ui/Campo'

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
 *
 * Feature #1063: con un organizador que no asocia equipos a un club (Clupik,
 * `eligeEquipoExterno`), al elegir la competición del catálogo se elige
 * además nuestro equipo dentro del grupo, y sus partidos son a 3 sets.
 */
export default function FormularioCompeticion({ temporadaId, equipos, proveedores, catalogo, competicion, onCreado }: FormularioCompeticionProps) {
  const [equipoId, setEquipoId] = useState(competicion?.equipoId ?? equipos[0]?.id ?? '')
  const [proveedorId, setProveedorId] = useState(competicion?.proveedorId ?? proveedores[0]?.id ?? '')
  const [tipoSeleccionado, setTipoSeleccionado] = useState(SIN_SELECCION)
  const [catalogoSeleccionado, setCatalogoSeleccionado] = useState(SIN_SELECCION)
  const [manual, setManual] = useState({
    categoria: competicion?.categoria ?? '',
    genero: competicion?.genero ?? '',
    division: competicion?.division ?? '',
    grupo: competicion?.grupo ?? '',
  })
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
  const [equipoExterno, setEquipoExterno] = useState(competicion?.equipoExterno ?? SIN_SELECCION)

  const proveedor = proveedores.find((p) => p.id === proveedorId)
  const esManual = !proveedor || proveedor.code === PROVEEDOR_MANUAL
  const eligeEquipoExterno = !esManual && !!proveedor?.eligeEquipoExterno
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
  const elegidaDelCatalogo = catalogoDelProveedor.find((c) => claveCatalogo(c) === catalogoSeleccionado)

  async function actualizarCatalogo() {
    setActualizandoCatalogo(true)
    setError(null)
    const resultado = await actualizarCatalogoDeProveedor(proveedorId, temporadaId)
    setActualizandoCatalogo(false)

    if (!resultado.ok) {
      setError(resultado.error)
      return
    }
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
  }

  function elegirDelCatalogo(clave: string) {
    setCatalogoSeleccionado(clave)
    // Feature #1063: Clupik juega al mejor de 3 sets.
    if (eligeEquipoExterno && clave) setSetsPorPartido(3)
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
    if (eligeEquipoExterno && !equipoExterno) {
      setError('Elige vuestro equipo en el grupo.')
      return
    }

    const elegida = elegidaDelCatalogo && { ...elegidaDelCatalogo, equipoExterno: eligeEquipoExterno ? equipoExterno : null }

    setError(null)
    setGuardando(true)

    const datos = datosDeCompeticion({ esManual, equipoId, proveedorId, manual, nombre, elegida, reglas })

    const resultado = competicion ? await actualizarCompeticion(competicion.id, datos) : await crearCompeticion(datos)
    setGuardando(false)

    if (!resultado.ok) {
      setError(resultado.error)
      return
    }
    onCreado()
  }

  const camposReglas = (
    <CamposReglasCompeticion
      modalidad={modalidad}
      setsPorPartido={setsPorPartido}
      fechaFin={fechaFin}
      onModalidad={cambiarModalidad}
      onSets={setSetsPorPartido}
      onFechaFin={setFechaFin}
    />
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
        <CampoSelect
          id="competicion-equipo"
          value={equipoId}
          onChange={(e) => setEquipoId(e.target.value)}
          disabled={!!competicion}
        >
          {equipos.map((eq) => (
            <option key={eq.id} value={eq.id}>
              {eq.nombre}
            </option>
          ))}
        </CampoSelect>
      </FormField>

      <FormField label="Proveedor" htmlFor="competicion-proveedor">
        <CampoSelect
          id="competicion-proveedor"
          value={proveedorId}
          onChange={(e) => {
            setProveedorId(e.target.value)
            setTipoSeleccionado(SIN_SELECCION)
            setCatalogoSeleccionado(SIN_SELECCION)
            setExploradorAbierto(false)
            setEquipoExterno(e.target.value === competicion?.proveedorId ? (competicion.equipoExterno ?? SIN_SELECCION) : SIN_SELECCION)
          }}
        >
          {proveedores.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nombre}
            </option>
          ))}
        </CampoSelect>
      </FormField>


      {esManual ? (
        <CamposManualesCompeticion valores={manual} onCambiar={(campo, valor) => setManual((m) => ({ ...m, [campo]: valor }))} />
      ) : (
        <>
          <SelectorCatalogoCompeticion
            proveedorId={proveedorId}
            catalogoDelProveedor={catalogoDelProveedor}
            tiposDelProveedor={tiposDelProveedor}
            catalogoDelTipo={catalogoDelTipo}
            tipoSeleccionado={tipoSeleccionado}
            catalogoSeleccionado={catalogoSeleccionado}
            actualizandoCatalogo={actualizandoCatalogo}
            exploradorAbierto={exploradorAbierto}
            onTipo={(tipo) => {
              setTipoSeleccionado(tipo)
              setCatalogoSeleccionado(SIN_SELECCION)
            }}
            onCatalogo={elegirDelCatalogo}
            onActualizarCatalogo={actualizarCatalogo}
            onAbrirExplorador={() => setExploradorAbierto(true)}
            onCerrarExplorador={() => setExploradorAbierto(false)}
            onEncontrada={alEncontrarEnExplorador}
            conExplorador={!eligeEquipoExterno}
          />
          {eligeEquipoExterno && elegidaDelCatalogo && (
            <SelectorEquipoExterno
              key={catalogoSeleccionado}
              proveedorId={proveedorId}
              externalId={elegidaDelCatalogo.externalId}
              temporadaExterna={elegidaDelCatalogo.temporadaExterna}
              equipoExterno={equipoExterno}
              onEquipoExterno={setEquipoExterno}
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
          className="h-11 w-full rounded-lg border border-line px-3 text-sm font-body focus:border-club foco-campo"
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
