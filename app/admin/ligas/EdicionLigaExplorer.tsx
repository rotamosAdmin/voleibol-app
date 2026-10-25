'use client'

import { useState } from 'react'
import Link from 'next/link'
import { BarChart3, CalendarDays, ChevronLeft, MapPin, Pencil, Plus, Trash2, Users, Whistle } from 'lucide-react'
import DataTable, { type DataTableColumna } from '@/components/ui/DataTable'
import EmptyState from '@/components/ui/EmptyState'
import PageHeader from '@/components/ui/PageHeader'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SegmentTabs from '@/components/ui/SegmentTabs'
import StatusBadge from '@/components/ui/StatusBadge'
import type { ClubLiga } from '@/lib/ligas/clubesLiga'
import type {
  CabeceraEdicion,
  EquipoOpcion,
  PabellonClubOpcion,
  PabellonLiga,
  ParticipanteLiga,
} from '@/lib/ligas/edicionLiga'
import type { ClasificacionEdicion } from '@/lib/ligas/clasificacionDb'
import type { AvisoConflicto, JornadaVista, PartidoJornadaVista } from '@/lib/ligas/jornadasLigaDb'
import { eliminarClubDeLiga } from './clubesLigaActions'
import { eliminarJornadaLiga, eliminarPartidoDeLiga } from './jornadasLigaActions'
import { quitarPabellonDeLiga, quitarParticipanteLiga } from './edicionLigaActions'
import ModalResultadoPartidoLiga from '@/components/ligas/ModalResultadoPartidoLiga'
import type { PartidoLigaVista } from '@/lib/ligas/partidosLigaVista'
import type { ArbitroOpcion, AsignacionEdicion } from '@/lib/ligas/arbitrosLigaDb'
import ClasificacionLiga from './ClasificacionLiga'
import ClubsParticipantesLiga from './ClubsParticipantesLiga'
import ModalClubLiga from './ModalClubLiga'
import ListaJornadasLiga from './ListaJornadasLiga'
import ModalArbitrosLiga from './ModalArbitrosLiga'
import ModalJornadaLiga from './ModalJornadaLiga'
import ModalPabellonLiga from './ModalPabellonLiga'
import ModalParticipanteLiga from './ModalParticipanteLiga'
import ModalQuitarLiga from './ModalQuitarLiga'

export type PestanaEdicion = 'participantes' | 'pabellones' | 'jornadas' | 'clasificacion'

type Mensaje = { ok: boolean; texto: string; avisos?: AvisoConflicto[] }

