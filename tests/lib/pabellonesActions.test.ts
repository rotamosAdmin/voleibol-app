import { randomUUID } from 'node:crypto'
import { refresh } from 'next/cache'
import { describe, it, expect, afterAll, vi } from 'vitest'
import {
  crearPabellon,
  actualizarPabellon,
  borrarPabellon,
  cerrarPabellon,
  reabrirPabellon,
  obtenerPabellonesExternos,
} from '@/app/admin/pabellones/actions'
import {
  crearCancha,
  actualizarCancha,
  actualizarBalonesCancha,
  borrarCancha,
  cerrarCancha,
  reabrirCancha,
} from '@/app/admin/pabellones/canchasActions'
import { accionComo } from '../setup/peticionComo'
import { admin, USUARIOS_PRUEBA } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

async function idDe(usuario: keyof typeof USUARIOS_PRUEBA): Promise<string> {
  const { email } = USUARIOS_PRUEBA[usuario]
  const { data, error } = await admin.from('usuarios').select('id').eq('email', email).single()
  if (error || !data) throw new Error(`No se encontró el perfil de prueba "${usuario}" (${email}): ${error?.message}`)
  return data.id as string
}

// Regresión de la techdebt #153 (mismo patrón que #151/#152,
// tests/lib/entrenadoresActions.test.ts / tests/lib/equiposActions.test.ts):
// `pabellones`/`canchas` solo estaban protegidas por las policies RLS "Solo
// admin gestiona pabellones"/"Solo admin gestiona canchas". Al migrar su
// acceso a lib/db/ (conexión como "postgres", que Postgres exime de RLS por
// ser el dueño de la tabla — ver docs/DATABASE.md) esa protección desapareció
// y hubo que añadir el chequeo de rol explícito en el propio código — este
// test cubre justo eso, para las 6 funciones de alcance de la #153.

async function crearPabellonDePrueba(): Promise<{ id: string; nombre: string }> {
  const id = randomUUID()
  const nombre = `Pabellón de prueba ${id}`
  const { error } = await admin.from('pabellones').insert({ id, nombre })
  if (error) throw error
  limpieza.pabellon(id)
  return { id, nombre }
}

async function crearCanchaDePrueba(pabellonId: string): Promise<{ id: string; nombre: string }> {
  const id = randomUUID()
  const nombre = `Cancha de prueba ${id}`
  const { error } = await admin.from('canchas').insert({ id, pabellon_id: pabellonId, nombre })
  if (error) throw error
  return { id, nombre }
}

