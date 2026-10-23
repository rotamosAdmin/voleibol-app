'use server'

import { refresh } from 'next/cache'
import { accionConPermiso } from '@/lib/actions/accion'
import { datosSeguros, traducirErrorBD } from '@/lib/actions/erroresBD'
import { mensajeErrorBorrado } from '@/lib/erroresSupabase'
import { obtenerPabellonesDelProveedor } from '@/lib/competiciones/proveedores/construirAdaptador'
import { contextoDeTemporada, enlaceSiFaltanDatos } from '@/lib/competiciones/contextoOrganizador'
import { borrarImagenesClub, procesarImagenClub, subirImagenClub } from '@/lib/imagenesClub'
import { validarBalonesAGuardar, type TipoBalonId } from '@/lib/pabellones/tiposBalon'
import { construirResumenAfectados, type FilaAfectado } from '@/lib/pabellones/resumenAfectados'
import { esTipoPabellon, validarDescripcionPabellon, validarNombrePabellon, type TipoPabellon } from '@/lib/pabellones/tipos'
import { zonaClubDe } from '@/lib/club'
import { altaIncidencia } from '@/lib/operaciones/altaIncidencia'
import { type CanchaNueva, ERROR_NO_ADMIN, type ResultadoPabellones, type ResultadoPabellonesExternos, guardarBalones } from './pabellonesComun'

const ERROR_SEDE_PARTIDOS_SIN_DIRECCION = 'Un pabellón sede de partidos necesita dirección — escríbela o impórtala desde un proveedor de competiciones.'
const ERROR_PROVEEDOR = 'No se han podido obtener los pabellones del proveedor. Inténtalo de nuevo.'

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

  const resultado = await accionConPermiso<ResultadoCrearPabellon>(
    'gestionarClub',
    async (client) => {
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
      return { ok: true, id: pabellonId }
    },
    { contexto: 'Error al crear el pabellón:', errorGenerico: 'No se ha podido crear el pabellón. Inténtalo de nuevo.', errorSinPermiso: ERROR_NO_ADMIN }
  )
  if (resultado.ok) refresh()
  return resultado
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
  const nombreValido = validarNombrePabellon(nombre)
  if (!nombreValido.ok) return nombreValido
  const direccionLimpia = direccion.trim() || null
  if (sedePartidos && !direccionLimpia) return { ok: false, error: ERROR_SEDE_PARTIDOS_SIN_DIRECCION }
  if (!esTipoPabellon(tipo)) return { ok: false, error: 'El tipo de instalación no es válido.' }
  const descripcionValida = validarDescripcionPabellon(descripcion)
  if (!descripcionValida.ok) return descripcionValida

  const resultado = await accionConPermiso<ResultadoPabellones>(
    'gestionarClub',
    async (client) => {
      await client.query(
        `update pabellones
            set nombre = $1, direccion = $2, sede_partidos = $3, proveedor_direccion_id = $4, pabellon_externo_id = $5,
                tipo = $6, descripcion = $7
          where id = $8`,
        [nombreValido.valor, direccionLimpia, sedePartidos, proveedorDireccionId, pabellonExternoId, tipo, descripcionValida.valor, id]
      )
      return { ok: true }
    },
    { contexto: 'Error al guardar el pabellón:', errorGenerico: 'No se ha podido guardar. Inténtalo de nuevo.', errorSinPermiso: ERROR_NO_ADMIN }
  )
  if (resultado.ok) refresh()
  return resultado
}

/**
 * Feature #843: pone, cambia o quita (`formData` sin archivo) la imagen de un
 * pabellón. Mismo orden que el escudo de un club de liga: permiso → validar
 * y subir al bucket `club` → escribir la URL → borrar la imagen anterior
 * (solo con la escritura ya confirmada).
 */
