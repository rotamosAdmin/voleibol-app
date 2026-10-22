import { randomUUID } from 'node:crypto'
import { refresh } from 'next/cache'
import { describe, it, expect, afterAll, vi } from 'vitest'
import { marcarContactoPrincipal, actualizarObservacionesFamilia, ficharComoDeportista } from '@/app/admin/personas/familias/[id]/actions'
import { alternarActivoFamilia } from '@/app/admin/personas/actions'
import { accionComo } from '../setup/peticionComo'
import { admin, borrarUsuarioDePrueba, crearPerfilDePrueba } from '../setup/seedUsuarios'
import { registroDeLimpieza, borrarFamiliaDePrueba as borrarFamiliaYAuditoria } from '../setup/limpiezaDatosPrueba'
import { conTransaccionPropietario } from '../setup/conTransaccionPropietario'

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

async function crearEquipoDePrueba(): Promise<string> {
  const id = randomUUID()
  const { error } = await admin.from('equipos').insert({ id, nombre: `Equipo de prueba ${id}` })
  if (error) throw error
  return limpieza.equipo(id)
}

async function personaIdDe(usuarioId: string): Promise<string> {
  const { data } = await admin.from('usuarios').select('persona_id').eq('id', usuarioId).single()
  return data!.persona_id
}

async function crearFamiliaConDosTutores() {
  const tutorUnoUsuarioId = await crearPerfilDePrueba(`tutor-uno-${randomUUID()}@test.local`, { rol: 'tutor' })
  const tutorDosUsuarioId = await crearPerfilDePrueba(`tutor-dos-${randomUUID()}@test.local`, { rol: 'tutor' })
  const tutorUnoPersonaId = await personaIdDe(tutorUnoUsuarioId)
  const tutorDosPersonaId = await personaIdDe(tutorDosUsuarioId)

  const familiaId = await conTransaccionPropietario(async (client) => {
    const { rows } = await client.query<{ id: string }>('insert into familias (club_id) values (club_unico_id()) returning id')
    const id = rows[0].id
    await client.query('insert into familia_tutores (familia_id, persona_id, es_contacto_principal) values ($1, $2, true)', [
      id,
      tutorUnoPersonaId,
    ])
    await client.query('insert into familia_tutores (familia_id, persona_id, es_contacto_principal) values ($1, $2, false)', [
      id,
      tutorDosPersonaId,
    ])
    return id
  })

  return { familiaId, tutorUnoUsuarioId, tutorUnoPersonaId, tutorDosUsuarioId, tutorDosPersonaId }
}

async function borrarFamiliaDePrueba(familiaId: string, ...usuarioIds: string[]) {
  for (const id of usuarioIds) await borrarUsuarioDePrueba(id)
  await borrarFamiliaYAuditoria(familiaId)
}

describe('marcarContactoPrincipal', () => {
  it('un admin puede pasar el contacto principal de un tutor a otro', async () => {
    const { familiaId, tutorUnoUsuarioId, tutorDosUsuarioId, tutorDosPersonaId } = await crearFamiliaConDosTutores()

    vi.mocked(refresh).mockClear()
    const resultado = await accionComo('admin', () => marcarContactoPrincipal(familiaId, tutorDosPersonaId))
    expect(resultado).toEqual({ ok: true })
    expect(refresh).toHaveBeenCalled()

    const { data: tutores } = await admin
      .from('familia_tutores')
      .select('persona_id, es_contacto_principal')
      .eq('familia_id', familiaId)
    const principal = tutores?.find((t) => t.es_contacto_principal)
    expect(principal?.persona_id).toBe(tutorDosPersonaId)
    expect(tutores?.filter((t) => t.es_contacto_principal)).toHaveLength(1)

    await borrarFamiliaDePrueba(familiaId, tutorUnoUsuarioId, tutorDosUsuarioId)
  })

  it('un entrenador (no admin) no puede cambiar el contacto principal', async () => {
    const { familiaId, tutorUnoUsuarioId, tutorUnoPersonaId, tutorDosUsuarioId, tutorDosPersonaId } =
      await crearFamiliaConDosTutores()

    const resultado = await accionComo('entrenadorPrincipal', () => marcarContactoPrincipal(familiaId, tutorDosPersonaId))
    expect(resultado.ok).toBe(false)

    const { data: tutores } = await admin
      .from('familia_tutores')
      .select('persona_id, es_contacto_principal')
      .eq('familia_id', familiaId)
    expect(tutores?.find((t) => t.es_contacto_principal)?.persona_id).toBe(tutorUnoPersonaId)

    await borrarFamiliaDePrueba(familiaId, tutorUnoUsuarioId, tutorDosUsuarioId)
  })
})

