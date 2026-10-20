import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import { obtenerEventosHoyEntrenador } from '@/lib/entrenador/obtenerEventosHoyEntrenador'
import { fechaHoyEnZonaClub, construirFechaHora, horaAhoraEnZonaClub, ZONA_HORARIA_POR_DEFECTO } from '@/lib/zonaHoraria'
import { admin } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

// Zona del club de prueba (la que tiene `clubes.zona_horaria` por defecto).
const zona = ZONA_HORARIA_POR_DEFECTO

// Feature #587: el partido de hoy sale en "Hoy" del entrenador asignado
// (también tras cederlo), de quien lo lleva por reasignación y, aparte
// (`partidosComoSegundo`, tras `?segundo=1`), del segundo entrenador.

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

const CANCHA_SEED_ID = '00000000-0000-0000-0000-000000000002'

async function idPerfilPorEmail(email: string): Promise<string> {
  const { data, error } = await admin.from('usuarios').select('id').eq('email', email).single()
  if (error || !data) throw new Error(`No se encontró el perfil de "${email}": ${error?.message}`)
  return data.id as string
}

async function crearPartidoDeHoy(datos: { principal: string; secundario: string; real?: string | null; esLocal?: boolean }) {
  const equipoId = randomUUID()
  await admin.from('equipos').insert({
    id: equipoId,
    nombre: `Equipo de prueba ${equipoId}`,
    entrenador_principal_id: datos.principal,
    entrenador_secundario_id: datos.secundario,
  })
  limpieza.equipo(equipoId)

  // Hora de "ahora" en Europe/Madrid — mismo criterio que
  // tests/lib/paginaEntrenadorHome.test.ts para no caer fuera de "hoy".
  const { fechaISO } = fechaHoyEnZonaClub(zona)
  const { data: evento, error } = await admin
    .from('eventos')
    .insert({ tipo: 'partido', equipo_id: equipoId, cancha_id: CANCHA_SEED_ID, fecha_hora: construirFechaHora(zona, fechaISO, horaAhoraEnZonaClub(zona)) })
    .select('id')
    .single()
  if (error || !evento) throw new Error(`No se pudo crear el evento: ${error?.message}`)

  const { data: partido, error: errorPartido } = await admin
    .from('partidos')
    .insert({
      evento_id: evento.id,
      rival: `Rival ${randomUUID()}`,
      es_local: datos.esLocal ?? true,
      lugar: datos.esLocal === false ? 'Pabellón Europa' : null,
      entrenador_real_id: datos.real ?? null,
    })
    .select('id')
    .single()
  if (errorPartido || !partido) throw new Error(`No se pudo crear el partido: ${errorPartido?.message}`)
  return partido.id as string
}

describe('obtenerEventosHoyEntrenador — partidos (feature #587)', () => {
  it('el asignado y quien lo lleva lo ven en partidosHoy; el segundo, en partidosComoSegundo', async () => {
    const principal = await idPerfilPorEmail('principal@test.local')
    const secundario = await idPerfilPorEmail('secundario@test.local')
    const ajeno = await idPerfilPorEmail('ajeno@test.local')
    const partidoId = await crearPartidoDeHoy({ principal, secundario, real: ajeno })

    const delPrincipal = await obtenerEventosHoyEntrenador(principal)
    const filaPrincipal = delPrincipal.partidosHoy.find((p) => p.id === partidoId)
    expect(filaPrincipal).toMatchObject({ entrenador_id: principal, entrenador_real_id: ajeno })

    const delAjeno = await obtenerEventosHoyEntrenador(ajeno)
    expect(delAjeno.partidosHoy.some((p) => p.id === partidoId)).toBe(true)

    const delSecundario = await obtenerEventosHoyEntrenador(secundario)
    expect(delSecundario.partidosHoy.some((p) => p.id === partidoId)).toBe(false)
    expect(delSecundario.partidosComoSegundo.some((p) => p.id === partidoId)).toBe(true)
  })

  it('un partido sin reasignar no aparece en partidosHoy de un entrenador ajeno', async () => {
    const principal = await idPerfilPorEmail('principal@test.local')
    const secundario = await idPerfilPorEmail('secundario@test.local')
    const ajeno = await idPerfilPorEmail('ajeno@test.local')
    const partidoId = await crearPartidoDeHoy({ principal, secundario })

    const delAjeno = await obtenerEventosHoyEntrenador(ajeno)
    expect(delAjeno.partidosHoy.some((p) => p.id === partidoId)).toBe(false)
    expect(delAjeno.partidosComoSegundo.some((p) => p.id === partidoId)).toBe(false)
  })
})

describe('obtenerEventosHoyEntrenador — partidos visitantes (feature #599)', () => {
  it('un partido visitante trae el detalle de Deportista; uno local, no', async () => {
    const principal = await idPerfilPorEmail('principal@test.local')
    const secundario = await idPerfilPorEmail('secundario@test.local')
    const visitanteId = await crearPartidoDeHoy({ principal, secundario, esLocal: false })
    const localId = await crearPartidoDeHoy({ principal, secundario })

    const { partidosHoy } = await obtenerEventosHoyEntrenador(principal)
    const visitante = partidosHoy.find((p) => p.id === visitanteId)
    const local = partidosHoy.find((p) => p.id === localId)

    expect(visitante?.detalle).toMatchObject({ id: visitanteId, esLocal: false, lugar: 'Pabellón Europa' })
    expect(visitante?.entrena_equipo).toBe(true)
    expect(local?.detalle).toBeUndefined()

    const { partidosComoSegundo } = await obtenerEventosHoyEntrenador(secundario)
    expect(partidosComoSegundo.find((p) => p.id === visitanteId)?.detalle?.id).toBe(visitanteId)
  })

  it('quien lo lleva por reasignación sin entrenar al equipo no tiene convocatoria (entrena_equipo = false)', async () => {
    const principal = await idPerfilPorEmail('principal@test.local')
    const secundario = await idPerfilPorEmail('secundario@test.local')
    const ajeno = await idPerfilPorEmail('ajeno@test.local')
    const partidoId = await crearPartidoDeHoy({ principal, secundario, real: ajeno, esLocal: false })

    const { partidosHoy } = await obtenerEventosHoyEntrenador(ajeno)
    const fila = partidosHoy.find((p) => p.id === partidoId)

    expect(fila?.entrena_equipo).toBe(false)
    expect(fila?.detalle?.id).toBe(partidoId)
  })
})
