import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterEach } from 'vitest'
import {
  alternarActivoPersona,
  darDeBajaPersona,
  exportarDatosPersona,
  reactivarPersona,
  suprimirPersona,
} from '@/app/admin/personas/actions'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { accionComo } from '../setup/peticionComo'
import { crearPerfilDePrueba, idDeUsuarioDePrueba, personaIdDe } from '../setup/seedUsuarios'
import { conTransaccionPropietario } from '../setup/conTransaccionPropietario'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

// Feature #585 (épica #572 · Compliance RGPD): baja lógica, supresión con
// copia bloqueada y exportación de los datos de una persona.

const limpieza = registroDeLimpieza()
afterEach(() => limpieza.limpiar())

async function crearPersonaConCuenta(rol: 'entrenador' | 'deportista' | 'tutor' | 'admin' | 'secretaria' = 'entrenador') {
  const email = `baja-prueba-${randomUUID()}@test.local`
  const usuarioId = limpieza.usuario(await crearPerfilDePrueba(email, { rol, nombre: `Persona ${randomUUID()}` }))
  // La supresión borra la cuenta pero no la persona: hay que limpiarla aparte.
  const personaId = limpieza.persona(await personaIdDe(usuarioId))
  return { usuarioId, personaId, email }
}

async function consultar<T extends Record<string, unknown>>(sql: string, parametros: unknown[] = []): Promise<T[]> {
  const { rows } = await conTransaccionPropietario((client) => client.query<T>(sql, parametros))
  return rows
}

type CopiaBloqueada = {
  persona: { nombre: string }
  datos_federativos: { dni: string }
  usuarios: Record<string, unknown>[]
  motivos_asistencia: { motivo: string }[]
}

async function crearEquipoConAlta(personaId: string) {
  const equipoId = limpieza.equipo(randomUUID())
  await conTransaccionPropietario(async (client) => {
    await client.query('insert into equipos (id, nombre) values ($1, $2)', [equipoId, `Equipo baja ${equipoId}`])
    await client.query("insert into equipo_deportistas (persona_id, equipo_id, fecha_alta) values ($1, $2, '2020-01-01')", [
      personaId,
      equipoId,
    ])
  })
  return equipoId
}

describe('darDeBajaPersona', () => {
  it('fija la fecha de baja, desactiva la cuenta y cierra las altas en equipos', async () => {
    const { personaId, usuarioId } = await crearPersonaConCuenta('deportista')
    await crearEquipoConAlta(personaId)

    expect(await accionComo('admin', () => darDeBajaPersona(personaId))).toEqual({ ok: true })

    const [persona] = await consultar<{ fecha_baja: string | null }>('select fecha_baja::text from personas where id = $1', [personaId])
    expect(persona.fecha_baja).not.toBeNull()
    const [usuario] = await consultar<{ activo: boolean }>('select activo from usuarios where id = $1', [usuarioId])
    expect(usuario.activo).toBe(false)
    const altas = await consultar<{ fecha_baja: string | null }>(
      'select fecha_baja::text from equipo_deportistas where persona_id = $1',
      [personaId]
    )
    expect(altas.every((a) => a.fecha_baja === persona.fecha_baja)).toBe(true)
  })

  it('una secretaria puede dar de baja a un entrenador, pero no a un admin', async () => {
    const entrenador = await crearPersonaConCuenta('entrenador')
    const otroAdmin = await crearPersonaConCuenta('admin')

    expect(await accionComo('secretaria', () => darDeBajaPersona(entrenador.personaId))).toEqual({ ok: true })
    expect((await accionComo('secretaria', () => darDeBajaPersona(otroAdmin.personaId))).ok).toBe(false)
  })

  it('nadie puede darse de baja a sí mismo', async () => {
    const personaAdmin = await personaIdDe(await idDeUsuarioDePrueba('admin'))
    const resultado = await accionComo('admin', () => darDeBajaPersona(personaAdmin))
    expect(resultado).toEqual({ ok: false, error: 'No puedes darte de baja a ti mismo.' })
  })

  it('un entrenador no puede dar de baja a nadie', async () => {
    const { personaId } = await crearPersonaConCuenta('deportista')
    expect((await accionComo('entrenadorPrincipal', () => darDeBajaPersona(personaId))).ok).toBe(false)
  })
})