describe('crearPabellon / actualizarPabellon / borrarPabellon', () => {
  it('un admin puede crear (con canchas), editar y borrar un pabellón', async () => {
    const nombre = `Pabellón de prueba ${randomUUID()}`

    const creado = await accionComo('admin', () =>
      crearPabellon(nombre, 'Calle Falsa 123', [
        { nombre: 'Pista 1', balones: { v4000: 2, v5000: 1 } },
        { nombre: 'Pista 2', balones: { v4000: null, v5000: 3 } },
      ])
    )
    expect(creado).toMatchObject({ ok: true })

    const { data: fila } = await admin
      .from('pabellones')
      .select('id, club_id, canchas(id, nombre)')
      .eq('nombre', nombre)
      .single()
    expect(fila).toBeTruthy()
    expect(fila?.club_id).toBeTruthy()
    expect(fila?.canchas).toHaveLength(2)
    const { data: balones } = await admin
      .from('canchas_balones')
      .select('tipo_balon, cantidad')
      .in('cancha_id', fila!.canchas.map((c: { id: string }) => c.id))
      .order('tipo_balon')
    expect(balones).toEqual([
      { tipo_balon: 'v4000', cantidad: 2 },
      { tipo_balon: 'v5000', cantidad: 1 },
      { tipo_balon: 'v5000', cantidad: 3 },
    ])

    vi.mocked(refresh).mockClear()
    const editado = await accionComo('admin', () => actualizarPabellon(fila!.id, nombre, 'Calle Nueva 456'))
    expect(editado).toEqual({ ok: true })
    expect(refresh).toHaveBeenCalled()

    const { data: filaEditada } = await admin.from('pabellones').select('direccion').eq('id', fila!.id).single()
    expect(filaEditada?.direccion).toBe('Calle Nueva 456')

    vi.mocked(refresh).mockClear()
    const borrado = await accionComo('admin', () => borrarPabellon(fila!.id, nombre))
    expect(borrado).toEqual({ ok: true })
    expect(refresh).toHaveBeenCalled()
  })

  it('rechaza un nombre vacío al crear y al editar, sin tocar la base (feature #844)', async () => {
    const { id, nombre } = await crearPabellonDePrueba()

    vi.mocked(refresh).mockClear()
    const creado = await accionComo('admin', () => crearPabellon('   ', 'Calle Falsa 123', []))
    expect(creado).toEqual({ ok: false, error: 'El nombre no puede quedar vacío.' })
    expect(refresh).not.toHaveBeenCalled()

    vi.mocked(refresh).mockClear()
    const editado = await accionComo('admin', () => actualizarPabellon(id, '', 'Calle Nueva 456'))
    expect(editado).toEqual({ ok: false, error: 'El nombre no puede quedar vacío.' })
    expect(refresh).not.toHaveBeenCalled()
    const { data } = await admin.from('pabellones').select('nombre').eq('id', id).single()
    expect(data?.nombre).toBe(nombre)
  })

  it('un entrenador (no admin) NO puede crear, editar ni borrar un pabellón', async () => {
    const { id: pabellonId, nombre } = await crearPabellonDePrueba()

    const creado = await accionComo('entrenadorPrincipal', () =>
      crearPabellon(`Intruso ${randomUUID()}`, '', [])
    )
    expect(creado.ok).toBe(false)
    if (!creado.ok) expect(creado.error).toMatch(/administrador/i)

    const editado = await accionComo('entrenadorPrincipal', () =>
      actualizarPabellon(pabellonId, 'Nombre no autorizado', '')
    )
    expect(editado.ok).toBe(false)
    if (!editado.ok) expect(editado.error).toMatch(/administrador/i)

    const borrado = await accionComo('entrenadorPrincipal', () => borrarPabellon(pabellonId, nombre))
    expect(borrado.ok).toBe(false)
    if (!borrado.ok) expect(borrado.error).toMatch(/administrador/i)

    const { data: sigueAhi } = await admin.from('pabellones').select('nombre').eq('id', pabellonId).single()
    expect(sigueAhi?.nombre).toBe(nombre)
  })

  // Feature #581: la secretaria entra en /admin, pero solo a Personas.
  it('una secretaria no puede crear un pabellón (gestionarClub)', async () => {
    const creado = await accionComo('secretaria', () => crearPabellon(`Intruso ${randomUUID()}`, '', []))
    expect(creado.ok).toBe(false)
  })

  // Feature #603: el director técnico ve Pabellones, pero en solo lectura.
  it('un director técnico no puede crear un pabellón (gestionarClub)', async () => {
    const creado = await accionComo('directorTecnico', () => crearPabellon(`Intruso ${randomUUID()}`, '', []))
    expect(creado.ok).toBe(false)
  })

  it('borrar un pabellón con una cancha que tiene horarios asociados falla con un mensaje legible', async () => {
    const { id: pabellonId, nombre } = await crearPabellonDePrueba()
    const { id: canchaId } = await crearCanchaDePrueba(pabellonId)
    const { data: equipo, error: errorEquipo } = await admin
      .from('equipos')
      .insert({ nombre: `Equipo de prueba ${randomUUID()}` })
      .select('id')
      .single()
    if (errorEquipo || !equipo) throw new Error(`No se pudo crear el equipo de prueba: ${errorEquipo?.message}`)
    limpieza.equipo(equipo.id as string)

    const { error: errorHorario } = await admin
      .from('horarios_planificados')
      .insert({ equipo_id: equipo.id, cancha_id: canchaId, dia_semana: 1, hora_inicio: '10:00' })
    if (errorHorario) throw new Error(`No se pudo crear el horario de prueba: ${errorHorario.message}`)

    const borrado = await accionComo('admin', () => borrarPabellon(pabellonId, nombre))
    expect(borrado.ok).toBe(false)
    if (!borrado.ok) expect(borrado.error).toMatch(/todavía tiene entrenamientos/i)
  })
})

