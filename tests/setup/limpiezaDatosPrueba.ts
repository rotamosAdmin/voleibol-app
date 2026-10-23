import { borrarAuditoriaDePrueba, borrarUsuariosDePrueba } from './seedUsuarios'
import { conTransaccionPropietario } from './conTransaccionPropietario'

// Techdebt #296: los tests de tests/lib, tests/rpc y tests/api insertan
// equipos, pabellones/canchas e incidencias directamente contra Supabase
// local sin borrarlos después — a diferencia de tests/setup/seedUsuarios.ts,
// que sí borra los usuarios de prueba que crea. Con 34 ficheros haciéndolo,
// la base local acumulaba miles de filas basura (más de 6000 equipos, más de
// 5000 pabellones, casi 1000 incidencias) hasta hacer ilegible el cuadrante
// al probar la app a mano. Estas funciones son el equivalente de
// `borrarUsuarioDePrueba` para esas tres tablas.
//
// Techdebt #368: registroDeLimpieza() también admite `usuario()`, delegando
// en `borrarUsuarioDePrueba`. No porque falte una función de borrado para
// usuarios (ya existía) sino porque varios ficheros llamaban a
// `crearPerfilDePrueba()` y dejaban la limpieza como última línea del `it`,
// sin `try/finally` — si un `expect()` intermedio fallaba, esa limpieza no
// llegaba a ejecutarse nunca y el perfil de prueba quedaba huérfano en la
// base local. Registrar el id nada más crearlo (como ya hacían `equipo()`/
// `pabellon()`) hace que un `afterAll(() => limpieza.limpiar())` lo borre
// pase lo que pase dentro del `it`.

/**
 * Borra un equipo de prueba, junto con todo lo que impediría borrarlo por FK
 * ON DELETE RESTRICT (eventos —de donde cuelgan sesiones y partidos—,
 * horarios_planificados, equipo_deportistas). El resto de dependientes
 * (historial_balones, historial_reasignaciones, historial_cancelaciones,
 * incidencias con sesion_id/partido_id, equipo_deportista_posiciones,
 * horarios_ocurrencias_canceladas) caen solos vía ON DELETE CASCADE al
 * borrar eventos/horarios_planificados/equipo_deportistas.
 *
 * Se borra `horarios_planificados` ANTES que `eventos`, y se
 * reintenta ante un 23503 (foreign_key_violation): varios ficheros de test
 * comparten el entrenador de prueba `principal@test.local` como
 * `entrenador_habitual_id`/`entrenador_principal_id`, y funciones como
 * `asegurarSesionesDeHoy()` barren TODOS sus horarios sin acotar por equipo
 * — bajo ejecución en paralelo (`maxWorkers`), otro fichero puede regenerar
 * una sesión para este equipo justo entre el borrado de `sesiones` y el de
 * `equipos`. Borrar el horario primero corta la fuente antes de tiempo;
 * el reintento cubre el resto de la ventana de carrera.
 *
 * Issue #507: `mensajes_equipo` ya no tiene `equipo_id` propio (vive en la
 * tabla puente `mensajes_equipo_destinatarios`, que sí cae en cascada al
 * borrar el equipo) — sin este borrado explícito, el contenido del mensaje
 * se quedaría huérfano en la tabla, la misma acumulación de basura que
 * motivó la #296. Solo se borra si no lo comparte con otro equipo todavía
 * vivo (`not exists` sobre cualquier otro destinatario); si lo comparte, el
 * equipo que falte por borrar se encarga en su propio turno.
 */
export async function borrarEquipoDePrueba(equipoId: string): Promise<void> {
  await borrarEquiposDePrueba([equipoId])
}

