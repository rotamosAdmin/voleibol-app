import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll, afterEach, vi } from 'vitest'
import { equiposExternosAction } from '@/app/admin/temporadas/competicionesCatalogoActions'
import { actualizarCompeticion, crearCompeticion, type DatosCompeticion } from '@/app/admin/temporadas/competicionesCrudActions'
import { CompetitionService } from '@/lib/competiciones/CompetitionService'
import { accionComo } from '../setup/peticionComo'
import { admin } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'
import { almacenClupikDePrueba, EQUIPO_COLLADO_A, GRUPO_ORO, paginasGrupoOro, TEMPORADA_CLUPIK } from '../setup/almacenClupikDePrueba'

// Feature #1063: enlazar una competición de ADS Sierra (Clupik) eligiendo
// nuestro equipo en el grupo. Las acciones guardan `competiciones.equipo_externo`,
// cambiar solo el equipo vuelve a sincronizar, y los equipos salen de la
// clasificación subida a Storage (aquí en memoria: nunca se pide nada a
// clupik.pro ni al Storage real). Todo lo que se crea se registra en
// `limpieza` nada más crearlo.

const almacen = vi.hoisted(() => ({ actual: null as null | ReturnType<typeof import('../setup/almacenClupikDePrueba').almacenClupikDePrueba> }))
vi.mock('@/lib/competiciones/proveedores/almacenClupik', async (original) => ({
  ...(await original<typeof import('@/lib/competiciones/proveedores/almacenClupik')>()),
  almacenClupikEnStorage: () => almacen.actual,
}))

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())
afterEach(() => {
  vi.restoreAllMocks()
})

const CODE_CLUPIK = 'clupik-ads-sierra'

async function crearTemporadaConEquipo(): Promise<{ temporadaId: string; equipoId: string }> {
  const { data, error } = await admin
    .from('temporadas')
    .insert({ nombre: `Temporada de prueba ${randomUUID()}`, fecha_inicio: '2030-09-01', fecha_fin: '2031-06-30', activa: false })
    .select('id')
    .single()
  if (error || !data) throw new Error(`No se pudo crear la temporada de prueba: ${error?.message}`)
  const temporadaId = limpieza.temporada(data.id as string)
  const equipoId = randomUUID()
  const { error: errorEquipo } = await admin.from('equipos').insert({ id: equipoId, nombre: `Equipo de prueba ${equipoId}`, temporada_id: temporadaId })
  if (errorEquipo) throw errorEquipo
  return { temporadaId, equipoId: limpieza.equipo(equipoId) }
}

async function idProveedorClupik(): Promise<string> {
  const { data, error } = await admin.from('proveedores_competicion').select('id').eq('code', CODE_CLUPIK).single()
  if (error || !data) throw new Error(`No se encontró el organizador ${CODE_CLUPIK}: ${error?.message}`)
  return data.id as string
}

const datosClupik = (equipoId: string, proveedorId: string, equipoExterno: string | null): DatosCompeticion => ({
  equipoId,
  proveedorId,
  externalId: GRUPO_ORO,
  temporadaExterna: TEMPORADA_CLUPIK,
  categoria: 'cadete',
  genero: 'femenino',
  division: '2ª Fase',
  grupo: 'Grupo Oro',
  nombre: null,
  tipoCompeticion: null,
  equipoExterno,
  modalidad: 'pista',
  setsPorPartido: 3,
  fechaFin: null,
})

async function competicionesDe(equipoId: string) {
  const { data } = await admin.from('competiciones').select('id, external_id, temporada_externa, equipo_externo, sets_por_partido').eq('equipo_id', equipoId)
  for (const fila of data ?? []) limpieza.competicion(fila.id as string)
  return data ?? []
}

