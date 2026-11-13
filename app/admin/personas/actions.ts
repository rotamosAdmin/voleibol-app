'use server'

import { refresh } from 'next/cache'
import { accionConPermiso, accionConSesion, opcionesAccion } from '@/lib/actions/accion'
import { comprobarPermisoSobrePersonas } from '@/lib/auth/permisos'
import { obtenerDatosExportablesPersona } from '@/lib/compliance/exportarDatosPersona'
import { fechaHoyEnZonaClub } from '@/lib/zonaHoraria'
import { interpretarFechaNacimiento, type FechaNacimiento } from '@/lib/fechaNacimiento'
import { validarNombrePersona } from '@/lib/personas/nombrePersona'
import { validarEmailOpcional } from '@/lib/validacionEmail'
import { solicitarCambioEmail } from '@/lib/auth/cambioEmail'
import { obtenerZonaClub, zonaClubDe } from '@/lib/club'
import { ERROR_NO_ADMIN, type ResultadoPersonas, esLaPersonaActual } from './personasComun'
import { datosSeguros, ErrorDeNegocio, errorDeAccion } from '@/lib/actions/erroresBD'

/**
 * Sustituye a `actualizarNombreEntrenador`/`actualizarNombreDeportista`/
 * `actualizarNombreFamilia` (issue #276): las tres eran idénticas salvo el
 * nombre — no hace falta una función por rol. Amplía además a `telefono`
 * (issue #276), a `dni`/`emailContacto`/`direccion` (issue #280, migración
 * `add-datos-ampliados-personas`) y a `email` — el de login de `usuarios`
 * (issue #297: antes de la #280 era el único email editable desde aquí; la
 * #280 añadió `personas.email` como contacto opcional pero dejó sin forma
 * de editar el de login, que es el que de verdad hace falta poder cambiar).
 * `emailContacto` puede quedar vacío, y desde la issue #502 también el
 * `email` de login. Feature #144: el nombre llega en tres partes y el
 * nombre de usuario ya no se edita — al cambiar el nombre o los apellidos
 * lo recalcula la base de datos (trigger `recalcular_username_nominal`).
 *
 * Feature #579: se identifica por `personas.id`, porque un deportista menor
 * de 14 no tiene cuenta. Sin `email` (persona sin cuenta) no se
 * toca `usuarios`. `fechaNacimiento` ("2012" o "01/07/2012", vacío = sin
 * fecha) solo lo envía la ficha de deportista; sin él, la fecha no cambia.
 * Con él va `mayorDe14SinFecha` (feature #622): sin fecha, el admin declara
 * que ya ha cumplido 14; con fecha se descarta (manda la fecha).
 *
 * Feature #1084: un email de login nuevo no se aplica aquí — desde una sesión
 * de administración abierta bastaría para quedarse con cualquier cuenta. Se
 * pide el cambio (`solicitarCambioEmail`): lo aprueba el correo de quien lo
 * pide y lo confirma la dirección nueva; si se ha pedido, `emailPendiente`
 * es el correo pedido. Vaciarlo sí se aplica al momento: no da acceso a nadie.
 */
export type ResultadoActualizarDatosPersona = { ok: true; emailPendiente?: string } | { ok: false; error: string }