// Issue #509: un pabellón sede de partidos necesita dirección obligatoria,
// y puede llevar el vínculo (proveedor + id externo) del pabellón importado
// desde un proveedor de competiciones.
describe('crearPabellon / actualizarPabellon — sede_partidos', () => {
  async function idProveedor(code: string): Promise<string> {
    const { data, error } = await admin.from('proveedores_competicion').select('id').eq('code', code).single()
    if (error || !data) throw new Error(`No se encontró el proveedor de prueba "${code}": ${error?.message}`)
    return data.id as string
  }

  it('crear un pabellón sede de partidos sin dirección falla con un mensaje legible', async () => {
    const creado = await accionComo('admin', () =>
      crearPabellon(`Pabellón de prueba ${randomUUID()}`, '', [], true)
    )
    expect(creado.ok).toBe(false)
    if (!creado.ok) expect(creado.error).toMatch(/necesita dirección/i)
  })

  it('crear un pabellón sede de partidos con dirección y vínculo de proveedor los persiste', async () => {
    const nombre = `Pabellón de prueba ${randomUUID()}`
    const proveedorId = await idProveedor('fmvb')

    const creado = await accionComo('admin', () =>
      crearPabellon(nombre, 'Ferial, S/N', [], true, proveedorId, '325')
    )
    expect(creado).toMatchObject({ ok: true })

    const { data: fila } = await admin
      .from('pabellones')
      .select('id, sede_partidos, proveedor_direccion_id, pabellon_externo_id')
      .eq('nombre', nombre)
      .single()
    limpieza.pabellon(fila!.id)
    expect(fila).toMatchObject({ sede_partidos: true, proveedor_direccion_id: proveedorId, pabellon_externo_id: '325' })
  })

  it('editar un pabellón para marcarlo sede de partidos sin dirección falla y no toca la fila', async () => {
    const { id: pabellonId } = await crearPabellonDePrueba()

    const editado = await accionComo('admin', () => actualizarPabellon(pabellonId, 'Nombre', '', true))
    expect(editado.ok).toBe(false)
    if (!editado.ok) expect(editado.error).toMatch(/necesita dirección/i)

    const { data: fila } = await admin.from('pabellones').select('sede_partidos').eq('id', pabellonId).single()
    expect(fila?.sede_partidos).toBe(false)
  })
})

