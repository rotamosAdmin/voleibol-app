import { randomUUID } from 'node:crypto'
import { describe, it, expect } from 'vitest'
import { POST } from '@/app/api/importar-horarios/route'
import { peticionComo, peticionSinSesion } from '../setup/peticionComo'
import { admin, borrarUsuarioDePrueba, crearPerfilDePrueba } from '../setup/seedUsuarios'
import { borrarEquipoDePrueba, borrarPabellonDePrueba } from '../setup/limpiezaDatosPrueba'

// CSV mínimo, con cabecera válida y una fila que no puede llegar a
// insertarse (equipo inexistente) — suficiente para comprobar el control de
// acceso sin depender de datos reales.
const CSV_DE_PRUEBA =
  'equipo;dia_semana;hora_inicio;hora_fin;pabellon;cancha;entrenador\n' +
  'Equipo que no existe;Lunes;10:00;11:00;Pabellón que no existe;Pista 1;Nadie'

const CABECERA_CSV = 'equipo;dia_semana;hora_inicio;hora_fin;pabellon;cancha;entrenador'

/** Equipo, pabellón/cancha y entrenador reales, para poder importar una fila
 *  que de verdad llegue a insertarse en horarios_planificados. */
async function crearDatosDeImportacion() {
  const sufijo = randomUUID()
  const nombreEquipo = `Equipo CSV ${sufijo}`
  const nombrePabellon = `Pabellón CSV ${sufijo}`
  const nombreCancha = 'Pista 1'
  const nombreEntrenador = `Entrenador CSV ${sufijo}`

  const { data: equipo, error: errorEquipo } = await admin
    .from('equipos').insert({ nombre: nombreEquipo }).select('id').single()
  if (errorEquipo || !equipo) throw new Error(`No se pudo crear el equipo de prueba: ${errorEquipo?.message}`)

  const { data: pabellon, error: errorPabellon } = await admin
    .from('pabellones').insert({ nombre: nombrePabellon }).select('id').single()
  if (errorPabellon || !pabellon) throw new Error(`No se pudo crear el pabellón de prueba: ${errorPabellon?.message}`)

  const { error: errorCancha } = await admin
    .from('canchas').insert({ pabellon_id: pabellon.id, nombre: nombreCancha })
  if (errorCancha) throw new Error(`No se pudo crear la cancha de prueba: ${errorCancha.message}`)

  const entrenadorUserId = await crearPerfilDePrueba(`entrenador-csv-${sufijo}@test.local`, { nombre: nombreEntrenador })

  return {
    equipoId: equipo.id as string,
    pabellonId: pabellon.id as string,
    entrenadorUserId,
    nombreEquipo,
    nombrePabellon,
    nombreCancha,
    nombreEntrenador,
  }
}

type DatosImportacion = Awaited<ReturnType<typeof crearDatosDeImportacion>>

async function limpiarDatosDeImportacion(datos: DatosImportacion) {
  await borrarEquipoDePrueba(datos.equipoId)
  await borrarPabellonDePrueba(datos.pabellonId)
  await borrarUsuarioDePrueba(datos.entrenadorUserId)
}

