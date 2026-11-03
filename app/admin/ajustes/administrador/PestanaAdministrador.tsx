'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Pencil, Shield, Users } from 'lucide-react'
import StatusBadge from '@/components/ui/StatusBadge'
import EmptyState from '@/components/ui/EmptyState'
import ModalEditarDatosPersonales from '@/app/admin/personas/ModalEditarDatosPersonales'
import BotonRestablecerContrasena from '@/app/admin/personas/BotonRestablecerContrasena'
import { useCuentaPropia } from '@/components/cuenta/useCuentaPropia'
import DatosCuentaPropia from '@/components/cuenta/DatosCuentaPropia'
import CambiarContrasenaCuenta from '@/components/cuenta/CambiarContrasenaCuenta'
import ResumenCuenta from '@/components/cuenta/ResumenCuenta'
import { AvisoCambiosCuenta, BotonesGuardarCuenta } from '@/components/cuenta/GuardarCuentaPropia'
import BloqueProteccionDatosClub from './BloqueProteccionDatosClub'
import BloqueUsoAlmacenamiento from './BloqueUsoAlmacenamiento'
import type { DatosAjustesAdministrador, PersonaAdministracion } from './datos'

const AVISO_SALIR = 'Tienes cambios sin guardar en Administración. ¿Salir y descartarlos?'

/**
 * Ajustes › Administración (feature #675, antes «Administrador»; renombrada en la #879, épica #669 · mockup
 * `docs/mockups/adjustments/Administrador_Desktop.png`). La cuenta propia:
 * nombre y apellidos editables (la base de datos recalcula el usuario de
 * acceso), correo que solo cambia tras confirmarlo desde el enlace enviado a
 * la dirección nueva, métodos de acceso reales (solo informativos) y
 * "Cambiar contraseña" solo si la cuenta tiene contraseña local. Debajo, el
 * equipo de administración (secretaría, dirección técnica, material…), que
 * no tiene otra pantalla en la que editarse; pulsar una persona muestra su
 * resumen, con sus privilegios, en la columna derecha. Entre los dos, el
 * contacto de protección de datos y el uso del almacenamiento.
 */
