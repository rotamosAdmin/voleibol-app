'use server'

import { revalidatePath } from 'next/cache'
import type { PoolClient } from 'pg'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { comprobarPermiso } from '@/lib/auth/permisos'
import { borrarImagenesClub, procesarImagenClub, subirImagenClub } from '@/lib/imagenesClub'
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
import { fijarSorteo } from '@/lib/ligas/clasificacionDb'
import type { PartidoPropuesto } from '@/lib/ligas/generadorJornada'
import { validarDatosJornada, type DatosJornada } from '@/lib/ligas/jornadasLiga'
import { confirmarJornada, eliminarJornada, eliminarPartidoLiga, proponerJornada, type AvisoConflicto } from '@/lib/ligas/jornadasLigaDb'
import { actualizarEdicion, actualizarLiga, crearEdicion, crearLiga, eliminarLiga } from '@/lib/ligas/ligasDeClub'
import { actualizarClubLiga, crearClubLiga, eliminarClubLiga, nombreClubLiga } from '@/lib/ligas/clubesLiga'
import { validarClubLiga } from '@/lib/ligas/clubesLigaValidacion'
import { validarPabellonExterno } from '@/lib/ligas/pabellonesLiga'
import { validarParticipanteExterno } from '@/lib/ligas/participantesLiga'
import { validarNombreLiga, validarReglasLiga, type ErroresReglasLiga } from '@/lib/ligas/reglasLiga'
import { conflictosPartidoDeEstaTransaccion, notificarConflictosPartido } from '@/lib/partidos/conflictosPartido'

export type ResultadoLiga =
  | { ok: true }
  | { ok: false; error: string; errores?: ErroresReglasLiga & { nombre?: string; logo?: string } }

const ERROR_GENERICO = 'No se han podido guardar los cambios. Inténtalo de nuevo.'
const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Usuario con `gestionarDeportivo` (admin y director técnico), o el error que devolver. */
async function autorizar(): Promise<{ ok: true; usuarioId: string } | { ok: false; error: string }> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'Tu sesión ha caducado. Vuelve a iniciar sesión.' }
  const autorizado = await conTransaccion((client) => comprobarPermiso(client, 'gestionarDeportivo'), usuarioId)
  if (!autorizado) return { ok: false, error: 'No tienes permiso para gestionar las ligas.' }
  return { ok: true, usuarioId }
}

/** La liga aparece también en «Organizadores» de Temporadas. */
function revalidar() {
  revalidatePath('/admin/ligas')
  revalidatePath('/admin/temporadas', 'layout')
}

/** Logotipo del formulario validado y subido al bucket `club`, `null` si no hay archivo, o el error. */
async function subirLogo(formData: FormData): Promise<{ ok: true; url: string | null } | { ok: false; error: string }> {
  const archivo = formData.get('logo')
  if (!(archivo instanceof File) || archivo.size === 0) return { ok: true, url: null }
  const procesada = await procesarImagenClub(archivo, 'liga')
  if (!procesada.ok) return { ok: false, error: procesada.error }
  const url = await subirImagenClub(procesada.imagen, 'liga')
  if (!url) return { ok: false, error: 'No se ha podido subir el logotipo. Inténtalo de nuevo.' }
  return { ok: true, url }
}

/**
 * Alta (`id` = null) o edición de una liga: nombre y logotipo. Mismo orden
 * que los patrocinadores: permiso → validar → subir el logotipo → escribir
 * (ya confirmado, borrar el anterior); si la escritura falla, se borra el
 * recién subido. El logotipo es obligatorio al crear; al editar, sin archivo
 * nuevo se conserva.
 */
export async function guardarLiga(id: string | null, formData: FormData): Promise<ResultadoLiga> {
  const autorizacion = await autorizar()
  if (!autorizacion.ok) return autorizacion
  if (id !== null && !RE_UUID.test(id)) return { ok: false, error: 'La liga ya no existe. Recarga la página.' }

  const nombre = validarNombreLiga(formData.get('nombre'))
  const sinLogo = id === null && !(formData.get('logo') instanceof File && (formData.get('logo') as File).size > 0)
  if (!nombre.ok || sinLogo) {
    return {
      ok: false,
      error: 'Revisa los campos marcados.',
      errores: { ...(nombre.ok ? {} : { nombre: nombre.error }), ...(sinLogo ? { logo: 'El logotipo es obligatorio.' } : {}) },
    }
  }

  const logo = await subirLogo(formData)
  if (!logo.ok) return { ok: false, error: logo.error, errores: { logo: logo.error } }

  let resultado: { ok: true; logoAnterior: string | null } | { ok: false; error: string }
  try {
    resultado = await conTransaccion(async (client) => {
      if (id === null) {
        const alta = await crearLiga(client, nombre.nombre, logo.url as string)
        return alta.ok ? { ok: true as const, logoAnterior: null } : alta
      }
      return actualizarLiga(client, id, nombre.nombre, logo.url)
    }, autorizacion.usuarioId)
  } catch {
    resultado = { ok: false, error: ERROR_GENERICO }
  }

  if (!resultado.ok) {
    await borrarImagenesClub([logo.url])
    return resultado
  }
  await borrarImagenesClub([resultado.logoAnterior])
  revalidar()
  return { ok: true }
}