describe('POST /api/importar-horarios', () => {
  it('un admin puede importar un CSV válido — la fila se inserta de verdad', async () => {
    const datos = await crearDatosDeImportacion()
    try {
      const csv =
        CABECERA_CSV + '\n' +
        `${datos.nombreEquipo};Lunes;10:00;11:00;${datos.nombrePabellon};${datos.nombreCancha};${datos.nombreEntrenador}`

      const response = await peticionComo('admin', POST, { method: 'POST', body: { contenidoCSV: csv } })

      expect(response.status).toBe(200)
      const cuerpo = await response.json()
      expect(cuerpo).toMatchObject({ total: 1, ok: 1, errores: 0 })

      const { data: horarios } = await admin
        .from('horarios_planificados').select('id, vigente_hasta').eq('equipo_id', datos.equipoId)
      expect(horarios).toHaveLength(1)

      // Feature #75: el horario importado vence al acabar la temporada de su equipo.
      const { data: equipo } = await admin.from('equipos').select('temporada_id').eq('id', datos.equipoId).single()
      const { data: temporada } = await admin.from('temporadas').select('fecha_fin').eq('id', equipo!.temporada_id).single()
      expect(horarios![0].vigente_hasta).toBe(temporada!.fecha_fin)
    } finally {
      await limpiarDatosDeImportacion(datos)
    }
  })

  it('issue #260: una fila cuya cancha no está disponible se rechaza', async () => {
    const datos = await crearDatosDeImportacion()
    try {
      const { error: errorCierre } = await admin
        .from('canchas').update({ disponible: false }).eq('pabellon_id', datos.pabellonId)
      if (errorCierre) throw new Error(`No se pudo cerrar la cancha de prueba: ${errorCierre.message}`)

      const csv =
        CABECERA_CSV + '\n' +
        `${datos.nombreEquipo};Lunes;10:00;11:00;${datos.nombrePabellon};${datos.nombreCancha};${datos.nombreEntrenador}`

      const response = await peticionComo('admin', POST, { method: 'POST', body: { contenidoCSV: csv } })

      expect(response.status).toBe(200)
      const cuerpo = await response.json()
      expect(cuerpo).toMatchObject({ total: 1, ok: 0, errores: 1 })
      expect(cuerpo.resultados[0].mensaje).toMatch(/no está disponible/i)

      const { data: horarios } = await admin
        .from('horarios_planificados').select('id').eq('equipo_id', datos.equipoId)
      expect(horarios).toHaveLength(0)
    } finally {
      await limpiarDatosDeImportacion(datos)
    }
  })

  it('un entrenador (no admin) NO puede importar', async () => {
    const response = await peticionComo('entrenadorPrincipal', POST, {
      method: 'POST',
      body: { contenidoCSV: CSV_DE_PRUEBA },
    })

    expect(response.status).toBe(403)
  })

  it('sin sesión no se puede importar', async () => {
    const response = await peticionSinSesion(POST, {
      method: 'POST',
      body: { contenidoCSV: CSV_DE_PRUEBA },
    })

    expect(response.status).toBe(401)
  })

  it('una fila que se solapa con un horario YA existente en base de datos se rechaza', async () => {
    // Regresión: `vigente_desde`/`vigente_hasta` son columnas `date`, que `pg`
    // (a diferencia de PostgREST) parsea a objetos `Date`, no a texto
    // "YYYY-MM-DD" — comparar un `Date` con el string `hoyISO` mediante
    // `<=`/`>=` da siempre `false`, así que todo horario ya existente
    // parecía "no vigente" y el conflicto nunca se detectaba (bug detectado
    // en Producción tras la techdebt #154). Este test importa contra un
    // horario ya guardado en base de datos (no en el mismo CSV, que ya cubre
    // el siguiente test) para que ese caso no vuelva a colarse.
    const datos = await crearDatosDeImportacion()
    try {
      const { error: errorHorarioExistente } = await admin.from('horarios_planificados').insert({
        equipo_id: datos.equipoId,
        cancha_id: (await admin.from('canchas').select('id').eq('pabellon_id', datos.pabellonId).single()).data!.id,
        dia_semana: 1, // Lunes
        hora_inicio: '10:00',
      })
      if (errorHorarioExistente) throw new Error(`No se pudo crear el horario existente: ${errorHorarioExistente.message}`)

      const csv =
        CABECERA_CSV + '\n' +
        `${datos.nombreEquipo};Lunes;10:30;11:30;${datos.nombrePabellon};${datos.nombreCancha};${datos.nombreEntrenador}`

      const response = await peticionComo('admin', POST, { method: 'POST', body: { contenidoCSV: csv } })

      expect(response.status).toBe(200)
      const cuerpo = await response.json()
      expect(cuerpo).toMatchObject({ total: 1, ok: 0, errores: 1 })
      expect(cuerpo.resultados[0].mensaje).toMatch(/se solapa con un horario ya existente/i)
    } finally {
      await limpiarDatosDeImportacion(datos)
    }
  })

  it('issue #164: una fila cuyo equipo ya entrena a la vez en OTRA cancha se importa igual, marcada como "aviso" (no bloquea)', async () => {
    const datos = await crearDatosDeImportacion()
    const sufijo = randomUUID()
    const { data: otroPabellon, error: errorOtroPabellon } = await admin
      .from('pabellones').insert({ nombre: `Pabellón CSV otra cancha ${sufijo}` }).select('id').single()
    if (errorOtroPabellon || !otroPabellon) throw new Error(`No se pudo crear el segundo pabellón: ${errorOtroPabellon?.message}`)
    const { data: otraCancha, error: errorOtraCancha } = await admin
      .from('canchas').insert({ pabellon_id: otroPabellon.id, nombre: 'Pista 1' }).select('id').single()
    if (errorOtraCancha || !otraCancha) throw new Error(`No se pudo crear la segunda cancha: ${errorOtraCancha?.message}`)

    try {
      const { error: errorHorarioExistente } = await admin.from('horarios_planificados').insert({
        equipo_id: datos.equipoId,
        cancha_id: otraCancha.id,
        dia_semana: 1, // Lunes
        hora_inicio: '10:00',
      })
      if (errorHorarioExistente) throw new Error(`No se pudo crear el horario existente: ${errorHorarioExistente.message}`)

      // Misma franja, pero en la cancha de crearDatosDeImportacion() (distinta
      // de otroPabellon) — no hay colisión de cancha, solo de equipo.
      const csv =
        CABECERA_CSV + '\n' +
        `${datos.nombreEquipo};Lunes;10:00;11:00;${datos.nombrePabellon};${datos.nombreCancha};${datos.nombreEntrenador}`

      const response = await peticionComo('admin', POST, { method: 'POST', body: { contenidoCSV: csv } })

      expect(response.status).toBe(200)
      const cuerpo = await response.json()
      expect(cuerpo).toMatchObject({ total: 1, ok: 0, avisos: 1, errores: 0 })
      expect(cuerpo.resultados[0].estado).toBe('aviso')
      expect(cuerpo.resultados[0].mensaje).toMatch(/ya tiene otro horario planificado en otra cancha/i)

      // A diferencia de un error, la fila SÍ se ha importado.
      const { data: horarios } = await admin
        .from('horarios_planificados').select('id').eq('equipo_id', datos.equipoId)
      expect(horarios).toHaveLength(2)
    } finally {
      await limpiarDatosDeImportacion(datos)
      await borrarPabellonDePrueba(otroPabellon.id)
    }
  })

  it('una fila con conflicto de horario se rechaza solo esa fila, no todo el CSV', async () => {
    // Comportamiento real comprobado en el código (app/api/importar-horarios/route.ts):
    // el bucle procesa cada fila de forma independiente y sigue con `continue`
    // al encontrar un conflicto — no aborta el resto del archivo. La ruta
    // siempre responde 200 con un resultado por fila (ok/error), nunca
    // rechaza el CSV entero.
    const datos = await crearDatosDeImportacion()
    try {
      const csv =
        CABECERA_CSV + '\n' +
        `${datos.nombreEquipo};Lunes;10:00;11:00;${datos.nombrePabellon};${datos.nombreCancha};${datos.nombreEntrenador}\n` +
        // se solapa con la fila anterior en la misma cancha (10:00-11:00 vs 10:30-11:30)
        `${datos.nombreEquipo};Lunes;10:30;11:30;${datos.nombrePabellon};${datos.nombreCancha};${datos.nombreEntrenador}`

      const response = await peticionComo('admin', POST, { method: 'POST', body: { contenidoCSV: csv } })

      // La respuesta sigue siendo 200: el CSV en conjunto no se rechaza.
      expect(response.status).toBe(200)
      const cuerpo = await response.json()
      expect(cuerpo).toMatchObject({ total: 2, ok: 1, errores: 1 })
      expect(cuerpo.resultados[0].estado).toBe('ok')
      expect(cuerpo.resultados[1].estado).toBe('error')
      expect(cuerpo.resultados[1].mensaje).toMatch(/se solapa/i)

      // Solo la fila válida ha llegado a insertarse.
      const { data: horarios } = await admin
        .from('horarios_planificados').select('id').eq('equipo_id', datos.equipoId)
      expect(horarios).toHaveLength(1)
    } finally {
      await limpiarDatosDeImportacion(datos)
    }
  })
})
