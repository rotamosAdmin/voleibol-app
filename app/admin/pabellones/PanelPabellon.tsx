'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  Building2,
  ChevronRight,
  CirclePlus,
  ImageOff,
  ImagePlus,
  LayoutGrid,
  Lock,
  MapPin,
  Plus,
  Save,
  SquarePen,
  Trash2,
  TriangleAlert,
  X,
} from 'lucide-react'
import FormField from '@/components/ui/FormField'
import Interruptor from '@/components/ui/Interruptor'
import Modal from '@/components/ui/Modal'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import { motivoImagenNoValida } from '@/lib/formatoImagenClub'
import { faltantesDeCancha, resumenFaltantesPabellon } from '@/lib/pabellones/faltantes'
import { MAX_DESCRIPCION_PABELLON, TIPOS_PABELLON, validarNombrePabellon, type TipoPabellon } from '@/lib/pabellones/tipos'
import { reducirImagenClub } from '@/lib/reducirImagenClub'
import { actualizarPabellon, cambiarImagenPabellon, crearPabellon, type ProveedorFederacionOpcion } from './actions'
import ChecklistPabellon from './ChecklistPabellon'
import CamposBalones, { balonesDeTextos, type TextosBalones } from './CamposBalones'
import FilaCancha from './FilaCancha'
import FormularioCancha from './FormularioCancha'
import type { CanchaPabellon, PabellonPantalla } from './modelo'
import SelectorDireccionFederacion from './SelectorDireccionFederacion'
import { useAccionesPabellon } from './useAccionesPabellon'

const CLASE_CAMPO =
  'h-11 w-full rounded-lg border border-line bg-surface px-3 text-sm font-body text-ink focus:border-club focus:outline-none disabled:bg-marfil disabled:text-text-secondary'
const CLASE_CAMPO_ERROR = 'border-danger focus:border-danger'

/** Errores de validación del formulario, cada uno junto a su campo (feature #844). */
type ErroresCampo = { nombre?: string; direccion?: string }
const ERROR_DIRECCION_SEDE = 'Un pabellón sede de partidos necesita dirección — escríbela o impórtala de un proveedor.'

type Props = {
  /** `null` = alta de un pabellón nuevo («Nuevo pabellón»). */
  pabellon: PabellonPantalla | null
  proveedores: ProveedorFederacionOpcion[]
  avisosBalones: boolean
  soloLectura: boolean
  soloBalones: boolean
  /** Feature #267: quien ve Operaciones puede ir a resolver la incidencia desde el aviso. */
  enlaceOperaciones?: boolean
  /** Feature #267: abierto desde el triángulo de advertencia del listado, el aviso llega con los detalles desplegados. */
  atencionInicial?: boolean
  onCerrar: () => void
}

/** Estado de una cancha en la lista del panel: texto e icono además del color. */
function EstadoCancha({ cancha, avisosBalones }: { cancha: CanchaPabellon; avisosBalones: boolean }) {
  if (!cancha.efectivamenteDisponible) {
    return (
      <span className="flex items-center gap-1.5 text-xs font-medium font-body text-text-secondary">
        <Lock size={14} aria-hidden="true" />
        Cerrada
      </span>
    )
  }
  if (!avisosBalones) {
    return <span className="text-xs font-body text-text-secondary">Sin comprobar</span>
  }
  if (faltantesDeCancha(cancha).length > 0) {
    return (
      <span className="flex items-center gap-1.5 text-xs font-medium font-body text-danger">
        <TriangleAlert size={14} aria-hidden="true" />
        Necesita revisión
      </span>
    )
  }
  return (
    <span className="flex items-center gap-1.5 text-xs font-medium font-body text-club">
      <span className="h-2 w-2 rounded-full bg-club" aria-hidden="true" />
      Correcto
    </span>
  )
}

/**
 * Modal «Editar pabellón» / «Nuevo pabellón» (feature #843, mockup
 * `docs/mockups/venues/gestionPabellones_Desktop.png`). Feature #267: se abre
 * centrado, como el resto de modales de la aplicación, y solo hace scroll
 * vertical (antes era un panel lateral de 396 px). Contiene lo que tenía
 * `FilaPabellon` y `FormularioPabellon` — nombre, dirección (con «Importar de
 * federación»), sede de partidos, cierre/reapertura, borrado, canchas — más
 * imagen, tipo y descripción. La imagen elegida se aplica al guardar (como
 * en Ajustes › Identidad). `soloLectura`/`soloBalones` (#603/#604): campos
 * bloqueados y sin guardar/eliminar; las canchas siguen abriendo su detalle,
 * donde `FilaCancha` decide qué se puede tocar.
 */