/** Techdebt #727: `borrarEquipoDePrueba` en lote, con una sola transacción. */
async function borrarEquiposDePrueba(equipoIds: string[]): Promise<void> {
  if (equipoIds.length === 0) return
  const intentosMaximos = 3
  for (let intento = 1; intento <= intentosMaximos; intento++) {
    try {
      await conTransaccionPropietario(async (client) => {
        // Feature #637: la cancelación de una ocurrencia de horario no tiene
        // sesion_id (lo único en CASCADE) — equipo/horario/cancha son SET
        // NULL, así que sin esto la fila sobrevive al equipo.
        await client.query(
          `delete from historial_cancelaciones
            where equipo_id = any($1::uuid[])
               or horario_planificado_id in (select id from horarios_planificados where equipo_id = any($1::uuid[]))`,
          [equipoIds]
        )
        await client.query('delete from horarios_planificados where equipo_id = any($1::uuid[])', [equipoIds])
        // Issue #325 (Fase 3, contract): eventos.equipo_id es ON DELETE
        // RESTRICT; sesiones ya no tiene equipo_id propio (vive en eventos)
        // y cae en cascada al borrar el evento (sesiones.evento_id ON
        // DELETE CASCADE). Issue #345: partidos también cuelga de eventos
        // ahora (partidos.evento_id ON DELETE CASCADE), mismo motivo — basta
        // con borrar eventos.
        await client.query('delete from eventos where equipo_id = any($1::uuid[])', [equipoIds])
        await client.query('delete from equipo_deportistas where equipo_id = any($1::uuid[])', [equipoIds])
        await client.query(
          `delete from mensajes_equipo
            where id in (select mensaje_id from mensajes_equipo_destinatarios where equipo_id = any($1::uuid[]))
              and not exists (
                select 1 from mensajes_equipo_destinatarios d2
                 where d2.mensaje_id = mensajes_equipo.id and d2.equipo_id <> all($1::uuid[])
              )`,
          [equipoIds]
        )
        await client.query('delete from equipos where id = any($1::uuid[])', [equipoIds])
      })
      return
    } catch (error) {
      if ((error as { code?: string }).code !== '23503' || intento === intentosMaximos) throw error
    }
  }
}

/**
 * Borra un pabellón de prueba y sus canchas. `incidencias.pabellon_id` y
 * `incidencias.cancha_id` son ON DELETE SET NULL (no CASCADE): sin este
 * borrado explícito quedarían huérfanas en vez de desaparecer, que es
 * exactamente el síntoma que motivó la #296. `canchas` sí cae en cascada al
 * borrar el pabellón (canchas_pabellon_id_fkey ON DELETE CASCADE), pero sus
 * dependientes con RESTRICT (eventos —de donde cuelgan sesiones y
 * partidos—, horarios_planificados) hay que borrarlos antes o el DELETE del
 * pabellón falla. Igual que en `borrarIncidenciaDePrueba`, el trigger
 * `al_borrar_incidencia_borrar_operacion` se encarga solo de la `operacion`
 * de cada incidencia borrada aquí.
 */
export async function borrarPabellonDePrueba(pabellonId: string): Promise<void> {
  await borrarPabellonesDePrueba([pabellonId])
}

/** Techdebt #727: `borrarPabellonDePrueba` en lote, con una sola transacción. */
async function borrarPabellonesDePrueba(pabellonIds: string[]): Promise<void> {
  if (pabellonIds.length === 0) return
  const intentosMaximos = 3
  for (let intento = 1; intento <= intentosMaximos; intento++) {
    try {
      await conTransaccionPropietario(async (client) => {
        const { rows } = await client.query<{ id: string }>(
          'select id from canchas where pabellon_id = any($1::uuid[])',
          [pabellonIds]
        )
        const canchaIds = rows.map((r) => r.id)
        await client.query('delete from incidencias where pabellon_id = any($1::uuid[]) or cancha_id = any($2::uuid[])', [
          pabellonIds,
          canchaIds,
        ])
        // Feature #637: mismo motivo que en borrarEquipoDePrueba.
        await client.query('delete from historial_cancelaciones where cancha_id = any($1::uuid[])', [canchaIds])
        await client.query('delete from horarios_planificados where cancha_id = any($1::uuid[])', [canchaIds])
        // Issue #325 (Fase 3, contract) / #345: mismo motivo que en
        // borrarEquipoDePrueba — sesiones y partidos caen en cascada al
        // borrar eventos.
        // Feature #841: un partido también puede ocupar el pabellón entero
        // (eventos.pabellon_id, ON DELETE RESTRICT) o varias canchas
        // (evento_canchas, que cae en cascada al borrar el evento).
        await client.query(
          `delete from eventos
            where cancha_id = any($1::uuid[]) or pabellon_id = any($2::uuid[])
               or id in (select evento_id from evento_canchas where cancha_id = any($1::uuid[]))`,
          [canchaIds, pabellonIds]
        )
        await client.query('delete from pabellones where id = any($1::uuid[])', [pabellonIds])
      })
      return
    } catch (error) {
      if ((error as { code?: string }).code !== '23503' || intento === intentosMaximos) throw error
    }
  }
}