describe('crearCompeticion / actualizarCompeticion con el equipo de Clupik (feature #1063)', () => {
  it('guarda el grupo, la carpeta de la temporada, el equipo elegido y los 3 sets', async () => {
    const { temporadaId, equipoId } = await crearTemporadaConEquipo()
    const proveedorId = await idProveedorClupik()
    await limpieza.organizador(CODE_CLUPIK, {}, temporadaId)

    const resultado = await accionComo('admin', () => crearCompeticion(datosClupik(equipoId, proveedorId, '15962090')))
    const filas = await competicionesDe(equipoId)

    expect(resultado).toEqual({ ok: true })
    expect(filas).toEqual([
      expect.objectContaining({ external_id: GRUPO_ORO, temporada_externa: TEMPORADA_CLUPIK, equipo_externo: '15962090', sets_por_partido: 3 }),
    ])
  })

  it('rechaza un equipo que no son dígitos antes de tocar la base de datos', async () => {
    const resultado = await accionComo('admin', () => crearCompeticion(datosClupik(randomUUID(), randomUUID(), '1; drop')))
    expect(resultado).toEqual({ ok: false, error: 'El equipo elegido en el organizador no es válido.' })
  })

  it('cambiar solo el equipo lo guarda y vuelve a sincronizar la competición', async () => {
    const { temporadaId, equipoId } = await crearTemporadaConEquipo()
    const proveedorId = await idProveedorClupik()
    await limpieza.organizador(CODE_CLUPIK, {}, temporadaId)
    expect(await accionComo('admin', () => crearCompeticion(datosClupik(equipoId, proveedorId, '15962090')))).toEqual({ ok: true })
    const [{ id: competicionId }] = await competicionesDe(equipoId)
    const sincronizar = vi.spyOn(CompetitionService.prototype, 'sincronizarCompeticion').mockResolvedValue({ ok: true } as never)

    const sinCambios = await accionComo('admin', () => actualizarCompeticion(competicionId as string, datosClupik(equipoId, proveedorId, '15962090')))
    expect(sinCambios).toEqual({ ok: true })
    expect(sincronizar).not.toHaveBeenCalled()

    const otroEquipo = await accionComo('admin', () => actualizarCompeticion(competicionId as string, datosClupik(equipoId, proveedorId, '15962086')))
    expect(otroEquipo).toEqual({ ok: true })
    expect(sincronizar).toHaveBeenCalledWith(competicionId)
    const [fila] = await competicionesDe(equipoId)
    expect(fila.equipo_externo).toBe('15962086')
  })
})

describe('equiposExternosAction (feature #1063)', () => {
  it('lista los equipos de la clasificación subida del grupo', async () => {
    const proveedorId = await idProveedorClupik()
    almacen.actual = almacenClupikDePrueba(paginasGrupoOro())

    const resultado = await accionComo('admin', () => equiposExternosAction(proveedorId, GRUPO_ORO, TEMPORADA_CLUPIK))

    expect(resultado.ok).toBe(true)
    if (resultado.ok) {
      expect(resultado.opciones).toHaveLength(10)
      expect(resultado.opciones).toContainEqual({ id: EQUIPO_COLLADO_A, nombre: 'COLLADO VILLALBA A' })
    }
  })

  it('sin la clasificación subida, lo dice', async () => {
    const proveedorId = await idProveedorClupik()
    almacen.actual = almacenClupikDePrueba()

    const resultado = await accionComo('admin', () => equiposExternosAction(proveedorId, GRUPO_ORO, TEMPORADA_CLUPIK))

    expect(resultado).toEqual({ ok: false, error: expect.stringMatching(/^Falta la página de Clasificación/) })
  })

  it('un organizador que no elige equipo no lista nada, y un entrenador no puede', async () => {
    const { data: manual } = await admin.from('proveedores_competicion').select('id').eq('code', 'manual').single()

    expect(await accionComo('admin', () => equiposExternosAction(manual?.id as string, GRUPO_ORO, TEMPORADA_CLUPIK))).toEqual({
      ok: false,
      error: 'Este organizador no necesita elegir el equipo.',
    })
    expect(await accionComo('entrenadorPrincipal', () => equiposExternosAction(randomUUID(), GRUPO_ORO, TEMPORADA_CLUPIK))).toEqual({
      ok: false,
      error: 'Solo un administrador puede hacer esto.',
    })
  })
})
