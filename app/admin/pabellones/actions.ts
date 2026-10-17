'use server'

import type { PoolClient } from 'pg'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { comprobarPermiso } from '@/lib/auth/permisos'
import { mensajeErrorBorrado } from '@/lib/erroresSupabase'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { nombreDia } from '@/lib/diasSemana'
import { obtenerPabellonesDelProveedor } from '@/lib/competiciones/proveedores/construirAdaptador'
import type { PabellonExternoDTO } from '@/lib/competiciones/proveedores/CompetitionProvider'
import { contextoDeTemporada, enlaceSiFaltanDatos } from '@/lib/competiciones/contextoOrganizador'
import { borrarImagenesClub, procesarImagenClub, subirImagenClub } from '@/lib/imagenesClub'
import { validarBalonesAGuardar, type BalonesAGuardar, type TipoBalonId } from '@/lib/pabellones/tiposBalon'
import { esTipoPabellon, validarDescripcionPabellon, validarNombrePabellon, type TipoPabellon } from '@/lib/pabellones/tipos'

export type ResultadoPabellones = { ok: true } | { ok: false; error: string }
/** `enlace` (feature #751): temporada activa en la que completar los datos del club del proveedor, si faltan. */
export type ResultadoPabellonesExternos =
  | { ok: true; pabellones: PabellonExternoDTO[] }
  | { ok: false; error: string; enlace?: string }
/** Proveedor de competiciones activo tipo "federacion" (FMVB/RFEVB) — issue #509, selector "Importar de federación". */
export type ProveedorFederacionOpcion = { id: string; code: string; nombre: string }

const ERROR_SEDE_PARTIDOS_SIN_DIRECCION = 'Un pabellón sede de partidos necesita dirección — escríbela o impórtala desde un proveedor de competiciones.'

type CanchaNueva = { nombre: string; balones: BalonesAGuardar }
type ClienteBd = PoolClient

/** Guarda la cantidad esperada de cada tipo: `null` borra la fila (sin configurar); no toca los tipos no enviados. */
async function guardarBalones(client: ClienteBd, canchaId: string, balones: Array<[TipoBalonId, number | null]>) {
  for (const [tipo, cantidad] of balones) {
    if (cantidad === null) {
      await client.query('delete from canchas_balones where cancha_id = $1 and tipo_balon = $2', [canchaId, tipo])
    } else {
      await client.query(
        `insert into canchas_balones (cancha_id, tipo_balon, cantidad) values ($1, $2, $3)
         on conflict (cancha_id, tipo_balon) do update set cantidad = excluded.cantidad`,
        [canchaId, tipo, cantidad]
      )
    }
  }
}

type FilaAfectado = {
  equipo_id: string
  equipo_nombre: string
  cancha_id: string
  cancha_nombre: string
  origen: 'planificado' | 'puntual'
  dia_semana: number | null
  hora_inicio: string | null
  sesion_id: string | null
  fecha_hora: string | null
}

const ERROR_NO_ADMIN = 'Solo un administrador puede hacer esto.'

// Snapshot de texto en el momento del cierre (issue #258): el admin necesita
// una foto de a quién avisar ya mismo, no una lista que se recalcule sola si
// el horario cambia mientras el cierre sigue abierto.
function construirResumenAfectados(filas: FilaAfectado[]): string {
  if (filas.length === 0) return 'No hay equipos con entrenamientos futuros en este recurso.'

  const equipos = [...new Set(filas.map((f) => f.equipo_nombre))]
  const lineas = filas.map((f) =>
    f.origen === 'planificado'
      ? `- ${f.equipo_nombre} — ${nombreDia(f.dia_semana!)} ${f.hora_inicio!.slice(0, 5)} (${f.cancha_nombre}, horario planificado)`
      : `- ${f.equipo_nombre} — ${new Date(f.fecha_hora!).toLocaleString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })} (${f.cancha_nombre}, entrenamiento puntual)`
  )

  return `Equipos afectados (${equipos.length}): ${equipos.join(', ')}.\n${lineas.join('\n')}`
}

/** `id` (feature #843): el del pabellón creado, para subirle la imagen elegida en el alta. */
export type ResultadoCrearPabellon = { ok: true; id: string } | { ok: false; error: string }

