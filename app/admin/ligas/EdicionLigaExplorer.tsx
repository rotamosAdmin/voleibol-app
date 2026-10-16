'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ChevronLeft, MapPin, Pencil, Plus, Trash2, Users } from 'lucide-react'
import DataTable, { type DataTableColumna } from '@/components/ui/DataTable'
import EmptyState from '@/components/ui/EmptyState'
import PageHeader from '@/components/ui/PageHeader'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SegmentTabs from '@/components/ui/SegmentTabs'
import StatusBadge from '@/components/ui/StatusBadge'
import type {
  CabeceraEdicion,
  EquipoOpcion,
  PabellonClubOpcion,
  PabellonLiga,
  ParticipanteLiga,
} from '@/lib/ligas/edicionLiga'
import { quitarPabellonDeLiga, quitarParticipanteLiga } from './actions'
import ModalPabellonLiga from './ModalPabellonLiga'
import ModalParticipanteLiga from './ModalParticipanteLiga'
import ModalQuitarLiga from './ModalQuitarLiga'

export type PestanaEdicion = 'participantes' | 'pabellones'

type Mensaje = { ok: boolean; texto: string }

type Abierto =
  | { tipo: 'participante'; participante: ParticipanteLiga | null }
  | { tipo: 'quitar-participante'; participante: ParticipanteLiga }
  | { tipo: 'pabellon'; pabellon: PabellonLiga | null }
  | { tipo: 'quitar-pabellon'; pabellon: PabellonLiga }

const BOTON_FILA = 'rounded-lg p-1.5 hover:bg-marfil'

/**
 * Pantalla de una edición de liga (feature #829): participantes y pabellones
 * en pestañas `SegmentTabs` con `href` (`?pestana=`), cada una con su tabla y
 * sus altas en `Modal`. Las pestañas de jornadas y clasificación llegan con
 * las issues siguientes. En una temporada cerrada es de solo consulta (el
 * servidor también lo rechaza).
 */
