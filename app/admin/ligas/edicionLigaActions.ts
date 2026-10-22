'use server'

import {
  actualizarParticipanteExterno,
  actualizarPabellonExterno,
  anadirPabellonDelClub,
  anadirPabellonExterno,
  anadirParticipanteExterno,
  anadirParticipantePropio,
  quitarPabellonLiga,
  quitarParticipante,
} from '@/lib/ligas/edicionLiga'
import { nombreClubLiga } from '@/lib/ligas/clubesLiga'
import { validarPabellonExterno } from '@/lib/ligas/pabellonesLiga'
import { validarParticipanteExterno } from '@/lib/ligas/participantesLiga'
import { type ResultadoEdicionLiga, escribirEnEdicion } from './ligasComun'

/** Añade como participante un equipo de la temporada de la edición. */
export async function anadirParticipantePropioLiga(edicionId: string, equipoId: string): Promise<ResultadoEdicionLiga> {
  return escribirEnEdicion([edicionId, equipoId], (client) => anadirParticipantePropio(client, edicionId, equipoId))
}

/** Alta (`participanteId` = null) o edición de un participante externo: nombre y club obligatorios. */
export async function guardarParticipanteExternoLiga(
  edicionId: string,
  participanteId: string | null,
  entrada: unknown
): Promise<ResultadoEdicionLiga> {
  const validacion = validarParticipanteExterno(entrada)
  if (!validacion.ok) return { ok: false, error: 'Revisa los campos marcados.', errores: validacion.errores }
  return escribirEnEdicion(participanteId === null ? [edicionId] : [edicionId, participanteId], (client) =>
    participanteId === null
      ? anadirParticipanteExterno(client, edicionId, validacion.participante)
      : actualizarParticipanteExterno(client, participanteId, validacion.participante)
  )
}

/** Alta de un equipo externo dentro de un club de la liga (feature #851): el club ya no se teclea. */
export async function anadirEquipoDeClubLiga(edicionId: string, clubId: number, nombre: unknown): Promise<ResultadoEdicionLiga> {
  return equipoDeClub(edicionId, clubId, null, nombre)
}

/** Cambia el nombre de un equipo externo (su club no cambia). */
export async function renombrarEquipoDeClubLiga(
  edicionId: string,
  clubId: number,
  participanteId: string,
  nombre: unknown
): Promise<ResultadoEdicionLiga> {
  return equipoDeClub(edicionId, clubId, participanteId, nombre)
}

async function equipoDeClub(edicionId: string, clubId: number, participanteId: string | null, nombre: unknown): Promise<ResultadoEdicionLiga> {
  if (!Number.isInteger(clubId)) return { ok: false, error: 'El club ya no existe. Recarga la página.' }
  return escribirEnEdicion(participanteId === null ? [edicionId] : [edicionId, participanteId], async (client) => {
    const clubNombre = await nombreClubLiga(client, edicionId, clubId)
    if (clubNombre === null) return { ok: false, error: 'El club ya no existe. Recarga la página.' }
    const validacion = validarParticipanteExterno({ nombre, clubNombre })
    if (!validacion.ok) return { ok: false, error: validacion.errores.nombre ?? 'Revisa el nombre del equipo.' }
    return participanteId === null
      ? anadirParticipanteExterno(client, edicionId, validacion.participante)
      : actualizarParticipanteExterno(client, participanteId, validacion.participante)
  })
}

export async function quitarParticipanteLiga(participanteId: string): Promise<ResultadoEdicionLiga> {
  return escribirEnEdicion([participanteId], (client) => quitarParticipante(client, participanteId))
}

/** Añade a la liga un pabellón del club con sus canchas (la segunda es opcional). */
export async function anadirPabellonDelClubLiga(
  edicionId: string,
  pabellonId: string,
  cancha1Id: string,
  cancha2Id: string | null
): Promise<ResultadoEdicionLiga> {
  return escribirEnEdicion([edicionId, pabellonId], (client) => anadirPabellonDelClub(client, edicionId, pabellonId, cancha1Id, cancha2Id))
}

/** Alta (`pabellonLigaId` = null) o edición de un pabellón externo, que existe solo dentro de la liga. */
export async function guardarPabellonExternoLiga(
  edicionId: string,
  pabellonLigaId: string | null,
  entrada: unknown
): Promise<ResultadoEdicionLiga> {
  const validacion = validarPabellonExterno(entrada)
  if (!validacion.ok) return { ok: false, error: 'Revisa los campos marcados.', errores: validacion.errores }
  return escribirEnEdicion(pabellonLigaId === null ? [edicionId] : [edicionId, pabellonLigaId], (client) =>
    pabellonLigaId === null
      ? anadirPabellonExterno(client, edicionId, validacion.pabellon)
      : actualizarPabellonExterno(client, pabellonLigaId, validacion.pabellon)
  )
}

export async function quitarPabellonDeLiga(pabellonLigaId: string): Promise<ResultadoEdicionLiga> {
  return escribirEnEdicion([pabellonLigaId], (client) => quitarPabellonLiga(client, pabellonLigaId))
}