export default function PestanaAdministrador({ propia, equipo, emailProteccionDatos, uso }: DatosAjustesAdministrador) {
  const router = useRouter()
  const cuenta = useCuentaPropia(propia, AVISO_SALIR)
  const [seleccionadaId, setSeleccionadaId] = useState<string | null>(null)
  const [editando, setEditando] = useState<PersonaAdministracion | null>(null)
  const resumenRef = useRef<HTMLElement>(null)

  const seleccionada = equipo.find((p) => p.personaId === seleccionadaId) ?? null

  function seleccionar(personaId: string) {
    setSeleccionadaId((actual) => (actual === personaId ? null : personaId))
    // En móvil el resumen va debajo: se lleva a la vista.
    if (window.matchMedia?.('(max-width: 1023px)').matches) {
      requestAnimationFrame(() => resumenRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
    }
  }

  return (
    // Como el mockup: un panel con la tarjeta de datos y la del resumen, y el
    // pie (Descartar/Guardar) a todo el ancho. En móvil el pie va justo
    // después de los datos y el resumen al final. Las piezas de la cuenta
    // propia son las mismas que "Mi cuenta" (feature #723).
    <div className="grid gap-6 rounded-lg border border-line bg-surface p-4 md:p-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] lg:items-start">
      <section className="rounded-lg border border-line bg-surface p-4 md:p-6">
        <div>
          <h2 className="font-display text-xl font-bold uppercase tracking-wide text-ink">Administrador del club</h2>
          <p className="mt-1 text-sm font-body text-text-secondary">Gestiona los datos del administrador de la aplicación.</p>
        </div>

        <div className="mt-6">
          <DatosCuentaPropia cuenta={propia} estado={cuenta} idPrefix="administrador" />
        </div>

        <div className="mt-6 grid gap-6 border-t border-line pt-6 md:grid-cols-2 md:gap-0">
          <div className="flex items-start gap-3 rounded-lg bg-club/5 p-4 md:mr-6">
            <Shield size={20} strokeWidth={1.75} className="mt-0.5 shrink-0 text-club" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold font-body text-ink">En futuras versiones</p>
              <p className="mt-2 text-sm font-body text-text-secondary">
                Esta sección se ampliará para gestionar superusuarios, roles y permisos de acceso.
              </p>
            </div>
          </div>

          <CambiarContrasenaCuenta
            cuenta={propia}
            estado={cuenta}
            className="border-t border-line pt-6 md:border-l md:border-t-0 md:pl-6 md:pt-0"
          />
        </div>

        <BloqueProteccionDatosClub email={emailProteccionDatos} />

        <BloqueUsoAlmacenamiento uso={uso} />

        <EquipoAdministracion
          equipo={equipo}
          seleccionadaId={seleccionadaId}
          onSeleccionar={seleccionar}
          onEditar={setEditando}
          onIrAPersonas={() => router.push('/admin/personas')}
        />

        <AvisoCambiosCuenta estado={cuenta} className="mt-6" />
      </section>

      <BotonesGuardarCuenta estado={cuenta} className="lg:col-span-2 lg:row-start-2" />

      <aside ref={resumenRef} aria-label="Resumen" className="scroll-mt-4 lg:col-start-2 lg:row-start-1">
        <ResumenCuenta
          persona={seleccionada ?? propia}
          titulo={seleccionada ? 'Resumen del usuario' : 'Resumen del administrador'}
          propia={!seleccionada}
          onVolver={seleccionada ? () => setSeleccionadaId(null) : undefined}
        />
      </aside>

      {editando && (
        <ModalEditarDatosPersonales
          persona={{
            personaId: editando.personaId,
            tieneCuenta: editando.tieneCuenta,
            nombrePila: editando.nombrePila,
            primerApellido: editando.primerApellido,
            segundoApellido: editando.segundoApellido,
            email: editando.email,
            username: editando.username,
            telefono: editando.telefono,
            email_contacto: editando.emailContacto,
            direccion: editando.direccion,
          }}
          onCerrar={() => setEditando(null)}
          onGuardado={() => {
            setEditando(null)
          }}
        />
      )}
    </div>
  )
}

type EquipoAdministracionProps = {
  equipo: PersonaAdministracion[]
  seleccionadaId: string | null
  onSeleccionar: (personaId: string) => void
  onEditar: (persona: PersonaAdministracion) => void
  onIrAPersonas: () => void
}

function EquipoAdministracion({ equipo, seleccionadaId, onSeleccionar, onEditar, onIrAPersonas }: EquipoAdministracionProps) {
  return (
    <div className="mt-6 border-t border-line pt-6">
      <h3 className="font-display text-base font-bold uppercase tracking-wide text-ink">Equipo de administración</h3>
      <p className="mt-1 text-sm font-body text-text-secondary">
        Personas con acceso a la administración del club. Pulsa en una para ver su resumen y lo que puede hacer.
      </p>

      {equipo.length === 0 ? (
        <div className="mt-4">
          <EmptyState
            compacta
            icono={<Users size={32} strokeWidth={1.75} className="text-club" />}
            titulo="Nadie más en administración"
            descripcion="Da de alta secretaría, dirección técnica o material desde Personas."
            primario={{ label: 'Ir a Personas', onClick: onIrAPersonas }}
          />
        </div>
      ) : (
        <ul className="mt-4 divide-y divide-line rounded-lg border border-line">
          {equipo.map((persona) => {
            const activa = persona.personaId === seleccionadaId
            return (
              <li key={persona.personaId} className={`flex items-center gap-2 px-3 py-2 ${activa ? 'bg-club/5' : ''}`}>
                <button
                  type="button"
                  onClick={() => onSeleccionar(persona.personaId)}
                  aria-pressed={activa}
                  className="flex min-w-0 flex-1 flex-col items-start gap-1 rounded-lg py-1 text-left sm:flex-row sm:items-center sm:gap-3"
                >
                  <span className="min-w-0 truncate text-sm font-semibold font-body text-ink">{persona.nombre}</span>
                  <span className="flex flex-wrap gap-1">
                    {persona.roles.map((rol) => (
                      <StatusBadge key={rol} label={rol} tono="neutral" />
                    ))}
                  </span>
                  <span className="min-w-0 truncate text-sm font-body text-text-secondary sm:ml-auto">
                    {persona.tieneCuenta ? persona.email ?? persona.username : 'Sin cuenta'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => onEditar(persona)}
                  className="rounded-lg p-1.5 text-text-secondary hover:bg-marfil hover:text-ink"
                  aria-label={`Editar datos de ${persona.nombre}`}
                  title="Editar datos personales"
                >
                  <Pencil size={16} />
                </button>
                {persona.tieneCuenta && (
                  <BotonRestablecerContrasena
                    personaId={persona.personaId}
                    nombre={persona.nombre}
                    tieneEmailRecuperacion={persona.tieneEmailRecuperacion}
                    tieneSegundoFactor={persona.tieneSegundoFactor}
                  />
                )}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
