import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import { isValidElement, type ReactElement, type ReactNode } from 'react'
import PaginaFamilia from '@/app/familia/page'
import SegmentTabs from '@/components/ui/SegmentTabs'
import MiSemanaNavegable from '@/components/deportista/MiSemanaNavegable'
import { crearSesion } from '@/lib/auth/sesion'
import { construirCookieSesion } from '../setup/peticionComo'
import { almacenCookiePeticion } from '../setup/mockNextHeaders'
import { admin, crearPerfilDePrueba } from '../setup/seedUsuarios'
import { contieneTexto } from '../setup/contieneTexto'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

// Feature #1072: una pestaña por hijo (`?deportista=`), sin pestañas con un
// solo hijo; la navegación por semanas conserva el hijo elegido.

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

async function familiaConHijos(numero: number): Promise<{ usuarioId: string; hijoIds: string[] }> {
  const usuarioId = await crearPerfilDePrueba(`tutor-${randomUUID()}@test.local`, { rol: 'tutor' })
  limpieza.usuario(usuarioId)
  const { data: tutor } = await admin.from('usuarios').select('persona_id').eq('id', usuarioId).single()
  const { data: familia } = await admin.from('familias').insert({}).select('id').single()
  limpieza.familia(familia!.id)
  await admin.from('familia_tutores').insert({ familia_id: familia!.id, persona_id: tutor!.persona_id, es_contacto_principal: true })

  const hijoIds: string[] = []
  for (let i = 0; i < numero; i++) {
    const { data: hijo } = await admin
      .from('personas')
      .insert({ primer_apellido: '', nombre_pila: `Hijo ${i} ${randomUUID()}` })
      .select('id')
      .single()
    limpieza.persona(hijo!.id)
    const equipoId = randomUUID()
    await admin.from('equipos').insert({ id: equipoId, nombre: `Equipo ${randomUUID()}` })
    limpieza.equipo(equipoId)
    await admin.from('equipo_deportistas').insert({ persona_id: hijo!.id, equipo_id: equipoId })
    await admin.from('familiares_deportista').insert({ familia_id: familia!.id, persona_deportista_id: hijo!.id })
    hijoIds.push(hijo!.id)
  }
  return { usuarioId, hijoIds }
}

async function pagina(usuarioId: string, searchParams: { semana?: string; deportista?: string } = {}) {
  const token = await crearSesion(usuarioId)
  return almacenCookiePeticion.run(construirCookieSesion(token), () => PaginaFamilia({ searchParams: Promise.resolve(searchParams) }))
}

/** Primer elemento del árbol (sin renderizar) del componente dado. */
function buscar(nodo: unknown, tipo: unknown): ReactElement<Record<string, unknown>> | null {
  if (Array.isArray(nodo)) {
    for (const n of nodo) {
      const r = buscar(n, tipo)
      if (r) return r
    }
    return null
  }
  if (!isValidElement(nodo)) return null
  if (nodo.type === tipo) return nodo as ReactElement<Record<string, unknown>>
  for (const valor of Object.values(nodo.props as Record<string, ReactNode>)) {
    const r = buscar(valor, tipo)
    if (r) return r
  }
  return null
}

describe('PaginaFamilia — pestañas por hijo', () => {
  it('con dos hijos hay una pestaña por hijo y la activa es la de la URL', async () => {
    const { usuarioId, hijoIds } = await familiaConHijos(2)

    const elemento = await pagina(usuarioId, { deportista: hijoIds[1], semana: '2026-11-09' })

    const pestanas = buscar(elemento, SegmentTabs)
    expect(pestanas?.props.activa).toBe(hijoIds[1])
    expect((pestanas?.props.opciones as { href: string }[]).map((o) => o.href)).toEqual([
      `/familia?deportista=${hijoIds[0]}&semana=2026-11-09`,
      `/familia?deportista=${hijoIds[1]}&semana=2026-11-09`,
    ])
    const semana = buscar(elemento, MiSemanaNavegable)
    expect(semana?.props.deportistaId).toBe(hijoIds[1])
    expect(semana?.props.hrefSiguiente).toBe(`/familia?deportista=${hijoIds[1]}&semana=2026-11-16`)
  })

  it('con un solo hijo no hay pestañas', async () => {
    const { usuarioId, hijoIds } = await familiaConHijos(1)

    const elemento = await pagina(usuarioId)

    expect(buscar(elemento, SegmentTabs)).toBeNull()
    expect(contieneTexto(elemento, hijoIds[0])).toBe(true)
  })

  it('sin hijos, muestra el estado vacío', async () => {
    const { usuarioId } = await familiaConHijos(0)

    const elemento = await pagina(usuarioId)

    expect(contieneTexto(elemento, 'Todavía no tienes ningún hijo/a vinculado')).toBe(true)
  })
})
