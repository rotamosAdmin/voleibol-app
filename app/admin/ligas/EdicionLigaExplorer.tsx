'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { BarChart3, CalendarDays, ChevronLeft, MapPin, Pencil, Plus, Trash2, Users } from 'lucide-react'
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
import type { ClasificacionEdicion } from '@/lib/ligas/clasificacionDb'
import type { AvisoConflicto, JornadaVista } from '@/lib/ligas/jornadasLigaDb'
import { eliminarJornadaLiga, quitarPabellonDeLiga, quitarParticipanteLiga } from './actions'
import ModalResultadoPartidoLiga from '@/components/ligas/ModalResultadoPartidoLiga'
import type { PartidoLigaVista } from '@/lib/ligas/resultadosLigaDb'
import ClasificacionLiga from './ClasificacionLiga'
import ListaJornadasLiga from './ListaJornadasLiga'
import ModalJornadaLiga from './ModalJornadaLiga'
import ModalPabellonLiga from './ModalPabellonLiga'
import ModalParticipanteLiga from './ModalParticipanteLiga'
import ModalQuitarLiga from './ModalQuitarLiga'

export type PestanaEdicion = 'participantes' | 'pabellones' | 'jornadas' | 'clasificacion'

type Mensaje = { ok: boolean; texto: string; avisos?: AvisoConflicto[] }

type Abierto =
  | { tipo: 'participante'; participante: ParticipanteLiga | null }
  | { tipo: 'quitar-participante'; participante: ParticipanteLiga }
  | { tipo: 'pabellon'; pabellon: PabellonLiga | null }
  | { tipo: 'quitar-pabellon'; pabellon: PabellonLiga }
  | { tipo: 'jornada' }
  | { tipo: 'eliminar-jornada'; jornada: JornadaVista }

const BOTON_FILA = 'rounded-lg p-1.5 hover:bg-marfil'

/**
 * Pantalla de una edición de liga (feature #829): participantes y pabellones
 * en pestañas `SegmentTabs` con `href` (`?pestana=`), cada una con su tabla y
 * sus altas en `Modal`. La pestaña de clasificación (feature #832) es la tabla
 * provisional con el sorteo manual de los empates. En una temporada cerrada es de solo consulta (el
 * servidor también lo rechaza).
 */