/**
 * Feature #843: `tipo` y `descripcion` van al final y son opcionales, así
 * que quien no los pasa crea un 'pabellon' sin descripción, como siempre.
 */
export async function crearPabellon(
  nombre: string,
  direccion: string,
  canchas: CanchaNueva[],
  sedePartidos: boolean = false,
  proveedorDireccionId: string | null = null,
  pabellonExternoId: string | null = null,
  tipo: TipoPabellon = 'pabellon',
  descripcion: string | null = null
): Promise<ResultadoCrearPabellon> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  const nombreValido = validarNombrePabellon(nombre)
  if (!nombreValido.ok) return nombreValido
  const direccionLimpia = direccion.trim() || null
  if (sedePartidos && !direccionLimpia) return { ok: false, error: ERROR_SEDE_PARTIDOS_SIN_DIRECCION }
  if (!esTipoPabellon(tipo)) return { ok: false, error: 'El tipo de instalación no es válido.' }
  const descripcionValida = validarDescripcionPabellon(descripcion)
  if (!descripcionValida.ok) return descripcionValida
  const canchasValidas: Array<{ nombre: string; balones: Array<[TipoBalonId, number | null]> }> = []
  for (const cancha of canchas) {
    const balonesValidos = validarBalonesAGuardar(cancha.balones)
    if (!balonesValidos.ok) return balonesValidos
    canchasValidas.push({ nombre: cancha.nombre, balones: balonesValidos.valor })
  }

  try {
    const pabellonId = await conTransaccion(async (client) => {
      if (!(await comprobarPermiso(client, 'gestionarClub'))) return null

      const { rows: pabellonCreado } = await client.query<{ id: string }>(
        `insert into pabellones (nombre, direccion, club_id, sede_partidos, proveedor_direccion_id, pabellon_externo_id, tipo, descripcion)
         values ($1, $2, club_unico_id(), $3, $4, $5, $6, $7) returning id`,
        [nombreValido.valor, direccionLimpia, sedePartidos, proveedorDireccionId, pabellonExternoId, tipo, descripcionValida.valor]
      )
      const pabellonId = pabellonCreado[0].id

      for (const cancha of canchasValidas) {
        const { rows } = await client.query<{ id: string }>(
          'insert into canchas (pabellon_id, nombre) values ($1, $2) returning id',
          [pabellonId, cancha.nombre]
        )
        await guardarBalones(client, rows[0].id, cancha.balones)
      }
      return pabellonId
    }, usuarioId)

    if (!pabellonId) return { ok: false, error: ERROR_NO_ADMIN }
    return { ok: true, id: pabellonId }
  } catch (error) {
    return { ok: false, error: 'No se ha podido crear el pabellón: ' + (error as Error).message }
  }
}

export async function actualizarPabellon(
  id: string,
  nombre: string,
  direccion: string,
  sedePartidos: boolean = false,
  proveedorDireccionId: string | null = null,
  pabellonExternoId: string | null = null,
  tipo: TipoPabellon = 'pabellon',
  descripcion: string | null = null
): Promise<ResultadoPabellones> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  const nombreValido = validarNombrePabellon(nombre)
  if (!nombreValido.ok) return nombreValido
  const direccionLimpia = direccion.trim() || null
  if (sedePartidos && !direccionLimpia) return { ok: false, error: ERROR_SEDE_PARTIDOS_SIN_DIRECCION }
  if (!esTipoPabellon(tipo)) return { ok: false, error: 'El tipo de instalación no es válido.' }
  const descripcionValida = validarDescripcionPabellon(descripcion)
  if (!descripcionValida.ok) return descripcionValida

  try {
    const esAdmin = await conTransaccion(async (client) => {
      if (!(await comprobarPermiso(client, 'gestionarClub'))) return false

      await client.query(
        `update pabellones
            set nombre = $1, direccion = $2, sede_partidos = $3, proveedor_direccion_id = $4, pabellon_externo_id = $5,
                tipo = $6, descripcion = $7
          where id = $8`,
        [nombreValido.valor, direccionLimpia, sedePartidos, proveedorDireccionId, pabellonExternoId, tipo, descripcionValida.valor, id]
      )
      return true
    }, usuarioId)

    if (!esAdmin) return { ok: false, error: ERROR_NO_ADMIN }
    return { ok: true }
  } catch (error) {
    return { ok: false, error: 'No se ha podido guardar: ' + (error as Error).message }
  }
}

