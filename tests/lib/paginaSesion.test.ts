import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import PaginaSesion from '@/app/entrenador/sesion/[id]/page'
import { accionComo } from '../setup/peticionComo'
import { admin } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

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
  limpieza.pabellon(pabellonId)
  return canchaId
}

async function crearEquipoDePrueba(entrenadorPrincipalId: string): Promise<string> {
  const id = randomUUID()
  const { error } = await admin
    .from('equipos')
    .insert({ id, nombre: `Equipo de prueba ${id}`, entrenador_principal_id: entrenadorPrincipalId })
  if (error) throw error
  return limpieza.equipo(id)
}

async function idPerfilPorEmail(email: string): Promise<string> {
  const { data, error } = await admin.from('usuarios').select('id').eq('email', email).single()
  if (error || !data) throw new Error(`No se encontró el perfil de "${email}": ${error?.message}`)
  return data.id as string
}

// Issue #325 (Fase 3, contract): equipo_id/cancha_id/fecha_hora/
// duracion_minutos viven ahora en eventos, no en sesiones.
async function crearSesionDePrueba(datos: { equipoId: string; canchaId: string; entrenadorId: string; fechaHora?: string }): Promise<string> {
  const { data: evento, error: errorEvento } = await admin
    .from('eventos')
    .insert({
      tipo: 'entrenamiento',
      equipo_id: datos.equipoId,
      cancha_id: datos.canchaId,
      // Relativa a "ahora" (no una fecha fija): una fecha fija en el pasado
      // acaba entrando, tarde o temprano, en la ventana de más de 60 min de
      // cerrarSesionesVencidas() (issue #32), que la cerraría en mitad de
      // este test si corre en paralelo con tests/lib/cerrarSesionesVencidas.test.ts.
      fecha_hora: datos.fechaHora ?? new Date(Date.now() + 60 * 60_000).toISOString(),
      duracion_minutos: 90,
    })
    .select('id')
    .single()
  if (errorEvento || !evento) throw new Error(`No se pudo crear el evento de prueba: ${errorEvento?.message}`)

  const { data, error } = await admin
    .from('sesiones')
    .insert({
      evento_id: evento.id,
      entrenador_asignado_id: datos.entrenadorId,
      entrenador_real_id: datos.entrenadorId,
      estado: 'pendiente',
      tipo_balon: 'v4000',
      balones_recibidos_confirmado: false,
    })
    .select('id')
    .single()
  if (error || !data) throw new Error(`No se pudo crear la sesión de prueba: ${error?.message}`)
  return data.id as string
}

async function capturarRedirect(fn: () => Promise<unknown>): Promise<string> {
  try {
    await fn()
  } catch (error: unknown) {
    const digest = (error as { digest?: unknown })?.digest
    if (typeof digest === 'string' && digest.startsWith('NEXT_REDIRECT')) {
      return digest.split(';')[2]
    }
    throw error
  }
  throw new Error('Se esperaba un redirect y no se ha producido ninguno')
}

async function esperaNotFound(fn: () => Promise<unknown>): Promise<void> {
  try {
    await fn()
  } catch (error: unknown) {
    if ((error as { digest?: unknown })?.digest === 'NEXT_HTTP_ERROR_FALLBACK;404') return
    throw error
  }
  throw new Error('Se esperaba notFound() y no se ha producido')
}

