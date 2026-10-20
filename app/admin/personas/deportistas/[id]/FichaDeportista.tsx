'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { ArrowLeft, User, ShieldCheck, ChevronRight, Home, BarChart3 } from 'lucide-react'
import PersonHeader from '@/components/ui/PersonHeader'
import InfoBlock, { InfoBlockCampo } from '@/components/ui/InfoBlock'
import EmptyState from '@/components/ui/EmptyState'
import Modal from '@/components/ui/Modal'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import StatusBadge from '@/components/ui/StatusBadge'
import SegmentTabs from '@/components/ui/SegmentTabs'
import DataTable, { type DataTableColumna } from '@/components/ui/DataTable'
import VolleyballIcon from '@/components/ui/VolleyballIcon'
import ModalEditarDatosPersonales from '../../ModalEditarDatosPersonales'
import ModalCrearCuentaDeportista from './ModalCrearCuentaDeportista'
import BloqueProteccionDatos from '../../BloqueProteccionDatos'
import BotonRestablecerContrasena from '../../BotonRestablecerContrasena'
import ModalEquipoDeportista, { type EquipoSeleccionable } from './ModalEquipoDeportista'
import ModalDorsalPosiciones from '@/app/admin/temporadas/[id]/equipos/[equipoId]/ModalDorsalPosiciones'
import { darDeBajaDeportista } from '@/app/admin/temporadas/[id]/equipos/[equipoId]/actions'
import { formatoFecha } from '@/lib/formatoFecha'
import { EDAD_MINIMA_CUENTA_PROPIA, calcularEdad, formatearFechaNacimiento, puedeTenerCuentaPropia } from '@/lib/fechaNacimiento'
import { CATEGORIAS, etiquetaDe } from '@/lib/clasificacionEquipos'
import { POSICIONES } from '@/lib/posicionesDeportista'
import { useZonaClub } from '@/components/ProveedorZonaClub'
import { fechaHoyEnZonaClub } from '@/lib/zonaHoraria'

export type DatosFichaDeportista = {
  deportista: {
    /** `personas.id` (feature #579): un menor de 14 no tiene cuenta. */
    id: string
    usuarioId: string | null
    nombre: string
    /** Nombre en tres partes (feature #144), para editarlo. */
    nombrePila: string
    primerApellido: string
    segundoApellido: string | null
    email: string | null
    username: string | null
    telefono: string | null
    dni: string | null
    email_contacto: string | null
    direccion: string | null
    fecha_nacimiento: string | null
    fecha_nacimiento_solo_anio: boolean
    /** Sin fecha, consta que ha cumplido 14 (feature #622). */
    mayor_de_14_sin_fecha: boolean
    activo: boolean
    ultimo_login_en: string | null
    /** Baja lógica (feature #585), `date` "AAAA-MM-DD". */
    fecha_baja: string | null
    /** Feature #646: la llave envía el enlace (true) o genera una contraseña temporal (false). */
    tieneEmailRecuperacion: boolean
  }
  /** Alta activa en la temporada activa (feature #638: un solo equipo por temporada). */
  equipoActual: {
    /** `equipo_deportistas.id`, para cambiar/quitar el equipo o editar dorsal y posiciones. */
    equipoDeportistaId: string
    id: string
    nombre: string
    categoria: string | null
    temporadaId: string
    temporadaNombre: string
    dorsal: number | null
    posiciones: { posicion: string; esPrincipal: boolean }[]
  } | null
  /** Equipos elegibles al asignar o cambiar de equipo (feature #638). */
  equiposTemporadaActiva: EquipoSeleccionable[]
  equiposActivos: { id: string; nombre: string; temporadaId: string }[]
  historial: {
    id: string
    equipoNombre: string
    categoria: string | null
    temporadaNombre: string
    dorsal: number | null
  }[]
  tutores: { nombre: string; telefono: string | null; email: string | null }[]
  hermanos: { id: string; nombre: string }[]
  invitacionEnviadaEn: string | null
}

type Pestana = 'informacion' | 'equipos' | 'historial' | 'familia'

function iniciales(nombre: string) {
  return nombre.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase()
}

function etiquetaPosicion(valor: string): string {
  return etiquetaDe(POSICIONES, valor)
}

