import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterEach } from 'vitest'
import { obtenerProximosPartidos } from '@/lib/resumen/obtenerProximosPartidos'
import { fechaHoyEnZonaClub, ZONA_HORARIA_POR_DEFECTO } from '@/lib/zonaHoraria'
import { admin } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'
import { horaEnZona } from '@/lib/formatoFecha'

// Zona del club de prueba (la que tiene `clubes.zona_horaria` por defecto).
const zona = ZONA_HORARIA_POR_DEFECTO

// `afterEach` (no `afterAll`): esta consulta no filtra por equipo, así que
// un partido futuro que sobreviva de un `it` anterior compite por el mismo
// hueco de "los dos próximos" en el siguiente `it` de este mismo fichero.
const limpieza = registroDeLimpieza()
afterEach(() => limpieza.limpiar())

async function idPerfilPorEmail(email: string): Promise<string> {
  const { data } = await admin.from('usuarios').select('id').eq('email', email).single()
  return data!.id as string
}

async function crearCanchaDePrueba(): Promise<string> {
  const pabellonId = randomUUID()
  const canchaId = randomUUID()
  await admin.from('pabellones').insert({ id: pabellonId, nombre: `Pabellón de prueba ${pabellonId}` })
  await admin.from('canchas').insert({ id: canchaId, pabellon_id: pabellonId, nombre: `Cancha de prueba ${canchaId}` })
  limpieza.pabellon(pabellonId)
  return canchaId
}

async function crearEquipoDePrueba(tipoLiga: string | null = null): Promise<{ id: string; nombre: string }> {
  const id = randomUUID()
  const nombre = `Equipo de prueba ${id}`
  await admin.from('equipos').insert({ id, nombre, tipo_liga: tipoLiga })
  limpieza.equipo(id)
  return { id, nombre }
}

// Offset en minutos (no en días): otros ficheros de test insertan partidos a
// horas fijas del día (p. ej. "hoy 18:00", "el lunes de esta semana") que
// compiten por el mismo hueco global de "los dos próximos partidos del
// club" — sin filtro por equipo, `obtenerProximosPartidos` no puede
// distinguir los propios de este fichero. Anclar al minuto exacto de
// ejecución hace prácticamente imposible que esos datos fijos caigan más
// cerca que los de aquí (mismo problema de fondo que la cancha semilla
// compartida, ver memoria del proyecto).
function fechaEnMinutosDesdeAhora(minutos: number): string {
  return new Date(Date.now() + minutos * 60 * 1000).toISOString()
}

async function crearPartidoDePrueba(opciones: {
  equipoId: string
  canchaId?: string | null
  fechaHoraISO: string
  rival?: string
  esLocal?: boolean
  lugar?: string | null
  estado?: string
}): Promise<void> {
  const { data: evento } = await admin
    .from('eventos')
    .insert({
      tipo: 'partido',
      equipo_id: opciones.equipoId,
      cancha_id: opciones.canchaId ?? null,
      fecha_hora: opciones.fechaHoraISO,
      duracion_minutos: 90,
    })
    .select('id')
    .single()

  await admin.from('partidos').insert({
    evento_id: evento!.id,
    es_local: opciones.esLocal ?? true,
    lugar: opciones.lugar ?? null,
    rival: opciones.rival ?? `Rival de prueba ${randomUUID()}`,
    estado: opciones.estado ?? 'confirmado',
  })
}

