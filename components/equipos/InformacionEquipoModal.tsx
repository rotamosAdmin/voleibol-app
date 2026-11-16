'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ChevronRight, Trophy } from 'lucide-react'
import Modal from '@/components/ui/Modal'
import EmptyState from '@/components/ui/EmptyState'
import { EscudoEquipo } from '@/components/deportista/ClasificacionCard'
import type { CargarInformacionEquipo } from '@/components/partidos/ProveedorAnalisisRival'
import type { CompeticionEquipo, InformacionDeEquipo } from '@/lib/equipos/obtenerInformacionEquipo'
import { textoPosicion } from '@/lib/partidos/posicionEquipo'
import GraficoEvolucion from './GraficoEvolucion'
import ListaResultadosEquipo from './ListaResultadosEquipo'
import RachaEquipo from './RachaEquipo'

/** Resultados que muestra el modal; todos los demás están en la información completa. */
export const RESULTADOS_MODAL_EQUIPO = 5

type InformacionEquipoModalProps = {
  equipoId: string
  nombre: string
  clubIdExterno: string | null
  proveedorCode: string | null
  /** Información completa del equipo en el área de quien mira (`/admin/equipo/[id]`…). */
  href: string
  cargar: CargarInformacionEquipo
  onCerrar: () => void
}

function Cifra({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  return (
    <div className="min-w-0">
      <dt className="font-body text-xs text-text-secondary">{etiqueta}</dt>
      <dd className="font-display text-lg font-bold text-ink">{valor}</dd>
    </div>
  )
}

function Contenido({ competicion }: { competicion: CompeticionEquipo }) {
  const { cifras, informacion } = competicion
  if (!cifras && !informacion) {
    return (
      <EmptyState
        sinMarco
        compacta
        icono={<Trophy size={32} className="text-club" aria-hidden="true" />}
        titulo="Sin datos de la competición"
        descripcion="Todavía no hay clasificación ni partidos sincronizados."
      />
    )
  }
  return (
    <>
      {cifras && (
        <dl className="grid grid-cols-3 gap-x-4">
          <Cifra etiqueta="Ganados / jugados" valor={cifras.ganados == null || cifras.jugados == null ? '—' : `${cifras.ganados} / ${cifras.jugados}`} />
          <Cifra etiqueta="% de victorias" valor={cifras.porcentajeVictorias == null ? '—' : `${cifras.porcentajeVictorias} %`} />
          <Cifra etiqueta="Sets" valor={cifras.setsFavor == null || cifras.setsContra == null ? '—' : `${cifras.setsFavor} - ${cifras.setsContra}`} />
        </dl>
      )}
      {informacion && (
        <>
          {informacion.racha.length > 0 && (
            <div className="mt-3">
              <RachaEquipo racha={informacion.racha} />
            </div>
          )}
          {informacion.evolucion.length > 0 && (
            <>
              <hr className="my-4 border-line" />
              <div className="grid grid-cols-2 gap-4">
                <GraficoEvolucion titulo="Puntos" puntos={informacion.evolucion} magnitud="puntos" />
                <GraficoEvolucion titulo="Posición" puntos={informacion.evolucion} magnitud="posicion" />
              </div>
            </>
          )}
          {informacion.resultados.length > 0 && (
            <>
              <hr className="my-4 border-line" />
              <h3 className="mb-1 font-body text-sm font-bold text-ink">Últimos resultados</h3>
              <ListaResultadosEquipo resultados={informacion.resultados.slice(0, RESULTADOS_MODAL_EQUIPO)} proveedorCode={competicion.proveedorCode} />
            </>
          )}
        </>
      )}
    </>
  )
}

/**
 * Feature #1066: modal que abre el nombre de NUESTRO equipo en la lista y el
 * detalle de un partido, en la app. Información básica y evolución mínima de
 * su competición vigente (cifras, racha, puntos y posición por jornada y los
 * últimos resultados) y un enlace a la información completa. Sin mockup: la
 * anatomía del análisis del rival (cabecera con escudo, secciones separadas
 * por una línea de 1 px). La web pública usa `UltimosResultadosEquipoModal`.
 */
export default function InformacionEquipoModal({ equipoId, nombre, clubIdExterno, proveedorCode, href, cargar, onCerrar }: InformacionEquipoModalProps) {
  const [informacion, setInformacion] = useState<InformacionDeEquipo | null>(null)
  const [estado, setEstado] = useState<'cargando' | 'listo' | 'error'>('cargando')

  useEffect(() => {
    let vigente = true
    cargar(equipoId)
      .then((resultado) => {
        if (!vigente) return
        setInformacion(resultado)
        setEstado(resultado ? 'listo' : 'error')
      })
      .catch(() => {
        if (vigente) setEstado('error')
      })
    return () => {
      vigente = false
    }
  }, [cargar, equipoId])

  const competicion = informacion?.competiciones[0]
  const cifras = competicion?.cifras

  return (
    <Modal
      titulo={`Información de ${nombre}`}
      cabecera={
        <div className="mb-3 flex items-center gap-3 pr-8">
          <EscudoEquipo clubIdExterno={clubIdExterno} proveedorCode={proveedorCode} grande propio />
          <div className="min-w-0">
            <h2 className="font-body text-base font-bold text-ink">{nombre}</h2>
            {cifras?.posicion != null && (
              <p className="font-body text-sm text-text-secondary">
                {textoPosicion(cifras.posicion)} de {competicion!.totalEquipos}
                {cifras.puntos != null && ` · ${cifras.puntos} puntos`}
              </p>
            )}
            {competicion && <p className="truncate font-body text-xs text-text-secondary">{competicion.etiqueta}</p>}
          </div>
        </div>
      }
      onCerrar={onCerrar}
      conCerrar
      ancho="md"
    >
      {estado === 'cargando' && <p className="font-body text-sm text-text-secondary">Cargando información…</p>}
      {estado === 'error' && <p className="font-body text-sm text-danger">No se ha podido cargar la información del equipo.</p>}
      {estado === 'listo' && !competicion && (
        <EmptyState
          sinMarco
          compacta
          icono={<Trophy size={32} className="text-club" aria-hidden="true" />}
          titulo="Sin competición"
          descripcion="Este equipo todavía no tiene ninguna competición enlazada."
        />
      )}
      {competicion && <Contenido competicion={competicion} />}

      <hr className="my-4 border-line" />
      <Link href={href} className="inline-flex items-center gap-1 font-body text-sm font-medium text-club hover:text-club/80">
        Ver evolución completa
        <ChevronRight size={16} strokeWidth={2.25} aria-hidden="true" />
      </Link>
    </Modal>
  )
}
