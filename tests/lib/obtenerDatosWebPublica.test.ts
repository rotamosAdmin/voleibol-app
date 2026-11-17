import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import { obtenerPartidosAdmin } from '@/lib/partidos/obtenerPartidosAdmin'
import { obtenerClasificaciones } from '@/lib/competiciones/obtenerClasificaciones'
import { escudosGuardadosWebPublica, escudosNecesarios, obtenerDatosWebPublica } from '@/lib/webPublica/obtenerDatosWebPublica'
import { esDatosWebPublicaValidos } from '@/lib/webPublica/formato'
import { construirFechaHora, ZONA_HORARIA_POR_DEFECTO } from '@/lib/zonaHoraria'
import { admin } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'
import { conTransaccionPropietario } from '../setup/conTransaccionPropietario'
import { DATABASE_URL_WEB_PUBLICA_LOCAL } from '../setup/config'
import { Client } from 'pg'

// Zona del club de prueba (la que tiene `clubes.zona_horaria` por defecto).
const zona = ZONA_HORARIA_POR_DEFECTO

// Feature #728: datos de la web pública, leídos de las vistas `web_publica_*`
// (migración 1791665925971_728-web-publica). Lo que importa: que pinten lo
// mismo que ve Administración en Partidos y Clasificación, y nada de
// personas.

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

async function idPerfilPorEmail(email: string): Promise<string> {
  const { data } = await admin.from('usuarios').select('id').eq('email', email).single()
  return data!.id as string
}

async function crearEquipo(temporadaId?: string): Promise<{ id: string; nombre: string; clubId: string }> {
  const id = randomUUID()
  const nombre = `Equipo web pública ${id}`
  await admin.from('equipos').insert({ id, nombre, ...(temporadaId ? { temporada_id: temporadaId } : {}) })
  limpieza.equipo(id)
  const { data } = await admin.from('equipos').select('club_id').eq('id', id).single()
  return { id, nombre, clubId: data!.club_id as string }
}

async function crearPartido(equipoId: string, fechaHora: string, datos: Record<string, unknown> = {}): Promise<string> {
  const { data: evento } = await admin.from('eventos').insert({ tipo: 'partido', equipo_id: equipoId, fecha_hora: fechaHora }).select('id').single()
  const { data: partido } = await admin
    .from('partidos')
    .insert({ evento_id: evento!.id, es_local: false, rival: 'Rival web pública', lugar: 'Pabellón rival', ...datos })
    .select('id')
    .single()
  return partido!.id as string
}

async function crearCompeticion(equipoId: string, fechaFin: string | null = null): Promise<string> {
  const { data: proveedor } = await admin.from('proveedores_competicion').select('id').eq('code', 'fmvb').single()
  const { data: competicion } = await admin
    .from('competiciones')
    .insert({
      equipo_id: equipoId,
      proveedor_id: proveedor!.id,
      external_id: randomUUID(),
      temporada_externa: '2031-2032',
      categoria: 'cadete',
      genero: 'femenino',
      division: '1ª DIVISIÓN',
      grupo: 'B',
      tipo_competicion: 'Federadas',
      fecha_fin: fechaFin,
    })
    .select('id')
    .single()
  return limpieza.competicion(competicion!.id as string)
}

/** Datos de la web pública del club de `clubId`, con la conexión de dueño (en GitHub Actions es el rol `web_publica`, ver el último `describe`). */
function datosWebPublica(clubId: string) {
  return conTransaccionPropietario((client) => obtenerDatosWebPublica(client, clubId))
}