describe('obtenerProximosPartidos', () => {
  it('sin usuarioId, no consulta nada y devuelve la lista vacía', async () => {
    const { partidos, error } = await obtenerProximosPartidos(undefined)
    expect(partidos).toEqual([])
    expect(error).toBeNull()
  })

  it('un entrenador (no admin) no puede consultarla', async () => {
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const { partidos, error } = await obtenerProximosPartidos(idPrincipal)
    expect(partidos).toEqual([])
    expect(error).toBeTruthy()
  })

  it('un partido local futuro aparece con equipo, rival, hora, instalación y tipo de liga', async () => {
    const idAdmin = await idPerfilPorEmail('admin@test.local')
    const canchaId = await crearCanchaDePrueba()
    const { id: equipoId, nombre: nombreEquipo } = await crearEquipoDePrueba('federado')
    const fechaHoraISO = fechaEnMinutosDesdeAhora(2)
    await crearPartidoDePrueba({ equipoId, canchaId, fechaHoraISO, rival: 'Leganés', esLocal: true })

    const { partidos, error } = await obtenerProximosPartidos(idAdmin)

    expect(error).toBeNull()
    const partido = partidos.find((p) => p.equipoNombre === nombreEquipo)
    const horaEsperada = horaEnZona(fechaHoraISO, zona)
    expect(partido).toMatchObject({ hora: horaEsperada, rival: 'Leganés', tipoLiga: 'federado' })
    expect(partido!.instalacion).toBeTruthy()

    // Feature #755: el día en la zona del club, para enlazar a su semana en el módulo Partidos.
    expect(partido!.fecha).toBe(fechaHoyEnZonaClub(zona, new Date(fechaHoraISO)).fechaISO)
  })

  it('un partido de visitante usa el lugar libre como instalación', async () => {
    const idAdmin = await idPerfilPorEmail('admin@test.local')
    const { id: equipoId, nombre: nombreEquipo } = await crearEquipoDePrueba()
    await crearPartidoDePrueba({
      equipoId,
      fechaHoraISO: fechaEnMinutosDesdeAhora(3),
      rival: 'Torrejón',
      esLocal: false,
      lugar: 'Polideportivo de Torrejón',
    })

    const { partidos } = await obtenerProximosPartidos(idAdmin)

    const partido = partidos.find((p) => p.equipoNombre === nombreEquipo)
    expect(partido).toMatchObject({ instalacion: 'Polideportivo de Torrejón' })
  })

  it('un partido pasado no aparece', async () => {
    const idAdmin = await idPerfilPorEmail('admin@test.local')
    const canchaId = await crearCanchaDePrueba()
    const { id: equipoId, nombre: nombreEquipo } = await crearEquipoDePrueba()
    await crearPartidoDePrueba({ equipoId, canchaId, fechaHoraISO: fechaEnMinutosDesdeAhora(-3) })

    const { partidos } = await obtenerProximosPartidos(idAdmin)

    expect(partidos.find((p) => p.equipoNombre === nombreEquipo)).toBeUndefined()
  })

  it('un partido cancelado no aparece', async () => {
    const idAdmin = await idPerfilPorEmail('admin@test.local')
    const canchaId = await crearCanchaDePrueba()
    const { id: equipoId, nombre: nombreEquipo } = await crearEquipoDePrueba()
    await crearPartidoDePrueba({ equipoId, canchaId, fechaHoraISO: fechaEnMinutosDesdeAhora(4), estado: 'cancelado' })

    const { partidos } = await obtenerProximosPartidos(idAdmin)

    expect(partidos.find((p) => p.equipoNombre === nombreEquipo)).toBeUndefined()
  })

  it('un partido contra «DESCANSA» no aparece y no ocupa uno de los dos huecos', async () => {
    const idAdmin = await idPerfilPorEmail('admin@test.local')
    const canchaId = await crearCanchaDePrueba()
    const { id: equipoId, nombre: nombreEquipo } = await crearEquipoDePrueba()
    await crearPartidoDePrueba({ equipoId, canchaId, fechaHoraISO: fechaEnMinutosDesdeAhora(5), rival: 'DESCANSA' })
    await crearPartidoDePrueba({ equipoId, canchaId, fechaHoraISO: fechaEnMinutosDesdeAhora(6), rival: 'Descansa 4' })

    const { partidos } = await obtenerProximosPartidos(idAdmin)

    expect(partidos.filter((p) => p.equipoNombre === nombreEquipo)).toEqual([])
  })

  it('devuelve como máximo los dos próximos, ordenados cronológicamente', async () => {
    const idAdmin = await idPerfilPorEmail('admin@test.local')
    const canchaId = await crearCanchaDePrueba()
    const { id: equipoTardio, nombre: nombreTardio } = await crearEquipoDePrueba()
    const { id: equipoTemprano, nombre: nombreTemprano } = await crearEquipoDePrueba()
    const { id: equipoLejano, nombre: nombreLejano } = await crearEquipoDePrueba()
    await crearPartidoDePrueba({ equipoId: equipoTardio, canchaId, fechaHoraISO: fechaEnMinutosDesdeAhora(6) })
    await crearPartidoDePrueba({ equipoId: equipoTemprano, canchaId, fechaHoraISO: fechaEnMinutosDesdeAhora(1) })
    await crearPartidoDePrueba({ equipoId: equipoLejano, canchaId, fechaHoraISO: fechaEnMinutosDesdeAhora(11) })

    const { partidos } = await obtenerProximosPartidos(idAdmin)

    const nombres = partidos.map((p) => p.equipoNombre)
    expect(nombres).toContain(nombreTemprano)
    expect(nombres).toContain(nombreTardio)
    expect(nombres).not.toContain(nombreLejano)
    expect(nombres.indexOf(nombreTemprano)).toBeLessThan(nombres.indexOf(nombreTardio))
  })
})
