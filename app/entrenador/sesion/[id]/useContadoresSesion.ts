import { useRef, useState } from 'react'
import { actualizarBalonesRecibidos, actualizarBalonesPerdidos, type ResultadoSesion } from './actions'
import type { Sesion } from './modeloSesion'

/**
 * Contadores de balones recibidos y perdidos (bugfix #887): el contador cambia
 * al pulsar, antes de guardar. Si el guardado falla, vuelve al último valor
 * guardado. Solo decide la respuesta de la última pulsación: una anterior ya
 * no refleja lo que hay en pantalla.
 */
export function useContadoresSesion(
  sesion: Sesion,
  estado: string,
  setEstado: (estado: string) => void,
  setError: (error: string | null) => void
) {
  const [balonesRecibidos, setBalonesRecibidos] = useState(sesion.balones_recibidos ?? 0)
  const [balonesPerdidos, setBalonesPerdidos] = useState(sesion.balones_perdidos)
  const recibidosGuardados = useRef(sesion.balones_recibidos ?? 0)
  const perdidosGuardados = useRef(sesion.balones_perdidos)
  const ultimaPulsacion = useRef(0)

  function guardarContador(
    nuevo: number,
    guardados: { current: number },
    mostrar: (valor: number) => void,
    guardar: (valor: number, marcarEnCurso: boolean) => Promise<ResultadoSesion>
  ) {
    mostrar(nuevo)
    const marcarEnCurso = estado === 'pendiente'
    const pulsacion = ++ultimaPulsacion.current

    guardar(nuevo, marcarEnCurso).then((resultado) => {
      if (resultado.ok) {
        guardados.current = nuevo
        if (marcarEnCurso) setEstado('en_curso')
      }
      if (pulsacion !== ultimaPulsacion.current) return
      if (!resultado.ok) {
        mostrar(guardados.current)
        setError(resultado.error)
        return
      }
      setError(null)
    })
  }

  function cambiarRecibidos(delta: number) {
    guardarContador(Math.max(0, balonesRecibidos + delta), recibidosGuardados, setBalonesRecibidos, (valor, marcarEnCurso) =>
      actualizarBalonesRecibidos(sesion.id, valor, marcarEnCurso)
    )
  }

  function cambiarPerdidos(delta: number) {
    guardarContador(Math.max(0, balonesPerdidos + delta), perdidosGuardados, setBalonesPerdidos, (valor, marcarEnCurso) =>
      actualizarBalonesPerdidos(sesion.id, valor, marcarEnCurso)
    )
  }

  return { balonesRecibidos, balonesPerdidos, cambiarRecibidos, cambiarPerdidos }
}
