'use client'

import { useState } from 'react'
import SecondaryButton from '@/components/ui/SecondaryButton'
import StatusBadge from '@/components/ui/StatusBadge'
import { ETIQUETA_RESULTADO_MANUAL, MAXIMO_SETS_PARTIDO, validarResultadoManual, type DatosResultadoManual } from '@/lib/partidos/resultadoManual'
import type { AccionesGestionPartidos, PartidoEditable } from '@/lib/partidos/gestionPartidos'

type BloqueResultadoManualProps = {
  partido: PartidoEditable
  equipoNombre: string
  acciones: Pick<AccionesGestionPartidos, 'guardarResultado' | 'quitarResultado'>
  onGuardado: () => void
}

const CLASE_CAMPO =
  'h-11 w-full min-w-0 rounded-lg border border-line px-1 text-center text-sm font-body focus:border-club foco-campo'

const SETS = Array.from({ length: MAXIMO_SETS_PARTIDO }, (_, i) => i)

function texto(n: number | null | undefined): string {
  return n == null ? '' : String(n)
}

function numero(valor: string): number {
  return valor.trim() === '' ? NaN : Number(valor)
}

/**
 * Feature #799: bloque «Resultado» de «Gestionar partido» (`ModalPartido`),
 * solo en partidos que ya han empezado. Sets obligatorios y puntos por set
 * opcionales, en una rejilla de dos filas (nuestro equipo y el rival). En
 * un partido sincronizado queda marcado como resultado manual: ninguna
 * sincronización lo toca hasta que el organizador pide el oficial (#1022).
 * Feature #1110: un partido sin federación trae puesto el del marcador en
 * directo, a falta de que alguien lo guarde.
 */
export default function BloqueResultadoManual({ partido, equipoNombre, acciones, onGuardado }: BloqueResultadoManualProps) {
  const propuesto = partido.resultadoPropuesto
  const puntos = partido.detalleSets ?? propuesto?.parciales
  const [setsFavor, setSetsFavor] = useState(texto(partido.setsFavor ?? propuesto?.setsFavor))
  const [setsContra, setSetsContra] = useState(texto(partido.setsContra ?? propuesto?.setsContra))
  const [parciales, setParciales] = useState(() =>
    SETS.map((i) => ({ favor: texto(puntos?.[i]?.favor), contra: texto(puntos?.[i]?.contra) }))
  )
  const [error, setError] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)

  const tieneResultado = partido.setsFavor != null && partido.setsContra != null

  function cambiarParcial(i: number, lado: 'favor' | 'contra', valor: string) {
    setParciales((actuales) => actuales.map((p, j) => (j === i ? { ...p, [lado]: valor } : p)))
  }

  async function guardar() {
    // Hasta el último set con algún dato: un hueco por delante cuenta como
    // set sin puntos (lo rechaza la validación).
    let jugados = 0
    parciales.forEach((p, i) => {
      if (p.favor.trim() !== '' || p.contra.trim() !== '') jugados = i + 1
    })
    const datos: DatosResultadoManual = {
      setsFavor: numero(setsFavor),
      setsContra: numero(setsContra),
      parciales: parciales.slice(0, jugados).map((p) => ({ favor: numero(p.favor), contra: numero(p.contra) })),
    }
    const errorValidacion = validarResultadoManual(datos, partido.setsPorPartido)
    if (errorValidacion) {
      setError(errorValidacion)
      return
    }
    setError(null)
    setGuardando(true)
    const resultado = await acciones.guardarResultado(partido.id, datos)
    setGuardando(false)
    if (!resultado.ok) {
      setError(resultado.error)
      return
    }
    onGuardado()
  }

  async function quitar() {
    setError(null)
    setGuardando(true)
    const resultado = await acciones.quitarResultado(partido.id)
    setGuardando(false)
    if (!resultado.ok) {
      setError(resultado.error)
      return
    }
    onGuardado()
  }

  const filas = [
    { nombre: equipoNombre, lado: 'favor' as const, sets: setsFavor, setSets: setSetsFavor },
    { nombre: partido.rival, lado: 'contra' as const, sets: setsContra, setSets: setSetsContra },
  ]

  return (
    <div className="flex flex-col gap-3 border-b border-line pb-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-body text-sm font-medium text-ink">Resultado</h3>
        {partido.resultadoManual && <StatusBadge label={ETIQUETA_RESULTADO_MANUAL} tono="neutral" />}
      </div>

      <div
        role="group"
        aria-label="Resultado del partido"
        className="grid grid-cols-[minmax(0,5rem)_3rem_repeat(5,minmax(0,1fr))] items-center gap-x-1.5 gap-y-2"
      >
        <span />
        <span className="text-center font-body text-xs font-medium text-ink">Sets</span>
        {SETS.map((i) => (
          <span key={i} className="text-center font-body text-xs text-text-secondary">
            Set {i + 1}
          </span>
        ))}
        {filas.map((fila) => (
          <div key={fila.lado} className="contents">
            <span className="truncate font-body text-sm text-ink" title={fila.nombre}>
              {fila.nombre}
            </span>
            <input
              type="number"
              inputMode="numeric"
              min={0}
              max={MAXIMO_SETS_PARTIDO}
              aria-label={`Sets de ${fila.nombre}`}
              value={fila.sets}
              onChange={(e) => fila.setSets(e.target.value)}
              className={`${CLASE_CAMPO} font-semibold`}
            />
            {SETS.map((i) => (
              <input
                key={i}
                type="number"
                inputMode="numeric"
                min={0}
                aria-label={`Puntos de ${fila.nombre} en el set ${i + 1}`}
                value={parciales[i][fila.lado]}
                onChange={(e) => cambiarParcial(i, fila.lado, e.target.value)}
                className={CLASE_CAMPO}
              />
            ))}
          </div>
        ))}
      </div>

      {propuesto && <p className="font-body text-xs text-ink">Es el resultado del marcador en directo. Compruébalo y guárdalo para confirmarlo.</p>}
      <p className="font-body text-xs text-text-secondary">
        Los puntos de cada set son opcionales.
        {partido.sincronizado && ' Quedará como resultado manual: la sincronización no lo tocará hasta que pidas el oficial con «Actualizar resultado».'}
      </p>

      {error && <p className="text-sm font-body text-danger">{error}</p>}

      <div className="flex justify-end gap-2">
        {tieneResultado && (
          <SecondaryButton type="button" onClick={quitar} disabled={guardando}>
            Quitar resultado
          </SecondaryButton>
        )}
        <SecondaryButton type="button" onClick={guardar} disabled={guardando}>
          {guardando ? 'Guardando…' : 'Guardar resultado'}
        </SecondaryButton>
      </div>
    </div>
  )
}