describe('actualizarObservacionesFamilia', () => {
  it('un admin puede guardar observaciones de una familia', async () => {
    const { familiaId, tutorUnoUsuarioId, tutorDosUsuarioId } = await crearFamiliaConDosTutores()

    vi.mocked(refresh).mockClear()
    const resultado = await accionComo('admin', () => actualizarObservacionesFamilia(familiaId, 'Familia muy colaboradora'))
    expect(resultado).toEqual({ ok: true })
    expect(refresh).toHaveBeenCalled()

    const { data: familia } = await admin.from('familias').select('observaciones').eq('id', familiaId).single()
    expect(familia?.observaciones).toBe('Familia muy colaboradora')

    await borrarFamiliaDePrueba(familiaId, tutorUnoUsuarioId, tutorDosUsuarioId)
  })

  it('vaciar el texto guarda null', async () => {
    const { familiaId, tutorUnoUsuarioId, tutorDosUsuarioId } = await crearFamiliaConDosTutores()

    await accionComo('admin', () => actualizarObservacionesFamilia(familiaId, 'Algo'))
    vi.mocked(refresh).mockClear()
    const resultado = await accionComo('admin', () => actualizarObservacionesFamilia(familiaId, '   '))
    expect(resultado).toEqual({ ok: true })
    expect(refresh).toHaveBeenCalled()

    const { data: familia } = await admin.from('familias').select('observaciones').eq('id', familiaId).single()
    expect(familia?.observaciones).toBeNull()

    await borrarFamiliaDePrueba(familiaId, tutorUnoUsuarioId, tutorDosUsuarioId)
  })
})

describe('ficharComoDeportista', () => {
  it('un admin puede fichar a un tutor sin rol deportista, añadiendo el rol y el alta en el equipo', async () => {
    const { familiaId, tutorUnoUsuarioId, tutorUnoPersonaId, tutorDosUsuarioId } = await crearFamiliaConDosTutores()
    const equipoId = await crearEquipoDePrueba()

    vi.mocked(refresh).mockClear()
    const resultado = await accionComo('admin', () => ficharComoDeportista(tutorUnoPersonaId, equipoId))
    expect(resultado).toEqual({ ok: true })
    expect(refresh).toHaveBeenCalled()

    const { data: roles } = await admin.from('persona_roles').select('rol').eq('persona_id', tutorUnoPersonaId)
    expect(roles?.map((r) => r.rol).sort()).toEqual(['deportista', 'tutor'])

    const { data: alta } = await admin
      .from('equipo_deportistas')
      .select('persona_id, fecha_baja')
      .eq('persona_id', tutorUnoPersonaId)
      .eq('equipo_id', equipoId)
      .single()
    expect(alta?.fecha_baja).toBeNull()

    await borrarFamiliaDePrueba(familiaId, tutorUnoUsuarioId, tutorDosUsuarioId)
  })

  it('un entrenador (no admin) no puede fichar como deportista', async () => {
    const { familiaId, tutorUnoUsuarioId, tutorUnoPersonaId, tutorDosUsuarioId } = await crearFamiliaConDosTutores()
    const equipoId = await crearEquipoDePrueba()

    const resultado = await accionComo('entrenadorPrincipal', () => ficharComoDeportista(tutorUnoPersonaId, equipoId))
    expect(resultado.ok).toBe(false)

    const { data: roles } = await admin.from('persona_roles').select('rol').eq('persona_id', tutorUnoPersonaId)
    expect(roles?.map((r) => r.rol)).toEqual(['tutor'])

    await borrarFamiliaDePrueba(familiaId, tutorUnoUsuarioId, tutorDosUsuarioId)
  })
})

describe('alternarActivoFamilia', () => {
  it('desactivar una familia desactiva en cascada a todos sus tutores', async () => {
    const { familiaId, tutorUnoUsuarioId, tutorDosUsuarioId } = await crearFamiliaConDosTutores()

    vi.mocked(refresh).mockClear()
    const resultado = await accionComo('admin', () => alternarActivoFamilia(familiaId, false))
    expect(resultado).toEqual({ ok: true })
    expect(refresh).toHaveBeenCalled()

    const { data: familia } = await admin.from('familias').select('activo').eq('id', familiaId).single()
    expect(familia?.activo).toBe(false)

    const { data: tutorUno } = await admin.from('usuarios').select('activo').eq('id', tutorUnoUsuarioId).single()
    const { data: tutorDos } = await admin.from('usuarios').select('activo').eq('id', tutorDosUsuarioId).single()
    expect(tutorUno?.activo).toBe(false)
    expect(tutorDos?.activo).toBe(false)

    await borrarFamiliaDePrueba(familiaId, tutorUnoUsuarioId, tutorDosUsuarioId)
  })

  it('un entrenador (no admin) no puede desactivar una familia', async () => {
    const { familiaId, tutorUnoUsuarioId, tutorDosUsuarioId } = await crearFamiliaConDosTutores()

    const resultado = await accionComo('entrenadorPrincipal', () => alternarActivoFamilia(familiaId, false))
    expect(resultado.ok).toBe(false)

    const { data: familia } = await admin.from('familias').select('activo').eq('id', familiaId).single()
    expect(familia?.activo).toBe(true)

    await borrarFamiliaDePrueba(familiaId, tutorUnoUsuarioId, tutorDosUsuarioId)
  })
})
