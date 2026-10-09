'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Camera,
  ChevronRight,
  ClipboardList,
  FileText,
  Globe,
  Info,
  Mail,
  MapPin,
  Pencil,
  Phone,
  RotateCcw,
  Save,
  Share2,
  SquarePlay,
  ThumbsUp,
  AtSign,
} from 'lucide-react'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import type { IdentidadClub } from '@/lib/club'
import type { VersionAplicacion } from '@/lib/versionAplicacion'
import {
  PREFIJO_RED,
  urlPerfilRed,
  webVisible,
  type CampoIdentidadClub,
  type DatosIdentidadClub,
  type RedSocial,
} from '@/lib/identidadClub'
import { motivoImagenNoValida, type TipoImagenClub } from '@/lib/formatoImagenClub'
import { reducirImagenClub } from '@/lib/reducirImagenClub'
import { guardarIdentidadClub } from './actions'
import BloqueImagenClub from './BloqueImagenClub'
import ModalDatosClub from './ModalDatosClub'
import BloqueVersionAplicacion from './BloqueVersionAplicacion'

const AVISO_SALIR = 'Tienes cambios sin guardar en Identidad. ¿Salir y descartarlos?'

const REDES: { red: RedSocial; nombre: string; Icono: typeof Camera }[] = [
  { red: 'redInstagram', nombre: 'Instagram', Icono: Camera },
  { red: 'redX', nombre: 'X', Icono: AtSign },
  { red: 'redFacebook', nombre: 'Facebook', Icono: ThumbsUp },
  { red: 'redYoutube', nombre: 'YouTube', Icono: SquarePlay },
]

/** Imagen elegida y aún sin guardar: `blob` la sustituye, `eliminar` la quita. */
type ImagenPendiente = { blob: Blob | null; vistaPrevia: string | null; eliminar: boolean }

const SIN_CAMBIO: ImagenPendiente = { blob: null, vistaPrevia: null, eliminar: false }

function datosDe(identidad: IdentidadClub): DatosIdentidadClub {
  const datos: Partial<IdentidadClub> = { ...identidad }
  delete datos.escudoUrl
  delete datos.loginImagenUrl
  return datos as DatosIdentidadClub
}

function formatearFecha(iso: string): string {
  const [anio, mes, dia] = iso.split('-')
  return `${dia}/${mes}/${anio}`
}

type PestanaIdentidadProps = {
  identidad: IdentidadClub
  version: VersionAplicacion
}