/**
 * Borra una incidencia de prueba creada suelta (no ligada a una sesión/partido que ya la arrastre en cascada).
 * El trigger `al_borrar_incidencia_borrar_operacion` (`borrar_operacion_de_incidencia()`,
 * techdebt #332) borra sola la `operacion` que la respalda — no hace falta
 * duplicar ese borrado aquí.
 */
async function borrarIncidenciasDePrueba(incidenciaIds: string[]): Promise<void> {
  if (incidenciaIds.length === 0) return
  await conTransaccionPropietario((client) =>
    client.query('delete from incidencias where id = any($1::uuid[])', [incidenciaIds])
  )
}

/**
 * Borra una operación de prueba insertada directamente en "operaciones"
 * (issue #334: tarea es el primer tipo que no cuelga de una incidencia, así
 * que no cae en cascada al borrar nada). `incidencias.operacion_id` es
 * ON DELETE SET NULL, no CASCADE, así que este borrado es seguro sin más
 * pasos previos — a diferencia de `borrarEquipoDePrueba`/`borrarPabellonDePrueba`.
 */
async function borrarOperacionesDePrueba(operacionIds: string[]): Promise<void> {
  if (operacionIds.length === 0) return
  await conTransaccionPropietario((client) =>
    client.query('delete from operaciones where id = any($1::uuid[])', [operacionIds])
  )
}

/**
 * Borra una temporada de prueba (issue #263). `equipos.temporada_id` es
 * `NOT NULL` con `ON DELETE RESTRICT`. Los equipos que la propia llamadora
 * registró ya se han borrado antes (`limpiar()` ejecuta `equipos` antes que
 * `temporadas`) — pero un test que active esta temporada de prueba (para
 * probar `activarTemporada`) la convierte, mientras dura esa ventana, en el
 * `DEFAULT` de `equipos.temporada_id` para TODO equipo nuevo, incluidos los
 * que cree cualquier otro fichero de test corriendo en paralelo
 * (`maxWorkers`) sin indicar temporada explícita — verificado en la práctica
 * (fallo real de la suite completa, no solo teórico). Cualquier equipo que
 * siga apuntando aquí a estas alturas no es de esta llamadora (la suya ya se
 * borró), así que reasignarlo a la temporada activa real antes de borrar es
 * seguro: su propio test seguirá pudiendo borrarlo después sin que le
 * importe a qué temporada apunte. El reintento ante 23503 (mismo patrón que
 * `borrarEquipoDePrueba`/`borrarPabellonDePrueba`) cubre el resto —
 * la ventana microscópica entre la reasignación y el borrado, dentro de la
 * misma transacción.
 */
async function borrarTemporadasDePrueba(temporadaIds: string[]): Promise<void> {
  if (temporadaIds.length === 0) return
  const intentosMaximos = 3
  for (let intento = 1; intento <= intentosMaximos; intento++) {
    try {
      await conTransaccionPropietario(async (client) => {
        await client.query(
          'update equipos set temporada_id = temporada_activa_id() where temporada_id = any($1::uuid[])',
          [temporadaIds]
        )
        await client.query('delete from temporadas where id = any($1::uuid[])', [temporadaIds])
      })
      return
    } catch (error) {
      if ((error as { code?: string }).code !== '23503' || intento === intentosMaximos) throw error
    }
  }
}

/**
 * Borra una competición de prueba (issue #358). `clasificaciones` e
 * `historial_sincronizaciones_competicion` caen en cascada
 * (`ON DELETE CASCADE` sobre `competicion_id`, migrations/
 * 1790013705627_357-modelo-datos-competiciones.sql); `partidos.competicion_id`
 * es `ON DELETE SET NULL`, así que no hace falta tocar `partidos`/`eventos`
 * aquí — los borra `borrarEquipoDePrueba` si el test también creó su propio
 * equipo (`competiciones.equipo_id` es `ON DELETE CASCADE`, por eso conviene
 * borrar la competición antes que el equipo si ambas son de prueba).
 */
