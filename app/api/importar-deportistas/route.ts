import { NextResponse } from 'next/server'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { comprobarPermiso } from '@/lib/auth/permisos'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { enviarInvitacion } from '@/lib/auth/invitacion'
import { leerCSV } from '@/lib/csv'
import { CAPITANIAS } from '@/lib/capitaniaEquipo'
import { darDeAltaEnEquipo } from '@/lib/db/equipoDeportistas'
import { ERROR_DUPLICADO, insertarDeportista, validarAltaDeportista } from '@/lib/deportista/altaDeportista'
import { nombreCompleto } from '@/lib/personas/nombrePersona'
import {
  cargarPersonasDelClub,
  claveNombre,
  describirPersonaNombreParecido,
  nombresParecidos,
  personasNombreParecido,
} from '@/lib/personas/posiblesDuplicados'
import {
  COLUMNAS_IMPORTAR_DEPORTISTAS,
  COLUMNAS_OPCIONALES_IMPORTAR_DEPORTISTAS,
  interpretarFilaDeportista,
  type ColumnaImportarDeportistas,
} from '@/lib/deportista/importarDeportistas'
import { obtenerZonaClub } from '@/lib/club'
import { fechaHoyEnZonaClub } from '@/lib/zonaHoraria'
import { datosSeguros, traducirErrorBD } from '@/lib/actions/erroresBD'

type EquipoFila = { id: string; nombre: string; temporada_cerrada: boolean; temporada_nombre: string }
type ResultadoFila = { fila: number; estado: 'ok' | 'aviso' | 'error'; mensaje: string; contrasena?: string }

