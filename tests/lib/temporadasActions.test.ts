import { randomUUID } from 'node:crypto'
import { refresh } from 'next/cache'
import { describe, it, expect, afterAll, vi } from 'vitest'
import { crearTemporada, actualizarTemporada, activarTemporada, cerrarTemporada } from '@/app/admin/temporadas/actions'
import { crearPartido, comprobarConflictoHorarioPartido } from '@/app/admin/temporadas/partidosActions'
import { actualizarCatalogoDeProveedor } from '@/app/admin/temporadas/competicionesCatalogoActions'
import { actualizarCompeticion, actualizarReglasCompeticion, crearCompeticion, type DatosCompeticion } from '@/app/admin/temporadas/competicionesCrudActions'
import { obtenerClasificacionCompeticionAction, sincronizarTemporadaAction } from '@/app/admin/temporadas/competicionesSincronizacionActions'
import { actualizarEquipo } from '@/app/admin/temporadas/[id]/equipos/actions'
import { crearHorarioEquipo } from '@/app/admin/temporadas/[id]/equipos/[equipoId]/horariosActions'
import { accionComo } from '../setup/peticionComo'
import { admin, USUARIOS_PRUEBA } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

async function idDe(usuario: keyof typeof USUARIOS_PRUEBA): Promise<string> {
  const { email } = USUARIOS_PRUEBA[usuario]
  const { data, error } = await admin.from('usuarios').select('id').eq('email', email).single()
  if (error || !data) throw new Error(`No se encontró el perfil de prueba "${usuario}" (${email}): ${error?.message}`)
  return data.id as string
}

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

// Feature #263: ventana de administración de temporadas. `temporadas.activa`
// tiene DEFAULT true (pensado solo para la fila sembrada por la migración
// #248) y el índice único parcial `temporadas_una_activa_por_club` solo
// permite una fila activa por club — estos tests cubren que crearTemporada
// nace inactiva y que activarTemporada mueve esa marca sin violar el índice.

async function crearTemporadaDePrueba(activa = false): Promise<{ id: string; nombre: string }> {
  const nombre = `Temporada de prueba ${randomUUID()}`
  const { data, error } = await admin
    .from('temporadas')
    .insert({ nombre, fecha_inicio: '2030-09-01', fecha_fin: '2031-06-30', activa })
    .select('id, nombre')
    .single()
  if (error || !data) throw new Error(`No se pudo crear la temporada de prueba: ${error?.message}`)
  limpieza.temporada(data.id as string)
  return { id: data.id as string, nombre: data.nombre as string }
}

describe('crearTemporada / actualizarTemporada', () => {
  it('un admin puede crear y editar una temporada; nace inactiva', async () => {
    const nombre = `Temporada de prueba ${randomUUID()}`

    vi.mocked(refresh).mockClear()
    const creada = await accionComo('admin', () => crearTemporada(nombre, '2030-09-01', '2031-06-30'))
    expect(creada).toEqual({ ok: true })
    expect(refresh).toHaveBeenCalled()

    const { data: fila } = await admin.from('temporadas').select('id, activa').eq('nombre', nombre).single()
    expect(fila).toBeTruthy()
    expect(fila?.activa).toBe(false)
    const temporadaId = limpieza.temporada(fila!.id as string)

    const nombreEditado = `${nombre} editada`
    const editada = await accionComo('admin', () =>
      actualizarTemporada(temporadaId, nombreEditado, '2030-10-01', '2031-07-15')
    )
    expect(editada).toEqual({ ok: true })

    const { data: filaEditada } = await admin
      .from('temporadas')
      .select('nombre, fecha_inicio, fecha_fin')
      .eq('id', temporadaId)
      .single()
    expect(filaEditada?.nombre).toBe(nombreEditado)
    expect(filaEditada?.fecha_inicio).toBe('2030-10-01')
    expect(filaEditada?.fecha_fin).toBe('2031-07-15')
  })

  it('un entrenador (no admin) NO puede crear ni editar una temporada', async () => {
    const { id: temporadaId, nombre: nombreOriginal } = await crearTemporadaDePrueba()

    const creada = await accionComo('entrenadorPrincipal', () =>
      crearTemporada(`Intrusa ${randomUUID()}`, '2030-09-01', '2031-06-30')
    )
    expect(creada.ok).toBe(false)
    if (!creada.ok) expect(creada.error).toMatch(/administrador/i)

    const editada = await accionComo('entrenadorPrincipal', () =>
      actualizarTemporada(temporadaId, 'Nombre no autorizado', '2030-09-01', '2031-06-30')
    )
    expect(editada.ok).toBe(false)
    if (!editada.ok) expect(editada.error).toMatch(/administrador/i)

    const { data: sigueAhi } = await admin.from('temporadas').select('nombre').eq('id', temporadaId).single()
    expect(sigueAhi?.nombre).toBe(nombreOriginal)
  })
})