/** Alta de la edición de una liga en una temporada, con sus reglas. */
export async function guardarEdicionLiga(
  ligaId: string,
  temporadaId: string,
  reglasEntrada: unknown
): Promise<ResultadoLiga> {
  const autorizacion = await autorizar()
  if (!autorizacion.ok) return autorizacion
  if (!RE_UUID.test(ligaId) || !RE_UUID.test(temporadaId)) return { ok: false, error: 'La liga o la temporada ya no existen. Recarga la página.' }

  const reglas = validarReglasLiga(reglasEntrada)
  if (!reglas.ok) return { ok: false, error: 'Revisa los campos marcados.', errores: reglas.errores }

  try {
    const resultado = await conTransaccion((client) => crearEdicion(client, ligaId, temporadaId, reglas.reglas), autorizacion.usuarioId)
    if (!resultado.ok) return resultado
  } catch {
    return { ok: false, error: ERROR_GENERICO }
  }
  revalidar()
  return { ok: true }
}

/** Cambia las reglas de una edición existente. */
export async function actualizarEdicionLiga(edicionId: string, reglasEntrada: unknown): Promise<ResultadoLiga> {
  const autorizacion = await autorizar()
  if (!autorizacion.ok) return autorizacion
  if (!RE_UUID.test(edicionId)) return { ok: false, error: 'La edición ya no existe. Recarga la página.' }

  const reglas = validarReglasLiga(reglasEntrada)
  if (!reglas.ok) return { ok: false, error: 'Revisa los campos marcados.', errores: reglas.errores }

  try {
    const resultado = await conTransaccion((client) => actualizarEdicion(client, edicionId, reglas.reglas), autorizacion.usuarioId)
    if (!resultado.ok) return resultado
  } catch {
    return { ok: false, error: ERROR_GENERICO }
  }
  revalidar()
  return { ok: true }
}

// ── Participantes y pabellones de una edición (feature #829) ──

export type ResultadoEdicionLiga = { ok: true } | { ok: false; error: string; errores?: Record<string, string> }

/** Ejecuta una escritura de la edición con permiso, id válido y transacción; revalida al terminar. */
async function escribirEnEdicion(
  ids: string[],
  escribir: (client: PoolClient) => Promise<{ ok: true } | { ok: false; error: string }>
): Promise<ResultadoEdicionLiga> {
  const autorizacion = await autorizar()
  if (!autorizacion.ok) return autorizacion
  if (!ids.every((id) => RE_UUID.test(id))) return { ok: false, error: 'La edición ya no existe. Recarga la página.' }
  try {
    const resultado = await conTransaccion(escribir, autorizacion.usuarioId)
    if (!resultado.ok) return resultado
  } catch {
    return { ok: false, error: ERROR_GENERICO }
  }
  revalidar()
  return { ok: true }
}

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

// ── Jornadas de una edición (feature #830) ──

export type EntradaJornadaLiga = {
  ligaPabellonId: string
  equipoIds: string[]
  fecha: string
  horaInicio: string
  duracionMin: number
  partidosPorEquipo: number
}

type JornadaValidada = { ligaPabellonId: string; equipoIds: string[]; datos: DatosJornada }

/** Forma y valores de lo que llega del cliente (nunca se fía de él). */
function validarEntradaJornada(entrada: unknown): { ok: true; jornada: JornadaValidada } | { ok: false; error: string } {
  const e = (entrada ?? {}) as Partial<Record<keyof EntradaJornadaLiga, unknown>>
  const datos = validarDatosJornada({
    fecha: e.fecha,
    horaInicio: e.horaInicio,
    duracionMin: e.duracionMin,
    partidosPorEquipo: e.partidosPorEquipo,
  })
  if (!datos.ok) return datos
  if (typeof e.ligaPabellonId !== 'string' || !RE_UUID.test(e.ligaPabellonId)) return { ok: false, error: 'Elige un pabellón de la liga.' }
  if (!Array.isArray(e.equipoIds) || !e.equipoIds.every((id) => typeof id === 'string' && RE_UUID.test(id))) {
    return { ok: false, error: 'Elige los equipos de la jornada.' }
  }
  return { ok: true, jornada: { ligaPabellonId: e.ligaPabellonId, equipoIds: e.equipoIds as string[], datos: datos.datos } }
}