describe('crearCancha / actualizarCancha / borrarCancha', () => {
  it('un admin puede añadir, editar y borrar una cancha', async () => {
    const { id: pabellonId } = await crearPabellonDePrueba()
    const nombre = `Cancha de prueba ${randomUUID()}`

    vi.mocked(refresh).mockClear()
    const creada = await accionComo('admin', () => crearCancha(pabellonId, nombre, { v4000: 4, v5000: 2 }))
    expect(creada).toEqual({ ok: true })
    expect(refresh).toHaveBeenCalled()

    const { data: fila } = await admin.from('canchas').select('id').eq('nombre', nombre).single()
    expect(fila).toBeTruthy()

    vi.mocked(refresh).mockClear()
    const editada = await accionComo('admin', () => actualizarCancha(fila!.id, nombre, { v4000: 5, v5000: 0 }))
    expect(editada).toEqual({ ok: true })
    expect(refresh).toHaveBeenCalled()

    // 0 es una cantidad configurada; null deja el tipo sin configurar.
    const leer = async () =>
      (await admin.from('canchas_balones').select('tipo_balon, cantidad').eq('cancha_id', fila!.id).order('tipo_balon')).data
    expect(await leer()).toEqual([
      { tipo_balon: 'v4000', cantidad: 5 },
      { tipo_balon: 'v5000', cantidad: 0 },
    ])

    expect(await accionComo('admin', () => actualizarCancha(fila!.id, nombre, { v5000: null }))).toEqual({ ok: true })
    expect(await leer()).toEqual([{ tipo_balon: 'v4000', cantidad: 5 }])

    vi.mocked(refresh).mockClear()
    const borrada = await accionComo('admin', () => borrarCancha(fila!.id, nombre))
    expect(borrada).toEqual({ ok: true })
    expect(refresh).toHaveBeenCalled()
  })

  it('un entrenador (no admin) NO puede añadir, editar ni borrar una cancha', async () => {
    const { id: pabellonId } = await crearPabellonDePrueba()
    const { id: canchaId, nombre } = await crearCanchaDePrueba(pabellonId)

    const creada = await accionComo('entrenadorPrincipal', () =>
      crearCancha(pabellonId, `Intrusa ${randomUUID()}`, {})
    )
    expect(creada.ok).toBe(false)
    if (!creada.ok) expect(creada.error).toMatch(/administrador/i)

    const editada = await accionComo('entrenadorPrincipal', () =>
      actualizarCancha(canchaId, 'Nombre no autorizado', { v4000: 9, v5000: 9 })
    )
    expect(editada.ok).toBe(false)
    if (!editada.ok) expect(editada.error).toMatch(/administrador/i)

    const borrada = await accionComo('entrenadorPrincipal', () => borrarCancha(canchaId, nombre))
    expect(borrada.ok).toBe(false)
    if (!borrada.ok) expect(borrada.error).toMatch(/administrador/i)

    const { data: sigueAhi } = await admin.from('canchas').select('nombre').eq('id', canchaId).single()
    expect(sigueAhi?.nombre).toBe(nombre)
  })
})

// Feature #604: el responsable de material edita solo los balones de cada
// cancha (`gestionarBalones`); nombre, cierres y borrado, solo el admin.
describe('actualizarBalonesCancha', () => {
  it('un responsable de material cambia los balones, pero no el nombre ni nada más', async () => {
    const { id: pabellonId } = await crearPabellonDePrueba()
    const { id: canchaId, nombre } = await crearCanchaDePrueba(pabellonId)

    expect(await accionComo('responsableMaterial', () => actualizarBalonesCancha(canchaId, { v4000: 7, v5000: 3 }))).toEqual({ ok: true })
    const { data } = await admin.from('canchas').select('nombre').eq('id', canchaId).single()
    expect(data).toEqual({ nombre })
    const { data: balones } = await admin.from('canchas_balones').select('tipo_balon, cantidad').eq('cancha_id', canchaId).order('tipo_balon')
    expect(balones).toEqual([
      { tipo_balon: 'v4000', cantidad: 7 },
      { tipo_balon: 'v5000', cantidad: 3 },
    ])

    const renombrada = await accionComo('responsableMaterial', () => actualizarCancha(canchaId, 'Otro nombre', { v4000: 1, v5000: 1 }))
    expect(renombrada.ok).toBe(false)
    expect((await accionComo('responsableMaterial', () => borrarCancha(canchaId, nombre))).ok).toBe(false)
    expect((await accionComo('responsableMaterial', () => crearPabellon(`Intruso ${randomUUID()}`, '', []))).ok).toBe(false)
  })

  it.each(['directorTecnico', 'secretaria', 'entrenadorPrincipal'] as const)('%s no puede cambiar los balones', async (usuario) => {
    const { id: pabellonId } = await crearPabellonDePrueba()
    const { id: canchaId } = await crearCanchaDePrueba(pabellonId)

    vi.mocked(refresh).mockClear()
    const resultado = await accionComo(usuario, () => actualizarBalonesCancha(canchaId, { v4000: 99, v5000: 99 }))
    expect(resultado).toEqual({ ok: false, error: 'No tienes permiso para editar los balones.' })
    expect(refresh).not.toHaveBeenCalled()
  })
})

