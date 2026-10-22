'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Building2, MapPin } from 'lucide-react'
import FormField from '@/components/ui/FormField'
import Interruptor from '@/components/ui/Interruptor'
import Modal from '@/components/ui/Modal'
import SecondaryButton from '@/components/ui/SecondaryButton'
import { motivoImagenNoValida } from '@/lib/formatoImagenClub'
import { resumenFaltantesPabellon } from '@/lib/pabellones/faltantes'
import { MAX_DESCRIPCION_PABELLON, TIPOS_PABELLON, validarNombrePabellon, type TipoPabellon } from '@/lib/pabellones/tipos'
import { reducirImagenClub } from '@/lib/reducirImagenClub'
import { actualizarPabellon, cambiarImagenPabellon, crearPabellon } from './actions'
import { type ProveedorFederacionOpcion } from './pabellonesComun'
import ChecklistPabellon from './ChecklistPabellon'
import { balonesDeTextos, type TextosBalones } from './CamposBalones'
import FilaCancha from './FilaCancha'
import FormularioCancha from './FormularioCancha'
import type { PabellonPantalla } from './modelo'
import SelectorDireccionFederacion from './SelectorDireccionFederacion'
import { useAccionesPabellon } from './useAccionesPabellon'
import AvisoAtencionPabellon from './panel/AvisoAtencionPabellon'
import { CabeceraPanelPabellon, PiePanelPabellon } from './panel/CabeceraYPiePanel'
import CanchasInicialesPabellon from './panel/CanchasInicialesPabellon'
import { CLASE_CAMPO, CLASE_CAMPO_ERROR } from './panel/estilos'
import ImagenPabellon from './panel/ImagenPabellon'
import ListaCanchasPabellon from './panel/ListaCanchasPabellon'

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

  const cabecera = <CabeceraPanelPabellon creando={creando} bloqueado={bloqueado} onCerrar={onCerrar} />

  const pie = !bloqueado && (
    <PiePanelPabellon
      creando={creando}
      idFormulario={`${idPrefix}-formulario`}
      procesando={acciones.procesando}
      guardando={guardando}
      soloBalones={soloBalones}
      onBorrar={acciones.borrar}
    />
  )

  return (
    <>
      <Modal titulo={creando ? 'Nuevo pabellón' : `Pabellón ${pabellon.nombre}`} ancho="xl" onCerrar={onCerrar} cabecera={cabecera} pie={pie || undefined}>
        <div className="flex min-w-0 flex-col gap-4">
          {resumen && resumen.canchasAfectadas > 0 && (
            <AvisoAtencionPabellon
              resumen={resumen}
              incidenciasBalones={incidenciasBalones}
              nombreCancha={nombreCancha}
              enlaceOperaciones={enlaceOperaciones}
              verDetalles={verDetalles}
              onAlternarDetalles={() => setVerDetalles((v) => !v)}
            />
          )}

          <ImagenPabellon imagen={imagenMostrada} nombre={nombre} editable={!bloqueado && !soloBalones} procesando={procesandoImagen} onElegir={(a) => void elegirImagen(a)} />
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
              <CanchasInicialesPabellon
                idPrefix={idPrefix}
                numeroCanchas={numeroCanchas}
                onCambiarNumero={setNumeroCanchas}
                balonesA={balonesA}
                balonesB={balonesB}
                onCambiarBalonesA={setBalonesA}
                onCambiarBalonesB={setBalonesB}
              />
            )}
          </form>

          {(error || acciones.error) && (
            <p role="alert" className="text-sm font-body text-danger">
              {error ?? acciones.error}
            </p>
          )}

          {!creando && (
            <ListaCanchasPabellon
              canchas={canchas}
              avisosBalones={avisosBalones}
              puedeAnadir={!soloLectura && !soloBalones}
              onAbrir={setCanchaAbiertaId}
              onAnadir={() => setAnadiendoCancha(true)}
            />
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
