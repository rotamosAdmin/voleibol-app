import type { PoolClient } from 'pg'
import { comprobarPermiso } from '@/lib/auth/permisos'

/**
 * Comprobaciones de acceso compartidas por las Server Actions que no son un
 * único permiso de rol (se pasan como `Autorizacion` a `accionConPermiso` /
 * `lecturaConPermiso`, lib/actions/accion.ts). No es un fichero `'use server'`.
 */

/** Cualquier persona con sesión: lo que haga la acción lo acota la propia consulta o su RLS. */
export async function cualquierSesion(): Promise<boolean> {
  return true
}

/** Entrenadores (en cualquier equipo) y el admin (`gestionarClub` es solo suyo). */
export async function esEntrenadorOAdmin(client: PoolClient): Promise<boolean> {
  return (await comprobarPermiso(client, 'accederEntrenador')) || (await comprobarPermiso(client, 'gestionarClub'))
}

/** Personas y deportivo a la vez: la ficha de un deportista es de Personas pero su equipo es deportivo. */
export async function puedeGestionarPersonasYDeportivo(client: PoolClient): Promise<boolean> {
  return (await comprobarPermiso(client, 'gestionarPersonas')) && (await comprobarPermiso(client, 'gestionarDeportivo'))
}

/** Quien puede enviar una solicitud: entrenadores y tutores. */
export async function esEntrenadorOTutor(client: PoolClient): Promise<boolean> {
  return (await comprobarPermiso(client, 'accederEntrenador')) || (await comprobarPermiso(client, 'accederFamilia'))
}

/**
 * Quien lleva un partido (o una sesión) ahora mismo —`responsableId`— debe
 * seguir teniendo el permiso de entrenador (techdebt #893); el admin siempre puede.
 */
export async function puedeLlevarPartido(
  client: PoolClient,
  esAdmin: boolean,
  responsableId: string | null,
  usuarioId: string
): Promise<boolean> {
  return esAdmin || (responsableId === usuarioId && (await comprobarPermiso(client, 'accederEntrenador')))
}