describe('obtenerDatosWebPublica (feature #728)', () => {
  it('cada partido es el mismo que ve Administración, sin entrenador, asistencia, convocatoria ni "Actualizar resultado"', async () => {
    const idAdmin = await idPerfilPorEmail('admin@test.local')
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const { id: equipoId, clubId } = await crearEquipo()
    const competicionId = await crearCompeticion(equipoId)

    const finalizado = await crearPartido(equipoId, construirFechaHora(zona, '2031-11-08', '10:00'), {
      origen: 'sincronizado',
      competicion_id: competicionId,
      external_id: randomUUID(),
      jornada: '5',
      estado: 'finalizado',
      sets_favor: 3,
      sets_contra: 1,
      set1_favor: 25,
      set1_contra: 20,
      club_id_externo: '111',
      rival_club_id_externo: '222',
      entrenador_id: idPrincipal,
    })
    const manual = await crearPartido(equipoId, construirFechaHora(zona, '2031-11-15', '12:30'), {
      competicion: 'Amistoso',
      fecha_por_confirmar: true,
    })

    const { partidos: deAdmin } = await obtenerPartidosAdmin(idAdmin, 'temporada')
    const { datos } = await datosWebPublica(clubId)

    for (const id of [finalizado, manual]) {
      const esperado = deAdmin.find((p) => p.id === id)!
      const publico = datos.partidos.find((p) => p.id === id)!
      expect(publico).toEqual({
        ...esperado,
        fechaHora: new Date(esperado.fechaHora).toISOString(),
        entrenadorId: null,
        entrenadorNombre: null,
        respuestaActual: null,
        convocatoria: null,
        resultadoSincronizable: false,
        // Feature #755: los datos de «Gestionar partido» son solo de Admin.
        edicion: undefined,
      })
      expect(publico).not.toHaveProperty('edicion')
    }
    expect(deAdmin.find((p) => p.id === finalizado)!.entrenadorNombre).toBeTruthy()
  })

  it('incluye todos los partidos de la competición (feature #868), marcando cuál es el de nuestro equipo, y sus escudos', async () => {
    const { id: equipoId, clubId } = await crearEquipo()
    const competicionId = await crearCompeticion(equipoId)
    const externalIdPropio = randomUUID()
    const externalIdAjeno = randomUUID()
    const partidoId = await crearPartido(equipoId, construirFechaHora(zona, '2031-11-08', '10:00'), {
      origen: 'sincronizado',
      competicion_id: competicionId,
      external_id: externalIdPropio,
      jornada: '5',
    })
    const comun = { competicion_id: competicionId, jornada: '5', fecha_hora: construirFechaHora(zona, '2031-11-08', '12:00'), estado: 'finalizado' }
    await admin.from('partidos_competicion').insert([
      { ...comun, external_id: externalIdPropio, local_nombre: 'Nuestro', local_club_id_externo: '111', visitante_nombre: 'Rival', visitante_club_id_externo: '222' },
      {
        ...comun,
        external_id: externalIdAjeno,
        local_nombre: 'Ajeno A',
        local_club_id_externo: '333',
        visitante_nombre: 'Ajeno B',
        visitante_club_id_externo: '444',
        sets_local: 3,
        sets_visitante: 1,
        detalle_sets: [{ local: 25, visitante: 20 }],
      },
    ])

    const { datos } = await datosWebPublica(clubId)

    const propio = datos.partidosCompeticion!.find((p) => p.id === externalIdPropio)!
    const ajeno = datos.partidosCompeticion!.find((p) => p.id === externalIdAjeno)!
    expect(propio.partidoId).toBe(partidoId)
    expect(ajeno).toMatchObject({
      partidoId: null,
      competicionId,
      jornada: '5',
      local: { nombre: 'Ajeno A', clubIdExterno: '333' },
      visitante: { nombre: 'Ajeno B', clubIdExterno: '444' },
      setsLocal: 3,
      setsVisitante: 1,
      detalleSets: [{ local: 25, visitante: 20 }],
    })
    expect(ajeno.fechaHora).toMatch(/Z$/)
    expect(escudosNecesarios(datos)).toEqual(
      expect.arrayContaining([
        { proveedorCode: 'fmvb', clubIdExterno: '333' },
        { proveedorCode: 'fmvb', clubIdExterno: '444' },
      ])
    )
  })

  it('marca con la misma clave las dos filas de un derbi entre dos equipos del club (feature #1089), y solo ellas', async () => {
    const { id: equipoA, clubId } = await crearEquipo()
    const { id: equipoB } = await crearEquipo()
    const competicionA = await crearCompeticion(equipoA)
    const competicionB = await crearCompeticion(equipoB)
    const idDerbi = randomUUID()
    const idExterno = randomUUID()
    const fecha = construirFechaHora(zona, '2031-11-15', '10:00')
    const deA = await crearPartido(equipoA, fecha, { origen: 'sincronizado', competicion_id: competicionA, external_id: idDerbi, rival: 'Equipo B' })
    const deB = await crearPartido(equipoB, fecha, { origen: 'sincronizado', competicion_id: competicionB, external_id: idDerbi, rival: 'Equipo A' })
    const contraExterno = await crearPartido(equipoA, fecha, { origen: 'sincronizado', competicion_id: competicionA, external_id: idExterno, rival: 'Rival externo' })
    const comun = { jornada: '1', fecha_hora: fecha, estado: 'pendiente', local_nombre: 'Equipo A', visitante_nombre: 'Equipo B' }
    await admin.from('partidos_competicion').insert([
      { ...comun, competicion_id: competicionA, external_id: idDerbi },
      { ...comun, competicion_id: competicionB, external_id: idDerbi },
      { ...comun, competicion_id: competicionA, external_id: idExterno, visitante_nombre: 'Rival externo' },
    ])

    const { datos } = await datosWebPublica(clubId)

    const clave = (id: string) => datos.partidos.find((p) => p.id === id)!.derbiClave
    expect(clave(deA)).toBe(`fmvb:${idDerbi}`)
    expect(clave(deB)).toBe(clave(deA))
    expect(clave(contraExterno)).toBeNull()
  })

  it('el JSON no contiene el nombre de ningún entrenador ni de la tabla personas', async () => {
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const { data: nombres } = await admin.rpc('nombres_usuarios', { p_ids: [idPrincipal] })
    const nombrePrincipal = (nombres as { nombre: string }[])[0].nombre
    const { id: equipoId, clubId } = await crearEquipo()
    await crearPartido(equipoId, construirFechaHora(zona, '2031-11-09', '10:00'), { entrenador_id: idPrincipal, entrenador_real_id: idPrincipal })

    const { datos } = await datosWebPublica(clubId)

    expect(JSON.stringify(datos)).not.toContain(nombrePrincipal)
    expect(esDatosWebPublicaValidos(JSON.parse(JSON.stringify(datos)))).toBe(true)
  })

  it('el acta de un partido de liga (feature #877) llega con todos los puntos y sin el nombre del árbitro ni de quien corrigió; el club la ve completa', async () => {
    const idAdmin = await idPerfilPorEmail('admin@test.local')
    const arbitro = `Árbitro Reservado ${randomUUID()}`
    const corrector = `Corrector Reservado ${randomUUID()}`
    const acta = {
      inicioEn: '2031-11-08T09:00:00.000Z',
      finEn: '2031-11-08T10:00:00.000Z',
      arbitroInicia: arbitro,
      arbitroFinaliza: corrector,
      sets: [
        {
          local: 25,
          visitante: 20,
          inicioEn: '2031-11-08T09:00:00.000Z',
          finEn: '2031-11-08T09:25:00.000Z',
          irregular: false,
          puntos: [
            { tipo: 'punto', local: 1, visitante: 0, en: '2031-11-08T09:01:00.000Z', irregular: false },
            { tipo: 'punto', local: 1, visitante: 1, en: '2031-11-08T09:02:00.000Z', irregular: false },
          ],
        },
      ],
      correcciones: [{ nombre: corrector, en: '2031-11-08T11:00:00.000Z' }],
      localNombre: 'Local acta',
      visitanteNombre: 'Visitante acta',
    }
    const { id: equipoId, clubId } = await crearEquipo()
    const finalizado = await crearPartido(equipoId, construirFechaHora(zona, '2031-11-08', '10:00'), { estado: 'finalizado', sets_favor: 2, sets_contra: 0, acta_liga: acta })
    const pendiente = await crearPartido(equipoId, construirFechaHora(zona, '2031-11-15', '10:00'), { estado: 'confirmado', acta_liga: acta })

    const { datos } = await datosWebPublica(clubId)
    const { partidos: deAdmin } = await obtenerPartidosAdmin(idAdmin, 'temporada')

    const publico = datos.partidos.find((p) => p.id === finalizado)!.actaLiga!
    expect(publico.sets[0].puntos).toHaveLength(2)
    expect(publico).toMatchObject({ localNombre: 'Local acta', visitanteNombre: 'Visitante acta', finEn: acta.finEn })
    expect(publico).not.toHaveProperty('arbitroInicia')
    expect(publico).not.toHaveProperty('arbitroFinaliza')
    expect(publico).not.toHaveProperty('correcciones')
    const json = JSON.stringify(datos)
    expect(json).not.toContain(arbitro)
    expect(json).not.toContain(corrector)
    // Un partido que no está finalizado no enseña acta, ni en el club ni en la web.
    expect(datos.partidos.find((p) => p.id === pendiente)!.actaLiga).toBeNull()
    expect(deAdmin.find((p) => p.id === pendiente)!.actaLiga).toBeNull()
    // El club sí ve el nombre: es dato de la app.
    expect(deAdmin.find((p) => p.id === finalizado)!.actaLiga).toMatchObject({ arbitroInicia: arbitro, correcciones: [{ nombre: corrector }] })
  })

  it('solo la temporada activa: ni equipos ni partidos de otra temporada', async () => {
    const { id: equipoActivo, nombre, clubId } = await crearEquipo()
    const idTemporadaInactiva = randomUUID()
    await admin.from('temporadas').insert({
      id: idTemporadaInactiva,
      nombre: `Temporada web pública ${idTemporadaInactiva}`,
      fecha_inicio: '2000-09-01',
      fecha_fin: '2001-06-30',
      activa: false,
    })
    limpieza.temporada(idTemporadaInactiva)
    const { id: equipoInactivo } = await crearEquipo(idTemporadaInactiva)
    const partidoActivo = await crearPartido(equipoActivo, construirFechaHora(zona, '2031-11-10', '10:00'))
    const partidoInactivo = await crearPartido(equipoInactivo, construirFechaHora(zona, '2031-11-10', '10:00'))

    const { datos } = await datosWebPublica(clubId)

    expect(datos.equipos).toContainEqual({ id: equipoActivo, nombre })
    expect(datos.equipos.some((e) => e.id === equipoInactivo)).toBe(false)
    expect(datos.partidos.some((p) => p.id === partidoActivo)).toBe(true)
    expect(datos.partidos.some((p) => p.id === partidoInactivo)).toBe(false)
  })

  it('la clasificación es la misma que ve la app, y sus escudos se descargan', async () => {
    const idAdmin = await idPerfilPorEmail('admin@test.local')
    const { id: equipoId, nombre, clubId } = await crearEquipo()
    const competicionId = await crearCompeticion(equipoId)
    await admin.from('clasificaciones').insert([
      // Feature #742: con el desglose de la clasificación completa.
      {
        competicion_id: competicionId,
        equipo_nombre: 'Rival líder',
        posicion: 1,
        puntos: 12,
        partidos_jugados: 4,
        partidos_ganados: 4,
        partidos_perdidos: 0,
        club_id_externo: '901',
        partidos_ganados_3: 4,
        partidos_ganados_2: 0,
        partidos_perdidos_1: 0,
        partidos_perdidos_0: 0,
        sets_favor: 12,
        sets_contra: 2,
        puntos_favor: 340,
        puntos_contra: 250,
      },
      { competicion_id: competicionId, equipo_nombre: nombre, equipo_id: equipoId, posicion: 2, puntos: 9, partidos_jugados: 4, partidos_ganados: 3, partidos_perdidos: 1, club_id_externo: '902' },
    ])

    const [esperada] = await obtenerClasificaciones([equipoId], idAdmin)
    const { datos } = await datosWebPublica(clubId)

    expect(datos.clasificaciones.find((c) => c.competicionId === competicionId)).toEqual(esperada)
    expect(esperada.filas[0]).toMatchObject({ setsFavor: 12, puntosContra: 250 })
    expect(escudosNecesarios(datos)).toEqual(
      expect.arrayContaining([
        { proveedorCode: 'fmvb', clubIdExterno: '901' },
        { proveedorCode: 'fmvb', clubIdExterno: '902' },
      ])
    )
  })

  // Bugfix #1030: un equipo con una competición terminada y otra en curso;
  // la web pinta la primera en Partidos, como la app, así que tiene que ser
  // la vigente (antes salían por `competicion_id`, sin criterio).
  it('las competiciones de un equipo van en el mismo orden que en la app: la vigente primero', async () => {
    const idAdmin = await idPerfilPorEmail('admin@test.local')
    const { id: equipoId, nombre, clubId } = await crearEquipo()
    const terminada = await crearCompeticion(equipoId, '2020-01-31')
    const vigente = await crearCompeticion(equipoId)
    for (const competicionId of [terminada, vigente]) {
      await admin.from('clasificaciones').insert({ competicion_id: competicionId, equipo_nombre: nombre, equipo_id: equipoId, posicion: 1, puntos: 3 })
    }

    const { datos } = await datosWebPublica(clubId)
    const delEquipo = datos.clasificaciones.filter((c) => c.equipoId === equipoId).map((c) => c.competicionId)

    expect(delEquipo).toEqual([vigente, terminada])
    expect(delEquipo).toEqual((await obtenerClasificaciones([equipoId], idAdmin)).map((c) => c.competicionId))
  })

  it('club e identidad: nombre, nombre corto, temporada activa; la paleta, completada si está personalizada', async () => {
    const { clubId } = await crearEquipo()
    const { data: club } = await admin.from('clubes').select('nombre, nombre_corto, escudo_url, paleta').eq('id', clubId).single()
    const { data: temporada } = await admin.from('temporadas').select('nombre').eq('activa', true).eq('club_id', clubId).single()

    const { datos, escudoClubOrigen } = await datosWebPublica(clubId)

    expect(datos.club).toMatchObject({ nombre: club!.nombre, nombreCorto: club!.nombre_corto, escudoUrl: null })
    expect(datos.club.paleta === null).toBe(club!.paleta === null)
    expect(escudoClubOrigen).toBe(club!.escudo_url)
    expect(datos.temporadaNombre).toBe(temporada!.nombre)
  })
})

