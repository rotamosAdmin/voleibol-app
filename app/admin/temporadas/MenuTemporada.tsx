'use client'

import { useState } from 'react'
import { CircleCheck, Lock, Plus } from 'lucide-react'
import MenuAcciones, { OpcionMenu } from '@/components/ui/MenuAcciones'
import type { TemporadaResumen } from '@/lib/temporadas/datosTemporada'
import ModalNuevaTemporada from './ModalNuevaTemporada'
import ModalActivarTemporada from './ModalActivarTemporada'
import ModalCerrarTemporada from './ModalCerrarTemporada'

type Accion = 'nueva' | 'activar' | 'cerrar'

/**
 * Menú `⋮` de la cabecera de Temporadas (feature #749): agrupa las acciones
 * que ya existían — «Nueva temporada», «Activar temporada» (solo si la
 * consultada no es la activa ni está cerrada) y «Cerrar temporada» (`Lock`,
 * solo si no está cerrada). Sin borrado ni reapertura. Menú flotante
 * (`MenuAcciones`); cada acción abre su `Modal`.
 */
export default function MenuTemporada({ seleccionada }: { seleccionada: TemporadaResumen | null }) {
  const [accion, setAccion] = useState<Accion | null>(null)

  const puedeActivar = seleccionada !== null && !seleccionada.activa && !seleccionada.cerrada
  const puedeCerrar = seleccionada !== null && !seleccionada.cerrada

  return (
    <>
      <MenuAcciones etiqueta="Más opciones">
        {(cerrar) => {
          const elegir = (nueva: Accion) => () => {
            cerrar()
            setAccion(nueva)
          }
          return (
            <>
              <OpcionMenu icono={<Plus size={16} />} onClick={elegir('nueva')}>
                Nueva temporada
              </OpcionMenu>
              {puedeActivar && (
                <OpcionMenu icono={<CircleCheck size={16} />} onClick={elegir('activar')}>
                  Activar temporada
                </OpcionMenu>
              )}
              {puedeCerrar && (
                <OpcionMenu icono={<Lock size={16} />} onClick={elegir('cerrar')}>
                  Cerrar temporada
                </OpcionMenu>
              )}
            </>
          )
        }}
      </MenuAcciones>

      {accion === 'nueva' && <ModalNuevaTemporada onCerrar={() => setAccion(null)} />}
      {accion === 'activar' && seleccionada && (
        <ModalActivarTemporada candidatas={[seleccionada]} onCerrar={() => setAccion(null)} />
      )}
      {accion === 'cerrar' && seleccionada && (
        <ModalCerrarTemporada
          temporadaId={seleccionada.id}
          temporadaNombre={seleccionada.nombre}
          onCerrar={() => setAccion(null)}
        />
      )}
    </>
  )
}