describe('cantidades de balones: cero y vacío (feature #847)', () => {
  it('0 se guarda como 0 y vacío (null) deja el tipo sin configurar, borrando su fila', async () => {
    const { id: pabellonId } = await crearPabellonDePrueba()
    const { id: canchaId, nombre } = await crearCanchaDePrueba(pabellonId)
    const leer = async () =>
      (await admin.from('canchas_balones').select('tipo_balon, cantidad').eq('cancha_id', canchaId).order('tipo_balon')).data

    expect(await accionComo('admin', () => actualizarCancha(canchaId, nombre, { v4000: 0, v5000: 5 }))).toEqual({ ok: true })
    expect(await leer()).toEqual([
      { tipo_balon: 'v4000', cantidad: 0 },
      { tipo_balon: 'v5000', cantidad: 5 },
    ])

    expect(await accionComo('admin', () => actualizarCancha(canchaId, nombre, { v4000: null, v5000: null }))).toEqual({ ok: true })
    expect(await leer()).toEqual([])
  })
})

describe('validación de balones (feature #845)', () => {
  it.each([
    [{ v4000: -1 }, 'enteros'],
    [{ v4000: 1.5 }, 'enteros'],
    [{ v9999: 3 }, 'no existe'],
  ])('rechaza %j sin tocar la base', async (balones, texto) => {
    const { id: pabellonId } = await crearPabellonDePrueba()
    const { id: canchaId } = await crearCanchaDePrueba(pabellonId)

    const resultado = await accionComo('admin', () => actualizarCancha(canchaId, 'Nombre', balones))
    expect(resultado.ok).toBe(false)
    if (!resultado.ok) expect(resultado.error).toMatch(new RegExp(texto))
    const { data } = await admin.from('canchas_balones').select('cancha_id').eq('cancha_id', canchaId)
    expect(data).toEqual([])
  })
})