function combinarPosiciones(posiciones: { posicion: string; esPrincipal: boolean }[]): string | null {
  if (posiciones.length === 0) return null
  const principal = posiciones.find((p) => p.esPrincipal)
  const otras = posiciones.filter((p) => !p.esPrincipal)
  const partes = [principal ? etiquetaPosicion(principal.posicion) : null, ...otras.map((p) => etiquetaPosicion(p.posicion))].filter(
    (p): p is string => !!p
  )
  return partes.join(' · ')
}

/** Con solo el año (feature #579) se muestra "2012", sin edad: el 31/12 es una suposición. */
function formatoFechaNacimiento(fechaISO: string | null, soloAnio: boolean, hoyISO: string): string {
  if (!fechaISO) return '—'
  const fechaTexto = formatearFechaNacimiento(fechaISO, soloAnio)
  return soloAnio ? fechaTexto : `${fechaTexto} (${calcularEdad(fechaISO, hoyISO)} años)`
}

/**
 * `enlazarEquipos` (feature #581): los equipos enlazan a su ficha de
 * Temporadas solo si quien mira puede entrar ahí (`gestionarDeportivo`); a una
 * secretaria esa ficha la devolvería a Personas. `puedeSuprimir` (feature
 * #585): permiso `suprimirPersonas`. `gestionarEquipo` (feature #638):
 * asignar, cambiar o quitar el equipo y editar dorsal/posiciones — permiso
 * `gestionarDeportivo`, además del `gestionarPersonas` que ya exige la ficha.
 */