export default function EdicionLigaExplorer({
  edicion,
  pestana,
  participantes,
  equiposDisponibles,
  pabellones,
  pabellonesClub,
  jornadas,
  partidosLiga,
  yaCruzados,
  duracionPartidoMin,
  clasificacion,
}: {
  edicion: CabeceraEdicion
  pestana: PestanaEdicion
  participantes: ParticipanteLiga[]
  equiposDisponibles: EquipoOpcion[]
  pabellones: PabellonLiga[]
  pabellonesClub: PabellonClubOpcion[]
  jornadas: JornadaVista[]
  /** Partidos de la edición con su marcador (feature #831). */
  partidosLiga: PartidoLigaVista[]
  yaCruzados: [string, string][]
  duracionPartidoMin: number
  /** Clasificación provisional de la edición (feature #832). */
  clasificacion: ClasificacionEdicion
}) {
  const router = useRouter()
  const [abierto, setAbierto] = useState<Abierto | null>(null)
  const [mensaje, setMensaje] = useState<Mensaje | null>(null)
  const [resultadoId, setResultadoId] = useState<string | null>(null)
  const partidoResultado = resultadoId ? (partidosLiga.find((p) => p.id === resultadoId) ?? null) : null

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
    { id: 'jornadas', etiqueta: 'Jornadas', icono: <CalendarDays size={18} strokeWidth={1.75} aria-hidden="true" />, href: `${base}?pestana=jornadas` },
    { id: 'clasificacion', etiqueta: 'Clasificación', icono: <BarChart3 size={18} strokeWidth={1.75} aria-hidden="true" />, href: `${base}?pestana=clasificacion` },
  ]
  const puedeCrearJornada = participantes.length >= 2 && pabellones.length > 0

  const columnasParticipantes: DataTableColumna<ParticipanteLiga>[] = [
    { id: 'nombre', etiqueta: 'Equipo', render: (p) => <span className="font-medium text-ink">{p.nombre}</span> },
    { id: 'club', etiqueta: 'Club', render: (p) => <span className="text-text-secondary">{p.clubNombre}</span> },
    { id: 'id-club', etiqueta: 'Id del club', render: (p) => <span className="text-text-secondary">{p.ligaClubId}</span> },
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

  const textoAlta = pestana === 'participantes' ? '+ Añadir participante' : pestana === 'pabellones' ? '+ Añadir pabellón' : '+ Añadir jornada'
  const altaAbierta: Abierto =
    pestana === 'participantes' ? { tipo: 'participante', participante: null } : pestana === 'pabellones' ? { tipo: 'pabellon', pabellon: null } : { tipo: 'jornada' }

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
          edicion.cerrada || pestana === 'clasificacion' || (pestana === 'jornadas' && !puedeCrearJornada) ? undefined : (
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
      {mensaje?.avisos && mensaje.avisos.length > 0 && (
        <div role="status" className="font-body text-sm text-ink">
          <p>Avisos de conflicto con el cuadrante del club (la jornada se ha guardado igualmente):</p>
          <ul className="list-disc pl-5">
            {mensaje.avisos.map((a, i) => (
              <li key={i}>
                {a.hora} · {a.equipo} {a.motivo === 'cancha' ? 'comparte cancha con' : 'tiene a la vez a'} {a.con}
              </li>
            ))}
          </ul>
        </div>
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
      ) : pestana === 'clasificacion' ? (
        <ClasificacionLiga edicionId={edicion.id} clasificacion={clasificacion} soloConsulta={edicion.cerrada} onGuardado={alGuardar} />
      ) : pestana === 'jornadas' ? (
        jornadas.length === 0 ? (
          <EmptyState
            icono={<CalendarDays size={48} strokeWidth={1.75} className="text-club" />}
            titulo="Sin jornadas"
            descripcion={
              puedeCrearJornada
                ? 'Crea una jornada: eliges fecha, pabellón y equipos, y se proponen los enfrentamientos.'
                : 'Para crear una jornada hacen falta al menos dos participantes y un pabellón en la liga.'
            }
            primario={edicion.cerrada || !puedeCrearJornada ? undefined : { label: 'Añadir jornada', icono: <Plus size={16} aria-hidden="true" />, onClick: () => abrir(altaAbierta) }}
          />
        ) : (
          <ListaJornadasLiga jornadas={jornadas} partidosLiga={partidosLiga} soloConsulta={edicion.cerrada} onResultado={setResultadoId} onEliminar={(jornada) => abrir({ tipo: 'eliminar-jornada', jornada })} />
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
      {abierto?.tipo === 'jornada' && (
        <ModalJornadaLiga
          edicionId={edicion.id}
          participantes={participantes}
          pabellones={pabellones}
          yaCruzados={yaCruzados}
          duracionPorDefecto={duracionPartidoMin}
          onConfirmada={(avisos) => {
            setAbierto(null)
            setMensaje({ ok: true, texto: 'Jornada creada.', avisos })
            router.refresh()
          }}
          onCerrar={() => setAbierto(null)}
        />
      )}
      {abierto?.tipo === 'eliminar-jornada' && (
        <ModalQuitarLiga
          titulo="Eliminar jornada"
          pregunta={`¿Eliminar la jornada ${abierto.jornada.numero}? Se borran sus partidos y dejan de ocupar el cuadrante.`}
          quitar={() => eliminarJornadaLiga(abierto.jornada.id)}
          onQuitado={() => alGuardar('Jornada eliminada.')}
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
      {partidoResultado && (
        <ModalResultadoPartidoLiga
          key={`${partidoResultado.id}-${partidoResultado.estado}-${partidoResultado.sets.length}`}
          partido={partidoResultado}
          puedeAnular
          onCerrar={() => setResultadoId(null)}
        />
      )}
    </div>
  )
}