// Bugfix #823: la franja de patrocinadores del pie, también en la web
// pública. Solo la franja: nada de contacto.
describe('patrocinadores de la web pública (bugfix #823)', () => {
  /** Inserta un patrocinador al final del orden y lo registra para borrarlo. */
  async function crearPatrocinador(nombre: string, activo: boolean): Promise<string> {
    const id = await conTransaccionPropietario(async (client) => {
      const { rows } = await client.query<{ id: string }>(
        `insert into patrocinadores (nombre, logo_url, web, destino_logo, persona_contacto, email, telefono, accion_contacto, activo, orden)
         select $1, 'https://ejemplo.supabase.co/storage/v1/object/public/club/patrocinadores/' || $1 || '.png',
                'https://www.prueba-patrocinio.es', 'ninguno', 'Persona de contacto web', 'contacto@prueba-patrocinio.es',
                '600000000', 'email', $2, coalesce(max(orden), 0) + 1
           from patrocinadores
         returning id`,
        [nombre, activo]
      )
      return rows[0].id
    })
    return limpieza.patrocinador(id)
  }

  it('solo los activos, en su orden, con lo justo para la franja (sin contacto) y el «Orden aleatorio» del club', async () => {
    const { clubId } = await crearEquipo()
    const sufijo = randomUUID().slice(0, 8)
    // Por `orden`, no por nombre: «b» va antes que «a».
    const primero = await crearPatrocinador(`wp-b-${sufijo}`, true)
    const segundo = await crearPatrocinador(`wp-a-${sufijo}`, true)
    const inactivo = await crearPatrocinador(`wp-inactivo-${sufijo}`, false)
    const ordenAleatorioOriginal = await conTransaccionPropietario(async (client) => {
      const { rows } = await client.query<{ aleatorio: boolean }>(
        'select patrocinadores_orden_aleatorio as aleatorio from clubes where id = $1',
        [clubId]
      )
      await client.query('update clubes set patrocinadores_orden_aleatorio = true where id = $1', [clubId])
      return rows[0].aleatorio
    })

    try {
      // Como el workflow: conectado como `web_publica`.
      const cliente = new Client({ connectionString: DATABASE_URL_WEB_PUBLICA_LOCAL })
      await cliente.connect()
      let resultado
      try {
        resultado = await obtenerDatosWebPublica(cliente, clubId)
      } finally {
        await cliente.end()
      }
      const { datos, patrocinadoresOrigen } = resultado

      const propios = patrocinadoresOrigen.filter((p) => [primero, segundo, inactivo].includes(p.id))
      expect(propios).toEqual([
        {
          id: primero,
          nombre: `wp-b-${sufijo}`,
          logoUrl: `https://ejemplo.supabase.co/storage/v1/object/public/club/patrocinadores/wp-b-${sufijo}.png`,
          web: 'https://www.prueba-patrocinio.es',
          destinoLogo: 'ninguno',
        },
        expect.objectContaining({ id: segundo }),
      ])
      expect(JSON.stringify(patrocinadoresOrigen)).not.toMatch(/Persona de contacto web|contacto@prueba-patrocinio|600000000/)
      // El script rellena `datos.patrocinadores` con los logotipos que copie.
      expect(datos.patrocinadores).toEqual([])
      expect(datos.club.patrocinadoresOrdenAleatorio).toBe(true)
      expect(esDatosWebPublicaValidos(JSON.parse(JSON.stringify(datos)))).toBe(true)
    } finally {
      await conTransaccionPropietario((client) =>
        client.query('update clubes set patrocinadores_orden_aleatorio = $2 where id = $1', [clubId, ordenAleatorioOriginal])
      )
    }
  })
})

