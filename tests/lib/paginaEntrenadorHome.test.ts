import { randomUUID } from 'node:crypto'
import { describe, it, expect } from 'vitest'
import PaginaEntrenador from '@/app/entrenador/page'
import { fechaHoyEnZonaClub } from '@/lib/zonaHoraria'
import { accionComo } from '../setup/peticionComo'
import { admin } from '../setup/seedUsuarios'
import { contieneTexto } from '../setup/contieneTexto'

// Regresión de la techdebt #173: el bloque "como segundo entrenador" leía
// `equipos`/`sesiones` vía PostgREST (protegido en producción por la policy
// "Segundo entrenador ve las sesiones de su equipo", distinta de "Entrenador
// ve sus sesiones" — sin el fallback de app_current_user_id(), esa lectura
// devolvería siempre vacío). No hace falta replicar ningún chequeo nuevo: el
// propio filtro `equipo_id IN (equipos donde soy secundario)` ya es
// exactamente esa policy convertida en filtro de negocio.

async function crearCanchaDePrueba(): Promise<string> {
  const pabellonId = randomUUID()
  const canchaId = randomUUID()
  await admin.from('pabellones').insert({ id: pabellonId, nombre: `Pabellón de prueba ${pabellonId}` })
  await admin.from('canchas').insert({ id: canchaId, pabellon_id: pabellonId, nombre: `Cancha de prueba ${canchaId}` })
  return canchaId
}

async function idPerfilPorEmail(email: string): Promise<string> {
  const { data, error } = await admin.from('perfiles').select('id').eq('email', email).single()
  if (error || !data) throw new Error(`No se encontró el perfil de "${email}": ${error?.message}`)
  return data.id as string
}

describe('PaginaEntrenador — bloque "como segundo entrenador"', () => {
  it('muestra hoy una sesión de un equipo donde soy segundo entrenador, aunque no sea quien la lleva', async () => {
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const idSecundario = await idPerfilPorEmail('secundario@test.local')
    const canchaId = await crearCanchaDePrueba()
    const equipoId = randomUUID()
    const nombreEquipo = `Equipo de prueba ${equipoId}`
    await admin.from('equipos').insert({
      id: equipoId,
      nombre: nombreEquipo,
      entrenador_principal_id: idPrincipal,
      entrenador_secundario_id: idSecundario,
    })

    // fechaHoyEnZonaClub() (Europe/Madrid), no new Date() en UTC — la propia
    // página filtra "hoy" en esa zona, y ambos días no siempre coinciden
    // (por ejemplo entre las 22:00 y las 00:00 UTC en verano). Con new
    // Date() la sesión de prueba caía a veces fuera del rango de "hoy" que
    // usa el componente, dando lugar a un test intermitente en CI.
    const { fechaISO: hoyISO } = fechaHoyEnZonaClub()
    await admin.from('sesiones').insert({
      equipo_id: equipoId,
      cancha_id: canchaId,
      entrenador_asignado_id: idPrincipal,
      entrenador_real_id: idPrincipal,
      fecha_hora: `${hoyISO}T09:00:00.000Z`,
      duracion_minutos: 90,
      estado: 'pendiente',
    })

    const elemento = await accionComo('entrenadorSecundario', () =>
      PaginaEntrenador({ searchParams: Promise.resolve({ segundo: '1' }) })
    )
    expect(contieneTexto(elemento, nombreEquipo)).toBe(true)
  })

  it('sin equipos como segundo entrenador, no falla', async () => {
    await expect(
      accionComo('entrenadorAjeno', () => PaginaEntrenador({ searchParams: Promise.resolve({}) }))
    ).resolves.toBeTruthy()
  })
})