/**
 * Feature #843: pone, cambia o quita (`formData` sin archivo) la imagen de un
 * pabellón. Mismo orden que el escudo de un club de liga: permiso → validar
 * y subir al bucket `club` → escribir la URL → borrar la imagen anterior
 * (solo con la escritura ya confirmada).
 */
export async function cambiarImagenPabellon(id: string, formData: FormData): Promise<ResultadoPabellones> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  const archivo = formData.get('imagen')
  let nuevaUrl: string | null = null
  if (archivo instanceof File && archivo.size > 0) {
    const procesada = await procesarImagenClub(archivo, 'pabellon')
    if (!procesada.ok) return { ok: false, error: procesada.error }
    nuevaUrl = await subirImagenClub(procesada.imagen, 'pabellon')
    if (!nuevaUrl) return { ok: false, error: 'No se ha podido subir la imagen. Inténtalo de nuevo.' }
  }

  try {
    const anterior = await conTransaccion(async (client): Promise<{ url: string | null } | null> => {
      if (!(await comprobarPermiso(client, 'gestionarClub'))) return null
      const { rows } = await client.query<{ imagen_url: string | null }>('select imagen_url from pabellones where id = $1', [id])
      if (rows.length === 0) throw new Error('El pabellón ya no existe.')
      await client.query('update pabellones set imagen_url = $1 where id = $2', [nuevaUrl, id])
      return { url: rows[0].imagen_url }
    }, usuarioId)

    if (!anterior) {
      await borrarImagenesClub([nuevaUrl])
      return { ok: false, error: ERROR_NO_ADMIN }
    }
    await borrarImagenesClub([anterior.url])
    return { ok: true }
  } catch (error) {
    await borrarImagenesClub([nuevaUrl])
    return { ok: false, error: 'No se ha podido guardar la imagen: ' + (error as Error).message }
  }
}

/**
 * Pabellones del club en un proveedor de competiciones activo (issue #509)
 * — la lista que ofrece "Buscar en federación" al marcar un pabellón como
 * sede de partidos. Solo tiene sentido para proveedores de tipo
 * `federacion` (FMVB/RFEVB); `manual`/`csv` devuelven una lista vacía desde
 * `obtenerPabellonesDelProveedor`, no un error. Feature #751: el id del club
 * es el de la temporada activa (Pabellones no pertenece a ninguna).
 */
export async function obtenerPabellonesExternos(proveedorId: string): Promise<ResultadoPabellonesExternos> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    return await conTransaccion(async (client): Promise<ResultadoPabellonesExternos> => {
      if (!(await comprobarPermiso(client, 'gestionarClub'))) return { ok: false, error: ERROR_NO_ADMIN }

      const { rows } = await client.query<{ code: string; adaptador: string }>(
        'select code, adaptador from proveedores_competicion where id = $1 and activo = true',
        [proveedorId]
      )
      const proveedor = rows[0]
      if (!proveedor) return { ok: false, error: 'Proveedor no encontrado o inactivo.' }

      const contexto = await contextoDeTemporada(client, null, proveedorId)
      if (!contexto) return { ok: false, error: 'No hay ninguna temporada activa de la que tomar los datos del club en el proveedor.' }

      try {
        const pabellones = await obtenerPabellonesDelProveedor(proveedor.code, contexto)
        return { ok: true, pabellones }
      } catch (error) {
        const enlace = enlaceSiFaltanDatos(proveedor.adaptador, contexto)
        const mensaje = 'No se han podido obtener los pabellones del proveedor: ' + (error as Error).message
        return { ok: false, error: mensaje, ...(enlace && { enlace }) }
      }
    }, usuarioId)
  } catch (error) {
    return { ok: false, error: 'No se han podido obtener los pabellones del proveedor: ' + (error as Error).message }
  }
}

