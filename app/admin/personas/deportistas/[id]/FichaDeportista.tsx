'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { ArrowLeft, User, ShieldCheck, ChevronRight, Home, BarChart3 } from 'lucide-react'
import PersonHeader from '@/components/ui/PersonHeader'
import InfoBlock, { InfoBlockCampo } from '@/components/ui/InfoBlock'
import EmptyState from '@/components/ui/EmptyState'
import StatusBadge from '@/components/ui/StatusBadge'
import SegmentTabs from '@/components/ui/SegmentTabs'
import DataTable, { type DataTableColumna } from '@/components/ui/DataTable'
import VolleyballIcon from '@/components/ui/VolleyballIcon'
import ModalEditarDatosPersonales from '../../ModalEditarDatosPersonales'
import { formatoFecha } from '@/lib/formatoFecha'
import { CATEGORIAS, etiquetaDe } from '@/lib/clasificacionEquipos'
import { POSICIONES } from '@/lib/posicionesDeportista'

export type DatosFichaDeportista = {
  deportista: {
    id: string
    nombre: string
    email: string | null
    username: string | null
    telefono: string | null
    dni: string | null
    email_contacto: string | null
    direccion: string | null
    foto_url: string | null
    fecha_nacimiento: string | null
    activo: boolean
    ultimo_login_en: string | null
  }
  equipoActual: {
    id: string
    nombre: string
    categoria: string | null
    temporadaId: string
    temporadaNombre: string
    dorsal: number | null
    posiciones: { posicion: string; esPrincipal: boolean }[]
  } | null
  equiposActivos: { id: string; nombre: string; temporadaId: string }[]
  historial: {
    id: string
    equipoNombre: string
    categoria: string | null
    temporadaNombre: string
    dorsal: number | null
  }[]
  tutores: { nombre: string; telefono: string | null; email: string | null }[]
  hermanos: { id: string | null; nombre: string }[]
  invitacionEnviadaEn: string | null
}

type Pestana = 'informacion' | 'equipos' | 'historial' | 'familia'

function iniciales(nombre: string) {
  return nombre.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase()
}

function etiquetaPosicion(valor: string): string {
  return etiquetaDe(POSICIONES, valor)
}

function combinarPosiciones(posiciones: { posicion: string; esPrincipal: boolean }[]): string | null {
  if (posiciones.length === 0) return null
  const principal = posiciones.find((p) => p.esPrincipal)
  const otras = posiciones.filter((p) => !p.esPrincipal)
  const partes = [principal ? etiquetaPosicion(principal.posicion) : null, ...otras.map((p) => etiquetaPosicion(p.posicion))].filter(
    (p): p is string => !!p
  )
  return partes.join(' · ')
}

function formatoFechaNacimiento(fechaISO: string | null): string {
  if (!fechaISO) return '—'
  const fecha = new Date(fechaISO)
  const fechaTexto = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit', year: 'numeric' }).format(
    fecha
  )
  const hoy = new Date()
  let edad = hoy.getFullYear() - fecha.getFullYear()
  const cumpleEsteAnio = new Date(hoy.getFullYear(), fecha.getMonth(), fecha.getDate())
  if (hoy < cumpleEsteAnio) edad--
  return `${fechaTexto} (${edad} años)`
}

