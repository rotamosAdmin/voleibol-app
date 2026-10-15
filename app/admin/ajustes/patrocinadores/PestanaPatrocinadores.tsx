'use client'

import { useState } from 'react'
import { Globe, Handshake, Mail, MapPin, Pencil, Phone, Plus, User } from 'lucide-react'
import EmptyState from '@/components/ui/EmptyState'
import Interruptor from '@/components/ui/Interruptor'
import PrimaryButton from '@/components/ui/PrimaryButton'
import { webVisible } from '@/lib/identidadClub'
import type { Patrocinador } from '@/lib/patrocinadores'
import { cambiarActivoPatrocinador, eliminarPatrocinador, moverPatrocinador, type ResultadoPatrocinadores } from './actions'
import MenuPatrocinador from './MenuPatrocinador'
import ModalPatrocinador from './ModalPatrocinador'

const ERROR_CONEXION = 'No se han podido guardar los cambios. Comprueba la conexión e inténtalo de nuevo.'

type Mensaje = { ok: boolean; texto: string }

/**
 * Ajustes › Patrocinadores (feature #812 · mockup
 * `public/Mocks/ads/Ajustes_Patrocinadores_Desktop.png`): cabecera con
 * «Añadir patrocinador» y una fila por patrocinador en su orden — logotipo,
 * nombre, descripción y datos de contacto; a la derecha «Activo», el lápiz
 * (`ModalPatrocinador`) y `⋮` (`MenuPatrocinador`: subir, bajar, eliminar).
 * Cada acción se guarda al momento y la lista se sustituye por la que
 * devuelve el servidor.
 */
export default function PestanaPatrocinadores({ patrocinadores: iniciales }: { patrocinadores: Patrocinador[] }) {
  const [patrocinadores, setPatrocinadores] = useState(iniciales)
  // `undefined`: modal cerrado; `null`: alta.
  const [editando, setEditando] = useState<Patrocinador | null | undefined>(undefined)
  const [ocupado, setOcupado] = useState<string | null>(null)
  const [mensaje, setMensaje] = useState<Mensaje | null>(null)

  async function ejecutar(id: string, accion: () => Promise<ResultadoPatrocinadores>, exito: string): Promise<string | null> {
    setOcupado(id)
    setMensaje(null)
    try {
      const respuesta = await accion()
      if (respuesta.ok) {
        setPatrocinadores(respuesta.patrocinadores)
        setMensaje({ ok: true, texto: exito })
        return null
      }
      setMensaje({ ok: false, texto: respuesta.error })
      return respuesta.error
    } catch {
      setMensaje({ ok: false, texto: ERROR_CONEXION })
      return ERROR_CONEXION
    } finally {
      setOcupado(null)
    }
  }

  function abrirAlta() {
    setMensaje(null)
    setEditando(null)
  }

  return (
    <section className="rounded-lg border border-line bg-surface p-4 md:p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="font-display text-xl font-bold uppercase tracking-wide text-ink">Patrocinadores</h2>
          <p className="mt-1 text-sm font-body text-text-secondary">
            Gestiona los patrocinadores del club. Se mostrarán en la página de inicio de sesión y en la aplicación.
          </p>
        </div>
        <PrimaryButton type="button" onClick={abrirAlta} className="inline-flex shrink-0 items-center justify-center gap-2 text-sm">
          <Plus size={16} aria-hidden="true" />
          Añadir patrocinador
        </PrimaryButton>
      </div>

      {mensaje && (
        <p
          role={mensaje.ok ? 'status' : 'alert'}
          className={`mt-4 text-sm font-body ${mensaje.ok ? 'text-success' : 'text-danger'}`}
        >
          {mensaje.texto}
        </p>
      )}

      <div className="mt-4">
        {patrocinadores.length === 0 ? (
          <EmptyState
            icono={<Handshake size={48} strokeWidth={1.75} className="text-club" />}
            titulo="Sin patrocinadores"
            descripcion="Añade los patrocinadores del club para mostrarlos en la página de inicio de sesión y en la aplicación."
            primario={{ label: 'Añadir patrocinador', icono: <Plus size={16} aria-hidden="true" />, onClick: abrirAlta }}
          />
        ) : (
          <ul className="divide-y divide-line rounded-lg border border-line">
            {patrocinadores.map((patrocinador, indice) => (
              <FilaPatrocinador
                key={patrocinador.id}
                patrocinador={patrocinador}
                ocupado={ocupado !== null}
                esPrimero={indice === 0}
                esUltimo={indice === patrocinadores.length - 1}
                onEditar={() => {
                  setMensaje(null)
                  setEditando(patrocinador)
                }}
                onCambiarActivo={(activo) =>
                  ejecutar(
                    patrocinador.id,
                    () => cambiarActivoPatrocinador(patrocinador.id, activo),
                    activo ? `${patrocinador.nombre} activado.` : `${patrocinador.nombre} desactivado.`
                  )
                }
                onMover={(direccion) =>
                  ejecutar(patrocinador.id, () => moverPatrocinador(patrocinador.id, direccion), 'Orden actualizado.')
                }
                onEliminar={() =>
                  ejecutar(patrocinador.id, () => eliminarPatrocinador(patrocinador.id), `${patrocinador.nombre} eliminado.`)
                }
              />
            ))}
          </ul>
        )}
      </div>

      {editando !== undefined && (
        <ModalPatrocinador
          patrocinador={editando}
          onCerrar={() => setEditando(undefined)}
          onGuardado={(lista, texto) => {
            setPatrocinadores(lista)
            setMensaje({ ok: true, texto })
            setEditando(undefined)
          }}
        />
      )}
    </section>
  )
}

