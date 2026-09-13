import { randomUUID } from 'node:crypto'
import { describe, it, expect } from 'vitest'
import { crearEquipo, actualizarEquipo, borrarEquipo } from '@/app/admin/equipos/actions'
import {
  actualizarEntrenadoresEquipo,
  crearHorarioEquipo,
  guardarHorarioEquipo,
  borrarHorarioEquipo,
  borrarEntrenamientoPuntual,
  comprobarSolapamientoHorarios,
} from '@/app/admin/equipos/[id]/actions'
import { accionComo } from '../setup/peticionComo'
import { admin } from '../setup/seedUsuarios'

// Regresión de la techdebt #152 (mismo patrón que #151,
// tests/lib/entrenadoresActions.test.ts): `equipos`/`horarios_planificados`
// solo estaban protegidas por las policies RLS "Solo admin gestiona
// equipos"/"Solo admin gestiona horarios". Al migrar su acceso a lib/db/
// (conexión como "postgres", que Postgres exime de RLS por ser el dueño de
// la tabla — ver docs/DATABASE.md) esa protección desapareció y hubo que
// añadir el chequeo de rol explícito en el propio código — este test cubre
// justo eso, para las 8 funciones de alcance de la #152.

async function crearCanchaDePrueba(): Promise<string> {
  const pabellonId = randomUUID()
  const canchaId = randomUUID()

  await admin.from('pabellones').insert({ id: pabellonId, nombre: `Pabellón de prueba ${pabellonId}` })
  await admin.from('canchas').insert({ id: canchaId, pabellon_id: pabellonId, nombre: `Cancha de prueba ${canchaId}` })

  return canchaId
}

async function crearEquipoDePrueba(): Promise<string> {
  const id = randomUUID()
  const { error } = await admin.from('equipos').insert({ id, nombre: `Equipo de prueba ${id}` })
  if (error) throw error
  return id
}

async function crearHorarioDePrueba(equipoId: string, canchaId: string): Promise<string> {
  const { data, error } = await admin
    .from('horarios_planificados')
    .insert({ equipo_id: equipoId, cancha_id: canchaId, dia_semana: 1, hora_inicio: '10:00' })
    .select('id')
    .single()
  if (error || !data) throw new Error(`No se pudo crear el horario de prueba: ${error?.message}`)
  return data.id as string
}

async function idPerfilPorEmail(email: string): Promise<string> {
  const { data, error } = await admin.from('perfiles').select('id').eq('email', email).single()
  if (error || !data) throw new Error(`No se encontró el perfil de "${email}": ${error?.message}`)
  return data.id as string
}

describe('crearEquipo / actualizarEquipo / borrarEquipo', () => {
  it('un admin puede crear, editar y borrar un equipo', async () => {
    const nombre = `Equipo de prueba ${randomUUID()}`

    const creado = await accionComo('admin', () => crearEquipo(nombre, 'federado', 'senior', 'masculino'))
    expect(creado).toEqual({ ok: true })

    const { data: fila } = await admin.from('equipos').select('id, club_id').eq('nombre', nombre).single()
    expect(fila).toBeTruthy()
    expect(fila?.club_id).toBeTruthy()

    const editado = await accionComo('admin', () =>
      actualizarEquipo(fila!.id, nombre, 'ads', 'junior', 'femenino')
    )
    expect(editado).toEqual({ ok: true })

    const borrado = await accionComo('admin', () => borrarEquipo(fila!.id, nombre))
    expect(borrado).toEqual({ ok: true })
  })

  it('un entrenador (no admin) NO puede crear, editar ni borrar un equipo', async () => {
    const equipoId = await crearEquipoDePrueba()
    const nombreOriginal = `Equipo de prueba ${equipoId}`

    const creado = await accionComo('entrenadorPrincipal', () =>
      crearEquipo(`Intruso ${randomUUID()}`, 'federado', 'senior', 'masculino')
    )
    expect(creado.ok).toBe(false)
    if (!creado.ok) expect(creado.error).toMatch(/administrador/i)

    const editado = await accionComo('entrenadorPrincipal', () =>
      actualizarEquipo(equipoId, 'Nombre no autorizado', 'ads', 'junior', 'femenino')
    )
    expect(editado.ok).toBe(false)
    if (!editado.ok) expect(editado.error).toMatch(/administrador/i)

    const borrado = await accionComo('entrenadorPrincipal', () => borrarEquipo(equipoId, nombreOriginal))
    expect(borrado.ok).toBe(false)
    if (!borrado.ok) expect(borrado.error).toMatch(/administrador/i)

    const { data: sigueAhi } = await admin.from('equipos').select('nombre').eq('id', equipoId).single()
    expect(sigueAhi?.nombre).toBe(nombreOriginal)
  })
})

