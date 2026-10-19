'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { ArrowLeft, User, ShieldCheck, Trash2, Whistle } from 'lucide-react'
import PersonHeader from '@/components/ui/PersonHeader'
import InfoBlock, { InfoBlockCampo } from '@/components/ui/InfoBlock'
import EmptyState from '@/components/ui/EmptyState'
import StatusBadge from '@/components/ui/StatusBadge'
import ModalEditarDatosPersonales from '../../ModalEditarDatosPersonales'
import BloqueProteccionDatos from '../../BloqueProteccionDatos'
import BotonRestablecerContrasena from '../../BotonRestablecerContrasena'
import { formatoFecha } from '@/lib/formatoFecha'
import { ETIQUETA_NIVEL } from '@/lib/ligas/arbitrosLiga'
import type { AsignacionDeArbitro, EdicionAsignable } from '@/lib/ligas/arbitrosLigaDb'
import { quitarAsignacionArbitroLiga } from '@/app/admin/ligas/arbitrosActions'
import ModalAsignarArbitro from './ModalAsignarArbitro'

export type DatosFichaArbitro = {
  arbitro: {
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
    /** Baja lógica (feature #585), `date` "AAAA-MM-DD". */
    fecha_baja: string | null
    /** Feature #646: la llave envía el enlace (true) o genera una contraseña temporal (false). */
    tieneEmailRecuperacion: boolean
  }
  asignaciones: AsignacionDeArbitro[]
  /** Qué se puede asignar (ediciones de temporadas abiertas); vacío si quien mira no puede asignar. */
  ediciones: EdicionAsignable[]
  invitacionEnviadaEn: string | null
}

function iniciales(nombre: string) {
  return nombre.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase()
}

const FORMATO_PARTIDO = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })

function textoAsignacion(a: AsignacionDeArbitro): { titulo: string; detalle: string } {
  const competicion = `${a.ligaNombre} · ${a.temporadaNombre}`
  if (a.nivel === 'partido' && a.partido) {
    return {
      titulo: `${a.partido.local} - ${a.partido.visitante}`,
      detalle: `${competicion} · Jornada ${a.jornadaNumero} · ${FORMATO_PARTIDO.format(new Date(a.partido.fechaHora))}`,
    }
  }
  if (a.nivel === 'jornada') return { titulo: `Jornada ${a.jornadaNumero}`, detalle: competicion }
  return { titulo: ETIQUETA_NIVEL.edicion, detalle: competicion }
}

/**
 * Ficha de un árbitro (feature #875, épica #871): sus datos como la del
 * entrenador y, en lugar de equipos, las competiciones que arbitra (edición
 * completa, jornada o partidos), que `puedeAsignar` (`gestionarDeportivo`)
 * permite añadir y quitar. Una asignación de una temporada cerrada es de solo
 * consulta.
 */