type FilaPatrocinadorProps = {
  patrocinador: Patrocinador
  ocupado: boolean
  esPrimero: boolean
  esUltimo: boolean
  onEditar: () => void
  onCambiarActivo: (activo: boolean) => void
  onMover: (direccion: 'subir' | 'bajar') => void
  onEliminar: () => Promise<string | null>
}

function FilaPatrocinador({
  patrocinador,
  ocupado,
  esPrimero,
  esUltimo,
  onEditar,
  onCambiarActivo,
  onMover,
  onEliminar,
}: FilaPatrocinadorProps) {
  const { nombre, descripcion, direccion, personaContacto, telefono, email, web, logoUrl, activo } = patrocinador
  // Orden de las líneas del mockup (dirección, teléfono, email, web); la
  // persona de contacto (que pide la issue y el mockup no tiene) antes del teléfono.
  const lineas = [
    direccion && { Icono: MapPin, texto: direccion, etiqueta: 'Dirección' },
    personaContacto && { Icono: User, texto: personaContacto, etiqueta: 'Persona de contacto' },
    telefono && { Icono: Phone, texto: telefono, etiqueta: 'Teléfono' },
    email && { Icono: Mail, texto: email, etiqueta: 'Email' },
    { Icono: Globe, texto: webVisible(web), etiqueta: 'Web' },
  ].filter(Boolean) as { Icono: typeof MapPin; texto: string; etiqueta: string }[]

  return (
    <li className="flex flex-col gap-4 p-4 sm:flex-row sm:items-start">
      <div className="flex h-24 w-full shrink-0 items-center justify-center sm:w-36">
        {/* eslint-disable-next-line @next/next/no-img-element -- logotipo guardado en Storage */}
        <img src={logoUrl} alt={`Logotipo de ${nombre}`} className="max-h-full max-w-full object-contain" />
      </div>

      <div className="min-w-0 flex-1">
        <p className="font-body text-base font-semibold text-ink">{nombre}</p>
        {descripcion && <p className="mt-0.5 text-sm font-body text-text-secondary">{descripcion}</p>}
        <ul className="mt-2 flex flex-col gap-1">
          {lineas.map(({ Icono, texto, etiqueta }) => (
            <li key={etiqueta} className="flex items-center gap-2 text-sm font-body text-text-secondary">
              <Icono size={14} strokeWidth={1.75} className="shrink-0" aria-label={etiqueta} />
              <span className="min-w-0 break-words">{texto}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="flex shrink-0 items-center gap-6">
        <Interruptor activo={activo} etiqueta={activo ? 'Activo' : 'Inactivo'}
          nombreAccesible={`Activo: ${nombre}`}
          disabled={ocupado} onCambiar={onCambiarActivo} />
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label={`Editar ${nombre}`}
            disabled={ocupado}
            onClick={onEditar}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-surface text-club hover:bg-marfil disabled:opacity-50"
          >
            <Pencil size={16} aria-hidden="true" />
          </button>
          <MenuPatrocinador
            nombre={nombre}
            esPrimero={esPrimero}
            esUltimo={esUltimo}
            ocupado={ocupado}
            onMover={onMover}
            onEliminar={onEliminar}
          />
        </div>
      </div>
    </li>
  )
}