export default function PanelPabellon({ pabellon, proveedores, avisosBalones, soloLectura, soloBalones, enlaceOperaciones = false, atencionInicial = false, onCerrar }: Props) {
  const idPrefix = useId()
  const router = useRouter()
  const creando = pabellon === null
  const bloqueado = soloLectura

  const [nombre, setNombre] = useState(pabellon?.nombre ?? '')
  const [tipo, setTipo] = useState<TipoPabellon>(pabellon?.tipo ?? 'pabellon')
  const [direccion, setDireccion] = useState(pabellon?.direccion ?? '')
  const [descripcion, setDescripcion] = useState(pabellon?.descripcion ?? '')
  const [sedePartidos, setSedePartidos] = useState(pabellon?.sede_partidos ?? false)
  // Vínculo con el pabellón externo (issue #509): se limpia en cuanto se
  // toca la dirección a mano, para que nunca apunte a un texto que ya no coincide.
  const [proveedorDireccionId, setProveedorDireccionId] = useState<string | null>(pabellon?.proveedor_direccion_id ?? null)
  const [pabellonExternoId, setPabellonExternoId] = useState<string | null>(pabellon?.pabellon_externo_id ?? null)
  const [mostrandoSelector, setMostrandoSelector] = useState(false)
  const [imagen, setImagen] = useState<{ blob: Blob; vistaPrevia: string } | null>(null)
  const [procesandoImagen, setProcesandoImagen] = useState(false)
  const [errorImagen, setErrorImagen] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [errores, setErrores] = useState<ErroresCampo>({})
  const [guardando, setGuardando] = useState(false)
  const [verDetalles, setVerDetalles] = useState(atencionInicial)
  const [canchaAbiertaId, setCanchaAbiertaId] = useState<string | null>(null)
  const [anadiendoCancha, setAnadiendoCancha] = useState(false)
  // Alta: canchas iniciales (como en el antiguo FormularioPabellon).
  const [numeroCanchas, setNumeroCanchas] = useState<1 | 2>(1)
  const [balonesA, setBalonesA] = useState<TextosBalones>({})
  const [balonesB, setBalonesB] = useState<TextosBalones>({})

  const entradaImagen = useRef<HTMLInputElement>(null)
  const vistaLocal = useRef<string | null>(null)
  useEffect(() => () => {
    if (vistaLocal.current) URL.revokeObjectURL(vistaLocal.current)
  }, [])

  const acciones = useAccionesPabellon(pabellon ?? { id: '', nombre: '' }, onCerrar)

  const canchas = pabellon?.canchas ?? []
  const resumen = avisosBalones ? resumenFaltantesPabellon(canchas) : null
  const incidenciasBalones = avisosBalones ? (pabellon?.incidenciasBalones ?? []) : []
  const nombreCancha = (id: string) => canchas.find((c) => c.id === id)?.nombre ?? ''
  const canchaAbierta = canchas.find((c) => c.id === canchaAbiertaId) ?? null
  const imagenMostrada = imagen?.vistaPrevia ?? pabellon?.imagen_url ?? null

  function cambiarDireccion(valor: string) {
    setDireccion(valor)
    setProveedorDireccionId(null)
    setPabellonExternoId(null)
  }

  async function elegirImagen(archivo: File) {
    setError(null)
    const motivo = motivoImagenNoValida(archivo)
    if (motivo) {
      setErrorImagen(motivo)
      return
    }
    setErrorImagen(null)
    setProcesandoImagen(true)
    const reducida = await reducirImagenClub(archivo, 'pabellon')
    setProcesandoImagen(false)
    if (!reducida.ok) {
      setErrorImagen(reducida.error)
      return
    }
    if (vistaLocal.current) URL.revokeObjectURL(vistaLocal.current)
    const url = URL.createObjectURL(reducida.imagen)
    vistaLocal.current = url
    setImagen({ blob: reducida.imagen, vistaPrevia: url })
  }

  async function guardar(evento?: React.FormEvent) {
    evento?.preventDefault()
    if (guardando || bloqueado) return
    const nombreValido = validarNombrePabellon(nombre)
    const nuevosErrores: ErroresCampo = {
      ...(!nombreValido.ok && { nombre: nombreValido.error }),
      ...(sedePartidos && !direccion.trim() && { direccion: ERROR_DIRECCION_SEDE }),
    }
    setErrores(nuevosErrores)
    if (Object.keys(nuevosErrores).length > 0) return
    setError(null)
    setGuardando(true)

    let id = pabellon?.id ?? null
    if (creando) {
      const a = balonesDeTextos(balonesA)
      const b = balonesDeTextos(balonesB)
      if (!a.ok || (numeroCanchas === 2 && !b.ok)) {
        setGuardando(false)
        setError(!a.ok ? a.error : !b.ok ? b.error : null)
        return
      }
      const canchas =
        numeroCanchas === 1
          ? [{ nombre: 'Cancha única', balones: a.valor }]
          : [
              { nombre: 'Cancha 1', balones: a.valor },
              { nombre: 'Cancha 2', balones: b.ok ? b.valor : {} },
            ]
      const alta = await crearPabellon(nombre, direccion, canchas, sedePartidos, proveedorDireccionId, pabellonExternoId, tipo, descripcion)
      if (!alta.ok) {
        setGuardando(false)
        setError(alta.error)
        return
      }
      id = alta.id
    } else {
      const resultado = await actualizarPabellon(id!, nombre, direccion, sedePartidos, proveedorDireccionId, pabellonExternoId, tipo, descripcion)
      if (!resultado.ok) {
        setGuardando(false)
        setError(resultado.error)
        return
      }
    }

    if (imagen && id) {
      const formData = new FormData()
      formData.set('imagen', imagen.blob, 'imagen.jpg')
      const resultadoImagen = await cambiarImagenPabellon(id, formData)
      if (!resultadoImagen.ok) {
        setGuardando(false)
        router.refresh()
        setError(`Los datos se han guardado, pero la imagen no: ${resultadoImagen.error}`)
        return
      }
    }

    setGuardando(false)
    router.refresh()
    onCerrar()
  }

  const cabecera = (
    <div className="-mx-4 -mt-4 mb-4 flex items-center gap-3 border-b border-line px-4 py-3">
      {creando ? (
        <CirclePlus size={28} strokeWidth={1.75} className="shrink-0 text-club" aria-hidden="true" />
      ) : (
        <SquarePen size={28} strokeWidth={1.75} className="shrink-0 text-club" aria-hidden="true" />
      )}
      <h2 className="flex-1 font-body text-xl font-bold leading-tight text-ink">{creando ? 'Nuevo pabellón' : bloqueado ? 'Pabellón' : 'Editar pabellón'}</h2>
      <button
        type="button"
        onClick={onCerrar}
        aria-label="Cerrar"
        className="flex h-11 w-11 items-center justify-center rounded-lg text-club hover:bg-marfil"
      >
        <X size={22} strokeWidth={1.75} aria-hidden="true" />
      </button>
    </div>
  )

  const pie = !bloqueado && (
    <div className="flex items-center gap-3">
      {!creando && (
        <SecondaryButton
          type="button"
          disabled={acciones.procesando}
          onClick={acciones.borrar}
          className="flex items-center justify-center gap-2 border-danger/50 text-danger hover:bg-danger/10"
        >
          <Trash2 size={18} aria-hidden="true" />
          Eliminar
        </SecondaryButton>
      )}
      <PrimaryButton
        type="submit"
        form={`${idPrefix}-formulario`}
        disabled={guardando || soloBalones}
        className="flex flex-1 items-center justify-center gap-2"
      >
        <Save size={18} aria-hidden="true" />
        {guardando ? 'Guardando…' : creando ? 'Crear pabellón' : 'Guardar cambios'}
      </PrimaryButton>
    </div>
  )

  return (
    <>
      <Modal titulo={creando ? 'Nuevo pabellón' : `Pabellón ${pabellon.nombre}`} ancho="xl" onCerrar={onCerrar} cabecera={cabecera} pie={pie || undefined}>
        <div className="flex min-w-0 flex-col gap-4">
          {resumen && resumen.canchasAfectadas > 0 && (
            <div role="alert" className="rounded-lg border border-danger/40 bg-danger/10 p-3">
              <div className="flex items-start gap-3">
                <TriangleAlert size={24} className="mt-0.5 shrink-0 text-danger" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="font-body text-sm font-bold text-danger">Este pabellón requiere atención</p>
                  <p className="mt-0.5 font-body text-sm text-text-secondary">Hay canchas con una cantidad de balones inferior a la asignada.</p>
                  <button
                    type="button"
                    onClick={() => setVerDetalles((v) => !v)}
                    aria-expanded={verDetalles}
                    className="mt-1 inline-flex items-center gap-1 font-body text-sm font-medium text-club underline"
                  >
                    Ver detalles
                    <ChevronRight size={14} className={verDetalles ? 'rotate-90' : ''} aria-hidden="true" />
                  </button>
                </div>
              </div>
              {verDetalles && (
                <div className="mt-2 flex flex-col gap-2 sm:pl-9">
                  <ul className="list-disc pl-4 font-body text-xs text-ink">
                    {resumen.faltantes.map((f) => (
                      <li key={`${f.canchaId}-${f.tipo}`}>
                        {f.canchaNombre}: {f.tipo} {f.disponibles} de {f.asignados} (faltan {f.faltan})
                      </li>
                    ))}
                  </ul>
                  {incidenciasBalones.length > 0 && (
                    <div className="font-body text-xs text-ink">
                      <p className="font-semibold">{incidenciasBalones.length === 1 ? 'Incidencia abierta' : 'Incidencias abiertas'}</p>
                      <ul className="mt-1 flex flex-col gap-1">
                        {incidenciasBalones.map((i) => (
                          <li key={i.id}>
                            {i.descripcion}
                            {nombreCancha(i.canchaId) && <span className="text-text-secondary"> ({nombreCancha(i.canchaId)})</span>}
                          </li>
                        ))}
                      </ul>
                      {enlaceOperaciones && (
                        <a href="/admin/operaciones?tipo=incidencia" className="mt-1 inline-block font-medium text-club underline">
                          Resolver en Operaciones
                        </a>
                      )}
                      <p className="mt-1 text-text-secondary">Al resolver la incidencia, los balones vuelven a contar como disponibles.</p>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="relative h-[120px] overflow-hidden rounded-lg border border-line bg-marfil">
            {imagenMostrada ? (
              // eslint-disable-next-line @next/next/no-img-element -- vista previa local (blob) o imagen ya guardada en Storage
              <img src={imagenMostrada} alt={`Imagen de ${nombre || 'el pabellón'}`} className="h-full w-full object-cover" />
            ) : (
              <span className="flex h-full flex-col items-center justify-center gap-1 text-text-secondary">
                <ImageOff size={28} strokeWidth={1.75} aria-hidden="true" />
                <span className="text-xs font-body">Sin imagen</span>
              </span>
            )}
            {!bloqueado && !soloBalones && (
              <>
                <input
                  ref={entradaImagen}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="sr-only"
                  aria-label="Imagen del pabellón: elegir archivo"
                  onChange={(e) => {
                    const archivo = e.target.files?.[0]
                    e.target.value = ''
                    if (archivo) void elegirImagen(archivo)
                  }}
                />
                <button
                  type="button"
                  disabled={procesandoImagen}
                  onClick={() => entradaImagen.current?.click()}
                  className="absolute bottom-3 right-3 flex h-9 items-center gap-2 rounded-lg border border-line bg-surface px-3 font-body text-sm font-medium text-club hover:bg-marfil disabled:opacity-50"
                >
                  <ImagePlus size={16} aria-hidden="true" />
                  {procesandoImagen ? 'Procesando…' : imagenMostrada ? 'Cambiar imagen' : 'Subir imagen'}
                </button>
              </>
            )}
          </div>
          {imagen && <p className="-mt-2 text-xs font-body text-text-secondary">Imagen sin guardar: se aplica al guardar.</p>}
          {errorImagen && (
            <p role="alert" className="-mt-2 text-sm font-body text-danger">
              {errorImagen}
            </p>
          )}

          <form id={`${idPrefix}-formulario`} onSubmit={guardar} className="flex flex-col gap-4">
            <FormField label="Nombre *" htmlFor={`${idPrefix}-nombre`} tonoEtiqueta="club" error={errores.nombre}>
              <input
                id={`${idPrefix}-nombre`}
                value={nombre}
                onChange={(e) => {
                  setNombre(e.target.value)
                  setErrores((e0) => ({ ...e0, nombre: undefined }))
                }}
                aria-invalid={errores.nombre ? true : undefined}
                disabled={bloqueado || soloBalones}
                className={`${CLASE_CAMPO} ${errores.nombre ? CLASE_CAMPO_ERROR : ''}`}
              />
            </FormField>

            <FormField label="Tipo *" htmlFor={`${idPrefix}-tipo`} tonoEtiqueta="club">
              <div className="relative">
                <Building2 size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-club" aria-hidden="true" />
                <select
                  id={`${idPrefix}-tipo`}
                  value={tipo}
                  onChange={(e) => setTipo(e.target.value as TipoPabellon)}
                  disabled={bloqueado || soloBalones}
                  className={`${CLASE_CAMPO} pl-10`}
                >
                  {TIPOS_PABELLON.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>
            </FormField>

            <FormField label={sedePartidos ? 'Dirección *' : 'Dirección'} htmlFor={`${idPrefix}-direccion`} tonoEtiqueta="club" error={errores.direccion} helper={sedePartidos ? 'Un pabellón sede de partidos oficiales necesita dirección.' : 'Obligatoria solo si el pabellón es sede de partidos.'}>
              <div className="relative">
                <MapPin size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-club" aria-hidden="true" />
                <input
                  id={`${idPrefix}-direccion`}
                  value={direccion}
                  onChange={(e) => cambiarDireccion(e.target.value)}
                  placeholder="Calle, número y localidad"
                  aria-invalid={errores.direccion ? true : undefined}
                  disabled={bloqueado || soloBalones}
                  className={`${CLASE_CAMPO} pl-10 ${errores.direccion ? CLASE_CAMPO_ERROR : ''}`}
                />
              </div>
              {pabellon?.proveedor_direccion_nombre && proveedorDireccionId && (
                <p className="text-xs font-body text-text-secondary">Dirección importada de {pabellon.proveedor_direccion_nombre}</p>
              )}
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <Interruptor
                  activo={sedePartidos}
                  onCambiar={(v) => {
                    setSedePartidos(v)
                    if (!v) setErrores((e0) => ({ ...e0, direccion: undefined }))
                  }}
                  etiqueta="Sede de partidos"
                  disabled={bloqueado || soloBalones}
                />
                {proveedores.length > 0 && !bloqueado && !soloBalones && (
                  <SecondaryButton type="button" onClick={() => setMostrandoSelector(true)} className="h-9 px-3 text-xs">
                    Importar de federación
                  </SecondaryButton>
                )}
              </div>
            </FormField>

            <FormField label="Estado *" htmlFor={`${idPrefix}-estado`} tonoEtiqueta="club">
              <div className="relative">
                <span
                  className={`pointer-events-none absolute left-3 top-1/2 h-2.5 w-2.5 -translate-y-1/2 rounded-full ${
                    creando || pabellon.disponible ? 'bg-club' : 'bg-danger'
                  }`}
                  aria-hidden="true"
                />
                <select
                  id={`${idPrefix}-estado`}
                  value={creando || pabellon.disponible ? 'activo' : 'inactivo'}
                  disabled={creando || bloqueado || soloBalones || acciones.procesando}
                  onChange={(e) => {
                    if (e.target.value === 'inactivo') acciones.pedirCierre()
                    else void acciones.reabrir()
                  }}
                  className={`${CLASE_CAMPO} pl-9`}
                >
                  <option value="activo">Activo</option>
                  <option value="inactivo">{!creando && !pabellon.disponible && pabellon.cierre_fecha_fin ? `Inactivo (hasta ${pabellon.cierre_fecha_fin})` : 'Inactivo'}</option>
                </select>
              </div>
            </FormField>

            <FormField label="Descripción" htmlFor={`${idPrefix}-descripcion`} tonoEtiqueta="club">
              <textarea
                id={`${idPrefix}-descripcion`}
                value={descripcion}
                onChange={(e) => setDescripcion(e.target.value.slice(0, MAX_DESCRIPCION_PABELLON))}
                maxLength={MAX_DESCRIPCION_PABELLON}
                rows={4}
                disabled={bloqueado || soloBalones}
                className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm font-body text-ink focus:border-club focus:outline-none disabled:bg-marfil disabled:text-text-secondary"
              />
              <p className="-mt-1 text-right text-xs font-body text-text-secondary">
                {descripcion.length}/{MAX_DESCRIPCION_PABELLON}
              </p>
            </FormField>

            {creando && (
              <fieldset className="flex flex-col gap-3 rounded-lg border border-line p-3">
                <legend className="px-1 text-sm font-semibold font-body text-club">Canchas iniciales</legend>
                <FormField label="Número de canchas" htmlFor={`${idPrefix}-num-canchas`}>
                  <select
                    id={`${idPrefix}-num-canchas`}
                    value={numeroCanchas}
                    onChange={(e) => setNumeroCanchas(Number(e.target.value) as 1 | 2)}
                    className={CLASE_CAMPO}
                  >
                    <option value={1}>1 cancha</option>
                    <option value={2}>2 canchas</option>
                  </select>
                </FormField>
                <fieldset className="flex flex-col gap-2">
                  <legend className="mb-1 text-sm font-body font-semibold text-ink">
                    {numeroCanchas === 1 ? 'Balones asignados' : 'Balones asignados · Cancha 1'}
                  </legend>
                  <CamposBalones idPrefix={`${idPrefix}-a`} textos={balonesA} onCambio={(tipo, texto) => setBalonesA({ ...balonesA, [tipo]: texto })} />
                </fieldset>
                {numeroCanchas === 2 && (
                  <fieldset className="flex flex-col gap-2">
                    <legend className="mb-1 text-sm font-body font-semibold text-ink">Balones asignados · Cancha 2</legend>
                    <CamposBalones idPrefix={`${idPrefix}-b`} textos={balonesB} onCambio={(tipo, texto) => setBalonesB({ ...balonesB, [tipo]: texto })} />
                  </fieldset>
                )}
                <p className="text-xs font-body text-text-secondary">Los balones V5000 solo se usan con equipos de liga Nacional — déjalo vacío si no aplica.</p>
              </fieldset>
            )}
          </form>

          {(error || acciones.error) && (
            <p role="alert" className="text-sm font-body text-danger">
              {error ?? acciones.error}
            </p>
          )}

          {!creando && (
            <section aria-label="Canchas del pabellón" className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="font-body text-base font-bold text-ink">Canchas del pabellón ({canchas.length})</h3>
                {!soloLectura && !soloBalones && (
                  <PrimaryButton type="button" onClick={() => setAnadiendoCancha(true)} className="flex h-9 items-center gap-1.5 px-3 text-sm">
                    <Plus size={16} aria-hidden="true" />
                    Añadir cancha
                  </PrimaryButton>
                )}
              </div>
              {canchas.length === 0 ? (
                <p className="rounded-lg border border-line p-3 text-sm font-body text-text-secondary">Este pabellón todavía no tiene canchas.</p>
              ) : (
                <ul className="flex flex-col gap-2 rounded-lg border border-line p-2">
                  {canchas.map((cancha) => (
                    <li key={cancha.id}>
                      <button
                        type="button"
                        onClick={() => setCanchaAbiertaId(cancha.id)}
                        aria-label={`Abrir ${cancha.nombre}`}
                        className="flex w-full items-center gap-3 rounded-lg border border-line bg-surface p-3 text-left hover:bg-marfil"
                      >
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-club/10 text-club" aria-hidden="true">
                          <LayoutGrid size={18} />
                        </span>
                        <span className="min-w-0 flex-1 truncate font-body text-sm font-semibold text-ink">{cancha.nombre}</span>
                        <EstadoCancha cancha={cancha} avisosBalones={avisosBalones} />
                        <ChevronRight size={18} className="shrink-0 text-club" aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          {!creando && <ChecklistPabellon pabellonId={pabellon.id} pabellonNombre={pabellon.nombre} items={pabellon.checklist} soloLectura={soloLectura || soloBalones} />}
        </div>
      </Modal>

      {acciones.modalCierre}

      {mostrandoSelector && (
        <SelectorDireccionFederacion
          proveedores={proveedores}
          onCerrar={() => setMostrandoSelector(false)}
          onSeleccionado={({ direccion: direccionElegida, proveedorId, externalId }) => {
            setDireccion(direccionElegida)
            setProveedorDireccionId(proveedorId)
            setPabellonExternoId(externalId)
            setMostrandoSelector(false)
          }}
        />
      )}

      {canchaAbierta && (
        <Modal titulo={canchaAbierta.nombre} onCerrar={() => setCanchaAbiertaId(null)} ancho="sm" conCerrar>
          <div className="pr-8">
            <FilaCancha cancha={canchaAbierta} soloLectura={soloLectura} soloBalones={soloBalones} />
          </div>
        </Modal>
      )}

      {anadiendoCancha && pabellon && (
        <Modal titulo="Añadir cancha" onCerrar={() => setAnadiendoCancha(false)} ancho="md" conCerrar>
          <div className="pr-8">
            <FormularioCancha pabellonId={pabellon.id} abierto onListo={() => setAnadiendoCancha(false)} />
          </div>
        </Modal>
      )}
    </>
  )
}