// Feature #749: el servidor valida lo mismo que el formulario.
describe('crearTemporada / actualizarTemporada · validación', () => {
  it('rechaza una fecha de fin anterior a la de inicio y los campos vacíos, sin escribir nada', async () => {
    const nombre = `Temporada de prueba ${randomUUID()}`
    const alReves = await accionComo('admin', () => crearTemporada(nombre, '2031-06-30', '2030-09-01'))
    expect(alReves.ok).toBe(false)
    if (!alReves.ok) expect(alReves.error).toMatch(/anterior a la de inicio/i)

    const sinNombre = await accionComo('admin', () => crearTemporada('   ', '2030-09-01', '2031-06-30'))
    expect(sinNombre.ok).toBe(false)
    if (!sinNombre.ok) expect(sinNombre.error).toMatch(/nombre/i)

    const { data: creadas } = await admin.from('temporadas').select('id').eq('nombre', nombre)
    expect(creadas).toEqual([])

    const { id: temporadaId, nombre: nombreOriginal } = await crearTemporadaDePrueba()
    const editada = await accionComo('admin', () => actualizarTemporada(temporadaId, nombreOriginal, '2030-09-01', ''))
    expect(editada.ok).toBe(false)
    if (!editada.ok) expect(editada.error).toMatch(/fecha de fin/i)

    const { data: fila } = await admin.from('temporadas').select('fecha_fin').eq('id', temporadaId).single()
    expect(fila?.fecha_fin).toBe('2031-06-30')
  })
})

// Issue #494 (épica #486): botón "Actualizar todo" del listado de competiciones (`CompeticionesExplorer`, #754)
// — comprobación de permisos/temporada abierta; el detalle de qué
// competiciones sincroniza vive en tests/lib/sincronizarCompeticionesActivas.test.ts.
describe('sincronizarTemporadaAction', () => {
  it('un admin puede lanzar la sincronización masiva de una temporada abierta', async () => {
    const { id: temporadaId } = await crearTemporadaDePrueba()

    vi.mocked(refresh).mockClear()
    const resultado = await accionComo('admin', () => sincronizarTemporadaAction(temporadaId))
    expect(resultado).toEqual({ ok: true, sincronizadas: 0, errores: 0 })
    expect(refresh).toHaveBeenCalled()
  })

  it('un entrenador (no admin) NO puede lanzar la sincronización masiva', async () => {
    const { id: temporadaId } = await crearTemporadaDePrueba()

    const resultado = await accionComo('entrenadorPrincipal', () => sincronizarTemporadaAction(temporadaId))
    expect(resultado.ok).toBe(false)
    if (!resultado.ok) expect(resultado.error).toMatch(/administrador/i)
  })

  it('rechaza sincronizar una temporada cerrada', async () => {
    const { id: temporadaId } = await crearTemporadaDePrueba()
    const cerrado = await admin.from('temporadas').update({ cerrada: true, cerrada_en: new Date().toISOString() }).eq('id', temporadaId)
    if (cerrado.error) throw cerrado.error

    const resultado = await accionComo('admin', () => sincronizarTemporadaAction(temporadaId))
    expect(resultado.ok).toBe(false)
    if (!resultado.ok) expect(resultado.error).toMatch(/cerrada/i)
  })
})

