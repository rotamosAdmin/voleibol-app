/**
 * Lógica del instalador de club (feature #786, análisis #777), sin consola:
 * la usa `npm run club:instalar` (scripts/club/instalar.ts) y la prueban los
 * tests contra la base local.
 *
 * Sobre una base ya migrada y recién creada (`esquema:club`), deja el club
 * listo para entrar: datos del club y del responsable del tratamiento
 * (#575) en la fila genérica de `clubes` (#784), su política de privacidad
 * publicada como versión 1 de `textos_legales` y el primer administrador
 * con contraseña temporal. Hoy no hay otra forma de entrar en una base
 * vacía: todas las altas se hacen desde la app con alguien ya logueado.
 */
import { readdirSync } from 'node:fs'
import path from 'node:path'
import type { PoolClient } from 'pg'
import { crearUsuario, existeCuentaConEmail, insertarPersona } from '@/lib/auth/altaUsuario'
import {
  leerPlantillaPoliticaPrivacidad,
  rellenarPlantillaPoliticaPrivacidad,
  type DatosPoliticaPrivacidad,
} from '@/lib/compliance/plantillaPoliticaPrivacidad'
import { validarIdentidadClub } from '@/lib/identidadClub'
import { esEmailValido, validarEmailOpcional } from '@/lib/validacionEmail'
import { fechaHoyEnZonaClub, ZONA_HORARIA_POR_DEFECTO } from '@/lib/zonaHoraria'
import { validarNombrePersona, type NombrePersona } from '@/lib/personas/nombrePersona'

export type DatosInstalacion = {
  club: DatosPoliticaPrivacidad & { nombreCorto: string }
  admin: NombrePersona & { email: string | null }
}

export type CampoInstalacion =
  | 'nombre'
  | 'nombreCorto'
  | 'razonSocial'
  | 'cif'
  | 'domicilio'
  | 'emailProteccionDatos'
  | 'dpdContacto'
  | 'adminNombre'
  | 'adminPrimerApellido'
  | 'adminSegundoApellido'
  | 'adminEmail'

export type EntradaInstalacion = Partial<Record<CampoInstalacion, string>>

/** Etiqueta de cada campo, en el orden en que se piden. */
export const ETIQUETA_CAMPO_INSTALACION: Record<CampoInstalacion, string> = {
  nombre: 'Nombre oficial del club',
  nombreCorto: 'Nombre corto',
  razonSocial: 'Razón social (responsable del tratamiento)',
  cif: 'CIF',
  domicilio: 'Domicilio',
  emailProteccionDatos: 'Email de protección de datos',
  dpdContacto: 'Delegado de protección de datos (opcional)',
  adminNombre: 'Nombre del administrador',
  adminPrimerApellido: 'Primer apellido',
  adminSegundoApellido: 'Segundo apellido (opcional)',
  adminEmail: 'Email del administrador (opcional)',
}

const LONGITUD_MAXIMA = { razonSocial: 200, domicilio: 300, dpdContacto: 300 }

function texto(valor: string | undefined): string | null {
  const limpio = (valor ?? '').trim().replace(/\s+/g, ' ')
  return limpio === '' ? null : limpio
}

export type ResultadoValidacionInstalacion =
  | { ok: true; datos: DatosInstalacion }
  | { ok: false; errores: Partial<Record<CampoInstalacion, string>> }

/**
 * Valida y normaliza los datos del instalador con las mismas reglas que la
 * app: nombre, nombre corto y CIF como en Ajustes › Identidad
 * (`validarIdentidadClub`), el administrador como en las altas
 * (`validarNombrePersona`, `validarEmailOpcional`).
 */
export function validarDatosInstalacion(entrada: EntradaInstalacion): ResultadoValidacionInstalacion {
  const errores: Partial<Record<CampoInstalacion, string>> = {}

  // Sin fecha de constitución en el instalador: `hoyISO` no llega a usarse.
  const hoyISO = fechaHoyEnZonaClub(ZONA_HORARIA_POR_DEFECTO).fechaISO
  const identidad = validarIdentidadClub({ nombre: entrada.nombre, nombreCorto: entrada.nombreCorto, cif: entrada.cif }, hoyISO)
  if (!identidad.ok) {
    for (const campo of ['nombre', 'nombreCorto', 'cif'] as const) {
      if (identidad.errores[campo]) errores[campo] = identidad.errores[campo]
    }
  }
  const cif = identidad.ok ? identidad.datos.cif : null
  if (!cif && !errores.cif) errores.cif = 'Este campo es obligatorio.'

  const razonSocial = texto(entrada.razonSocial)
  const domicilio = texto(entrada.domicilio)
  const dpdContacto = texto(entrada.dpdContacto)
  for (const [campo, valor, obligatorio] of [
    ['razonSocial', razonSocial, true],
    ['domicilio', domicilio, true],
    ['dpdContacto', dpdContacto, false],
  ] as const) {
    if (valor === null) {
      if (obligatorio) errores[campo] = 'Este campo es obligatorio.'
    } else if (valor.length > LONGITUD_MAXIMA[campo]) {
      errores[campo] = `Máximo ${LONGITUD_MAXIMA[campo]} caracteres.`
    }
  }

  const emailProteccionDatos = texto(entrada.emailProteccionDatos)?.toLowerCase() ?? null
  if (emailProteccionDatos === null) errores.emailProteccionDatos = 'Este campo es obligatorio.'
  else if (!esEmailValido(emailProteccionDatos)) errores.emailProteccionDatos = 'Email no válido.'

  const nombreAdmin = validarNombrePersona({
    nombre: entrada.adminNombre,
    primerApellido: entrada.adminPrimerApellido,
    segundoApellido: entrada.adminSegundoApellido,
  })
  if (nombreAdmin.error !== null) {
    if (!texto(entrada.adminNombre)) errores.adminNombre = nombreAdmin.error
    else errores.adminPrimerApellido = nombreAdmin.error
  }

  const validacionEmailAdmin = validarEmailOpcional(entrada.adminEmail)
  if (!validacionEmailAdmin.ok) errores.adminEmail = 'Email no válido.'
  const emailAdmin = validacionEmailAdmin.ok ? (validacionEmailAdmin.email?.toLowerCase() ?? null) : null

  if (Object.keys(errores).length > 0 || !identidad.ok || nombreAdmin.nombre === null) {
    return { ok: false, errores }
  }
  return {
    ok: true,
    datos: {
      club: {
        nombre: identidad.datos.nombre,
        nombreCorto: identidad.datos.nombreCorto,
        razonSocial: razonSocial!,
        cif: cif!,
        domicilio: domicilio!,
        emailProteccionDatos: emailProteccionDatos!,
        dpdContacto,
      },
      admin: { ...nombreAdmin.nombre, email: emailAdmin },
    },
  }
}

