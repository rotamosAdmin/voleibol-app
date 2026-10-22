'use client'

import { useState } from 'react'
import { notFound } from 'next/navigation'
import AppLayout from '@/layout/AppLayout'
import AppHeader from '@/components/ui/AppHeader'
import PageHeader from '@/components/ui/PageHeader'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import StatusBadge from '@/components/ui/StatusBadge'
import FormField from '@/components/ui/FormField'
import WeekSelector from '@/components/ui/WeekSelector'
import PersonHeader from '@/components/ui/PersonHeader'
import DataCard from '@/components/ui/DataCard'
import InfoBlock, { InfoBlockCampo } from '@/components/ui/InfoBlock'
import EmptyState from '@/components/ui/EmptyState'
import KpiCard from '@/components/ui/KpiCard'
import BloqueHoyEnElClub from '@/components/resumen/BloqueHoyEnElClub'
import BloqueHoyEntrenador from '@/components/entrenador/BloqueHoyEntrenador'
import MensajeEntrenadorEditable, { type DatosGuardarMensajeEntrenador } from '@/components/entrenador/MensajeEntrenadorEditable'
import BloqueOperacionesPendientes from '@/components/resumen/BloqueOperacionesPendientes'
import BloqueOperacionesAvisos from '@/components/entrenador/BloqueOperacionesAvisos'
import MisEquiposEntrenador from '@/components/entrenador/MisEquiposEntrenador'
import AsistenciaEquipoEntrenador from '@/components/entrenador/AsistenciaEquipoEntrenador'
import ClasificacionEntrenador from '@/components/entrenador/ClasificacionEntrenador'
import ProximosPartidosEntrenador from '@/components/entrenador/ProximosPartidosEntrenador'
import UltimosResultadosEntrenador from '@/components/entrenador/UltimosResultadosEntrenador'
import MiSemanaEntrenador from '@/components/entrenador/MiSemanaEntrenador'
import BloqueProximosPartidos from '@/components/resumen/BloqueProximosPartidos'
import BloqueResumenSemanal from '@/components/resumen/BloqueResumenSemanal'
import BloqueAccesosRapidos from '@/components/resumen/BloqueAccesosRapidos'
import ProximoEntrenamientoCard from '@/components/deportista/ProximoEntrenamientoCard'
import ProximoPartidoCard from '@/components/deportista/ProximoPartidoCard'
import MiSemanaCard from '@/components/deportista/MiSemanaCard'
import MensajeEntrenadorCard from '@/components/deportista/MensajeEntrenadorCard'
import MiEquipoCard from '@/components/deportista/MiEquipoCard'
import ClasificacionCard, { TablaClasificacionCompacta } from '@/components/deportista/ClasificacionCard'
import CalendarioPartidosCard from '@/components/deportista/CalendarioPartidosCard'
import VolleyballIcon from '@/components/ui/VolleyballIcon'
import { CalendarDays, History, Shield, FileText, User, TriangleAlert, UserSearch, Filter, Plus, Users, MapPin, Trophy } from 'lucide-react'
import type { ComunicadoVigenteEntrenador } from '@/lib/entrenador/gestionarMensajeEquipo'
import type { EquipoConDetalleEntrenador } from '@/lib/entrenador/obtenerMisEquiposEntrenador'
import type { MiEquipoDeportista } from '@/lib/deportista/obtenerMiEquipoDeportista'
import type { ResumenAsistenciaEntrenador } from '@/lib/entrenador/obtenerResumenAsistenciaEntrenador'
import type { AsistenciaJugadora } from '@/lib/entrenador/obtenerAsistenciaEventoEntrenador'
import type { EventoMiSemanaEntrenador, MiSemanaEntrenador as DatosMiSemanaEntrenador } from '@/lib/entrenador/obtenerMiSemanaEntrenador'
import type { DiaMiSemana } from '@/lib/deportista/obtenerMiSemanaDeportista'
import type { ClasificacionDeEquipo } from '@/lib/competiciones/obtenerClasificaciones'
import type { ResultadosDeEquipo } from '@/lib/competiciones/obtenerResultados'
import type { PartidoCalendarioDeportista } from '@/lib/deportista/obtenerCalendarioPartidosDeportista'
import { construirFechaHora, fechaHoyEnZonaClub, sumarDias, ZONA_HORARIA_POR_DEFECTO } from '@/lib/zonaHoraria'
import { lunesDeLaSemana } from '@/lib/calendario/construirSemanaCuadrante'
import { rangoSemana } from '@/lib/formatoFecha'

// Este fichero supera las ~400 líneas a propósito (techdebt #970): es el
// catálogo del sistema de diseño, una sola página que enseña cada componente
// con sus datos de muestra, y partirlo repartiría la referencia en varios
// sitios sin ganar claridad — no tiene lógica que separar por responsabilidad.

// Datos de muestra: la zona por defecto, no la del club.
const zona = ZONA_HORARIA_POR_DEFECTO
const { fechaISO: HOY_DEMO } = fechaHoyEnZonaClub(zona)
const INICIO_SEMANA_DEMO = lunesDeLaSemana(HOY_DEMO)

function fechaDemo(offset: number) {
  return sumarDias(INICIO_SEMANA_DEMO, offset)
}

const ENTRENAMIENTO_DEMO_BASE = {
  horaInicio: '18:00',
  horaFin: '19:30',
  equipoId: 'demo',
  equipoNombre: 'Infantil A',
  pabellonId: 'kike-blas',
  pabellonNombre: 'Pabellón Kike Blas 2',
  pabellonDireccion: 'Calle Guadarrama, 6, 28400 Collado Villalba',
  canchaNombre: null,
  esPuntual: false,
  eventoId: 'demo-evento',
  horarioPlanificadoId: 'demo-horario',
  respuestaActual: null,
  convocatoria: null,
}

const PARTIDO_DEMO_BASE = {
  id: 'demo',
  eventoId: 'demo-evento-partido',
  rival: 'Leganés',
  esLocal: true,
  duracionMinutos: 90,
  estado: 'confirmado',
  equipoNombre: 'Infantil A',
  tipoLiga: 'federado',
  categoria: 'infantil',
  competicionGrupo: 'Grupo A',
  tipoCompeticion: null,
  jornada: '5',
  lugar: null,
  direccion: null,
  pabellonNombre: 'Pabellón Kike Blas 2',
  pabellonDireccion: 'Calle Guadarrama, 6, 28400 Collado Villalba',
  canchaNombre: null,
  // Issue #460: demo sin escudos reales (mismo aspecto que antes de la
  // issue, `Shield` neutro) — el proxy `/api/escudos/` no tiene nada real
  // que servir para un partido de mentira.
  origen: 'manual',
  clubIdExterno: null,
  rivalClubIdExterno: null,
  proveedorCode: null,
  respuestaActual: null,
  convocatoria: null,
}

// Semana de ejemplo con los 6 estados posibles de un día (issue #439): solo
// entrenamiento, solo partido, ambos a la vez, entrenamiento cancelado, y
// sin nada — más el resaltado de "hoy" (decisión del usuario, no está en el
// mockup) en cualquiera de esos estados según en qué día caiga hoy.
const DIAS_MI_SEMANA_DEMO: DiaMiSemana[] = [
  {
    fecha: fechaDemo(0),
    esHoy: fechaDemo(0) === HOY_DEMO,
    entrenamientoEstado: 'activo',
    partidoEstado: 'ninguno',
    entrenamientoDetalle: { ...ENTRENAMIENTO_DEMO_BASE, fecha: fechaDemo(0) },
    partidoDetalle: null,
  },
  {
    fecha: fechaDemo(1),
    esHoy: fechaDemo(1) === HOY_DEMO,
    entrenamientoEstado: 'activo',
    partidoEstado: 'ninguno',
    entrenamientoDetalle: { ...ENTRENAMIENTO_DEMO_BASE, fecha: fechaDemo(1) },
    partidoDetalle: null,
  },
  {
    fecha: fechaDemo(2),
    esHoy: fechaDemo(2) === HOY_DEMO,
    entrenamientoEstado: 'cancelado',
    partidoEstado: 'ninguno',
    entrenamientoDetalle: { ...ENTRENAMIENTO_DEMO_BASE, fecha: fechaDemo(2) },
    partidoDetalle: null,
  },
  {
    fecha: fechaDemo(3),
    esHoy: fechaDemo(3) === HOY_DEMO,
    entrenamientoEstado: 'activo',
    partidoEstado: 'activo',
    entrenamientoDetalle: { ...ENTRENAMIENTO_DEMO_BASE, fecha: fechaDemo(3) },
    partidoDetalle: { ...PARTIDO_DEMO_BASE, fechaHora: `${fechaDemo(3)}T18:00:00+02:00` },
  },
  {
    fecha: fechaDemo(4),
    esHoy: fechaDemo(4) === HOY_DEMO,
    entrenamientoEstado: 'ninguno',
    partidoEstado: 'ninguno',
    entrenamientoDetalle: null,
    partidoDetalle: null,
  },
  {
    fecha: fechaDemo(5),
    esHoy: fechaDemo(5) === HOY_DEMO,
    entrenamientoEstado: 'ninguno',
    partidoEstado: 'activo',
    entrenamientoDetalle: null,
    partidoDetalle: { ...PARTIDO_DEMO_BASE, fechaHora: `${fechaDemo(5)}T18:00:00+02:00`, rival: 'Torrejón' },
  },
  {
    fecha: fechaDemo(6),
    esHoy: fechaDemo(6) === HOY_DEMO,
    entrenamientoEstado: 'ninguno',
    partidoEstado: 'ninguno',
    entrenamientoDetalle: null,
    partidoDetalle: null,
  },
]