export async function actualizarDatosPersona(
  personaId: string,
  datos: {
    nombre: string
    primerApellido: string
    segundoApellido: string
    email?: string
    telefono: string
    dni: string
    emailContacto: string
    direccion: string
    fechaNacimiento?: string
    mayorDe14SinFecha?: boolean
  }
): Promise<ResultadoActualizarDatosPersona> {
  const validacionNombre = validarNombrePersona(datos)
  if (validacionNombre.error !== null) return { ok: false, error: validacionNombre.error }
  const nombre = validacionNombre.nombre
  const validacionEmailContacto = validarEmailOpcional(datos.emailContacto)
  if (!validacionEmailContacto.ok) return { ok: false, error: validacionEmailContacto.error }
  const validacionEmailLogin = datos.email === undefined ? null : validarEmailOpcional(datos.email)
  if (validacionEmailLogin && !validacionEmailLogin.ok) return { ok: false, error: validacionEmailLogin.error }

  type CambioPedido = { solicitanteId: string; usuarioId: string; email: string }
  type Guardado = { ok: true; cambioEmail: CambioPedido | null } | { ok: false; error: string }
  const resultado = await accionConPermiso<Guardado>(
    (client) => comprobarPermisoSobrePersonas(client, [personaId]),
    async (client, solicitanteId) => {
      // La zona del club se lee ya con sesión y permiso: sin sesión no se toca la base (techdebt #895).
      let fecha: FechaNacimiento | null = null
      if (datos.fechaNacimiento !== undefined) {
        const interpretada = interpretarFechaNacimiento(datos.fechaNacimiento, fechaHoyEnZonaClub(await zonaClubDe(client)).fechaISO)
        if (interpretada.error) return { ok: false, error: interpretada.error }
        fecha = interpretada.fecha
      }

      await client.query(
        `update personas set nombre_pila = $1, primer_apellido = $2, segundo_apellido = $3,
                telefono = $4, email = $5, direccion = $6
          where id = $7`,
        [
          nombre.nombrePila,
          nombre.primerApellido,
          nombre.segundoApellido,
          datos.telefono.trim() || null,
          validacionEmailContacto.email,
          datos.direccion.trim() || null,
          personaId,
        ]
      )
      // Feature #582: el DNI vive en `datos_federativos_persona` (1:1, sin
      // fila hasta la primera edición).
      await client.query(
        `insert into datos_federativos_persona (persona_id, dni) values ($1, $2)
         on conflict (persona_id) do update set dni = excluded.dni`,
        [personaId, datos.dni.trim() || null]
      )
      if (datos.fechaNacimiento !== undefined) {
        await client.query(
          `update personas set fecha_nacimiento = $1, fecha_nacimiento_solo_anio = $2, mayor_de_14_sin_fecha = $3
            where id = $4`,
          [fecha?.fechaISO ?? null, fecha?.soloAnio ?? false, !fecha && datos.mayorDe14SinFecha === true, personaId]
        )
      }
      let cambioEmail: CambioPedido | null = null
      if (validacionEmailLogin?.ok) {
        const { rows } = await client.query<{ id: string; email: string | null }>(
          'select id, email from usuarios_completos where persona_id = $1',
          [personaId]
        )
        const cuenta = rows[0]
        const nuevo = validacionEmailLogin.email
        if (cuenta && !nuevo) {
          await client.query('update usuarios set email = null where id = $1', [cuenta.id])
        } else if (cuenta && nuevo && nuevo.toLowerCase() !== (cuenta.email ?? '').toLowerCase()) {
          // Quien gestiona personas ya ve los emails de las cuentas del club:
          // aquí avisarle de uno repetido no descubre nada (techdebt #1039).
          const { rows: enUso } = await client.query('select 1 from usuarios_completos where lower(email) = lower($1) and id <> $2', [
            nuevo,
            cuenta.id,
          ])
          if (enUso.length > 0) throw new ErrorDeNegocio('Ya existe otra cuenta con ese email. Elige uno distinto.')
          cambioEmail = { solicitanteId, usuarioId: cuenta.id, email: nuevo }
        }
      }
      return { ok: true, cambioEmail }
    },
    opcionesAccion('No se ha podido guardar', { errorSinPermiso: ERROR_NO_ADMIN })
  )
  if (!resultado.ok) return resultado
  refresh()
  const cambio = resultado.cambioEmail
  if (!cambio) return { ok: true }

  const sinCorreo = 'Los demás datos se han guardado, pero el email de login no'
  try {
    const solicitud = await solicitarCambioEmail(cambio.solicitanteId, cambio.usuarioId, cambio.email)
    if (!solicitud.ok) return { ok: false, error: `${sinCorreo}: ${solicitud.error}` }
  } catch (error) {
    console.error('actualizarDatosPersona:', datosSeguros(error))
    return { ok: false, error: `${sinCorreo}: no se ha podido enviar el enlace para aprobar el cambio. Inténtalo de nuevo.` }
  }
  return { ok: true, emailPendiente: cambio.email }
}

/**
 * DNI completo de una persona, solo para el modal de edición (feature #581):
 * en el resto de la app llega enmascarado (`enmascararDni`, lib/dni.ts), así
 * que el completo no viaja al navegador hasta que alguien abre "Editar".
 * Cada lectura queda auditada (`registrar_lectura_dni`, feature #584).
 */
