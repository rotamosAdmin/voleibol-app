'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Info, RotateCcw, Save } from 'lucide-react'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import type { IdentidadClub } from '@/lib/club'
import { type CampoIdentidadClub, type DatosIdentidadClub } from '@/lib/identidadClub'
import { motivoImagenNoValida, type TipoImagenClub } from '@/lib/formatoImagenClub'
import { reducirImagenClub } from '@/lib/reducirImagenClub'
import { guardarIdentidadClub } from './actions'
import BloqueImagenClub from './BloqueImagenClub'
import DatosClubSoloLectura from './DatosClubSoloLectura'
import ModalDatosClub from './ModalDatosClub'
import type { VersionAplicacion } from '@/lib/versionAplicacion'
import BloqueVersionAplicacion from './BloqueVersionAplicacion'
import BloqueConfiguracionPortable from './BloqueConfiguracionPortable'
import { useAvisoCambiosSinGuardar } from '@/lib/useAvisoCambiosSinGuardar'

const AVISO_SALIR = 'Tienes cambios sin guardar en Identidad. ¿Salir y descartarlos?'

/** Imagen elegida y aún sin guardar: `blob` la sustituye, `eliminar` la quita. */
type ImagenPendiente = { blob: Blob | null; vistaPrevia: string | null; eliminar: boolean }

const SIN_CAMBIO: ImagenPendiente = { blob: null, vistaPrevia: null, eliminar: false }

function datosDe(identidad: IdentidadClub): DatosIdentidadClub {
  const datos: Partial<IdentidadClub> = { ...identidad }
  delete datos.escudoUrl
  delete datos.loginImagenUrl
  return datos as DatosIdentidadClub
}

type PestanaIdentidadProps = {
  identidad: IdentidadClub
  version: VersionAplicacion
}

/**
 * Ajustes › Identidad (feature #672, épica #669 · mockup
 * `docs/mockups/adjustments/Identidad_Desktop.png`): imágenes a la
 * izquierda, datos del club en solo lectura en el centro (con "Editar", que
 * abre `ModalDatosClub`) y la versión de la aplicación a la derecha; debajo,
 * "Exportar configuración" (feature #677) e "Importar configuración" (issue
 * #725). Todo lo
 * que se cambia queda pendiente hasta "Guardar cambios", que persiste la
 * pestaña completa; mientras haya cambios, se avisa antes de salir.
 */
