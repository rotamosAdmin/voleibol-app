'use client'

import Link from 'next/link'
import { ArrowLeft, User, ShieldCheck } from 'lucide-react'
import PersonHeader from '@/components/ui/PersonHeader'
import InfoBlock, { InfoBlockCampo } from '@/components/ui/InfoBlock'
import StatusBadge from '@/components/ui/StatusBadge'
import BotonRestablecerContrasena from './BotonRestablecerContrasena'
import { iniciales } from './deportistas/[id]/modeloFichaDeportista'
import { formatoFecha } from '@/lib/formatoFecha'
import { useZonaClub } from '@/components/ProveedorZonaClub'

/**
 * Bloques que repiten las fichas de persona con cuenta propia (entrenador,
 * árbitro y, en parte, deportista) — techdebt #908.
 */

export function VolverALaLista() {
  return (
    <Link href="/admin/personas" className="flex w-fit items-center gap-1.5 font-body text-sm text-text-secondary hover:text-ink">
      <ArrowLeft size={16} aria-hidden="true" />
      Volver a la lista
    </Link>
  )
}

/** Lo que las fichas de entrenador y de árbitro saben de una persona con cuenta. */
export type PersonaConCuenta = {
  personaId: string
  nombre: string
  email: string | null
  username: string | null
  telefono: string | null
  dni: string | null
  email_contacto: string | null
  direccion: string | null
  activo: boolean
  ultimo_login_en: string | null
  fecha_baja: string | null
  /** Feature #646: la llave envía el enlace (true) o genera una contraseña temporal (false). */
  tieneEmailRecuperacion: boolean
  /** Verificación en dos pasos activa: se puede quitar (techdebt #1056). */
  tieneSegundoFactor: boolean
}

export function estadoLabelPersona(persona: Pick<PersonaConCuenta, 'fecha_baja' | 'activo'>) {
  return persona.fecha_baja ? 'De baja' : persona.activo ? 'Activo' : 'Inactivo'
}

/** Cabecera de la ficha: datos de contacto y, si la cuenta está viva, «Restablecer contraseña». */
export function CabeceraFichaPersona({ persona, subtitulo, onEditar }: { persona: PersonaConCuenta; subtitulo: string; onEditar: () => void }) {
  return (
    <PersonHeader
      iniciales={iniciales(persona.nombre)}
      estadoLabel={estadoLabelPersona(persona)}
      activo={persona.activo}
      nombre={persona.nombre}
      subtitulo={subtitulo}
      telefono={persona.telefono}
      email={persona.email}
      direccion={persona.direccion}
      acciones={
        persona.activo && !persona.fecha_baja ? (
          <BotonRestablecerContrasena
            personaId={persona.personaId}
            nombre={persona.nombre}
            tieneEmailRecuperacion={persona.tieneEmailRecuperacion}
            tieneSegundoFactor={persona.tieneSegundoFactor}
            enCabecera
          />
        ) : undefined
      }
      onEditar={onEditar}
    />
  )
}

export function BloqueDatosPersonalesCuenta({ persona }: { persona: PersonaConCuenta }) {
  return (
    <InfoBlock icono={<User size={18} aria-hidden="true" />} titulo="Datos personales" columnas={2}>
      <InfoBlockCampo icono={<User size={16} aria-hidden="true" />} etiqueta="Nombre completo">
        {persona.nombre}
      </InfoBlockCampo>
      <InfoBlockCampo icono={<User size={16} aria-hidden="true" />} etiqueta="DNI">
        {persona.dni ?? '—'}
      </InfoBlockCampo>
      <InfoBlockCampo icono={<User size={16} aria-hidden="true" />} etiqueta="Teléfono">
        {persona.telefono ?? '—'}
      </InfoBlockCampo>
      <InfoBlockCampo icono={<User size={16} aria-hidden="true" />} etiqueta="Email de login">
        {persona.email ?? '—'}
      </InfoBlockCampo>
      {persona.username && (
        <InfoBlockCampo icono={<User size={16} aria-hidden="true" />} etiqueta="Nombre de usuario">
          {persona.username}
        </InfoBlockCampo>
      )}
      <InfoBlockCampo icono={<User size={16} aria-hidden="true" />} etiqueta="Email de contacto (opcional)">
        {persona.email_contacto ?? '—'}
      </InfoBlockCampo>
      <InfoBlockCampo icono={<User size={16} aria-hidden="true" />} etiqueta="Dirección">
        {persona.direccion ?? '—'}
      </InfoBlockCampo>
    </InfoBlock>
  )
}

export function BloqueAdministracionCuenta({ persona, invitacionEnviadaEn }: { persona: PersonaConCuenta; invitacionEnviadaEn: string | null }) {
  const zona = useZonaClub()
  const tono = persona.activo ? 'exito' : 'neutral'

  return (
    <InfoBlock icono={<ShieldCheck size={18} aria-hidden="true" />} titulo="Administración" columnas={2}>
      <InfoBlockCampo icono={<ShieldCheck size={16} aria-hidden="true" />} etiqueta="Estado">
        <StatusBadge label={estadoLabelPersona(persona)} tono={tono} />
      </InfoBlockCampo>
      <InfoBlockCampo icono={<ShieldCheck size={16} aria-hidden="true" />} etiqueta="Invitación">
        {invitacionEnviadaEn ? `Enviada el ${formatoFecha(invitacionEnviadaEn, zona)}` : '—'}
      </InfoBlockCampo>
      <InfoBlockCampo icono={<ShieldCheck size={16} aria-hidden="true" />} etiqueta="Acceso a la aplicación">
        <StatusBadge label={persona.activo ? 'Sí' : 'No'} tono={tono} />
      </InfoBlockCampo>
      <InfoBlockCampo icono={<ShieldCheck size={16} aria-hidden="true" />} etiqueta="Última actividad">
        {formatoFecha(persona.ultimo_login_en, zona)}
      </InfoBlockCampo>
    </InfoBlock>
  )
}
