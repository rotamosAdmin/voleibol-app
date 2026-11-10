'use client'

import { useEffect, useRef, useState } from 'react'
import { Users } from 'lucide-react'
import FormField from '@/components/ui/FormField'
import EmptyState from '@/components/ui/EmptyState'
import { CampoSelect } from '@/components/ui/Campo'
import type { OpcionCatalogoExterno } from '@/lib/competiciones/proveedores/CompetitionProvider'
import { equiposExternosAction } from '../competicionesCatalogoActions'
import { SIN_SELECCION } from './datosFormularioCompeticion'

type Props = {
  proveedorId: string
  /** La competición del catálogo elegida. */
  externalId: string
  temporadaExterna: string
  equipoExterno: string
  onEquipoExterno: (equipoExterno: string) => void
}

type Estado = { cargando: true } | { cargando: false; error: string } | { cargando: false; equipos: OpcionCatalogoExterno[] }

/**
 * Equipo propio dentro del grupo elegido (feature #1063): los organizadores
 * que no asocian equipos a un club (Clupik) necesitan saber cuál es el
 * nuestro. Los equipos salen de la clasificación del grupo que el admin ha
 * subido; si el que ya estaba elegido sigue en ella, se mantiene.
 */
export default function SelectorEquipoExterno({ proveedorId, externalId, temporadaExterna, equipoExterno, onEquipoExterno }: Props) {
  const [estado, setEstado] = useState<Estado>({ cargando: true })
  // El elegido al llegar la lista (no al pedirla): si ya no está en el grupo, se descarta.
  const elegido = useRef({ equipoExterno, onEquipoExterno })
  useEffect(() => {
    elegido.current = { equipoExterno, onEquipoExterno }
  })

  useEffect(() => {
    let vigente = true
    equiposExternosAction(proveedorId, externalId, temporadaExterna).then((resultado) => {
      if (!vigente) return
      setEstado(resultado.ok ? { cargando: false, equipos: resultado.opciones } : { cargando: false, error: resultado.error })
      const { equipoExterno: actual, onEquipoExterno: cambiar } = elegido.current
      if (actual && !(resultado.ok && resultado.opciones.some((e) => e.id === actual))) cambiar(SIN_SELECCION)
    })
    return () => {
      vigente = false
    }
  }, [proveedorId, externalId, temporadaExterna])

  if (!estado.cargando && 'error' in estado) return <p className="font-body text-sm text-danger">{estado.error}</p>
  if (!estado.cargando && estado.equipos.length === 0) {
    return (
      <EmptyState
        sinMarco
        compacta
        icono={<Users size={32} className="text-club" />}
        titulo="Sin equipos en el grupo"
        descripcion="La clasificación subida de este grupo no trae ningún equipo."
      />
    )
  }

  const equipos = estado.cargando ? [] : estado.equipos
  return (
    <FormField label="Vuestro equipo en el grupo" htmlFor="competicion-equipo-externo">
      <CampoSelect id="competicion-equipo-externo" value={equipoExterno} onChange={(e) => onEquipoExterno(e.target.value)} disabled={estado.cargando}>
        <option value={SIN_SELECCION}>{estado.cargando ? 'Cargando equipos…' : 'Selecciona…'}</option>
        {equipos.map((e) => (
          <option key={e.id} value={e.id}>
            {e.nombre}
          </option>
        ))}
      </CampoSelect>
    </FormField>
  )
}
