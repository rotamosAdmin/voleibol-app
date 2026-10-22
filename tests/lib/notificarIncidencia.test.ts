import { randomUUID } from 'node:crypto'
import { describe, it, expect, vi, beforeEach, afterAll } from 'vitest'
import nodemailer from 'nodemailer'
import { admin, crearPerfilDePrueba } from '../setup/seedUsuarios'
import { obtenerClubActual } from '@/lib/club'
import { obtenerColoresEmail } from '@/lib/email/coloresEmail'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'
import { relacionUna } from '../setup/relacionUna'
import { notificarIncidencia, notificarConflictoResuelto } from '@/lib/notificarIncidencia'
import { notificarCambioEntrenadorSesion, notificarHuecoLiberado, notificarHuecoOcupado } from '@/lib/notificarSesion'

// Regresión de la techdebt #176: obtenerDestinatariosAdmin(),
// notificarConflictoResuelto(), obtenerEmailPerfil() y
// obtenerDestinatariosEntrenadores() pasan de crearClienteSupabaseAdmin()
// (PostgREST con la service role key) a SQL directo vía
// lib/db/conTransaccion() — este test cubre que los destinatarios y el
// contenido de los 5 emails de este fichero siguen siendo los mismos que
// antes del cambio de mecanismo de lectura.

vi.mock('nodemailer', () => ({
  default: { createTransport: vi.fn() },
}))

// El factory de vi.mock() no puede cerrar sobre variables externas (se eleva
// por encima de los imports), así que el spy se conecta aquí, una vez
// importado el módulo ya mockeado.
const sendMail = vi.fn().mockResolvedValue(undefined)
vi.mocked(nodemailer.createTransport).mockReturnValue({ sendMail } as never)

// Storage mockeado: el aviso de incidencia descarga la foto del bucket
// privado para adjuntarla (techdebt #590) — lo que se prueba es cómo se
// adjunta, no el comportamiento de Storage en sí.
const storageDownload = vi.fn()
vi.mock('@/lib/supabaseAdmin', () => ({
  crearClienteSupabaseAdmin: () => ({ storage: { from: () => ({ download: storageDownload }) } }),
}))

beforeEach(() => {
  sendMail.mockClear()
  storageDownload.mockReset().mockResolvedValue({ data: new Blob(['jpg'], { type: 'image/jpeg' }), error: null })
})

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

async function perfilPorEmail(email: string): Promise<{ id: string; nombre: string }> {
  const { data, error } = await admin.from('usuarios').select('id, personas(nombre)').eq('email', email).single()
  if (error || !data) throw new Error(`No se encontró el perfil de "${email}": ${error?.message}`)
  return { id: data.id, nombre: relacionUna<{ nombre: string }>(data.personas)!.nombre }
}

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

// Issue #325 (Fase 3, contract): equipo_id/cancha_id/fecha_hora/
// duracion_minutos viven ahora en eventos, no en sesiones.
async function crearSesionDePrueba(equipoId: string, canchaId: string, entrenadorId: string): Promise<string> {
  const { data: evento, error: errorEvento } = await admin
    .from('eventos')
    .insert({
      tipo: 'entrenamiento',
      equipo_id: equipoId,
      cancha_id: canchaId,
      // Relativa a "ahora" (no una fecha fija): una fecha fija en el pasado
      // acaba entrando, tarde o temprano, en la ventana de más de 60 min de
      // cerrarSesionesVencidas() (issue #32), que la cerraría en mitad de
      // este test si corre en paralelo con tests/lib/cerrarSesionesVencidas.test.ts.
      fecha_hora: new Date(Date.now() + 60 * 60_000).toISOString(),
      duracion_minutos: 90,
    })
    .select('id')
    .single()
  if (errorEvento || !evento) throw new Error(`No se pudo crear el evento de prueba: ${errorEvento?.message}`)

  const { data, error } = await admin
    .from('sesiones')
    .insert({
      evento_id: evento.id,
      entrenador_asignado_id: entrenadorId,
      entrenador_real_id: entrenadorId,
      estado: 'pendiente',
    })
    .select('id')
    .single()
  if (error || !data) throw new Error(`No se pudo crear la sesión de prueba: ${error?.message}`)
  return data.id as string
}

function destinatariosDelUltimoEnvio(): string[] {
  const args = sendMail.mock.calls.at(-1)?.[0]
  const crudo: string = args?.to ?? args?.bcc ?? ''
  return crudo.split(',').map((s: string) => s.trim()).filter(Boolean)
}