describe('activarTemporada', () => {
  it('un admin puede activar una temporada: desactiva la anterior y pasa a ser el DEFAULT de equipos nuevos', async () => {
    const { data: activaOriginal } = await admin.from('temporadas').select('id').eq('activa', true).single()
    const idOriginal = activaOriginal!.id as string

    const { id: temporadaId } = await crearTemporadaDePrueba()

    try {
      vi.mocked(refresh).mockClear()
      const activada = await accionComo('admin', () => activarTemporada(temporadaId))
      expect(activada).toEqual({ ok: true })
      expect(refresh).toHaveBeenCalled()

      const { data: activas } = await admin.from('temporadas').select('id').eq('activa', true)
      expect(activas).toHaveLength(1)
      expect(activas?.[0].id).toBe(temporadaId)

      const { data: original } = await admin.from('temporadas').select('activa').eq('id', idOriginal).single()
      expect(original?.activa).toBe(false)

      const nombreEquipo = `Equipo de prueba ${randomUUID()}`
      const { data: equipo, error } = await admin
        .from('equipos')
        .insert({ nombre: nombreEquipo })
        .select('id, temporada_id')
        .single()
      if (error || !equipo) throw new Error(`No se pudo crear el equipo de prueba: ${error?.message}`)
      limpieza.equipo(equipo.id as string)
      expect(equipo.temporada_id).toBe(temporadaId)
    } finally {
      // Restaura la temporada activa real cuanto antes, para no dejar el
      // resto de la suite (y el entorno de desarrollo) con una temporada de
      // prueba marcada como activa más tiempo del necesario. Cualquier
      // equipo de OTRO fichero de test que se haya enganchado aquí mientras
      // tanto (mismo DEFAULT que se está probando, bajo ejecución en
      // paralelo) lo repara `borrarTemporadaDePrueba` al limpiar.
      await accionComo('admin', () => activarTemporada(idOriginal))
    }
  })

  it('un entrenador (no admin) NO puede activar una temporada', async () => {
    const { data: activaOriginal } = await admin.from('temporadas').select('id').eq('activa', true).single()
    const idOriginal = activaOriginal!.id as string
    const { id: temporadaId } = await crearTemporadaDePrueba()

    const activada = await accionComo('entrenadorPrincipal', () => activarTemporada(temporadaId))
    expect(activada.ok).toBe(false)
    if (!activada.ok) expect(activada.error).toMatch(/administrador/i)

    const { data: sigueActivaLaOriginal } = await admin.from('temporadas').select('activa').eq('id', idOriginal).single()
    expect(sigueActivaLaOriginal?.activa).toBe(true)
  })

  // Feature #749: ni siquiera un admin; y la activa actual no se toca.
  it('rechaza activar una temporada cerrada', async () => {
    const { data: activaOriginal } = await admin.from('temporadas').select('id').eq('activa', true).single()
    const idOriginal = activaOriginal!.id as string
    const { id: temporadaId } = await crearTemporadaDePrueba()
    await admin.from('temporadas').update({ cerrada: true }).eq('id', temporadaId)

    const activada = await accionComo('admin', () => activarTemporada(temporadaId))
    expect(activada.ok).toBe(false)
    if (!activada.ok) expect(activada.error).toMatch(/cerrada: no se puede activar/i)

    const { data: filas } = await admin.from('temporadas').select('id, activa').in('id', [idOriginal, temporadaId])
    expect(filas?.find((t) => t.id === idOriginal)?.activa).toBe(true)
    expect(filas?.find((t) => t.id === temporadaId)?.activa).toBe(false)
  })
})

