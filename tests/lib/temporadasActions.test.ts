import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import { crearTemporada, actualizarTemporada, activarTemporada } from '@/app/admin/temporadas/actions'
import { accionComo } from '../setup/peticionComo'
import { admin } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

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

    const creada = await accionComo('admin', () => crearTemporada(nombre, '2030-09-01', '2031-06-30'))
    expect(creada).toEqual({ ok: true })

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

describe('activarTemporada', () => {
  it('un admin puede activar una temporada: desactiva la anterior y pasa a ser el DEFAULT de equipos nuevos', async () => {
    const { data: activaOriginal } = await admin.from('temporadas').select('id').eq('activa', true).single()
    const idOriginal = activaOriginal!.id as string

    const { id: temporadaId } = await crearTemporadaDePrueba()

    try {
      const activada = await accionComo('admin', () => activarTemporada(temporadaId))
      expect(activada).toEqual({ ok: true })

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
})
