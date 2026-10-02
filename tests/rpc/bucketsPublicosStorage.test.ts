import { randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { describe, it, expect, afterAll } from 'vitest'
import { admin } from '../setup/seedUsuarios'
import { SUPABASE_LOCAL_URL, SUPABASE_LOCAL_ANON_KEY } from '../setup/config'

// Regresión de la issue #308 (avisos Supabase, "Public Bucket Allows
// Listing"): los buckets `incidencias` y `personas` son públicos y servían
// objetos por URL sin necesitar ninguna policy de SELECT sobre
// storage.objects, pero esa policy además permitía listar el bucket entero.
// La migración 1789579454309_corregir-listado-publico-buckets-storage la
// retira — este fichero protege que (a) servir por URL pública sigue
// funcionando y (b) listar ya no revela los objetos.
//
// Desde la techdebt #574 (épica #572, Compliance RGPD) solo se cubre
// `incidencias`: la foto de persona se retiró y el bucket `personas` se
// borra a mano (fuera de las migraciones), así que no debe darse por hecho
// que exista.

function clienteAnonimo() {
  return createClient(SUPABASE_LOCAL_URL, SUPABASE_LOCAL_ANON_KEY)
}

const CARPETA_PRUEBA = 'test-308'
const rutasSubidas: { bucket: string; ruta: string }[] = []

afterAll(async () => {
  for (const { bucket, ruta } of rutasSubidas) {
    await admin.storage.from(bucket).remove([ruta])
  }
})

describe.each(['incidencias'])('bucket público "%s" (issue #308)', (bucket) => {
  it('un objeto subido por el service role sigue siendo accesible por su URL pública', async () => {
    const nombre = `${randomUUID()}.txt`
    const ruta = `${CARPETA_PRUEBA}/${nombre}`
    const { error: errorSubida } = await admin.storage.from(bucket).upload(ruta, new Blob(['contenido de prueba 308']))
    expect(errorSubida).toBeNull()
    rutasSubidas.push({ bucket, ruta })

    const { data } = admin.storage.from(bucket).getPublicUrl(ruta)
    const respuesta = await fetch(data.publicUrl)
    expect(respuesta.status).toBe(200)
    expect(await respuesta.text()).toBe('contenido de prueba 308')
  })

  it('un cliente anónimo no puede listar los objetos del bucket', async () => {
    const nombre = `${randomUUID()}.txt`
    const ruta = `${CARPETA_PRUEBA}/${nombre}`
    const { error: errorSubida } = await admin.storage.from(bucket).upload(ruta, new Blob(['contenido de prueba 308']))
    expect(errorSubida).toBeNull()
    rutasSubidas.push({ bucket, ruta })

    const { data } = await clienteAnonimo().storage.from(bucket).list(CARPETA_PRUEBA)
    const nombresVisibles = (data ?? []).map((objeto) => objeto.name)
    expect(nombresVisibles).not.toContain(nombre)
  })
})