describe('rol web_publica y vistas web_publica_* (feature #728)', () => {
  // Techdebt #738: + `web_publica_escudos` (escudos guardados por la app).
  // Bugfix #823: + `web_publica_patrocinadores` (franja del pie).
  // Feature #868: + `web_publica_partidos_competicion` (resto de la jornada y rival).
  const VISTAS = [
    'web_publica_club',
    'web_publica_equipos',
    'web_publica_partidos',
    'web_publica_clasificaciones',
    'web_publica_escudos',
    'web_publica_patrocinadores',
    'web_publica_partidos_competicion',
  ]

  it('web_publica solo puede leer las 7 vistas, y nada de las tablas', async () => {
    const privilegios = await conTransaccionPropietario(async (client) => {
      const { rows } = await client.query<{ tabla: string; select: boolean; insert: boolean }>(
        `select c.relname as tabla,
                has_table_privilege('web_publica', c.oid, 'SELECT') as select,
                has_table_privilege('web_publica', c.oid, 'INSERT') as insert
           from pg_class c join pg_namespace n on n.oid = c.relnamespace
          where n.nspname = 'public' and c.relkind in ('r', 'v', 'm', 'p')`
      )
      return rows
    })

    const legibles = privilegios.filter((p) => p.select).map((p) => p.tabla).sort()
    expect(legibles).toEqual([...VISTAS].sort())
    expect(privilegios.some((p) => p.insert)).toBe(false)
  })

  it('anon y authenticated no pueden leer las vistas', async () => {
    const accesos = await conTransaccionPropietario(async (client) => {
      const { rows } = await client.query<{ vista: string; anon: boolean; authenticated: boolean }>(
        `select v as vista,
                has_table_privilege('anon', 'public.' || v, 'SELECT') as anon,
                has_table_privilege('authenticated', 'public.' || v, 'SELECT') as authenticated
           from unnest($1::text[]) as v`,
        [VISTAS]
      )
      return rows
    })
    expect(accesos.every((a) => !a.anon && !a.authenticated)).toBe(true)
  })

  it('conectado como web_publica (como el workflow) se generan los datos, y leer una tabla directamente falla', async () => {
    const { clubId } = await crearEquipo()

    const cliente = new Client({ connectionString: DATABASE_URL_WEB_PUBLICA_LOCAL })
    await cliente.connect()
    let datos
    let errorTabla: string | null = null
    try {
      datos = (await obtenerDatosWebPublica(cliente, clubId)).datos
      await cliente.query('select id from personas limit 1').catch((error: Error) => {
        errorTabla = error.message
      })
    } finally {
      await cliente.end()
    }

    expect(datos!.club.nombre).toBeTruthy()
    expect(errorTabla).toMatch(/permission denied/)
  })

  // Techdebt #738: la web pública copia los escudos que la app ya guardó,
  // nunca los pide a la federación — y no ve los clubes sin escudo.
  it('conectado como web_publica, solo ve los escudos guardados de los pares pedidos, y no la tabla escudos_clubes', async () => {
    const conEscudo = `wp-${randomUUID().slice(0, 8)}`
    const sinEscudo = `wp-${randomUUID().slice(0, 8)}`
    const otro = `wp-${randomUUID().slice(0, 8)}`
    const url = `http://127.0.0.1:54321/storage/v1/object/public/escudos/fmvb/${conEscudo}.png`
    const ids = [conEscudo, sinEscudo, otro]
    try {
      await conTransaccionPropietario((client) =>
        client.query(
          `insert into escudos_clubes (proveedor_code, club_id_externo, url, descargado_en)
           values ('fmvb', $1, $2, now()), ('fmvb', $3, null, null), ('fmvb', $4, $2, now())`,
          [conEscudo, url, sinEscudo, otro]
        )
      )

      const cliente = new Client({ connectionString: DATABASE_URL_WEB_PUBLICA_LOCAL })
      await cliente.connect()
      let guardados
      let errorTabla: string | null = null
      try {
        guardados = await escudosGuardadosWebPublica(cliente, [
          { proveedorCode: 'fmvb', clubIdExterno: conEscudo },
          { proveedorCode: 'fmvb', clubIdExterno: sinEscudo },
          { proveedorCode: 'rfevb', clubIdExterno: conEscudo },
        ])
        await cliente.query('select * from escudos_clubes limit 1').catch((error: Error) => {
          errorTabla = error.message
        })
      } finally {
        await cliente.end()
      }

      expect(guardados).toEqual([{ proveedorCode: 'fmvb', clubIdExterno: conEscudo, url }])
      expect(errorTabla).toMatch(/permission denied/)
    } finally {
      await conTransaccionPropietario((client) =>
        client.query(`delete from escudos_clubes where club_id_externo = any($1::text[])`, [ids])
      )
    }
  })
})
