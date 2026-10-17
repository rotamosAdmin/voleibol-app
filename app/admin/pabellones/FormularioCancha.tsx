'use client'

import { useId, useState } from 'react'
import { useRouter } from 'next/navigation'
import FormField from '@/components/ui/FormField'
import PrimaryButton from '@/components/ui/PrimaryButton'
import { crearCancha } from './actions'

const CAMPO_CLASE = 'h-9 rounded-lg border border-line bg-surface px-2.5 text-xs font-body text-ink focus:border-club focus:outline-none'

/**
 * `abierto` (feature #843): sin el botón «+ Añadir otra cancha», directamente
 * el formulario, para quien ya tiene su propio botón (el «Añadir cancha» del
 * panel del pabellón). `onListo` avisa al añadir o cancelar.
 */
export default function FormularioCancha({
  pabellonId,
  abierto = false,
  onListo,
}: {
  pabellonId: string
  abierto?: boolean
  onListo?: () => void
}) {
  const idPrefix = useId()
  const [mostrar, setMostrar] = useState(abierto)
  const [nombre, setNombre] = useState('')
  const [v4000, setV4000] = useState('')
  const [v5000, setV5000] = useState('')
  const [error, setError] = useState<string | null>(null)
  const router = useRouter()

  async function anadirCancha(evento: React.FormEvent) {
    evento.preventDefault()

    if (!nombre.trim()) {
      setError('Ponle un nombre a la cancha.')
      return
    }

    const resultado = await crearCancha(pabellonId, nombre, Number(v4000) || 0, Number(v5000) || 0)

    if (!resultado.ok) {
      setError(resultado.error)
      return
    }

    setNombre('')
    setV4000('')
    setV5000('')
    setMostrar(false)
    setError(null)
    router.refresh()
    onListo?.()
  }

  if (!mostrar) {
    return (
      <button
        type="button"
        onClick={() => setMostrar(true)}
        className="text-xs font-body text-text-secondary border border-dashed border-line rounded-lg px-2.5 py-1 hover:bg-club/10 transition-colors"
      >
        + Añadir otra cancha
      </button>
    )
  }

  return (
    <form onSubmit={anadirCancha} className="flex items-end gap-2 flex-wrap">
      <FormField label="Nombre" htmlFor={`${idPrefix}-nombre`}>
        <input
          id={`${idPrefix}-nombre`}
          value={nombre}
          onChange={(e) => setNombre(e.target.value)}
          placeholder="Cancha 3"
          autoFocus
          className={`${CAMPO_CLASE} w-24`}
        />
      </FormField>
      <FormField label="V4000" htmlFor={`${idPrefix}-v4000`}>
        <input
          id={`${idPrefix}-v4000`}
          type="number"
          min={0}
          value={v4000}
          onChange={(e) => setV4000(e.target.value)}
          placeholder="0"
          className={`${CAMPO_CLASE} w-20`}
        />
      </FormField>
      <FormField label="V5000" htmlFor={`${idPrefix}-v5000`}>
        <input
          id={`${idPrefix}-v5000`}
          type="number"
          min={0}
          value={v5000}
          onChange={(e) => setV5000(e.target.value)}
          placeholder="0"
          className={`${CAMPO_CLASE} w-20`}
        />
      </FormField>
      <PrimaryButton type="submit" className="h-9 px-3 text-xs">
        Añadir
      </PrimaryButton>
      <button
        type="button"
        onClick={() => { setMostrar(false); setError(null); onListo?.() }}
        className="text-xs font-body text-text-secondary hover:text-ink"
      >
        Cancelar
      </button>
      {error && <p className="text-xs font-body text-danger w-full">{error}</p>}
    </form>
  )
}