export default function FichaDeportista({
  datos,
  enlazarEquipos = true,
  puedeSuprimir = false,
  gestionarEquipo = false,
}: {
  datos: DatosFichaDeportista
  enlazarEquipos?: boolean
  puedeSuprimir?: boolean
  gestionarEquipo?: boolean
}) {
  const zona = useZonaClub()
  const hoy = fechaHoyEnZonaClub(zona).fechaISO
  const router = useRouter()
  const { deportista, equipoActual, equiposTemporadaActiva, equiposActivos, historial, tutores, hermanos, invitacionEnviadaEn } = datos
  const [editando, setEditando] = useState(false)
  const [creandoCuenta, setCreandoCuenta] = useState(false)
  const [modalEquipo, setModalEquipo] = useState<'asignar' | 'cambiar' | 'dorsal' | 'quitar' | null>(null)
  const [quitando, setQuitando] = useState(false)
  const [errorQuitar, setErrorQuitar] = useState<string | null>(null)
  // Un deportista dado de baja en el club (feature #585) no se gestiona.
  const puedeGestionarEquipo = gestionarEquipo && !deportista.fecha_baja
  const puedeAsignar = puedeGestionarEquipo && !equipoActual && equiposTemporadaActiva.length > 0
  const botonAsignar = puedeAsignar ? { label: 'Asignar equipo', onClick: () => setModalEquipo('asignar') } : undefined

  function cerrarModalEquipo() {
    setModalEquipo(null)
    setErrorQuitar(null)
  }

  function trasGuardarEquipo() {
    cerrarModalEquipo()
    router.refresh()
  }

  async function quitarEquipo() {
    if (!equipoActual) return
    setQuitando(true)
    setErrorQuitar(null)
    const resultado = await darDeBajaDeportista(equipoActual.equipoDeportistaId)
    setQuitando(false)
    if (!resultado.ok) {
      setErrorQuitar(resultado.error)
      return
    }
    trasGuardarEquipo()
  }
  const tieneCuenta = deportista.usuarioId !== null
  const admiteCuenta = puedeTenerCuentaPropia(deportista.fecha_nacimiento, deportista.mayor_de_14_sin_fecha, hoy)
  const estado = deportista.fecha_baja
    ? { label: 'De baja', tono: 'neutral' as const }
    : !tieneCuenta
    ? { label: 'Sin cuenta', tono: 'neutral' as const }
    : deportista.activo
      ? { label: 'Activo', tono: 'exito' as const }
      : { label: 'Inactivo', tono: 'neutral' as const }
  const [pestana, setPestana] = useState<Pestana>('informacion')

  const posicionActual = equipoActual ? combinarPosiciones(equipoActual.posiciones) : null
  const fechaNacimientoTexto = deportista.fecha_nacimiento
    ? formatoFechaNacimiento(deportista.fecha_nacimiento, deportista.fecha_nacimiento_solo_anio, hoy)
    : null

  const columnasHistorial: DataTableColumna<DatosFichaDeportista['historial'][number]>[] = [
    { id: 'temporada', etiqueta: 'Temporada', render: (h) => h.temporadaNombre },
    { id: 'equipo', etiqueta: 'Equipo', render: (h) => h.equipoNombre },
    { id: 'categoria', etiqueta: 'Categoría', render: (h) => etiquetaDe(CATEGORIAS, h.categoria) },
    { id: 'dorsal', etiqueta: 'Dorsal', render: (h) => h.dorsal ?? '—' },
  ]

  return (
    <div className="flex flex-col gap-6">
      <Link href="/admin/personas" className="flex w-fit items-center gap-1.5 font-body text-sm text-text-secondary hover:text-ink">
        <ArrowLeft size={16} aria-hidden="true" />
        Volver a la lista
      </Link>

      <PersonHeader
        iniciales={iniciales(deportista.nombre)}
        estadoLabel={estado.label}
        activo={tieneCuenta && deportista.activo}
        nombre={deportista.nombre}
        subtitulo="Deportista"
        telefono={deportista.telefono}
        email={deportista.email}
        direccion={deportista.direccion}
        equipoNombre={equipoActual?.nombre}
        equipoHref={equipoActual && enlazarEquipos ? `/admin/temporadas/${equipoActual.temporadaId}/equipos/${equipoActual.id}` : undefined}
        fechaNacimiento={fechaNacimientoTexto}
        dni={deportista.dni}
        dorsal={equipoActual?.dorsal ?? null}
        posicion={posicionActual}
        acciones={
          tieneCuenta && deportista.activo && !deportista.fecha_baja ? (
            <BotonRestablecerContrasena
              personaId={deportista.id}
              nombre={deportista.nombre}
              tieneEmailRecuperacion={deportista.tieneEmailRecuperacion}
              enCabecera
            />
          ) : undefined
        }
        onEditar={() => setEditando(true)}
      />

      <SegmentTabs
        activa={pestana}
        onCambiar={(id) => setPestana(id as Pestana)}
        opciones={[
          { id: 'informacion', etiqueta: 'Información', icono: <User size={18} /> },
          { id: 'equipos', etiqueta: 'Equipos', icono: <VolleyballIcon size={18} /> },
          { id: 'historial', etiqueta: 'Historial', icono: <BarChart3 size={18} /> },
          { id: 'familia', etiqueta: 'Familia', icono: <Home size={18} /> },
        ]}
      />

      {pestana === 'informacion' && (
        <div className="flex flex-col gap-6">
          <InfoBlock icono={<User size={18} aria-hidden="true" />} titulo="Datos personales" columnas={2}>
            <InfoBlockCampo icono={<User size={16} aria-hidden="true" />} etiqueta="Nombre completo">
              {deportista.nombre}
            </InfoBlockCampo>
            <InfoBlockCampo icono={<User size={16} aria-hidden="true" />} etiqueta="DNI">
              {deportista.dni ?? '—'}
            </InfoBlockCampo>
            <InfoBlockCampo icono={<User size={16} aria-hidden="true" />} etiqueta="Fecha de nacimiento">
              {deportista.mayor_de_14_sin_fecha
                ? `Sin fecha (ha cumplido ${EDAD_MINIMA_CUENTA_PROPIA} años)`
                : formatoFechaNacimiento(deportista.fecha_nacimiento, deportista.fecha_nacimiento_solo_anio, hoy)}
            </InfoBlockCampo>
            <InfoBlockCampo icono={<User size={16} aria-hidden="true" />} etiqueta="Teléfono">
              {deportista.telefono ?? '—'}
            </InfoBlockCampo>
            <InfoBlockCampo icono={<User size={16} aria-hidden="true" />} etiqueta="Email">
              {deportista.email ?? '—'}
            </InfoBlockCampo>
            {deportista.username && (
              <InfoBlockCampo icono={<User size={16} aria-hidden="true" />} etiqueta="Nombre de usuario">
                {deportista.username}
              </InfoBlockCampo>
            )}
            <InfoBlockCampo icono={<User size={16} aria-hidden="true" />} etiqueta="Dirección">
              {deportista.direccion ?? '—'}
            </InfoBlockCampo>
          </InfoBlock>

          <InfoBlock icono={<VolleyballIcon size={18} />} titulo="Información deportiva" columnas={2}>
            {equipoActual ? (
              <>
                <InfoBlockCampo icono={<VolleyballIcon size={16} />} etiqueta="Equipo actual">
                  {enlazarEquipos ? (
                    <Link href={`/admin/temporadas/${equipoActual.temporadaId}/equipos/${equipoActual.id}`} className="text-info hover:underline">
                      {equipoActual.nombre}
                    </Link>
                  ) : (
                    equipoActual.nombre
                  )}
                </InfoBlockCampo>
                <InfoBlockCampo icono={<VolleyballIcon size={16} />} etiqueta="Categoría">
                  {etiquetaDe(CATEGORIAS, equipoActual.categoria)}
                </InfoBlockCampo>
                <InfoBlockCampo icono={<VolleyballIcon size={16} />} etiqueta="Temporada">
                  {equipoActual.temporadaNombre}
                </InfoBlockCampo>
                <InfoBlockCampo icono={<VolleyballIcon size={16} />} etiqueta="Posición">
                  {posicionActual ?? '—'}
                </InfoBlockCampo>
                <InfoBlockCampo icono={<VolleyballIcon size={16} />} etiqueta="Dorsal">
                  {equipoActual.dorsal ?? '—'}
                </InfoBlockCampo>
                {puedeGestionarEquipo && (
                  <div className="flex flex-wrap gap-2 md:col-span-2">
                    <SecondaryButton type="button" onClick={() => setModalEquipo('dorsal')} className="h-auto px-3 py-1.5 text-xs">
                      Editar dorsal y posiciones
                    </SecondaryButton>
                    {equiposTemporadaActiva.some((e) => e.id !== equipoActual.id) && (
                      <SecondaryButton type="button" onClick={() => setModalEquipo('cambiar')} className="h-auto px-3 py-1.5 text-xs">
                        Cambiar equipo
                      </SecondaryButton>
                    )}
                    <SecondaryButton type="button" onClick={() => setModalEquipo('quitar')} className="h-auto px-3 py-1.5 text-xs">
                      Quitar equipo
                    </SecondaryButton>
                  </div>
                )}
              </>
            ) : (
              <div className="md:col-span-2">
                <EmptyState
                  compacta
                  icono={<VolleyballIcon size={32} className="text-club" />}
                  titulo="Sin equipo asignado"
                  descripcion="Este deportista no tiene equipo en la temporada activa."
                  primario={botonAsignar}
                />
              </div>
            )}
          </InfoBlock>

          <InfoBlock
            icono={<BarChart3 size={18} aria-hidden="true" />}
            titulo="Historial deportivo"
            accion={historial.length > 0 ? { label: 'Ver todo', onClick: () => setPestana('historial') } : undefined}
          >
            {historial.length === 0 ? (
              <EmptyState
                compacta
                icono={<BarChart3 size={32} className="text-club" />}
                titulo="Sin historial deportivo"
                descripcion="Este deportista todavía no ha tenido alta en ningún equipo."
              />
            ) : (
              <div className="flex flex-col divide-y divide-line">
                {historial.slice(0, 3).map((h) => (
                  <div key={h.id} className="flex items-center justify-between gap-2 py-2 font-body text-sm">
                    <span className="text-ink">
                      {h.temporadaNombre} · {h.equipoNombre}
                    </span>
                    <span className="text-text-secondary">{etiquetaDe(CATEGORIAS, h.categoria)}</span>
                  </div>
                ))}
              </div>
            )}
          </InfoBlock>

          <InfoBlock icono={<Home size={18} aria-hidden="true" />} titulo="Relación familiar">
            <BloqueFamilia tutores={tutores} hermanos={hermanos} />
          </InfoBlock>

          <InfoBlock
            icono={<ShieldCheck size={18} aria-hidden="true" />}
            titulo="Administración"
            columnas={2}
            accion={!tieneCuenta && admiteCuenta ? { label: 'Crear cuenta', onClick: () => setCreandoCuenta(true) } : undefined}
          >
            <InfoBlockCampo icono={<ShieldCheck size={16} aria-hidden="true" />} etiqueta="Estado">
              <StatusBadge label={estado.label} tono={estado.tono} />
            </InfoBlockCampo>
            {tieneCuenta ? (
              <InfoBlockCampo icono={<ShieldCheck size={16} aria-hidden="true" />} etiqueta="Invitación">
                {invitacionEnviadaEn ? `Enviada el ${formatoFecha(invitacionEnviadaEn, zona)}` : '—'}
              </InfoBlockCampo>
            ) : (
              <InfoBlockCampo icono={<ShieldCheck size={16} aria-hidden="true" />} etiqueta="Cuenta">
                {admiteCuenta
                  ? 'Puede tener cuenta propia.'
                  : deportista.fecha_nacimiento
                    ? `Menor de ${EDAD_MINIMA_CUENTA_PROPIA} años: no puede tener cuenta propia.`
                    : `Sin fecha de nacimiento: añádela o marca que ha cumplido ${EDAD_MINIMA_CUENTA_PROPIA} años para poder crearle cuenta.`}
              </InfoBlockCampo>
            )}
            <InfoBlockCampo icono={<ShieldCheck size={16} aria-hidden="true" />} etiqueta="Acceso a la aplicación">
              <StatusBadge label={tieneCuenta && deportista.activo ? 'Sí' : 'No'} tono={tieneCuenta && deportista.activo ? 'exito' : 'neutral'} />
            </InfoBlockCampo>
          </InfoBlock>

          <BloqueProteccionDatos
            personaId={deportista.id}
            nombre={deportista.nombre}
            fechaBaja={deportista.fecha_baja}
            puedeSuprimir={puedeSuprimir}
          />
        </div>
      )}

      {pestana === 'equipos' && (
        <InfoBlock icono={<VolleyballIcon size={18} />} titulo="Equipos con alta activa">
          {equiposActivos.length === 0 ? (
            <EmptyState
              compacta
              icono={<VolleyballIcon size={32} className="text-club" />}
              titulo="Sin equipos asignados"
              descripcion="Este deportista no tiene alta activa en ningún equipo."
              primario={botonAsignar}
            />
          ) : (
            <div className="flex flex-col gap-2">
              {equiposActivos.map((equipo) =>
                enlazarEquipos ? (
                  <Link
                    key={equipo.id}
                    href={`/admin/temporadas/${equipo.temporadaId}/equipos/${equipo.id}`}
                    className="flex items-center justify-between gap-2 rounded-lg bg-info/10 px-3 py-2 font-body text-sm text-info hover:bg-info/20"
                  >
                    <span className="flex items-center gap-2">
                      <VolleyballIcon size={18} className="shrink-0" />
                      {equipo.nombre}
                    </span>
                    <ChevronRight size={16} className="shrink-0" aria-hidden="true" />
                  </Link>
                ) : (
                  <div key={equipo.id} className="flex items-center gap-2 rounded-lg bg-info/10 px-3 py-2 font-body text-sm text-info">
                    <VolleyballIcon size={18} className="shrink-0" />
                    {equipo.nombre}
                  </div>
                )
              )}
            </div>
          )}
        </InfoBlock>
      )}

      {pestana === 'historial' && (
        <DataTable
          columnas={columnasHistorial}
          filas={historial}
          claveFila={(h) => h.id}
          estadoVacio={<p className="text-sm font-body text-text-secondary">Este deportista todavía no ha tenido alta en ningún equipo.</p>}
        />
      )}

      {pestana === 'familia' && (
        <InfoBlock icono={<Home size={18} aria-hidden="true" />} titulo="Familia">
          <BloqueFamilia tutores={tutores} hermanos={hermanos} />
        </InfoBlock>
      )}

      {editando && (
        <ModalEditarDatosPersonales
          persona={{
            ...deportista,
            personaId: deportista.id,
            tieneCuenta,
            fechaNacimiento: deportista.fecha_nacimiento
              ? formatearFechaNacimiento(deportista.fecha_nacimiento, deportista.fecha_nacimiento_solo_anio)
              : '',
            mayorDe14SinFecha: deportista.mayor_de_14_sin_fecha,
          }}
          onCerrar={() => setEditando(false)}
          onGuardado={() => {
            setEditando(false)
            router.refresh()
          }}
        />
      )}

      {(modalEquipo === 'asignar' || modalEquipo === 'cambiar') && (
        <ModalEquipoDeportista
          personaId={deportista.id}
          nombre={deportista.nombre}
          equipos={equiposTemporadaActiva}
          altaActual={
            modalEquipo === 'cambiar' && equipoActual
              ? {
                  equipoDeportistaId: equipoActual.equipoDeportistaId,
                  equipoId: equipoActual.id,
                  equipoNombre: equipoActual.nombre,
                  dorsal: equipoActual.dorsal,
                  posiciones: equipoActual.posiciones,
                }
              : null
          }
          onCerrar={cerrarModalEquipo}
          onGuardado={trasGuardarEquipo}
        />
      )}

      {modalEquipo === 'dorsal' && equipoActual && (
        <ModalDorsalPosiciones
          equipoDeportistaId={equipoActual.equipoDeportistaId}
          nombre={deportista.nombre}
          dorsalCamiseta={equipoActual.dorsal}
          posiciones={equipoActual.posiciones}
          onCerrar={cerrarModalEquipo}
          onGuardado={trasGuardarEquipo}
        />
      )}

      {modalEquipo === 'quitar' && equipoActual && (
        <Modal titulo={`Quitar equipo — ${deportista.nombre}`} onCerrar={() => !quitando && cerrarModalEquipo()} conCerrar>
          <div className="flex flex-col gap-4">
            <p className="font-body text-sm text-ink">
              El alta en {equipoActual.nombre} se cerrará hoy y quedará en el historial. El deportista se quedará sin equipo en esta
              temporada.
            </p>
            {errorQuitar && <p className="text-sm font-body text-danger">{errorQuitar}</p>}
            <div className="flex justify-end gap-2">
              <SecondaryButton type="button" onClick={cerrarModalEquipo} disabled={quitando}>
                Cancelar
              </SecondaryButton>
              <PrimaryButton type="button" tono="peligro" onClick={quitarEquipo} disabled={quitando}>
                {quitando ? 'Quitando…' : 'Quitar equipo'}
              </PrimaryButton>
            </div>
          </div>
        </Modal>
      )}

      {creandoCuenta && (
        <ModalCrearCuentaDeportista
          personaId={deportista.id}
          onCerrar={() => setCreandoCuenta(false)}
          onCreada={() => {
            setCreandoCuenta(false)
            router.refresh()
          }}
        />
      )}
    </div>
  )
}