// Issue #361 ("histórico inmutable"): cierre irreversible desde la UI —
// columnas de auditoría cerrada/cerrada_en/cerrada_por, mismo patrón que
// pabellones/canchas (issue #258) pero sin acción de "reabrir".
describe('cerrarTemporada', () => {
  it('un admin puede cerrar una temporada: queda cerrada con auditoría y ya no se puede editar', async () => {
    const adminId = await idDe('admin')
    const { id: temporadaId } = await crearTemporadaDePrueba()

    vi.mocked(refresh).mockClear()
    const cerrada = await accionComo('admin', () => cerrarTemporada(temporadaId))
    expect(cerrada).toEqual({ ok: true })
    expect(refresh).toHaveBeenCalled()

    const { data: fila } = await admin
      .from('temporadas')
      .select('cerrada, cerrada_en, cerrada_por')
      .eq('id', temporadaId)
      .single()
    expect(fila?.cerrada).toBe(true)
    expect(fila?.cerrada_en).toBeTruthy()
    expect(fila?.cerrada_por).toBe(adminId)

    const editada = await accionComo('admin', () => actualizarTemporada(temporadaId, 'Nombre no autorizado', '2030-09-01', '2031-06-30'))
    expect(editada.ok).toBe(false)
    if (!editada.ok) expect(editada.error).toMatch(/cerrada/i)
  })

  it('un entrenador (no admin) NO puede cerrar una temporada', async () => {
    const { id: temporadaId } = await crearTemporadaDePrueba()

    const cerrada = await accionComo('entrenadorPrincipal', () => cerrarTemporada(temporadaId))
    expect(cerrada.ok).toBe(false)
    if (!cerrada.ok) expect(cerrada.error).toMatch(/administrador/i)

    const { data: sigueAbierta } = await admin.from('temporadas').select('cerrada').eq('id', temporadaId).single()
    expect(sigueAbierta?.cerrada).toBe(false)
  })
})

