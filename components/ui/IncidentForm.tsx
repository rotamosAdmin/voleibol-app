'use client'

import { useState } from 'react'
import { Camera, MapPin, Send, TriangleAlert, User, X } from 'lucide-react'
import FormField from './FormField'
import PageHeader from './PageHeader'
import PrimaryButton from './PrimaryButton'
import VolleyballIcon from './VolleyballIcon'
import { FORMATOS_FOTO_ADMITIDOS, FORMATOS_FOTO_ETIQUETA, TAMANO_MAXIMO_ORIGINAL_FOTO_MB, motivoFotoNoValida } from '@/lib/formatoFotoIncidencia'
import { reducirFoto } from '@/lib/reducirImagen'

const TIPOS = [
  { valor: 'red', etiqueta: 'Red' },
  { valor: 'poste', etiqueta: 'Poste' },
  { valor: 'material', etiqueta: 'Material' },
  { valor: 'otra', etiqueta: 'Otra' },
]

export type ContextoEntrenamientoIncidencia = { equipo: string; lugar: string; entrenador: string }
export type PabellonIncidencia = { id: string; nombre: string; canchas: { id: string; nombre: string }[] }

type DatosEnvioIncidencia = {
  pabellonId: string | null
  canchaId: string | null
  tipo: string
  descripcion: string | null
  foto: File | null
  fotoErrorPrevio: string | null
}

type ResultadoEnvioIncidencia = { ok: true } | { ok: false; error: string }

type IncidentFormProps = {
  mode: 'training' | 'general'
  contexto?: ContextoEntrenamientoIncidencia
  pabellones?: PabellonIncidencia[]
  onSubmit: (datos: DatosEnvioIncidencia) => Promise<ResultadoEnvioIncidencia>
}

/**
 * Formulario canónico de incidencias — ver docs/DESIGN.md §20.8. Comparten
 * el mismo componente los dos flujos existentes (issue #225): `mode="training"`
 * (banda con equipo/pabellón/pista/entrenador, sin selector de pabellón) y
 * `mode="general"` (selector de pabellón obligatorio, sin banda de equipo).
 *
 * El icono `TriangleAlert` de la cabecera va en `text-club` (verde) aquí —
 * distinto del `text-info` (azul) que usa `ActionRow` como punto de entrada
 * desde la Sesión de entrenamiento (docs/DESIGN.md §16.1): el color depende
 * de la pantalla, no es un valor fijo del icono. El icono del botón de
 * envío también varía por mockup: `TriangleAlert` en el modo `training`,
 * `Send` en el modo `general` — ambos aprobados como criterio de aceptación
 * de la #225 pese a ser dos iconos distintos para la misma acción.
 */
