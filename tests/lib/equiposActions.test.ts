import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import { crearEquipo, actualizarEquipo, borrarEquipo } from '@/app/admin/temporadas/[id]/equipos/actions'
import { actualizarEntrenadoresEquipo, borrarEntrenamientoPuntual } from '@/app/admin/temporadas/[id]/equipos/[equipoId]/actions'
import {
  crearHorarioEquipo,
  guardarHorarioEquipo,
  borrarHorarioEquipo,
  dividirHorarioEquipo,
  comprobarSolapamientoHorarios,
} from '@/app/admin/temporadas/[id]/equipos/[equipoId]/horariosActions'
import {
  añadirDeportistaAEquipo,
  darDeBajaDeportista,
  guardarDorsalYPosicionesDeportista,
} from '@/app/admin/temporadas/[id]/equipos/[equipoId]/deportistasActions'
import { accionComo } from '../setup/peticionComo'
import { admin } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'
import { construirFechaHora, fechaHoyEnZonaClub, sumarDias, ZONA_HORARIA_POR_DEFECTO } from '@/lib/zonaHoraria'

// Zona del club de prueba (la que tiene `clubes.zona_horaria` por defecto).
const zona = ZONA_HORARIA_POR_DEFECTO

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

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
  limpieza.pabellon(pabellonId)

  return canchaId
}

