import { useState } from 'react'

export type Cancha = { id: string; nombre: string }
export type Pabellon = { id: string; nombre: string; canchas: Cancha[] }

// Estado y transición del selector pabellón→cancha en cascada, compartido
// por los formularios de horario de equipo, partidos y entrenamiento
// puntual (techdebt #198). Al cambiar de pabellón, la cancha se resetea o,
// si el pabellón elegido tiene una única cancha, se autoselecciona en el
// propio cambio — sin depender de un efecto posterior.
export function usePabellonCancha(pabellones: Pabellon[], canchaIdInicial?: string) {
  const pabellonInicial = canchaIdInicial
    ? pabellones.find((p) => p.canchas.some((c) => c.id === canchaIdInicial))?.id ?? ''
    : ''
  const [pabellonId, setPabellonId] = useState(pabellonInicial)
  const [canchaId, setCanchaId] = useState(canchaIdInicial ?? '')

  function cambiarPabellon(nuevoPabellonId: string) {
    setPabellonId(nuevoPabellonId)
    const canchas = pabellones.find((p) => p.id === nuevoPabellonId)?.canchas ?? []
    setCanchaId(canchas.length === 1 ? canchas[0].id : '')
  }

  return { pabellonId, canchaId, cambiarPabellon, setCanchaId }
}