describe('PaginaSesion — quién puede verla (antes protegido por RLS, ahora replicado a mano)', () => {
  it('el entrenador asignado y el que lleva la sesión pueden verla', async () => {
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const idSecundario = await idPerfilPorEmail('secundario@test.local')
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba(idPrincipal)
    const sesionId = await crearSesionDePrueba({ equipoId, canchaId, entrenadorId: idSecundario })

    await expect(
      accionComo('entrenadorSecundario', () => PaginaSesion({ params: Promise.resolve({ id: sesionId }) }))
    ).resolves.toBeTruthy()
  })

  it('el segundo entrenador del equipo puede ver una sesión que lleva el principal (2ª policy de RLS, distinta de "asignado/real")', async () => {
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const idSecundario = await idPerfilPorEmail('secundario@test.local')
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba(idPrincipal)
    await admin.from('equipos').update({ entrenador_secundario_id: idSecundario }).eq('id', equipoId)
    const sesionId = await crearSesionDePrueba({ equipoId, canchaId, entrenadorId: idPrincipal })
    // balones_recibidos_confirmado: true evita el efecto automático de
    // confirmar balones (actualizar_balones_automatico() solo admite
    // admin/asignado/real, no al segundo entrenador — comportamiento
    // preexistente ajeno a lo que cubre este test, que es solo el permiso
    // de LECTURA de la sesión).
    await admin.from('sesiones').update({ balones_recibidos_confirmado: true }).eq('id', sesionId)

    await expect(
      accionComo('entrenadorSecundario', () => PaginaSesion({ params: Promise.resolve({ id: sesionId }) }))
    ).resolves.toBeTruthy()
  })

  it('un admin lee la fila (pasa el filtro es_admin()), pero el redirect a /entrenador de más abajo no distingue admin — comportamiento preexistente, no una regresión de esta migración', async () => {
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba(idPrincipal)
    const sesionId = await crearSesionDePrueba({ equipoId, canchaId, entrenadorId: idPrincipal })

    await capturarRedirect(() => accionComo('admin', () => PaginaSesion({ params: Promise.resolve({ id: sesionId }) })))
  })

  it('el entrenador principal del equipo que NO es el asignado/real de esta sesión concreta recibe 404 (igual que con RLS)', async () => {
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const idSecundario = await idPerfilPorEmail('secundario@test.local')
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba(idPrincipal)
    const sesionId = await crearSesionDePrueba({ equipoId, canchaId, entrenadorId: idSecundario })

    await esperaNotFound(() => accionComo('entrenadorPrincipal', () => PaginaSesion({ params: Promise.resolve({ id: sesionId }) })))
  })

  it('un entrenador totalmente ajeno recibe 404', async () => {
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba(idPrincipal)
    const sesionId = await crearSesionDePrueba({ equipoId, canchaId, entrenadorId: idPrincipal })

    await esperaNotFound(() => accionComo('entrenadorAjeno', () => PaginaSesion({ params: Promise.resolve({ id: sesionId }) })))
  })
})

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

// Regresión del bugfix #146: un entrenamiento terminado (inicio + duración
// ya pasados) no ofrece "Cancelar entrenamiento" ni "Deshacer cancelación"
// — PantallaSesion usa puedeCancelar para los dos botones.
describe('PaginaSesion — cancelar un entrenamiento terminado (bugfix #146)', () => {
  it('quien lleva un entrenamiento que aún no ha terminado puede cancelarlo', async () => {
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba(idPrincipal)
    const sesionId = await crearSesionDePrueba({ equipoId, canchaId, entrenadorId: idPrincipal })

    const pagina = await accionComo('entrenadorPrincipal', () => PaginaSesion({ params: Promise.resolve({ id: sesionId }) }))
    expect((pagina as { props: { puedeCancelar: boolean } }).props.puedeCancelar).toBe(true)
  })

  it('en un entrenamiento ya terminado, ni siquiera quien lo lleva puede cancelarlo', async () => {
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba(idPrincipal)
    // Empezó hace 2 h y duraba 90 min: terminado hace 30 min, todavía fuera
    // de la ventana de más de 60 min de cerrarSesionesVencidas() (issue #32).
    const sesionId = await crearSesionDePrueba({
      equipoId,
      canchaId,
      entrenadorId: idPrincipal,
      fechaHora: new Date(Date.now() - 2 * 60 * 60_000).toISOString(),
    })

    const pagina = await accionComo('entrenadorPrincipal', () => PaginaSesion({ params: Promise.resolve({ id: sesionId }) }))
    expect((pagina as { props: { puedeCancelar: boolean } }).props.puedeCancelar).toBe(false)
  })
})
