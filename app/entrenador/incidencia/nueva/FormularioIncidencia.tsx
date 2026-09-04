'use client'

import { useEffect, useState } from 'react'
import { useSearchParams, useRouter } from 'next/navigation'
import { crearClienteSupabase } from '@/lib/supabaseClient'
import { ordenarPabellonesConCanchas } from '@/lib/ordenarCanchas'

const TIPOS = [
  { valor: 'red', etiqueta: 'Red' },
  { valor: 'poste', etiqueta: 'Poste' },
  { valor: 'material', etiqueta: 'Material' },
  { valor: 'otra', etiqueta: 'Otra' },
]

const TAMANO_MAXIMO_MB = 8
const FORMATOS_ADMITIDOS = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']
const FORMATOS_ETIQUETA = 'JPG, PNG, WEBP o HEIC'

type Pabellon = { id: string; nombre: string; canchas: { id: string; nombre: string }[] }

export default function FormularioIncidencia() {
  const searchParams = useSearchParams()
  const sesionId = searchParams.get('sesionId')
  const partidoId = searchParams.get('partidoId')
  const router = useRouter()
  const supabase = crearClienteSupabase()

  const [cargando, setCargando] = useState(true)
  const [contexto, setContexto] = useState<{ titulo: string; lugar: string } | null>(null)
  const [pabellones, setPabellones] = useState<Pabellon[]>([])
  const [pabellonId, setPabellonId] = useState('')
  const [canchaId, setCanchaId] = useState('')
  const [tipo, setTipo] = useState('')
  const [descripcion, setDescripcion] = useState('')

  const [foto, setFoto] = useState<File | null>(null)
  const [previsualizacion, setPrevisualizacion] = useState<string | null>(null)
  const [fotoInvalidaMotivo, setFotoInvalidaMotivo] = useState<string | null>(null)

  const [error, setError] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  const [resultado, setResultado] = useState<{ avisoFoto: string | null } | null>(null)

  const esIndependiente = !sesionId && !partidoId

  useEffect(() => {
    async function cargar() {
      if (sesionId) {
        const { data } = await supabase
          .from('sesiones')
          .select('equipos(nombre), canchas(nombre, pabellones(nombre))')
          .eq('id', sesionId)
          .single()
        if (data) {
          setContexto({
            titulo: (data as any).equipos?.nombre ?? 'Entrenamiento',
            lugar: `${(data as any).canchas?.pabellones?.nombre ?? ''}${(data as any).canchas?.nombre ? ' · ' + (data as any).canchas.nombre : ''}`,
          })
        }
      } else if (partidoId) {
        const { data } = await supabase
          .from('partidos')
          .select('rival, equipos(nombre), canchas(nombre, pabellones(nombre))')
          .eq('id', partidoId)
          .single()
        if (data) {
          setContexto({
            titulo: `${(data as any).equipos?.nombre ?? 'Partido'} vs ${(data as any).rival}`,
            lugar: `${(data as any).canchas?.pabellones?.nombre ?? ''}${(data as any).canchas?.nombre ? ' · ' + (data as any).canchas.nombre : ''}`,
          })
        }
      } else {
        const { data } = await supabase
          .from('pabellones')
          .select('id, nombre, canchas(id, nombre)')
          .order('nombre')
        setPabellones(ordenarPabellonesConCanchas((data as any) ?? []))
      }
      setCargando(false)
    }
    cargar()
  }, [sesionId, partidoId])

  const canchasDelPabellon = pabellones.find((p) => p.id === pabellonId)?.canchas ?? []

  function elegirFoto(archivo: File | null) {
    setFoto(null)
    setPrevisualizacion(null)
    setFotoInvalidaMotivo(null)

    if (!archivo) return

    if (!FORMATOS_ADMITIDOS.includes(archivo.type)) {
      setFotoInvalidaMotivo(`Formato no admitido (${archivo.type || 'desconocido'}). Usa ${FORMATOS_ETIQUETA}.`)
      return
    }
    if (archivo.size > TAMANO_MAXIMO_MB * 1024 * 1024) {
      setFotoInvalidaMotivo(`El archivo pesa ${(archivo.size / 1024 / 1024).toFixed(1)} MB, supera el máximo de ${TAMANO_MAXIMO_MB} MB.`)
      return
    }

    setFoto(archivo)
    setPrevisualizacion(URL.createObjectURL(archivo))
  }

  async function enviar(evento: React.FormEvent) {
    evento.preventDefault()

    if (!tipo) {
      setError('Selecciona el tipo de incidencia.')
      return
    }
    if (esIndependiente && !pabellonId) {
      setError('Indica en qué pabellón ha pasado.')
      return
    }

    setEnviando(true)
    setError(null)

    const { data: { user } } = await supabase.auth.getUser()

    let fotoUrl: string | null = null
    let fotoError: string | null = fotoInvalidaMotivo

    if (foto && !fotoError) {
      const extension = foto.name.split('.').pop()
      const ruta = `${user?.id}/${crypto.randomUUID()}.${extension}`

      const { error: errorSubida } = await supabase.storage
        .from('incidencias')
        .upload(ruta, foto)

      if (errorSubida) {
        fotoError = 'No se ha podido subir: ' + errorSubida.message
      } else {
        fotoUrl = supabase.storage.from('incidencias').getPublicUrl(ruta).data.publicUrl
      }
    }

    const { data: nuevaIncidencia, error } = await supabase
      .from('incidencias')
      .insert({
        sesion_id: sesionId || null,
        partido_id: partidoId || null,
        pabellon_id: esIndependiente ? pabellonId : null,
        cancha_id: esIndependiente ? (canchaId || null) : null,
        tipo,
        descripcion: descripcion.trim() || null,
        foto_url: fotoUrl,
        foto_error: fotoError,
        reportado_por: user?.id,
      })
      .select('id')
      .single()

    setEnviando(false)

    if (error) {
      setError('No se ha podido enviar la incidencia: ' + error.message)
      return
    }

    // Avisar al admin por email — no bloquea ni afecta a la confirmación
    // que ve el entrenador, aunque el envío del correo fallara.
    if (nuevaIncidencia) {
      fetch('/api/notificar-incidencia', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ incidenciaId: nuevaIncidencia.id }),
      }).catch(() => {})
    }

    setResultado({ avisoFoto: fotoError })
  }

  if (cargando) {
    return <div className="flex items-center justify-center py-16 text-sm text-gray-400">Cargando…</div>
  }

  if (resultado) {
    return (
      <div className="flex items-center justify-center px-4 py-16">
        <div className="text-center max-w-sm">
          <p className="text-sm text-gray-700 mb-2">Incidencia enviada. Gracias por avisar.</p>
          {resultado.avisoFoto && (
            <p className="text-xs text-[var(--dorado-texto)] bg-[#FBF0CC] rounded-lg px-3 py-2 mb-4 text-left">
              La foto no se ha podido adjuntar ({resultado.avisoFoto}). Queda anotado que
              querías enviar una — si es importante, coméntaselo directamente al gestor de material.
            </p>
          )}
          <button onClick={() => router.push('/entrenador')} className="text-sm text-[var(--verde-oscuro)] font-medium underline">
            Volver
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="flex items-center justify-center px-4 py-8 md:py-14">
      <form onSubmit={enviar} className="w-full max-w-sm bg-white rounded-2xl shadow-sm border border-[#DCEAD1] p-6">
        <h1 className="font-display uppercase text-xl font-semibold tracking-wide text-[var(--tinta)] mb-1">
          {esIndependiente ? 'Incidencia general' : 'Reportar incidencia'}
        </h1>

        {contexto ? (
          <p className="text-sm text-gray-500 mb-5">{contexto.titulo} · {contexto.lugar}</p>
        ) : (
          <>
            <p className="text-xs text-gray-500 mb-4">No asociada a un entrenamiento — indica dónde ha sido.</p>

            <div className="mb-4">
              <label className="block text-xs text-gray-600 mb-1">Pabellón</label>
              <select
                value={pabellonId}
                onChange={(e) => { setPabellonId(e.target.value); setCanchaId('') }}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
              >
                <option value="">Selecciona…</option>
                {pabellones.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
              </select>
            </div>

            {canchasDelPabellon.length > 1 && (
              <div className="mb-4">
                <label className="block text-xs text-gray-600 mb-1">Cancha (opcional)</label>
                <select
                  value={canchaId}
                  onChange={(e) => setCanchaId(e.target.value)}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
                >
                  <option value="">Toda la instalación</option>
                  {canchasDelPabellon.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
                </select>
              </div>
            )}
          </>
        )}

        <label className="block text-xs text-gray-600 mb-1">Tipo de incidencia</label>
        <div className="grid grid-cols-2 gap-2 mb-4">
          {TIPOS.map((t) => (
            <button
              key={t.valor}
              type="button"
              onClick={() => setTipo(t.valor)}
              className={`text-sm text-left px-3 py-2 rounded-lg border transition-colors ${
                tipo === t.valor
                  ? 'border-[var(--verde)] bg-[var(--verde-claro)] text-[var(--verde-oscuro)] font-medium'
                  : 'border-gray-200 hover:bg-gray-50'
              }`}
            >
              {t.etiqueta}
            </button>
          ))}
        </div>

        <label className="block text-xs text-gray-600 mb-1">Descripción</label>
        <textarea
          value={descripcion}
          onChange={(e) => setDescripcion(e.target.value)}
          rows={3}
          placeholder="Cuéntanos qué ha pasado…"
          className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm mb-4"
        />

        <label className="block text-xs text-gray-600 mb-1">Foto (opcional)</label>

        {previsualizacion ? (
          <div className="mb-1 relative inline-block">
            <img src={previsualizacion} alt="Previsualización de la foto de la incidencia" className="h-28 rounded-lg border border-gray-200" />
            <button
              type="button"
              onClick={() => elegirFoto(null)}
              className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-[var(--tinta)] text-white text-xs"
              aria-label="Quitar foto"
            >
              ✕
            </button>
          </div>
        ) : (
          <label className="block w-full text-center text-sm border border-dashed border-gray-300 rounded-lg px-3 py-3 mb-1 cursor-pointer hover:bg-gray-50 text-gray-500 transition-colors">
            <span aria-hidden="true">📷</span> Añadir foto
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
              capture="environment"
              onChange={(e) => elegirFoto(e.target.files?.[0] ?? null)}
              className="hidden"
            />
          </label>
        )}

        <p className="text-xs text-gray-400 mb-1">
          Formatos admitidos: {FORMATOS_ETIQUETA} · Tamaño máximo: {TAMANO_MAXIMO_MB} MB
        </p>

        {fotoInvalidaMotivo && (
          <p className="text-xs text-[var(--dorado-texto)] mb-3">
            {fotoInvalidaMotivo} No pasa nada — puedes enviar la incidencia igualmente sin la foto.
          </p>
        )}

        {error && <p className="text-xs text-[var(--rojo)] mb-3 mt-2">{error}</p>}

        <button
          type="submit"
          disabled={enviando}
          className="w-full bg-[var(--verde-oscuro)] text-white rounded-lg py-3 text-sm font-medium hover:bg-[var(--verde)] transition-colors disabled:opacity-50 mt-2"
        >
          {enviando ? 'Enviando…' : 'Enviar incidencia'}
        </button>
      </form>
    </div>
  )
}