type Abierto =
  | { tipo: 'club'; club: ClubLiga | null }
  | { tipo: 'borrar-club'; club: ClubLiga }
  | { tipo: 'equipo'; club: ClubLiga; participante: ParticipanteLiga | null }
  | { tipo: 'borrar-partido'; partido: PartidoJornadaVista }
  | { tipo: 'quitar-participante'; participante: ParticipanteLiga }
  | { tipo: 'pabellon'; pabellon: PabellonLiga | null }
  | { tipo: 'quitar-pabellon'; pabellon: PabellonLiga }
  | { tipo: 'jornada' }
  | { tipo: 'eliminar-jornada'; jornada: JornadaVista }
  | { tipo: 'arbitros-edicion' }
  | { tipo: 'arbitros-jornada'; jornada: JornadaVista }
  | { tipo: 'arbitros-partido'; partido: PartidoJornadaVista; jornada: JornadaVista }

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
  clubes,
  participantes,
  equiposDisponibles,
  pabellones,
  pabellonesClub,
  jornadas,
  partidosLiga,
  yaCruzados,
  duracionPartidoMin,
  clasificacion,
  arbitros,
  asignaciones,
  puedeCorregir,
}: {
  edicion: CabeceraEdicion
  pestana: PestanaEdicion
  /** Clubs de la liga (feature #851), el propio primero. */
  clubes: ClubLiga[]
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
  /** Árbitros dados de alta y los de esta edición (feature #875). */
  arbitros: ArbitroOpcion[]
  asignaciones: AsignacionEdicion[]
  /** Corregir un partido finalizado: solo el admin (feature #1019). */
  puedeCorregir: boolean
}) {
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
  }

  const base = `/admin/ligas/${edicion.ligaId}/${edicion.temporadaId}`
  const opciones = [
    { id: 'participantes', etiqueta: 'Clubs participantes', icono: <Users size={18} strokeWidth={1.75} aria-hidden="true" />, href: base },
    { id: 'pabellones', etiqueta: 'Pabellones', icono: <MapPin size={18} strokeWidth={1.75} aria-hidden="true" />, href: `${base}?pestana=pabellones` },
    { id: 'jornadas', etiqueta: 'Jornadas', icono: <CalendarDays size={18} strokeWidth={1.75} aria-hidden="true" />, href: `${base}?pestana=jornadas` },
    { id: 'clasificacion', etiqueta: 'Clasificación', icono: <BarChart3 size={18} strokeWidth={1.75} aria-hidden="true" />, href: `${base}?pestana=clasificacion` },
  ]
  const puedeCrearJornada = participantes.length >= 2 && pabellones.length > 0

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

  const textoAlta = pestana === 'participantes' ? '+ Añadir club' : pestana === 'pabellones' ? '+ Añadir pabellón' : '+ Añadir jornada'
  const altaAbierta: Abierto =
    pestana === 'participantes' ? { tipo: 'club', club: null } : pestana === 'pabellones' ? { tipo: 'pabellon', pabellon: null } : { tipo: 'jornada' }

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

      <SegmentTabs opciones={opciones} activa={pestana} variante="bloque" />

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
        <ClubsParticipantesLiga
          clubes={clubes}
          participantes={participantes}
          soloConsulta={edicion.cerrada}
          onEditarClub={(club) => abrir({ tipo: 'club', club })}
          onBorrarClub={(club) => abrir({ tipo: 'borrar-club', club })}
          onAnadirEquipo={(club) => abrir({ tipo: 'equipo', club, participante: null })}
          onEditarEquipo={(club, participante) => abrir({ tipo: 'equipo', club, participante })}
          onQuitarEquipo={(participante) => abrir({ tipo: 'quitar-participante', participante })}
        />
      ) : pestana === 'clasificacion' ? (
        <ClasificacionLiga edicionId={edicion.id} clasificacion={clasificacion} soloConsulta={edicion.cerrada} onGuardado={alGuardar} />
      ) : pestana === 'jornadas' ? (
        <>
        <p className="flex items-center gap-1.5 font-body text-sm text-text-secondary">
          <Whistle size={16} className="shrink-0" aria-hidden="true" />
          {asignaciones
            .filter((a) => a.nivel === 'edicion')
            .map((a) => a.nombre)
            .join(', ') || 'Sin árbitros de toda la edición'}
          {!edicion.cerrada && (
            <button type="button" onClick={() => abrir({ tipo: 'arbitros-edicion' })} className="ml-1 font-medium text-club hover:underline">
              Árbitros de la edición
            </button>
          )}
        </p>
        {jornadas.length === 0 ? (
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
          <ListaJornadasLiga jornadas={jornadas} partidosLiga={partidosLiga} soloConsulta={edicion.cerrada} onResultado={setResultadoId} onEliminar={(jornada) => abrir({ tipo: 'eliminar-jornada', jornada })} onEliminarPartido={(partido) => abrir({ tipo: 'borrar-partido', partido })} asignaciones={asignaciones} onArbitrosJornada={(jornada) => abrir({ tipo: 'arbitros-jornada', jornada })} onArbitrosPartido={(partido, jornada) => abrir({ tipo: 'arbitros-partido', partido, jornada })} />
        )}
        </>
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

      {abierto?.tipo === 'club' && (
        <ModalClubLiga edicionId={edicion.id} club={abierto.club} onGuardado={alGuardar} onCerrar={() => setAbierto(null)} />
      )}
      {abierto?.tipo === 'borrar-club' && (
        <ModalQuitarLiga
          titulo="Borrar club"
          pregunta={`¿Borrar el club «${abierto.club.nombre}» de la liga? Se borra también su escudo.`}
          quitar={() => eliminarClubDeLiga(edicion.id, abierto.club.id as number)}
          onQuitado={alGuardar}
          onCerrar={() => setAbierto(null)}
          accion="Borrar"
          mensajeHecho="Club borrado."
        />
      )}
      {abierto?.tipo === 'borrar-partido' && (
        <ModalQuitarLiga
          titulo="Borrar partido"
          pregunta={`¿Borrar el partido ${abierto.partido.localNombre} - ${abierto.partido.visitanteNombre}? Solo se pueden borrar los que aún no se han disputado.`}
          quitar={() => eliminarPartidoDeLiga(abierto.partido.id)}
          onQuitado={alGuardar}
          onCerrar={() => setAbierto(null)}
          accion="Borrar"
          mensajeHecho="Partido borrado."
        />
      )}
      {abierto?.tipo === 'equipo' && (
        <ModalParticipanteLiga
          edicionId={edicion.id}
          club={abierto.club}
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
      {abierto?.tipo === 'arbitros-edicion' && (
        <ModalArbitrosLiga
          titulo="Árbitros de la edición"
          nivel="edicion"
          objetivoId={edicion.id}
          arbitros={arbitros}
          seleccionados={asignaciones.filter((a) => a.nivel === 'edicion').map((a) => a.personaId)}
          heredados={[]}
          onGuardado={alGuardar}
          onCerrar={() => setAbierto(null)}
        />
      )}
      {abierto?.tipo === 'arbitros-jornada' && (
        <ModalArbitrosLiga
          titulo={`Árbitros de la jornada ${abierto.jornada.numero}`}
          nivel="jornada"
          objetivoId={abierto.jornada.id}
          arbitros={arbitros}
          seleccionados={asignaciones.filter((a) => a.jornadaId === abierto.jornada.id).map((a) => a.personaId)}
          heredados={asignaciones.filter((a) => a.nivel === 'edicion').map((a) => ({ nombre: a.nombre, desde: 'Edición completa' }))}
          onGuardado={alGuardar}
          onCerrar={() => setAbierto(null)}
        />
      )}
      {abierto?.tipo === 'arbitros-partido' && (
        <ModalArbitrosLiga
          titulo={`Árbitros: ${abierto.partido.localNombre} - ${abierto.partido.visitanteNombre}`}
          nivel="partido"
          objetivoId={abierto.partido.id}
          arbitros={arbitros}
          seleccionados={asignaciones.filter((a) => a.partidoId === abierto.partido.id).map((a) => a.personaId)}
          heredados={asignaciones
            .filter((a) => a.nivel === 'edicion' || a.jornadaId === abierto.jornada.id)
            .map((a) => ({ nombre: a.nombre, desde: a.nivel === 'edicion' ? 'Edición completa' : `Jornada ${abierto.jornada.numero}` }))}
          onGuardado={alGuardar}
          onCerrar={() => setAbierto(null)}
        />
      )}
      {partidoResultado && (
        <ModalResultadoPartidoLiga
          key={`${partidoResultado.id}-${partidoResultado.estado}-${partidoResultado.sets.length}`}
          partido={partidoResultado}
          puedeAnular
          puedeCorregir={puedeCorregir}
          onCerrar={() => setResultadoId(null)}
        />
      )}
    </div>
  )
}
