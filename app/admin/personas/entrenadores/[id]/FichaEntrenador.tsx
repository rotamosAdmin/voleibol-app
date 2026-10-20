'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { ArrowLeft, User, ShieldCheck, ArrowRight, ChevronRight } from 'lucide-react'
import PersonHeader from '@/components/ui/PersonHeader'
import InfoBlock, { InfoBlockCampo } from '@/components/ui/InfoBlock'
import EmptyState from '@/components/ui/EmptyState'
import StatusBadge from '@/components/ui/StatusBadge'
import VolleyballIcon from '@/components/ui/VolleyballIcon'
import ModalEditarDatosPersonales from '../../ModalEditarDatosPersonales'
import BloqueProteccionDatos from '../../BloqueProteccionDatos'
import BotonRestablecerContrasena from '../../BotonRestablecerContrasena'
import { formatoFecha } from '@/lib/formatoFecha'
import { useZonaClub } from '@/components/ProveedorZonaClub'

export type DatosFichaEntrenador = {
  entrenador: {
    id: string
    personaId: string
    nombre: string
    /** Nombre en tres partes (feature #144), para editarlo. */
    nombrePila: string
    primerApellido: string
    segundoApellido: string | null
    email: string | null
    username: string | null
    telefono: string | null
    dni: string | null
    email_contacto: string | null
    direccion: string | null
    activo: boolean
    ultimo_login_en: string | null
    incidencias: number
    /** Baja lógica (feature #585), `date` "AAAA-MM-DD". */
    fecha_baja: string | null
    /** Feature #646: la llave envía el enlace (true) o genera una contraseña temporal (false). */
    tieneEmailRecuperacion: boolean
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
  invitacionEnviadaEn: string | null
}

function iniciales(nombre: string) {
  return nombre.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase()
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
  const router = useRouter()
  const { entrenador, equipos, historial, invitacionEnviadaEn } = datos
  const [editando, setEditando] = useState(false)
  const estadoLabel = entrenador.fecha_baja ? 'De baja' : entrenador.activo ? 'Activo' : 'Inactivo'

  return (
    <div className="flex flex-col gap-6">
      <Link href="/admin/personas" className="flex w-fit items-center gap-1.5 font-body text-sm text-text-secondary hover:text-ink">
        <ArrowLeft size={16} aria-hidden="true" />
        Volver a la lista
      </Link>

      <PersonHeader
        iniciales={iniciales(entrenador.nombre)}
        estadoLabel={estadoLabel}
        activo={entrenador.activo}
        nombre={entrenador.nombre}
        subtitulo="Entrenador"
        telefono={entrenador.telefono}
        email={entrenador.email}
        direccion={entrenador.direccion}
        acciones={
          entrenador.activo && !entrenador.fecha_baja ? (
            <BotonRestablecerContrasena
              personaId={entrenador.personaId}
              nombre={entrenador.nombre}
              tieneEmailRecuperacion={entrenador.tieneEmailRecuperacion}
              enCabecera
            />
          ) : undefined
        }
        onEditar={() => setEditando(true)}
      />

      <InfoBlock icono={<User size={18} aria-hidden="true" />} titulo="Datos personales" columnas={2}>
        <InfoBlockCampo icono={<User size={16} aria-hidden="true" />} etiqueta="Nombre completo">
          {entrenador.nombre}
        </InfoBlockCampo>
        <InfoBlockCampo icono={<User size={16} aria-hidden="true" />} etiqueta="DNI">
          {entrenador.dni ?? '—'}
        </InfoBlockCampo>
        <InfoBlockCampo icono={<User size={16} aria-hidden="true" />} etiqueta="Teléfono">
          {entrenador.telefono ?? '—'}
        </InfoBlockCampo>
        <InfoBlockCampo icono={<User size={16} aria-hidden="true" />} etiqueta="Email de login">
          {entrenador.email ?? '—'}
        </InfoBlockCampo>
        {entrenador.username && (
          <InfoBlockCampo icono={<User size={16} aria-hidden="true" />} etiqueta="Nombre de usuario">
            {entrenador.username}
          </InfoBlockCampo>
        )}
        <InfoBlockCampo icono={<User size={16} aria-hidden="true" />} etiqueta="Email de contacto (opcional)">
          {entrenador.email_contacto ?? '—'}
        </InfoBlockCampo>
        <InfoBlockCampo icono={<User size={16} aria-hidden="true" />} etiqueta="Dirección">
          {entrenador.direccion ?? '—'}
        </InfoBlockCampo>
      </InfoBlock>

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

      <InfoBlock icono={<ShieldCheck size={18} aria-hidden="true" />} titulo="Administración" columnas={2}>
        <InfoBlockCampo icono={<ShieldCheck size={16} aria-hidden="true" />} etiqueta="Estado">
          <StatusBadge label={estadoLabel} tono={entrenador.activo ? 'exito' : 'neutral'} />
        </InfoBlockCampo>
        <InfoBlockCampo icono={<ShieldCheck size={16} aria-hidden="true" />} etiqueta="Invitación">
          {invitacionEnviadaEn ? `Enviada el ${formatoFecha(invitacionEnviadaEn, zona)}` : '—'}
        </InfoBlockCampo>
        <InfoBlockCampo icono={<ShieldCheck size={16} aria-hidden="true" />} etiqueta="Acceso a la aplicación">
          <StatusBadge label={entrenador.activo ? 'Sí' : 'No'} tono={entrenador.activo ? 'exito' : 'neutral'} />
        </InfoBlockCampo>
        <InfoBlockCampo icono={<ShieldCheck size={16} aria-hidden="true" />} etiqueta="Última actividad">
          {formatoFecha(entrenador.ultimo_login_en, zona)}
        </InfoBlockCampo>
      </InfoBlock>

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
            router.refresh()
          }}
        />
      )}
    </div>
  )
}