export async function cambiarImagenPabellon(id: string, formData: FormData): Promise<ResultadoPabellones> {
  const archivo = formData.get('imagen')
  let nuevaUrl: string | null = null
  if (archivo instanceof File && archivo.size > 0) {
    const procesada = await procesarImagenClub(archivo, 'pabellon')
    if (!procesada.ok) return { ok: false, error: procesada.error }
    nuevaUrl = await subirImagenClub(procesada.imagen, 'pabellon')
    if (!nuevaUrl) return { ok: false, error: 'No se ha podido subir la imagen. Inténtalo de nuevo.' }
  }

  const resultado = await accionConPermiso<{ ok: true; anterior: string | null } | { ok: false; error: string }>(
    'gestionarClub',
    async (client) => {
      const { rows } = await client.query<{ imagen_url: string | null }>('select imagen_url from pabellones where id = $1', [id])
      if (rows.length === 0) return { ok: false, error: 'El pabellón ya no existe.' }
      await client.query('update pabellones set imagen_url = $1 where id = $2', [nuevaUrl, id])
      return { ok: true, anterior: rows[0].imagen_url }
    },
    { contexto: 'Error al guardar la imagen del pabellón:', errorGenerico: 'No se ha podido guardar la imagen. Inténtalo de nuevo.', errorSinPermiso: ERROR_NO_ADMIN }
  )

  if (!resultado.ok) {
    await borrarImagenesClub([nuevaUrl])
    return resultado
  }
  await borrarImagenesClub([resultado.anterior])
  refresh()
  return { ok: true }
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
  return accionConPermiso<ResultadoPabellonesExternos>(
    'gestionarClub',
    async (client) => {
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
        console.error('Error al obtener los pabellones del proveedor:', datosSeguros(error))
        const enlace = enlaceSiFaltanDatos(proveedor.adaptador, contexto)
        return { ok: false, error: traducirErrorBD(error, ERROR_PROVEEDOR), ...(enlace && { enlace }) }
      }
    },
    { contexto: 'Error al obtener los pabellones del proveedor:', errorGenerico: ERROR_PROVEEDOR, errorSinPermiso: ERROR_NO_ADMIN }
  )
}

export async function borrarPabellon(id: string, nombre: string): Promise<ResultadoPabellones> {
  const resultado = await accionConPermiso<{ ok: true; imagenUrl: string | null } | { ok: false; error: string }>(
    'gestionarClub',
    async (client) => {
      const { rows } = await client.query<{ imagen_url: string | null }>('delete from pabellones where id = $1 returning imagen_url', [id])
      return { ok: true, imagenUrl: rows[0]?.imagen_url ?? null }
    },
    {
      contexto: 'Error al borrar el pabellón:',
      errorSinPermiso: ERROR_NO_ADMIN,
      traducirError: (error) => mensajeErrorBorrado(error as { code?: string; message: string }, nombre),
    }
  )
  if (!resultado.ok) return resultado
  await borrarImagenesClub([resultado.imagenUrl])
  refresh()
  return { ok: true }
}

export async function cerrarPabellon(id: string, motivo: string, fechaFin: string | null): Promise<ResultadoPabellones> {
  const resultado = await accionConPermiso<ResultadoPabellones>(
    'gestionarClub',
    async (client, usuarioId) => {
      const { rows: afectados } = await client.query<FilaAfectado>(
        `select equipo_id, equipo_nombre, cancha_id, cancha_nombre, origen, dia_semana, hora_inicio, sesion_id, fecha_hora
         from equipos_sesiones_afectados_por_cierre($1, null)`,
        [id]
      )

      await client.query(
        'update pabellones set disponible = false, cierre_fecha_fin = $1, cerrado_en = now(), cerrado_por = $2 where id = $3',
        [fechaFin, usuarioId, id]
      )

      await altaIncidencia(client, {
        tipo: 'cierre_recurso',
        descripcion: `${motivo}\n\n${construirResumenAfectados(afectados, await zonaClubDe(client))}`,
        reportadoPor: usuarioId,
        pabellonId: id,
      })
      return { ok: true }
    },
    { contexto: 'Error al cerrar el pabellón:', errorGenerico: 'No se ha podido cerrar el pabellón. Inténtalo de nuevo.', errorSinPermiso: ERROR_NO_ADMIN }
  )
  if (resultado.ok) refresh()
  return resultado
}

export async function reabrirPabellon(id: string): Promise<ResultadoPabellones> {
  const resultado = await accionConPermiso<ResultadoPabellones>(
    'gestionarClub',
    async (client) => {
      await client.query(
        'update pabellones set disponible = true, cierre_fecha_fin = null, cerrado_en = null, cerrado_por = null where id = $1',
        [id]
      )
      return { ok: true }
    },
    { contexto: 'Error al reabrir el pabellón:', errorGenerico: 'No se ha podido reabrir. Inténtalo de nuevo.', errorSinPermiso: ERROR_NO_ADMIN }
  )
  if (resultado.ok) refresh()
  return resultado
}
