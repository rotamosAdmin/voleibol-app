'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { User, Home, BarChart3, Users } from 'lucide-react'
import PersonHeader from '@/components/ui/PersonHeader'
import EmptyState from '@/components/ui/EmptyState'
import InfoBlock from '@/components/ui/InfoBlock'
import SegmentTabs from '@/components/ui/SegmentTabs'
import DataTable, { type DataTableColumna } from '@/components/ui/DataTable'
import VolleyballIcon from '@/components/ui/VolleyballIcon'
import ModalEditarDatosPersonales from '../../ModalEditarDatosPersonales'
import ModalCrearCuentaDeportista from './ModalCrearCuentaDeportista'
import BotonRestablecerContrasena from '../../BotonRestablecerContrasena'
import { VolverALaLista } from '../../BloquesFichaPersona'
import ModalEquipoDeportista from './ModalEquipoDeportista'
import ModalDorsalPosiciones from '@/app/admin/temporadas/[id]/equipos/[equipoId]/ModalDorsalPosiciones'
import { formatearFechaNacimiento, puedeTenerCuentaPropia } from '@/lib/fechaNacimiento'
import { CATEGORIAS, etiquetaDe } from '@/lib/clasificacionEquipos'
import { useZonaClub } from '@/components/ProveedorZonaClub'
import { fechaHoyEnZonaClub } from '@/lib/zonaHoraria'
import BloqueFamilia from '../../BloqueFamilia'
import ModalQuitarEquipo from './ModalQuitarEquipo'
import PestanaEquiposDeportista from './PestanaEquiposDeportista'
import PestanaInformacionDeportista from './PestanaInformacionDeportista'
import {
  combinarPosiciones,
  estadoDeportista,
  formatoFechaNacimiento,
  iniciales,
  type DatosFichaDeportista,
} from './modeloFichaDeportista'

export type { DatosFichaDeportista }

type Pestana = 'informacion' | 'equipos' | 'historial' | 'familia'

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
  const { deportista, equipoActual, equiposTemporadaActiva, equiposActivos, historial, tutores, hermanos, familiasTutoradas } = datos
  const [editando, setEditando] = useState(false)
  const [creandoCuenta, setCreandoCuenta] = useState(false)
  const [modalEquipo, setModalEquipo] = useState<'asignar' | 'cambiar' | 'dorsal' | 'quitar' | null>(null)
  // Un deportista dado de baja en el club (feature #585) no se gestiona.
  const puedeGestionarEquipo = gestionarEquipo && !deportista.fecha_baja
  const puedeAsignar = puedeGestionarEquipo && !equipoActual && equiposTemporadaActiva.length > 0
  const botonAsignar = puedeAsignar ? { label: 'Asignar equipo', onClick: () => setModalEquipo('asignar') } : undefined

  function cerrarModalEquipo() {
    setModalEquipo(null)
  }

  function trasGuardarEquipo() {
    cerrarModalEquipo()
  }

  const tieneCuenta = deportista.usuarioId !== null
  const admiteCuenta = puedeTenerCuentaPropia(deportista.fecha_nacimiento, deportista.mayor_de_14_sin_fecha, hoy)
  const estado = estadoDeportista(deportista, tieneCuenta)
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
      <VolverALaLista />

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
              tieneSegundoFactor={deportista.tieneSegundoFactor}
              enCabecera
            />
          ) : undefined
        }
        onEditar={() => setEditando(true)}
      />

      <SegmentTabs
        variante="bloque"
        activa={pestana}
        onCambiar={(id) => setPestana(id as Pestana)}
        opciones={[
          { id: 'informacion', etiqueta: 'Información', icono: <User size={20} strokeWidth={1.75} /> },
          { id: 'equipos', etiqueta: 'Equipos', icono: <VolleyballIcon size={20} /> },
          { id: 'historial', etiqueta: 'Historial', icono: <BarChart3 size={20} strokeWidth={1.75} /> },
          { id: 'familia', etiqueta: 'Familia', icono: <Home size={20} strokeWidth={1.75} /> },
        ]}
      />

      {pestana === 'informacion' && (
        <PestanaInformacionDeportista
          datos={datos}
          hoy={hoy}
          estado={estado}
          tieneCuenta={tieneCuenta}
          admiteCuenta={admiteCuenta}
          posicionActual={posicionActual}
          enlazarEquipos={enlazarEquipos}
          puedeSuprimir={puedeSuprimir}
          puedeGestionarEquipo={puedeGestionarEquipo}
          botonAsignar={botonAsignar}
          onEquipo={setModalEquipo}
          onVerHistorial={() => setPestana('historial')}
          onCrearCuenta={() => setCreandoCuenta(true)}
        />
      )}

      {pestana === 'equipos' && <PestanaEquiposDeportista equiposActivos={equiposActivos} enlazarEquipos={enlazarEquipos} botonAsignar={botonAsignar} />}

      {pestana === 'historial' && (
        <DataTable
          columnas={columnasHistorial}
          filas={historial}
          claveFila={(h) => h.id}
          estadoVacio={<EmptyState sinMarco compacta icono={<Users size={32} className="text-club" aria-hidden="true" />} titulo="Sin equipos" descripcion="Este deportista todavía no ha tenido alta en ningún equipo." />}
        />
      )}

      {pestana === 'familia' && (
        <InfoBlock icono={<Home size={18} aria-hidden="true" />} titulo="Familia">
          <BloqueFamilia tutores={tutores} hermanos={hermanos} familiasTutoradas={familiasTutoradas} />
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
          onGuardado={() => setEditando(false)}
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
        <ModalQuitarEquipo
          nombre={deportista.nombre}
          equipoNombre={equipoActual.nombre}
          equipoDeportistaId={equipoActual.equipoDeportistaId}
          onCerrar={cerrarModalEquipo}
          onQuitado={trasGuardarEquipo}
        />
      )}

      {creandoCuenta && (
        <ModalCrearCuentaDeportista
          personaId={deportista.id}
          onCerrar={() => setCreandoCuenta(false)}
          onCreada={() => {
            setCreandoCuenta(false)
            // refresh-cliente: viene de un `fetch` a un Route Handler; `refresh()` solo funciona dentro de una Server Action
            router.refresh()
          }}
        />
      )}
    </div>
  )
}