// Issue #258 (Fase 2 del análisis #239): marcar/reabrir disponibilidad,
// generando (al cerrar) una incidencia automática con el resumen de equipos
// afectados.
describe('cerrarPabellon / reabrirPabellon', () => {
  it('un admin puede cerrar un pabellón: queda no disponible y genera una incidencia con el motivo y los equipos afectados', async () => {
    const adminId = await idDe('admin')
    const { id: pabellonId } = await crearPabellonDePrueba()
    const { id: canchaId } = await crearCanchaDePrueba(pabellonId)
    const equipoId = randomUUID()
    const { error: errorEquipo } = await admin.from('equipos').insert({ id: equipoId, nombre: `Equipo de prueba ${equipoId}` })
    if (errorEquipo) throw errorEquipo
    limpieza.equipo(equipoId)
    const { error: errorHorario } = await admin
      .from('horarios_planificados')
      .insert({ equipo_id: equipoId, cancha_id: canchaId, dia_semana: 1, hora_inicio: '18:00' })
    if (errorHorario) throw errorHorario

    vi.mocked(refresh).mockClear()
    const resultado = await accionComo('admin', () => cerrarPabellon(pabellonId, 'Obras planificadas', '2026-12-01'))
    expect(resultado).toEqual({ ok: true })
    expect(refresh).toHaveBeenCalled()

    const { data: fila } = await admin
      .from('pabellones')
      .select('disponible, cierre_fecha_fin, cerrado_en, cerrado_por')
      .eq('id', pabellonId)
      .single()
    expect(fila?.disponible).toBe(false)
    expect(fila?.cierre_fecha_fin).toBe('2026-12-01')
    expect(fila?.cerrado_en).toBeTruthy()
    expect(fila?.cerrado_por).toBe(adminId)

    const { data: incidencia } = await admin
      .from('incidencias')
      .select('operacion_id, tipo, descripcion, pabellon_id, cancha_id, estado, reportado_por')
      .eq('pabellon_id', pabellonId)
      .eq('tipo', 'cierre_recurso')
      .single()
    expect(incidencia?.estado).toBe('abierta')
    expect(incidencia?.cancha_id).toBeNull()
    expect(incidencia?.reportado_por).toBe(adminId)
    expect(incidencia?.descripcion).toContain('Obras planificadas')
    expect(incidencia?.descripcion).toContain('Equipo de prueba')

    // Techdebt #332: el cierre de recurso sigue insertando solo en
    // "incidencias" — es crear_operacion_para_incidencia() quien crea la
    // cabecera en "operaciones" a partir de ese INSERT.
    const { data: operacion } = await admin
      .from('operaciones')
      .select('tipo, estado, area_responsable, pabellon_id')
      .eq('id', incidencia?.operacion_id)
      .single()
    expect(operacion?.tipo).toBe('incidencia')
    expect(operacion?.estado).toBe('abierta')
    expect(operacion?.area_responsable).toBe('Administración')
    expect(operacion?.pabellon_id).toBe(pabellonId)
  })

  it('reabrir limpia el cierre pero no toca la incidencia ya generada', async () => {
    const { id: pabellonId } = await crearPabellonDePrueba()

    vi.mocked(refresh).mockClear()
    const cerrado = await accionComo('admin', () => cerrarPabellon(pabellonId, 'Techo caído', null))
    expect(cerrado).toEqual({ ok: true })
    expect(refresh).toHaveBeenCalled()

    const { data: incidenciaAntes } = await admin
      .from('incidencias')
      .select('id, estado')
      .eq('pabellon_id', pabellonId)
      .eq('tipo', 'cierre_recurso')
      .single()

    vi.mocked(refresh).mockClear()
    const reabierto = await accionComo('admin', () => reabrirPabellon(pabellonId))
    expect(reabierto).toEqual({ ok: true })
    expect(refresh).toHaveBeenCalled()

    const { data: fila } = await admin
      .from('pabellones')
      .select('disponible, cierre_fecha_fin, cerrado_en, cerrado_por')
      .eq('id', pabellonId)
      .single()
    expect(fila).toEqual({ disponible: true, cierre_fecha_fin: null, cerrado_en: null, cerrado_por: null })

    const { data: incidenciaDespues } = await admin.from('incidencias').select('estado').eq('id', incidenciaAntes!.id).single()
    expect(incidenciaDespues?.estado).toBe('abierta')
  })

  it('un entrenador (no admin) NO puede cerrar ni reabrir un pabellón', async () => {
    const { id: pabellonId } = await crearPabellonDePrueba()

    const cerrado = await accionComo('entrenadorPrincipal', () => cerrarPabellon(pabellonId, 'Intento no autorizado', null))
    expect(cerrado.ok).toBe(false)
    if (!cerrado.ok) expect(cerrado.error).toMatch(/administrador/i)

    const { data: sigueDisponible } = await admin.from('pabellones').select('disponible').eq('id', pabellonId).single()
    expect(sigueDisponible?.disponible).toBe(true)

    const reabierto = await accionComo('entrenadorPrincipal', () => reabrirPabellon(pabellonId))
    expect(reabierto.ok).toBe(false)
    if (!reabierto.ok) expect(reabierto.error).toMatch(/administrador/i)
  })
})

