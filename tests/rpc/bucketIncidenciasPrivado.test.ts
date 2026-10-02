import { randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { describe, it, expect, afterAll } from 'vitest'
import { admin } from '../setup/seedUsuarios'
import { SUPABASE_LOCAL_URL, SUPABASE_LOCAL_ANON_KEY } from '../setup/config'

// Techdebt #590 (épica #572, Compliance RGPD, riesgo R5): el bucket
// `incidencias` pasa a privado (migración
// 1790965899771_590-bucket-incidencias-privado). Sustituye a la regresión
// de la issue #308, que daba por hecho un bucket público: lo que se
// protege ahora es que (a) la URL pública ya no sirve el objeto, (b) una
// URL firmada por el service role sí, y (c) un cliente anónimo no puede ni
// listar ni descargar — la policy de listado que retiró la #308 sigue sin
// existir.

function clienteAnonimo() {
  return createClient(SUPABASE_LOCAL_URL, SUPABASE_LOCAL_ANON_KEY)
}

const BUCKET = 'incidencias'
const CARPETA_PRUEBA = 'test-590'
const CONTENIDO = 'contenido de prueba 590'
const rutasSubidas: string[] = []

afterAll(async () => {
  if (rutasSubidas.length > 0) await admin.storage.from(BUCKET).remove(rutasSubidas)
})

async function subirObjetoDePrueba(): Promise<{ nombre: string; ruta: string }> {
  const nombre = `${randomUUID()}.txt`
  const ruta = `${CARPETA_PRUEBA}/${nombre}`
  const { error } = await admin.storage.from(BUCKET).upload(ruta, new Blob([CONTENIDO]))
  expect(error).toBeNull()
  rutasSubidas.push(ruta)
  return { nombre, ruta }
}

describe('bucket privado "incidencias" (techdebt #590)', () => {
  it('la URL pública ya no sirve el objeto', async () => {
    const { ruta } = await subirObjetoDePrueba()

    const { data } = admin.storage.from(BUCKET).getPublicUrl(ruta)
    const respuesta = await fetch(data.publicUrl)
    expect(respuesta.ok).toBe(false)
  })

  it('una URL firmada por el service role sí lo sirve', async () => {
    const { ruta } = await subirObjetoDePrueba()

    const { data, error } = await admin.storage.from(BUCKET).createSignedUrl(ruta, 60)
    expect(error).toBeNull()
    const respuesta = await fetch(data!.signedUrl)
    expect(respuesta.status).toBe(200)
    expect(await respuesta.text()).toBe(CONTENIDO)
  })

  it('un cliente anónimo no puede descargar el objeto', async () => {
    const { ruta } = await subirObjetoDePrueba()

    const { data } = await clienteAnonimo().storage.from(BUCKET).download(ruta)
    expect(data).toBeNull()
  })

  it('un cliente anónimo no puede listar los objetos del bucket (issue #308)', async () => {
    const { nombre } = await subirObjetoDePrueba()

    const { data } = await clienteAnonimo().storage.from(BUCKET).list(CARPETA_PRUEBA)
    const nombresVisibles = (data ?? []).map((objeto) => objeto.name)
    expect(nombresVisibles).not.toContain(nombre)
  })
})
