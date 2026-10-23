'use client'

import { useState } from 'react'
import { useConfirmacion } from '@/components/ui/ModalConfirmacion'
import { useOcupacionPartido } from '@/lib/partidos/useOcupacionPartido'
import { entrenadorTrasCambiarEquipo, principalDelEquipo } from '@/lib/partidos/entrenadorPorDefecto'
import { construirFechaHora, fechaHoyEnZonaClub, horaAhoraEnZonaClub } from '@/lib/zonaHoraria'
import { DURACION_PARTIDO_MINUTOS_POR_DEFECTO } from '@/lib/duracionPartido'
import { useZonaClub } from '@/components/ProveedorZonaClub'
import type { DatosPartido } from '@/app/admin/temporadas/partidosActions'
import type { AccionesGestionPartidos, EquipoOpcion, PabellonOpcion, PartidoEditable } from '@/lib/partidos/gestionPartidos'

export const SIN_ENTRENADOR = ''

// `partido.fechaHora` llega como texto plano de `pg` (techdebt #173, p. ej.
// "2030-11-15 17:30:00+00", en UTC) — no se puede recortar el texto
// directamente para obtener la fecha/hora local del club: cerca de
// medianoche el día en la zona del club puede no coincidir con el de UTC.
function fechaHoraLocal(iso: string, zona: string) {
  const fecha = new Date(iso)
  return { fecha: fechaHoyEnZonaClub(zona, fecha).fechaISO, hora: horaAhoraEnZonaClub(zona, fecha) }
}

type OpcionesFormularioPartido = {
  equipos: EquipoOpcion[]
  pabellones: PabellonOpcion[]
  comprobarConflicto: AccionesGestionPartidos['comprobarConflicto']
  /** Alta: sin partido. Edición: el partido que se edita (sus valores iniciales y su id, que se descarta de los conflictos). */
  partido?: PartidoEditable
  /** Final de la pregunta de confirmación cuando hay conflictos: «crear igualmente el partido» / «guardar igualmente». */
  textoConfirmar: string
  enviar: (datos: DatosPartido) => Promise<{ ok: true } | { ok: false; error: string }>
  alTerminar: () => void
}

/**
 * Estado, validación, aviso de conflictos y envío compartidos por el alta
 * (`FormularioPartido`) y la edición (`ModalPartido`) de un partido
 * (techdebt #908). Los campos se pintan con `CamposPartido`.
 */