describe('cerrarCancha / reabrirCancha', () => {
  it('un admin puede cerrar una cancha: la incidencia lleva pabellon_id (heredado) y cancha_id', async () => {
    const adminId = await idDe('admin')
    const { id: pabellonId } = await crearPabellonDePrueba()
    const { id: canchaId } = await crearCanchaDePrueba(pabellonId)

    vi.mocked(refresh).mockClear()
    const resultado = await accionComo('admin', () => cerrarCancha(canchaId, 'Suelo dañado', null))
    expect(resultado).toEqual({ ok: true })
    expect(refresh).toHaveBeenCalled()

    const { data: fila } = await admin
      .from('canchas')
      .select('disponible, cerrado_por')
      .eq('id', canchaId)
      .single()
    expect(fila?.disponible).toBe(false)
    expect(fila?.cerrado_por).toBe(adminId)

    const { data: incidencia } = await admin
      .from('incidencias')
      .select('pabellon_id, cancha_id, descripcion')
      .eq('cancha_id', canchaId)
      .eq('tipo', 'cierre_recurso')
      .single()
    expect(incidencia?.pabellon_id).toBe(pabellonId)
    expect(incidencia?.descripcion).toContain('Suelo dañado')
  })

  it('reabrir una cancha la deja de nuevo disponible', async () => {
    const { id: pabellonId } = await crearPabellonDePrueba()
    const { id: canchaId } = await crearCanchaDePrueba(pabellonId)

    await accionComo('admin', () => cerrarCancha(canchaId, 'Motivo', null))
    vi.mocked(refresh).mockClear()
    const reabierta = await accionComo('admin', () => reabrirCancha(canchaId))
    expect(reabierta).toEqual({ ok: true })
    expect(refresh).toHaveBeenCalled()

    const { data: fila } = await admin
      .from('canchas')
      .select('disponible, cierre_fecha_fin, cerrado_en, cerrado_por')
      .eq('id', canchaId)
      .single()
    expect(fila).toEqual({ disponible: true, cierre_fecha_fin: null, cerrado_en: null, cerrado_por: null })
  })

  it('un entrenador (no admin) NO puede cerrar ni reabrir una cancha', async () => {
    const { id: pabellonId } = await crearPabellonDePrueba()
    const { id: canchaId } = await crearCanchaDePrueba(pabellonId)

    const cerrada = await accionComo('entrenadorPrincipal', () => cerrarCancha(canchaId, 'Intento no autorizado', null))
    expect(cerrada.ok).toBe(false)
    if (!cerrada.ok) expect(cerrada.error).toMatch(/administrador/i)

    const { data: sigueDisponible } = await admin.from('canchas').select('disponible').eq('id', canchaId).single()
    expect(sigueDisponible?.disponible).toBe(true)
  })
})

// Issue #509: catálogo de pabellones de un proveedor de competiciones
// (usado por SelectorDireccionFederacion). "manual" no llama a ninguna API
// externa (obtenerPabellonesDelProveedor devuelve [] directamente), así que
// este caso se puede probar sin mockear fetch — FMVBAdapter/RFEVBAdapter
// tienen su propio test de obtenerPabellonesClub* en FMVBAdapter.test.ts/
// RFEVBAdapter.test.ts.
describe('obtenerPabellonesExternos', () => {
  it('un admin obtiene una lista vacía para el proveedor "manual" (sin catálogo de pabellones)', async () => {
    const { data: proveedorManual } = await admin.from('proveedores_competicion').select('id').eq('code', 'manual').single()

    const resultado = await accionComo('admin', () => obtenerPabellonesExternos(proveedorManual!.id))
    expect(resultado).toEqual({ ok: true, pabellones: [] })
  })

  it('un proveedor inactivo o inexistente da un error legible', async () => {
    const resultado = await accionComo('admin', () => obtenerPabellonesExternos(randomUUID()))
    expect(resultado.ok).toBe(false)
    if (!resultado.ok) expect(resultado.error).toMatch(/proveedor/i)
  })

  it('un entrenador (no admin) NO puede consultar el catálogo', async () => {
    const { data: proveedorManual } = await admin.from('proveedores_competicion').select('id').eq('code', 'manual').single()

    const resultado = await accionComo('entrenadorPrincipal', () => obtenerPabellonesExternos(proveedorManual!.id))
    expect(resultado.ok).toBe(false)
    if (!resultado.ok) expect(resultado.error).toMatch(/administrador/i)
  })

  // Feature #751: el id del club sale de la temporada activa. Sin él, el
  // error dice qué falta (sin llegar a llamar a la federación) y enlaza a
  // esa temporada.
  it('sin el id del club de FMVB en la temporada activa, pide configurarlo y enlaza a la temporada', async () => {
    await limpieza.organizador('fmvb', { clubId: '' })
    const { data: proveedorFmvb } = await admin.from('proveedores_competicion').select('id').eq('code', 'fmvb').single()
    const { data: activa } = await admin.from('temporadas').select('id, nombre').eq('activa', true).single()

    const resultado = await accionComo('admin', () => obtenerPabellonesExternos(proveedorFmvb!.id))

    expect(resultado.ok).toBe(false)
    if (resultado.ok) return
    expect(resultado.error).toContain(`Configura «Id del club en FMVB» para la temporada ${activa!.nombre}`)
    expect(resultado.enlace).toBe(`/admin/temporadas/${activa!.id}`)
  })
})
