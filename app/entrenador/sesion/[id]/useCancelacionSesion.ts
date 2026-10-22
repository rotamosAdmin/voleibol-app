import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { cancelarEntrenamientoSesion, deshacerCancelacionSesion } from './actions'
import { datosSesionParaAviso, type Sesion } from './modeloSesion'

type Args = {
  sesion: Sesion
  huecoLibreInicial: boolean
  setEstado: (estado: string) => void
  setError: (error: string | null) => void
}

/** Cancelar el entrenamiento y deshacer la cancelación, con el motivo de cada paso. */
export function useCancelacionSesion({ sesion, huecoLibreInicial, setEstado, setError }: Args) {
  const router = useRouter()
  // Prop calculada por el servidor solo en la carga inicial de la página:
  // si se cancela desde aquí mismo, hay que reflejarlo en el momento (en
  // ese instante nadie más ha podido ocupar el hueco todavía) sin esperar a
  // una recarga completa.
  const [huecoLibre, setHuecoLibre] = useState(huecoLibreInicial)
  const [cancelando, setCancelando] = useState(false)
  const [conflictoAviso, setConflictoAviso] = useState(sesion.conflicto_aviso)
  const [mostrarCancelar, setMostrarCancelar] = useState(false)
  const [motivoCancelacion, setMotivoCancelacion] = useState('')
  const [deshaciendo, setDeshaciendo] = useState(false)
  const [mostrarDeshacer, setMostrarDeshacer] = useState(false)
  const [motivoDeshacer, setMotivoDeshacer] = useState('')
  // Motivo YA GUARDADO a mostrar mientras la sesión está cancelada — viene
  // de la prop en la carga inicial, pero hay que reflejar el que se acaba
  // de elegir al cancelar desde esta misma pantalla sin esperar a un
  // router.refresh() (mismo problema que huecoLibre, ver issue #4).
  const [motivoCancelacionGuardado, setMotivoCancelacionGuardado] = useState(sesion.motivo_cancelacion)

  function cerrarCancelar() {
    setMostrarCancelar(false)
    setMotivoCancelacion('')
    setError(null)
  }

  async function cancelarEntrenamiento() {
    if (!motivoCancelacion) return
    setCancelando(true)
    setError(null)

    const resultado = await cancelarEntrenamientoSesion(sesion.id, motivoCancelacion, datosSesionParaAviso(sesion))

    setCancelando(false)

    if (!resultado.ok) {
      setError(resultado.error)
      return
    }
    setEstado('cancelada')
    setConflictoAviso(null)
    setMostrarCancelar(false)
    setMotivoCancelacion('')
    setHuecoLibre(true)
    setMotivoCancelacionGuardado(motivoCancelacion)
  }

  function cerrarDeshacer() {
    setMostrarDeshacer(false)
    setMotivoDeshacer('')
    setError(null)
  }

  async function deshacerCancelacion() {
    if (!motivoDeshacer) return
    setDeshaciendo(true)
    setError(null)

    const resultado = await deshacerCancelacionSesion(sesion.id, motivoDeshacer, datosSesionParaAviso(sesion))

    setDeshaciendo(false)

    if (!resultado.ok) {
      setError(resultado.error)
      return
    }

    setEstado('pendiente')
    setMostrarDeshacer(false)
    setMotivoDeshacer('')
    setMotivoCancelacionGuardado(null)
    router.refresh()
  }

  return {
    huecoLibre,
    conflictoAviso,
    motivoCancelacionGuardado,
    mostrarCancelar,
    abrirCancelar: () => setMostrarCancelar(true),
    cerrarCancelar,
    motivoCancelacion,
    setMotivoCancelacion,
    cancelando,
    cancelarEntrenamiento,
    mostrarDeshacer,
    abrirDeshacer: () => setMostrarDeshacer(true),
    cerrarDeshacer,
    motivoDeshacer,
    setMotivoDeshacer,
    deshaciendo,
    deshacerCancelacion,
  }
}