export default function EdicionLigaExplorer({
  edicion,
  pestana,
  participantes,
  equiposDisponibles,
  pabellones,
  pabellonesClub,
}: {
  edicion: CabeceraEdicion
  pestana: PestanaEdicion
  participantes: ParticipanteLiga[]
  equiposDisponibles: EquipoOpcion[]
  pabellones: PabellonLiga[]
  pabellonesClub: PabellonClubOpcion[]
}) {
  const router = useRouter()
  const [abierto, setAbierto] = useState<Abierto | null>(null)
  const [mensaje, setMensaje] = useState<Mensaje | null>(null)

  function abrir(modal: Abierto) {
    setMensaje(null)
    setAbierto(modal)
  }

  function alGuardar(texto: string) {
    setAbierto(null)
    setMensaje({ ok: true, texto })
    router.refresh()
  }

  const base = `/admin/ligas/${edicion.ligaId}/${edicion.temporadaId}`
  const opciones = [
    { id: 'participantes', etiqueta: 'Participantes', icono: <Users size={18} strokeWidth={1.75} aria-hidden="true" />, href: base },
    { id: 'pabellones', etiqueta: 'Pabellones', icono: <MapPin size={18} strokeWidth={1.75} aria-hidden="true" />, href: `${base}?pestana=pabellones` },
  ]

  const columnasParticipantes: DataTableColumna<ParticipanteLiga>[] = [
    { id: 'nombre', etiqueta: 'Equipo', render: (p) => <span className="font-medium text-ink">{p.nombre}</span> },
    { id: 'club', etiqueta: 'Club', render: (p) => <span className="text-text-secondary">{p.clubNombre}</span> },
    {
      id: 'origen',
      etiqueta: 'Origen',
      render: (p) => <StatusBadge label={p.propio ? 'Del club' : 'Externo'} tono={p.propio ? 'exito' : 'neutral'} />,
    },
  ]

  const columnasPabellones: DataTableColumna<PabellonLiga>[] = [
    { id: 'nombre', etiqueta: 'Pabellón', render: (p) => <span className="font-medium text-ink">{p.nombre}</span> },
    { id: 'direccion', etiqueta: 'Dirección', render: (p) => <span className="text-text-secondary">{p.direccion ?? '—'}</span> },
    { id: 'canchas', etiqueta: 'Canchas', render: (p) => <span className="text-text-secondary">{p.canchas.join(' · ')}</span> },
    {
      id: 'origen',
      etiqueta: 'Origen',
      render: (p) => <StatusBadge label={p.delClub ? 'Del club' : 'Externo'} tono={p.delClub ? 'exito' : 'neutral'} />,
    },
  ]

  function acciones(editar: (() => void) | null, quitar: () => void, nombre: string) {
    return (
      <>
        {editar && (
          <button type="button" onClick={editar} className={`${BOTON_FILA} text-text-secondary hover:text-ink`} aria-label={`Editar ${nombre}`} title="Editar">
            <Pencil size={16} />
          </button>
        )}
        <button type="button" onClick={quitar} className={`${BOTON_FILA} text-danger`} aria-label={`Quitar ${nombre} de la liga`} title="Quitar de la liga">
          <Trash2 size={16} />
        </button>
      </>
    )
  }

  const textoAlta = pestana === 'participantes' ? '+ Añadir participante' : '+ Añadir pabellón'
  const altaAbierta: Abierto = pestana === 'participantes' ? { tipo: 'participante', participante: null } : { tipo: 'pabellon', pabellon: null }

  return (
    <div className="flex flex-col gap-6">
      <Link href="/admin/ligas" className="flex items-center gap-1 self-start font-body text-sm text-text-secondary hover:text-ink">
        <ChevronLeft size={16} aria-hidden="true" />
        Torneos y ligas
      </Link>

      <PageHeader
        titulo={edicion.ligaNombre}
        subtitulo={`Edición ${edicion.temporadaNombre}${edicion.cerrada ? ' · temporada cerrada, solo consulta' : ''}`}
        acciones={
          edicion.cerrada ? undefined : (
            <PrimaryButton tono="accion" onClick={() => abrir(altaAbierta)}>
              {textoAlta}
            </PrimaryButton>
          )
        }
      />

      <SegmentTabs opciones={opciones} activa={pestana} />

      {mensaje && (
        <p role={mensaje.ok ? 'status' : 'alert'} className={`text-sm font-body ${mensaje.ok ? 'text-success' : 'text-danger'}`}>
          {mensaje.texto}
        </p>
      )}

      {pestana === 'participantes' ? (
        participantes.length === 0 ? (
          <EmptyState
            icono={<Users size={48} strokeWidth={1.75} className="text-club" />}
            titulo="Sin participantes"
            descripcion="Añade los equipos de la liga: los del club y los de otros clubes. Suelen ser entre 10 y 12."
            primario={edicion.cerrada ? undefined : { label: 'Añadir participante', icono: <Plus size={16} aria-hidden="true" />, onClick: () => abrir(altaAbierta) }}
          />
        ) : (
          <DataTable
            columnas={columnasParticipantes}
            filas={participantes}
            claveFila={(p) => p.id}
            accionesPorFila={
              edicion.cerrada
                ? undefined
                : (p) =>
                    acciones(
                      p.propio ? null : () => abrir({ tipo: 'participante', participante: p }),
                      () => abrir({ tipo: 'quitar-participante', participante: p }),
                      p.nombre
                    )
            }
            estadoVacio={null}
          />
        )
      ) : pabellones.length === 0 ? (
        <EmptyState
          icono={<MapPin size={48} strokeWidth={1.75} className="text-club" />}
          titulo="Sin pabellones"
          descripcion="Añade dónde se juega la liga: pabellones del club o de otros clubes, con sus canchas."
          primario={edicion.cerrada ? undefined : { label: 'Añadir pabellón', icono: <Plus size={16} aria-hidden="true" />, onClick: () => abrir(altaAbierta) }}
        />
      ) : (
        <DataTable
          columnas={columnasPabellones}
          filas={pabellones}
          claveFila={(p) => p.id}
          accionesPorFila={
            edicion.cerrada
              ? undefined
              : (p) =>
                  acciones(
                    p.delClub ? null : () => abrir({ tipo: 'pabellon', pabellon: p }),
                    () => abrir({ tipo: 'quitar-pabellon', pabellon: p }),
                    p.nombre
                  )
          }
          estadoVacio={null}
        />
      )}

      {abierto?.tipo === 'participante' && (
        <ModalParticipanteLiga
          edicionId={edicion.id}
          participante={abierto.participante}
          equiposDisponibles={equiposDisponibles}
          onGuardado={alGuardar}
          onCerrar={() => setAbierto(null)}
        />
      )}
      {abierto?.tipo === 'pabellon' && (
        <ModalPabellonLiga
          edicionId={edicion.id}
          pabellon={abierto.pabellon}
          pabellonesClub={pabellonesClub}
          onGuardado={alGuardar}
          onCerrar={() => setAbierto(null)}
        />
      )}
      {abierto?.tipo === 'quitar-participante' && (
        <ModalQuitarLiga
          titulo="Quitar participante"
          pregunta={`¿Quitar «${abierto.participante.nombre}» de la liga?`}
          quitar={() => quitarParticipanteLiga(abierto.participante.id)}
          onQuitado={alGuardar}
          onCerrar={() => setAbierto(null)}
        />
      )}
      {abierto?.tipo === 'quitar-pabellon' && (
        <ModalQuitarLiga
          titulo="Quitar pabellón"
          pregunta={`¿Quitar «${abierto.pabellon.nombre}» de la liga?${abierto.pabellon.delClub ? ' El pabellón del club no se borra.' : ''}`}
          quitar={() => quitarPabellonDeLiga(abierto.pabellon.id)}
          onQuitado={alGuardar}
          onCerrar={() => setAbierto(null)}
        />
      )}
    </div>
  )
}
