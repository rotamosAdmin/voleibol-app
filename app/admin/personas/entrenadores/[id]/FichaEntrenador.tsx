'use client'

import { useState } from 'react'
import Link from 'next/link'
import { ArrowRight, ChevronRight } from 'lucide-react'
import InfoBlock from '@/components/ui/InfoBlock'
import EmptyState from '@/components/ui/EmptyState'
import VolleyballIcon from '@/components/ui/VolleyballIcon'
import ModalEditarDatosPersonales from '../../ModalEditarDatosPersonales'
import BloqueProteccionDatos from '../../BloqueProteccionDatos'
import { VolverALaLista, CabeceraFichaPersona, BloqueDatosPersonalesCuenta, BloqueAdministracionCuenta, type PersonaConCuenta } from '../../BloquesFichaPersona'
import { formatoFecha } from '@/lib/formatoFecha'
import { useZonaClub } from '@/components/ProveedorZonaClub'
import { RelacionFamiliarDeTutor } from '../../BloqueFamilia'
import type { FamiliaTutorada } from '@/lib/personas/fichasPersonas'

export type DatosFichaEntrenador = {
  entrenador: PersonaConCuenta & {
    id: string
    /** Nombre en tres partes (feature #144), para editarlo. */
    nombrePila: string
    primerApellido: string
    segundoApellido: string | null
    incidencias: number
  }
  equipos: { id: string; nombre: string; temporadaId: string }[]
  historial: {
    id: string
    fechaHora: string
    equipoNombre: string | null
    /** Feature #587: reasignación de un partido (no de un entrenamiento). */
    esPartido: boolean
    anteriorNombre: string | null
    nuevoNombre: string | null
  }[]
  /** Familias de las que es tutor (bugfix #1073). */
  familiasTutoradas: FamiliaTutorada[]
  invitacionEnviadaEn: string | null
}

/** `enlazarEquipos`/`puedeSuprimir`: mismo criterio que en FichaDeportista (features #581/#585). */
export default function FichaEntrenador({
  datos,
  enlazarEquipos = true,
  puedeSuprimir = false,
}: {
  datos: DatosFichaEntrenador
  enlazarEquipos?: boolean
  puedeSuprimir?: boolean
}) {
  const zona = useZonaClub()
  const { entrenador, equipos, historial, familiasTutoradas, invitacionEnviadaEn } = datos
  const [editando, setEditando] = useState(false)

  return (
    <div className="flex flex-col gap-6">
      <VolverALaLista />

      <CabeceraFichaPersona persona={entrenador} subtitulo="Entrenador" onEditar={() => setEditando(true)} />

      <BloqueDatosPersonalesCuenta persona={entrenador} />

      <InfoBlock icono={<VolleyballIcon size={18} />} titulo="Información deportiva" columnas={1}>
        <div>
          <p className="mb-2 font-body text-xs font-semibold uppercase tracking-wide text-text-secondary">Equipos actuales</p>
          {equipos.length === 0 ? (
            <EmptyState
              compacta
              icono={<VolleyballIcon size={32} className="text-club" />}
              titulo="Sin equipos asignados"
              descripcion="Este entrenador no dirige ningún equipo actualmente."
            />
          ) : (
            <div className="flex flex-col gap-2">
              {equipos.map((equipo) =>
                enlazarEquipos ? (
                  <Link
                    key={equipo.id}
                    href={`/admin/temporadas/${equipo.temporadaId}/equipos/${equipo.id}`}
                    className="flex items-center justify-between gap-2 rounded-lg bg-info/10 px-3 py-2 font-body text-sm text-info hover:bg-info/20"
                  >
                    <span className="flex items-center gap-2">
                      <VolleyballIcon size={18} className="shrink-0" />
                      {equipo.nombre}
                    </span>
                    <ChevronRight size={16} className="shrink-0" aria-hidden="true" />
                  </Link>
                ) : (
                  <div key={equipo.id} className="flex items-center gap-2 rounded-lg bg-info/10 px-3 py-2 font-body text-sm text-info">
                    <VolleyballIcon size={18} className="shrink-0" />
                    {equipo.nombre}
                  </div>
                )
              )}
            </div>
          )}
        </div>

        <div className="mt-4">
          <p className="mb-2 font-body text-xs font-semibold uppercase tracking-wide text-text-secondary">Historial</p>
          {historial.length === 0 ? (
            <EmptyState
              compacta
              icono={<ArrowRight size={32} className="text-club" />}
              titulo="Sin historial de reasignaciones"
              descripcion="Todavía no se ha reasignado ningún entrenamiento ni partido de este entrenador."
            />
          ) : (
            <div className="flex flex-col divide-y divide-line">
              {historial.map((h) => (
                <div key={h.id} className="flex flex-col gap-1 py-2">
                  <p className="font-body text-xs text-text-secondary">
                    {formatoFecha(h.fechaHora, zona)}
                    {h.equipoNombre && ` · ${h.equipoNombre}`}
                    {h.esPartido && ' · Partido'}
                  </p>
                  <p className="flex items-center gap-1.5 font-body text-sm text-ink">
                    {h.anteriorNombre ?? '—'}
                    <ArrowRight size={14} className="shrink-0 text-text-secondary" aria-hidden="true" />
                    {h.nuevoNombre ?? '—'}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </InfoBlock>

      <RelacionFamiliarDeTutor familiasTutoradas={familiasTutoradas} />

      <BloqueAdministracionCuenta persona={entrenador} invitacionEnviadaEn={invitacionEnviadaEn} />

      <BloqueProteccionDatos
        personaId={entrenador.personaId}
        nombre={entrenador.nombre}
        fechaBaja={entrenador.fecha_baja}
        puedeSuprimir={puedeSuprimir}
      />

      {editando && (
        <ModalEditarDatosPersonales
          persona={{ ...entrenador, tieneCuenta: true }}
          onCerrar={() => setEditando(false)}
          onGuardado={() => {
            setEditando(false)
          }}
        />
      )}
    </div>
  )
}