export default function PestanaIdentidad({ identidad, version }: PestanaIdentidadProps) {
  const [guardada, setGuardada] = useState(identidad)
  const [datos, setDatos] = useState<DatosIdentidadClub>(() => datosDe(identidad))
  const [imagenes, setImagenes] = useState<Record<TipoImagenClub, ImagenPendiente>>({ escudo: SIN_CAMBIO, login: SIN_CAMBIO })
  const [procesando, setProcesando] = useState<Record<TipoImagenClub, boolean>>({ escudo: false, login: false })
  const [erroresImagen, setErroresImagen] = useState<Record<TipoImagenClub, string | null>>({ escudo: null, login: null })
  const [editando, setEditando] = useState(false)
  const [erroresCampos, setErroresCampos] = useState<Partial<Record<CampoIdentidadClub, string>>>()
  const [guardando, setGuardando] = useState(false)
  const [resultado, setResultado] = useState<{ ok: boolean; texto: string } | null>(null)

  const hayCambios = useMemo(
    () =>
      (Object.keys(datos) as CampoIdentidadClub[]).some((campo) => datos[campo] !== guardada[campo]) ||
      Object.values(imagenes).some((imagen) => imagen.blob !== null || imagen.eliminar),
    [datos, guardada, imagenes]
  )

  // Vistas previas locales (`blob:`) vivas, para liberarlas al sustituirlas,
  // descartarlas o salir de la pestaña.
  const vistasLocales = useRef(new Set<string>())
  useEffect(() => {
    const vivas = vistasLocales.current
    return () => vivas.forEach((url) => URL.revokeObjectURL(url))
  }, [])

  const cambiarImagenes = useCallback((cambios: Partial<Record<TipoImagenClub, ImagenPendiente>>) => {
    setImagenes((anterior) => {
      for (const tipo of Object.keys(cambios) as TipoImagenClub[]) {
        const vieja = anterior[tipo].vistaPrevia
        if (vieja && vieja !== cambios[tipo]?.vistaPrevia) {
          URL.revokeObjectURL(vieja)
          vistasLocales.current.delete(vieja)
        }
      }
      return { ...anterior, ...cambios }
    })
  }, [])

  // Tras importar una configuración (issue #725, solo sin cambios
  // pendientes), router.refresh() trae la identidad nueva: se adopta como
  // la guardada. Con cambios pendientes no se pisan.
  const [identidadRecibida, setIdentidadRecibida] = useState(identidad)
  if (identidad !== identidadRecibida) {
    setIdentidadRecibida(identidad)
    if (!hayCambios) {
      setGuardada(identidad)
      setDatos(datosDe(identidad))
    }
  }

  useAvisoCambiosSinGuardar(hayCambios, AVISO_SALIR)

  const elegirImagen = useCallback(async (tipo: TipoImagenClub, archivo: File) => {
    setResultado(null)
    const motivo = motivoImagenNoValida(archivo)
    if (motivo) {
      setErroresImagen((anterior) => ({ ...anterior, [tipo]: motivo }))
      return
    }
    setErroresImagen((anterior) => ({ ...anterior, [tipo]: null }))
    setProcesando((anterior) => ({ ...anterior, [tipo]: true }))
    const reducida = await reducirImagenClub(archivo, tipo)
    setProcesando((anterior) => ({ ...anterior, [tipo]: false }))
    if (!reducida.ok) {
      setErroresImagen((anterior) => ({ ...anterior, [tipo]: reducida.error }))
      return
    }
    const url = URL.createObjectURL(reducida.imagen)
    vistasLocales.current.add(url)
    cambiarImagenes({ [tipo]: { blob: reducida.imagen, vistaPrevia: url, eliminar: false } })
  }, [cambiarImagenes])

  function eliminarImagen(tipo: TipoImagenClub) {
    setResultado(null)
    setErroresImagen((anterior) => ({ ...anterior, [tipo]: null }))
    const urlGuardada = tipo === 'escudo' ? guardada.escudoUrl : guardada.loginImagenUrl
    // Sin imagen guardada, quitar la recién elegida basta; con ella, se
    // marca para eliminarla al guardar.
    cambiarImagenes({ [tipo]: { blob: null, vistaPrevia: null, eliminar: urlGuardada !== null } })
  }

  function vistaPrevia(tipo: TipoImagenClub): string | null {
    const pendiente = imagenes[tipo]
    if (pendiente.blob) return pendiente.vistaPrevia
    if (pendiente.eliminar) return null
    return tipo === 'escudo' ? guardada.escudoUrl : guardada.loginImagenUrl
  }

  function descartar() {
    setDatos(datosDe(guardada))
    cambiarImagenes({ escudo: SIN_CAMBIO, login: SIN_CAMBIO })
    setErroresImagen({ escudo: null, login: null })
    setErroresCampos(undefined)
    setResultado(null)
  }

  async function guardar() {
    if (guardando) return
    setGuardando(true)
    setResultado(null)
    const formData = new FormData()
    formData.set('datos', JSON.stringify(datos))
    for (const tipo of ['escudo', 'login'] as const) {
      const { blob, eliminar } = imagenes[tipo]
      if (blob) formData.set(`imagen-${tipo}`, blob, `${tipo}.${blob.type === 'image/png' ? 'png' : 'jpg'}`)
      else if (eliminar) formData.set(`eliminar-${tipo}`, '1')
    }
    try {
      const respuesta = await guardarIdentidadClub(formData)
      if (respuesta.ok) {
        setGuardada(respuesta.identidad)
        setDatos(datosDe(respuesta.identidad))
        cambiarImagenes({ escudo: SIN_CAMBIO, login: SIN_CAMBIO })
        setErroresCampos(undefined)
        setResultado({ ok: true, texto: 'Cambios guardados.' })
      } else {
        // Los valores editados se mantienen; con errores de campo, se
        // reabre el formulario señalándolos.
        setResultado({ ok: false, texto: respuesta.error })
        if (respuesta.errores) {
          setErroresCampos(respuesta.errores)
          setEditando(true)
        }
      }
    } catch {
      setResultado({ ok: false, texto: 'No se han podido guardar los cambios. Comprueba la conexión e inténtalo de nuevo.' })
    } finally {
      setGuardando(false)
    }
  }

  return (
    <section className="rounded-lg border border-line bg-surface p-4 md:p-6">
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)_minmax(0,0.95fr)]">
        {/* Imágenes */}
        <div className="flex flex-col gap-5">
          <div>
            <h2 className="font-display text-xl font-bold uppercase tracking-wide text-ink">Identidad del club</h2>
            <p className="mt-1 text-sm font-body text-text-secondary">Estos datos se mostrarán en toda la aplicación.</p>
          </div>
          {(['escudo', 'login'] as const).map((tipo) => (
            <BloqueImagenClub
              key={tipo}
              tipo={tipo}
              vistaPrevia={vistaPrevia(tipo)}
              pendiente={imagenes[tipo].blob !== null || imagenes[tipo].eliminar}
              procesando={procesando[tipo]}
              error={erroresImagen[tipo]}
              onElegir={(archivo) => elegirImagen(tipo, archivo)}
              onEliminar={() => eliminarImagen(tipo)}
            />
          ))}
        </div>

        <DatosClubSoloLectura
          datos={datos}
          onEditar={() => {
            setErroresCampos(undefined)
            setEditando(true)
          }}
        />

        {/* Versión */}
        <div className="lg:border-l lg:border-line lg:pl-8">
          <BloqueVersionAplicacion version={version} />
        </div>
      </div>

      <BloqueConfiguracionPortable hayCambios={hayCambios} />

      <div className="mt-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-1" aria-live="polite">
          <p className="flex items-center gap-2 text-sm font-body text-text-secondary">
            <Info size={16} strokeWidth={1.75} className="shrink-0" aria-hidden="true" />
            {hayCambios ? (
              <span className="font-medium text-ink">Tienes cambios sin guardar.</span>
            ) : (
              'Los cambios no se aplicarán hasta que los guardes.'
            )}
          </p>
          {resultado && (
            <p role={resultado.ok ? 'status' : 'alert'} className={`text-sm font-body ${resultado.ok ? 'text-success' : 'text-danger'}`}>
              {resultado.texto}
            </p>
          )}
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <SecondaryButton
            type="button"
            onClick={descartar}
            disabled={!hayCambios || guardando}
            className="inline-flex items-center justify-center gap-2 text-sm"
          >
            <RotateCcw size={16} aria-hidden="true" />
            Descartar cambios
          </SecondaryButton>
          <PrimaryButton
            type="button"
            onClick={guardar}
            disabled={!hayCambios || guardando || procesando.escudo || procesando.login}
            className="inline-flex items-center justify-center gap-2 text-sm"
          >
            <Save size={16} aria-hidden="true" />
            {guardando ? 'Guardando…' : 'Guardar cambios'}
          </PrimaryButton>
        </div>
      </div>

      {editando && (
        <ModalDatosClub
          datos={datos}
          erroresIniciales={erroresCampos}
          onCerrar={() => setEditando(false)}
          onAplicar={(nuevos) => {
            setDatos(nuevos)
            setResultado(null)
            setEditando(false)
          }}
        />
      )}
    </section>
  )
}