async function borrarCompeticionesDePrueba(competicionIds: string[]): Promise<void> {
  if (competicionIds.length === 0) return
  await conTransaccionPropietario((client) =>
    client.query('delete from competiciones where id = any($1::uuid[])', [competicionIds])
  )
}

/**
 * Bugfix #948: las ligas que crean los tests de ligas llevan este `logo_url`
 * ficticio y un `code` que empieza por `liga-`; es lo que reconoce
 * `restosDeLigasDePrueba` para limpiar las que dejó una ejecución cortada.
 */
export const LOGO_URL_LIGA_DE_PRUEBA = 'http://x/l.png'

/**
 * Feature #829/#830: borra las ediciones de las ligas de prueba y lo que
 * cuelga de ellas. Los partidos y las jornadas apuntan a participantes y
 * pabellones sin ON DELETE, así que se borran primero; participantes y
 * pabellones de la edición caen en cascada con ella.
 */
async function borrarEdicionesDeLigasDePrueba(ligaIds: string[]): Promise<void> {
  if (ligaIds.length === 0) return
  await conTransaccionPropietario(async (client) => {
    const ediciones = 'select id from liga_ediciones where proveedor_id = any($1::uuid[])'
    await client.query(`delete from liga_partidos where edicion_id in (${ediciones})`, [ligaIds])
    await client.query(`delete from liga_jornadas where edicion_id in (${ediciones})`, [ligaIds])
    await client.query('delete from liga_ediciones where proveedor_id = any($1::uuid[])', [ligaIds])
  })
}

async function borrarProveedoresDeLigasDePrueba(ligaIds: string[]): Promise<void> {
  if (ligaIds.length === 0) return
  await conTransaccionPropietario((client) =>
    client.query('delete from proveedores_competicion where id = any($1::uuid[]) and tipo = $2', [ligaIds, 'liga'])
  )
}

export type RestoDeLigaDePrueba = { id: string; code: string; nombre: string; creada_en: string; ediciones: number }

/** Bugfix #948: ligas de prueba que siguen en la base (solo lee). */
export async function restosDeLigasDePrueba(): Promise<RestoDeLigaDePrueba[]> {
  const { rows } = await conTransaccionPropietario((client) =>
    client.query<RestoDeLigaDePrueba>(
      `select pc.id, pc.code, pc.nombre, pc.created_at::text as creada_en,
              (select count(*)::int from liga_ediciones e where e.proveedor_id = pc.id) as ediciones
         from proveedores_competicion pc
        where pc.tipo = 'liga' and pc.logo_url = $1 and pc.code like 'liga-%'
        order by pc.created_at`,
      [LOGO_URL_LIGA_DE_PRUEBA]
    )
  )
  return rows
}

/**
 * Bugfix #948: borra ligas de prueba (y sus ediciones) de ejecuciones que no
 * llegaron a limpiar. Lo usa `npm run limpiar:restos-prueba`. Solo borra las
 * ligas cuyos ids se pasan; quien llama los obtiene de `restosDeLigasDePrueba`.
 */
export async function borrarLigasDePrueba(ligaIds: string[]): Promise<void> {
  await borrarEdicionesDeLigasDePrueba(ligaIds)
  // `temporada_organizadores` (RESTRICT sobre el proveedor): en una liga de prueba solo la crean los tests.
  if (ligaIds.length > 0) {
    await conTransaccionPropietario((client) =>
      client.query('delete from temporada_organizadores where proveedor_id = any($1::uuid[])', [ligaIds])
    )
  }
  await borrarProveedoresDeLigasDePrueba(ligaIds)
}

/**
 * Feature #637: borra una familia de prueba. `familia_tutores` y
 * `familiares_deportista` caen en cascada; las personas (tutores e hijos)
 * no — se registran aparte con `persona()`/`usuario()`. Las filas de
 * auditoría de la propia familia (alta, cambios y borrado) no llevan
 * `persona_id`, así que `borrarAuditoriaDePrueba` no las alcanza: se
 * borran aquí por `registro_id`, en su propia transacción como allí.
 */