// Clasificación de ejemplo (issue #442, mockup clasificacion.png/
// detalleClasificacion.png): 8 equipos, propio en 3ª posición (dentro del
// top 5 visible en la tarjeta) para reproducir el mockup tal cual. La
// segunda competición demuestra el desplegable del modal (más de una
// clasificación disponible) y el caso del equipo propio fuera del top 5.
// Feature #742: desglose de la clasificación completa (vista expandida).
function desgloseDemo(g3: number, g2: number, p1: number, p0: number, sf: number, sc: number, pf: number, pc: number) {
  return { partidosGanados3: g3, partidosGanados2: g2, partidosPerdidos1: p1, partidosPerdidos0: p0, setsFavor: sf, setsContra: sc, puntosFavor: pf, puntosContra: pc }
}

const CLASIFICACION_DEMO: ClasificacionDeEquipo[] = [
  {
    equipoId: 'demo-equipo',
    competicionId: 'demo-competicion-1',
    competicionEtiqueta: 'Federadas · Cadete · Grupo A',
    filas: [
      { equipoNombre: 'A. Sanse', equipoId: 'demo-rival-1', posicion: 1, puntos: 28, partidosJugados: 10, partidosGanados: 9, partidosPerdidos: 1, ...desgloseDemo(9, 0, 1, 0, 29, 5, 780, 560), clubIdExterno: null, proveedorCode: null },
      { equipoNombre: 'Rivas', equipoId: 'demo-rival-2', posicion: 2, puntos: 26, partidosJugados: 10, partidosGanados: 8, partidosPerdidos: 2, ...desgloseDemo(8, 0, 2, 0, 28, 8, 790, 640), clubIdExterno: null, proveedorCode: null },
      { equipoNombre: 'Cadete Negro', equipoId: 'demo-equipo', posicion: 3, puntos: 24, partidosJugados: 10, partidosGanados: 7, partidosPerdidos: 3, ...desgloseDemo(7, 0, 3, 0, 27, 11, 800, 700), clubIdExterno: null, proveedorCode: null },
      { equipoNombre: 'Leganés', equipoId: 'demo-rival-3', posicion: 4, puntos: 20, partidosJugados: 10, partidosGanados: 6, partidosPerdidos: 4, ...desgloseDemo(6, 0, 2, 2, 22, 14, 760, 720), clubIdExterno: null, proveedorCode: null },
      { equipoNombre: 'Torrejón', equipoId: 'demo-rival-4', posicion: 5, puntos: 18, partidosJugados: 10, partidosGanados: 5, partidosPerdidos: 5, ...desgloseDemo(5, 0, 3, 2, 21, 17, 770, 760), clubIdExterno: null, proveedorCode: null },
      { equipoNombre: 'Getafe', equipoId: 'demo-rival-5', posicion: 6, puntos: 16, partidosJugados: 10, partidosGanados: 4, partidosPerdidos: 6, ...desgloseDemo(4, 0, 4, 2, 20, 20, 780, 790), clubIdExterno: null, proveedorCode: null },
      { equipoNombre: 'Alcorcón', equipoId: 'demo-rival-6', posicion: 7, puntos: 12, partidosJugados: 10, partidosGanados: 2, partidosPerdidos: 8, ...desgloseDemo(2, 0, 6, 2, 18, 24, 760, 830), clubIdExterno: null, proveedorCode: null },
      { equipoNombre: 'Vallecas', equipoId: 'demo-rival-7', posicion: 8, puntos: 10, partidosJugados: 10, partidosGanados: 1, partidosPerdidos: 9, ...desgloseDemo(1, 0, 7, 2, 17, 26, 750, 850), clubIdExterno: null, proveedorCode: null },
    ],
  },
  {
    equipoId: 'demo-equipo',
    competicionId: 'demo-competicion-2',
    competicionEtiqueta: 'Copa CAM · Copa Comunidad · Fase final',
    filas: [
      { equipoNombre: 'A. Sanse', equipoId: 'demo-rival-1', posicion: 1, puntos: 9, partidosJugados: 3, partidosGanados: 3, partidosPerdidos: 0, clubIdExterno: null, proveedorCode: null },
      { equipoNombre: 'Torrejón', equipoId: 'demo-rival-4', posicion: 2, puntos: 6, partidosJugados: 3, partidosGanados: 2, partidosPerdidos: 1, clubIdExterno: null, proveedorCode: null },
      { equipoNombre: 'Getafe', equipoId: 'demo-rival-5', posicion: 3, puntos: 3, partidosJugados: 3, partidosGanados: 1, partidosPerdidos: 2, clubIdExterno: null, proveedorCode: null },
      { equipoNombre: 'Cadete Negro', equipoId: 'demo-equipo', posicion: 4, puntos: 0, partidosJugados: 3, partidosGanados: 0, partidosPerdidos: 3, clubIdExterno: null, proveedorCode: null },
    ],
  },
]

// Resultados de ejemplo (issue #467, pestaña "Resultados" del mismo modal):
// mismas competiciones/equipo propio que CLASIFICACION_DEMO, con un
// partido ganado y otro perdido para mostrar ambos colores, y un tercero
// `finalizado` sin sets (backfill sin marcador) para el caso "—".
const RESULTADOS_DEMO: ResultadosDeEquipo[] = [
  {
    equipoId: 'demo-equipo',
    competicionId: 'demo-competicion-1',
    competicionEtiqueta: 'Federadas · Cadete · Grupo A',
    partidos: [
      { id: 'demo-partido-1', rival: 'A. Sanse', esLocal: true, fechaHora: `${fechaDemo(-2)}T18:00:00+02:00`, setsFavor: 3, setsContra: 1, jornada: '10' },
      { id: 'demo-partido-2', rival: 'Rivas', esLocal: false, fechaHora: `${fechaDemo(-9)}T12:00:00+02:00`, setsFavor: 1, setsContra: 3, jornada: '9' },
      { id: 'demo-partido-3', rival: 'Leganés', esLocal: true, fechaHora: `${fechaDemo(-16)}T18:00:00+02:00`, setsFavor: null, setsContra: null, jornada: null },
    ],
  },
  {
    equipoId: 'demo-equipo',
    competicionId: 'demo-competicion-2',
    competicionEtiqueta: 'Copa CAM · Copa Comunidad · Fase final',
    partidos: [],
  },
]

// Calendario de partidos (issue #444): dos próximos con tipoLiga distinto
// (Federado/ADS) para reproducir el contraste de badges de
// `misProximosPartidos.png` — sin usar "Liga"/"Amistoso" literal, ver
// docs/pantallas/deportista-familia.md.
const CALENDARIO_PARTIDOS_DEMO: PartidoCalendarioDeportista[] = [
  {
    ...PARTIDO_DEMO_BASE,
    id: 'demo-calendario-1',
    eventoId: 'demo-calendario-evento-1',
    equipoId: 'demo-equipo',
    equipoNombre: 'Cadete Negro',
    rival: 'Leganés',
    tipoLiga: 'federado',
    fechaHora: `${fechaDemo(6)}T18:00:00+02:00`,
    pabellonNombre: 'Príncipe de Asturias',
    canchaNombre: null,
    setsFavor: null,
    setsContra: null,
    detalleSets: null,
  },
  {
    ...PARTIDO_DEMO_BASE,
    id: 'demo-calendario-2',
    eventoId: 'demo-calendario-evento-2',
    equipoId: 'demo-equipo-2',
    equipoNombre: 'Juvenil Verde',
    rival: 'Torrejón',
    tipoLiga: 'ads',
    esLocal: false,
    lugar: 'Kike Blas',
    pabellonNombre: null,
    fechaHora: `${fechaDemo(7)}T12:30:00+02:00`,
    setsFavor: null,
    setsContra: null,
    detalleSets: null,
  },
]

