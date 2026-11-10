import Link from 'next/link'
import { User, ShieldCheck, Home, BarChart3 } from 'lucide-react'
import InfoBlock, { InfoBlockCampo } from '@/components/ui/InfoBlock'
import EmptyState from '@/components/ui/EmptyState'
import SecondaryButton from '@/components/ui/SecondaryButton'
import StatusBadge from '@/components/ui/StatusBadge'
import VolleyballIcon from '@/components/ui/VolleyballIcon'
import BloqueProteccionDatos from '../../BloqueProteccionDatos'
import { formatoFecha } from '@/lib/formatoFecha'
import { EDAD_MINIMA_CUENTA_PROPIA } from '@/lib/fechaNacimiento'
import { CATEGORIAS, etiquetaDe } from '@/lib/clasificacionEquipos'
import { useZonaClub } from '@/components/ProveedorZonaClub'
import BloqueFamilia from '../../BloqueFamilia'
import { formatoFechaNacimiento, type DatosFichaDeportista } from './modeloFichaDeportista'

type Props = {
  datos: DatosFichaDeportista
  hoy: string
  estado: { label: string; tono: 'exito' | 'neutral' }
  tieneCuenta: boolean
  admiteCuenta: boolean
  posicionActual: string | null
  enlazarEquipos: boolean
  puedeSuprimir: boolean
  puedeGestionarEquipo: boolean
  botonAsignar: { label: string; onClick: () => void } | undefined
  onEquipo: (modal: 'dorsal' | 'cambiar' | 'quitar') => void
  onVerHistorial: () => void
  onCrearCuenta: () => void
}

/** Pestaña «Información»: datos personales, deportivos, historial reciente, familia, administración y protección de datos. */
export default function PestanaInformacionDeportista({
  datos,
  hoy,
  estado,
  tieneCuenta,
  admiteCuenta,
  posicionActual,
  enlazarEquipos,
  puedeSuprimir,
  puedeGestionarEquipo,
  botonAsignar,
  onEquipo,
  onVerHistorial,
  onCrearCuenta,
}: Props) {
  const zona = useZonaClub()
  const { deportista, equipoActual, equiposTemporadaActiva, historial, tutores, hermanos, familiasTutoradas, invitacionEnviadaEn } = datos

  return (
    <div className="flex flex-col gap-6">
      <InfoBlock icono={<User size={18} aria-hidden="true" />} titulo="Datos personales" columnas={2}>
        <InfoBlockCampo icono={<User size={16} aria-hidden="true" />} etiqueta="Nombre completo">
          {deportista.nombre}
        </InfoBlockCampo>
        <InfoBlockCampo icono={<User size={16} aria-hidden="true" />} etiqueta="DNI">
          {deportista.dni ?? '—'}
        </InfoBlockCampo>
        <InfoBlockCampo icono={<User size={16} aria-hidden="true" />} etiqueta="Fecha de nacimiento">
          {deportista.mayor_de_14_sin_fecha
            ? `Sin fecha (ha cumplido ${EDAD_MINIMA_CUENTA_PROPIA} años)`
            : formatoFechaNacimiento(deportista.fecha_nacimiento, deportista.fecha_nacimiento_solo_anio, hoy)}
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
              {enlazarEquipos ? (
                <Link href={`/admin/temporadas/${equipoActual.temporadaId}/equipos/${equipoActual.id}`} className="text-info hover:underline">
                  {equipoActual.nombre}
                </Link>
              ) : (
                equipoActual.nombre
              )}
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
            {puedeGestionarEquipo && (
              <div className="flex flex-wrap gap-2 md:col-span-2">
                <SecondaryButton type="button" onClick={() => onEquipo('dorsal')} className="h-auto px-3 py-1.5 text-xs">
                  Editar dorsal y posiciones
                </SecondaryButton>
                {equiposTemporadaActiva.some((e) => e.id !== equipoActual.id) && (
                  <SecondaryButton type="button" onClick={() => onEquipo('cambiar')} className="h-auto px-3 py-1.5 text-xs">
                    Cambiar equipo
                  </SecondaryButton>
                )}
                <SecondaryButton type="button" onClick={() => onEquipo('quitar')} className="h-auto px-3 py-1.5 text-xs">
                  Quitar equipo
                </SecondaryButton>
              </div>
            )}
          </>
        ) : (
          <div className="md:col-span-2">
            <EmptyState
              compacta
              icono={<VolleyballIcon size={32} className="text-club" />}
              titulo="Sin equipo asignado"
              descripcion="Este deportista no tiene equipo en la temporada activa."
              primario={botonAsignar}
            />
          </div>
        )}
      </InfoBlock>

      <InfoBlock
        icono={<BarChart3 size={18} aria-hidden="true" />}
        titulo="Historial deportivo"
        accion={historial.length > 0 ? { label: 'Ver todo', onClick: onVerHistorial } : undefined}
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
        <BloqueFamilia tutores={tutores} hermanos={hermanos} familiasTutoradas={familiasTutoradas} />
      </InfoBlock>

      <InfoBlock
        icono={<ShieldCheck size={18} aria-hidden="true" />}
        titulo="Administración"
        columnas={2}
        accion={!tieneCuenta && admiteCuenta ? { label: 'Crear cuenta', onClick: onCrearCuenta } : undefined}
      >
        <InfoBlockCampo icono={<ShieldCheck size={16} aria-hidden="true" />} etiqueta="Estado">
          <StatusBadge label={estado.label} tono={estado.tono} />
        </InfoBlockCampo>
        {tieneCuenta ? (
          <InfoBlockCampo icono={<ShieldCheck size={16} aria-hidden="true" />} etiqueta="Invitación">
            {invitacionEnviadaEn ? `Enviada el ${formatoFecha(invitacionEnviadaEn, zona)}` : '—'}
          </InfoBlockCampo>
        ) : (
          <InfoBlockCampo icono={<ShieldCheck size={16} aria-hidden="true" />} etiqueta="Cuenta">
            {admiteCuenta
              ? 'Puede tener cuenta propia.'
              : deportista.fecha_nacimiento
                ? `Menor de ${EDAD_MINIMA_CUENTA_PROPIA} años: no puede tener cuenta propia.`
                : `Sin fecha de nacimiento: añádela o marca que ha cumplido ${EDAD_MINIMA_CUENTA_PROPIA} años para poder crearle cuenta.`}
          </InfoBlockCampo>
        )}
        <InfoBlockCampo icono={<ShieldCheck size={16} aria-hidden="true" />} etiqueta="Acceso a la aplicación">
          <StatusBadge label={tieneCuenta && deportista.activo ? 'Sí' : 'No'} tono={tieneCuenta && deportista.activo ? 'exito' : 'neutral'} />
        </InfoBlockCampo>
      </InfoBlock>

      <BloqueProteccionDatos personaId={deportista.id} nombre={deportista.nombre} fechaBaja={deportista.fecha_baja} puedeSuprimir={puedeSuprimir} />
    </div>
  )
}