// Issue #361: bloqueo de escritura en código (sin RLS real, mismo criterio
// que el resto de lib/db/) para cualquier punto que dependa de equipo_id/
// temporada_id — auditado con grep amplio sobre equipos, horarios_planificados,
// eventos/partidos y competiciones (lib/db/comprobarTemporadaAbierta.ts).
describe('bloqueo de escritura en una temporada cerrada', () => {
  async function crearEquipoEnTemporadaCerrada(): Promise<{ equipoId: string; canchaId: string }> {
    const { id: temporadaId } = await crearTemporadaDePrueba()
    const equipoId = randomUUID()
    const { error: errorEquipo } = await admin
      .from('equipos')
      .insert({ id: equipoId, nombre: `Equipo de prueba ${equipoId}`, temporada_id: temporadaId })
    if (errorEquipo) throw errorEquipo
    limpieza.equipo(equipoId)

    const pabellonId = randomUUID()
    const canchaId = randomUUID()
    await admin.from('pabellones').insert({ id: pabellonId, nombre: `Pabellón de prueba ${pabellonId}` })
    await admin.from('canchas').insert({ id: canchaId, pabellon_id: pabellonId, nombre: `Cancha de prueba ${canchaId}` })
    limpieza.pabellon(pabellonId)

    const cerrado = await admin.from('temporadas').update({ cerrada: true, cerrada_en: new Date().toISOString() }).eq('id', temporadaId)
    if (cerrado.error) throw cerrado.error

    return { equipoId, canchaId }
  }

  it('actualizarEquipo rechaza editar un equipo de una temporada cerrada', async () => {
    const { equipoId } = await crearEquipoEnTemporadaCerrada()

    const resultado = await accionComo('admin', () => actualizarEquipo(equipoId, 'Nombre no autorizado', 'federado', 'senior', 'masculino'))
    expect(resultado.ok).toBe(false)
    if (!resultado.ok) expect(resultado.error).toMatch(/cerrada/i)
  })

  it('crearHorarioEquipo rechaza un horario para un equipo de una temporada cerrada', async () => {
    const { equipoId, canchaId } = await crearEquipoEnTemporadaCerrada()

    const resultado = await accionComo('admin', () =>
      crearHorarioEquipo({ equipoId, canchaId, diaSemana: 1, horaInicio: '10:00', duracionMinutos: 90, entrenadorId: '', vigenteDesde: '2030-09-01', vigenteHasta: '2031-06-30' })
    )
    expect(resultado.ok).toBe(false)
    if (!resultado.ok) expect(resultado.error).toMatch(/cerrada/i)
  })

  it('crearPartido rechaza un partido para un equipo de una temporada cerrada', async () => {
    const { equipoId } = await crearEquipoEnTemporadaCerrada()

    const resultado = await accionComo('admin', () =>
      crearPartido({
        equipoId,
        rival: 'Rival de prueba',
        fechaHoraISO: '2030-11-15T17:30:00',
        esLocal: false,
        ocupacion: null,
        lugar: 'Pabellón visitante',
        direccion: null,
        jornada: null,
        competicion: null,
        entrenadorId: null,
      })
    )
    expect(resultado.ok).toBe(false)
    if (!resultado.ok) expect(resultado.error).toMatch(/cerrada/i)
  })

  it('crearCompeticion rechaza una competición para un equipo de una temporada cerrada', async () => {
    const { equipoId } = await crearEquipoEnTemporadaCerrada()
    const { data: proveedor, error } = await admin.from('proveedores_competicion').select('id').eq('code', 'manual').single()
    if (error || !proveedor) throw new Error(`No se encontró el proveedor manual: ${error?.message}`)

    const resultado = await accionComo('admin', () =>
      crearCompeticion({
        equipoId,
        proveedorId: proveedor.id as string,
        externalId: null,
        temporadaExterna: null,
        categoria: 'senior',
        genero: 'masculino',
        division: null,
        grupo: null,
        nombre: null,
        tipoCompeticion: null,
        modalidad: 'pista',
        setsPorPartido: 5,
        fechaFin: null,
      })
    )
    expect(resultado.ok).toBe(false)
    if (!resultado.ok) expect(resultado.error).toMatch(/cerrada/i)
  })
})

// Bugfix #652: expone equipos y horarios — solo para gestionarDeportivo.
describe('comprobarConflictoHorarioPartido', () => {
  const CANCHA_INEXISTENTE = '00000000-0000-0000-0000-00000000ffff'

  it.each(['entrenadorPrincipal', 'secretaria'] as const)('%s no puede consultarlo', async (usuario) => {
    const resultado = await accionComo(usuario, () =>
      comprobarConflictoHorarioPartido([CANCHA_INEXISTENTE], '2026-06-20T10:00:00.000Z', 120, randomUUID())
    )

    expect(resultado).toEqual({ ok: false, error: 'Solo un administrador puede hacer esto.' })
  })

  it('el director técnico sí puede consultarlo', async () => {
    const resultado = await accionComo('directorTecnico', () =>
      comprobarConflictoHorarioPartido([CANCHA_INEXISTENTE], '2026-06-20T10:00:00.000Z', 120, randomUUID())
    )

    expect(resultado).toEqual({ ok: true, conflictos: [] })
  })
})

