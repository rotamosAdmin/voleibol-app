'use client'

import { useState } from 'react'
import FormField from '@/components/ui/FormField'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import { crearEquipo, actualizarEquipo } from './actions'
import { TIPOS_LIGA, CATEGORIAS, GENEROS } from '@/lib/clasificacionEquipos'

export type EquipoEditable = {
  id: string
  nombre: string
  tipoLiga: string | null
  categoria: string | null
  genero: string | null
}

const CLASE_CAMPO = 'h-11 w-full rounded-lg border border-line bg-surface px-3 text-sm font-body text-ink focus:border-club focus:outline-none'

/**
 * Alta y edición de un equipo (feature #753: antes alta en una caja sobre
 * la lista y edición inline en `FilaEquipo`; ahora ambas dentro de un
 * `Modal` del listado). Con `equipo` edita (`actualizarEquipo`); sin él,
 * crea en `temporadaId` (`crearEquipo`, issue #362). Los entrenadores se
 * siguen asignando desde la ficha del equipo.
 */
export default function FormularioEquipo({
  temporadaId,
  equipo,
  onGuardado,
  onCancelar,
  onGuardando,
}: {
  temporadaId: string
  equipo?: EquipoEditable
  onGuardado: () => void
  onCancelar: () => void
  /** Feature #782: avisa de que está guardando, para que la `X` del modal que lo contiene se comporte como «Cancelar». */
  onGuardando?: (guardando: boolean) => void
}) {
  const [nombre, setNombre] = useState(equipo?.nombre ?? '')
  const [tipoLiga, setTipoLiga] = useState(equipo?.tipoLiga ?? '')
  const [categoria, setCategoria] = useState(equipo?.categoria ?? '')
  const [genero, setGenero] = useState(equipo?.genero ?? '')
  const [error, setError] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)

  async function guardar(evento: React.FormEvent) {
    evento.preventDefault()

    if (!nombre.trim() || !tipoLiga || !categoria || !genero) {
      setError('Completa nombre, tipo de liga, categoría y género.')
      return
    }

    setError(null)
    setGuardando(true)
    onGuardando?.(true)
    const resultado = equipo
      ? await actualizarEquipo(equipo.id, nombre, tipoLiga, categoria, genero)
      : await crearEquipo(nombre, tipoLiga, categoria, genero, temporadaId)
    setGuardando(false)
    onGuardando?.(false)

    if (!resultado.ok) {
      setError(resultado.error)
      return
    }
    onGuardado()
  }

  return (
    <form onSubmit={guardar} noValidate className="flex flex-col gap-4">
      <FormField label="Nombre del equipo" htmlFor="equipo-nombre">
        <input
          id="equipo-nombre"
          value={nombre}
          onChange={(e) => setNombre(e.target.value)}
          placeholder="Infantil femenino A"
          className={CLASE_CAMPO}
        />
      </FormField>

      <FormField label="Tipo de liga" htmlFor="equipo-tipo-liga">
        <select id="equipo-tipo-liga" value={tipoLiga} onChange={(e) => setTipoLiga(e.target.value)} className={CLASE_CAMPO}>
          <option value="">Selecciona…</option>
          {TIPOS_LIGA.map((t) => <option key={t.valor} value={t.valor}>{t.etiqueta}</option>)}
        </select>
      </FormField>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <FormField label="Categoría" htmlFor="equipo-categoria">
          <select id="equipo-categoria" value={categoria} onChange={(e) => setCategoria(e.target.value)} className={CLASE_CAMPO}>
            <option value="">Selecciona…</option>
            {CATEGORIAS.map((c) => <option key={c.valor} value={c.valor}>{c.etiqueta}</option>)}
          </select>
        </FormField>

        <FormField label="Género" htmlFor="equipo-genero">
          <select id="equipo-genero" value={genero} onChange={(e) => setGenero(e.target.value)} className={CLASE_CAMPO}>
            <option value="">Selecciona…</option>
            {GENEROS.map((g) => <option key={g.valor} value={g.valor}>{g.etiqueta}</option>)}
          </select>
        </FormField>
      </div>

      <p className="font-body text-xs text-text-secondary">
        El entrenador principal y el segundo se asignan desde la ficha del equipo.
      </p>

      {error && <p className="font-body text-sm text-danger">{error}</p>}

      <div className="flex justify-end gap-2">
        <SecondaryButton type="button" onClick={onCancelar} disabled={guardando}>
          Cancelar
        </SecondaryButton>
        <PrimaryButton type="submit" disabled={guardando}>
          {guardando ? 'Guardando…' : equipo ? 'Guardar' : 'Crear equipo'}
        </PrimaryButton>
      </div>
    </form>
  )
}
