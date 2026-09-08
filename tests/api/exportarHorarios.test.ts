import { randomUUID } from 'node:crypto'
import { describe, it, expect } from 'vitest'
import { GET } from '@/app/api/exportar-horarios/route'
import { peticionComo, peticionSinSesion } from '../setup/peticionComo'
import { admin } from '../setup/seedUsuarios'

describe('GET /api/exportar-horarios', () => {
  it('un admin puede exportar el CSV, con los horarios vigentes como filas', async () => {
    // Regresión: `vigente_desde`/`vigente_hasta` son columnas `date`, que
    // `pg` (a diferencia de PostgREST) parsea a objetos `Date`, no a texto
    // "YYYY-MM-DD" — comparar un `Date` con el string `hoy` mediante `<=`/`>=`
    // da siempre `false` y el CSV sale vacío (bug detectado en Producción tras
    // la techdebt #154). Este test exige una fila real en el cuerpo del CSV,
    // no solo el status/Content-Type, para que ese caso no vuelva a colarse.
    const sufijo = randomUUID()
    const nombreEquipo = `Equipo Export ${sufijo}`
    const { data: equipo, error: errorEquipo } = await admin
      .from('equipos').insert({ nombre: nombreEquipo }).select('id').single()
    if (errorEquipo || !equipo) throw new Error(`No se pudo crear el equipo de prueba: ${errorEquipo?.message}`)

    const { data: pabellon, error: errorPabellon } = await admin
      .from('pabellones').insert({ nombre: `Pabellón Export ${sufijo}` }).select('id').single()
    if (errorPabellon || !pabellon) throw new Error(`No se pudo crear el pabellón de prueba: ${errorPabellon?.message}`)

    const { data: cancha, error: errorCancha } = await admin
      .from('canchas').insert({ pabellon_id: pabellon.id, nombre: 'Pista 1' }).select('id').single()
    if (errorCancha || !cancha) throw new Error(`No se pudo crear la cancha de prueba: ${errorCancha?.message}`)

    const { error: errorHorario } = await admin
      .from('horarios_planificados')
      .insert({ equipo_id: equipo.id, cancha_id: cancha.id, dia_semana: 1, hora_inicio: '17:00' })
    if (errorHorario) throw new Error(`No se pudo crear el horario de prueba: ${errorHorario.message}`)

    try {
      const response = await peticionComo('admin', GET)

      expect(response.status).toBe(200)
      expect(response.headers.get('Content-Type')).toMatch(/text\/csv/)

      const csv = await response.text()
      expect(csv).toContain(nombreEquipo)
      expect(csv).toContain('17:00')
    } finally {
      await admin.from('horarios_planificados').delete().eq('equipo_id', equipo.id)
      await admin.from('equipos').delete().eq('id', equipo.id)
      await admin.from('pabellones').delete().eq('id', pabellon.id) // cascada: borra también la cancha
    }
  })

  it('un entrenador (no admin) NO puede exportar', async () => {
    const response = await peticionComo('entrenadorPrincipal', GET)

    expect(response.status).toBe(403)
  })

  it('sin sesión no se puede exportar', async () => {
    const response = await peticionSinSesion(GET)

    expect(response.status).toBe(401)
  })
})