// Feature #754: al crear una competición solo valen los organizadores
// habilitados en la temporada del equipo (#750), también en el servidor.
describe('crearCompeticion · organizadores habilitados', () => {
  async function crearEquipoEnTemporada(temporadaId: string): Promise<string> {
    const equipoId = randomUUID()
    const { error } = await admin.from('equipos').insert({ id: equipoId, nombre: `Equipo de prueba ${equipoId}`, temporada_id: temporadaId })
    if (error) throw error
    return limpieza.equipo(equipoId)
  }

  async function idProveedorManual(): Promise<string> {
    const { data, error } = await admin.from('proveedores_competicion').select('id').eq('code', 'manual').single()
    if (error || !data) throw new Error(`No se encontró el proveedor manual: ${error?.message}`)
    return data.id as string
  }

  const datosManual = (equipoId: string, proveedorId: string): DatosCompeticion => ({
    equipoId,
    proveedorId,
    externalId: null,
    temporadaExterna: null,
    categoria: 'senior',
    genero: 'masculino',
    division: null,
    grupo: null,
    nombre: 'Liga de prueba',
    tipoCompeticion: null,
    modalidad: 'pista',
    setsPorPartido: 5,
    fechaFin: null,
  })

  it('rechaza un organizador que no está habilitado en la temporada', async () => {
    const { id: temporadaId } = await crearTemporadaDePrueba()
    const equipoId = await crearEquipoEnTemporada(temporadaId)
    const proveedorId = await idProveedorManual()

    const resultado = await accionComo('admin', () => crearCompeticion(datosManual(equipoId, proveedorId)))
    expect(resultado.ok).toBe(false)
    if (!resultado.ok) expect(resultado.error).toMatch(/no está habilitado/i)

    const { count } = await admin.from('competiciones').select('id', { count: 'exact', head: true }).eq('equipo_id', equipoId)
    expect(count).toBe(0)
  })

  it('acepta un organizador habilitado en la temporada', async () => {
    const { id: temporadaId } = await crearTemporadaDePrueba()
    const equipoId = await crearEquipoEnTemporada(temporadaId)
    const proveedorId = await idProveedorManual()
    await limpieza.organizador('manual', {}, temporadaId)

    vi.mocked(refresh).mockClear()
    const resultado = await accionComo('admin', () => crearCompeticion(datosManual(equipoId, proveedorId)))
    const { data } = await admin.from('competiciones').select('id').eq('equipo_id', equipoId)
    for (const fila of data ?? []) limpieza.competicion(fila.id as string)

    expect(resultado).toEqual({ ok: true })
    expect(refresh).toHaveBeenCalled()
    expect(data).toHaveLength(1)
  })

  // Feature #764: modalidad, sets por partido y fecha de fin.
  it('feature #764: guarda modalidad, sets y fecha de fin', async () => {
    const { id: temporadaId } = await crearTemporadaDePrueba()
    const equipoId = await crearEquipoEnTemporada(temporadaId)
    const proveedorId = await idProveedorManual()
    await limpieza.organizador('manual', {}, temporadaId)

    const resultado = await accionComo('admin', () =>
      crearCompeticion({ ...datosManual(equipoId, proveedorId), modalidad: 'playa', setsPorPartido: 3, fechaFin: '2031-05-31' })
    )
    const { data } = await admin.from('competiciones').select('id, modalidad, sets_por_partido, fecha_fin').eq('equipo_id', equipoId)
    for (const fila of data ?? []) limpieza.competicion(fila.id as string)

    expect(resultado).toEqual({ ok: true })
    expect(data?.[0]).toMatchObject({ modalidad: 'playa', sets_por_partido: 3, fecha_fin: '2031-05-31' })
  })

  it('feature #764: rechaza voleibol playa a 5 sets antes de tocar la base de datos', async () => {
    const resultado = await accionComo('admin', () =>
      crearCompeticion({ ...datosManual(randomUUID(), randomUUID()), modalidad: 'playa', setsPorPartido: 5 })
    )
    expect(resultado).toEqual({ ok: false, error: expect.stringMatching(/playa/) })
  })

  it('feature #764: con partidos finalizados, el enlace no se edita pero modalidad, sets y fecha de fin sí', async () => {
    const { id: temporadaId } = await crearTemporadaDePrueba()
    const equipoId = await crearEquipoEnTemporada(temporadaId)
    const proveedorId = await idProveedorManual()
    const { data: competicion, error } = await admin
      .from('competiciones')
      .insert({ equipo_id: equipoId, proveedor_id: proveedorId, external_id: `manual-${randomUUID()}` })
      .select('id')
      .single()
    if (error || !competicion) throw new Error(`No se pudo crear la competición de prueba: ${error?.message}`)
    const competicionId = limpieza.competicion(competicion.id as string)
    // El evento cae con el equipo (limpieza.equipo borra sus eventos, y los partidos en cascada).
    const { data: evento, error: errorEvento } = await admin
      .from('eventos')
      .insert({ tipo: 'partido', equipo_id: equipoId, fecha_hora: '2030-10-11T16:00:00Z', estado: 'pendiente' })
      .select('id')
      .single()
    if (errorEvento || !evento) throw new Error(`No se pudo crear el evento de prueba: ${errorEvento?.message}`)
    const { error: errorPartido } = await admin
      .from('partidos')
      .insert({ evento_id: evento.id, rival: 'Rival', es_local: true, competicion_id: competicionId, estado: 'finalizado' })
    if (errorPartido) throw errorPartido

    vi.mocked(refresh).mockClear()
    const edicion = await accionComo('admin', () => actualizarCompeticion(competicionId, { ...datosManual(equipoId, proveedorId), nombre: 'Otro nombre' }))
    expect(edicion).toEqual({ ok: false, error: expect.stringMatching(/solo se pueden cambiar la modalidad, los sets y la fecha de fin/) })
    expect(refresh).not.toHaveBeenCalled()

    const reglas = await accionComo('admin', () =>
      actualizarReglasCompeticion(competicionId, { modalidad: 'pista', setsPorPartido: null, fechaFin: '2031-05-31' })
    )
    expect(reglas).toEqual({ ok: true })
    const { data: fila } = await admin.from('competiciones').select('nombre, sets_por_partido, fecha_fin').eq('id', competicionId).single()
    expect(fila).toEqual({ nombre: null, sets_por_partido: null, fecha_fin: '2031-05-31' })
  })

  it('feature #764: un entrenador no puede cambiar las reglas de una competición', async () => {
    const resultado = await accionComo('entrenadorPrincipal', () =>
      actualizarReglasCompeticion(randomUUID(), { modalidad: 'pista', setsPorPartido: 5, fechaFin: null })
    )
    expect(resultado).toEqual({ ok: false, error: 'Solo un administrador puede hacer esto.' })
  })
})