/**
 * Ajustes › Identidad (feature #672, épica #669 · mockup
 * `public/Mocks/adjustments/Identidad_Desktop.png`): imágenes a la
 * izquierda, datos del club en solo lectura en el centro (con "Editar", que
 * abre `ModalDatosClub`) y la versión de la aplicación a la derecha. Todo lo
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

  // Aviso al salir con cambios sin guardar: cerrar o recargar la pestaña del
  // navegador (beforeunload) y cualquier enlace interno de la app (sidebar,
  // pestañas de Ajustes). Capturado en `document` antes de que `next/link`
  // navegue: si se cancela, `preventDefault` hace que Link no haga nada.
  useEffect(() => {
    if (!hayCambios) return
    function alDescargar(evento: BeforeUnloadEvent) {
      evento.preventDefault()
    }
    function alPulsar(evento: MouseEvent) {
      const enlace = (evento.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null
      if (!enlace || enlace.target === '_blank' || evento.defaultPrevented) return
      const destino = new URL(enlace.href, window.location.href)
      if (destino.origin !== window.location.origin || destino.pathname === window.location.pathname) return
      if (!window.confirm(AVISO_SALIR)) {
        evento.preventDefault()
        evento.stopPropagation()
      }
    }
    window.addEventListener('beforeunload', alDescargar)
    document.addEventListener('click', alPulsar, true)
    return () => {
      window.removeEventListener('beforeunload', alDescargar)
      document.removeEventListener('click', alPulsar, true)
    }
  }, [hayCambios])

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

  const contacto = [
    datos.ciudad && { Icono: MapPin, texto: datos.ciudad },
    datos.web && { Icono: Globe, texto: webVisible(datos.web), href: datos.web },
    datos.emailContacto && { Icono: Mail, texto: datos.emailContacto, href: `mailto:${datos.emailContacto}` },
    datos.telefono && { Icono: Phone, texto: datos.telefono, href: `tel:${datos.telefono.replace(/[^\d+]/g, '')}` },
  ].filter(Boolean) as { Icono: typeof MapPin; texto: string; href?: string }[]

  const redes = REDES.filter(({ red }) => datos[red])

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

        {/* Datos del club */}
        <div className="flex flex-col gap-6 lg:border-l lg:border-line lg:pl-8">
          <div className="flex items-start justify-between gap-4 border-b border-line pb-4">
            <div className="min-w-0">
              <h2 className="font-display text-2xl font-bold uppercase tracking-wide text-club">{datos.nombre}</h2>
              {datos.subtitulo && <p className="mt-1 text-sm font-body text-text-secondary">{datos.subtitulo}</p>}
            </div>
            <PrimaryButton
              type="button"
              onClick={() => {
                setErroresCampos(undefined)
                setEditando(true)
              }}
              className="inline-flex shrink-0 items-center gap-2 text-sm"
            >
              <Pencil size={16} aria-hidden="true" />
              Editar
            </PrimaryButton>
          </div>

          {contacto.length > 0 ? (
            <ul className="flex flex-col gap-3">
              {contacto.map(({ Icono, texto, href }) => (
                <li key={texto} className="flex items-center gap-3 text-sm font-body text-ink">
                  <Icono size={18} strokeWidth={1.75} className="shrink-0 text-club" aria-hidden="true" />
                  {href ? (
                    <a href={href} target={href.startsWith('http') ? '_blank' : undefined} rel="noopener noreferrer" className="break-all hover:underline">
                      {texto}
                    </a>
                  ) : (
                    <span>{texto}</span>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm font-body text-text-secondary">Sin datos de contacto.</p>
          )}

          <Apartado Icono={FileText} titulo="Descripción">
            {datos.descripcion ? (
              <p className="whitespace-pre-line text-sm font-body text-text-secondary">{datos.descripcion}</p>
            ) : (
              <p className="text-sm font-body text-text-secondary">Sin descripción.</p>
            )}
          </Apartado>

          <Apartado Icono={ClipboardList} titulo="Datos de registro">
            <dl className="grid grid-cols-[auto_1fr] gap-x-8 gap-y-2 text-sm font-body">
              <dt className="text-text-secondary">CIF</dt>
              <dd className="text-ink">{datos.cif ?? '—'}</dd>
              <dt className="text-text-secondary">Nº de registro</dt>
              <dd className="text-ink">{datos.numeroRegistro ?? '—'}</dd>
              <dt className="text-text-secondary">Fecha de constitución</dt>
              <dd className="text-ink">{datos.fechaConstitucion ? formatearFecha(datos.fechaConstitucion) : '—'}</dd>
            </dl>
          </Apartado>

          <Apartado Icono={Share2} titulo="Redes sociales">
            {redes.length > 0 ? (
              <ul className="divide-y divide-line rounded-lg border border-line">
                {redes.map(({ red, nombre, Icono }) => (
                  <li key={red}>
                    <a
                      href={urlPerfilRed(red, datos[red]!)}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`${nombre}: ${PREFIJO_RED[red]}${datos[red]}`}
                      className="flex items-center gap-3 px-3 py-2 text-sm font-body text-ink hover:bg-marfil"
                    >
                      <Icono size={16} strokeWidth={1.75} className="shrink-0 text-club" aria-hidden="true" />
                      <span className="w-20 shrink-0 text-text-secondary">{nombre}</span>
                      <span className="min-w-0 flex-1 truncate">
                        {PREFIJO_RED[red]}
                        {datos[red]}
                      </span>
                      <ChevronRight size={16} className="shrink-0 text-text-secondary" aria-hidden="true" />
                    </a>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm font-body text-text-secondary">Sin redes sociales.</p>
            )}
          </Apartado>
        </div>

        {/* Versión */}
        <div className="lg:border-l lg:border-line lg:pl-8">
          <BloqueVersionAplicacion version={version} />
        </div>
      </div>

      <div className="mt-8 flex flex-col gap-4 border-t border-line pt-4 sm:flex-row sm:items-center sm:justify-between">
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

function Apartado({ Icono, titulo, children }: { Icono: typeof FileText; titulo: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-3">
      <h3 className="flex items-center gap-2 font-display text-sm font-bold uppercase tracking-wide text-ink">
        <Icono size={18} strokeWidth={1.75} className="text-club" aria-hidden="true" />
        {titulo}
      </h3>
      {children}
    </div>
  )
}