// Sin próximos: la tarjeta cae a los resultados históricos (regla de la
// propia issue #444 — "si no hay calendario, solo resultados históricos").
// Issue #538: mismo equipo ("Cadete Negro") con dos `tipoCompeticion`
// distintos entre sus dos resultados — reproduce el caso que motivó la
// issue (antes ambos mostraban el mismo badge "Federado", sin forma de
// distinguir a qué competición pertenecía cada uno).
const CALENDARIO_PARTIDOS_HISTORICO_DEMO: PartidoCalendarioDeportista[] = [
  {
    ...PARTIDO_DEMO_BASE,
    id: 'demo-historico-1',
    eventoId: 'demo-historico-evento-1',
    equipoId: 'demo-equipo',
    equipoNombre: 'Cadete Negro',
    rival: 'Rivas',
    tipoLiga: 'federado',
    tipoCompeticion: 'Federadas',
    estado: 'finalizado',
    fechaHora: `${fechaDemo(-8)}T18:00:00+02:00`,
    pabellonNombre: 'Príncipe de Asturias',
    canchaNombre: null,
    setsFavor: 3,
    setsContra: 1,
    detalleSets: [
      { favor: 25, contra: 20 },
      { favor: 17, contra: 25 },
      { favor: 25, contra: 18 },
      { favor: 25, contra: 23 },
    ],
  },
  {
    ...PARTIDO_DEMO_BASE,
    id: 'demo-historico-2',
    eventoId: 'demo-historico-evento-2',
    equipoId: 'demo-equipo',
    equipoNombre: 'Cadete Negro',
    rival: 'Sanse',
    tipoLiga: 'federado',
    tipoCompeticion: 'Copa CAM',
    estado: 'finalizado',
    fechaHora: `${fechaDemo(-15)}T18:00:00+02:00`,
    pabellonNombre: 'Príncipe de Asturias',
    canchaNombre: null,
    setsFavor: 1,
    setsContra: 3,
    detalleSets: [
      { favor: 20, contra: 25 },
      { favor: 25, contra: 17 },
      { favor: 18, contra: 25 },
      { favor: 23, contra: 25 },
    ],
  },
]

// Referencia visual interna del sistema de diseño (docs/DESIGN.md,
// épica #72 / issue #96) — no forma parte de la navegación de la
// aplicación y no se enlaza desde ninguna pantalla.
const CLUB_DEMO = {
  nombre: 'Club Voleibol Collado Villalba',
  nombreCorto: 'Collado Villalba',
  escudoUrl: null,
}

const EQUIPOS_DEMO_MENSAJE = [
  { id: 'cadete-negro', nombre: 'Cadete Negro' },
  { id: 'juvenil-verde', nombre: 'Juvenil Verde' },
  { id: 'infantil-a', nombre: 'Infantil A' },
]

/**
 * Muestra de `MensajeEntrenadorEditable` (issue #527) con estado local en
 * vez de la Server Action: reproduce la sustitución de `guardarMensajeEquipos`
 * (los equipos marcados dejan su comunicado anterior) para poder probar el
 * editor aquí sin tocar la base de datos.
 */
function DemoMensajeEntrenadorEditable() {
  const [comunicados, setComunicados] = useState<ComunicadoVigenteEntrenador[]>([
    {
      id: 'demo-1',
      titulo: 'Camiseta blanca',
      contenido: 'Llevar camiseta blanca. El calentamiento comenzará 15 minutos antes del inicio.',
      publicadoEn: new Date().toISOString(),
      expiraEn: null,
      equipoIds: EQUIPOS_DEMO_MENSAJE.map((e) => e.id),
    },
  ])

  async function guardar(datos: DatosGuardarMensajeEntrenador) {
    const id = `demo-${Date.now()}`
    setComunicados((actuales) => [
      {
        id,
        titulo: datos.titulo,
        contenido: datos.contenido,
        publicadoEn: new Date().toISOString(),
        expiraEn: datos.expiraFecha ? construirFechaHora(zona, sumarDias(datos.expiraFecha, 1), '00:00') : null,
        equipoIds: datos.equipoIds,
      },
      ...actuales
        .map((c) => ({ ...c, equipoIds: c.equipoIds.filter((e) => !datos.equipoIds.includes(e)) }))
        .filter((c) => c.equipoIds.length > 0),
    ])
    return { ok: true as const, id }
  }

  return <MensajeEntrenadorEditable equipos={EQUIPOS_DEMO_MENSAJE} comunicados={comunicados} onGuardar={guardar} />
}

const EQUIPOS_DEMO_MIS_EQUIPOS: EquipoConDetalleEntrenador[] = [
  { id: 'cadete-negro', nombre: 'Cadete Negro', categoria: 'cadete', genero: 'femenino', tipoLiga: 'federado', grupo: 'Grupo A', escudoUrl: null, deportistasActivos: 14 },
  { id: 'juvenil-verde', nombre: 'Juvenil Verde', categoria: 'juvenil', genero: 'femenino', tipoLiga: 'federado', grupo: 'Grupo B', escudoUrl: null, deportistasActivos: 12 },
  { id: 'infantil-a', nombre: 'Infantil A', categoria: 'infantil', genero: 'femenino', tipoLiga: 'ads', grupo: 'Grupo C', escudoUrl: null, deportistasActivos: 11 },
  { id: 'senior-b', nombre: 'Senior B', categoria: 'senior', genero: 'femenino', tipoLiga: 'adultos', grupo: null, escudoUrl: null, deportistasActivos: 9 },
]

/** Detalle simulado para `onCargarDetalle` — en la app lo sirve la Server Action `cargarDetalleEquipoEntrenador`. */
async function cargarDetalleDemo(equipoId: string): Promise<MiEquipoDeportista | null> {
  const equipo = EQUIPOS_DEMO_MIS_EQUIPOS.find((e) => e.id === equipoId)
  if (!equipo) return null
  return {
    id: equipo.id,
    nombre: equipo.nombre,
    categoria: equipo.categoria,
    genero: equipo.genero,
    tipoLiga: equipo.tipoLiga,
    grupo: equipo.grupo,
    escudoUrl: equipo.escudoUrl,
    jugadores: [
      { personaId: 'p1', nombre: 'Lucía Ruiz', dorsal: 4, posiciones: [{ posicion: 'libero', esPrincipal: true }], capitania: 'capitan', fechaAlta: '2025-09-01', esYo: false },
      { personaId: 'p2', nombre: 'Marta Pérez', dorsal: 6, posiciones: [{ posicion: 'colocador', esPrincipal: true }], capitania: null, fechaAlta: '2025-09-01', esYo: false },
      { personaId: 'p3', nombre: 'Carla Gómez', dorsal: 8, posiciones: [], capitania: null, fechaAlta: '2025-09-01', esYo: false },
    ],
    cuerpoTecnico: [{ rol: 'principal', nombre: 'Roberto Martín' }],
  }
}

function eventoSemanaDemo(tipo: EventoMiSemanaEntrenador['tipo'], horaInicio: string, equipoNombre: string, rival: string | null = null): EventoMiSemanaEntrenador {
  return { tipo, eventoId: `${equipoNombre}-${horaInicio}`, horaInicio, equipoNombre, rival, cancelado: false }
}

/** Semana del mockup `miSemanaEntrenador.png` (22-28 sep 2025) para `MiSemanaEntrenador` (issue #533) — en la app la sirve `obtenerMiSemanaEntrenador`. */
const MI_SEMANA_ENTRENADOR_DEMO: DatosMiSemanaEntrenador = {
  inicioSemana: '2025-09-22',
  dias: [
    { fecha: '2025-09-22', esHoy: true, eventos: [eventoSemanaDemo('entrenamiento', '16:00', 'Infantil A'), eventoSemanaDemo('entrenamiento', '18:00', 'Juvenil Verde'), eventoSemanaDemo('entrenamiento', '20:00', 'Cadete Negro')] },
    { fecha: '2025-09-23', esHoy: false, eventos: [eventoSemanaDemo('entrenamiento', '16:30', 'Cadete Negro'), eventoSemanaDemo('partido', '19:00', 'Juvenil Verde', 'Torrejón')] },
    { fecha: '2025-09-24', esHoy: false, eventos: [eventoSemanaDemo('entrenamiento', '17:00', 'Infantil A')] },
    { fecha: '2025-09-25', esHoy: false, eventos: [eventoSemanaDemo('entrenamiento', '16:00', 'Juvenil Verde'), eventoSemanaDemo('entrenamiento', '18:00', 'Infantil A'), eventoSemanaDemo('entrenamiento', '20:00', 'Cadete Negro')] },
    { fecha: '2025-09-26', esHoy: false, eventos: [{ ...eventoSemanaDemo('entrenamiento', '18:00', 'Cadete Negro') }, { ...eventoSemanaDemo('partido', '20:00', 'Infantil A', 'Rivas'), cancelado: true }] },
    { fecha: '2025-09-27', esHoy: false, eventos: [eventoSemanaDemo('partido', '10:00', 'Infantil A', 'Rivas'), eventoSemanaDemo('partido', '18:00', 'Cadete Negro', 'Leganés')] },
    { fecha: '2025-09-28', esHoy: false, eventos: [eventoSemanaDemo('partido', '11:30', 'Cadete Negro', 'Sanse'), eventoSemanaDemo('partido', '12:30', 'Juvenil Verde', 'Torrejón')] },
  ],
}

