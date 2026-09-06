import { randomUUID } from 'node:crypto'
import { describe, it, expect } from 'vitest'
import { actualizarNombreEntrenador, alternarActivoEntrenador } from '@/app/admin/entrenadores/actions'
import { accionComo } from '../setup/peticionComo'
import { admin } from '../setup/seedUsuarios'

// Regresión de la techdebt #151: `actualizarNombreEntrenador`/`alternarActivoEntrenador`
// solo estaban protegidas por la policy RLS "Solo el admin gestiona perfiles". Al migrar
// su acceso a `perfiles` a lib/db/ (conexión como "postgres", que Postgres exime de RLS
// por ser el dueño de la tabla — ver docs/DATABASE.md), esa protección desapareció y hubo
// que añadir el chequeo de rol explícito en el propio código — este test cubre justo eso.

const PASSWORD = 'Test1234!'

async function crearEntrenadorDePrueba() {
  const email = `entrenador-prueba-${randomUUID()}@test.local`
  const { data: usuario, error } = await admin.auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
  })
  if (error || !usuario.user) throw new Error(`No se pudo crear el entrenador de prueba: ${error?.message}`)
  return usuario.user.id
}

describe('actualizarNombreEntrenador', () => {
  it('un admin puede cambiar el nombre de otro entrenador', async () => {
    const id = await crearEntrenadorDePrueba()
    const nuevoNombre = `Nombre nuevo ${randomUUID()}`

    const resultado = await accionComo('admin', () => actualizarNombreEntrenador(id, nuevoNombre))

    expect(resultado).toEqual({ ok: true })
    const { data: perfil } = await admin.from('perfiles').select('nombre').eq('id', id).single()
    expect(perfil?.nombre).toBe(nuevoNombre)

    await admin.auth.admin.deleteUser(id)
  })

  it('un entrenador (no admin) NO puede cambiar el nombre de otro entrenador', async () => {
    const id = await crearEntrenadorDePrueba()
    const { data: antes } = await admin.from('perfiles').select('nombre').eq('id', id).single()

    const resultado = await accionComo('entrenadorPrincipal', () =>
      actualizarNombreEntrenador(id, 'Nombre no autorizado')
    )

    expect(resultado.ok).toBe(false)
    if (!resultado.ok) expect(resultado.error).toMatch(/administrador/i)
    const { data: despues } = await admin.from('perfiles').select('nombre').eq('id', id).single()
    expect(despues?.nombre).toBe(antes?.nombre)

    await admin.auth.admin.deleteUser(id)
  })
})

describe('alternarActivoEntrenador', () => {
  it('un admin puede desactivar a otro entrenador', async () => {
    const id = await crearEntrenadorDePrueba()

    const resultado = await accionComo('admin', () => alternarActivoEntrenador(id, false))

    expect(resultado).toEqual({ ok: true })
    const { data: perfil } = await admin.from('perfiles').select('activo').eq('id', id).single()
    expect(perfil?.activo).toBe(false)

    await admin.auth.admin.deleteUser(id)
  })

  it('un entrenador (no admin) NO puede desactivar a otro entrenador', async () => {
    const id = await crearEntrenadorDePrueba()

    const resultado = await accionComo('entrenadorPrincipal', () => alternarActivoEntrenador(id, false))

    expect(resultado.ok).toBe(false)
    if (!resultado.ok) expect(resultado.error).toMatch(/administrador/i)
    const { data: perfil } = await admin.from('perfiles').select('activo').eq('id', id).single()
    expect(perfil?.activo).toBe(true)

    await admin.auth.admin.deleteUser(id)
  })
})
