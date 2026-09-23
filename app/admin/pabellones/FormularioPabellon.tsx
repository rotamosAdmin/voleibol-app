'use client'

import { useId, useState } from 'react'
import { useRouter } from 'next/navigation'
import FormField from '@/components/ui/FormField'
import PrimaryButton from '@/components/ui/PrimaryButton'
import { crearPabellon as crearPabellonAction } from './actions'

const CAMPO_CLASE = 'h-10 rounded-lg border border-line bg-surface px-3 text-sm font-body text-ink focus:border-club focus:outline-none'

export default function FormularioPabellon() {
  const idPrefix = useId()
  const [nombre, setNombre] = useState('')
  const [direccion, setDireccion] = useState('')
  const [numeroCanchas, setNumeroCanchas] = useState<1 | 2>(1)
  const [v4000Pista1, setV4000Pista1] = useState('')
  const [v5000Pista1, setV5000Pista1] = useState('')
  const [v4000Pista2, setV4000Pista2] = useState('')
  const [v5000Pista2, setV5000Pista2] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)
  const router = useRouter()

  async function crearPabellon(evento: React.FormEvent) {
    evento.preventDefault()

    if (!nombre.trim()) {
      setError('El nombre del pabellón es obligatorio.')
      return
    }

    setError(null)
    setGuardando(true)

    const canchas =
      numeroCanchas === 1
        ? [{
            nombre: 'Pista única',
            balonesV4000: Number(v4000Pista1) || 0,
            balonesV5000: Number(v5000Pista1) || 0,
          }]
        : [
            {
              nombre: 'Pista 1',
              balonesV4000: Number(v4000Pista1) || 0,
              balonesV5000: Number(v5000Pista1) || 0,
            },
            {
              nombre: 'Pista 2',
              balonesV4000: Number(v4000Pista2) || 0,
              balonesV5000: Number(v5000Pista2) || 0,
            },
          ]

    const resultado = await crearPabellonAction(nombre, direccion, canchas)

    setGuardando(false)

    if (!resultado.ok) {
      setError(resultado.error)
      return
    }

    setNombre('')
    setDireccion('')
    setNumeroCanchas(1)
    setV4000Pista1(''); setV5000Pista1(''); setV4000Pista2(''); setV5000Pista2('')
    router.refresh()
  }

  return (
    <form
      onSubmit={crearPabellon}
      className="bg-surface border border-line rounded-lg p-4"
    >
      <div className="flex flex-wrap gap-3 mb-3">
        <FormField label="Nombre del pabellón" htmlFor={`${idPrefix}-nombre`}>
          <input
            id={`${idPrefix}-nombre`}
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            placeholder="Pabellón Norte"
            className={CAMPO_CLASE}
          />
        </FormField>

        <FormField label="Dirección (opcional)" htmlFor={`${idPrefix}-direccion`}>
          <input
            id={`${idPrefix}-direccion`}
            value={direccion}
            onChange={(e) => setDireccion(e.target.value)}
            placeholder="Calle Mayor, 1"
            className={CAMPO_CLASE}
          />
        </FormField>

        <FormField label="Número de canchas" htmlFor={`${idPrefix}-num-canchas`}>
          <select
            id={`${idPrefix}-num-canchas`}
            value={numeroCanchas}
            onChange={(e) => setNumeroCanchas(Number(e.target.value) as 1 | 2)}
            className={CAMPO_CLASE}
          >
            <option value={1}>1 cancha</option>
            <option value={2}>2 canchas</option>
          </select>
        </FormField>
      </div>

      <div className="flex flex-wrap gap-4 mb-3">
        <div className="flex gap-2">
          <FormField label={numeroCanchas === 1 ? 'Balones V4000' : 'Pista 1 · V4000'} htmlFor={`${idPrefix}-v4000-1`}>
            <input
              id={`${idPrefix}-v4000-1`}
              type="number" min={0} value={v4000Pista1} onChange={(e) => setV4000Pista1(e.target.value)}
              placeholder="0" className={`${CAMPO_CLASE} w-20`}
            />
          </FormField>
          <FormField label={numeroCanchas === 1 ? 'Balones V5000 (opcional)' : 'Pista 1 · V5000'} htmlFor={`${idPrefix}-v5000-1`}>
            <input
              id={`${idPrefix}-v5000-1`}
              type="number" min={0} value={v5000Pista1} onChange={(e) => setV5000Pista1(e.target.value)}
              placeholder="0" className={`${CAMPO_CLASE} w-20`}
            />
          </FormField>
        </div>

        {numeroCanchas === 2 && (
          <div className="flex gap-2">
            <FormField label="Pista 2 · V4000" htmlFor={`${idPrefix}-v4000-2`}>
              <input
                id={`${idPrefix}-v4000-2`}
                type="number" min={0} value={v4000Pista2} onChange={(e) => setV4000Pista2(e.target.value)}
                placeholder="0" className={`${CAMPO_CLASE} w-20`}
              />
            </FormField>
            <FormField label="Pista 2 · V5000" htmlFor={`${idPrefix}-v5000-2`}>
              <input
                id={`${idPrefix}-v5000-2`}
                type="number" min={0} value={v5000Pista2} onChange={(e) => setV5000Pista2(e.target.value)}
                placeholder="0" className={`${CAMPO_CLASE} w-20`}
              />
            </FormField>
          </div>
        )}
      </div>

      <p className="text-xs font-body text-text-secondary mb-3">
        Los balones V5000 solo se usan con equipos de liga Nacional — déjalo en 0 si esta cancha no aplica.
      </p>

      <PrimaryButton type="submit" disabled={guardando}>
        {guardando ? 'Guardando…' : 'Añadir pabellón'}
      </PrimaryButton>

      {error && <p className="text-sm font-body text-danger w-full mt-2">{error}</p>}
    </form>
  )
}