export async function borrarPabellon(id: string, nombre: string): Promise<ResultadoPabellones> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const borrado = await conTransaccion(async (client): Promise<{ imagenUrl: string | null } | null> => {
      if (!(await comprobarPermiso(client, 'gestionarClub'))) return null

      const { rows } = await client.query<{ imagen_url: string | null }>('delete from pabellones where id = $1 returning imagen_url', [id])
      return { imagenUrl: rows[0]?.imagen_url ?? null }
    }, usuarioId)

    if (!borrado) return { ok: false, error: ERROR_NO_ADMIN }
    await borrarImagenesClub([borrado.imagenUrl])
    return { ok: true }
  } catch (error) {
    return { ok: false, error: mensajeErrorBorrado(error as { code?: string; message: string }, nombre) }
  }
}

/**
 * Solo el inventario de balones de una cancha (feature #604): lo que el
 * responsable de material puede editar en Pabellones (`gestionarBalones`).
 * Nombre, cierres y borrado siguen con `gestionarClub` (`actualizarCancha`).
 */
export async function actualizarBalonesCancha(id: string, balones: BalonesAGuardar): Promise<ResultadoPabellones> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }
  const balonesValidos = validarBalonesAGuardar(balones)
  if (!balonesValidos.ok) return balonesValidos

  try {
    const puedeEditar = await conTransaccion(async (client) => {
      if (!(await comprobarPermiso(client, 'gestionarBalones'))) return false

      await guardarBalones(client, id, balonesValidos.valor)
      return true
    }, usuarioId)

    if (!puedeEditar) return { ok: false, error: 'No tienes permiso para editar los balones.' }
    return { ok: true }
  } catch (error) {
    return { ok: false, error: 'Error al guardar: ' + (error as Error).message }
  }
}

export async function actualizarCancha(
  id: string,
  nombre: string,
  balones: BalonesAGuardar
): Promise<ResultadoPabellones> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }
  const balonesValidos = validarBalonesAGuardar(balones)
  if (!balonesValidos.ok) return balonesValidos

  try {
    const esAdmin = await conTransaccion(async (client) => {
      if (!(await comprobarPermiso(client, 'gestionarClub'))) return false

      await client.query('update canchas set nombre = $1 where id = $2', [nombre.trim(), id])
      await guardarBalones(client, id, balonesValidos.valor)
      return true
    }, usuarioId)

    if (!esAdmin) return { ok: false, error: ERROR_NO_ADMIN }
    return { ok: true }
  } catch (error) {
    return { ok: false, error: 'Error al guardar: ' + (error as Error).message }
  }
}

export async function borrarCancha(id: string, nombre: string): Promise<ResultadoPabellones> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const esAdmin = await conTransaccion(async (client) => {
      if (!(await comprobarPermiso(client, 'gestionarClub'))) return false

      await client.query('delete from canchas where id = $1', [id])
      return true
    }, usuarioId)

    if (!esAdmin) return { ok: false, error: ERROR_NO_ADMIN }
    return { ok: true }
  } catch (error) {
    return { ok: false, error: mensajeErrorBorrado(error as { code?: string; message: string }, nombre) }
  }
}

export async function crearCancha(
  pabellonId: string,
  nombre: string,
  balones: BalonesAGuardar
): Promise<ResultadoPabellones> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }
  const balonesValidos = validarBalonesAGuardar(balones)
  if (!balonesValidos.ok) return balonesValidos

  try {
    const esAdmin = await conTransaccion(async (client) => {
      if (!(await comprobarPermiso(client, 'gestionarClub'))) return false

      const { rows } = await client.query<{ id: string }>(
        'insert into canchas (pabellon_id, nombre) values ($1, $2) returning id',
        [pabellonId, nombre.trim()]
      )
      await guardarBalones(client, rows[0].id, balonesValidos.valor)
      return true
    }, usuarioId)

    if (!esAdmin) return { ok: false, error: ERROR_NO_ADMIN }
    return { ok: true }
  } catch (error) {
    return { ok: false, error: 'No se ha podido añadir: ' + (error as Error).message }
  }
}