export function useFormularioPartido({ equipos, pabellones, comprobarConflicto, partido, textoConfirmar, enviar, alTerminar }: OpcionesFormularioPartido) {
  const zona = useZonaClub()
  const inicial = partido ? fechaHoraLocal(partido.fechaHora, zona) : { fecha: '', hora: '' }

  const [equipoId, setEquipoId] = useState(partido?.equipoId ?? equipos[0]?.id ?? '')
  const [rival, setRival] = useState(partido?.rival ?? '')
  const [fecha, setFecha] = useState(inicial.fecha)
  const [hora, setHora] = useState(inicial.hora)
  const [esLocal, setEsLocal] = useState(partido?.esLocal ?? true)
  const seleccionOcupacion = useOcupacionPartido(pabellones, partido?.ocupacion)
  const [lugar, setLugar] = useState(partido?.lugar ?? '')
  const [direccion, setDireccion] = useState(partido?.direccion ?? '')
  const [jornada, setJornada] = useState(partido?.jornada ?? '')
  const [competicion, setCompeticion] = useState(partido?.competicion ?? '')
  // Feature #587: en el alta, por defecto, el entrenador principal del equipo elegido.
  const [entrenadorId, setEntrenadorId] = useState(() =>
    partido ? (partido.entrenadorId ?? SIN_ENTRENADOR) : principalDelEquipo(equipos, equipos[0]?.id ?? '')
  )
  const [error, setError] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)
  const { confirmar, modal: modalConfirmacion } = useConfirmacion()

  function cambiarEquipo(nuevoEquipoId: string) {
    setEntrenadorId(entrenadorTrasCambiarEquipo(equipos, equipoId, nuevoEquipoId, entrenadorId))
    setEquipoId(nuevoEquipoId)
  }

  async function enviarFormulario(evento: React.FormEvent) {
    evento.preventDefault()

    if (!equipoId || !rival.trim() || !fecha || !hora) {
      setError('Completa equipo, rival, fecha y hora.')
      return
    }
    const ocupacion = esLocal ? seleccionOcupacion.ocupacion() : null
    if (esLocal && !ocupacion) {
      setError(seleccionOcupacion.pabellonId ? 'Selecciona al menos una cancha.' : 'Selecciona el pabellón donde se juega.')
      return
    }
    if (!esLocal && !lugar.trim()) {
      setError('Indica el lugar donde se juega.')
      return
    }

    setError(null)
    setGuardando(true)

    // Aviso no bloqueante (issue #348, mismo patrón que
    // app/entrenador/puntual/page.tsx): un partido de visitante no tiene
    // cancha propia del club, así que no hay nada que comprobar. Al editar
    // se descarta el propio partido de los conflictos (comprobar_conflicto_
    // horario no sabe que esta fila es la que se está editando).
    if (esLocal) {
      const resultadoConflicto = await comprobarConflicto(
        seleccionOcupacion.canchasAComprobar(),
        construirFechaHora(zona, fecha, hora),
        DURACION_PARTIDO_MINUTOS_POR_DEFECTO,
        equipoId
      )
      if (!resultadoConflicto.ok) {
        setGuardando(false)
        setError(resultadoConflicto.error)
        return
      }
      const conflictos = partido ? resultadoConflicto.conflictos.filter((c) => c.sesion_id !== partido.id) : resultadoConflicto.conflictos
      if (conflictos.length > 0) {
        const deCancha = conflictos.filter((c) => c.motivo === 'cancha')
        const deEquipo = conflictos.filter((c) => c.motivo === 'equipo')
        const avisos: string[] = []
        if (deCancha.length > 0) {
          avisos.push(
            `Ya hay algo programado en esa cancha que se solapa: ${deCancha.map((c) => `${c.equipo_nombre} a las ${c.hora_texto}`).join(', ')}.`
          )
        }
        if (deEquipo.length > 0) {
          avisos.push(`Este equipo ya tiene otro compromiso a las ${deEquipo.map((c) => c.hora_texto).join(', ')} en otro sitio.`)
        }
        const seguro = await confirmar({ mensaje: `${avisos.join('\n')}\n\n¿Seguro que quieres ${textoConfirmar}?`, accion: 'Confirmar', tono: 'club' })
        if (!seguro) {
          setGuardando(false)
          return
        }
      }
    }

    const resultado = await enviar({
      equipoId,
      rival: rival.trim(),
      fechaHoraISO: construirFechaHora(zona, fecha, hora),
      esLocal,
      ocupacion,
      lugar: esLocal ? null : lugar.trim(),
      direccion: esLocal ? null : direccion.trim() || null,
      jornada: jornada.trim() || null,
      competicion: competicion.trim() || null,
      entrenadorId: entrenadorId || null,
    })
    setGuardando(false)

    if (!resultado.ok) {
      setError(resultado.error)
      return
    }
    alTerminar()
  }

  return {
    equipoId,
    cambiarEquipo,
    rival,
    setRival,
    fecha,
    setFecha,
    hora,
    setHora,
    esLocal,
    setEsLocal,
    seleccionOcupacion,
    lugar,
    setLugar,
    direccion,
    setDireccion,
    jornada,
    setJornada,
    competicion,
    setCompeticion,
    entrenadorId,
    setEntrenadorId,
    error,
    guardando,
    enviarFormulario,
    modalConfirmacion,
  }
}

export type FormularioPartidoEstado = ReturnType<typeof useFormularioPartido>