describe('actualizarEntrenadoresEquipo', () => {
  it('un admin puede asignar entrenadores a un equipo', async () => {
    const equipoId = await crearEquipoDePrueba()
    const idPrincipal = await idPerfilPorEmail('principal@test.local')

    const resultado = await accionComo('admin', () => actualizarEntrenadoresEquipo(equipoId, idPrincipal, ''))
    expect(resultado).toEqual({ ok: true })

    const { data: fila } = await admin
      .from('equipos')
      .select('entrenador_principal_id')
      .eq('id', equipoId)
      .single()
    expect(fila?.entrenador_principal_id).toBe(idPrincipal)
  })

  it('un entrenador (no admin) NO puede asignar entrenadores a un equipo', async () => {
    const equipoId = await crearEquipoDePrueba()

    const resultado = await accionComo('entrenadorPrincipal', () =>
      actualizarEntrenadoresEquipo(equipoId, '', '')
    )
    expect(resultado.ok).toBe(false)
    if (!resultado.ok) expect(resultado.error).toMatch(/administrador/i)
  })
})

describe('crearHorarioEquipo / guardarHorarioEquipo / borrarHorarioEquipo', () => {
  it('un admin puede crear, editar y borrar un horario planificado', async () => {
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const idSecundario = await idPerfilPorEmail('secundario@test.local')

    const creado = await accionComo('admin', () =>
      crearHorarioEquipo({
        equipoId,
        canchaId,
        diaSemana: 2,
        horaInicio: '18:00',
        duracionMinutos: 90,
        entrenadorId: idPrincipal,
      })
    )
    expect(creado.ok).toBe(true)

    const { data: horario } = await admin
      .from('horarios_planificados')
      .select('id')
      .eq('equipo_id', equipoId)
      .single()
    expect(horario).toBeTruthy()

    const editado = await accionComo('admin', () =>
      guardarHorarioEquipo(horario!.id, {
        diaSemana: 3,
        horaInicio: '19:00',
        duracionMinutos: 60,
        canchaId,
        entrenadorId: idSecundario,
      })
    )
    expect(editado.ok).toBe(true)

    const { data: filaEditada } = await admin
      .from('horarios_planificados')
      .select('dia_semana, entrenador_habitual_id')
      .eq('id', horario!.id)
      .single()
    expect(filaEditada?.dia_semana).toBe(3)
    expect(filaEditada?.entrenador_habitual_id).toBe(idSecundario)

    const borrado = await accionComo('admin', () => borrarHorarioEquipo(horario!.id))
    expect(borrado).toEqual({ ok: true })
  })

  it('un entrenador (no admin) NO puede crear, editar ni borrar un horario planificado', async () => {
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const horarioId = await crearHorarioDePrueba(equipoId, canchaId)
    const idPrincipal = await idPerfilPorEmail('principal@test.local')

    const creado = await accionComo('entrenadorPrincipal', () =>
      crearHorarioEquipo({
        equipoId,
        canchaId,
        diaSemana: 4,
        horaInicio: '20:00',
        duracionMinutos: 90,
        entrenadorId: idPrincipal,
      })
    )
    expect(creado.ok).toBe(false)
    if (!creado.ok) expect(creado.error).toMatch(/administrador/i)

    const editado = await accionComo('entrenadorPrincipal', () =>
      guardarHorarioEquipo(horarioId, {
        diaSemana: 5,
        horaInicio: '21:00',
        duracionMinutos: 60,
        canchaId,
        entrenadorId: idPrincipal,
      })
    )
    expect(editado.ok).toBe(false)
    if (!editado.ok) expect(editado.error).toMatch(/administrador/i)

    const borrado = await accionComo('entrenadorPrincipal', () => borrarHorarioEquipo(horarioId))
    expect(borrado.ok).toBe(false)
    if (!borrado.ok) expect(borrado.error).toMatch(/administrador/i)

    const { data: sigueAhi } = await admin.from('horarios_planificados').select('id').eq('id', horarioId).maybeSingle()
    expect(sigueAhi).toBeTruthy()
  })
})