export async function borrarFamiliaDePrueba(familiaId: string): Promise<void> {
  await borrarFamiliasDePrueba([familiaId])
}

async function borrarFamiliasDePrueba(familiaIds: string[]): Promise<void> {
  if (familiaIds.length === 0) return
  await conTransaccionPropietario((client) =>
    client.query('delete from familias where id = any($1::uuid[])', [familiaIds])
  )
  await conTransaccionPropietario((client) =>
    client.query("delete from auditoria_datos_personales where tabla = 'familias' and registro_id = any($1::uuid[])", [
      familiaIds,
    ])
  )
}

/**
 * Borra personas de prueba sin cuenta (feature #579: deportista menor de
 * 14). `persona_roles`, `equipo_deportistas`, `familiares_deportista` y
 * `asistencias_evento` caen en cascada. Las personas con cuenta se limpian
 * con `usuario()`.
 */
async function borrarPersonasDePrueba(personaIds: string[]): Promise<void> {
  if (personaIds.length === 0) return
  await conTransaccionPropietario(async (client) => {
    // Feature #646: `operaciones.persona_id` es ON DELETE SET NULL.
    await client.query('delete from operaciones where persona_id = any($1::uuid[])', [personaIds])
    await client.query('delete from personas where id = any($1::uuid[])', [personaIds])
  })
  await borrarAuditoriaDePrueba(personaIds)
}

/**
 * Registro de limpieza para un fichero de test: cada `crearXDePrueba()`
 * anota el id que acaba de crear (normalmente envolviendo su `return`), y un
 * único `afterAll` (o `afterEach`, si el fichero crea datos nuevos en cada
 * `it` y prefiere no acumularlos hasta el final) llama a `limpiar()`.
 *
 * Uso típico:
 *   const limpieza = registroDeLimpieza()
 *   afterAll(() => limpieza.limpiar())
 *   async function crearEquipoDePrueba() {
 *     const id = randomUUID()
 *     await admin.from('equipos').insert({ id, nombre: `Equipo de prueba ${id}` })
 *     return limpieza.equipo(id)
 *   }
 */
/**
 * Feature #637: hora actual de la base de datos (no del proceso de Node,
 * para no depender de que ambos relojes coincidan). Sirve para borrar al
 * final de un fichero las filas que la acción probada escribe sobre datos
 * que no son de prueba (p. ej. el historial de sincronización de TODAS las
 * competiciones activas): los ficheros de integración corren en serie
 * (`maxWorkers: 1`), así que "creado desde el inicio del fichero" solo
 * captura lo de ese fichero.
 */
export async function marcaDeTiempoBD(): Promise<string> {
  const { rows } = await conTransaccionPropietario((client) => client.query<{ ahora: string }>('select now()::text as ahora'))
  return rows[0].ahora
}

/** Borra el historial de sincronización de competiciones escrito desde `desde` (ver `marcaDeTiempoBD`). */
export async function borrarSincronizacionesDesde(desde: string): Promise<void> {
  await conTransaccionPropietario((client) =>
    client.query('delete from historial_sincronizaciones_competicion where creado_en >= $1', [desde])
  )
}

/**
 * Feature #637: `sincronizarCompeticionesActivas()` y la ruta del cron
 * recorren TODAS las competiciones activas, no solo las de prueba — con la
 * federación simulada, una competición real de la base local acaba en
 * `estado_sync = 'error'`. Guarda el estado de sincronización de las
 * competiciones que ya existen y devuelve la función que lo restaura.
 */
export async function guardarEstadoCompeticiones(): Promise<() => Promise<void>> {
  const { rows } = await conTransaccionPropietario((client) =>
    client.query<{ id: string; estado_sync: string; ultimo_error: string | null; ultima_sincronizacion_en: string | null; updated_at: string }>(
      'select id, estado_sync, ultimo_error, ultima_sincronizacion_en, updated_at from competiciones'
    )
  )
  return async () => {
    await conTransaccionPropietario(async (client) => {
      for (const c of rows) {
        await client.query(
          `update competiciones
              set estado_sync = $2, ultimo_error = $3, ultima_sincronizacion_en = $4, updated_at = $5
            where id = $1`,
          [c.id, c.estado_sync, c.ultimo_error, c.ultima_sincronizacion_en, c.updated_at]
        )
      }
    })
  }
}