export async function obtenerDniPersona(
  personaId: string
): Promise<{ ok: true; dni: string | null } | { ok: false; error: string }> {
  return accionConPermiso<{ ok: true; dni: string | null }>(
    (client) => comprobarPermisoSobrePersonas(client, [personaId]),
    async (client) => {
      const { rows } = await client.query<{ dni: string | null }>(
        'select dni from datos_federativos_persona where persona_id = $1',
        [personaId]
      )
      const dni = rows[0]?.dni ?? null
      // Feature #584: cada vez que alguien ve el DNI completo queda en
      // `auditoria_datos_personales` (sin el valor visto).
      if (dni) await client.query('select registrar_lectura_dni($1)', [personaId])
      return { ok: true, dni }
    },
    opcionesAccion('No se ha podido leer el DNI', { errorSinPermiso: ERROR_NO_ADMIN })
  )
}

/** Sustituye a `alternarActivoEntrenador`/`alternarActivoDeportista`/`alternarActivoFamilia` (issue #276). */
export async function alternarActivoPersona(id: string, activo: boolean): Promise<ResultadoPersonas> {
  // A quién afecta se averigua en la propia transacción: la comprobación va dentro.
  const resultado = await accionConSesion<ResultadoPersonas>(async (client) => {
    const { rows } = await client.query<{ persona_id: string; fecha_baja: string | null }>(
      'select u.persona_id, p.fecha_baja from usuarios u join personas p on p.id = u.persona_id where u.id = $1',
      [id]
    )
    if (!(await comprobarPermisoSobrePersonas(client, rows.map((fila) => fila.persona_id)))) return { ok: false, error: ERROR_NO_ADMIN }
    // Feature #585: de baja, la cuenta solo se reactiva con la persona.
    if (activo && rows[0]?.fecha_baja) {
      return { ok: false, error: 'Esta persona está de baja: reactívala desde su ficha.' }
    }

    await client.query('update usuarios set activo = $1 where id = $2', [activo, id])
    return { ok: true }
  }, opcionesAccion('No se ha podido actualizar'))
  if (resultado.ok) refresh()
  return resultado
}

/**
 * Activa/desactiva una unidad familiar completa (issue #303): a diferencia
 * de `alternarActivoPersona`, una familia puede tener varios tutores (cada
 * uno con su propio `usuarios.id`), así que no hay un único id de usuario
 * que alternar — se actualiza `familias.activo` y, en cascada, el `activo`
 * de todos los tutores vinculados, en la misma transacción.
 */
export async function alternarActivoFamilia(familiaId: string, activo: boolean): Promise<ResultadoPersonas> {
  // Los tutores se averiguan en la propia transacción: la comprobación va dentro.
  const resultado = await accionConSesion<ResultadoPersonas>(async (client) => {
    const { rows } = await client.query<{ persona_id: string }>(
      'select persona_id from familia_tutores where familia_id = $1',
      [familiaId]
    )
    if (!(await comprobarPermisoSobrePersonas(client, rows.map((fila) => fila.persona_id)))) return { ok: false, error: ERROR_NO_ADMIN }

    await client.query('update familias set activo = $1 where id = $2', [activo, familiaId])
    await client.query(
      `update usuarios set activo = $1
         from familia_tutores ft
        where ft.persona_id = usuarios.persona_id and ft.familia_id = $2`,
      [activo, familiaId]
    )
    return { ok: true }
  }, opcionesAccion('No se ha podido actualizar'))
  if (resultado.ok) refresh()
  return resultado
}

/** Sustituye a `enviarEnlaceRestablecerContrasena{Entrenador,Deportista,Familia}` (issue #276). */
/**
 * Baja lógica de una persona (feature #585, compliance/09): `fecha_baja` =
 * hoy, sin cuenta activa y fuera de los equipos en los que seguía de alta.
 * Sus datos se quedan como histórico; la fecha arranca los plazos de
 * conservación que aplica la purga. Una persona sin cuenta (menor de 14)
 * también puede darse de baja.
 */
