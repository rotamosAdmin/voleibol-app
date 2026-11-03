'use client'

import { useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, Users, Home, ChevronRight, FileText } from 'lucide-react'
import PersonHeader from '@/components/ui/PersonHeader'
import InfoBlock from '@/components/ui/InfoBlock'
import EmptyState from '@/components/ui/EmptyState'
import StatusBadge from '@/components/ui/StatusBadge'
import DataTable, { type DataTableColumna } from '@/components/ui/DataTable'
import DataCard from '@/components/ui/DataCard'
import Modal from '@/components/ui/Modal'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import FormularioAnadirTutor from './FormularioAnadirTutor'
import FormularioFicharDeportista, { type EquipoDisponible } from './FormularioFicharDeportista'
import { type PersonaVinculable } from '../../SelectorPersonaExistente'
import BloqueProteccionDatos from '../../BloqueProteccionDatos'
import { marcarContactoPrincipal, actualizarObservacionesFamilia } from './actions'
import BotonRestablecerContrasena from '../../BotonRestablecerContrasena'

export type DatosFichaFamilia = {
  familia: {
    id: string
    nombre: string
    activo: boolean
    observaciones: string | null
  }
  tutores: {
    personaId: string
    usuarioId: string
    nombre: string
    telefono: string | null
    email: string | null
    username: string | null
    esContactoPrincipal: boolean
    activo: boolean
    ultimoLoginEn: string | null
    esDeportista: boolean
    /** Baja lógica (feature #585), `date` "AAAA-MM-DD". */
    fechaBaja: string | null
    /** Feature #646: la llave envía el enlace (true) o genera una contraseña temporal (false). */
    tieneEmailRecuperacion: boolean
    /** Verificación en dos pasos activa: se puede quitar (techdebt #1056). */
    tieneSegundoFactor: boolean
  }[]
  /** `id` es `personas.id`: la ficha de deportista se abre por persona (feature #579). */
  hijos: { id: string; nombre: string }[]
  personasVinculables: PersonaVinculable[]
  equiposDisponibles: EquipoDisponible[]
}

function iniciales(nombre: string) {
  return nombre.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase()
}