type ConfiguracionDePrueba = Record<string, string | string[]>

/**
 * Feature #751: deja los datos del club de un organizador en una temporada
 * (`temporada_organizadores`) — `null` lo deshabilita — y devuelve la
 * función que restaura la fila que había, o la borra si no había ninguna.
 * Sin `temporadaId`, la temporada activa: la de los equipos de prueba
 * creados sin temporada explícita. Usar vía `registroDeLimpieza().organizador()`.
 */
async function fijarOrganizadorDePrueba(
  proveedorCode: string,
  configuracion: ConfiguracionDePrueba | null,
  temporadaId?: string
): Promise<() => Promise<void>> {
  return conTransaccionPropietario(async (client) => {
    const { rows } = await client.query<{ temporada_id: string; proveedor_id: string }>(
      `select t.id as temporada_id, pc.id as proveedor_id
         from temporadas t, proveedores_competicion pc
        where pc.code = $1 and (($2::uuid is null and t.activa = true) or t.id = $2::uuid)`,
      [proveedorCode, temporadaId ?? null]
    )
    if (!rows[0]) throw new Error(`No hay temporada ${temporadaId ?? 'activa'} o proveedor '${proveedorCode}' para el organizador de prueba.`)
    const { temporada_id: temporada, proveedor_id: proveedor } = rows[0]

    const { rows: previas } = await client.query<{ configuracion: ConfiguracionDePrueba; updated_at: string }>(
      'select configuracion, updated_at from temporada_organizadores where temporada_id = $1 and proveedor_id = $2',
      [temporada, proveedor]
    )
    const previa = previas[0] ?? null

    if (configuracion) {
      await client.query(
        `insert into temporada_organizadores (temporada_id, proveedor_id, configuracion, club_id)
         values ($1, $2, $3, (select club_id from temporadas where id = $1))
         on conflict (temporada_id, proveedor_id) do update set configuracion = excluded.configuracion`,
        [temporada, proveedor, JSON.stringify(configuracion)]
      )
    } else {
      await client.query('delete from temporada_organizadores where temporada_id = $1 and proveedor_id = $2', [temporada, proveedor])
    }

    return async () => {
      await conTransaccionPropietario(async (c) => {
        if (!previa) {
          await c.query('delete from temporada_organizadores where temporada_id = $1 and proveedor_id = $2', [temporada, proveedor])
          return
        }
        await c.query(
          `insert into temporada_organizadores (temporada_id, proveedor_id, configuracion, updated_at, club_id)
           select $1, $2, $3, $4, club_id from temporadas where id = $1
           on conflict (temporada_id, proveedor_id) do update set configuracion = excluded.configuracion, updated_at = excluded.updated_at`,
          [temporada, proveedor, JSON.stringify(previa.configuracion), previa.updated_at]
        )
      })
    }
  })
}

