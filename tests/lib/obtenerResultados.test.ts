import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll, beforeAll } from 'vitest'
import { obtenerResultados } from '@/lib/competiciones/obtenerResultados'
import { admin, idDeUsuarioDePrueba } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

// Feature #583 (RLS real): las lecturas corren en nombre de un usuario del club.
let usuarioPruebaId: string
beforeAll(async () => {
  usuarioPruebaId = await idDeUsuarioDePrueba('entrenadorPrincipal')
})

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

async function crearEquipoDePrueba(nombre = `Equipo de prueba ${randomUUID()}`): Promise<string> {
  const { data, error } = await admin.from('equipos').insert({ nombre }).select('id').single()
  if (error || !data) throw new Error(`No se pudo crear el equipo de prueba: ${error?.message}`)
  return limpieza.equipo(data.id as string)
}

// Sembrado por la migración de la #357 — mismo helper que obtenerClasificaciones.test.ts.
async function obtenerProveedorManualId(): Promise<string> {
  const { data, error } = await admin.from('proveedores_competicion').select('id').eq('code', 'manual').single()
  if (error || !data) throw new Error(`No se pudo obtener el proveedor 'manual' sembrado: ${error?.message}`)
  return data.id as string
}

async function crearCompeticionDePrueba(
  equipoId: string,
  opciones: { nombre?: string; tipoCompeticion?: string } = {}
): Promise<string> {
  const proveedorId = await obtenerProveedorManualId()
  const { data, error } = await admin
    .from('competiciones')
    .insert({
      equipo_id: equipoId,
      proveedor_id: proveedorId,
      external_id: `manual-${randomUUID()}`,
      nombre: opciones.nombre ?? null,
      tipo_competicion: opciones.tipoCompeticion ?? null,
    })
    .select('id')
    .single()
  if (error || !data) throw new Error(`No se pudo crear la competición de prueba: ${error?.message}`)
  return limpieza.competicion(data.id as string)
}

async function crearPartidoDePrueba(
  equipoId: string,
  competicionId: string,
  opciones: {
    rival?: string
    esLocal?: boolean
    fechaHora?: string
    estado?: string
    origen?: string
    setsFavor?: number | null
    setsContra?: number | null
    jornada?: string | null
  } = {}
): Promise<void> {
  const { data: evento, error: errorEvento } = await admin
    .from('eventos')
    .insert({ tipo: 'partido', equipo_id: equipoId, fecha_hora: opciones.fechaHora ?? '2030-10-05T18:00:00+02:00' })
    .select('id')
    .single()
  if (errorEvento || !evento) throw new Error(`No se pudo crear el evento de prueba: ${errorEvento?.message}`)

  const { error: errorPartido } = await admin.from('partidos').insert({
    evento_id: evento.id,
    competicion_id: competicionId,
    external_id: `partido-${randomUUID()}`,
    rival: opciones.rival ?? 'Rival de prueba',
    es_local: opciones.esLocal ?? true,
    estado: opciones.estado ?? 'finalizado',
    origen: opciones.origen ?? 'sincronizado',
    sets_favor: opciones.setsFavor ?? null,
    sets_contra: opciones.setsContra ?? null,
    jornada: opciones.jornada ?? null,
  })
  if (errorPartido) throw new Error(`No se pudo crear el partido de prueba: ${errorPartido.message}`)
}

describe('obtenerResultados', () => {
  it('sin equipoIds, devuelve la lista vacía sin consultar', async () => {
    expect(await obtenerResultados([], usuarioPruebaId)).toEqual([])
  })

  it('un equipo sin competición enlazada no genera ninguna entrada', async () => {
    const equipoId = await crearEquipoDePrueba()
    expect(await obtenerResultados([equipoId], usuarioPruebaId)).toEqual([])
  })

  it('una competición sin partidos finalizados todavía no genera entrada', async () => {
    const equipoId = await crearEquipoDePrueba()
    await crearCompeticionDePrueba(equipoId)
    expect(await obtenerResultados([equipoId], usuarioPruebaId)).toEqual([])
  })

  it('ignora partidos no finalizados y partidos manuales (origen distinto de sincronizado)', async () => {
    const equipoId = await crearEquipoDePrueba()
    const competicionId = await crearCompeticionDePrueba(equipoId)
    await crearPartidoDePrueba(equipoId, competicionId, { estado: 'confirmado' })
    await crearPartidoDePrueba(equipoId, competicionId, { estado: 'finalizado', origen: 'manual' })

    expect(await obtenerResultados([equipoId], usuarioPruebaId)).toEqual([])
  })

  it('devuelve los partidos jugados ordenados por fecha descendente, con la etiqueta de la competición', async () => {
    const equipoId = await crearEquipoDePrueba()
    const competicionId = await crearCompeticionDePrueba(equipoId, { nombre: 'Liga de prueba' })
    await crearPartidoDePrueba(equipoId, competicionId, {
      rival: 'Más antiguo',
      fechaHora: '2030-10-05T18:00:00+02:00',
      esLocal: true,
      setsFavor: 3,
      setsContra: 1,
    })
    await crearPartidoDePrueba(equipoId, competicionId, {
      rival: 'Más reciente',
      fechaHora: '2030-10-12T18:00:00+02:00',
      esLocal: false,
      setsFavor: 0,
      setsContra: 3,
    })

    const resultado = await obtenerResultados([equipoId], usuarioPruebaId)

    expect(resultado).toHaveLength(1)
    expect(resultado[0].equipoId).toBe(equipoId)
    expect(resultado[0].competicionId).toBe(competicionId)
    expect(resultado[0].competicionEtiqueta).toBe('Liga de prueba')
    expect(resultado[0].partidos.map((p) => p.rival)).toEqual(['Más reciente', 'Más antiguo'])
    expect(resultado[0].partidos[0]).toMatchObject({ esLocal: false, setsFavor: 0, setsContra: 3 })
    expect(resultado[0].partidos[1]).toMatchObject({ esLocal: true, setsFavor: 3, setsContra: 1 })
  })

  it('un partido finalizado y sincronizado sin sets todavía se lista con sets null', async () => {
    const equipoId = await crearEquipoDePrueba()
    const competicionId = await crearCompeticionDePrueba(equipoId)
    await crearPartidoDePrueba(equipoId, competicionId, { setsFavor: null, setsContra: null })

    const resultado = await obtenerResultados([equipoId], usuarioPruebaId)

    expect(resultado[0].partidos[0]).toMatchObject({ setsFavor: null, setsContra: null })
  })

  // Issue #518: la etiqueta debe llevar el tipo de competición delante
  // (issue #513), y cada partido su jornada, para el prefijo "Jornada X"
  // delante de "vs rival" en `ListaResultadosCompacta`.
  it('antepone el tipo de competición a la etiqueta e incluye la jornada de cada partido', async () => {
    const equipoId = await crearEquipoDePrueba()
    const competicionId = await crearCompeticionDePrueba(equipoId, { nombre: 'Liga de prueba', tipoCompeticion: 'Federadas' })
    await crearPartidoDePrueba(equipoId, competicionId, { jornada: '5' })

    const resultado = await obtenerResultados([equipoId], usuarioPruebaId)

    expect(resultado[0].competicionEtiqueta).toBe('Federadas · Liga de prueba')
    expect(resultado[0].partidos[0].jornada).toBe('5')
  })
})