/** `puedeSuprimir` (feature #585): permiso `suprimirPersonas`. */
export default function FichaFamilia({ datos, puedeSuprimir = false }: { datos: DatosFichaFamilia; puedeSuprimir?: boolean }) {
  const { familia, tutores, hijos, personasVinculables, equiposDisponibles } = datos
  const [modalTutorAbierto, setModalTutorAbierto] = useState(false)
  const [marcandoId, setMarcandoId] = useState<string | null>(null)
  const [fichando, setFichando] = useState<{ personaId: string; nombre: string } | null>(null)
  const [editandoObs, setEditandoObs] = useState(false)
  const [observaciones, setObservaciones] = useState(familia.observaciones ?? '')
  const [guardandoObs, setGuardandoObs] = useState(false)

  const contactoPrincipal = tutores.find((t) => t.esContactoPrincipal) ?? tutores[0] ?? null

  async function alMarcarPrincipal(personaId: string) {
    setMarcandoId(personaId)
    await marcarContactoPrincipal(familia.id, personaId)
    setMarcandoId(null)
  }

  async function alGuardarObservaciones() {
    setGuardandoObs(true)
    const resultado = await actualizarObservacionesFamilia(familia.id, observaciones)
    setGuardandoObs(false)
    if (resultado.ok) {
      setEditandoObs(false)
    }
  }

  // Feature #646: restablecer la contraseña de cada tutor con cuenta activa.
  function botonAcceso(t: DatosFichaFamilia['tutores'][number]) {
    if (!t.activo || t.fechaBaja) return null
    return (
      <BotonRestablecerContrasena
        personaId={t.personaId}
        nombre={t.nombre}
        tieneEmailRecuperacion={t.tieneEmailRecuperacion}
        tieneSegundoFactor={t.tieneSegundoFactor}
      />
    )
  }

  const columnasTutores: DataTableColumna<DatosFichaFamilia['tutores'][number]>[] = [
    { id: 'nombre', etiqueta: 'Nombre', render: (t) => t.nombre },
    { id: 'telefono', etiqueta: 'Teléfono', render: (t) => t.telefono ?? '—' },
    { id: 'email', etiqueta: 'Email', render: (t) => t.email ?? t.username ?? '—' },
    {
      id: 'principal',
      etiqueta: 'Contacto principal',
      render: (t) =>
        t.esContactoPrincipal ? (
          <StatusBadge label="Principal" tono="exito" />
        ) : (
          <button
            type="button"
            disabled={marcandoId === t.personaId}
            onClick={() => alMarcarPrincipal(t.personaId)}
            className="font-body text-sm text-info hover:underline disabled:opacity-50"
          >
            Marcar como principal
          </button>
        ),
    },
    {
      id: 'deportista',
      etiqueta: 'Deportista',
      render: (t) =>
        t.esDeportista ? (
          <StatusBadge label="Deportista" tono="info" />
        ) : (
          <button
            type="button"
            onClick={() => setFichando({ personaId: t.personaId, nombre: t.nombre })}
            className="font-body text-sm text-info hover:underline"
          >
            Fichar como deportista
          </button>
        ),
    },
  ]

  return (
    <div className="flex flex-col gap-6">
      <Link href="/admin/personas" className="flex w-fit items-center gap-1.5 font-body text-sm text-text-secondary hover:text-ink">
        <ArrowLeft size={16} aria-hidden="true" />
        Volver a la lista
      </Link>

      <PersonHeader
        iniciales={iniciales(familia.nombre)}
        estadoLabel={familia.activo ? 'Activa' : 'Inactiva'}
        activo={familia.activo}
        nombre={familia.nombre}
        subtitulo={`${tutores.length} tutor${tutores.length === 1 ? '' : 'es'} · ${hijos.length} hijo${hijos.length === 1 ? '' : 's'}`}
        telefono={contactoPrincipal?.telefono}
        email={contactoPrincipal?.email}
      />

      <InfoBlock
        icono={<Users size={18} aria-hidden="true" />}
        titulo="Tutores"
        accion={{ label: '+ Añadir tutor', onClick: () => setModalTutorAbierto(true) }}
      >
        <DataTable
          columnas={columnasTutores}
          filas={tutores}
          claveFila={(t) => t.personaId}
          accionesPorFila={(t) => botonAcceso(t)}
          renderMobile={(t) => (
            <DataCard
              variante="compacta"
              iniciales={iniciales(t.nombre)}
              estadoLabel={t.esContactoPrincipal ? 'Principal' : 'Tutor'}
              tono={t.esContactoPrincipal ? 'exito' : 'neutral'}
              nombre={t.nombre}
              subtitulo={[t.telefono, t.email].filter(Boolean).join(' · ')}
              acciones={
                (!t.esContactoPrincipal || !t.esDeportista || botonAcceso(t)) && (
                  <div className="flex flex-wrap items-center justify-end gap-3">
                    {botonAcceso(t)}
                    {!t.esContactoPrincipal && (
                      <button
                        type="button"
                        disabled={marcandoId === t.personaId}
                        onClick={() => alMarcarPrincipal(t.personaId)}
                        className="font-body text-sm text-info hover:underline disabled:opacity-50"
                      >
                        Marcar como principal
                      </button>
                    )}
                    {!t.esDeportista && (
                      <button
                        type="button"
                        onClick={() => setFichando({ personaId: t.personaId, nombre: t.nombre })}
                        className="font-body text-sm text-info hover:underline"
                      >
                        Fichar como deportista
                      </button>
                    )}
                  </div>
                )
              }
            />
          )}
          estadoVacio={<EmptyState sinMarco compacta icono={<Users size={32} className="text-club" aria-hidden="true" />} titulo="Sin tutores" descripcion="Esta familia no tiene ningún tutor vinculado." />}
        />
      </InfoBlock>

      <InfoBlock icono={<Home size={18} aria-hidden="true" />} titulo="Hijos">
        {hijos.length === 0 ? (
          <EmptyState
            compacta
            icono={<Home size={32} className="text-club" />}
            titulo="Sin hijos vinculados"
            descripcion="Esta familia todavía no tiene ningún deportista vinculado."
          />
        ) : (
          <div className="flex flex-col divide-y divide-line">
            {hijos.map((hijo) => (
              <Link
                key={hijo.id}
                href={`/admin/personas/deportistas/${hijo.id}`}
                className="flex items-center justify-between gap-2 py-2 font-body text-sm text-info hover:underline"
              >
                {hijo.nombre}
                <ChevronRight size={16} className="shrink-0" aria-hidden="true" />
              </Link>
            ))}
          </div>
        )}
      </InfoBlock>

      <InfoBlock icono={<FileText size={18} aria-hidden="true" />} titulo="Observaciones">
        {editandoObs ? (
          <div className="flex flex-col gap-3">
            <textarea
              value={observaciones}
              onChange={(e) => setObservaciones(e.target.value)}
              rows={3}
              className="rounded-lg border border-line p-3 text-sm font-body focus:border-club foco-campo"
              placeholder="Notas sobre esta familia…"
            />
            <div className="flex justify-end gap-2">
              <SecondaryButton
                type="button"
                onClick={() => {
                  setObservaciones(familia.observaciones ?? '')
                  setEditandoObs(false)
                }}
              >
                Cancelar
              </SecondaryButton>
              <PrimaryButton type="button" disabled={guardandoObs} onClick={alGuardarObservaciones}>
                {guardandoObs ? 'Guardando…' : 'Guardar'}
              </PrimaryButton>
            </div>
          </div>
        ) : familia.observaciones ? (
          <div className="flex items-start justify-between gap-3">
            <p className="font-body text-sm text-ink">{familia.observaciones}</p>
            <button type="button" onClick={() => setEditandoObs(true)} className="shrink-0 font-body text-sm text-info hover:underline">
              Editar
            </button>
          </div>
        ) : (
          <EmptyState
            compacta
            icono={<FileText size={32} className="text-club" />}
            titulo="Sin observaciones"
            descripcion="Todavía no hay ninguna nota sobre esta familia."
            primario={{ label: 'Añadir', onClick: () => setEditandoObs(true) }}
          />
        )}
      </InfoBlock>

      {tutores.map((t) => (
        <BloqueProteccionDatos
          key={t.personaId}
          personaId={t.personaId}
          nombre={t.nombre}
          fechaBaja={t.fechaBaja}
          puedeSuprimir={puedeSuprimir}
          titulo={`Protección de datos · ${t.nombre}`}
          volverTrasSuprimir={false}
        />
      ))}

      {modalTutorAbierto && (
        <Modal titulo="Añadir tutor" onCerrar={() => setModalTutorAbierto(false)} conCerrar>
          <FormularioAnadirTutor
            familiaId={familia.id}
            personasVinculables={personasVinculables}
            onCerrar={() => setModalTutorAbierto(false)}
          />
        </Modal>
      )}

      {fichando && (
        <Modal titulo={`Fichar a ${fichando.nombre} como deportista`} onCerrar={() => setFichando(null)} conCerrar>
          <FormularioFicharDeportista
            personaId={fichando.personaId}
            equiposDisponibles={equiposDisponibles}
            onCerrar={() => setFichando(null)}
          />
        </Modal>
      )}
    </div>
  )
}