export async function cerrarPabellon(id: string, motivo: string, fechaFin: string | null): Promise<ResultadoPabellones> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const esAdmin = await conTransaccion(async (client) => {
      if (!(await comprobarPermiso(client, 'gestionarClub'))) return false

      const { rows: afectados } = await client.query<FilaAfectado>(
        `select equipo_id, equipo_nombre, cancha_id, cancha_nombre, origen, dia_semana, hora_inicio, sesion_id, fecha_hora
         from equipos_sesiones_afectados_por_cierre($1, null)`,
        [id]
      )

      await client.query(
        'update pabellones set disponible = false, cierre_fecha_fin = $1, cerrado_en = now(), cerrado_por = $2 where id = $3',
        [fechaFin, usuarioId, id]
      )

      await client.query(
        `insert into incidencias (tipo, descripcion, pabellon_id, reportado_por)
         values ('cierre_recurso', $1, $2, $3)`,
        [`${motivo}\n\n${construirResumenAfectados(afectados)}`, id, usuarioId]
      )

      return true
    }, usuarioId)

    if (!esAdmin) return { ok: false, error: ERROR_NO_ADMIN }
    return { ok: true }
  } catch (error) {
    return { ok: false, error: 'No se ha podido cerrar el pabellón: ' + (error as Error).message }
  }
}

export async function reabrirPabellon(id: string): Promise<ResultadoPabellones> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const esAdmin = await conTransaccion(async (client) => {
      if (!(await comprobarPermiso(client, 'gestionarClub'))) return false

      await client.query(
        'update pabellones set disponible = true, cierre_fecha_fin = null, cerrado_en = null, cerrado_por = null where id = $1',
        [id]
      )
      return true
    }, usuarioId)

    if (!esAdmin) return { ok: false, error: ERROR_NO_ADMIN }
    return { ok: true }
  } catch (error) {
    return { ok: false, error: 'No se ha podido reabrir: ' + (error as Error).message }
  }
}

export async function cerrarCancha(id: string, motivo: string, fechaFin: string | null): Promise<ResultadoPabellones> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const esAdmin = await conTransaccion(async (client) => {
      if (!(await comprobarPermiso(client, 'gestionarClub'))) return false

      const { rows: canchaRows } = await client.query<{ pabellon_id: string }>(
        'select pabellon_id from canchas where id = $1',
        [id]
      )
      const pabellonId = canchaRows[0]?.pabellon_id
      if (!pabellonId) throw new Error('Cancha no encontrada')

      const { rows: afectados } = await client.query<FilaAfectado>(
        `select equipo_id, equipo_nombre, cancha_id, cancha_nombre, origen, dia_semana, hora_inicio, sesion_id, fecha_hora
         from equipos_sesiones_afectados_por_cierre(null, $1)`,
        [id]
      )

      await client.query(
        'update canchas set disponible = false, cierre_fecha_fin = $1, cerrado_en = now(), cerrado_por = $2 where id = $3',
        [fechaFin, usuarioId, id]
      )

      // La incidencia general exige pabellon_id (incidencia_tiene_ubicacion):
      // cancha_id sola no basta, igual que ya exige el selector del
      // formulario de incidencia general (docs/ARCHITECTURE.md, IncidentForm).
      await client.query(
        `insert into incidencias (tipo, descripcion, pabellon_id, cancha_id, reportado_por)
         values ('cierre_recurso', $1, $2, $3, $4)`,
        [`${motivo}\n\n${construirResumenAfectados(afectados)}`, pabellonId, id, usuarioId]
      )

      return true
    }, usuarioId)

    if (!esAdmin) return { ok: false, error: ERROR_NO_ADMIN }
    return { ok: true }
  } catch (error) {
    return { ok: false, error: 'No se ha podido cerrar la cancha: ' + (error as Error).message }
  }
}

export async function reabrirCancha(id: string): Promise<ResultadoPabellones> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const esAdmin = await conTransaccion(async (client) => {
      if (!(await comprobarPermiso(client, 'gestionarClub'))) return false

      await client.query(
        'update canchas set disponible = true, cierre_fecha_fin = null, cerrado_en = null, cerrado_por = null where id = $1',
        [id]
      )
      return true
    }, usuarioId)

    if (!esAdmin) return { ok: false, error: ERROR_NO_ADMIN }
    return { ok: true }
  } catch (error) {
    return { ok: false, error: 'No se ha podido reabrir: ' + (error as Error).message }
  }
}
