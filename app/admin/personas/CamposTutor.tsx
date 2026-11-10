'use client'

import { useState } from 'react'
import { User, Search } from 'lucide-react'
import SecondaryButton from '@/components/ui/SecondaryButton'
import SegmentTabs from '@/components/ui/SegmentTabs'
import SelectorPersonaExistente, { type PersonaVinculable } from './SelectorPersonaExistente'
import CampoEmailCuenta from './CampoEmailCuenta'
import CamposNombreApellidos, { NOMBRE_APELLIDOS_VACIO, cuerpoNombreApellidos, faltaNombreApellidos } from './CamposNombreApellidos'

/**
 * Estado del tutor que se da de alta — persona nueva o ya existente — que
 * comparten `FormularioFamilia` y `FormularioAnadirTutor` (techdebt #908).
 */
export function useTutorNuevoOExistente() {
  const [modo, setModo] = useState<'nueva' | 'existente'>('nueva')
  const [nombre, setNombre] = useState(NOMBRE_APELLIDOS_VACIO)
  const [email, setEmail] = useState('')
  const [personaExistente, setPersonaExistente] = useState<PersonaVinculable | null>(null)

  return {
    modo,
    setModo,
    nombre,
    setNombre,
    email,
    setEmail,
    personaExistente,
    setPersonaExistente,
    /** Mensaje de lo que falta para poder enviar, o `null`. */
    falta(): string | null {
      if (modo === 'nueva') return faltaNombreApellidos(nombre)
      return personaExistente ? null : 'Busca y selecciona una persona.'
    },
    /** Parte del cuerpo de la petición que describe al tutor. */
    cuerpo() {
      return modo === 'existente' ? { personaId: personaExistente!.id } : { ...cuerpoNombreApellidos(nombre), email: email.trim() }
    },
    reiniciar() {
      setNombre(NOMBRE_APELLIDOS_VACIO)
      setEmail('')
      setPersonaExistente(null)
    },
  }
}

export type TutorNuevoOExistente = ReturnType<typeof useTutorNuevoOExistente>

type CamposTutorProps = {
  tutor: TutorNuevoOExistente
  personasVinculables: PersonaVinculable[]
  idPrefix: string
  /** Se llama al cambiar de pestaña (para limpiar el error del formulario). */
  onCambiarModo: () => void
}

export default function CamposTutor({ tutor, personasVinculables, idPrefix, onCambiarModo }: CamposTutorProps) {
  const [selectorAbierto, setSelectorAbierto] = useState(false)
  const { personaExistente } = tutor

  return (
    <>
      <SegmentTabs
        variante="bloque"
        activa={tutor.modo}
        onCambiar={(id) => {
          tutor.setModo(id as 'nueva' | 'existente')
          onCambiarModo()
        }}
        opciones={[
          { id: 'nueva', etiqueta: 'Nueva persona', icono: <User size={20} strokeWidth={1.75} aria-hidden="true" /> },
          { id: 'existente', etiqueta: 'Persona existente', icono: <Search size={20} strokeWidth={1.75} aria-hidden="true" /> },
        ]}
      />

      {tutor.modo === 'nueva' ? (
        <>
          <CamposNombreApellidos idPrefix={idPrefix} valor={tutor.nombre} onCambiar={tutor.setNombre} />

          <CampoEmailCuenta idPrefix={idPrefix} email={tutor.email} onCambiarEmail={tutor.setEmail} />
        </>
      ) : (
        <div className="flex flex-col gap-2">
          <SecondaryButton type="button" onClick={() => setSelectorAbierto(true)}>
            {personaExistente ? 'Cambiar persona' : 'Buscar persona'}
          </SecondaryButton>
          {personaExistente && (
            <p className="text-sm font-body text-ink">
              <span className="font-medium">{personaExistente.nombre}</span> · {personaExistente.email ?? personaExistente.username ?? '—'}
            </p>
          )}
        </div>
      )}

      {selectorAbierto && (
        <SelectorPersonaExistente
          personas={personasVinculables}
          onSeleccionar={(persona) => {
            tutor.setPersonaExistente(persona)
            setSelectorAbierto(false)
          }}
          onCerrar={() => setSelectorAbierto(false)}
        />
      )}
    </>
  )
}
