import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { reasignarSesion } from './actions'
import type { Entrenador, Sesion } from './modeloSesion'

type Args = {
  sesion: Sesion
  entrenadores: Entrenador[]
  usuarioId: string
  bloqueada: boolean
  setEstado: (estado: string) => void
  setError: (error: string | null) => void
}

/** Reasignar el entrenamiento a otra persona, o deshacer la reasignación. */
export function useReasignacionSesion({ sesion, entrenadores, usuarioId, bloqueada, setEstado, setError }: Args) {
  const router = useRouter()
  const [mostrarReasignar, setMostrarReasignar] = useState(false)
  const [entrenadorRealId, setEntrenadorRealId] = useState(sesion.entrenador_real_id)
  const [nombreEntrenadorReal, setNombreEntrenadorReal] = useState(sesion.entrenador_real?.nombre ?? null)
  const [entrenadorElegido, setEntrenadorElegido] = useState('')
  const [reasignando, setReasignando] = useState(false)

  function cerrarReasignar() {
    setMostrarReasignar(false)
    setEntrenadorElegido('')
    setError(null)
  }

  async function confirmarReasignacion() {
    if (!entrenadorElegido) return
    setReasignando(true)
    setError(null)

    const resultado = await reasignarSesion(sesion.id, entrenadorElegido)

    const nombre = entrenadores.find((en) => en.id === entrenadorElegido)?.nombre ?? null

    const sigueTeniendoAcceso = usuarioId === sesion.entrenador_asignado_id || usuarioId === entrenadorElegido
    if (!sigueTeniendoAcceso) {
      router.push('/entrenador')
      // refresh-cliente: va con `router.push` al salir de la pantalla: recargar desde la acción volvería a pintar una ficha a la que ya no se accede
      router.refresh()
      return
    }

    setReasignando(false)

    if (!resultado.ok) {
      setError(resultado.error)
      return
    }

    setEntrenadorRealId(entrenadorElegido)
    setNombreEntrenadorReal(nombre)
    setMostrarReasignar(false)
    setEntrenadorElegido('')
    if (!bloqueada) setEstado('pendiente')
  }

  async function deshacerReasignacion() {
    setReasignando(true)
    setError(null)

    const resultado = await reasignarSesion(sesion.id, sesion.entrenador_asignado_id)

    const sigueTeniendoAcceso = usuarioId === sesion.entrenador_asignado_id
    if (!sigueTeniendoAcceso) {
      router.push('/entrenador')
      // refresh-cliente: va con `router.push` al salir de la pantalla: recargar desde la acción volvería a pintar una ficha a la que ya no se accede
      router.refresh()
      return
    }

    setReasignando(false)

    if (!resultado.ok) {
      setError(resultado.error)
      return
    }

    setEntrenadorRealId(sesion.entrenador_asignado_id)
    setNombreEntrenadorReal(null)
    if (!bloqueada) setEstado('pendiente')
  }

  return {
    mostrarReasignar,
    abrirReasignar: () => setMostrarReasignar(true),
    cerrarReasignar,
    entrenadorRealId,
    nombreEntrenadorReal,
    entrenadorElegido,
    setEntrenadorElegido,
    reasignando,
    confirmarReasignacion,
    deshacerReasignacion,
  }
}