export default function FichaArbitro({
  datos,
  puedeAsignar = false,
  puedeSuprimir = false,
}: {
  datos: DatosFichaArbitro
  puedeAsignar?: boolean
  puedeSuprimir?: boolean
}) {
  const router = useRouter()
  const { arbitro, asignaciones, ediciones, invitacionEnviadaEn } = datos
  const [editando, setEditando] = useState(false)
  const [asignando, setAsignando] = useState(false)
  const [procesandoId, setProcesandoId] = useState<string | null>(null)
  const [mensaje, setMensaje] = useState<{ ok: boolean; texto: string } | null>(null)
  const estadoLabel = arbitro.fecha_baja ? 'De baja' : arbitro.activo ? 'Activo' : 'Inactivo'

  async function quitar(id: string) {
    if (procesandoId) return
    setProcesandoId(id)
    setMensaje(null)
    try {
      const resultado = await quitarAsignacionArbitroLiga(id)
      if (resultado.ok) {
        setMensaje({ ok: true, texto: 'Asignación quitada.' })
        router.refresh()
      } else {
        setMensaje({ ok: false, texto: resultado.error })
      }
    } catch {
      setMensaje({ ok: false, texto: 'No se han podido guardar los cambios. Comprueba la conexión e inténtalo de nuevo.' })
    } finally {
      setProcesandoId(null)
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <Link href="/admin/personas" className="flex w-fit items-center gap-1.5 font-body text-sm text-text-secondary hover:text-ink">
        <ArrowLeft size={16} aria-hidden="true" />
        Volver a la lista
      </Link>

      <PersonHeader
        iniciales={iniciales(arbitro.nombre)}
        estadoLabel={estadoLabel}
        activo={arbitro.activo}
        nombre={arbitro.nombre}
        subtitulo="Árbitro"
        telefono={arbitro.telefono}
        email={arbitro.email}
        direccion={arbitro.direccion}
        acciones={
          arbitro.activo && !arbitro.fecha_baja ? (
            <BotonRestablecerContrasena
              personaId={arbitro.personaId}
              nombre={arbitro.nombre}
              tieneEmailRecuperacion={arbitro.tieneEmailRecuperacion}
              enCabecera
            />
          ) : undefined
        }
        onEditar={() => setEditando(true)}
      />

      <InfoBlock icono={<User size={18} aria-hidden="true" />} titulo="Datos personales" columnas={2}>
        <InfoBlockCampo icono={<User size={16} aria-hidden="true" />} etiqueta="Nombre completo">
          {arbitro.nombre}
        </InfoBlockCampo>
        <InfoBlockCampo icono={<User size={16} aria-hidden="true" />} etiqueta="DNI">
          {arbitro.dni ?? '—'}
        </InfoBlockCampo>
        <InfoBlockCampo icono={<User size={16} aria-hidden="true" />} etiqueta="Teléfono">
          {arbitro.telefono ?? '—'}
        </InfoBlockCampo>
        <InfoBlockCampo icono={<User size={16} aria-hidden="true" />} etiqueta="Email de login">
          {arbitro.email ?? '—'}
        </InfoBlockCampo>
        {arbitro.username && (
          <InfoBlockCampo icono={<User size={16} aria-hidden="true" />} etiqueta="Nombre de usuario">
            {arbitro.username}
          </InfoBlockCampo>
        )}
        <InfoBlockCampo icono={<User size={16} aria-hidden="true" />} etiqueta="Email de contacto (opcional)">
          {arbitro.email_contacto ?? '—'}
        </InfoBlockCampo>
        <InfoBlockCampo icono={<User size={16} aria-hidden="true" />} etiqueta="Dirección">
          {arbitro.direccion ?? '—'}
        </InfoBlockCampo>
      </InfoBlock>

      <InfoBlock
        icono={<Whistle size={18} aria-hidden="true" />}
        titulo="Competiciones que arbitra"
        columnas={1}
        accion={puedeAsignar ? { label: 'Asignar', onClick: () => setAsignando(true) } : undefined}
      >
        {mensaje && (
          <p role={mensaje.ok ? 'status' : 'alert'} className={`mb-2 font-body text-sm ${mensaje.ok ? 'text-success' : 'text-danger'}`}>
            {mensaje.texto}
          </p>
        )}
        {asignaciones.length === 0 ? (
          <EmptyState
            compacta
            icono={<Whistle size={32} className="text-club" />}
            titulo="Sin asignaciones"
            descripcion="Este árbitro no tiene ninguna liga, jornada ni partido asignado, así que todavía no ve partidos."
          />
        ) : (
          <ul className="flex flex-col divide-y divide-line">
            {asignaciones.map((a) => {
              const { titulo, detalle } = textoAsignacion(a)
              return (
                <li key={a.id} className="flex items-center justify-between gap-3 py-2">
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <p className="flex flex-wrap items-center gap-2 font-body text-sm font-medium text-ink">
                      {titulo}
                      <StatusBadge label={ETIQUETA_NIVEL[a.nivel]} tono="neutral" />
                      {a.cerrada && <StatusBadge label="Temporada cerrada" tono="neutral" />}
                    </p>
                    <p className="font-body text-xs text-text-secondary">{detalle}</p>
                  </div>
                  {puedeAsignar && !a.cerrada && (
                    <button
                      type="button"
                      onClick={() => quitar(a.id)}
                      disabled={procesandoId === a.id}
                      className="shrink-0 rounded-lg p-1.5 text-danger hover:bg-marfil disabled:opacity-50"
                      aria-label={`Quitar la asignación ${titulo}`}
                      title="Quitar asignación"
                    >
                      <Trash2 size={16} />
                    </button>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </InfoBlock>

      <InfoBlock icono={<ShieldCheck size={18} aria-hidden="true" />} titulo="Administración" columnas={2}>
        <InfoBlockCampo icono={<ShieldCheck size={16} aria-hidden="true" />} etiqueta="Estado">
          <StatusBadge label={estadoLabel} tono={arbitro.activo ? 'exito' : 'neutral'} />
        </InfoBlockCampo>
        <InfoBlockCampo icono={<ShieldCheck size={16} aria-hidden="true" />} etiqueta="Invitación">
          {invitacionEnviadaEn ? `Enviada el ${formatoFecha(invitacionEnviadaEn)}` : '—'}
        </InfoBlockCampo>
        <InfoBlockCampo icono={<ShieldCheck size={16} aria-hidden="true" />} etiqueta="Acceso a la aplicación">
          <StatusBadge label={arbitro.activo ? 'Sí' : 'No'} tono={arbitro.activo ? 'exito' : 'neutral'} />
        </InfoBlockCampo>
        <InfoBlockCampo icono={<ShieldCheck size={16} aria-hidden="true" />} etiqueta="Última actividad">
          {formatoFecha(arbitro.ultimo_login_en)}
        </InfoBlockCampo>
      </InfoBlock>

      <BloqueProteccionDatos
        personaId={arbitro.personaId}
        nombre={arbitro.nombre}
        fechaBaja={arbitro.fecha_baja}
        puedeSuprimir={puedeSuprimir}
      />

      {editando && (
        <ModalEditarDatosPersonales
          persona={{ ...arbitro, tieneCuenta: true }}
          onCerrar={() => setEditando(false)}
          onGuardado={() => {
            setEditando(false)
            router.refresh()
          }}
        />
      )}
      {asignando && (
        <ModalAsignarArbitro
          personaId={arbitro.personaId}
          ediciones={ediciones}
          onGuardado={(texto) => {
            setAsignando(false)
            setMensaje({ ok: true, texto })
            router.refresh()
          }}
          onCerrar={() => setAsignando(false)}
        />
      )}
    </div>
  )
}