// Feature #733: todo email termina con "Enviado con Rotamos", en el color de
// texto secundario de la paleta del club.
async function esperarPieRotamos(enviado: { text: string; html: string }) {
  const { textoSecundario } = await obtenerColoresEmail()
  expect(enviado.text).toMatch(/Enviado con Rotamos$/)
  expect(enviado.html).toContain(`color:${textoSecundario};">Enviado con Rotamos</p>`)
}

describe('notificarIncidencia', () => {
  it('avisa al admin de una incidencia de sesión, con destinatario y contenido correctos', async () => {
    const principal = await perfilPorEmail('principal@test.local')
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba(principal.id)
    const sesionId = await crearSesionDePrueba(equipoId, canchaId, principal.id)
    const { data: incidencia, error } = await admin
      .from('incidencias')
      .insert({ sesion_id: sesionId, tipo: 'red', descripcion: 'Red rota', reportado_por: principal.id })
      .select('id')
      .single()
    if (error || !incidencia) throw new Error('No se pudo crear la incidencia de prueba')

    const resultado = await notificarIncidencia(incidencia.id)

    expect(resultado).toEqual({ ok: true })
    expect(sendMail).toHaveBeenCalledTimes(1)
    expect(destinatariosDelUltimoEnvio()).toContain('admin@test.local')
    const enviado = sendMail.mock.calls[0][0]
    expect(enviado.subject).toContain('Nueva incidencia (Red)')
    expect(enviado.html).toContain('Red rota')
    // Feature #715: colores de la paleta del club, no fijos.
    const colores = await obtenerColoresEmail()
    expect(enviado.html).toContain(`color:${colores.primario};`)
    expect(enviado.html).toContain(`color: ${colores.texto};`)
    expect(enviado.from).toContain((await obtenerClubActual()).nombre)
    await esperarPieRotamos(enviado)
    // Sin foto: ni descarga ni adjunto.
    expect(storageDownload).not.toHaveBeenCalled()
    expect(enviado.attachments).toBeUndefined()
  })

  // Techdebt #590: bucket privado — la foto va adjunta e incrustada por
  // cid:, nunca enlazada por URL (una URL firmada caducaría en el buzón).
  async function crearIncidenciaConFoto(): Promise<string> {
    const principal = await perfilPorEmail('principal@test.local')
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba(principal.id)
    const sesionId = await crearSesionDePrueba(equipoId, canchaId, principal.id)
    const { data: incidencia, error } = await admin
      .from('incidencias')
      .insert({ sesion_id: sesionId, tipo: 'red', foto_ruta: 'usuario-1/foto.jpg', reportado_por: principal.id })
      .select('id')
      .single()
    if (error || !incidencia) throw new Error('No se pudo crear la incidencia de prueba')
    return incidencia.id
  }

  it('con foto, la adjunta y la incrusta por cid: en vez de enlazarla', async () => {
    const incidenciaId = await crearIncidenciaConFoto()

    const resultado = await notificarIncidencia(incidenciaId)

    expect(resultado).toEqual({ ok: true })
    expect(storageDownload).toHaveBeenCalledWith('usuario-1/foto.jpg')
    const enviado = sendMail.mock.calls[0][0]
    expect(enviado.attachments).toEqual([
      { filename: 'foto.jpg', content: Buffer.from('jpg'), contentType: 'image/jpeg', cid: 'foto-incidencia' },
    ])
    expect(enviado.html).toContain('src="cid:foto-incidencia"')
    expect(enviado.html).not.toContain('usuario-1/foto.jpg')
    expect(enviado.text).toContain('Foto: adjunta')
  })

  it('si no se puede descargar la foto, el email sale igual, sin adjunto y con el aviso', async () => {
    storageDownload.mockResolvedValue({ data: null, error: { message: 'Object not found' } })
    const incidenciaId = await crearIncidenciaConFoto()

    const resultado = await notificarIncidencia(incidenciaId)

    expect(resultado).toEqual({ ok: true })
    const enviado = sendMail.mock.calls[0][0]
    expect(enviado.attachments).toBeUndefined()
    expect(enviado.html).not.toContain('cid:')
    expect(enviado.html).toContain('no se ha podido adjuntar: Object not found')
    expect(enviado.html).toContain(`background:${(await obtenerColoresEmail()).fondoAviso};`)
  })
})