describe('reactivarPersona', () => {
  it('quita la baja y reactiva la cuenta', async () => {
    const { personaId, usuarioId } = await crearPersonaConCuenta()
    await accionComo('admin', () => darDeBajaPersona(personaId))

    expect(await accionComo('admin', () => reactivarPersona(personaId))).toEqual({ ok: true })

    const [fila] = await consultar<{ fecha_baja: string | null; activo: boolean }>(
      'select p.fecha_baja, u.activo from personas p join usuarios u on u.persona_id = p.id where u.id = $1',
      [usuarioId]
    )
    expect(fila).toEqual({ fecha_baja: null, activo: true })
  })

  it('de baja, la cuenta no se reactiva con el interruptor de la lista', async () => {
    const { personaId, usuarioId } = await crearPersonaConCuenta()
    await accionComo('admin', () => darDeBajaPersona(personaId))

    const resultado = await accionComo('admin', () => alternarActivoPersona(usuarioId, true))
    expect(resultado.ok).toBe(false)
  })
})

describe('suprimirPersona', () => {
  async function prepararPersonaCompleta() {
    const persona = await crearPersonaConCuenta('deportista')
    await conTransaccionPropietario(async (client) => {
      await client.query(
        "update personas set telefono = '600111222', email = 'contacto@test.local', direccion = 'C/ Falsa 1', fecha_nacimiento = '2000-05-05' where id = $1",
        [persona.personaId]
      )
      await client.query("insert into datos_federativos_persona (persona_id, dni) values ($1, '12345678Z')", [persona.personaId])
    })
    const equipoId = await crearEquipoConAlta(persona.personaId)
    const [evento] = await consultar<{ id: string }>(
      "insert into eventos (equipo_id, fecha_hora, tipo) values ($1, now() - interval '10 days', 'entrenamiento') returning id",
      [equipoId]
    )
    await conTransaccionPropietario((client) =>
      client.query(
        "insert into asistencias_evento (evento_id, deportista_id, estado, motivo) values ($1, $2, 'rechazado', 'Médico')",
        [evento.id, persona.personaId]
      )
    )
    const [original] = await consultar<{ nombre: string }>('select nombre from personas where id = $1', [persona.personaId])
    return { ...persona, nombre: original.nombre, eventoId: evento.id }
  }

  it('limpia también "ha cumplido 14 años" (feature #622)', async () => {
    const persona = await crearPersonaConCuenta('deportista')
    await conTransaccionPropietario((client) =>
      client.query('update personas set mayor_de_14_sin_fecha = true where id = $1', [persona.personaId])
    )

    expect(await accionComo('admin', () => suprimirPersona(persona.personaId))).toEqual({ ok: true })

    const [fila] = await consultar<{ mayor_de_14_sin_fecha: boolean }>(
      'select mayor_de_14_sin_fecha from personas where id = $1',
      [persona.personaId]
    )
    expect(fila.mayor_de_14_sin_fecha).toBe(false)
  })

  it('anonimiza a la persona, borra cuenta, roles y DNI, y conserva el histórico deportivo', async () => {
    const { personaId, usuarioId, nombre, eventoId } = await prepararPersonaCompleta()

    expect(await accionComo('admin', () => suprimirPersona(personaId))).toEqual({ ok: true })

    const [persona] = await consultar<Record<string, unknown>>(
      'select nombre, telefono, email, direccion, fecha_nacimiento, fecha_baja, suprimida_en from personas where id = $1',
      [personaId]
    )
    expect(persona).toMatchObject({ telefono: null, email: null, direccion: null, fecha_nacimiento: null })
    // personas.nombre es único: el principio del id lo distingue de otras suprimidas.
    expect(persona.nombre).toBe(`Persona suprimida · ${personaId.slice(0, 8)}`)
    expect(persona.fecha_baja).not.toBeNull()
    expect(persona.suprimida_en).not.toBeNull()

    expect(await consultar('select 1 from usuarios where id = $1', [usuarioId])).toHaveLength(0)
    expect(await consultar('select 1 from persona_roles where persona_id = $1', [personaId])).toHaveLength(0)
    expect(await consultar('select 1 from datos_federativos_persona where persona_id = $1', [personaId])).toHaveLength(0)

    // Histórico: la asistencia sigue, sin motivo; el alta en el equipo, cerrada.
    const asistencias = await consultar<{ estado: string; motivo: string | null }>(
      'select estado, motivo from asistencias_evento where evento_id = $1 and deportista_id = $2',
      [eventoId, personaId]
    )
    expect(asistencias).toEqual([{ estado: 'rechazado', motivo: null }])
    const altas = await consultar<{ fecha_baja: string | null }>('select fecha_baja from equipo_deportistas where persona_id = $1', [personaId])
    expect(altas).toHaveLength(1)
    expect(altas[0].fecha_baja).not.toBeNull()

    // Copia bloqueada con los datos originales, purgable a los 5 años.
    const [copia] = await consultar<{ datos: CopiaBloqueada; purgar_desde: string }>(
      'select datos, purgar_desde::text from datos_bloqueados_persona where persona_id = $1',
      [personaId]
    )
    expect(copia.datos.persona.nombre).toBe(nombre)
    expect(copia.datos.datos_federativos.dni).toBe('12345678Z')
    expect(copia.datos.usuarios[0].password_hash).toBeUndefined()
    expect(copia.datos.motivos_asistencia[0].motivo).toBe('Médico')
    expect(Number(copia.purgar_desde.slice(0, 4)) - Number(String(persona.fecha_baja).slice(0, 4))).toBe(5)
  })

  it('la auditoría registra la supresión sin copiar los datos que se suprimen', async () => {
    const { personaId, nombre } = await prepararPersonaCompleta()

    await accionComo('admin', () => suprimirPersona(personaId))

    // Solo las filas de la supresión (las de la siembra, como dueño, no tienen usuario).
    const filas = await consultar<{
      operacion: string
      tabla: string
      valores_anteriores: Record<string, string> | null
      usuario_id: string | null
    }>(
      `select operacion, tabla, valores_anteriores, usuario_id from auditoria_datos_personales
        where persona_id = $1 and usuario_id = $2 and operacion in ('UPDATE', 'DELETE', 'SUPRIMIR')`,
      [personaId, await idDeUsuarioDePrueba('admin')]
    )
    const supresion = filas.find((f) => f.operacion === 'SUPRIMIR')
    expect(supresion?.usuario_id).toBe(await idDeUsuarioDePrueba('admin'))
    const actualizacion = filas.find((f) => f.operacion === 'UPDATE' && f.tabla === 'personas')
    expect(actualizacion?.valores_anteriores?.nombre).toBe('[suprimido]')
    expect(JSON.stringify(filas)).not.toContain(nombre)
    expect(JSON.stringify(filas)).not.toContain('600111222')
  })

  it('la copia bloqueada no es accesible para la aplicación', async () => {
    const { personaId } = await crearPersonaConCuenta('deportista')
    await accionComo('admin', () => suprimirPersona(personaId))

    await expect(
      conTransaccion((client) => client.query('select * from datos_bloqueados_persona'), await idDeUsuarioDePrueba('admin'))
    ).rejects.toMatchObject({ code: '42501' })
  })

  it('una secretaria no puede suprimir', async () => {
    const { personaId } = await crearPersonaConCuenta('deportista')
    expect((await accionComo('secretaria', () => suprimirPersona(personaId))).ok).toBe(false)
    expect(await consultar('select 1 from personas where id = $1 and suprimida_en is null', [personaId])).toHaveLength(1)
  })

  it('no suprime a un administrador', async () => {
    const { personaId } = await crearPersonaConCuenta('admin')
    const resultado = await accionComo('admin', () => suprimirPersona(personaId))
    expect(resultado).toEqual({ ok: false, error: 'No se puede suprimir a un administrador: quítale antes el rol' })
  })

  it('no deja a una familia con hijos en activo sin ningún tutor', async () => {
    const tutor = await crearPersonaConCuenta('tutor')
    const hijo = await crearPersonaConCuenta('deportista')
    const [familia] = await consultar<{ id: string }>('insert into familias default values returning id')
    try {
      await conTransaccionPropietario(async (client) => {
        await client.query('insert into familia_tutores (familia_id, persona_id, es_contacto_principal) values ($1, $2, true)', [
          familia.id,
          tutor.personaId,
        ])
        await client.query('insert into familiares_deportista (familia_id, persona_deportista_id) values ($1, $2)', [
          familia.id,
          hijo.personaId,
        ])
      })

      const resultado = await accionComo('admin', () => suprimirPersona(tutor.personaId))
      expect(resultado.ok).toBe(false)

      // Con el hijo de baja, sí.
      await accionComo('admin', () => darDeBajaPersona(hijo.personaId))
      expect(await accionComo('admin', () => suprimirPersona(tutor.personaId))).toEqual({ ok: true })
    } finally {
      await conTransaccionPropietario(async (client) => {
        await client.query('delete from familias where id = $1', [familia.id])
        await client.query('delete from auditoria_datos_personales where registro_id = $1', [familia.id])
      })
    }
  })

  it('se pueden suprimir varias personas (personas.nombre es único)', async () => {
    const primera = await crearPersonaConCuenta('deportista')
    const segunda = await crearPersonaConCuenta('deportista')
    expect(await accionComo('admin', () => suprimirPersona(primera.personaId))).toEqual({ ok: true })
    expect(await accionComo('admin', () => suprimirPersona(segunda.personaId))).toEqual({ ok: true })
  })

  it('no se puede suprimir dos veces', async () => {
    const { personaId } = await crearPersonaConCuenta('deportista')
    await accionComo('admin', () => suprimirPersona(personaId))
    const resultado = await accionComo('admin', () => suprimirPersona(personaId))
    expect(resultado).toEqual({ ok: false, error: 'Los datos de esta persona ya están suprimidos' })
  })

  // Bugfix #886: las FK a `usuarios` del historial no impiden borrar la cuenta.
  it('suprime a un entrenador con cierres de pabellón y cambios de balones, y conserva el historial', async () => {
    const { personaId, usuarioId } = await crearPersonaConCuenta('entrenador')
    const pabellonId = limpieza.pabellon(randomUUID())
    const equipoId = limpieza.equipo(randomUUID())
    const sesionId = await conTransaccionPropietario(async (client) => {
      await client.query('insert into pabellones (id, nombre) values ($1, $2)', [pabellonId, `Pabellón supresión ${pabellonId}`])
      await client.query(
        `insert into cierres_pabellon (pabellon_id, fecha, asignado_a, estado, completado_en, completado_por)
         values ($1, '2020-01-01', $2, 'completado', now(), $2), ($1, '2020-01-02', $2, 'pendiente', null, null)`,
        [pabellonId, usuarioId]
      )
      await client.query('insert into equipos (id, nombre) values ($1, $2)', [equipoId, `Equipo supresión ${equipoId}`])
      const { rows: [evento] } = await client.query<{ id: string }>(
        "insert into eventos (equipo_id, fecha_hora, tipo) values ($1, now() - interval '10 days', 'entrenamiento') returning id",
        [equipoId]
      )
      const { rows: [sesion] } = await client.query<{ id: string }>(
        'insert into sesiones (evento_id, entrenador_asignado_id) values ($1, $2) returning id',
        [evento.id, usuarioId]
      )
      await client.query(
        "insert into historial_balones (sesion_id, campo, valor_anterior, valor_nuevo, cambiado_por) values ($1, 'balones_perdidos', 0, 1, $2)",
        [sesion.id, usuarioId]
      )
      return sesion.id
    })

    expect(await accionComo('admin', () => suprimirPersona(personaId))).toEqual({ ok: true })

    const cierres = await consultar<{ fecha: string; estado: string; asignado_a: string | null; completado_por: string | null }>(
      'select fecha::text, estado, asignado_a, completado_por from cierres_pabellon where pabellon_id = $1 order by fecha',
      [pabellonId]
    )
    expect(cierres).toEqual([
      { fecha: '2020-01-01', estado: 'completado', asignado_a: null, completado_por: null },
      { fecha: '2020-01-02', estado: 'pendiente', asignado_a: null, completado_por: null },
    ])
    const historial = await consultar<{ cambiado_por: string | null }>('select cambiado_por from historial_balones where sesion_id = $1', [
      sesionId,
    ])
    expect(historial).toEqual([{ cambiado_por: null }])
  })
})