function esPartidoPropuesto(valor: unknown): valor is PartidoPropuesto {
  const p = valor as Partial<PartidoPropuesto> | null
  return (
    !!p &&
    typeof p.localId === 'string' &&
    RE_UUID.test(p.localId) &&
    typeof p.visitanteId === 'string' &&
    RE_UUID.test(p.visitanteId) &&
    Number.isInteger(p.franja) &&
    (p.cancha === 1 || p.cancha === 2)
  )
}

export type ResultadoProponerJornada =
  | { ok: true; partidos: PartidoPropuesto[]; faltan: { equipoId: string; faltan: number }[]; semilla: number }
  | { ok: false; error: string }

/** Propuesta de enfrentamientos, sin guardar nada. Otra propuesta = otra semilla (si no se indica, una al azar). */
export async function proponerJornadaLiga(edicionId: string, entrada: unknown, semilla?: number): Promise<ResultadoProponerJornada> {
  const autorizacion = await autorizar()
  if (!autorizacion.ok) return autorizacion
  if (!RE_UUID.test(edicionId)) return { ok: false, error: 'La edición ya no existe. Recarga la página.' }
  const validada = validarEntradaJornada(entrada)
  if (!validada.ok) return validada
  const usada = Number.isInteger(semilla) ? (semilla as number) : Math.floor(Math.random() * 2 ** 31)
  try {
    const resultado = await conTransaccion(
      (client) =>
        proponerJornada(client, edicionId, {
          ligaPabellonId: validada.jornada.ligaPabellonId,
          equipoIds: validada.jornada.equipoIds,
          partidosPorEquipo: validada.jornada.datos.partidosPorEquipo,
          semilla: usada,
        }),
      autorizacion.usuarioId
    )
    if (!resultado.ok) return { ok: false, error: resultado.error }
    return { ok: true, partidos: resultado.partidos, faltan: resultado.faltan, semilla: usada }
  } catch {
    return { ok: false, error: ERROR_GENERICO }
  }
}

export type ResultadoConfirmarJornada =
  | { ok: true; avisos: AvisoConflicto[] }
  | { ok: false; error: string; errores?: string[] }

/** Guarda la jornada propuesta (con los cambios hechos a mano), validada de nuevo en el servidor. */
export async function confirmarJornadaLiga(edicionId: string, entrada: unknown, partidos: unknown): Promise<ResultadoConfirmarJornada> {
  const autorizacion = await autorizar()
  if (!autorizacion.ok) return autorizacion
  if (!RE_UUID.test(edicionId)) return { ok: false, error: 'La edición ya no existe. Recarga la página.' }
  const validada = validarEntradaJornada(entrada)
  if (!validada.ok) return validada
  if (!Array.isArray(partidos) || !partidos.every(esPartidoPropuesto)) return { ok: false, error: 'Los partidos de la jornada no son válidos.' }
  try {
    const resultado = await conTransaccion(async (client) => {
      const guardada = await confirmarJornada(client, edicionId, { ...validada.jornada, partidos: partidos as PartidoPropuesto[] })
      if (!guardada.ok) return { guardada, conflictos: null }
      return { guardada, conflictos: await conflictosPartidoDeEstaTransaccion(client) }
    }, autorizacion.usuarioId)
    if (!resultado.guardada.ok) return resultado.guardada
    notificarConflictosPartido(resultado.conflictos)
    revalidatePath(`/admin/ligas`, 'layout')
    revalidatePath('/admin/cuadrante')
    revalidatePath('/admin/partidos')
    return { ok: true, avisos: resultado.guardada.avisos }
  } catch {
    return { ok: false, error: ERROR_GENERICO }
  }
}

export async function eliminarJornadaLiga(jornadaId: string): Promise<ResultadoEdicionLiga> {
  const resultado = await escribirEnEdicion([jornadaId], (client) => eliminarJornada(client, jornadaId))
  if (resultado.ok) {
    revalidatePath('/admin/cuadrante')
    revalidatePath('/admin/partidos')
  }
  return resultado
}

// ── Clasificación (feature #832) ──

/**
 * Fija a mano el orden de los equipos que siguen empatados en la
 * clasificación (de primero a último). Se aplica mientras persista ese mismo
 * empate; el servidor comprueba que sigue siéndolo.
 */
export async function fijarSorteoLiga(edicionId: string, orden: unknown): Promise<ResultadoEdicionLiga> {
  if (!Array.isArray(orden) || !orden.every((id) => typeof id === 'string')) return { ok: false, error: 'El orden del sorteo no es válido.' }
  return escribirEnEdicion([edicionId, ...(orden as string[])], (client) => fijarSorteo(client, edicionId, orden))
}