function BloqueFamilia({
  tutores,
  hermanos,
}: {
  tutores: DatosFichaDeportista['tutores']
  hermanos: DatosFichaDeportista['hermanos']
}) {
  if (tutores.length === 0 && hermanos.length === 0) {
    return (
      <EmptyState
        compacta
        icono={<Home size={32} className="text-club" />}
        titulo="Sin familia vinculada"
        descripcion="Este deportista no tiene ninguna cuenta familiar vinculada todavía."
      />
    )
  }

  return (
    <div className="flex flex-col gap-4">
      {tutores.length > 0 && (
        <div>
          <p className="mb-2 font-body text-xs font-semibold uppercase tracking-wide text-text-secondary">Tutores</p>
          <div className="flex flex-col divide-y divide-line">
            {tutores.map((tutor) => (
              <div key={tutor.nombre} className="flex flex-wrap items-center justify-between gap-2 py-2 font-body text-sm">
                <span className="font-medium text-ink">{tutor.nombre}</span>
                <span className="flex flex-wrap gap-3 text-text-secondary">
                  {tutor.telefono && <span>{tutor.telefono}</span>}
                  {tutor.email && <span>{tutor.email}</span>}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {hermanos.length > 0 && (
        <div>
          <p className="mb-2 font-body text-xs font-semibold uppercase tracking-wide text-text-secondary">Hermanos / Familiares</p>
          <div className="flex flex-col divide-y divide-line">
            {hermanos.map((hermano) => (
              <Link
                key={hermano.id}
                href={`/admin/personas/deportistas/${hermano.id}`}
                className="flex items-center justify-between gap-2 py-2 font-body text-sm text-info hover:underline"
              >
                {hermano.nombre}
                <ChevronRight size={16} className="shrink-0" aria-hidden="true" />
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
