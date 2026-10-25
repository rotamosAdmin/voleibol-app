import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll, beforeAll, vi } from 'vitest'
import { rutaFotoCierre } from '@/lib/pabellones/checklist'
import { purgarDatosVencidos } from '@/lib/compliance/purgarDatosVencidos'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { POST } from '@/app/api/purgar-datos-vencidos/route'
import { crearPerfilDePrueba, idDeUsuarioDePrueba, personaIdDe } from '../setup/seedUsuarios'
import { conTransaccionPropietario } from '../setup/conTransaccionPropietario'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

// Feature #585: purga de los plazos de compliance/09-politica-conservacion.md.
// Se siembra todo de una vez (dentro y fuera de plazo), se purga una sola
// vez y cada `it` comprueba una regla.

// Storage simulado (en CI solo hay Postgres): `objetosStorage` son las
// rutas del bucket; `list` devuelve el siguiente nivel bajo un prefijo.
// Lo borrado se apunta aparte: la purga corre en beforeAll y el historial
// de llamadas de un vi.fn no llega a los `it`.
const { objetosStorage, rutasBorradas } = vi.hoisted(() => ({ objetosStorage: new Set<string>(), rutasBorradas: [] as string[] }))
vi.mock('@/lib/supabaseAdmin', () => ({
  crearClienteSupabaseAdmin: () => ({
    storage: {
      from: () => ({
        list: async (prefijo: string) => {
          const nombres = new Set([...objetosStorage].filter((r) => r.startsWith(`${prefijo}/`)).map((r) => r.slice(prefijo.length + 1).split('/')[0]))
          return { data: [...nombres].map((name) => ({ name })), error: null }
        },
        remove: async (rutas: string[]) => {
          for (const ruta of rutas) objetosStorage.delete(ruta)
          rutasBorradas.push(...rutas)
          return { data: [], error: null }
        },
      }),
    },
  }),
}))

const limpieza = registroDeLimpieza()
afterAll(async () => {
  await limpieza.limpiar()
  // Feature #637: los intentos de acceso sembrados van por un email suelto
  // (sin usuario), así que ningún helper de limpieza los alcanza.
  await consultar('delete from historial_intentos_acceso_bloqueado where id = any($1::uuid[])', [
    [s.intentoViejo, s.intentoNuevo].filter(Boolean),
  ])
  // Techdebt #914: el resumen que la purga crea fuera de la temporada de
  // prueba (operaciones viejas de otros tests) no cae con ella.
  await consultar('delete from operaciones_resumen_temporada where not (id = any($1::uuid[]))', [resumenPrevio])
  // Feature #774: el recuento viejo lo borra la propia purga; el reciente, aquí.
  await consultar("delete from visitas_web_publica where pagina = 'partidos' and dia = '2001-01-01'")
  if (visitaRecienteSembrada) await consultar("delete from visitas_web_publica where pagina = 'clasificacion' and dia = current_date - 30")
})

async function consultar<T extends Record<string, unknown>>(sql: string, parametros: unknown[] = []): Promise<T[]> {
  const { rows } = await conTransaccionPropietario((client) => client.query<T>(sql, parametros))
  return rows
}

async function insertarUno(sql: string, parametros: unknown[] = []): Promise<string> {
  const [fila] = await consultar<{ id: string }>(sql, parametros)
  return fila.id
}

async function crearCuenta() {
  const usuarioId = limpieza.usuario(await crearPerfilDePrueba(`purga-${randomUUID()}@test.local`, { rol: 'deportista' }))
  const personaId = limpieza.persona(await personaIdDe(usuarioId))
  return { usuarioId, personaId }
}

const s: Record<string, string> = {}
let resultado: Record<string, number>
let resumenPrevio: string[] = []
let visitaRecienteSembrada = false

