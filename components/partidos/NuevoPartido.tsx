'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Modal from '@/components/ui/Modal'
import PrimaryButton from '@/components/ui/PrimaryButton'
import type { AccionesGestionPartidos, OpcionesGestionPartidos } from '@/lib/partidos/gestionPartidos'
import FormularioPartido from './FormularioPartido'

type NuevoPartidoProps = {
  acciones: AccionesGestionPartidos
  opciones: OpcionesGestionPartidos
}

/**
 * «+ Nuevo partido» de la cabecera del módulo Partidos de Administración
 * (feature #755; antes, acción de `PartidosDeTemporada` en la ficha de la
 * temporada): mismo botón que el alta de `AdminPageHeader` y el
 * `FormularioPartido` de siempre en un `Modal`. Sin equipos (no hay
 * temporada activa, está cerrada o no tiene equipos) no se muestra. Tras
 * crear, `router.refresh()` recarga la lista y la clasificación.
 */
export default function NuevoPartido({ acciones, opciones }: NuevoPartidoProps) {
  const router = useRouter()
  const [abierto, setAbierto] = useState(false)

  if (opciones.equipos.length === 0) return null

  return (
    <>
      <PrimaryButton tono="accion" onClick={() => setAbierto(true)}>
        + Nuevo partido
      </PrimaryButton>

      {abierto && (
        <Modal titulo="Nuevo partido" onCerrar={() => setAbierto(false)} conCerrar>
          <FormularioPartido
            acciones={acciones}
            equipos={opciones.equipos}
            entrenadores={opciones.entrenadores}
            pabellones={opciones.pabellones}
            onCreado={() => {
              setAbierto(false)
              router.refresh()
            }}
          />
        </Modal>
      )}
    </>
  )
}