/** `onCargarSemana` simulado — en la app es la Server Action `cargarMiSemanaEntrenador`; aquí, la semana del mockup o una vacía. */
async function cargarMiSemanaDemo(inicioSemana: string): Promise<DatosMiSemanaEntrenador> {
  if (inicioSemana === MI_SEMANA_ENTRENADOR_DEMO.inicioSemana) return MI_SEMANA_ENTRENADOR_DEMO
  const inicio = new Date(`${inicioSemana}T12:00:00`)
  return {
    inicioSemana,
    dias: Array.from({ length: 7 }, (_, i) => {
      const d = new Date(inicio)
      d.setDate(d.getDate() + i)
      return { fecha: d.toISOString().slice(0, 10), esHoy: false, eventos: [] }
    }),
  }
}

/** Muestra de `MisEquiposEntrenador` (issue #529) con el filtro compartido en estado local (en la app lo guarda la #525). */
function DemoMisEquiposEntrenador({ equipos }: { equipos: EquipoConDetalleEntrenador[] }) {
  const [seleccionado, setSeleccionado] = useState<string | null>(null)
  return (
    <div className="flex flex-col gap-2">
      <MisEquiposEntrenador equipos={equipos} equipoSeleccionadoId={seleccionado} onSeleccionar={setSeleccionado} onCargarDetalle={cargarDetalleDemo} />
      <p className="font-body text-xs text-text-secondary">
        Filtro: {equipos.find((e) => e.id === seleccionado)?.nombre ?? 'Todos los equipos'}
      </p>
    </div>
  )
}

/** Sesiones de hoy simuladas para `AsistenciaEquipoEntrenador` (issue #530) — en la app las sirve `obtenerResumenAsistenciaEntrenador`. */
function resumenAsistenciaDemo(): ResumenAsistenciaEntrenador {
  const { fechaISO } = fechaHoyEnZonaClub(zona)
  const eventos = [
    { eventoId: 'asis-1', tipo: 'entrenamiento', fechaHora: construirFechaHora(zona, fechaISO, '16:00'), equipoId: 'infantil-a', equipoNombre: 'Infantil A', confirmados: 11, noAsisten: 1, pendientes: 0, totalRoster: 12 },
    { eventoId: 'asis-2', tipo: 'entrenamiento', fechaHora: construirFechaHora(zona, fechaISO, '18:00'), equipoId: 'juvenil-verde', equipoNombre: 'Juvenil Verde', confirmados: 10, noAsisten: 1, pendientes: 1, totalRoster: 12 },
    { eventoId: 'asis-3', tipo: 'partido', fechaHora: construirFechaHora(zona, fechaISO, '20:00'), equipoId: 'cadete-negro', equipoNombre: 'Cadete Negro', confirmados: 12, noAsisten: 0, pendientes: 2, totalRoster: 14 },
  ]
  return {
    confirmadas: eventos.reduce((n, e) => n + e.confirmados, 0),
    noAsisten: eventos.reduce((n, e) => n + e.noAsisten, 0),
    pendientes: eventos.reduce((n, e) => n + e.pendientes, 0),
    eventos,
  }
}

/** Lista simulada para `onCargarAsistenciaEvento` — en la app la sirve la Server Action `cargarAsistenciaEventoEntrenador`. */
async function cargarAsistenciaEventoDemo(): Promise<AsistenciaJugadora[] | null> {
  await new Promise((r) => setTimeout(r, 400))
  return [
    { personaId: 'p1', nombre: 'Lucía Ruiz', estado: 'confirmado', motivo: null },
    { personaId: 'p2', nombre: 'Marta Pérez', estado: 'confirmado', motivo: null },
    { personaId: 'p3', nombre: 'Sara Vila', estado: 'rechazado', motivo: 'Lesión' },
    { personaId: 'p4', nombre: 'Carla Gómez', estado: 'pendiente', motivo: null },
    { personaId: 'p5', nombre: 'Julia Martín', estado: 'confirmado', motivo: null },
  ]
}

/** Mis equipos + Asistencia con el filtro compartido en estado local (en la app lo guarda la #525): cambiar uno actualiza el otro. */
function DemoAsistenciaEquipoEntrenador() {
  const [seleccionado, setSeleccionado] = useState<string | null>(null)
  const resumen = resumenAsistenciaDemo()
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <MisEquiposEntrenador equipos={EQUIPOS_DEMO_MIS_EQUIPOS} equipoSeleccionadoId={seleccionado} onSeleccionar={setSeleccionado} onCargarDetalle={cargarDetalleDemo} />
      <AsistenciaEquipoEntrenador
        resumen={resumen}
        equipos={EQUIPOS_DEMO_MIS_EQUIPOS}
        equipoSeleccionadoId={seleccionado}
        onSeleccionar={setSeleccionado}
        onCargarAsistenciaEvento={cargarAsistenciaEventoDemo}
      />
    </div>
  )
}

/**
 * Clasificaciones de `ClasificacionEntrenador` (issue #531): las de
 * CLASIFICACION_DEMO pasan a ser de "Cadete Negro" (dos competiciones:
 * desplegable del detalle) y "Juvenil Verde" tiene una propia; "Infantil A"
 * y "Senior B" no tienen, para ver el vacío al elegirlos.
 */
function reasignarEquipo(filas: ClasificacionDeEquipo['filas'], desde: string, hasta: string, nombre: string) {
  return filas.map((f) => (f.equipoId === desde ? { ...f, equipoId: hasta, equipoNombre: nombre } : f))
}

const CLASIFICACIONES_ENTRENADOR_DEMO: ClasificacionDeEquipo[] = [
  ...CLASIFICACION_DEMO.map((c) => ({ ...c, equipoId: 'cadete-negro', filas: reasignarEquipo(c.filas, 'demo-equipo', 'cadete-negro', 'Cadete Negro') })),
  {
    equipoId: 'juvenil-verde',
    competicionId: 'demo-competicion-juvenil',
    competicionEtiqueta: 'Federadas · Juvenil · Grupo B',
    filas: reasignarEquipo(CLASIFICACION_DEMO[0].filas, 'demo-rival-7', 'juvenil-verde', 'Juvenil Verde')
      .map((f) => (f.equipoId === 'demo-equipo' ? { ...f, equipoId: 'demo-rival-8', equipoNombre: 'Moratalaz' } : f)),
  },
]

const RESULTADOS_ENTRENADOR_DEMO: ResultadosDeEquipo[] = RESULTADOS_DEMO.map((r) => ({ ...r, equipoId: 'cadete-negro' }))

/** Mis equipos + Clasificación con el filtro compartido en estado local (en la app lo guarda la #525). */
function DemoClasificacionEntrenador() {
  const [seleccionado, setSeleccionado] = useState<string | null>(null)
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <MisEquiposEntrenador equipos={EQUIPOS_DEMO_MIS_EQUIPOS} equipoSeleccionadoId={seleccionado} onSeleccionar={setSeleccionado} onCargarDetalle={cargarDetalleDemo} />
      <ClasificacionEntrenador
        clasificaciones={CLASIFICACIONES_ENTRENADOR_DEMO}
        resultados={RESULTADOS_ENTRENADOR_DEMO}
        equipos={EQUIPOS_DEMO_MIS_EQUIPOS}
        equipoSeleccionadoId={seleccionado}
        onSeleccionar={setSeleccionado}
      />
    </div>
  )
}