export default function IncidentForm({ mode, contexto, pabellones = [], onSubmit }: IncidentFormProps) {
  const [pabellonId, setPabellonId] = useState('')
  const [canchaId, setCanchaId] = useState('')
  const [tipo, setTipo] = useState('')
  const [descripcion, setDescripcion] = useState('')

  const [foto, setFoto] = useState<File | null>(null)
  const [previsualizacion, setPrevisualizacion] = useState<string | null>(null)
  const [fotoInvalidaMotivo, setFotoInvalidaMotivo] = useState<string | null>(null)

  const [error, setError] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  const [reduciendo, setReduciendo] = useState(false)

  const canchasDelPabellon = pabellones.find((p) => p.id === pabellonId)?.canchas ?? []

  async function elegirFoto(archivo: File | null) {
    setFoto(null)
    setPrevisualizacion(null)
    setFotoInvalidaMotivo(null)

    if (!archivo) return

    const motivo = motivoFotoNoValida(archivo)
    if (motivo) {
      setFotoInvalidaMotivo(motivo)
      return
    }

    // Techdebt #906: la foto del móvil se reduce aquí (JPEG, 1600 px) para
    // que quepa en el envío; el servidor la recodifica sin EXIF.
    setReduciendo(true)
    const reducida = await reducirFoto(archivo)
    setReduciendo(false)
    if (!reducida.ok) {
      setFotoInvalidaMotivo(reducida.error)
      return
    }

    setFoto(reducida.foto)
    setPrevisualizacion(URL.createObjectURL(reducida.foto))
  }

  async function enviar(evento: React.FormEvent) {
    evento.preventDefault()

    if (!tipo) {
      setError('Selecciona el tipo de incidencia.')
      return
    }
    if (mode === 'general' && !pabellonId) {
      setError('Indica en qué pabellón ha pasado.')
      return
    }

    setEnviando(true)
    setError(null)

    const resultado = await onSubmit({
      pabellonId: mode === 'general' ? pabellonId : null,
      canchaId: mode === 'general' ? canchaId || null : null,
      tipo,
      descripcion: descripcion.trim() || null,
      foto: fotoInvalidaMotivo ? null : foto,
      fotoErrorPrevio: fotoInvalidaMotivo,
    })

    setEnviando(false)

    if (!resultado.ok) {
      setError(resultado.error)
    }
  }

  return (
    <form onSubmit={enviar} className="rounded-lg border border-line bg-surface p-6">
      <PageHeader
        titulo="Reportar incidencia"
        subtitulo={mode === 'training' ? 'Desde el entrenamiento de hoy' : undefined}
        icono={<TriangleAlert size={36} className="text-club" aria-hidden="true" />}
      />

      <div className="mt-5 flex flex-col gap-4">
        {mode === 'training' && contexto && (
          <div className="flex items-center gap-3 rounded-lg bg-club/10 px-4 py-3">
            <VolleyballIcon size={32} className="shrink-0 text-club" />
            <div className="min-w-0">
              <p className="truncate font-display text-sm font-bold uppercase text-ink">{contexto.equipo}</p>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-4 gap-y-0.5 font-body text-xs text-text-secondary">
                <span className="flex items-center gap-1">
                  <MapPin size={14} strokeWidth={2.5} className="shrink-0 text-ink" aria-hidden="true" />
                  {contexto.lugar}
                </span>
                <span className="flex items-center gap-1">
                  <User size={14} strokeWidth={2.5} className="shrink-0 text-ink" aria-hidden="true" />
                  Entrenador: {contexto.entrenador}
                </span>
              </div>
            </div>
          </div>
        )}

        {mode === 'general' && (
          <FormField label="Pabellón" htmlFor="pabellon">
            <select
              id="pabellon"
              value={pabellonId}
              onChange={(e) => { setPabellonId(e.target.value); setCanchaId('') }}
              className="h-11 rounded-lg border border-line px-3 text-sm font-body focus:border-club focus:outline-none"
            >
              <option value="">Selecciona…</option>
              {pabellones.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
            </select>
          </FormField>
        )}

        {mode === 'general' && canchasDelPabellon.length > 1 && (
          <FormField label="Cancha (opcional)" htmlFor="cancha">
            <select
              id="cancha"
              value={canchaId}
              onChange={(e) => setCanchaId(e.target.value)}
              className="h-11 rounded-lg border border-line px-3 text-sm font-body focus:border-club focus:outline-none"
            >
              <option value="">Toda la instalación</option>
              {canchasDelPabellon.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
            </select>
          </FormField>
        )}

        <FormField label="Tipo de incidencia" htmlFor="tipos-incidencia">
          <div id="tipos-incidencia" role="group" aria-label="Tipo de incidencia" className="grid grid-cols-2 gap-2">
            {TIPOS.map((t) => (
              <button
                key={t.valor}
                type="button"
                onClick={() => setTipo(t.valor)}
                className={`rounded-lg border px-3 py-2.5 text-left text-sm font-body transition-colors ${
                  tipo === t.valor ? 'border-club bg-club/10 text-club font-medium' : 'border-line text-ink hover:bg-marfil'
                }`}
              >
                {t.etiqueta}
              </button>
            ))}
          </div>
        </FormField>

        <FormField label="Descripción" htmlFor="descripcion">
          <textarea
            id="descripcion"
            value={descripcion}
            onChange={(e) => setDescripcion(e.target.value)}
            rows={3}
            placeholder="Cuéntanos qué ha pasado…"
            className="rounded-lg border border-line px-3 py-2 text-sm font-body focus:border-club focus:outline-none"
          />
        </FormField>

        <FormField
          label="Foto (opcional)"
          htmlFor="foto"
          helper={fotoInvalidaMotivo ?? `Formatos admitidos: ${FORMATOS_FOTO_ETIQUETA} · Tamaño máximo: ${TAMANO_MAXIMO_ORIGINAL_FOTO_MB} MB`}
        >
          {previsualizacion ? (
            <div className="relative inline-block">
              {/* eslint-disable-next-line @next/next/no-img-element -- vista previa local (blob) de la foto antes de enviarla */}
              <img src={previsualizacion} alt="Previsualización de la foto de la incidencia" className="h-28 rounded-lg border border-line" />
              <button
                type="button"
                onClick={() => void elegirFoto(null)}
                className="absolute -right-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full bg-ink text-white"
                aria-label="Quitar foto"
              >
                <X size={14} aria-hidden="true" />
              </button>
            </div>
          ) : (
            <label
              htmlFor="foto"
              className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-line px-3 py-3 text-sm font-body text-text-secondary transition-colors hover:bg-marfil"
            >
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded bg-ink text-white">
                <Camera size={14} aria-hidden="true" />
              </span>
              {reduciendo ? 'Preparando la foto…' : 'Añadir foto'}
              <input
                id="foto"
                type="file"
                accept={FORMATOS_FOTO_ADMITIDOS.join(',')}
                capture="environment"
                disabled={reduciendo}
                onChange={(e) => void elegirFoto(e.target.files?.[0] ?? null)}
                className="hidden"
              />
            </label>
          )}
        </FormField>

        {error && <p className="font-body text-sm text-danger">{error}</p>}

        <PrimaryButton type="submit" disabled={enviando || reduciendo} className="w-full">
          <span className="inline-flex items-center justify-center gap-2">
            {mode === 'training' ? (
              <TriangleAlert size={18} aria-hidden="true" />
            ) : (
              <Send size={18} aria-hidden="true" />
            )}
            {enviando ? 'Enviando…' : 'Enviar incidencia'}
          </span>
        </PrimaryButton>
      </div>
    </form>
  )
}