describe('actualizarCatalogoDeProveedor · temporada cerrada', () => {
  it('rechaza actualizar el catálogo desde una temporada cerrada', async () => {
    const { id: temporadaId } = await crearTemporadaDePrueba()
    const cerrado = await admin.from('temporadas').update({ cerrada: true, cerrada_en: new Date().toISOString() }).eq('id', temporadaId)
    if (cerrado.error) throw cerrado.error
    const { data: proveedor, error } = await admin.from('proveedores_competicion').select('id').eq('code', 'manual').single()
    if (error || !proveedor) throw new Error(`No se encontró el proveedor manual: ${error?.message}`)

    const resultado = await accionComo('admin', () => actualizarCatalogoDeProveedor(proveedor.id as string, temporadaId))
    expect(resultado.ok).toBe(false)
    if (!resultado.ok) expect(resultado.error).toMatch(/cerrada/i)
  })
})

describe('obtenerClasificacionCompeticionAction', () => {
  it('un admin la obtiene (vacía para una competición sin clasificación)', async () => {
    const resultado = await accionComo('admin', () => obtenerClasificacionCompeticionAction(randomUUID()))
    expect(resultado).toEqual({ ok: true, filas: [] })
  })

  it('un entrenador (sin gestionarDeportivo) no puede', async () => {
    const resultado = await accionComo('entrenadorPrincipal', () => obtenerClasificacionCompeticionAction(randomUUID()))
    expect(resultado.ok).toBe(false)
    if (!resultado.ok) expect(resultado.error).toMatch(/administrador/i)
  })
})
