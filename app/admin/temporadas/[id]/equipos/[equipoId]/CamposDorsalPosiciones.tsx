'use client'

import { useState } from 'react'
import FormField from '@/components/ui/FormField'
import { POSICIONES, type Posicion } from '@/lib/posicionesDeportista'
import { DORSAL_MAXIMO, DORSAL_MINIMO } from '@/lib/dorsalCamiseta'

export type PosicionDeportista = { posicion: string; esPrincipal: boolean }

/**
 * Estado del dorsal y las posiciones de un alta en equipo — extraído de
 * `ModalDorsalPosiciones` (issue #281) para reutilizarlo tal cual en el
 * modal de asignar/cambiar equipo de la ficha del deportista (feature #638).
 */
export function useDorsalPosiciones(dorsalInicial: number | null, posicionesIniciales: PosicionDeportista[]) {
  const [dorsal, setDorsal] = useState(dorsalInicial !== null ? String(dorsalInicial) : '')
  const [seleccionadas, setSeleccionadas] = useState<Set<Posicion>>(
    new Set(posicionesIniciales.map((p) => p.posicion as Posicion))
  )
  const [principal, setPrincipal] = useState<Posicion | null>(
    (posicionesIniciales.find((p) => p.esPrincipal)?.posicion as Posicion) ?? null
  )

  function alternar(valor: Posicion) {
    setSeleccionadas((actual) => {
      const nuevo = new Set(actual)
      if (nuevo.has(valor)) {
        nuevo.delete(valor)
        if (principal === valor) setPrincipal(null)
      } else {
        nuevo.add(valor)
        if (nuevo.size === 1) setPrincipal(valor)
      }
      return nuevo
    })
  }

  return {
    dorsal,
    setDorsal,
    seleccionadas,
    principal,
    setPrincipal,
    alternar,
    /** Valores listos para `guardarDorsalYPosicionesDeportista`/`darDeAltaEnEquipo`. */
    dorsalNumero: dorsal.trim() === '' ? null : Number(dorsal),
    posiciones: [...seleccionadas].map((posicion) => ({ posicion, esPrincipal: posicion === principal })),
  }
}

export type EstadoDorsalPosiciones = ReturnType<typeof useDorsalPosiciones>

export default function CamposDorsalPosiciones({ estado }: { estado: EstadoDorsalPosiciones }) {
  const { dorsal, setDorsal, seleccionadas, principal, setPrincipal, alternar } = estado

  return (
    <>
      <FormField label="Dorsal de camiseta" htmlFor="dorsal-camiseta">
        <input
          id="dorsal-camiseta"
          type="number"
          min={DORSAL_MINIMO}
          max={DORSAL_MAXIMO}
          value={dorsal}
          onChange={(e) => setDorsal(e.target.value)}
          className="h-11 w-full rounded-lg border border-line bg-surface px-3 text-sm font-body text-ink focus:border-club"
        />
      </FormField>

      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium font-body text-ink">Posiciones</span>
        {POSICIONES.map((p) => (
          <label key={p.valor} className="flex items-center justify-between gap-3 text-sm font-body text-ink">
            <span className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={seleccionadas.has(p.valor)}
                onChange={() => alternar(p.valor)}
              />
              {p.etiqueta}
            </span>
            {seleccionadas.has(p.valor) && (
              <label className="flex items-center gap-1 text-xs text-text-secondary">
                <input
                  type="radio"
                  name="posicion-principal"
                  checked={principal === p.valor}
                  onChange={() => setPrincipal(p.valor)}
                />
                Principal
              </label>
            )}
          </label>
        ))}
      </div>
    </>
  )
}
