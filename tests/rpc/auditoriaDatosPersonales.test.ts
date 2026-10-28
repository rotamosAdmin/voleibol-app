import { randomUUID } from 'node:crypto'
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { conTransaccion, conTransaccionSistema } from '@/lib/db/conTransaccion'
import { borrarAuditoriaDePrueba, crearPerfilDePrueba, personaIdDe } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'
import { conTransaccionPropietario } from '../setup/conTransaccionPropietario'

// Feature #584: los triggers de `auditoria_datos_personales` registran quién
// cambió qué en las tablas de datos personales, con el DNI enmascarado y sin
// el hash de la contraseña; la app solo puede leer la tabla (admin de su
// club), nunca escribirla.
//
// Ojo (mismo aviso que tests/rpc/rlsReal.test.ts): `club_unico_id()` no tiene
// orden. Los usuarios del club A se crean antes que el club B, y todo lo que
// se siembra después lleva `club_id` explícito.

const limpieza = registroDeLimpieza()

let clubA: string
let clubB: string
let usuarioAdmin: string
let usuarioSecretaria: string
let usuarioAdminB: string
let personaAdminB: string

interface FilaAuditoria {
  club_id: string
  usuario_id: string | null
  contexto: string
  tabla: string
  registro_id: string
  persona_id: string | null
  operacion: string
  valores_anteriores: Record<string, unknown> | null
  valores_nuevos: Record<string, unknown> | null
}

async function auditoriaDe(personaId: string): Promise<FilaAuditoria[]> {
  const { rows } = await conTransaccionPropietario((client) =>
    client.query<FilaAuditoria>(
      `select club_id, usuario_id, contexto, tabla, registro_id, persona_id, operacion,
              valores_anteriores, valores_nuevos
         from auditoria_datos_personales
        where persona_id = $1
        order by creado_en, tabla`,
      [personaId]
    )
  )
  return rows
}

/** Persona del club A creada por el admin a través de la app (contexto `usuario`). */
async function crearPersonaComoAdmin(): Promise<string> {
  return limpieza.persona(
    await conTransaccion(async (client) => {
      const { rows } = await client.query<{ id: string }>(
        `insert into personas (nombre_pila, primer_apellido, club_id) values ($1, '', $2) returning id`,
        [`Auditoría ${randomUUID()}`, clubA]
      )
      return rows[0].id
    }, usuarioAdmin)
  )
}

beforeAll(async () => {
  usuarioAdmin = limpieza.usuario(
    await crearPerfilDePrueba(`auditoria-admin-${randomUUID()}@test.local`, { rol: 'admin' })
  )
  usuarioSecretaria = limpieza.usuario(
    await crearPerfilDePrueba(`auditoria-secretaria-${randomUUID()}@test.local`, { rol: 'secretaria' })
  )
  const personaAdmin = await personaIdDe(usuarioAdmin)

  await conTransaccionPropietario(async (client) => {
    clubA = (await client.query<{ id: string }>('select club_id as id from personas where id = $1', [personaAdmin]))
      .rows[0].id
    clubB = (
      await client.query<{ id: string }>(
        'insert into clubes (nombre, nombre_corto) values ($1, $1) returning id', [
        `Club auditoría ${randomUUID()}`,
      ])
    ).rows[0].id
    personaAdminB = (
      await client.query<{ id: string }>(`insert into personas (nombre_pila, primer_apellido, club_id) values ($1, '', $2) returning id`, [
        `Auditoría admin club B ${randomUUID()}`,
        clubB,
      ])
    ).rows[0].id
    usuarioAdminB = (
      await client.query<{ id: string }>('insert into usuarios (persona_id, email) values ($1, $2) returning id', [
        personaAdminB,
        `auditoria-admin-b-${randomUUID()}@test.local`,
      ])
    ).rows[0].id
    await client.query("insert into persona_roles (persona_id, rol, club_id) values ($1, 'admin', $2)", [
      personaAdminB,
      clubB,
    ])
  })
})