async function crearEquipoDePrueba(): Promise<string> {
  const id = randomUUID()
  const { error } = await admin.from('equipos').insert({ id, nombre: `Equipo de prueba ${id}` })
  if (error) throw error
  return limpieza.equipo(id)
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

/**
 * Issue #541: ocurrencia (evento + sesión) ya materializada de un horario
 * planificado, insertada directamente con el cliente admin (salta RLS) — el
 * equivalente de `crearSesionDePrueba` en tests/rpc/reasignarSesion.test.ts,
 * pero enlazando `eventos.horario_planificado_id` (necesario para que la
 * propagación encuentre la fila por horario).
 */
async function crearSesionMaterializadaDePrueba(datos: {
  horarioId: string
  equipoId: string
  canchaId: string
  fechaHora: string
  entrenadorAsignadoId: string | null
  entrenadorRealId: string | null
  estado?: 'pendiente' | 'en_curso' | 'finalizada' | 'cancelada'
}): Promise<string> {
  const { data: evento, error: errorEvento } = await admin
    .from('eventos')
    .insert({
      horario_planificado_id: datos.horarioId,
      equipo_id: datos.equipoId,
      cancha_id: datos.canchaId,
      fecha_hora: datos.fechaHora,
      duracion_minutos: 90,
    })
    .select('id')
    .single()
  if (errorEvento || !evento) throw errorEvento ?? new Error('No se pudo crear el evento de prueba')

  const { data: sesion, error } = await admin
    .from('sesiones')
    .insert({
      evento_id: evento.id,
      entrenador_asignado_id: datos.entrenadorAsignadoId,
      entrenador_real_id: datos.entrenadorRealId,
      estado: datos.estado ?? 'pendiente',
    })
    .select('id')
    .single()
  if (error || !sesion) throw error ?? new Error('No se pudo crear la sesión de prueba')
  return sesion.id as string
}

// Issue #362: crearEquipo() ya no cae en el DEFAULT de la columna
// (temporada_activa_id()) — exige un temporadaId explícito, así que estos
// tests resuelven la temporada activa igual que antes hacía la propia
// Server Action.
async function idTemporadaActivaDePrueba(): Promise<string> {
  const { data, error } = await admin.rpc('temporada_activa_id')
  if (error || !data) throw new Error(`No se pudo resolver la temporada activa: ${error?.message}`)
  return data as string
}

// Feature #75: la vigencia de un horario no puede pasar del final de la temporada del equipo.
async function vigenciaDePrueba(): Promise<{ vigenteDesde: string; vigenteHasta: string }> {
  const temporadaId = await idTemporadaActivaDePrueba()
  const { data, error } = await admin.from('temporadas').select('fecha_inicio, fecha_fin').eq('id', temporadaId).single()
  if (error || !data) throw new Error(`No se pudo leer la temporada activa: ${error?.message}`)
  return { vigenteDesde: data.fecha_inicio as string, vigenteHasta: data.fecha_fin as string }
}

async function idPerfilPorEmail(email: string): Promise<string> {
  const { data, error } = await admin.from('usuarios').select('id').eq('email', email).single()
  if (error || !data) throw new Error(`No se encontró el perfil de "${email}": ${error?.message}`)
  return data.id as string
}

// Issue #249: equipo_deportistas solo referencia personas.id, no usuarios.id —
// una "persona deportista" de prueba mínima para estos tests de pertenencia a
// equipo no necesita usuario/login (aunque desde la #250 un deportista dado de
// alta por invitación sí lo tenga, ver tests/api/deportistas.test.ts).
async function crearPersonaDeportistaDePrueba(): Promise<string> {
  const nombre = `Deportista de prueba ${randomUUID()}`
  const { data: persona, error } = await admin.from('personas').insert({ nombre_pila: nombre, primer_apellido: '' }).select('id').single()
  if (error || !persona) throw new Error(`No se pudo crear la persona de prueba: ${error?.message}`)
  limpieza.persona(persona.id as string)

  const { error: errorRol } = await admin.from('persona_roles').insert({ persona_id: persona.id, rol: 'deportista' })
  if (errorRol) throw new Error(`No se pudo asignar el rol deportista: ${errorRol.message}`)

  return persona.id as string
}

describe('crearEquipo / actualizarEquipo / borrarEquipo', () => {
  it('un admin puede crear, editar y borrar un equipo', async () => {
    const nombre = `Equipo de prueba ${randomUUID()}`
    const temporadaId = await idTemporadaActivaDePrueba()

    const creado = await accionComo('admin', () => crearEquipo(nombre, 'federado', 'senior', 'masculino', temporadaId))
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
    const temporadaId = await idTemporadaActivaDePrueba()

    const creado = await accionComo('entrenadorPrincipal', () =>
      crearEquipo(`Intruso ${randomUUID()}`, 'federado', 'senior', 'masculino', temporadaId)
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

// Feature #753: el listado da de alta en la temporada de la URL (no en la
// activa) y, en una cerrada, no muestra acciones — y el servidor las
// rechaza igualmente (issue #361, `errorTemporadaCerrada`).
describe('crearEquipo / actualizarEquipo / borrarEquipo por temporada (feature #753)', () => {
  async function crearTemporadaDePrueba(): Promise<string> {
    const { data, error } = await admin
      .from('temporadas')
      .insert({ nombre: `Temporada de prueba ${randomUUID()}`, fecha_inicio: '2030-09-01', fecha_fin: '2031-06-30', activa: false })
      .select('id')
      .single()
    if (error || !data) throw new Error(`No se pudo crear la temporada de prueba: ${error?.message}`)
    return limpieza.temporada(data.id as string)
  }

  it('crea el equipo en la temporada indicada aunque no sea la activa', async () => {
    const temporadaId = await crearTemporadaDePrueba()
    const nombre = `Equipo de prueba ${randomUUID()}`

    const creado = await accionComo('admin', () => crearEquipo(nombre, 'federado', 'senior', 'masculino', temporadaId))
    expect(creado).toEqual({ ok: true })

    const { data: fila } = await admin.from('equipos').select('id, temporada_id').eq('nombre', nombre).single()
    limpieza.equipo(fila!.id as string)
    expect(fila?.temporada_id).toBe(temporadaId)
  })

  it('en una temporada cerrada rechaza crear, editar y borrar', async () => {
    const temporadaId = await crearTemporadaDePrueba()
    const equipoId = randomUUID()
    const nombreOriginal = `Equipo de prueba ${equipoId}`
    const { error } = await admin.from('equipos').insert({ id: equipoId, nombre: nombreOriginal, temporada_id: temporadaId })
    if (error) throw error
    limpieza.equipo(equipoId)
    await admin.from('temporadas').update({ cerrada: true, cerrada_en: new Date().toISOString() }).eq('id', temporadaId)

    const nombreNuevo = `Equipo de prueba ${randomUUID()}`
    const creado = await accionComo('admin', () => crearEquipo(nombreNuevo, 'federado', 'senior', 'masculino', temporadaId))
    expect(creado.ok).toBe(false)
    if (!creado.ok) expect(creado.error).toMatch(/cerrada/i)
    const { data: noCreado } = await admin.from('equipos').select('id').eq('nombre', nombreNuevo)
    expect(noCreado).toEqual([])

    const editado = await accionComo('admin', () => actualizarEquipo(equipoId, 'Nombre no permitido', 'ads', 'junior', 'femenino'))
    expect(editado.ok).toBe(false)
    if (!editado.ok) expect(editado.error).toMatch(/cerrada/i)

    const borrado = await accionComo('admin', () => borrarEquipo(equipoId, nombreOriginal))
    expect(borrado.ok).toBe(false)
    if (!borrado.ok) expect(borrado.error).toMatch(/cerrada/i)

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
    const vigencia = await vigenciaDePrueba()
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
        ...vigencia,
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
        ...vigencia,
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

  it('feature #75: guarda la vigencia y rechaza una fecha de fin anterior al inicio o posterior a la temporada', async () => {
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const vigencia = await vigenciaDePrueba()
    const base = { equipoId, canchaId, diaSemana: 2, horaInicio: '18:00', duracionMinutos: 90, entrenadorId: idPrincipal }

    const invertida = await accionComo('admin', () =>
      crearHorarioEquipo({ ...base, vigenteDesde: vigencia.vigenteHasta, vigenteHasta: vigencia.vigenteDesde })
    )
    expect(invertida.ok).toBe(false)
    if (!invertida.ok && vigencia.vigenteDesde < vigencia.vigenteHasta) expect(invertida.error).toMatch(/anterior/i)

    const pasada = await accionComo('admin', () =>
      crearHorarioEquipo({ ...base, vigenteDesde: vigencia.vigenteDesde, vigenteHasta: '2999-12-31' })
    )
    expect(pasada.ok).toBe(false)
    if (!pasada.ok) expect(pasada.error).toMatch(/final de la temporada/i)

    const sinFin = await accionComo('admin', () =>
      crearHorarioEquipo({ ...base, vigenteDesde: vigencia.vigenteDesde, vigenteHasta: '' })
    )
    expect(sinFin.ok).toBe(false)
    if (!sinFin.ok) expect(sinFin.error).toMatch(/fecha de fin/i)

    const { data: ninguno } = await admin.from('horarios_planificados').select('id').eq('equipo_id', equipoId)
    expect(ninguno).toHaveLength(0)

    const creado = await accionComo('admin', () => crearHorarioEquipo({ ...base, ...vigencia }))
    expect(creado.ok).toBe(true)

    const { data: horario } = await admin
      .from('horarios_planificados')
      .select('vigente_desde, vigente_hasta')
      .eq('equipo_id', equipoId)
      .single()
    expect(horario).toEqual({ vigente_desde: vigencia.vigenteDesde, vigente_hasta: vigencia.vigenteHasta })
  })

  it('un entrenador (no admin) NO puede crear, editar ni borrar un horario planificado', async () => {
    const vigencia = await vigenciaDePrueba()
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
        ...vigencia,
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
        ...vigencia,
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

describe('crearHorarioEquipo / guardarHorarioEquipo bloqueados por disponibilidad (issue #260)', () => {
  async function crearCanchaNoDisponibleDePrueba(): Promise<string> {
    const pabellonId = randomUUID()
    const canchaId = randomUUID()
    await admin.from('pabellones').insert({ id: pabellonId, nombre: `Pabellón de prueba ${pabellonId}` })
    await admin.from('canchas').insert({
      id: canchaId, pabellon_id: pabellonId, nombre: `Cancha de prueba ${canchaId}`, disponible: false,
    })
    limpieza.pabellon(pabellonId)
    return canchaId
  }

  async function crearCanchaEnPabellonNoDisponibleDePrueba(): Promise<string> {
    const pabellonId = randomUUID()
    const canchaId = randomUUID()
    await admin.from('pabellones').insert({ id: pabellonId, nombre: `Pabellón de prueba ${pabellonId}`, disponible: false })
    await admin.from('canchas').insert({ id: canchaId, pabellon_id: pabellonId, nombre: `Cancha de prueba ${canchaId}` })
    limpieza.pabellon(pabellonId)
    return canchaId
  }

  it('crearHorarioEquipo se bloquea si la cancha no está disponible', async () => {
    const vigencia = await vigenciaDePrueba()
    const canchaId = await crearCanchaNoDisponibleDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const idPrincipal = await idPerfilPorEmail('principal@test.local')

    const creado = await accionComo('admin', () =>
      crearHorarioEquipo({ equipoId, canchaId, diaSemana: 2, horaInicio: '18:00', duracionMinutos: 90, entrenadorId: idPrincipal, ...vigencia })
    )
    expect(creado.ok).toBe(false)
    if (!creado.ok) expect(creado.error).toMatch(/no está disponible/i)

    const { data: sinCrear } = await admin.from('horarios_planificados').select('id').eq('equipo_id', equipoId).maybeSingle()
    expect(sinCrear).toBeNull()
  })

  it('crearHorarioEquipo se bloquea si el pabellón no está disponible aunque la cancha sí lo esté', async () => {
    const vigencia = await vigenciaDePrueba()
    const canchaId = await crearCanchaEnPabellonNoDisponibleDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const idPrincipal = await idPerfilPorEmail('principal@test.local')

    const creado = await accionComo('admin', () =>
      crearHorarioEquipo({ equipoId, canchaId, diaSemana: 2, horaInicio: '18:00', duracionMinutos: 90, entrenadorId: idPrincipal, ...vigencia })
    )
    expect(creado.ok).toBe(false)
    if (!creado.ok) expect(creado.error).toMatch(/no está disponible/i)
  })

  it('guardarHorarioEquipo se bloquea si se mueve el horario a una cancha no disponible', async () => {
    const vigencia = await vigenciaDePrueba()
    const canchaOrigen = await crearCanchaDePrueba()
    const canchaDestino = await crearCanchaNoDisponibleDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const horarioId = await crearHorarioDePrueba(equipoId, canchaOrigen)

    const editado = await accionComo('admin', () =>
      guardarHorarioEquipo(horarioId, {
        diaSemana: 3, horaInicio: '19:00', duracionMinutos: 60, canchaId: canchaDestino, entrenadorId: idPrincipal, ...vigencia,
      })
    )
    expect(editado.ok).toBe(false)
    if (!editado.ok) expect(editado.error).toMatch(/no está disponible/i)

    const { data: filaSinCambiar } = await admin.from('horarios_planificados').select('cancha_id').eq('id', horarioId).single()
    expect(filaSinCambiar?.cancha_id).toBe(canchaOrigen)
  })
})

describe('fusión de canchas (issue #259)', () => {
  it('crearHorarioEquipo con fusionarConId enlaza el nuevo horario y su pareja en ambos sentidos', async () => {
    const vigencia = await vigenciaDePrueba()
    const canchaId = await crearCanchaDePrueba()
    const canchaPareja = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const parejaId = await crearHorarioDePrueba(equipoId, canchaPareja)

    const creado = await accionComo('admin', () =>
      crearHorarioEquipo({
        equipoId,
        canchaId,
        diaSemana: 2,
        horaInicio: '18:00',
        duracionMinutos: 90,
        entrenadorId: idPrincipal,
        ...vigencia,
        fusionarConId: parejaId,
      })
    )
    expect(creado.ok).toBe(true)

    const { data: nuevo } = await admin
      .from('horarios_planificados')
      .select('id, fusionado_con_id')
      .eq('equipo_id', equipoId)
      .eq('cancha_id', canchaId)
      .single()
    expect(nuevo?.fusionado_con_id).toBe(parejaId)

    const { data: pareja } = await admin
      .from('horarios_planificados')
      .select('fusionado_con_id')
      .eq('id', parejaId)
      .single()
    expect(pareja?.fusionado_con_id).toBe(nuevo!.id)
  })

  it('guardarHorarioEquipo con fusionarConId null limpia una fusión existente en ambos lados', async () => {
    const vigencia = await vigenciaDePrueba()
    const canchaId = await crearCanchaDePrueba()
    const canchaPareja = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const parejaId = await crearHorarioDePrueba(equipoId, canchaPareja)
    const horarioId = await crearHorarioDePrueba(equipoId, canchaId)

    await admin.from('horarios_planificados').update({ fusionado_con_id: parejaId }).eq('id', horarioId)
    await admin.from('horarios_planificados').update({ fusionado_con_id: horarioId }).eq('id', parejaId)

    const editado = await accionComo('admin', () =>
      guardarHorarioEquipo(horarioId, {
        diaSemana: 2,
        horaInicio: '18:00',
        duracionMinutos: 90,
        canchaId,
        entrenadorId: idPrincipal,
        ...vigencia,
        fusionarConId: null,
      })
    )
    expect(editado.ok).toBe(true)

    const { data: fila } = await admin
      .from('horarios_planificados')
      .select('fusionado_con_id')
      .eq('id', horarioId)
      .single()
    expect(fila?.fusionado_con_id).toBeNull()

    const { data: pareja } = await admin
      .from('horarios_planificados')
      .select('fusionado_con_id')
      .eq('id', parejaId)
      .single()
    expect(pareja?.fusionado_con_id).toBeNull()
  })

  it('borrarHorarioEquipo de un horario fusionado limpia el enlace del lado contrario (ON DELETE SET NULL)', async () => {
    const canchaId = await crearCanchaDePrueba()
    const canchaPareja = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const parejaId = await crearHorarioDePrueba(equipoId, canchaPareja)
    const horarioId = await crearHorarioDePrueba(equipoId, canchaId)

    await admin.from('horarios_planificados').update({ fusionado_con_id: parejaId }).eq('id', horarioId)
    await admin.from('horarios_planificados').update({ fusionado_con_id: horarioId }).eq('id', parejaId)

    const borrado = await accionComo('admin', () => borrarHorarioEquipo(horarioId))
    expect(borrado).toEqual({ ok: true })

    const { data: pareja } = await admin
      .from('horarios_planificados')
      .select('fusionado_con_id')
      .eq('id', parejaId)
      .single()
    expect(pareja?.fusionado_con_id).toBeNull()
  })

  it('issue #261: crearHorarioEquipo con fusionarConId escribe el entrenador resuelto también en la pareja', async () => {
    const vigencia = await vigenciaDePrueba()
    const canchaId = await crearCanchaDePrueba()
    const canchaPareja = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const idSecundario = await idPerfilPorEmail('secundario@test.local')
    const parejaId = await crearHorarioDePrueba(equipoId, canchaPareja)
    await admin.from('horarios_planificados').update({ entrenador_habitual_id: idSecundario }).eq('id', parejaId)

    const creado = await accionComo('admin', () =>
      crearHorarioEquipo({
        equipoId,
        canchaId,
        diaSemana: 2,
        horaInicio: '18:00',
        duracionMinutos: 90,
        entrenadorId: idPrincipal,
        ...vigencia,
        fusionarConId: parejaId,
      })
    )
    expect(creado.ok).toBe(true)

    const { data: pareja } = await admin
      .from('horarios_planificados')
      .select('entrenador_habitual_id')
      .eq('id', parejaId)
      .single()
    expect(pareja?.entrenador_habitual_id).toBe(idPrincipal)
  })

  it('issue #261: guardarHorarioEquipo de un horario ya fusionado propaga el cambio de entrenador a la pareja sin desfusionar', async () => {
    const vigencia = await vigenciaDePrueba()
    const canchaId = await crearCanchaDePrueba()
    const canchaPareja = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const idSecundario = await idPerfilPorEmail('secundario@test.local')
    const parejaId = await crearHorarioDePrueba(equipoId, canchaPareja)
    const horarioId = await crearHorarioDePrueba(equipoId, canchaId)
    await admin.from('horarios_planificados').update({ entrenador_habitual_id: idPrincipal, fusionado_con_id: parejaId }).eq('id', horarioId)
    await admin.from('horarios_planificados').update({ entrenador_habitual_id: idPrincipal, fusionado_con_id: horarioId }).eq('id', parejaId)

    const editado = await accionComo('admin', () =>
      guardarHorarioEquipo(horarioId, {
        diaSemana: 2,
        horaInicio: '18:00',
        duracionMinutos: 90,
        canchaId,
        entrenadorId: idSecundario,
        ...vigencia,
        fusionarConId: parejaId,
      })
    )
    expect(editado.ok).toBe(true)

    const { data: pareja } = await admin
      .from('horarios_planificados')
      .select('entrenador_habitual_id, fusionado_con_id')
      .eq('id', parejaId)
      .single()
    expect(pareja?.entrenador_habitual_id).toBe(idSecundario)
    expect(pareja?.fusionado_con_id).toBe(horarioId)
  })

  it('issue #261: dividirHorarioEquipo deshace la fusión en ambos lados sin tocar el entrenador de ninguno', async () => {
    const canchaId = await crearCanchaDePrueba()
    const canchaPareja = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const parejaId = await crearHorarioDePrueba(equipoId, canchaPareja)
    const horarioId = await crearHorarioDePrueba(equipoId, canchaId)
    await admin.from('horarios_planificados').update({ entrenador_habitual_id: idPrincipal, fusionado_con_id: parejaId }).eq('id', horarioId)
    await admin.from('horarios_planificados').update({ entrenador_habitual_id: idPrincipal, fusionado_con_id: horarioId }).eq('id', parejaId)

    const dividido = await accionComo('admin', () => dividirHorarioEquipo(horarioId))
    expect(dividido).toEqual({ ok: true })

    const { data: fila } = await admin
      .from('horarios_planificados')
      .select('fusionado_con_id, entrenador_habitual_id')
      .eq('id', horarioId)
      .single()
    expect(fila?.fusionado_con_id).toBeNull()
    expect(fila?.entrenador_habitual_id).toBe(idPrincipal)

    const { data: pareja } = await admin
      .from('horarios_planificados')
      .select('fusionado_con_id, entrenador_habitual_id')
      .eq('id', parejaId)
      .single()
    expect(pareja?.fusionado_con_id).toBeNull()
    expect(pareja?.entrenador_habitual_id).toBe(idPrincipal)
  })

  it('un entrenador (no admin) NO puede dividir una fusión', async () => {
    const canchaId = await crearCanchaDePrueba()
    const canchaPareja = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const parejaId = await crearHorarioDePrueba(equipoId, canchaPareja)
    const horarioId = await crearHorarioDePrueba(equipoId, canchaId)
    await admin.from('horarios_planificados').update({ fusionado_con_id: parejaId }).eq('id', horarioId)
    await admin.from('horarios_planificados').update({ fusionado_con_id: horarioId }).eq('id', parejaId)

    const dividido = await accionComo('entrenadorPrincipal', () => dividirHorarioEquipo(horarioId))
    expect(dividido.ok).toBe(false)
    if (!dividido.ok) expect(dividido.error).toMatch(/administrador/i)

    const { data: fila } = await admin.from('horarios_planificados').select('fusionado_con_id').eq('id', horarioId).single()
    expect(fila?.fusionado_con_id).toBe(parejaId)
  })
})

describe('propagación de entrenador a sesiones futuras ya materializadas (issue #541)', () => {
  it('guardarHorarioEquipo sincroniza asignado_id y real_id de una sesión futura sin reasignar', async () => {
    const vigencia = await vigenciaDePrueba()
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const idSecundario = await idPerfilPorEmail('secundario@test.local')
    const horarioId = await crearHorarioDePrueba(equipoId, canchaId)
    await admin.from('horarios_planificados').update({ entrenador_habitual_id: idPrincipal }).eq('id', horarioId)

    const { fechaISO } = fechaHoyEnZonaClub(zona)
    const dentroDeUnaSemana = construirFechaHora(zona, sumarDias(fechaISO, 7), '18:00')
    const sesionId = await crearSesionMaterializadaDePrueba({
      horarioId, equipoId, canchaId,
      fechaHora: dentroDeUnaSemana,
      entrenadorAsignadoId: idPrincipal,
      entrenadorRealId: idPrincipal,
    })

    const editado = await accionComo('admin', () =>
      guardarHorarioEquipo(horarioId, {
        diaSemana: 1, horaInicio: '10:00', duracionMinutos: 90, canchaId,
        entrenadorId: idSecundario,
        ...vigencia,
      })
    )
    expect(editado.ok).toBe(true)

    const { data: sesion } = await admin.from('sesiones').select('entrenador_asignado_id, entrenador_real_id').eq('id', sesionId).single()
    expect(sesion?.entrenador_asignado_id).toBe(idSecundario)
    expect(sesion?.entrenador_real_id).toBe(idSecundario)
  })

  it('no toca una sesión futura que ya había sido reasignada manualmente a un tercero', async () => {
    const vigencia = await vigenciaDePrueba()
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const idSecundario = await idPerfilPorEmail('secundario@test.local')
    const idAjeno = await idPerfilPorEmail('ajeno@test.local')
    const horarioId = await crearHorarioDePrueba(equipoId, canchaId)
    await admin.from('horarios_planificados').update({ entrenador_habitual_id: idPrincipal }).eq('id', horarioId)

    const { fechaISO } = fechaHoyEnZonaClub(zona)
    const dentroDeUnaSemana = construirFechaHora(zona, sumarDias(fechaISO, 7), '18:00')
    const sesionId = await crearSesionMaterializadaDePrueba({
      horarioId, equipoId, canchaId,
      fechaHora: dentroDeUnaSemana,
      entrenadorAsignadoId: idPrincipal,
      entrenadorRealId: idAjeno,
    })

    const editado = await accionComo('admin', () =>
      guardarHorarioEquipo(horarioId, {
        diaSemana: 1, horaInicio: '10:00', duracionMinutos: 90, canchaId,
        entrenadorId: idSecundario,
        ...vigencia,
      })
    )
    expect(editado.ok).toBe(true)

    const { data: sesion } = await admin.from('sesiones').select('entrenador_asignado_id, entrenador_real_id').eq('id', sesionId).single()
    expect(sesion?.entrenador_asignado_id).toBe(idPrincipal)
    expect(sesion?.entrenador_real_id).toBe(idAjeno)
  })

  it('no toca la sesión de HOY, aunque siga pendiente (mecanismo propio, sin cambios)', async () => {
    const vigencia = await vigenciaDePrueba()
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const idSecundario = await idPerfilPorEmail('secundario@test.local')
    const horarioId = await crearHorarioDePrueba(equipoId, canchaId)
    await admin.from('horarios_planificados').update({ entrenador_habitual_id: idPrincipal }).eq('id', horarioId)

    const { fechaISO } = fechaHoyEnZonaClub(zona)
    const masTardeHoy = construirFechaHora(zona, fechaISO, '23:59')
    const sesionId = await crearSesionMaterializadaDePrueba({
      horarioId, equipoId, canchaId,
      fechaHora: masTardeHoy,
      entrenadorAsignadoId: idPrincipal,
      entrenadorRealId: idPrincipal,
    })

    const editado = await accionComo('admin', () =>
      guardarHorarioEquipo(horarioId, {
        diaSemana: 1, horaInicio: '10:00', duracionMinutos: 90, canchaId,
        entrenadorId: idSecundario,
        ...vigencia,
      })
    )
    expect(editado.ok).toBe(true)

    const { data: sesion } = await admin.from('sesiones').select('entrenador_asignado_id, entrenador_real_id').eq('id', sesionId).single()
    expect(sesion?.entrenador_asignado_id).toBe(idPrincipal)
    expect(sesion?.entrenador_real_id).toBe(idPrincipal)
  })

  it('no toca una sesión futura que no está pendiente (p. ej. en_curso)', async () => {
    const vigencia = await vigenciaDePrueba()
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const idSecundario = await idPerfilPorEmail('secundario@test.local')
    const horarioId = await crearHorarioDePrueba(equipoId, canchaId)
    await admin.from('horarios_planificados').update({ entrenador_habitual_id: idPrincipal }).eq('id', horarioId)

    const { fechaISO } = fechaHoyEnZonaClub(zona)
    const dentroDeUnaSemana = construirFechaHora(zona, sumarDias(fechaISO, 7), '18:00')
    const sesionId = await crearSesionMaterializadaDePrueba({
      horarioId, equipoId, canchaId,
      fechaHora: dentroDeUnaSemana,
      entrenadorAsignadoId: idPrincipal,
      entrenadorRealId: idPrincipal,
      estado: 'en_curso',
    })

    const editado = await accionComo('admin', () =>
      guardarHorarioEquipo(horarioId, {
        diaSemana: 1, horaInicio: '10:00', duracionMinutos: 90, canchaId,
        entrenadorId: idSecundario,
        ...vigencia,
      })
    )
    expect(editado.ok).toBe(true)

    const { data: sesion } = await admin.from('sesiones').select('entrenador_asignado_id, entrenador_real_id').eq('id', sesionId).single()
    expect(sesion?.entrenador_asignado_id).toBe(idPrincipal)
    expect(sesion?.entrenador_real_id).toBe(idPrincipal)
  })

  it('propaga también a las sesiones futuras de la pareja fusionada', async () => {
    const vigencia = await vigenciaDePrueba()
    const canchaId = await crearCanchaDePrueba()
    const canchaPareja = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const idSecundario = await idPerfilPorEmail('secundario@test.local')
    const parejaId = await crearHorarioDePrueba(equipoId, canchaPareja)
    const horarioId = await crearHorarioDePrueba(equipoId, canchaId)
    await admin.from('horarios_planificados').update({ entrenador_habitual_id: idPrincipal, fusionado_con_id: parejaId }).eq('id', horarioId)
    await admin.from('horarios_planificados').update({ entrenador_habitual_id: idPrincipal, fusionado_con_id: horarioId }).eq('id', parejaId)

    const { fechaISO } = fechaHoyEnZonaClub(zona)
    const dentroDeUnaSemana = construirFechaHora(zona, sumarDias(fechaISO, 7), '18:00')
    const sesionParejaId = await crearSesionMaterializadaDePrueba({
      horarioId: parejaId, equipoId, canchaId: canchaPareja,
      fechaHora: dentroDeUnaSemana,
      entrenadorAsignadoId: idPrincipal,
      entrenadorRealId: idPrincipal,
    })

    const editado = await accionComo('admin', () =>
      guardarHorarioEquipo(horarioId, {
        diaSemana: 1, horaInicio: '10:00', duracionMinutos: 90, canchaId,
        entrenadorId: idSecundario,
        ...vigencia,
        fusionarConId: parejaId,
      })
    )
    expect(editado.ok).toBe(true)

    const { data: sesion } = await admin.from('sesiones').select('entrenador_asignado_id, entrenador_real_id').eq('id', sesionParejaId).single()
    expect(sesion?.entrenador_asignado_id).toBe(idSecundario)
    expect(sesion?.entrenador_real_id).toBe(idSecundario)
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

  // Bugfix #652: expone equipos y horarios — solo para gestionarDeportivo.
  it.each(['entrenadorPrincipal', 'secretaria'] as const)('%s no puede consultarlo', async (usuario) => {
    const canchaId = await crearCanchaDePrueba()

    const resultado = await accionComo(usuario, () => comprobarSolapamientoHorarios(canchaId, 1))

    expect(resultado).toEqual({ ok: false, error: 'Solo un administrador puede hacer esto.' })
  })

  it('el director técnico sí puede consultarlo', async () => {
    const canchaId = await crearCanchaDePrueba()

    const resultado = await accionComo('directorTecnico', () => comprobarSolapamientoHorarios(canchaId, 1))

    expect(resultado).toEqual({ ok: true, existentes: [] })
  })
})

describe('añadirDeportistaAEquipo / darDeBajaDeportista', () => {
  it('un admin puede añadir un deportista a un equipo y darlo de baja después', async () => {
    const equipoId = await crearEquipoDePrueba()
    const personaId = await crearPersonaDeportistaDePrueba()

    const añadido = await accionComo('admin', () => añadirDeportistaAEquipo(equipoId, personaId))
    expect(añadido).toEqual({ ok: true })

    const { data: alta } = await admin
      .from('equipo_deportistas')
      .select('id, fecha_baja')
      .eq('equipo_id', equipoId)
      .eq('persona_id', personaId)
      .single()
    expect(alta).toBeTruthy()
    expect(alta?.fecha_baja).toBeNull()

    const baja = await accionComo('admin', () => darDeBajaDeportista(alta!.id))
    expect(baja).toEqual({ ok: true })

    const { data: filaTrasBaja } = await admin
      .from('equipo_deportistas')
      .select('fecha_baja')
      .eq('id', alta!.id)
      .single()
    expect(filaTrasBaja?.fecha_baja).not.toBeNull()
  })

  it('un entrenador (no admin) NO puede añadir ni dar de baja deportistas', async () => {
    const equipoId = await crearEquipoDePrueba()
    const personaId = await crearPersonaDeportistaDePrueba()

    const añadido = await accionComo('entrenadorPrincipal', () => añadirDeportistaAEquipo(equipoId, personaId))
    expect(añadido.ok).toBe(false)
    if (!añadido.ok) expect(añadido.error).toMatch(/administrador/i)

    const { data: alta, error } = await admin
      .from('equipo_deportistas')
      .insert({ equipo_id: equipoId, persona_id: personaId })
      .select('id')
      .single()
    if (error || !alta) throw new Error(`No se pudo sembrar el alta de prueba: ${error?.message}`)

    const baja = await accionComo('entrenadorPrincipal', () => darDeBajaDeportista(alta.id))
    expect(baja.ok).toBe(false)
    if (!baja.ok) expect(baja.error).toMatch(/administrador/i)

    const { data: sigueActivo } = await admin.from('equipo_deportistas').select('fecha_baja').eq('id', alta.id).single()
    expect(sigueActivo?.fecha_baja).toBeNull()
  })

  it('un deportista puede tener histórico en más de un equipo, y volver a un equipo del que ya causó baja', async () => {
    const equipoA = await crearEquipoDePrueba()
    const equipoB = await crearEquipoDePrueba()
    const personaId = await crearPersonaDeportistaDePrueba()

    async function altaActivaEn(equipoId: string): Promise<string> {
      const { data } = await admin
        .from('equipo_deportistas')
        .select('id')
        .eq('equipo_id', equipoId)
        .eq('persona_id', personaId)
        .is('fecha_baja', null)
        .single()
      return data!.id as string
    }

    // Feature #638: un solo equipo por temporada — para pasar de A a B hay
    // que causar baja en A primero.
    const altaA = await accionComo('admin', () => añadirDeportistaAEquipo(equipoA, personaId))
    expect(altaA).toEqual({ ok: true })
    const idAltaA = await altaActivaEn(equipoA)
    const bajaA = await accionComo('admin', () => darDeBajaDeportista(idAltaA))
    expect(bajaA).toEqual({ ok: true })

    const altaB = await accionComo('admin', () => añadirDeportistaAEquipo(equipoB, personaId))
    expect(altaB).toEqual({ ok: true })
    const idAltaB = await altaActivaEn(equipoB)
    const bajaB = await accionComo('admin', () => darDeBajaDeportista(idAltaB))
    expect(bajaB).toEqual({ ok: true })

    // Vuelve a fichar por el equipo A del que ya había causado baja.
    const nuevaAltaA = await accionComo('admin', () => añadirDeportistaAEquipo(equipoA, personaId))
    expect(nuevaAltaA).toEqual({ ok: true })

    const { data: historicoEquipoA } = await admin
      .from('equipo_deportistas')
      .select('id, fecha_baja')
      .eq('equipo_id', equipoA)
      .eq('persona_id', personaId)
    expect(historicoEquipoA).toHaveLength(2)
    expect(historicoEquipoA?.filter((f) => f.fecha_baja === null)).toHaveLength(1)
  })

  it('no permite una segunda alta activa del mismo deportista en el mismo equipo', async () => {
    const equipoId = await crearEquipoDePrueba()
    const personaId = await crearPersonaDeportistaDePrueba()

    const primera = await accionComo('admin', () => añadirDeportistaAEquipo(equipoId, personaId))
    expect(primera).toEqual({ ok: true })

    const segunda = await accionComo('admin', () => añadirDeportistaAEquipo(equipoId, personaId))
    expect(segunda.ok).toBe(false)
  })
})

describe('guardarDorsalYPosicionesDeportista (issue #281)', () => {
  async function crearAltaDePrueba(): Promise<string> {
    const equipoId = await crearEquipoDePrueba()
    const personaId = await crearPersonaDeportistaDePrueba()
    const { data: alta, error } = await admin
      .from('equipo_deportistas')
      .insert({ equipo_id: equipoId, persona_id: personaId })
      .select('id')
      .single()
    if (error || !alta) throw new Error(`No se pudo sembrar el alta de prueba: ${error?.message}`)
    return alta.id as string
  }

  it('un admin puede fijar el dorsal de camiseta y las posiciones, con una marcada como principal', async () => {
    const equipoDeportistaId = await crearAltaDePrueba()

    const guardado = await accionComo('admin', () =>
      guardarDorsalYPosicionesDeportista(equipoDeportistaId, 7, [
        { posicion: 'central', esPrincipal: true },
        { posicion: 'opuesto', esPrincipal: false },
      ])
    )
    expect(guardado).toEqual({ ok: true })

    const { data: fila } = await admin
      .from('equipo_deportistas')
      .select('dorsal_camiseta')
      .eq('id', equipoDeportistaId)
      .single()
    expect(fila?.dorsal_camiseta).toBe(7)

    const { data: posiciones } = await admin
      .from('equipo_deportista_posiciones')
      .select('posicion, es_principal')
      .eq('equipo_deportista_id', equipoDeportistaId)
      .order('posicion')
    expect(posiciones).toEqual([
      { posicion: 'central', es_principal: true },
      { posicion: 'opuesto', es_principal: false },
    ])
  })

  it('un segundo guardado reemplaza por completo las posiciones anteriores', async () => {
    const equipoDeportistaId = await crearAltaDePrueba()

    await accionComo('admin', () =>
      guardarDorsalYPosicionesDeportista(equipoDeportistaId, 7, [{ posicion: 'central', esPrincipal: true }])
    )
    const segundo = await accionComo('admin', () =>
      guardarDorsalYPosicionesDeportista(equipoDeportistaId, 17, [{ posicion: 'libero', esPrincipal: true }])
    )
    expect(segundo).toEqual({ ok: true })

    const { data: posiciones } = await admin
      .from('equipo_deportista_posiciones')
      .select('posicion')
      .eq('equipo_deportista_id', equipoDeportistaId)
    expect(posiciones).toEqual([{ posicion: 'libero' }])
  })

  it('un entrenador (no admin) NO puede guardar dorsal ni posiciones', async () => {
    const equipoDeportistaId = await crearAltaDePrueba()

    const resultado = await accionComo('entrenadorPrincipal', () =>
      guardarDorsalYPosicionesDeportista(equipoDeportistaId, 7, [{ posicion: 'central', esPrincipal: true }])
    )
    expect(resultado.ok).toBe(false)
    if (!resultado.ok) expect(resultado.error).toMatch(/administrador/i)

    const { data: fila } = await admin
      .from('equipo_deportistas')
      .select('dorsal_camiseta')
      .eq('id', equipoDeportistaId)
      .single()
    expect(fila?.dorsal_camiseta).toBeNull()
  })

  it('no permite la misma posición repetida en la misma asignación a equipo', async () => {
    const equipoDeportistaId = await crearAltaDePrueba()

    const resultado = await accionComo('admin', () =>
      guardarDorsalYPosicionesDeportista(equipoDeportistaId, null, [
        { posicion: 'central', esPrincipal: true },
        { posicion: 'central', esPrincipal: false },
      ])
    )
    expect(resultado.ok).toBe(false)
  })
})

describe('guardarDorsalYPosicionesDeportista — capitanía (feature #640)', () => {
  async function crearAlta(equipoId: string): Promise<string> {
    const personaId = await crearPersonaDeportistaDePrueba()
    const { data: alta, error } = await admin
      .from('equipo_deportistas')
      .insert({ equipo_id: equipoId, persona_id: personaId })
      .select('id')
      .single()
    if (error || !alta) throw new Error(`No se pudo sembrar el alta de prueba: ${error?.message}`)
    return alta.id as string
  }

  async function capitaniaDe(equipoDeportistaId: string): Promise<string | null> {
    const { data } = await admin.from('equipo_deportistas').select('capitania').eq('id', equipoDeportistaId).single()
    return (data?.capitania as string | null) ?? null
  }

  it('asignar un cargo ya ocupado lo transfiere: el anterior queda sin capitanía', async () => {
    const equipoId = await crearEquipoDePrueba()
    const ana = await crearAlta(equipoId)
    const bea = await crearAlta(equipoId)

    expect(await accionComo('admin', () => guardarDorsalYPosicionesDeportista(ana, null, [], 'capitan'))).toEqual({ ok: true })
    expect(await accionComo('admin', () => guardarDorsalYPosicionesDeportista(bea, null, [], 'capitan'))).toEqual({ ok: true })

    expect(await capitaniaDe(ana)).toBeNull()
    expect(await capitaniaDe(bea)).toBe('capitan')
  })

  it('capitán y subcapitán conviven; pasar de capitán a subcapitán quita el otro cargo a la misma persona', async () => {
    const equipoId = await crearEquipoDePrueba()
    const ana = await crearAlta(equipoId)
    const bea = await crearAlta(equipoId)

    await accionComo('admin', () => guardarDorsalYPosicionesDeportista(ana, null, [], 'capitan'))
    await accionComo('admin', () => guardarDorsalYPosicionesDeportista(bea, null, [], 'subcapitan'))
    expect(await capitaniaDe(ana)).toBe('capitan')
    expect(await capitaniaDe(bea)).toBe('subcapitan')

    await accionComo('admin', () => guardarDorsalYPosicionesDeportista(ana, null, [], 'subcapitan'))
    expect(await capitaniaDe(ana)).toBe('subcapitan')
    expect(await capitaniaDe(bea)).toBeNull()
  })

  it('sin indicar capitanía (ficha del deportista) no la cambia; con null la quita', async () => {
    const equipoId = await crearEquipoDePrueba()
    const ana = await crearAlta(equipoId)
    await accionComo('admin', () => guardarDorsalYPosicionesDeportista(ana, null, [], 'capitan'))

    await accionComo('admin', () => guardarDorsalYPosicionesDeportista(ana, 5, []))
    expect(await capitaniaDe(ana)).toBe('capitan')

    await accionComo('admin', () => guardarDorsalYPosicionesDeportista(ana, 5, [], null))
    expect(await capitaniaDe(ana)).toBeNull()
  })

  it('un alta dada de baja conserva su capitanía pero no ocupa el cargo', async () => {
    const equipoId = await crearEquipoDePrueba()
    const ana = await crearAlta(equipoId)
    const bea = await crearAlta(equipoId)
    await accionComo('admin', () => guardarDorsalYPosicionesDeportista(ana, null, [], 'capitan'))
    await accionComo('admin', () => darDeBajaDeportista(ana))

    expect(await accionComo('admin', () => guardarDorsalYPosicionesDeportista(bea, null, [], 'capitan'))).toEqual({ ok: true })
    expect(await capitaniaDe(ana)).toBe('capitan')
    expect(await capitaniaDe(bea)).toBe('capitan')
  })

  it('la base de datos impide dos capitanes activos en el mismo equipo', async () => {
    const equipoId = await crearEquipoDePrueba()
    const ana = await crearAlta(equipoId)
    const bea = await crearAlta(equipoId)

    await admin.from('equipo_deportistas').update({ capitania: 'capitan' }).eq('id', ana)
    const { error } = await admin.from('equipo_deportistas').update({ capitania: 'capitan' }).eq('id', bea)
    expect(error?.code).toBe('23505')
  })

  it('rechaza un valor de capitanía que no existe', async () => {
    const equipoId = await crearEquipoDePrueba()
    const ana = await crearAlta(equipoId)

    const resultado = await accionComo('admin', () =>
      guardarDorsalYPosicionesDeportista(ana, null, [], 'entrenadora' as unknown as 'capitan')
    )
    expect(resultado.ok).toBe(false)
  })
})

describe('borrarEntrenamientoPuntual', () => {
  it('un entrenador (no admin) NO puede borrar un entrenamiento puntual', async () => {
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()

    // Issue #325 (Fase 3, contract): equipo_id/cancha_id/fecha_hora/
    // duracion_minutos viven ahora en eventos, no en sesiones.
    const { data: eventoDePrueba, error: errorEvento } = await admin
      .from('eventos')
      .insert({
        tipo: 'entrenamiento',
        equipo_id: equipoId,
        cancha_id: canchaId,
        // Relativa a "ahora" (no una fecha fija): una fecha fija en el pasado
        // acaba entrando, tarde o temprano, en la ventana de más de 60 min de
        // cerrarSesionesVencidas() (issue #32), que la cerraría en mitad de
        // este test si corre en paralelo con tests/lib/cerrarSesionesVencidas.test.ts.
        fecha_hora: new Date(Date.now() + 60 * 60_000).toISOString(),
        duracion_minutos: 90,
      })
      .select('id')
      .single()
    if (errorEvento || !eventoDePrueba) throw new Error(`No se pudo crear el evento de prueba: ${errorEvento?.message}`)

    const { data: sesion, error } = await admin
      .from('sesiones')
      .insert({ evento_id: eventoDePrueba.id, estado: 'pendiente' })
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
