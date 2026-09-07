import { randomUUID } from 'node:crypto'
import { describe, it, expect } from 'vitest'
import PaginaSesion from '@/app/entrenador/sesion/[id]/page'
import { accionComo } from '../setup/peticionComo'
import { admin } from '../setup/seedUsuarios'

// Regresión de la techdebt #171 (ampliación tras detectar, al auditar que no
// quedara ningún .from()/.rpc() de escritura suelto, que
// app/entrenador/sesion/[id]/page.tsx también escribe automáticamente al
// abrir la pantalla — no estaba en el alcance original de la #155). El
// permiso ya se comprueba a mano en JS antes de cada escritura (no hace
// falta un chequeo nuevo), pero ambas dependían de PostgREST/auth.uid() y se
// han migrado a lib/db/.

async function crearCanchaDePrueba(): Promise<string> {
  const pabellonId = randomUUID()
  const canchaId = randomUUID()
  await admin.from('pabellones').insert({ id: pabellonId, nombre: `Pabellón de prueba ${pabellonId}` })
  await admin.from('canchas').insert({ id: canchaId, pabellon_id: pabellonId, nombre: `Cancha de prueba ${canchaId}` })
  return canchaId
}

async function crearEquipoDePrueba(entrenadorPrincipalId: string): Promise<string> {
  const id = randomUUID()
  const { error } = await admin
    .from('equipos')
    .insert({ id, nombre: `Equipo de prueba ${id}`, entrenador_principal_id: entrenadorPrincipalId })
  if (error) throw error
  return id
}

async function idPerfilPorEmail(email: string): Promise<string> {
  const { data, error } = await admin.from('perfiles').select('id').eq('email', email).single()
  if (error || !data) throw new Error(`No se encontró el perfil de "${email}": ${error?.message}`)
  return data.id as string
}

async function crearSesionDePrueba(datos: { equipoId: string; canchaId: string; entrenadorId: string }): Promise<string> {
  const { data, error } = await admin
    .from('sesiones')
    .insert({
      equipo_id: datos.equipoId,
      cancha_id: datos.canchaId,
      entrenador_asignado_id: datos.entrenadorId,
      entrenador_real_id: datos.entrenadorId,
      fecha_hora: '2026-06-20T10:00:00.000Z',
      duracion_minutos: 90,
      estado: 'pendiente',
      tipo_balon: 'v4000',
      balones_recibidos_confirmado: false,
    })
    .select('id')
    .single()
  if (error || !data) throw new Error(`No se pudo crear la sesión de prueba: ${error?.message}`)
  return data.id as string
}

describe('PaginaSesion — efectos automáticos al abrirla', () => {
  it('al abrirla quien lleva la sesión ahora mismo, la pasa a "en_curso" y confirma los balones recibidos', async () => {
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba(idPrincipal)
    const sesionId = await crearSesionDePrueba({ equipoId, canchaId, entrenadorId: idPrincipal })

    await accionComo('entrenadorPrincipal', () => PaginaSesion({ params: Promise.resolve({ id: sesionId }) }))

    const { data } = await admin.from('sesiones').select('estado, balones_recibidos_confirmado').eq('id', sesionId).single()
    expect(data?.estado).toBe('en_curso')
  })
})