export async function darDeBajaPersona(personaId: string): Promise<ResultadoPersonas> {
  return accionConPermiso<ResultadoPersonas>(
    (client) => comprobarPermisoSobrePersonas(client, [personaId]),
    async (client) => {
      if (await esLaPersonaActual(client, personaId)) return { ok: false, error: 'No puedes darte de baja a ti mismo.' }
      const hoy = fechaHoyEnZonaClub(await zonaClubDe(client)).fechaISO

      const { rowCount } = await client.query(
        'update personas set fecha_baja = $1 where id = $2 and fecha_baja is null',
        [hoy, personaId]
      )
      if (!rowCount) return { ok: false, error: 'Esta persona ya está de baja.' }
      await client.query('update usuarios set activo = false where persona_id = $1', [personaId])
      await client.query(
        'update equipo_deportistas set fecha_baja = greatest(fecha_alta, $1::date) where persona_id = $2 and fecha_baja is null',
        [hoy, personaId]
      )
      return { ok: true }
    },
    opcionesAccion('No se ha podido dar de baja', { errorSinPermiso: ERROR_NO_ADMIN })
  )
}

/**
 * Deshace la baja lógica (feature #585): vuelve a activar la cuenta, si la
 * tiene. Los equipos no se recuperan solos: se le da de alta de nuevo desde
 * el equipo. Una persona suprimida no se puede reactivar.
 */
export async function reactivarPersona(personaId: string): Promise<ResultadoPersonas> {
  return accionConPermiso<ResultadoPersonas>(
    (client) => comprobarPermisoSobrePersonas(client, [personaId]),
    async (client) => {
      const { rowCount } = await client.query(
        'update personas set fecha_baja = null where id = $1 and fecha_baja is not null and suprimida_en is null',
        [personaId]
      )
      if (!rowCount) return { ok: false, error: 'Esta persona no está de baja.' }
      await client.query('update usuarios set activo = true where persona_id = $1', [personaId])
      return { ok: true }
    },
    opcionesAccion('No se ha podido reactivar', { errorSinPermiso: ERROR_NO_ADMIN })
  )
}

/**
 * Supresión (derecho de supresión con bloqueo, feature #585): irreversible,
 * solo el admin (`suprimirPersonas`). Todo el trabajo lo hace la función SQL
 * `suprimir_persona()`, que vuelve a comprobar el permiso y las reglas
 * (no un admin, no el único tutor de una familia con hijos en activo) y
 * devuelve su motivo como error.
 */
export async function suprimirPersona(personaId: string): Promise<ResultadoPersonas> {
  // Un P0001 (RAISE EXCEPTION de suprimir_persona()) trae ya el mensaje para el usuario y el envoltorio lo deja pasar.
  return accionConPermiso<ResultadoPersonas>(
    'suprimirPersonas',
    async (client) => {
      await client.query('select suprimir_persona($1)', [personaId])
      return { ok: true }
    },
    opcionesAccion('No se ha podido suprimir', { errorSinPermiso: ERROR_NO_ADMIN })
  )
}

/**
 * Copia en JSON de los datos de una persona (derechos de acceso y
 * portabilidad, feature #585). Cada exportación queda en la auditoría
 * (`registrar_exportacion_datos`, operación EXPORTAR).
 */
export async function exportarDatosPersona(
  personaId: string
): Promise<{ ok: true; nombreArchivo: string; contenido: string } | { ok: false; error: string }> {
  const resultado = await accionConPermiso<
    { ok: true; datos: NonNullable<Awaited<ReturnType<typeof obtenerDatosExportablesPersona>>> } | { ok: false; error: string }
  >(
    (client) => comprobarPermisoSobrePersonas(client, [personaId]),
    async (client) => {
      const exportables = await obtenerDatosExportablesPersona(client, personaId)
      if (!exportables) return { ok: false, error: ERROR_NO_ADMIN }
      await client.query('select registrar_exportacion_datos($1)', [personaId])
      return { ok: true, datos: exportables }
    },
    opcionesAccion('No se han podido exportar los datos', { errorSinPermiso: ERROR_NO_ADMIN })
  )
  if (!resultado.ok) return resultado

  try {
    const fecha = fechaHoyEnZonaClub(await obtenerZonaClub()).fechaISO
    return {
      ok: true,
      nombreArchivo: `datos-personales-${personaId}-${fecha}.json`,
      contenido: JSON.stringify(resultado.datos, null, 2),
    }
  } catch (error) {
    return errorDeAccion(error, 'No se han podido exportar los datos')
  }
}