afterAll(async () => {
  await conTransaccionPropietario(async (client) => {
    await client.query('delete from usuarios where id = $1', [usuarioAdminB])
    await client.query('delete from personas where id = $1', [personaAdminB])
    await client.query('delete from clubes where id = $1', [clubB])
  })
  await borrarAuditoriaDePrueba(personaAdminB)
  await limpieza.limpiar()
})

describe('auditoría de datos personales: triggers', () => {
  it('registra alta, cambio y baja de una persona con quién, club y valores', async () => {
    const personaId = await crearPersonaComoAdmin()
    await conTransaccion(
      (client) => client.query('update personas set telefono = $2 where id = $1', [personaId, '600000000']),
      usuarioAdmin
    )
    await conTransaccion((client) => client.query('delete from personas where id = $1', [personaId]), usuarioAdmin)

    const filas = await auditoriaDe(personaId)
    expect(filas.map((f) => f.operacion)).toEqual(['INSERT', 'UPDATE', 'DELETE'])
    for (const fila of filas) {
      expect(fila).toMatchObject({
        club_id: clubA,
        usuario_id: usuarioAdmin,
        contexto: 'usuario',
        tabla: 'personas',
        registro_id: personaId,
      })
    }
    const [alta, cambio, baja] = filas
    expect(alta.valores_anteriores).toBeNull()
    expect(alta.valores_nuevos).toMatchObject({ id: personaId, telefono: null })
    // En un UPDATE solo las columnas que cambian.
    expect(cambio.valores_anteriores).toEqual({ telefono: null })
    expect(cambio.valores_nuevos).toEqual({ telefono: '600000000' })
    expect(baja.valores_anteriores).toMatchObject({ id: personaId, telefono: '600000000' })
    expect(baja.valores_nuevos).toBeNull()
  })

  it('el DNI queda siempre enmascarado', async () => {
    const personaId = await crearPersonaComoAdmin()
    await conTransaccion(async (client) => {
      await client.query('insert into datos_federativos_persona (persona_id, dni) values ($1, $2)', [
        personaId,
        '12345678A',
      ])
      await client.query('update datos_federativos_persona set dni = $2 where persona_id = $1', [
        personaId,
        '87654321B',
      ])
    }, usuarioAdmin)

    const filas = (await auditoriaDe(personaId)).filter((f) => f.tabla === 'datos_federativos_persona')
    expect(filas.map((f) => [f.operacion, f.valores_anteriores?.dni, f.valores_nuevos?.dni])).toEqual([
      ['INSERT', undefined, '•••••678A'],
      ['UPDATE', '•••••678A', '•••••321B'],
    ])
    expect(JSON.stringify(filas)).not.toMatch(/12345678A|87654321B/)
  })

  it('un UPDATE sin cambios reales o solo de ultimo_login_en no deja rastro', async () => {
    const personaId = await crearPersonaComoAdmin()
    const usuarioId = await conTransaccionSistema(async (client) => {
      const { rows } = await client.query<{ id: string }>(
        'insert into usuarios (persona_id, email) values ($1, $2) returning id',
        [personaId, `auditoria-login-${randomUUID()}@test.local`]
      )
      await client.query('update usuarios set ultimo_login_en = now() where id = $1', [rows[0].id])
      await client.query('update personas set nombre_pila = nombre_pila where id = $1', [personaId])
      return rows[0].id
    })

    const filas = await auditoriaDe(personaId)
    expect(filas.map((f) => `${f.tabla} ${f.operacion}`)).toEqual(['personas INSERT', 'usuarios INSERT'])
    // Proceso sin usuario (login, crons...): contexto `sistema`, sin usuario_id.
    expect(filas[1]).toMatchObject({ contexto: 'sistema', usuario_id: null, registro_id: usuarioId })

    await conTransaccionPropietario((client) => client.query('delete from usuarios where id = $1', [usuarioId]))
  })

  // Techdebt #1041: la contraseña vive en `credenciales_usuario`, que no se audita.
  it('nunca guarda el hash de la contraseña', async () => {
    const personaId = await crearPersonaComoAdmin()
    const usuarioId = await conTransaccionSistema(async (client) => {
      const { rows } = await client.query<{ id: string }>(
        'insert into usuarios (persona_id, email) values ($1, $2) returning id',
        [personaId, `auditoria-hash-${randomUUID()}@test.local`]
      )
      await client.query(`insert into credenciales_usuario (usuario_id, password_hash) values ($1, 'hash-inicial')`, [rows[0].id])
      await client.query(`update credenciales_usuario set password_hash = 'hash-nuevo' where usuario_id = $1`, [rows[0].id])
      return rows[0].id
    })

    const filas = await auditoriaDe(personaId)
    expect(filas.map((f) => f.tabla)).not.toContain('credenciales_usuario')
    expect(JSON.stringify(filas)).not.toMatch(/password_hash|hash-inicial|hash-nuevo/)

    await conTransaccionPropietario((client) => client.query('delete from usuarios where id = $1', [usuarioId]))
  })

  it('los vínculos de familia se atribuyen a la persona y al club de la familia, también en cascada', async () => {
    const personaId = await crearPersonaComoAdmin()
    const familiaId = await conTransaccion(async (client) => {
      const { rows } = await client.query<{ id: string }>(
        'insert into familias (club_id) values ($1) returning id',
        [clubA]
      )
      await client.query('insert into familia_tutores (familia_id, persona_id) values ($1, $2)', [rows[0].id, personaId])
      return rows[0].id
    }, usuarioAdmin)
    await conTransaccion((client) => client.query('delete from familias where id = $1', [familiaId]), usuarioAdmin)

    const filas = (await auditoriaDe(personaId)).filter((f) => f.tabla === 'familia_tutores')
    expect(filas.map((f) => [f.operacion, f.club_id])).toEqual([
      ['INSERT', clubA],
      ['DELETE', clubA],
    ])

    await conTransaccionPropietario((client) =>
      client.query('delete from auditoria_datos_personales where tabla = $1 and registro_id = $2', ['familias', familiaId])
    )
  })
})