// ── Clubs de la liga y borrado (feature #851) ──

export type ResultadoClubLiga = { ok: true } | { ok: false; error: string; errores?: Record<string, string> }

/** Escudo del formulario validado y subido al bucket `club`, `null` si no hay archivo, o el error. */
async function subirEscudoClub(formData: FormData): Promise<{ ok: true; url: string | null } | { ok: false; error: string }> {
  const archivo = formData.get('escudo')
  if (!(archivo instanceof File) || archivo.size === 0) return { ok: true, url: null }
  const procesada = await procesarImagenClub(archivo, 'escudo')
  if (!procesada.ok) return { ok: false, error: procesada.error }
  const url = await subirImagenClub(procesada.imagen, 'escudo')
  if (!url) return { ok: false, error: 'No se ha podido subir el escudo. Inténtalo de nuevo.' }
  return { ok: true, url }
}

/**
 * Alta (`clubId` = null) o edición de un club de la liga: nombre, escudo y
 * contacto (opcionales). Mismo orden que la liga: permiso → validar → subir el
 * escudo → escribir (ya confirmado, borrar el anterior).
 */
export async function guardarClubLiga(edicionId: string, clubId: number | null, formData: FormData): Promise<ResultadoClubLiga> {
  const autorizacion = await autorizar()
  if (!autorizacion.ok) return autorizacion
  if (!RE_UUID.test(edicionId) || (clubId !== null && !Number.isInteger(clubId))) return { ok: false, error: 'La edición ya no existe. Recarga la página.' }
  const validacion = validarClubLiga({
    nombre: formData.get('nombre'),
    contactoPersona: formData.get('contactoPersona'),
    contactoEmail: formData.get('contactoEmail'),
    contactoNotas: formData.get('contactoNotas'),
  })
  if (!validacion.ok) return { ok: false, error: 'Revisa los campos marcados.', errores: validacion.errores as Record<string, string> }
  const escudo = await subirEscudoClub(formData)
  if (!escudo.ok) return { ok: false, error: escudo.error, errores: { escudo: escudo.error } }

  let resultado: { ok: true; escudoAnterior: string | null } | { ok: false; error: string }
  try {
    resultado = await conTransaccion(async (client) => {
      if (clubId === null) {
        const alta = await crearClubLiga(client, edicionId, validacion.club, escudo.url)
        return alta.ok ? { ok: true as const, escudoAnterior: null } : alta
      }
      return actualizarClubLiga(client, edicionId, clubId, validacion.club, escudo.url)
    }, autorizacion.usuarioId)
  } catch {
    resultado = { ok: false, error: ERROR_GENERICO }
  }
  if (!resultado.ok) {
    await borrarImagenesClub([escudo.url])
    return resultado
  }
  await borrarImagenesClub([resultado.escudoAnterior])
  revalidar()
  return { ok: true }
}

/** Borra un club sin equipos en la liga (y su escudo). */
export async function eliminarClubDeLiga(edicionId: string, clubId: number): Promise<ResultadoEdicionLiga> {
  const autorizacion = await autorizar()
  if (!autorizacion.ok) return autorizacion
  if (!RE_UUID.test(edicionId) || !Number.isInteger(clubId)) return { ok: false, error: 'El club ya no existe. Recarga la página.' }
  try {
    const resultado = await conTransaccion((client) => eliminarClubLiga(client, edicionId, clubId), autorizacion.usuarioId)
    if (!resultado.ok) return resultado
    await borrarImagenesClub([resultado.escudoUrl])
  } catch {
    return { ok: false, error: ERROR_GENERICO }
  }
  revalidar()
  return { ok: true }
}

/** Borra un partido pendiente de una jornada. */
export async function eliminarPartidoDeLiga(partidoId: string): Promise<ResultadoEdicionLiga> {
  const resultado = await escribirEnEdicion([partidoId], (client) => eliminarPartidoLiga(client, partidoId))
  if (resultado.ok) revalidatePath('/admin/partidos')
  return resultado
}

/** Borra una liga sin resultados confirmados, con todo lo suyo (y sus imágenes). */
export async function eliminarLigaDeClub(ligaId: string): Promise<ResultadoEdicionLiga> {
  const autorizacion = await autorizar()
  if (!autorizacion.ok) return autorizacion
  if (!RE_UUID.test(ligaId)) return { ok: false, error: 'La liga ya no existe. Recarga la página.' }
  try {
    const resultado = await conTransaccion((client) => eliminarLiga(client, ligaId), autorizacion.usuarioId)
    if (!resultado.ok) return resultado
    await borrarImagenesClub(resultado.imagenes)
  } catch {
    return { ok: false, error: ERROR_GENERICO }
  }
  revalidar()
  return { ok: true }
}
