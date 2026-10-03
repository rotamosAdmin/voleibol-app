import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll, afterEach } from 'vitest'
import { detectarAlertasInvitacionNoAceptada } from '@/lib/operaciones/detectarAlertasInvitacionNoAceptada'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { crearPerfilDePrueba, idDeUsuarioDePrueba, personaIdDe } from '../setup/seedUsuarios'
import { conTransaccionPropietario } from '../setup/conTransaccionPropietario'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

// Feature #585: alerta "invitación no aceptada" (compliance/09).

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

// La configuración es global: se deja activa al terminar (ver configuracionAlertas.test.ts).
afterEach(async () => {
  await conTransaccionPropietario((client) =>
    client.query("update configuracion_alertas set activa = true where club_id = club_unico_id() and codigo = 'invitacion_no_aceptada'")
  )
})

async function crearCuenta(opciones: { diasDesdeAlta: number; haEntrado?: boolean; deBaja?: boolean }) {
  const usuarioId = limpieza.usuario(await crearPerfilDePrueba(`invitacion-${randomUUID()}@test.local`, { rol: 'deportista' }))
  const personaId = await personaIdDe(usuarioId)
  await conTransaccionPropietario(async (client) => {
    await client.query(
      `update usuarios set created_at = now() - make_interval(days => $1),
              ultimo_login_en = case when $2 then now() else null end
        where id = $3`,
      [opciones.diasDesdeAlta, opciones.haEntrado ?? false, usuarioId]
    )
    if (opciones.deBaja) await client.query('update personas set fecha_baja = current_date where id = $1', [personaId])
  })
  return personaId
}

async function detectar() {
  await conTransaccion((client) => detectarAlertasInvitacionNoAceptada(client), await idDeUsuarioDePrueba('admin'))
}

async function alertasDe(personaId: string): Promise<{ id: string; descripcion: string; area_responsable: string }[]> {
  const { rows } = await conTransaccionPropietario((client) =>
    client.query("select id, descripcion, area_responsable from operaciones where tipo = 'alerta' and persona_id = $1", [personaId])
  )
  for (const fila of rows) limpieza.operacion(fila.id)
  return rows
}

describe('detectarAlertasInvitacionNoAceptada', () => {
  it('avisa una sola vez de una cuenta de hace 30 días que nunca ha entrado', async () => {
    const personaId = await crearCuenta({ diasDesdeAlta: 31 })

    await detectar()
    await detectar()

    const alertas = await alertasDe(personaId)
    expect(alertas).toHaveLength(1)
    expect(alertas[0].descripcion).toMatch(/^Invitación no aceptada: /)
    expect(alertas[0].area_responsable).toBe('Administración')
  })

  it('no avisa antes de los 30 días, si ya ha entrado o si está de baja', async () => {
    const reciente = await crearCuenta({ diasDesdeAlta: 10 })
    const haEntrado = await crearCuenta({ diasDesdeAlta: 60, haEntrado: true })
    const deBaja = await crearCuenta({ diasDesdeAlta: 60, deBaja: true })

    await detectar()

    for (const personaId of [reciente, haEntrado, deBaja]) expect(await alertasDe(personaId)).toEqual([])
  })

  it('desactivada no genera nada', async () => {
    await conTransaccionPropietario((client) =>
      client.query("update configuracion_alertas set activa = false where club_id = club_unico_id() and codigo = 'invitacion_no_aceptada'")
    )
    const personaId = await crearCuenta({ diasDesdeAlta: 31 })

    await detectar()

    expect(await alertasDe(personaId)).toEqual([])
  })
})