beforeAll(async () => {
  // Bloqueo: una copia vencida, otra con los acuses vencidos, otra vigente.
  for (const [clave, acuses, total] of [
    ['copiaVencida', '2001-01-01', '2003-01-01'],
    ['copiaAcusesVencidos', '2001-01-01', '2999-01-01'],
    ['copiaVigente', '2999-01-01', '2999-01-01'],
  ] as const) {
    s[clave] = limpieza.persona(
      await insertarUno("insert into personas (nombre_pila, primer_apellido, fecha_baja, suprimida_en) values ($1, '', '2000-01-01', now()) returning id", [
        `Persona suprimida ${randomUUID()}`,
      ])
    )
    await consultar(
      `insert into datos_bloqueados_persona (persona_id, club_id, datos, purgar_acuses_desde, purgar_desde)
       values ($1, club_unico_id(), '{"persona": {}, "acuses": [{}]}', $2, $3)`,
      [s[clave], acuses, total]
    )
  }

  // Baja de hace 6 años: se suprime sin copia. De hace 1 año: nada.
  s.bajaAntigua = limpieza.persona(
    await insertarUno("insert into personas (nombre_pila, primer_apellido, fecha_baja) values ($1, '', current_date - interval '6 years') returning id", [
      `Baja antigua ${randomUUID()}`,
    ])
  )
  s.bajaReciente = limpieza.persona(
    await insertarUno("insert into personas (nombre_pila, primer_apellido, fecha_baja) values ($1, '', current_date - interval '1 year') returning id", [
      `Baja reciente ${randomUUID()}`,
    ])
  )

  // Acuses: de baja hace 4 años, se borran; de alta, se quedan.
  const [texto] = await consultar<{ id: string }>('select id from textos_legales limit 1')
  const deBaja = await crearCuenta()
  const deAlta = await crearCuenta()
  await consultar("update personas set fecha_baja = current_date - interval '4 years' where id = $1", [deBaja.personaId])
  for (const cuenta of [deBaja, deAlta]) {
    await consultar('insert into aceptaciones_textos_legales (usuario_id, texto_legal_id) values ($1, $2)', [cuenta.usuarioId, texto.id])
  }
  s.acuseDeBaja = deBaja.usuarioId
  s.acuseDeAlta = deAlta.usuarioId
  s.personaAcuseDeBaja = deBaja.personaId

  // Tokens, sesiones e intentos bloqueados.
  s.tokenViejo = await insertarUno(
    `insert into tokens_credencial (usuario_id, tipo, token_hash, creado_en, expira_en)
     values ($1, 'invitacion', $2, now() - interval '50 days', now() - interval '43 days') returning id`,
    [deAlta.usuarioId, randomUUID()]
  )
  s.tokenNuevo = await insertarUno(
    `insert into tokens_credencial (usuario_id, tipo, token_hash, expira_en)
     values ($1, 'invitacion', $2, now() + interval '7 days') returning id`,
    [deAlta.usuarioId, randomUUID()]
  )
  s.sesionCaducada = randomUUID()
  await consultar("insert into sesiones_autenticacion (token_hash, usuario_id, expira_en) values ($1, $2, now() - interval '1 day')", [
    s.sesionCaducada,
    deAlta.usuarioId,
  ])
  s.intentoViejo = await insertarUno(
    "insert into historial_intentos_acceso_bloqueado (email, tipo, fecha_hora) values ($1, 'login', now() - interval '2 years') returning id",
    [`intento-${randomUUID()}@test.local`]
  )
  s.intentoNuevo = await insertarUno(
    "insert into historial_intentos_acceso_bloqueado (email, tipo) values ($1, 'login') returning id",
    [`intento-${randomUUID()}@test.local`]
  )

  // Auditoría de hace 4 años.
  s.auditoriaVieja = await insertarUno(
    `insert into auditoria_datos_personales (club_id, contexto, tabla, registro_id, operacion, creado_en)
     values (club_unico_id(), 'directo', 'personas', gen_random_uuid(), 'UPDATE', now() - interval '4 years') returning id`
  )

  // Temporadas: una cerrada que empezó el 1/9/2000 deja fuera de plazo todo
  // lo anterior (su temporada y la siguiente ya han pasado).
  s.temporada = limpieza.temporada(
    await insertarUno(
      `insert into temporadas (nombre, fecha_inicio, fecha_fin, activa, cerrada, cerrada_en)
       values ($1, '2000-09-01', '2001-06-30', false, true, now()) returning id`,
      [`Temporada purga ${randomUUID()}`]
    )
  )
  const equipoId = limpieza.equipo(randomUUID())
  await consultar('insert into equipos (id, nombre) values ($1, $2)', [equipoId, `Equipo purga ${equipoId}`])
  const eventoViejo = await insertarUno(
    "insert into eventos (equipo_id, fecha_hora, tipo) values ($1, '1999-10-10 18:00+02', 'entrenamiento') returning id",
    [equipoId]
  )
  const eventoNuevo = await insertarUno(
    // Posterior al inicio de la última temporada cerrada del club, sea la de este
    // test o un resto de otro (el límite de la purga es el máximo de todas): ayer,
    // o dos días después de ese inicio si es más tarde.
    `insert into eventos (equipo_id, fecha_hora, tipo)
     values ($1, greatest(now() - interval '1 day', (select max(fecha_inicio) from temporadas where cerrada)::timestamp + interval '2 days'), 'entrenamiento')
     returning id`,
    [equipoId]
  )
  for (const [clave, evento] of [
    ['asistenciaVieja', eventoViejo],
    ['asistenciaNueva', eventoNuevo],
  ]) {
    s[clave] = await insertarUno(
      "insert into asistencias_evento (evento_id, deportista_id, estado, motivo) values ($1, $2, 'rechazado', 'Motivo') returning id",
      [evento, deAlta.personaId]
    )
  }
  s.mensajeViejo = await insertarUno(
    "insert into mensajes_equipo (titulo, contenido, publicado_en) values ('Viejo', 'x', '1999-10-10') returning id"
  )
  s.cancelacionVieja = await insertarUno(
    `insert into historial_cancelaciones (equipo_id, accion, motivo, actor_id, fecha_hora)
     values ($1, 'cancelada', 'otros', $2, '1999-10-10') returning id`,
    [equipoId, deAlta.usuarioId]
  )

  // Fotos de cierre: una guardada de hace dos meses y otra de ayer, y dos
  // que se quedaron solo en Storage (checklist sin completar).
  const pabellonId = limpieza.pabellon(await insertarUno('insert into pabellones (nombre) values ($1) returning id', [`Pabellón purga ${randomUUID()}`]))
  s.pabellon = pabellonId
  const adminId = await idDeUsuarioDePrueba('admin')
  for (const [clave, dias] of [
    ['fotoCierreVieja', 60],
    ['fotoCierreNueva', 1],
  ] as const) {
    const fecha = new Date(Date.now() - dias * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
    const subida = new Date(`${fecha}T12:00:00Z`)
    s[clave] = rutaFotoCierre(pabellonId, fecha, subida.getTime(), randomUUID(), 'jpg')
    s[`${clave}Huerfana`] = rutaFotoCierre(pabellonId, fecha, subida.getTime(), randomUUID(), 'jpg')
    objetosStorage.add(s[clave]).add(s[`${clave}Huerfana`])
    const cierreId = await insertarUno(
      `insert into cierres_pabellon (pabellon_id, fecha, asignado_a, estado, completado_en, completado_por)
       values ($1, $2::date, $3, 'completado', $4, $3) returning id`,
      [pabellonId, fecha, adminId, subida]
    )
    s[`${clave}Item`] = await insertarUno(
      `insert into cierres_pabellon_items (cierre_id, texto, requiere_foto, orden, foto_ruta, foto_en)
       values ($1, 'Puerta cerrada', true, 1, $2, $3) returning id`,
      [cierreId, s[clave], subida]
    )
  }

  // Techdebt #914. Una temporada cerrada de 1999 recoge el resumen de lo
  // que se borra de ese año (anterior a la última temporada cerrada).
  s.temporadaResumen = limpieza.temporada(
    await insertarUno(
      `insert into temporadas (nombre, fecha_inicio, fecha_fin, activa, cerrada, cerrada_en)
       values ($1, '1999-09-01', '2000-06-30', false, true, now()) returning id`,
      [`Temporada resumen ${randomUUID()}`]
    )
  )
  // Operaciones: una tarea resuelta vieja (se resume y se borra), una
  // abierta vieja (no se toca nunca) y dos incidencias resueltas viejas, una
  // sin foto (se borra) y otra con la foto aún en Storage (espera, sin
  // personas).
  const operacion = (estado: string, resueltaEn: string | null) =>
    insertarUno(
      `insert into operaciones (tipo, estado, area_responsable, fecha_hora, resuelta_en, pabellon_id, creador_id)
       values ('tarea', $1, 'Material', '1999-10-10 10:00+02', $2, $3, $4) returning id`,
      [estado, resueltaEn, pabellonId, adminId]
    )
  s.tareaVieja = limpieza.operacion(await operacion('resuelta', '1999-10-12 10:00+02'))
  s.tareaAbierta = limpieza.operacion(await operacion('abierta', null))
  for (const [clave, foto] of [
    ['incidenciaVieja', null],
    ['incidenciaConFoto', `incidencias/${randomUUID()}.jpg`],
  ] as const) {
    s[clave] = limpieza.incidencia(
      await insertarUno(`select crear_incidencia('red', 'Red rota', $1, p_pabellon_id => $2, p_foto_ruta => $3) as id`, [adminId, pabellonId, foto])
    )
    // Primero el estado (el trigger pone resuelta_en) y después las fechas de 1999.
    await consultar(`update operaciones set estado = 'resuelta' where id = $1`, [s[clave]])
    await consultar(
      `update operaciones set resuelta_por = $2, fecha_hora = '1999-11-02 10:00+01', resuelta_en = '1999-11-03 10:00+01' where id = $1`,
      [s[clave], adminId]
    )
  }

  // Alertas resueltas: hace 4 meses (se borra), hace 1 mes (se queda) y la
  // de una invitación que sigue sin aceptarse (se queda: volvería a saltar).
  await consultar('update usuarios set activo = true, ultimo_login_en = null where id = $1', [deAlta.usuarioId])
  const alerta = (meses: number, personaId: string | null) =>
    insertarUno(
      `insert into operaciones (tipo, estado, area_responsable, descripcion, persona_id, fecha_hora, resuelta_en)
       values ('alerta', 'resuelta', 'Administración', 'Alerta purga', $1, now() - make_interval(months => $2 + 1), now() - make_interval(months => $2))
       returning id`,
      [personaId, meses]
    )
  s.alertaVieja = limpieza.operacion(await alerta(4, null))
  s.alertaReciente = limpieza.operacion(await alerta(1, null))
  s.alertaInvitacion = limpieza.operacion(await alerta(4, deAlta.personaId))

  // Historiales técnicos de 1999 y de la fecha del evento nuevo (posterior
  // al límite de la purga, aunque quede una temporada cerrada que empiece
  // más tarde que hoy).
  const [{ fecha_hora: fechaNueva }] = await consultar<{ fecha_hora: string }>('select fecha_hora::text from eventos where id = $1', [eventoNuevo])
  const sesionVieja = await insertarUno('insert into sesiones (evento_id) values ($1) returning id', [eventoViejo])
  const sesionNueva = await insertarUno('insert into sesiones (evento_id) values ($1) returning id', [eventoNuevo])
  for (const [clave, sesion, fecha] of [
    ['Viejo', sesionVieja, '1999-10-10'],
    ['Nuevo', sesionNueva, fechaNueva],
  ] as const) {
    s[`balones${clave}`] = await insertarUno(
      `insert into historial_balones (sesion_id, campo, valor_anterior, valor_nuevo, cambiado_por, fecha_hora)
       values ($1, 'balones_perdidos', 0, 1, $2, $3::timestamptz) returning id`,
      [sesion, adminId, fecha]
    )
    s[`cierreAutomatico${clave}`] = await insertarUno(
      `insert into historial_cierres_automaticos (sesion_id, comentario, fecha_hora)
       values ($1, 'Cerrada sola', $2::timestamptz) returning id`,
      [sesion, fecha]
    )
  }
  const competicionId = limpieza.competicion(
    await insertarUno(
      `insert into competiciones (equipo_id, proveedor_id, external_id)
       select $1, id, $2 from proveedores_competicion where code = 'manual' returning id`,
      [equipoId, `purga-${randomUUID()}`]
    )
  )
  for (const [clave, fecha] of [
    ['sincronizacionVieja', '1999-10-10'],
    ['sincronizacionNueva', fechaNueva],
  ] as const) {
    s[clave] = await insertarUno(
      `insert into historial_sincronizaciones_competicion (competicion_id, proveedor_id, resultado, creado_en)
       select id, proveedor_id, 'exito', $2::timestamptz from competiciones where id = $1 returning id`,
      [competicionId, fecha]
    )
  }

  // Cierre de pabellón de 1999 y árbitro de una liga de la temporada de 1999.
  s.cierreViejo = await insertarUno(
    `insert into cierres_pabellon (pabellon_id, fecha, asignado_a, estado, completado_en, completado_por)
     values ($1, '1999-10-10', $2, 'completado', '1999-10-10 22:00+02', $2) returning id`,
    [pabellonId, adminId]
  )
  const ligaId = limpieza.liga(
    await insertarUno(
      "insert into proveedores_competicion (code, nombre, tipo, adaptador, activo) values ($1, $2, 'liga', 'liga', true) returning id",
      [`liga-purga-${randomUUID()}`, `Liga purga ${randomUUID()}`]
    )
  )
  s.edicionVieja = await insertarUno('insert into liga_ediciones (proveedor_id, temporada_id) values ($1, $2) returning id', [
    ligaId,
    s.temporadaResumen,
  ])
  await consultar('insert into liga_arbitros_asignaciones (persona_id, edicion_id) values ($1, $2)', [deAlta.personaId, s.edicionVieja])
  // Copia del acta en un partido del club de 1999.
  const eventoPartido = await insertarUno(
    "insert into eventos (equipo_id, fecha_hora, tipo) values ($1, '1999-10-16 11:00+02', 'partido') returning id",
    [equipoId]
  )
  s.partidoActa = await insertarUno(
    `insert into partidos (evento_id, rival, es_local, acta_liga)
     values ($1, 'Rival', true, $2::jsonb) returning id`,
    [
      eventoPartido,
      JSON.stringify({ arbitroInicia: 'Ana', arbitroFinaliza: 'Luis', correcciones: [{ nombre: 'Eva', en: '1999-10-17T10:00:00Z' }], sets: [] }),
    ]
  )

  // Feature #774: recuentos de visitas de la web pública, uno de hace más de
  // 12 meses y otro de hace uno. El reciente se borra al terminar solo si lo
  // ha sembrado este test (la clave puede existir ya en la base local).
  await consultar("insert into visitas_web_publica (pagina, dia, total) values ('partidos', '2001-01-01', 3) on conflict do nothing")
  visitaRecienteSembrada =
    (
      await consultar(
        "insert into visitas_web_publica (pagina, dia, total) values ('clasificacion', current_date - 30, 2) on conflict do nothing returning pagina"
      )
    ).length > 0

  resumenPrevio = (await consultar<{ id: string }>('select id from operaciones_resumen_temporada')).map((f) => f.id)
  resultado = await purgarDatosVencidos()
})

describe('purgarDatosVencidos', () => {
  it('borra las copias bloqueadas vencidas y quita los acuses de las que llevan 3 años', async () => {
    expect(await consultar('select 1 from datos_bloqueados_persona where persona_id = $1', [s.copiaVencida])).toHaveLength(0)
    const [conAcusesVencidos] = await consultar<{ datos: { acuses?: unknown[] } }>('select datos from datos_bloqueados_persona where persona_id = $1', [
      s.copiaAcusesVencidos,
    ])
    expect(conAcusesVencidos.datos.acuses).toBeUndefined()
    const [vigente] = await consultar<{ datos: { acuses?: unknown[] } }>('select datos from datos_bloqueados_persona where persona_id = $1', [s.copiaVigente])
    expect(vigente.datos.acuses).toHaveLength(1)
  })

  it('suprime sin copia a quien lleva 5 años o más de baja', async () => {
    const [antigua] = await consultar<{ nombre: string; suprimida_en: string | null }>(
      'select nombre, suprimida_en from personas where id = $1',
      [s.bajaAntigua]
    )
    expect(antigua.nombre).toBe(`Persona suprimida · ${s.bajaAntigua.slice(0, 8)}`)
    expect(antigua.suprimida_en).not.toBeNull()
    expect(await consultar('select 1 from datos_bloqueados_persona where persona_id = $1', [s.bajaAntigua])).toHaveLength(0)

    const [reciente] = await consultar<{ suprimida_en: string | null }>('select suprimida_en from personas where id = $1', [s.bajaReciente])
    expect(reciente.suprimida_en).toBeNull()
    expect(resultado.personas_suprimidas).toBeGreaterThanOrEqual(1)
  })

  it('borra los acuses de quien lleva 3 años de baja, sin suprimirlo', async () => {
    expect(await consultar('select 1 from aceptaciones_textos_legales where usuario_id = $1', [s.acuseDeBaja])).toHaveLength(0)
    expect(await consultar('select 1 from aceptaciones_textos_legales where usuario_id = $1', [s.acuseDeAlta])).toHaveLength(1)
    expect(await consultar('select 1 from personas where id = $1 and suprimida_en is null', [s.personaAcuseDeBaja])).toHaveLength(1)
  })

  it('borra tokens, sesiones caducadas, intentos de hace más de un año y auditoría de hace más de 3', async () => {
    expect(await consultar('select 1 from tokens_credencial where id = $1', [s.tokenViejo])).toHaveLength(0)
    expect(await consultar('select 1 from tokens_credencial where id = $1', [s.tokenNuevo])).toHaveLength(1)
    expect(await consultar('select 1 from sesiones_autenticacion where token_hash = $1', [s.sesionCaducada])).toHaveLength(0)
    expect(await consultar('select 1 from historial_intentos_acceso_bloqueado where id = $1', [s.intentoViejo])).toHaveLength(0)
    expect(await consultar('select 1 from historial_intentos_acceso_bloqueado where id = $1', [s.intentoNuevo])).toHaveLength(1)
    expect(await consultar('select 1 from auditoria_datos_personales where id = $1', [s.auditoriaVieja])).toHaveLength(0)
  })

  it('borra los recuentos de visitas de la web pública de hace más de 12 meses', async () => {
    expect(await consultar("select 1 from visitas_web_publica where pagina = 'partidos' and dia = '2001-01-01'")).toHaveLength(0)
    expect(await consultar("select 1 from visitas_web_publica where pagina = 'clasificacion' and dia = current_date - 30")).toHaveLength(1)
    expect(resultado.visitas_web_publica).toBeGreaterThanOrEqual(1)
  })

  it('pasada la temporada siguiente, quita motivos, mensajes y personas de los historiales', async () => {
    const [vieja] = await consultar<{ motivo: string | null; estado: string }>('select motivo, estado from asistencias_evento where id = $1', [
      s.asistenciaVieja,
    ])
    expect(vieja).toEqual({ motivo: null, estado: 'rechazado' })
    const [nueva] = await consultar<{ motivo: string | null }>('select motivo from asistencias_evento where id = $1', [s.asistenciaNueva])
    expect(nueva.motivo).toBe('Motivo')

    expect(await consultar('select 1 from mensajes_equipo where id = $1', [s.mensajeViejo])).toHaveLength(0)
    const [cancelacion] = await consultar<{ actor_id: string | null }>('select actor_id from historial_cancelaciones where id = $1', [
      s.cancelacionVieja,
    ])
    expect(cancelacion.actor_id).toBeNull()
  })

  it('borra las fotos de cierre de hace más de un mes, guardadas o no en un cierre', async () => {
    expect(rutasBorradas).toEqual(expect.arrayContaining([s.fotoCierreVieja, s.fotoCierreViejaHuerfana]))
    expect(rutasBorradas).not.toContain(s.fotoCierreNueva)
    expect(rutasBorradas).not.toContain(s.fotoCierreNuevaHuerfana)
    expect(resultado.fotos_cierre).toBeGreaterThanOrEqual(2)

    const [vieja] = await consultar('select foto_ruta, foto_en from cierres_pabellon_items where id = $1', [s.fotoCierreViejaItem])
    expect(vieja).toEqual({ foto_ruta: null, foto_en: null })
    const [nueva] = await consultar<{ foto_ruta: string | null }>('select foto_ruta from cierres_pabellon_items where id = $1', [s.fotoCierreNuevaItem])
    expect(nueva.foto_ruta).toBe(s.fotoCierreNueva)
  })

  it('resume por temporada las operaciones resueltas antiguas y borra su detalle', async () => {
    expect(await consultar('select 1 from operaciones where id = any($1::uuid[])', [[s.tareaVieja, s.incidenciaVieja]])).toHaveLength(0)
    expect(await consultar('select 1 from incidencias where id = $1', [s.incidenciaVieja])).toHaveLength(0)
    const resumen = await consultar(
      `select tipo, area_responsable, pabellon_id, resueltas, segundos_resolucion from operaciones_resumen_temporada
        where temporada_id = $1 order by tipo`,
      [s.temporadaResumen]
    )
    expect(resumen).toEqual([
      { tipo: 'incidencia', area_responsable: 'Administración', pabellon_id: s.pabellon, resueltas: 1, segundos_resolucion: String(24 * 3600) },
      { tipo: 'tarea', area_responsable: 'Material', pabellon_id: s.pabellon, resueltas: 1, segundos_resolucion: String(2 * 24 * 3600) },
    ])
    expect(resultado.operaciones_resumidas).toBeGreaterThanOrEqual(2)

    expect(await consultar('select 1 from operaciones where id = $1', [s.tareaAbierta])).toHaveLength(1)
    const [conFoto] = await consultar('select creador_id as reportado_por, resuelta_por from operaciones where id = $1', [s.incidenciaConFoto])
    expect(conFoto).toEqual({ reportado_por: null, resuelta_por: null })
  })

  it('borra las alertas resueltas hace más de 3 meses, salvo las que volverían a saltar', async () => {
    expect(await consultar('select 1 from operaciones where id = $1', [s.alertaVieja])).toHaveLength(0)
    expect(await consultar('select 1 from operaciones where id = $1', [s.alertaReciente])).toHaveLength(1)
    expect(await consultar('select 1 from operaciones where id = $1', [s.alertaInvitacion])).toHaveLength(1)
  })

  it('borra los historiales técnicos anteriores a la última temporada cerrada', async () => {
    for (const [tabla, vieja, nueva] of [
      ['historial_balones', s.balonesViejo, s.balonesNuevo],
      ['historial_cierres_automaticos', s.cierreAutomaticoViejo, s.cierreAutomaticoNuevo],
      ['historial_sincronizaciones_competicion', s.sincronizacionVieja, s.sincronizacionNueva],
    ]) {
      expect(await consultar(`select 1 from ${tabla} where id = $1`, [vieja]), tabla).toHaveLength(0)
      expect(await consultar(`select 1 from ${tabla} where id = $1`, [nueva]), tabla).toHaveLength(1)
    }
  })

  it('quita las personas de los cierres de pabellón y los árbitros de las ligas de temporadas pasadas', async () => {
    const [cierre] = await consultar('select asignado_a, completado_por from cierres_pabellon where id = $1', [s.cierreViejo])
    expect(cierre).toEqual({ asignado_a: null, completado_por: null })
    expect(await consultar('select 1 from liga_arbitros_asignaciones where edicion_id = $1', [s.edicionVieja])).toHaveLength(0)
    const [partido] = await consultar<{ acta_liga: unknown }>('select acta_liga from partidos where id = $1', [s.partidoActa])
    expect(partido.acta_liga).toEqual({
      arbitroInicia: null,
      arbitroFinaliza: null,
      correcciones: [{ nombre: null, en: '1999-10-17T10:00:00Z' }],
      sets: [],
    })
  })

  it('solo la ejecuta un proceso de sistema, no un usuario', async () => {
    await expect(
      conTransaccion((client) => client.query('select purgar_datos_vencidos()'), await idDeUsuarioDePrueba('admin'))
    ).rejects.toThrow('La purga solo la ejecuta un proceso de sistema')
  })
})

describe('POST /api/purgar-datos-vencidos', () => {
  it('sin el secreto del cron responde 401', async () => {
    const respuesta = await POST(new Request('http://localhost/api/purgar-datos-vencidos', { method: 'POST' }))
    expect(respuesta.status).toBe(401)
  })
})