describe('exportarDatosPersona', () => {
  it.each(['admin', 'secretaria'] as const)('%s exporta los datos en JSON y queda en la auditoría', async (usuario) => {
    const { personaId, email } = await crearPersonaConCuenta('deportista')
    await conTransaccionPropietario((client) =>
      client.query("insert into datos_federativos_persona (persona_id, dni) values ($1, '87654321X')", [personaId])
    )

    const resultado = await accionComo(usuario, () => exportarDatosPersona(personaId))

    expect(resultado.ok).toBe(true)
    if (!resultado.ok) return
    expect(resultado.nombreArchivo).toMatch(/\.json$/)
    const datos = JSON.parse(resultado.contenido)
    expect(datos.persona.id).toBe(personaId)
    // Es su propio dato: el DNI va completo.
    expect(datos.persona.dni).toBe('87654321X')
    expect(datos.cuentas[0].email).toBe(email)
    expect(datos.cuentas[0].password_hash).toBeUndefined()
    expect(datos.roles).toEqual(['deportista'])

    const auditoria = await consultar<{ usuario_id: string }>(
      "select usuario_id from auditoria_datos_personales where persona_id = $1 and operacion = 'EXPORTAR'",
      [personaId]
    )
    expect(auditoria).toEqual([{ usuario_id: await idDeUsuarioDePrueba(usuario) }])
  })

  it('un entrenador no puede exportar', async () => {
    const { personaId } = await crearPersonaConCuenta('deportista')
    expect((await accionComo('entrenadorPrincipal', () => exportarDatosPersona(personaId))).ok).toBe(false)
  })
})