describe('auditoría de datos personales: acceso desde la app', () => {
  it('la app no puede escribir, cambiar ni borrar la auditoría', async () => {
    const personaId = await crearPersonaComoAdmin()

    for (const sql of [
      `insert into auditoria_datos_personales (club_id, contexto, tabla, registro_id, operacion)
         values ('${clubA}', 'usuario', 'personas', '${personaId}', 'INSERT')`,
      `update auditoria_datos_personales set operacion = 'DELETE' where persona_id = '${personaId}'`,
      `delete from auditoria_datos_personales where persona_id = '${personaId}'`,
    ]) {
      await expect(conTransaccion((client) => client.query(sql), usuarioAdmin)).rejects.toThrow(/permission denied/)
      await expect(conTransaccionSistema((client) => client.query(sql))).rejects.toThrow(/permission denied/)
    }
    expect(await auditoriaDe(personaId)).toHaveLength(1)
  })

  it('solo el admin del club ve su auditoría: ni secretaría ni el admin de otro club', async () => {
    const personaId = await crearPersonaComoAdmin()
    const visibles = (usuarioId: string) =>
      conTransaccion(
        async (client) =>
          (await client.query('select 1 from auditoria_datos_personales where persona_id = $1', [personaId])).rowCount,
        usuarioId
      )

    expect(await visibles(usuarioAdmin)).toBe(1)
    expect(await visibles(usuarioSecretaria)).toBe(0)
    expect(await visibles(usuarioAdminB)).toBe(0)
  })

  it('registrar_lectura_dni deja una fila VER_DNI sin el valor', async () => {
    const personaId = await crearPersonaComoAdmin()
    await conTransaccion((client) => client.query('select registrar_lectura_dni($1)', [personaId]), usuarioAdmin)

    const lecturas = (await auditoriaDe(personaId)).filter((f) => f.operacion === 'VER_DNI')
    expect(lecturas).toEqual([
      {
        club_id: clubA,
        usuario_id: usuarioAdmin,
        contexto: 'usuario',
        tabla: 'datos_federativos_persona',
        registro_id: personaId,
        persona_id: personaId,
        operacion: 'VER_DNI',
        valores_anteriores: null,
        valores_nuevos: null,
      },
    ])
  })
})