// Alta masiva de deportistas por CSV (feature #637), mismo patrón que
// POST /api/importar-horarios: cabecera por nombre de columna, una
// transacción por fila (los errores de una fila no impiden importar las
// demás, y una fila con error no deja datos a medias) y un resultado por
// fila para poder corregir el archivo y volver a subirlo.
//
// Exige `gestionarPersonas` (alta de deportistas, igual que /api/deportistas)
// y `gestionarDeportivo` (alta en equipo, igual que la ficha del equipo) —
// decisión de alcance de la feature: en la práctica, solo administración.
export async function POST(peticion: Request) {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) {
    return NextResponse.json({ error: 'No autenticado' }, { status: 401 })
  }
  const hoy = fechaHoyEnZonaClub(await obtenerZonaClub()).fechaISO

  const datosIniciales = await conTransaccion(async (client) => {
    const autorizado =
      (await comprobarPermiso(client, 'gestionarPersonas')) && (await comprobarPermiso(client, 'gestionarDeportivo'))
    if (!autorizado) return { autorizado: false as const }

    const { rows: equipos } = await client.query<EquipoFila>(
      `select e.id, e.nombre, t.cerrada as temporada_cerrada, t.nombre as temporada_nombre
         from equipos e
         join temporadas t on t.id = e.temporada_id`
    )
    return { autorizado: true as const, equipos, personasDelClub: await cargarPersonasDelClub(client) }
  }, usuarioId)

  if (!datosIniciales.autorizado) {
    return NextResponse.json({ error: 'No tienes permiso para importar deportistas' }, { status: 403 })
  }
  const { equipos, personasDelClub } = datosIniciales

  const { contenidoCSV } = await peticion.json()
  if (!contenidoCSV) {
    return NextResponse.json({ error: 'No se ha recibido ningún archivo' }, { status: 400 })
  }

  const filas = leerCSV(contenidoCSV)
  if (filas.length < 2) {
    return NextResponse.json({ error: 'El archivo está vacío o no tiene filas de datos' }, { status: 400 })
  }

  const cabecera = filas[0].map((c) => c.trim().toLowerCase())
  const indices = COLUMNAS_IMPORTAR_DEPORTISTAS.map((c) => cabecera.indexOf(c))
  if (COLUMNAS_IMPORTAR_DEPORTISTAS.some((c, i) => indices[i] === -1 && !COLUMNAS_OPCIONALES_IMPORTAR_DEPORTISTAS.includes(c))) {
    return NextResponse.json({
      error: `La cabecera del CSV debe tener exactamente estas columnas: ${COLUMNAS_IMPORTAR_DEPORTISTAS.join(', ')}`,
    }, { status: 400 })
  }

  const buscarEquipo = (nombre: string) =>
    equipos.find((e) => e.nombre.trim().toLowerCase() === nombre.trim().toLowerCase())

  const resultados: ResultadoFila[] = []
  const filasDatos = filas.slice(1)
  // Bugfix #668: nombres ya dados de alta por filas anteriores de este archivo.
  const altasDelArchivo: { clave: string; fila: number }[] = []

  for (let idx = 0; idx < filasDatos.length; idx++) {
    const numeroFila = idx + 2 // +2: la fila 1 es la cabecera, y es 1-indexado para el usuario
    const cols = filasDatos[idx]
    const valor = (columna: ColumnaImportarDeportistas) =>
      // Una columna opcional que no viene en la cabecera (índice -1) se lee vacía.
      (cols[indices[COLUMNAS_IMPORTAR_DEPORTISTAS.indexOf(columna)]] ?? '').trim()
    const error = (mensaje: string) => resultados.push({ fila: numeroFila, estado: 'error', mensaje })

    const lectura = interpretarFilaDeportista(valor)
    if (lectura.error !== null) {
      error(lectura.error)
      continue
    }
    const fila = lectura.fila

    const validacion = validarAltaDeportista(fila, hoy)
    if (validacion.error !== null) {
      error(validacion.error)
      continue
    }
    const alta = validacion.datos

    // Bugfix #668: una persona con el nombre y apellidos iguales o casi
    // iguales (de cualquier rol, o de una fila anterior) parece la misma —
    // p. ej. una entrenadora que también juega, aunque una de las dos fichas
    // tenga una errata —, y el CSV no puede preguntar: se da de alta a mano,
    // desde "Nuevo deportista", que deja añadirle el rol o crearla igualmente.
    const clave = claveNombre(nombreCompleto(alta.nombre))
    const filaAnterior = altasDelArchivo.find((a) => nombresParecidos(a.clave, clave))
    if (filaAnterior) {
      error(`"${nombreCompleto(alta.nombre)}" es igual o casi igual que la fila ${filaAnterior.fila} de este archivo. Si son dos personas distintas, da de alta la segunda a mano desde "Nuevo deportista".`)
      continue
    }
    const parecidas = personasNombreParecido(personasDelClub, alta.nombre)
    if (parecidas.length > 0) {
      error(
        `Ya existe ${parecidas.map(describirPersonaNombreParecido).join('; ')}, con un nombre igual o casi igual. Si es la misma persona, añádele el rol de deportista desde "Nuevo deportista"; si es otra, dala de alta allí.`
      )
      continue
    }

    const equipo = fila.equipo ? buscarEquipo(fila.equipo) : null
    if (fila.equipo && !equipo) {
      error(`No existe ningún equipo llamado "${fila.equipo}".`)
      continue
    }
    // Issue #361 ("histórico inmutable"): mismo criterio que la importación de horarios.
    if (equipo?.temporada_cerrada) {
      error(`La temporada "${equipo.temporada_nombre}" de "${equipo.nombre}" está cerrada.`)
      continue
    }

    let insertado: Awaited<ReturnType<typeof insertarDeportista>>
    try {
      insertado = await conTransaccion(async (client) => {
        const resultado = await insertarDeportista(client, alta)
        if (resultado.error === null && equipo) {
          // Feature #640: con el cargo ya ocupado (antes o por una fila
          // anterior de este mismo CSV), la fila da error — en el CSV no se
          // transfiere — y la transacción deshace también el alta de la persona.
          await darDeAltaEnEquipo(client, resultado.personaId, equipo.id, fila.dorsal, fila.posiciones, fila.capitania)
        }
        return resultado
      }, usuarioId)
    } catch (errorInsercion) {
      console.error('Error al guardar la fila importada:', datosSeguros(errorInsercion))
      const pgError = errorInsercion as { code?: string }
      error(pgError.code === '23505' ? ERROR_DUPLICADO : traducirErrorBD(errorInsercion, 'No se ha podido guardar. Inténtalo de nuevo.'))
      continue
    }

    if (insertado.error !== null) {
      error(insertado.error)
      continue
    }

    const nombre = nombreCompleto(alta.nombre)
    altasDelArchivo.push({ clave, fila: numeroFila })
    const descripcion = [
      nombre,
      equipo
        ? `${equipo.nombre}${fila.dorsal !== null ? ` · dorsal ${fila.dorsal}` : ''}${
            fila.capitania ? ` · ${CAPITANIAS.find((c) => c.valor === fila.capitania)!.etiqueta.toLowerCase()}` : ''
          }`
        : 'sin equipo',
      insertado.username ? `usuario ${insertado.username}` : 'sin cuenta',
    ].join(' — ')

    // La invitación va fuera de la transacción, igual que en el alta
    // individual: si el envío falla, el deportista ya está creado, así que
    // la fila no es un error sino un aviso.
    if (insertado.requiereInvitacion && insertado.nuevoUsuarioId && alta.emailTrim) {
      try {
        await enviarInvitacion(insertado.nuevoUsuarioId, alta.emailTrim, nombre, 'deportista')
      } catch {
        resultados.push({ fila: numeroFila, estado: 'aviso', mensaje: `${descripcion}. No se ha podido enviar la invitación por email.` })
        continue
      }
    }

    // Cuenta sin email (feature #647): su contraseña temporal solo aparece en
    // este resultado — quien importa la ve una vez y la hace llegar por otro medio.
    resultados.push({
      fila: numeroFila,
      estado: 'ok',
      mensaje: descripcion,
      ...(insertado.contrasenaTemporal ? { contrasena: insertado.contrasenaTemporal } : {}),
    })
  }

  const okCount = resultados.filter((r) => r.estado === 'ok').length
  const avisoCount = resultados.filter((r) => r.estado === 'aviso').length
  const errorCount = resultados.filter((r) => r.estado === 'error').length

  return NextResponse.json({ total: resultados.length, ok: okCount, avisos: avisoCount, errores: errorCount, resultados })
}