export function registroDeLimpieza() {
  const restauraciones: (() => Promise<void>)[] = []
  const equipos: string[] = []
  const pabellones: string[] = []
  const incidencias: string[] = []
  const temporadas: string[] = []
  const operaciones: string[] = []
  const competiciones: string[] = []
  const usuarios: string[] = []
  const personas: string[] = []
  const familias: string[] = []
  const mensajes: string[] = []
  const patrocinadores: string[] = []
  const ligas: string[] = []
  return {
    equipo(id: string): string {
      equipos.push(id)
      return id
    },
    usuario(id: string): string {
      usuarios.push(id)
      return id
    },
    persona(id: string): string {
      personas.push(id)
      return id
    },
    familia(id: string): string {
      familias.push(id)
      return id
    },
    /** Feature #637: un mensaje sin destinatario no lo alcanza `borrarEquipoDePrueba`. */
    mensaje(id: string): string {
      mensajes.push(id)
      return id
    },
    /** Feature #812: un patrocinador no cuelga de nada que se borre con otro tipo. */
    patrocinador(id: string): string {
      patrocinadores.push(id)
      return id
    },
    /** Feature #828: una liga es una fila de `proveedores_competicion` (sus ediciones caen en cascada). */
    liga(id: string): string {
      ligas.push(id)
      return id
    },
    competicion(id: string): string {
      competiciones.push(id)
      return id
    },
    pabellon(id: string): string {
      pabellones.push(id)
      return id
    },
    incidencia(id: string): string {
      incidencias.push(id)
      return id
    },
    temporada(id: string): string {
      temporadas.push(id)
      return id
    },
    operacion(id: string): string {
      operaciones.push(id)
      return id
    },
    /**
     * Feature #751: fija los datos del club de un organizador en una
     * temporada (la activa por defecto; `null` lo deshabilita) y deja
     * registrado cómo devolver la fila a su estado previo.
     */
    async organizador(proveedorCode: string, configuracion: ConfiguracionDePrueba | null, temporadaId?: string): Promise<void> {
      restauraciones.push(await fijarOrganizadorDePrueba(proveedorCode, configuracion, temporadaId))
    },
    async limpiar(): Promise<void> {
      // Feature #751: primero las filas de temporada_organizadores, en orden
      // inverso (la última restauración deja el estado más antiguo), antes de
      // borrar las temporadas de prueba.
      for (const restaurar of restauraciones.splice(0).reverse()) await restaurar()
      // (las restauraciones sí abortan: sin ellas las temporadas de prueba no caen)
      // Techdebt #727: cada tipo se borra en lote (una transacción por tipo,
      // no por fila), en el mismo orden de siempre entre tipos.
      // Feature #829: participantes y pabellones de una edición apuntan a equipos y pabellones (RESTRICT):
      // las ediciones de las ligas de prueba caen antes que ellos (y arrastran sus filas en cascada).
      // Feature #830: los partidos y las jornadas apuntan a participantes y pabellones sin ON DELETE
      // (la app los protege así); Postgres no los borra en cascada antes de comprobar esas FK, así que
      // se borran primero, en el orden que la app nunca necesita (no borra ediciones).
      //
      // Bugfix #948: cada paso se intenta aunque falle uno anterior (un fallo al
      // borrar equipos no puede dejar la liga ni lo que viene después sin
      // borrar) y el primer error se relanza al final, para que el `afterAll`
      // siga fallando a la vista.
      const errores: unknown[] = []
      const intentar = async (paso: () => Promise<void>) => {
        try {
          await paso()
        } catch (error) {
          errores.push(error)
        }
      }
      const ligasPendientes = ligas.splice(0)
      const patrocinadoresPendientes = patrocinadores.splice(0)
      const mensajesPendientes = mensajes.splice(0)
      await intentar(() => borrarEdicionesDeLigasDePrueba(ligasPendientes))
      await intentar(() => borrarIncidenciasDePrueba(incidencias.splice(0)))
      await intentar(() => borrarCompeticionesDePrueba(competiciones.splice(0)))
      await intentar(() => borrarEquiposDePrueba(equipos.splice(0)))
      await intentar(() => borrarPabellonesDePrueba(pabellones.splice(0)))
      await intentar(() => borrarTemporadasDePrueba(temporadas.splice(0)))
      await intentar(() => borrarOperacionesDePrueba(operaciones.splice(0)))
      // Tras las temporadas de prueba: `temporada_organizadores` (RESTRICT sobre el proveedor) cae con ellas.
      await intentar(() => borrarProveedoresDeLigasDePrueba(ligasPendientes))
      await intentar(() => borrarFamiliasDePrueba(familias.splice(0)))
      if (patrocinadoresPendientes.length > 0) {
        await intentar(() =>
          conTransaccionPropietario((client) =>
            client.query('delete from patrocinadores where id = any($1::uuid[])', [patrocinadoresPendientes])
          ).then(() => undefined)
        )
      }
      if (mensajesPendientes.length > 0) {
        await intentar(() =>
          conTransaccionPropietario((client) =>
            client.query('delete from mensajes_equipo where id = any($1::uuid[])', [mensajesPendientes])
          ).then(() => undefined)
        )
      }
      await intentar(() => borrarUsuariosDePrueba(usuarios.splice(0)))
      await intentar(() => borrarPersonasDePrueba(personas.splice(0)))
      if (errores.length === 1) throw errores[0]
      if (errores.length > 1) throw new AggregateError(errores, 'limpiar() falló en varios pasos')
    },
  }
}