export default function FichaDeportista({ datos }: { datos: DatosFichaDeportista }) {
  const router = useRouter()
  const { deportista, equipoActual, equiposActivos, historial, tutores, hermanos, invitacionEnviadaEn } = datos
  const [editando, setEditando] = useState(false)
  const [pestana, setPestana] = useState<Pestana>('informacion')

  const posicionActual = equipoActual ? combinarPosiciones(equipoActual.posiciones) : null
  const fechaNacimientoTexto = deportista.fecha_nacimiento ? formatoFechaNacimiento(deportista.fecha_nacimiento) : null

  const columnasHistorial: DataTableColumna<DatosFichaDeportista['historial'][number]>[] = [
    { id: 'temporada', etiqueta: 'Temporada', render: (h) => h.temporadaNombre },
    { id: 'equipo', etiqueta: 'Equipo', render: (h) => h.equipoNombre },
    { id: 'categoria', etiqueta: 'Categoría', render: (h) => etiquetaDe(CATEGORIAS, h.categoria) },
    { id: 'dorsal', etiqueta: 'Dorsal', render: (h) => h.dorsal ?? '—' },
  ]

  return (
    <div className="flex flex-col gap-6">
      <Link href="/admin/personas" className="flex w-fit items-center gap-1.5 font-body text-sm text-text-secondary hover:text-ink">
        <ArrowLeft size={16} aria-hidden="true" />
        Volver a la lista
      </Link>

      <PersonHeader
        foto={deportista.foto_url}
        iniciales={iniciales(deportista.nombre)}
        estadoLabel={deportista.activo ? 'Activo' : 'Inactivo'}
        activo={deportista.activo}
        nombre={deportista.nombre}
        subtitulo="Deportista"
        telefono={deportista.telefono}
        email={deportista.email}
        direccion={deportista.direccion}
        equipoNombre={equipoActual?.nombre}
        equipoHref={equipoActual ? `/admin/temporadas/${equipoActual.temporadaId}/equipos/${equipoActual.id}` : undefined}
        fechaNacimiento={fechaNacimientoTexto}
        dni={deportista.dni}
        dorsal={equipoActual?.dorsal ?? null}
        posicion={posicionActual}
        onEditar={() => setEditando(true)}
      />

      <SegmentTabs
        activa={pestana}
        onCambiar={(id) => setPestana(id as Pestana)}
        opciones={[
          { id: 'informacion', etiqueta: 'Información', icono: <User size={18} /> },
          { id: 'equipos', etiqueta: 'Equipos', icono: <VolleyballIcon size={18} /> },
          { id: 'historial', etiqueta: 'Historial', icono: <BarChart3 size={18} /> },
          { id: 'familia', etiqueta: 'Familia', icono: <Home size={18} /> },
        ]}
      />

      {pestana === 'informacion' && (
        <div className="flex flex-col gap-6">
          <InfoBlock icono={<User size={18} aria-hidden="true" />} titulo="Datos personales" columnas={2}>
            <InfoBlockCampo icono={<User size={16} aria-hidden="true" />} etiqueta="Nombre completo">
              {deportista.nombre}
            </InfoBlockCampo>
            <InfoBlockCampo icono={<User size={16} aria-hidden="true" />} etiqueta="DNI">
              {deportista.dni ?? '—'}
            </InfoBlockCampo>
            <InfoBlockCampo icono={<User size={16} aria-hidden="true" />} etiqueta="Fecha de nacimiento">
              {formatoFechaNacimiento(deportista.fecha_nacimiento)}
            </InfoBlockCampo>
            <InfoBlockCampo icono={<User size={16} aria-hidden="true" />} etiqueta="Teléfono">
              {deportista.telefono ?? '—'}
            </InfoBlockCampo>
            <InfoBlockCampo icono={<User size={16} aria-hidden="true" />} etiqueta="Email">
              {deportista.email ?? '—'}
            </InfoBlockCampo>
            {deportista.username && (
              <InfoBlockCampo icono={<User size={16} aria-hidden="true" />} etiqueta="Nombre de usuario">
                {deportista.username}
              </InfoBlockCampo>
            )}
            <InfoBlockCampo icono={<User size={16} aria-hidden="true" />} etiqueta="Dirección">
              {deportista.direccion ?? '—'}
            </InfoBlockCampo>
          </InfoBlock>

          <InfoBlock icono={<VolleyballIcon size={18} />} titulo="Información deportiva" columnas={2}>
            {equipoActual ? (
              <>
                <InfoBlockCampo icono={<VolleyballIcon size={16} />} etiqueta="Equipo actual">
                  <Link href={`/admin/temporadas/${equipoActual.temporadaId}/equipos/${equipoActual.id}`} className="text-info hover:underline">
                    {equipoActual.nombre}
                  </Link>
                </InfoBlockCampo>
                <InfoBlockCampo icono={<VolleyballIcon size={16} />} etiqueta="Categoría">
                  {etiquetaDe(CATEGORIAS, equipoActual.categoria)}
                </InfoBlockCampo>
                <InfoBlockCampo icono={<VolleyballIcon size={16} />} etiqueta="Temporada">
                  {equipoActual.temporadaNombre}
                </InfoBlockCampo>
                <InfoBlockCampo icono={<VolleyballIcon size={16} />} etiqueta="Posición">
                  {posicionActual ?? '—'}
                </InfoBlockCampo>
                <InfoBlockCampo icono={<VolleyballIcon size={16} />} etiqueta="Dorsal">
                  {equipoActual.dorsal ?? '—'}
                </InfoBlockCampo>
              </>
            ) : (
              <div className="md:col-span-2">
                <EmptyState
                  compacta
                  icono={<VolleyballIcon size={32} className="text-club" />}
                  titulo="Sin equipo asignado"
                  descripcion="Este deportista no tiene alta activa en ningún equipo."
                />
              </div>
            )}
          </InfoBlock>

          <InfoBlock
            icono={<BarChart3 size={18} aria-hidden="true" />}
            titulo="Historial deportivo"
            accion={historial.length > 0 ? { label: 'Ver todo', onClick: () => setPestana('historial') } : undefined}
          >
            {historial.length === 0 ? (
              <EmptyState
                compacta
                icono={<BarChart3 size={32} className="text-club" />}
                titulo="Sin historial deportivo"
                descripcion="Este deportista todavía no ha tenido alta en ningún equipo."
              />
            ) : (
              <div className="flex flex-col divide-y divide-line">
                {historial.slice(0, 3).map((h) => (
                  <div key={h.id} className="flex items-center justify-between gap-2 py-2 font-body text-sm">
                    <span className="text-ink">
                      {h.temporadaNombre} · {h.equipoNombre}
                    </span>
                    <span className="text-text-secondary">{etiquetaDe(CATEGORIAS, h.categoria)}</span>
                  </div>
                ))}
              </div>
            )}
          </InfoBlock>

          <InfoBlock icono={<Home size={18} aria-hidden="true" />} titulo="Relación familiar">
            <BloqueFamilia tutores={tutores} hermanos={hermanos} />
          </InfoBlock>

          <InfoBlock icono={<ShieldCheck size={18} aria-hidden="true" />} titulo="Administración" columnas={2}>
            <InfoBlockCampo icono={<ShieldCheck size={16} aria-hidden="true" />} etiqueta="Estado">
              <StatusBadge label={deportista.activo ? 'Activo' : 'Inactivo'} tono={deportista.activo ? 'exito' : 'neutral'} />
            </InfoBlockCampo>
            <InfoBlockCampo icono={<ShieldCheck size={16} aria-hidden="true" />} etiqueta="Invitación">
              {invitacionEnviadaEn ? `Enviada el ${formatoFecha(invitacionEnviadaEn)}` : '—'}
            </InfoBlockCampo>
            <InfoBlockCampo icono={<ShieldCheck size={16} aria-hidden="true" />} etiqueta="Acceso a la aplicación">
              <StatusBadge label={deportista.activo ? 'Sí' : 'No'} tono={deportista.activo ? 'exito' : 'neutral'} />
            </InfoBlockCampo>
          </InfoBlock>
        </div>
      )}

      {pestana === 'equipos' && (
        <InfoBlock icono={<VolleyballIcon size={18} />} titulo="Equipos con alta activa">
          {equiposActivos.length === 0 ? (
            <EmptyState
              compacta
              icono={<VolleyballIcon size={32} className="text-club" />}
              titulo="Sin equipos asignados"
              descripcion="Este deportista no tiene alta activa en ningún equipo."
            />
          ) : (
            <div className="flex flex-col gap-2">
              {equiposActivos.map((equipo) => (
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
              ))}
            </div>
          )}
        </InfoBlock>
      )}

      {pestana === 'historial' && (
        <DataTable
          columnas={columnasHistorial}
          filas={historial}
          claveFila={(h) => h.id}
          estadoVacio={<p className="text-sm font-body text-text-secondary">Este deportista todavía no ha tenido alta en ningún equipo.</p>}
        />
      )}

      {pestana === 'familia' && (
        <InfoBlock icono={<Home size={18} aria-hidden="true" />} titulo="Familia">
          <BloqueFamilia tutores={tutores} hermanos={hermanos} />
        </InfoBlock>
      )}

      {editando && (
        <ModalEditarDatosPersonales
          persona={deportista}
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

function BloqueFamilia({
  tutores,
  hermanos,
}: {
  tutores: DatosFichaDeportista['tutores']
  hermanos: DatosFichaDeportista['hermanos']
}) {
  if (tutores.length === 0 && hermanos.length === 0) {
    return (
      <EmptyState
        compacta
        icono={<Home size={32} className="text-club" />}
        titulo="Sin familia vinculada"
        descripcion="Este deportista no tiene ninguna cuenta familiar vinculada todavía."
      />
    )
  }

  return (
    <div className="flex flex-col gap-4">
      {tutores.length > 0 && (
        <div>
          <p className="mb-2 font-body text-xs font-semibold uppercase tracking-wide text-text-secondary">Tutores</p>
          <div className="flex flex-col divide-y divide-line">
            {tutores.map((tutor) => (
              <div key={tutor.nombre} className="flex flex-wrap items-center justify-between gap-2 py-2 font-body text-sm">
                <span className="font-medium text-ink">{tutor.nombre}</span>
                <span className="flex flex-wrap gap-3 text-text-secondary">
                  {tutor.telefono && <span>{tutor.telefono}</span>}
                  {tutor.email && <span>{tutor.email}</span>}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {hermanos.length > 0 && (
        <div>
          <p className="mb-2 font-body text-xs font-semibold uppercase tracking-wide text-text-secondary">Hermanos / Familiares</p>
          <div className="flex flex-col divide-y divide-line">
            {hermanos.map((hermano) =>
              hermano.id ? (
                <Link
                  key={hermano.id}
                  href={`/admin/personas/deportistas/${hermano.id}`}
                  className="flex items-center justify-between gap-2 py-2 font-body text-sm text-info hover:underline"
                >
                  {hermano.nombre}
                  <ChevronRight size={16} className="shrink-0" aria-hidden="true" />
                </Link>
              ) : (
                <p key={hermano.nombre} className="py-2 font-body text-sm text-ink">
                  {hermano.nombre}
                </p>
              )
            )}
          </div>
        </div>
      )}
    </div>
  )
}