export default function PaginaDesignSystem() {
  if (process.env.NODE_ENV === 'production') notFound()

  return (
    <AppLayout
      club={CLUB_DEMO}
      usuario={{ nombre: 'Diseñador', iniciales: 'DS', rol: 'Administrador', hrefCuenta: '/design-system', cerrarSesion: async () => {} }}
      tabs={[
        { href: '/design-system', label: 'Design System' },
      ]}
    >
      <div className="flex flex-col gap-10">
        <PageHeader titulo="Design System" subtitulo="Referencia visual de components/ui — docs/DESIGN.md" />

        <section className="flex flex-col gap-4">
          <h2 className="font-display uppercase text-[24px] font-bold text-ink">AppHeader</h2>
          <div className="overflow-hidden rounded-lg border border-line">
            <AppHeader club={CLUB_DEMO} usuario={{ nombre: 'Dani Ruiz', iniciales: 'DR', rol: 'Deportista', hrefCuenta: '/design-system', cerrarSesion: async () => {} }} />
          </div>
        </section>

        <section className="flex flex-col gap-4">
          <h2 className="font-display uppercase text-[24px] font-bold text-ink">Botones</h2>
          <div className="flex flex-wrap items-center gap-3">
            <PrimaryButton>Guardar</PrimaryButton>
            <PrimaryButton tono="accion">Crear entrenamiento</PrimaryButton>
            <SecondaryButton>Cancelar</SecondaryButton>
            <PrimaryButton disabled>Deshabilitado</PrimaryButton>
          </div>
        </section>

        <section className="flex flex-col gap-4">
          <h2 className="font-display uppercase text-[24px] font-bold text-ink">StatusBadge</h2>
          <div className="flex flex-wrap items-center gap-3">
            <StatusBadge label="Federado" tono="info" />
            <StatusBadge label="Pendiente" tono="advertencia" />
            <StatusBadge label="Cancelado" tono="error" />
            <StatusBadge label="Planificado" tono="neutral" />
            <StatusBadge label="Finalizado" tono="exito" />
          </div>
        </section>

        <section className="flex max-w-sm flex-col gap-6">
          <h2 className="font-display uppercase text-[24px] font-bold text-ink">FormField</h2>
          <FormField label="Correo electrónico" htmlFor="ds-email" helper="Nunca se comparte con terceros">
            <input
              id="ds-email"
              type="email"
              className="h-11 rounded-lg border border-line px-3 text-sm font-body focus:border-club focus:outline-none"
              placeholder="tu@correo.com"
            />
          </FormField>
          <FormField label="Contraseña" htmlFor="ds-pass" error="La contraseña es obligatoria">
            <input
              id="ds-pass"
              type="password"
              className="h-11 rounded-lg border border-danger px-3 text-sm font-body focus:outline-none"
            />
          </FormField>
        </section>

        <section className="flex flex-col gap-4">
          <h2 className="font-display uppercase text-[24px] font-bold text-ink">WeekSelector</h2>
          <WeekSelector rangoTexto="31 AGO – 6 SEP 2025" onAnterior={() => {}} onSiguiente={() => {}} onHoy={() => {}} />
        </section>

        <section className="flex flex-col gap-4">
          <h2 className="font-display uppercase text-[24px] font-bold text-ink">PersonHeader</h2>
          <PersonHeader
            iniciales="SV"
            estadoLabel="Activa"
            activo
            nombre="Sofía Vargas"
            subtitulo="Alevín B · 12 años"
            telefono="610 556 667"
            email="sofia.vargas@email.com"
            direccion="C/ Las Rozas, 12, Collado Villalba (Madrid)"
            equipoNombre="Alevín B"
            equipoHref="/admin/temporadas/demo/equipos/demo"
            fechaNacimiento="03/06/2013 (12 años)"
            dni="•••••678A"
            dorsal={12}
            posicion="Receptora / Atacante"
            onEditar={() => {}}
            onMenu={() => {}}
          />
          <PersonHeader
            iniciales="DR"
            estadoLabel="Activo"
            activo
            nombre="Daniel Ruiz"
            subtitulo="Entrenador"
            telefono="611 222 333"
            email="daniel.ruiz@email.com"
            onEditar={() => {}}
            onMenu={() => {}}
          />
        </section>

        <section className="flex flex-col gap-4">
          <h2 className="font-display uppercase text-[24px] font-bold text-ink">DataCard</h2>
          <div className="flex flex-wrap items-start gap-4">
            <div className="w-full max-w-2xl">
              <DataCard
                variante="completa"
                iniciales="SV"
                estadoLabel="Activa"
                tono="exito"
                nombre="Sofía Vargas"
                subtitulo="Alevín B · 12 años"
                telefono="610 556 667"
                email="sofia.vargas@email.com"
                direccion="C/ Las Rozas, 12, Collado Villalba (Madrid)"
                datos={[
                  { icono: <VolleyballIcon size={18} />, etiqueta: 'Equipo', valor: 'Infantil B' },
                  { icono: <CalendarDays size={18} />, etiqueta: 'Fecha nac.', valor: '03/06/2013 (12 años)' },
                  { icono: <Shield size={18} />, etiqueta: 'Posición', valor: 'Receptora / Atacante' },
                  { icono: <FileText size={18} />, etiqueta: 'DNI', valor: '12345678A' },
                ]}
                familia={{ texto: 'García López' }}
                onVerFicha={() => {}}
                onEditar={() => {}}
                onEliminar={() => {}}
                onMenu={() => {}}
              />
            </div>
            <div className="w-full max-w-xs">
              <DataCard
                variante="compacta"
                iniciales="SV"
                estadoLabel="Activa"
                tono="exito"
                nombre="Sofía Vargas"
                subtitulo="Alevín B · 12 años"
                href="#"
                datos={[
                  { icono: <VolleyballIcon size={16} />, etiqueta: 'Equipo', valor: 'Infantil B' },
                  { icono: <CalendarDays size={16} />, etiqueta: 'Fecha nac.', valor: '03/06/2013 (12 años)' },
                  { icono: <Shield size={16} />, etiqueta: 'Posición', valor: 'Receptora / Atacante' },
                ]}
              />
            </div>
            <div className="w-full max-w-xs">
              <DataCard variante="pequena" iniciales="SV" estadoLabel="Activa" tono="exito" nombre="Sofía Vargas" subtitulo="Alevín B · 12 años" href="#" />
            </div>
          </div>
        </section>

        <section className="flex flex-col gap-4">
          <h2 className="font-display uppercase text-[24px] font-bold text-ink">KpiCard</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard icono={<Users size={20} />} titulo="Equipos activos" valor={27} subtitulo="en la temporada actual" href="#" />
            <KpiCard icono={<CalendarDays size={20} />} titulo="Actividad hoy" valor={18} subtitulo="15 entrenamientos · 3 partidos" href="#" />
            <KpiCard icono={<MapPin size={20} />} titulo="Pabellones utilizados hoy" valor={5} subtitulo="con actividad del club" href="#" />
            <KpiCard
              icono={<TriangleAlert size={20} />}
              titulo="Operaciones abiertas"
              valor={9}
              subtitulo="pendientes de revisión"
              estado="error"
              href="#"
            />
          </div>
        </section>

        <section className="flex flex-col gap-4">
          <h2 className="font-display uppercase text-[24px] font-bold text-ink">Hoy en el club</h2>
          <div className="max-w-2xl">
            <BloqueHoyEnElClub
              fechaLarga="Lunes, 22 de septiembre"
              hrefCuadrante="#"
              entradas={[
                // Issue #615: partido finalizado con marcador (abre `DetallePartidoJugadoModal`) y sin marcador ("—").
                { id: 'f1', inicioMinutos: 10 * 60, horaInicio: '10:00', horaFin: '11:30', equipoNombre: 'Cadete Negro', lugar: 'Príncipe de Asturias', pabellonId: 'principe-asturias', tipo: 'partido', detalle: 'Partido vs Rivas', partido: CALENDARIO_PARTIDOS_HISTORICO_DEMO[0] },
                { id: 'f2', inicioMinutos: 12 * 60, horaInicio: '12:00', horaFin: '13:30', equipoNombre: 'Cadete Negro', lugar: 'Príncipe de Asturias', pabellonId: 'principe-asturias', tipo: 'partido', detalle: 'Partido vs Sanse', partido: { ...CALENDARIO_PARTIDOS_HISTORICO_DEMO[1], setsFavor: null, setsContra: null, detalleSets: null } },
                // Issue #620: partido ya empezado y sincronizado — icono "Actualizar resultado" (aquí, sin sesión, la acción devuelve error).
                { id: 'f3', inicioMinutos: 13 * 60, horaInicio: '13:00', horaFin: '14:30', equipoNombre: 'Juvenil Verde', lugar: 'Kike Blas 1', pabellonId: 'kike-blas', tipo: 'partido', detalle: 'Partido vs Alcobendas', partido: { ...CALENDARIO_PARTIDOS_DEMO[0], estado: 'confirmado', fechaHora: '2025-09-22T13:00:00+02:00' }, resultadoSincronizable: true },
                { id: '1', inicioMinutos: 16 * 60, horaInicio: '16:00', horaFin: '17:30', equipoNombre: 'Infantil A', lugar: 'Kike Blas 1', pabellonId: 'kike-blas', tipo: 'entrenamiento', detalle: 'Entrenamiento' },
                { id: '2', inicioMinutos: 17 * 60, horaInicio: '17:00', horaFin: '18:30', equipoNombre: 'Alevín Femenino', lugar: 'Kike Blas 2', pabellonId: 'kike-blas', tipo: 'entrenamiento', detalle: 'Entrenamiento' },
                { id: '3', inicioMinutos: 18 * 60, horaInicio: '18:00', horaFin: '19:30', equipoNombre: 'Cadete Masculino', lugar: 'Príncipe de Asturias', pabellonId: 'principe-asturias', tipo: 'entrenamiento', detalle: 'Entrenamiento' },
                { id: '4', inicioMinutos: 19 * 60, horaInicio: '19:00', horaFin: '20:30', equipoNombre: 'Juvenil Verde', lugar: 'Kike Blas 1', pabellonId: 'kike-blas', tipo: 'entrenamiento', detalle: 'Entrenamiento' },
                { id: '5', inicioMinutos: 19 * 60 + 30, horaInicio: '19:30', horaFin: '21:00', equipoNombre: 'Cadete Negro', lugar: 'Príncipe de Asturias', pabellonId: 'principe-asturias', tipo: 'partido', detalle: 'Partido vs Leganés', partido: CALENDARIO_PARTIDOS_DEMO[0] },
                { id: '6', inicioMinutos: 20 * 60, horaInicio: '20:00', horaFin: '21:30', equipoNombre: 'Juvenil Femenino', lugar: 'Kike Blas 2', pabellonId: 'kike-blas', tipo: 'entrenamiento', detalle: 'Entrenamiento' },
                { id: '7', inicioMinutos: 21 * 60, horaInicio: '21:00', horaFin: '22:00', equipoNombre: 'Senior', lugar: 'Kike Blas 1', pabellonId: 'kike-blas', tipo: 'cancelado', detalle: 'Entrenamiento cancelado' },
              ]}
            />
          </div>
        </section>

        <section className="flex flex-col gap-4">
          <h2 className="font-display uppercase text-[24px] font-bold text-ink">Entrenamientos y partidos de hoy (Entrenador)</h2>
          <div className="max-w-2xl">
            <BloqueHoyEntrenador
              entrenadores={[{ id: 'demo-1', nombre: 'Roberto Martín' }, { id: 'demo-2', nombre: 'Laura Sánchez' }]}
              entradas={[
                {
                  id: '1',
                  href: '#',
                  tipoEtiqueta: 'Entrenamiento',
                  horaInicio: '16:00',
                  horaFin: '17:30',
                  equipoNombre: 'Infantil A',
                  pabellonNombre: 'Kike Blas',
                  canchaNombre: 'Pista 1',
                  entrenadorEtiqueta: 'Entrenador: Roberto Martín',
                  estadoBadge: <StatusBadge label="Pendiente" tono="advertencia" solido />,
                  colorBorde: 'border-l-competicion',
                },
                {
                  id: '2',
                  href: '#',
                  tipoEtiqueta: 'Entrenamiento',
                  horaInicio: '17:00',
                  horaFin: '18:30',
                  equipoNombre: 'Alevín Femenino',
                  pabellonNombre: 'Kike Blas',
                  canchaNombre: 'Pista 2',
                  entrenadorEtiqueta: 'Entrenador: Laura Sánchez',
                  contenidoExtra: (
                    <p className="inline-block rounded-full px-2.5 py-0.5 text-xs bg-competicion/20 text-ink">
                      Sustituyes a Marcos Díaz
                    </p>
                  ),
                  estadoBadge: <StatusBadge label="En curso" tono="exito" solido />,
                  colorBorde: 'border-l-info',
                },
                // Feature #599: partidos visitantes — "Ver" abre el detalle de Deportista; finalizado, con el marcador en la fila.
                {
                  id: 'v1',
                  tipoEtiqueta: 'Partido',
                  horaInicio: '18:00',
                  horaFin: '18:00',
                  equipoNombre: `${CALENDARIO_PARTIDOS_DEMO[0].equipoNombre} vs ${CALENDARIO_PARTIDOS_DEMO[0].rival}`,
                  pabellonNombre: null,
                  canchaNombre: 'Pabellón Valdelasfuentes',
                  entrenadorEtiqueta: 'Jornada 3 · Liga',
                  estadoBadge: <StatusBadge label="Confirmado" tono="exito" solido />,
                  colorBorde: 'border-l-competicion',
                  partidoVisitante: { ...CALENDARIO_PARTIDOS_DEMO[0], esLocal: false, lugar: 'Pabellón Valdelasfuentes' },
                  reasignacion: { entrenadorAsignadoId: 'demo-1', entrenadorRealId: null },
                },
                {
                  id: 'v2',
                  tipoEtiqueta: 'Partido',
                  horaInicio: '10:00',
                  horaFin: '10:00',
                  equipoNombre: `${CALENDARIO_PARTIDOS_HISTORICO_DEMO[0].equipoNombre} vs ${CALENDARIO_PARTIDOS_HISTORICO_DEMO[0].rival}`,
                  pabellonNombre: null,
                  canchaNombre: 'Pabellón Cerro del Telégrafo',
                  entrenadorEtiqueta: 'Jornada 2 · Liga',
                  estadoBadge: <StatusBadge label="Finalizado" tono="neutral" solido />,
                  colorBorde: 'border-l-competicion',
                  partidoVisitante: { ...CALENDARIO_PARTIDOS_HISTORICO_DEMO[0], esLocal: false, lugar: 'Pabellón Cerro del Telégrafo' },
                },
                {
                  id: '3',
                  tipoEtiqueta: 'Partido',
                  horaInicio: '19:30',
                  horaFin: '21:00',
                  equipoNombre: 'Cadete Negro vs Leganés',
                  pabellonNombre: 'Príncipe de Asturias',
                  canchaNombre: 'Pista única',
                  entrenadorEtiqueta: 'Jornada 5 · Liga',
                  estadoBadge: <StatusBadge label="Cancelado" tono="error" solido />,
                  colorBorde: 'border-l-danger',
                  cancelada: true,
                  motivoCancelacion: 'Pabellón cerrado',
                },
              ]}
            />
          </div>
        </section>

        <section className="flex flex-col gap-4">
          <h2 className="font-display uppercase text-[24px] font-bold text-ink">Mensaje del entrenador (editable)</h2>
          <div className="flex max-w-2xl flex-col gap-4">
            <DemoMensajeEntrenadorEditable />
            <MensajeEntrenadorEditable equipos={[]} comunicados={[]} onGuardar={async () => ({ ok: true, id: 'demo' })} />
          </div>
        </section>

        <section className="flex flex-col gap-4">
          <h2 className="font-display uppercase text-[24px] font-bold text-ink">Operaciones / Avisos</h2>
          <div className="max-w-2xl">
            <BloqueOperacionesAvisos hrefOperaciones="#" />
          </div>
        </section>

        <section className="flex flex-col gap-4">
          <h2 className="font-display uppercase text-[24px] font-bold text-ink">Mis equipos (Entrenador)</h2>
          <div className="flex max-w-xl flex-col gap-4">
            <DemoMisEquiposEntrenador equipos={EQUIPOS_DEMO_MIS_EQUIPOS} />
            <DemoMisEquiposEntrenador equipos={EQUIPOS_DEMO_MIS_EQUIPOS.slice(0, 1)} />
            <DemoMisEquiposEntrenador equipos={[]} />
          </div>
        </section>

        <section className="flex flex-col gap-4">
          <h2 className="font-display uppercase text-[24px] font-bold text-ink">Asistencia del equipo (Entrenador)</h2>
          <div className="flex max-w-5xl flex-col gap-4">
            <DemoAsistenciaEquipoEntrenador />
            <div className="max-w-md">
              <AsistenciaEquipoEntrenador
                resumen={{ confirmadas: 0, noAsisten: 0, pendientes: 0, eventos: [] }}
                equipos={EQUIPOS_DEMO_MIS_EQUIPOS.slice(0, 1)}
                equipoSeleccionadoId={null}
                onSeleccionar={() => {}}
                onCargarAsistenciaEvento={cargarAsistenciaEventoDemo}
              />
            </div>
          </div>
        </section>

        <section className="flex flex-col gap-4">
          <h2 className="font-display uppercase text-[24px] font-bold text-ink">Clasificación (Entrenador)</h2>
          <div className="flex max-w-5xl flex-col gap-4">
            <DemoClasificacionEntrenador />
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <ClasificacionEntrenador
                clasificaciones={CLASIFICACIONES_ENTRENADOR_DEMO}
                resultados={RESULTADOS_ENTRENADOR_DEMO}
                equipos={EQUIPOS_DEMO_MIS_EQUIPOS.slice(0, 1)}
                equipoSeleccionadoId={null}
                onSeleccionar={() => {}}
              />
              <ClasificacionEntrenador clasificaciones={[]} resultados={[]} equipos={[]} equipoSeleccionadoId={null} onSeleccionar={() => {}} />
            </div>
          </div>
        </section>

        <section className="flex flex-col gap-4">
          <h2 className="font-display uppercase text-[24px] font-bold text-ink">Próximos partidos (Entrenador)</h2>
          <div className="grid max-w-5xl grid-cols-1 gap-4 lg:grid-cols-2">
            <ProximosPartidosEntrenador partidos={CALENDARIO_PARTIDOS_DEMO} />
            <ProximosPartidosEntrenador partidos={[]} />
          </div>
        </section>

        <section className="flex flex-col gap-4">
          <h2 className="font-display uppercase text-[24px] font-bold text-ink">Últimos resultados (Entrenador)</h2>
          <div className="grid max-w-5xl grid-cols-1 gap-4 lg:grid-cols-2">
            <UltimosResultadosEntrenador partidos={CALENDARIO_PARTIDOS_DEMO} />
            <UltimosResultadosEntrenador partidos={[]} />
          </div>
        </section>

        <section className="flex flex-col gap-4">
          <h2 className="font-display uppercase text-[24px] font-bold text-ink">Mi semana (Entrenador)</h2>
          <MiSemanaEntrenador semana={MI_SEMANA_ENTRENADOR_DEMO} onCargarSemana={cargarMiSemanaDemo} />
        </section>

        <section className="flex flex-col gap-4">
          <h2 className="font-display uppercase text-[24px] font-bold text-ink">Operaciones pendientes</h2>
          <div className="max-w-2xl">
            <BloqueOperacionesPendientes
              hrefOperaciones="#"
              conteo={{ incidencia: 4, alerta: 2, solicitud: 1, tarea: 2 }}
            />
          </div>
        </section>

        <section className="flex flex-col gap-4">
          <h2 className="font-display uppercase text-[24px] font-bold text-ink">Próximos partidos</h2>
          <div className="max-w-2xl">
            <BloqueProximosPartidos
              hrefVerTodos="#"
              partidos={[
                { id: '1', diaSemanaCorta: 'SÁB', diaNumero: '27', mesCorto: 'SEP', hora: '18:00', equipoNombre: 'Cadete Negro', rival: 'Leganés', posicionPropia: 3, posicionRival: 5, instalacion: 'Príncipe de Asturias', tipoLiga: 'federado', fecha: '2026-10-17' },
                { id: '2', diaSemanaCorta: 'DOM', diaNumero: '28', mesCorto: 'SEP', hora: '12:30', equipoNombre: 'Juvenil Verde', rival: 'Torrejón', posicionPropia: null, posicionRival: null, instalacion: 'Kike Blas', tipoLiga: 'ads', fecha: '2026-10-17' },
              ]}
            />
          </div>
        </section>

        <section className="flex flex-col gap-4">
          <h2 className="font-display uppercase text-[24px] font-bold text-ink">Esta semana</h2>
          <div className="max-w-2xl">
            <BloqueResumenSemanal
              inicioSemana="2025-09-22"
              finSemana="2025-09-28"
              totalEntrenamientos={82}
              totalPartidos={4}
              dias={[
                { fecha: '2025-09-22', letra: 'L', diaNumero: '22', esHoy: true, entrenamientos: 18, partidos: 0, eventos: [] },
                { fecha: '2025-09-23', letra: 'M', diaNumero: '23', esHoy: false, entrenamientos: 15, partidos: 0, eventos: [] },
                { fecha: '2025-09-24', letra: 'X', diaNumero: '24', esHoy: false, entrenamientos: 14, partidos: 0, eventos: [] },
                { fecha: '2025-09-25', letra: 'J', diaNumero: '25', esHoy: false, entrenamientos: 16, partidos: 0, eventos: [] },
                { fecha: '2025-09-26', letra: 'V', diaNumero: '26', esHoy: false, entrenamientos: 12, partidos: 1, eventos: [] },
                {
                  fecha: '2025-09-27',
                  letra: 'S',
                  diaNumero: '27',
                  esHoy: false,
                  entrenamientos: 1,
                  partidos: 2,
                  eventos: [
                    { tipo: 'entrenamiento', eventoId: 'ds-e1', horaInicio: '10:00', equipoNombre: 'Infantil Blanco', rival: null, cancelado: false },
                    { tipo: 'partido', eventoId: 'ds-p1', horaInicio: '12:00', equipoNombre: 'Cadete Negro', rival: 'Leganés', cancelado: false },
                    { tipo: 'partido', eventoId: 'ds-p2', horaInicio: '17:00', equipoNombre: 'Juvenil Verde', rival: 'Torrejón', cancelado: false },
                    { tipo: 'partido', eventoId: 'ds-p3', horaInicio: '19:00', equipoNombre: 'Senior Negro', rival: 'Alcobendas', cancelado: true },
                  ],
                },
                { fecha: '2025-09-28', letra: 'D', diaNumero: '28', esHoy: false, entrenamientos: 6, partidos: 1, eventos: [] },
              ]}
            />
          </div>
        </section>

        <section className="flex flex-col gap-4">
          <h2 className="font-display uppercase text-[24px] font-bold text-ink">Accesos rápidos</h2>
          <div className="max-w-4xl">
            <BloqueAccesosRapidos
              hrefTemporadas="#"
              hrefPersonas="#"
              hrefCuadrante="#"
              hrefEstadisticas="#"
            />
          </div>
        </section>

        <section className="flex flex-col gap-4">
          <h2 className="font-display uppercase text-[24px] font-bold text-ink">Próximo entrenamiento</h2>
          <div className="grid max-w-3xl grid-cols-1 gap-4 sm:grid-cols-2">
            <ProximoEntrenamientoCard
              entrenamiento={{
                fecha: '2026-09-29',
                horaInicio: '18:00',
                horaFin: '19:30',
                equipoId: 'demo',
                equipoNombre: 'Infantil A',
                pabellonId: 'kike-blas',
                pabellonNombre: 'Pabellón Kike Blas 2',
                pabellonDireccion: 'Calle Guadarrama, 6, 28400 Collado Villalba',
                canchaNombre: null,
                esPuntual: false,
                eventoId: null,
                horarioPlanificadoId: null,
                respuestaActual: null,
              }}
            />
            <ProximoEntrenamientoCard
              entrenamiento={{
                fecha: '2026-09-25',
                horaInicio: '18:00',
                horaFin: '19:30',
                equipoId: 'demo',
                equipoNombre: 'Infantil A',
                pabellonId: 'kike-blas',
                pabellonNombre: 'Pabellón Kike Blas 2',
                pabellonDireccion: 'Calle Guadarrama, 6, 28400 Collado Villalba',
                canchaNombre: null,
                esPuntual: false,
                eventoId: 'demo-evento',
                horarioPlanificadoId: null,
                respuestaActual: { estado: 'confirmado', motivo: null },
              }}
            />
          </div>
        </section>

        <section className="flex flex-col gap-4">
          <h2 className="font-display uppercase text-[24px] font-bold text-ink">Próximo partido</h2>
          <div className="grid max-w-3xl grid-cols-1 gap-4 sm:grid-cols-2">
            <ProximoPartidoCard
              partido={{
                id: 'demo',
                eventoId: '00000000-0000-0000-0000-000000000001',
                rival: 'Leganés',
                esLocal: true,
                fechaHora: '2026-09-27T18:00:00+02:00',
                duracionMinutos: 90,
                estado: 'confirmado',
                equipoNombre: 'Cadete Negro',
                tipoLiga: 'federado',
                categoria: 'cadete',
                competicionGrupo: 'Grupo A',
                tipoCompeticion: null,
                jornada: '5',
                lugar: null,
                direccion: null,
                pabellonNombre: 'Pabellón Príncipe de Asturias',
                pabellonDireccion: 'Calle del Príncipe de Asturias, 28400 Collado Villalba',
                canchaNombre: null,
                origen: 'manual',
                clubIdExterno: null,
                rivalClubIdExterno: null,
                proveedorCode: null,
                respuestaActual: { estado: 'rechazado', motivo: 'Lesión de rodilla' },
                convocatoria: 'en_convocatoria',
              }}
            />
            <ProximoPartidoCard
              partido={{
                id: 'demo-visitante',
                eventoId: '00000000-0000-0000-0000-000000000002',
                rival: 'Torrejón',
                esLocal: false,
                fechaHora: '2026-10-04T11:00:00+02:00',
                duracionMinutos: 90,
                estado: 'confirmado',
                equipoNombre: 'Cadete Negro',
                tipoLiga: 'federado',
                categoria: 'cadete',
                competicionGrupo: null,
                // Issue #538: partido enlazado a una competición sincronizada
                // con tipo propio — el badge muestra "Copa CAM" en vez del
                // "Federado" genérico, para distinguirlo de la otra tarjeta.
                tipoCompeticion: 'Copa CAM',
                jornada: null,
                lugar: 'Polideportivo de Torrejón',
                direccion: 'Calle del Deporte, 3, 28850 Torrejón de Ardoz',
                pabellonNombre: null,
                pabellonDireccion: null,
                canchaNombre: null,
                origen: 'manual',
                clubIdExterno: null,
                rivalClubIdExterno: null,
                proveedorCode: null,
                respuestaActual: null,
                // Feature #546: deportista fuera de la convocatoria del partido.
                convocatoria: 'fuera_convocatoria',
              }}
            />
          </div>
        </section>

        <section className="flex flex-col gap-4">
          <h2 className="font-display uppercase text-[24px] font-bold text-ink">Mi semana</h2>
          <div className="max-w-3xl">
            <MiSemanaCard
              dias={DIAS_MI_SEMANA_DEMO}
              rangoTexto={rangoSemana(fechaDemo(0), fechaDemo(6))}
              onSemanaAnterior={() => {}}
              onSemanaSiguiente={() => {}}
            />
          </div>
        </section>

        <section className="flex flex-col gap-4">
          <h2 className="font-display uppercase text-[24px] font-bold text-ink">Mensaje del entrenador</h2>
          <div className="grid max-w-3xl grid-cols-1 gap-4 sm:grid-cols-2">
            <MensajeEntrenadorCard
              mensaje={{
                id: 'demo-nuevo',
                equipoId: 'demo',
                titulo: 'Cambio de horario esta semana',
                contenido: 'El entrenamiento del jueves se adelanta a las 18:00 por la disponibilidad del pabellón. Avisad si no podéis llegar a esa hora.',
                publicadoEn: '2026-09-24T09:00:00+02:00',
                expiraEn: null,
                entrenadorNombre: 'Marta Gómez',
                leido: false,
              }}
            />
            <MensajeEntrenadorCard
              mensaje={{
                id: 'demo-leido',
                equipoId: 'demo',
                titulo: 'Convocatoria para el torneo',
                contenido: 'Recordad traer la equipación completa y llegar 30 minutos antes del inicio.',
                publicadoEn: '2026-09-20T09:00:00+02:00',
                expiraEn: '2026-10-01T00:00:00+02:00',
                entrenadorNombre: 'Marta Gómez',
                leido: true,
              }}
            />
          </div>
        </section>

        <section className="flex flex-col gap-4">
          <h2 className="font-display uppercase text-[24px] font-bold text-ink">Mi equipo</h2>
          <div className="max-w-md">
            <MiEquipoCard
              equipo={{
                id: 'demo-equipo',
                nombre: 'Cadete Negro',
                categoria: 'cadete',
                genero: 'femenino',
                tipoLiga: 'federado',
                grupo: 'Grupo A',
                escudoUrl: null,
                jugadores: [
                  { personaId: 'demo-yo', nombre: 'Lucía Ruiz', dorsal: 4, posiciones: [{ posicion: 'libero', esPrincipal: true }], capitania: 'capitan', fechaAlta: '2025-09-01', esYo: true },
                  { personaId: 'demo-2', nombre: 'Marta Pérez', dorsal: 6, posiciones: [{ posicion: 'colocador', esPrincipal: true }], capitania: 'subcapitan', fechaAlta: '2025-09-01', esYo: false },
                  { personaId: 'demo-3', nombre: 'Carla Gómez', dorsal: 8, posiciones: [{ posicion: 'receptor_atacante', esPrincipal: true }], capitania: null, fechaAlta: '2025-09-01', esYo: false },
                  { personaId: 'demo-4', nombre: 'Sara Vila', dorsal: 10, posiciones: [{ posicion: 'central', esPrincipal: true }], capitania: null, fechaAlta: '2025-09-01', esYo: false },
                  { personaId: 'demo-5', nombre: 'Julia Martín', dorsal: 12, posiciones: [{ posicion: 'opuesto', esPrincipal: true }], capitania: null, fechaAlta: '2025-09-01', esYo: false },
                  ...Array.from({ length: 12 }, (_, i) => ({
                    personaId: `demo-extra-${i}`,
                    nombre: `Jugadora ${i + 6}`,
                    dorsal: 14 + i,
                    posiciones: [],
                    capitania: null,
                    fechaAlta: '2025-09-01',
                    esYo: false,
                  })),
                ],
                cuerpoTecnico: [
                  { rol: 'principal' as const, nombre: 'Marta Gómez' },
                  { rol: 'secundario' as const, nombre: 'Javier Ruiz' },
                ],
              }}
            />
          </div>
        </section>

        <section className="flex flex-col gap-4">
          <h2 className="font-display uppercase text-[24px] font-bold text-ink">Clasificación</h2>
          <div className="grid max-w-3xl grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="max-w-sm">
              <ClasificacionCard clasificaciones={CLASIFICACION_DEMO} resultados={RESULTADOS_DEMO} />
            </div>
            <div className="max-w-sm">
              <ClasificacionCard clasificaciones={[]} resultados={[]} />
            </div>
          </div>
          <p className="font-body text-sm text-text-secondary">Expandida (feature #742): todas las columnas, Pos y Equipo fijos al hacer scroll, y leyenda.</p>
          <div className="max-w-3xl rounded-lg border border-line bg-surface p-4">
            <TablaClasificacionCompacta filas={CLASIFICACION_DEMO[0].filas} equipoPropioId="demo-equipo" expandida />
          </div>
        </section>

        <section className="flex flex-col gap-4">
          <h2 className="font-display uppercase text-[24px] font-bold text-ink">Calendario de partidos</h2>
          <div className="grid max-w-4xl grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="max-w-sm">
              <CalendarioPartidosCard partidos={CALENDARIO_PARTIDOS_DEMO} titulo="Tus próximos partidos" icono={<Trophy size={22} strokeWidth={1.75} />} />
            </div>
            <div className="max-w-sm">
              <CalendarioPartidosCard
                partidos={CALENDARIO_PARTIDOS_DEMO}
                titulo="Últimos resultados"
                icono={<History size={22} strokeWidth={1.75} />}
                soloResultados
              />
            </div>
            <div className="max-w-sm">
              <CalendarioPartidosCard partidos={CALENDARIO_PARTIDOS_HISTORICO_DEMO} titulo="Tus próximos partidos" icono={<Trophy size={22} strokeWidth={1.75} />} />
            </div>
            <div className="max-w-sm">
              <CalendarioPartidosCard partidos={[]} titulo="Tus próximos partidos" icono={<Trophy size={22} strokeWidth={1.75} />} />
            </div>
          </div>
        </section>

        <section className="flex flex-col gap-4">
          <h2 className="font-display uppercase text-[24px] font-bold text-ink">InfoBlock</h2>
          <div className="flex flex-col gap-4">
            <div className="max-w-2xl">
              <InfoBlock icono={<User size={18} aria-hidden="true" />} titulo="Datos personales" columnas={2}>
                <InfoBlockCampo icono={<CalendarDays size={16} aria-hidden="true" />} etiqueta="Fecha de nacimiento">
                  12/03/1985 (40 años)
                </InfoBlockCampo>
                <InfoBlockCampo icono={<FileText size={16} aria-hidden="true" />} etiqueta="DNI">
                  12345678A
                </InfoBlockCampo>
                <InfoBlockCampo icono={<Shield size={16} aria-hidden="true" />} etiqueta="Rol">
                  Entrenador
                </InfoBlockCampo>
              </InfoBlock>
            </div>
            <div className="max-w-sm">
              <InfoBlock icono={<TriangleAlert size={18} aria-hidden="true" />} titulo="Incidencias recientes" accion={{ label: 'Ver todas', href: '#' }}>
                <div className="flex items-center justify-between gap-2 font-body text-sm">
                  <span className="text-ink">Material en mal estado</span>
                  <StatusBadge label="Abierta" tono="advertencia" />
                </div>
              </InfoBlock>
            </div>
          </div>
        </section>

        <section className="flex flex-col gap-4">
          <h2 className="font-display uppercase text-[24px] font-bold text-ink">EmptyState</h2>
          <div className="flex flex-col gap-4">
            <EmptyState
              icono={<UserSearch size={48} className="text-club" aria-hidden="true" />}
              titulo="No se han encontrado personas"
              descripcion="No hay resultados que coincidan con los filtros seleccionados. Puedes modificar los filtros o añadir una nueva persona."
              secundario={{ label: 'Modificar filtros', icono: <Filter size={18} aria-hidden="true" /> }}
              primario={{ label: 'Añadir persona', icono: <Plus size={18} aria-hidden="true" /> }}
            />
            <EmptyState
              compacta
              icono={<FileText size={32} className="text-club" aria-hidden="true" />}
              titulo="Sin datos disponibles"
              descripcion="No hay información para mostrar en este momento."
              secundario={{ label: 'Modificar filtros', icono: <Filter size={18} aria-hidden="true" /> }}
            />
          </div>
        </section>
      </div>
    </AppLayout>
  )
}