describe('comprobarSolapamientoHorarios', () => {
  it('issue #164: sin equipoId, no devuelve horarios del mismo equipo en otra cancha (comportamiento preexistente)', async () => {
    const canchaId = await crearCanchaDePrueba()
    const otraCanchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    await crearHorarioDePrueba(equipoId, otraCanchaId)

    const resultado = await accionComo('admin', () => comprobarSolapamientoHorarios(canchaId, 1))

    expect(resultado.ok).toBe(true)
    if (resultado.ok) expect(resultado.existentes).toEqual([])
  })

  it('issue #164: con equipoId, devuelve el horario del propio equipo en OTRA cancha con motivo "equipo"', async () => {
    const canchaId = await crearCanchaDePrueba()
    const otraCanchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    await crearHorarioDePrueba(equipoId, otraCanchaId)

    const resultado = await accionComo('admin', () => comprobarSolapamientoHorarios(canchaId, 1, undefined, equipoId))

    expect(resultado.ok).toBe(true)
    if (resultado.ok) {
      expect(resultado.existentes).toHaveLength(1)
      expect(resultado.existentes[0].motivo).toBe('equipo')
    }
  })

  it('issue #164: con equipoId, un horario de OTRO equipo en la MISMA cancha sigue devolviendo motivo "cancha"', async () => {
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const otroEquipoId = await crearEquipoDePrueba()
    await crearHorarioDePrueba(otroEquipoId, canchaId)

    const resultado = await accionComo('admin', () => comprobarSolapamientoHorarios(canchaId, 1, undefined, equipoId))

    expect(resultado.ok).toBe(true)
    if (resultado.ok) {
      expect(resultado.existentes).toHaveLength(1)
      expect(resultado.existentes[0].motivo).toBe('cancha')
    }
  })

  it('issue #164: el propio equipo en la MISMA cancha (el horario que se está editando) no se duplica entre las dos ramas', async () => {
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    await crearHorarioDePrueba(equipoId, canchaId)

    const resultado = await accionComo('admin', () => comprobarSolapamientoHorarios(canchaId, 1, undefined, equipoId))

    expect(resultado.ok).toBe(true)
    if (resultado.ok) {
      expect(resultado.existentes).toHaveLength(1)
      expect(resultado.existentes[0].motivo).toBe('cancha')
    }
  })
})

describe('borrarEntrenamientoPuntual', () => {
  it('un entrenador (no admin) NO puede borrar un entrenamiento puntual', async () => {
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()

    const { data: sesion, error } = await admin
      .from('sesiones')
      .insert({
        equipo_id: equipoId,
        cancha_id: canchaId,
        // Relativa a "ahora" (no una fecha fija): una fecha fija en el pasado
        // acaba entrando, tarde o temprano, en la ventana de más de 60 min de
        // cerrarSesionesVencidas() (issue #32), que la cerraría en mitad de
        // este test si corre en paralelo con tests/lib/cerrarSesionesVencidas.test.ts.
        fecha_hora: new Date(Date.now() + 60 * 60_000).toISOString(),
        duracion_minutos: 90,
        estado: 'pendiente',
      })
      .select('id')
      .single()
    if (error || !sesion) throw new Error(`No se pudo crear la sesión de prueba: ${error?.message}`)

    const resultado = await accionComo('entrenadorPrincipal', () => borrarEntrenamientoPuntual(sesion.id))
    expect(resultado.ok).toBe(false)
    if (!resultado.ok) expect(resultado.error).toMatch(/administrador/i)

    const { data: sigueAhi } = await admin.from('sesiones').select('id').eq('id', sesion.id).maybeSingle()
    expect(sigueAhi).toBeTruthy()
  })
})