/** Migraciones de `migrations/` que la base no tiene en `pgmigrations`. */
export async function migracionesPendientes(
  client: PoolClient,
  dirMigraciones = path.join(process.cwd(), 'migrations'),
): Promise<string[] | null> {
  const { rows: tabla } = await client.query(`select to_regclass('public.pgmigrations') is not null as existe`)
  if (!tabla[0].existe) return null
  const { rows } = await client.query<{ name: string }>('select name from pgmigrations')
  const aplicadas = new Set(rows.map((r) => r.name))
  return readdirSync(dirMigraciones)
    .filter((f) => f.endsWith('.sql'))
    .map((f) => f.slice(0, -'.sql'.length))
    .filter((nombre) => !aplicadas.has(nombre))
    .sort()
}

/**
 * Motivos por los que el club no se puede instalar (vacío si se puede). Se
 * niega a tocar un club en uso: ya con administrador o con política
 * publicada (inmutable — la versión 1 no se puede publicar dos veces).
 */
export async function comprobarPrecondiciones(client: PoolClient): Promise<string[]> {
  const pendientes = await migracionesPendientes(client)
  if (pendientes === null) return ['La base no tiene el esquema: primero npm run esquema:club -- <club>.']

  const problemas: string[] = []
  if (pendientes.length > 0) {
    problemas.push(
      `Hay ${pendientes.length} migraciones pendientes (${pendientes.slice(0, 3).join(', ')}` +
        `${pendientes.length > 3 ? ', …' : ''}): primero npm run migrate:club -- <club>.`,
    )
  }
  const { rows } = await client.query<{ clubes: number; admins: number; politicas: number }>(
    `select (select count(*)::int from clubes) as clubes,
            (select count(*)::int from persona_roles where rol = 'admin') as admins,
            (select count(*)::int from textos_legales where tipo = 'privacidad') as politicas`,
  )
  const { clubes, admins, politicas } = rows[0]
  if (clubes !== 1) problemas.push(`La base tiene ${clubes} filas en clubes; se esperaba exactamente 1 (el club genérico).`)
  if (admins > 0) problemas.push(`El club ya tiene ${admins === 1 ? 'un administrador' : `${admins} administradores`}: no se sobrescribe un club en uso.`)
  if (politicas > 0) problemas.push('El club ya tiene una política de privacidad publicada: no se sobrescribe un club en uso.')
  return problemas
}

/** Política de privacidad (versión 1) tal como se publicará. */
export function politicaPrivacidad(datos: DatosInstalacion): string {
  return rellenarPlantillaPoliticaPrivacidad(leerPlantillaPoliticaPrivacidad(), datos.club)
}

export type ResultadoInstalacion = { username: string; contrasenaTemporal: string }

/**
 * Instala el club en la transacción de `client` (la abre y la cierra quien
 * llama: si algo falla, no queda nada a medias). Vuelve a comprobar las
 * precondiciones dentro de ella.
 */
export async function instalarClub(client: PoolClient, datos: DatosInstalacion): Promise<ResultadoInstalacion> {
  // El instalador es el camino de sistema: la contraseña del primer admin va a
  // `credenciales_usuario` con `fijar_contrasena_usuario()` (techdebt #1041).
  await client.query(`select set_config('app.contexto', 'sistema', true)`)
  const problemas = await comprobarPrecondiciones(client)
  if (problemas.length > 0) throw new Error(problemas.join('\n'))
  if (await existeCuentaConEmail(client, datos.admin.email)) {
    throw new Error(`Ya existe una cuenta con el email ${datos.admin.email}.`)
  }

  const { club } = datos
  await client.query(
    `update clubes
        set nombre = $1, nombre_corto = $2, razon_social = $3, cif = $4,
            domicilio = $5, email_proteccion_datos = $6, dpd_contacto = $7
      where id = club_unico_id()`,
    [club.nombre, club.nombreCorto, club.razonSocial, club.cif, club.domicilio, club.emailProteccionDatos, club.dpdContacto],
  )
  await client.query(`insert into textos_legales (tipo, version, contenido) values ('privacidad', 1, $1)`, [
    politicaPrivacidad(datos),
  ])

  const personaId = await insertarPersona(client, datos.admin)
  const usuario = await crearUsuario(client, personaId, datos.admin.email, { contrasenaTemporal: true })
  await client.query(`insert into persona_roles (persona_id, rol, club_id) values ($1, 'admin', club_unico_id())`, [
    personaId,
  ])
  return { username: usuario.username, contrasenaTemporal: usuario.contrasenaTemporal! }
}