describe('notificarConflictoResuelto', () => {
  it('avisa al admin de que el conflicto se resolvió, con quién y cuándo', async () => {
    const perfilAdmin = await perfilPorEmail('admin@test.local')
    const principal = await perfilPorEmail('principal@test.local')
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba(principal.id)
    const sesionId = await crearSesionDePrueba(equipoId, canchaId, principal.id)
    const { data: incidencia, error } = await admin
      .from('incidencias')
      .insert({
        sesion_id: sesionId,
        tipo: 'conflicto_horario',
        descripcion: 'Detalle del conflicto',
        estado: 'resuelta',
        resuelta_por: perfilAdmin.id,
        resuelta_en: new Date().toISOString(),
      })
      .select('id')
      .single()
    if (error || !incidencia) throw new Error('No se pudo crear la incidencia de prueba')

    const resultado = await notificarConflictoResuelto(incidencia.id)

    expect(resultado).toEqual({ ok: true })
    expect(destinatariosDelUltimoEnvio()).toContain('admin@test.local')
    const enviado = sendMail.mock.calls[0][0]
    expect(enviado.subject).toContain('Conflicto de horario resuelto')
    expect(enviado.html).toContain('Detalle del conflicto')
    expect(enviado.text).toContain(`${perfilAdmin.nombre} (admin)`)
    expect(enviado.from).toContain((await obtenerClubActual()).nombre)
    await esperarPieRotamos(enviado)
  })
})

describe('notificarCambioEntrenadorSesion', () => {
  it('avisa al entrenador saliente de que ya no lleva el entrenamiento de hoy', async () => {
    const principal = await perfilPorEmail('principal@test.local')

    const resultado = await notificarCambioEntrenadorSesion({
      entrenadorAnteriorId: principal.id,
      entrenadorNuevoNombre: 'Otro Entrenador',
      equipoNombre: 'Equipo de prueba',
      pabellonNombre: 'Pabellón X',
      canchaNombre: 'Cancha 1',
      fechaHora: '2026-06-20T10:00:00.000Z',
    })

    expect(resultado).toEqual({ ok: true })
    expect(destinatariosDelUltimoEnvio()).toContain('principal@test.local')
    const enviado = sendMail.mock.calls[0][0]
    expect(enviado.html).toContain('Otro Entrenador')
    expect(enviado.from).toContain((await obtenerClubActual()).nombre)
    await esperarPieRotamos(enviado)
  })

  it('sin email configurado para el entrenador saliente, no envía nada', async () => {
    const id = limpieza.usuario(await crearPerfilDePrueba(`sin-perfil-${randomUUID()}@test.local`))
    await admin.from('usuarios').update({ email: '' }).eq('id', id)

    const resultado = await notificarCambioEntrenadorSesion({
      entrenadorAnteriorId: id,
      entrenadorNuevoNombre: 'Otro Entrenador',
      equipoNombre: 'Equipo de prueba',
      pabellonNombre: null,
      canchaNombre: null,
      fechaHora: '2026-06-20T10:00:00.000Z',
    })

    expect(resultado.ok).toBe(true)
    expect(sendMail).not.toHaveBeenCalled()
  })
})

describe('notificarHuecoLiberado', () => {
  it('avisa a los demás entrenadores activos, excluyendo a quien cancela', async () => {
    const principal = await perfilPorEmail('principal@test.local')

    const resultado = await notificarHuecoLiberado({
      equipoNombre: 'Equipo de prueba',
      pabellonNombre: 'Pabellón X',
      canchaNombre: 'Cancha 1',
      fechaHora: '2026-06-20T10:00:00.000Z',
      duracionMinutos: 90,
      motivo: 'lesion',
      canceladoPorId: principal.id,
    })

    expect(resultado).toEqual({ ok: true })
    const destinatarios = destinatariosDelUltimoEnvio()
    expect(destinatarios).not.toContain('principal@test.local')
    expect(destinatarios).toEqual(
      expect.arrayContaining(['secundario@test.local', 'ajeno@test.local'])
    )
    expect(sendMail.mock.calls[0][0].from).toContain((await obtenerClubActual()).nombre)
    await esperarPieRotamos(sendMail.mock.calls[0][0])
  })
})

describe('notificarHuecoOcupado', () => {
  it('avisa a los demás entrenadores activos, excluyendo a quien deshace la cancelación', async () => {
    const principal = await perfilPorEmail('principal@test.local')

    const resultado = await notificarHuecoOcupado({
      equipoNombre: 'Equipo de prueba',
      pabellonNombre: 'Pabellón X',
      canchaNombre: 'Cancha 1',
      fechaHora: '2026-06-20T10:00:00.000Z',
      duracionMinutos: 90,
      motivo: 'reconsiderado',
      deshechoPorId: principal.id,
    })

    expect(resultado).toEqual({ ok: true })
    const destinatarios = destinatariosDelUltimoEnvio()
    expect(destinatarios).not.toContain('principal@test.local')
    expect(destinatarios).toEqual(
      expect.arrayContaining(['secundario@test.local', 'ajeno@test.local'])
    )
    expect(sendMail.mock.calls[0][0].from).toContain((await obtenerClubActual()).nombre)
    await esperarPieRotamos(sendMail.mock.calls[0][0])
  })
})
