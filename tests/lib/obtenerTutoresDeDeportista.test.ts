import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import { obtenerTutoresDeDeportista } from '@/lib/personas/fichasPersonas'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { conTransaccionPropietario } from '../setup/conTransaccionPropietario'
import { idDeUsuarioDePrueba } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

async function crearPersona(nombre: string): Promise<string> {
  return conTransaccionPropietario(async (client) => {
    const { rows } = await client.query<{ id: string }>(
      `insert into personas (nombre_pila, primer_apellido, club_id) values ($1, '', club_unico_id()) returning id`,
      [nombre]
    )
    return limpieza.persona(rows[0].id)
  })
}

describe('obtenerTutoresDeDeportista', () => {
  it('un alta duplicada (el mismo tutor y el mismo hijo en dos familias, #1076) no repite al tutor', async () => {
    const nombreTutor = `Tutor ${randomUUID()}`
    const tutorId = await crearPersona(nombreTutor)
    const hijoId = await crearPersona(`Hijo ${randomUUID()}`)

    await conTransaccionPropietario(async (client) => {
      for (let i = 0; i < 2; i++) {
        const { rows } = await client.query<{ id: string }>('insert into familias (club_id) values (club_unico_id()) returning id')
        limpieza.familia(rows[0].id)
        await client.query('insert into familia_tutores (familia_id, persona_id) values ($1, $2)', [rows[0].id, tutorId])
        await client.query('insert into familiares_deportista (familia_id, persona_deportista_id) values ($1, $2)', [rows[0].id, hijoId])
      }
    })

    // Como un admin: `personas_completas` solo enseña el contacto a quien gestiona personas.
    const tutores = await conTransaccion((client) => obtenerTutoresDeDeportista(client, hijoId), await idDeUsuarioDePrueba('admin'))

    expect(tutores.map((t) => t.nombre)).toEqual([nombreTutor])
  })
})
