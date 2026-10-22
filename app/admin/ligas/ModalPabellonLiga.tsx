'use client'

import { useState } from 'react'
import FormField from '@/components/ui/FormField'
import Modal from '@/components/ui/Modal'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import type { PabellonClubOpcion, PabellonLiga } from '@/lib/ligas/edicionLiga'
import {
  CANCHA_1_POR_DEFECTO,
  CANCHA_2_POR_DEFECTO,
  validarPabellonExterno,
  type ErroresPabellonExterno,
} from '@/lib/ligas/pabellonesLiga'
import { anadirPabellonDelClubLiga, guardarPabellonExternoLiga } from './edicionLigaActions'
import { type ResultadoEdicionLiga } from './ligasComun'

const CLASE_CAMPO =
  'h-11 w-full rounded-lg border bg-surface px-3 text-sm font-body text-ink focus:border-club focus:outline-none'

type Origen = 'club' | 'externo'

/**
 * Alta de un pabellón de la edición (del club o externo) y edición de uno
 * externo (feature #829). El del club se elige de Administración › Pabellones
 * con sus canchas reales (la segunda es opcional: hay pabellones de pista
 * única); el externo existe solo dentro de la liga y lleva nombre, dirección
 * y el nombre de sus dos canchas.
 */
export default function ModalPabellonLiga({
  edicionId,
  pabellon,
  pabellonesClub,
  onGuardado,
  onCerrar,
}: {
  edicionId: string
  /** `null`: alta. Con valor, es un pabellón externo que se edita. */
  pabellon: PabellonLiga | null
  pabellonesClub: PabellonClubOpcion[]
  onGuardado: (mensaje: string) => void
  onCerrar: () => void
}) {
  const [origen, setOrigen] = useState<Origen>(pabellon ? 'externo' : pabellonesClub.length > 0 ? 'club' : 'externo')
  const [pabellonId, setPabellonId] = useState(pabellonesClub[0]?.id ?? '')
  const canchasIniciales = pabellonesClub[0]?.canchas ?? []
  const [cancha1Id, setCancha1Id] = useState(canchasIniciales[0]?.id ?? '')
  const [cancha2Id, setCancha2Id] = useState(canchasIniciales[1]?.id ?? '')
  const [nombre, setNombre] = useState(pabellon?.nombre ?? '')
  const [direccion, setDireccion] = useState(pabellon?.direccion ?? '')
  const [cancha1Nombre, setCancha1Nombre] = useState(pabellon?.canchas[0] ?? CANCHA_1_POR_DEFECTO)
  const [cancha2Nombre, setCancha2Nombre] = useState(pabellon?.canchas[1] ?? CANCHA_2_POR_DEFECTO)
  const [errores, setErrores] = useState<ErroresPabellonExterno>({})
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const elegido = pabellonesClub.find((p) => p.id === pabellonId)

  function elegirPabellon(id: string) {
    setPabellonId(id)
    const canchas = pabellonesClub.find((p) => p.id === id)?.canchas ?? []
    setCancha1Id(canchas[0]?.id ?? '')
    setCancha2Id(canchas[1]?.id ?? '')
  }

  function editar(campo: keyof ErroresPabellonExterno, poner: (valor: string) => void, valor: string) {
    poner(valor)
    if (errores[campo]) setErrores(({ [campo]: _quitado, ...resto }) => resto)
  }

  async function guardar(evento: React.FormEvent) {
    evento.preventDefault()
    if (guardando) return
    setError(null)
    let envio: () => Promise<ResultadoEdicionLiga>
    if (origen === 'club') {
      if (!pabellonId || !cancha1Id) {
        setError('Elige un pabellón y su primera cancha.')
        return
      }
      if (cancha2Id && cancha2Id === cancha1Id) {
        setError('Las dos canchas deben ser distintas.')
        return
      }
      envio = () => anadirPabellonDelClubLiga(edicionId, pabellonId, cancha1Id, cancha2Id || null)
    } else {
      const validacion = validarPabellonExterno({ nombre, direccion, cancha1Nombre, cancha2Nombre })
      if (!validacion.ok) {
        setErrores(validacion.errores)
        return
      }
      envio = () => guardarPabellonExternoLiga(edicionId, pabellon?.id ?? null, validacion.pabellon)
    }
    setGuardando(true)
    try {
      const respuesta = await envio()
      if (respuesta.ok) {
        onGuardado(pabellon ? 'Pabellón actualizado.' : 'Pabellón añadido.')
        return
      }
      setError(respuesta.error)
      if (respuesta.errores) setErrores(respuesta.errores)
    } catch {
      setError('No se han podido guardar los cambios. Comprueba la conexión e inténtalo de nuevo.')
    } finally {
      setGuardando(false)
    }
  }

  function campoTexto(id: string, etiqueta: string, campo: keyof ErroresPabellonExterno, valor: string, poner: (valor: string) => void) {
    return (
      <FormField label={`${etiqueta} *`} htmlFor={id} error={errores[campo]}>
        <input
          id={id}
          value={valor}
          aria-invalid={!!errores[campo]}
          onChange={(e) => editar(campo, poner, e.target.value)}
          className={`${CLASE_CAMPO} ${errores[campo] ? 'border-danger' : 'border-line'}`}
        />
      </FormField>
    )
  }

  const sinPabellonesClub = origen === 'club' && pabellonesClub.length === 0

  return (
    <Modal titulo={pabellon ? 'Editar pabellón' : 'Añadir pabellón'} onCerrar={() => !guardando && onCerrar()} ancho="md" conCerrar>
      <form onSubmit={guardar} noValidate className="flex flex-col gap-4">
        {!pabellon && (
          <FormField label="Tipo de pabellón *" htmlFor="pabellon-origen">
            <select id="pabellon-origen" value={origen} onChange={(e) => setOrigen(e.target.value as Origen)} className={`${CLASE_CAMPO} border-line`}>
              <option value="club">Pabellón del club</option>
              <option value="externo">Pabellón externo</option>
            </select>
          </FormField>
        )}

        {origen === 'club' ? (
          <>
            <FormField
              label="Pabellón *"
              htmlFor="pabellon-club"
              helper={sinPabellonesClub ? 'El club no tiene pabellones dados de alta.' : 'Los de Administración › Pabellones.'}
            >
              <select
                id="pabellon-club"
                value={pabellonId}
                disabled={sinPabellonesClub}
                onChange={(e) => elegirPabellon(e.target.value)}
                className={`${CLASE_CAMPO} border-line`}
              >
                {pabellonesClub.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nombre}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="Primera cancha *" htmlFor="pabellon-cancha-1">
              <select id="pabellon-cancha-1" value={cancha1Id} onChange={(e) => setCancha1Id(e.target.value)} className={`${CLASE_CAMPO} border-line`}>
                {(elegido?.canchas ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nombre}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="Segunda cancha" htmlFor="pabellon-cancha-2" helper="Opcional si el pabellón tiene una sola pista.">
              <select id="pabellon-cancha-2" value={cancha2Id} onChange={(e) => setCancha2Id(e.target.value)} className={`${CLASE_CAMPO} border-line`}>
                <option value="">Sin segunda cancha</option>
                {(elegido?.canchas ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nombre}
                  </option>
                ))}
              </select>
            </FormField>
          </>
        ) : (
          <>
            {campoTexto('pabellon-nombre', 'Nombre', 'nombre', nombre, setNombre)}
            {campoTexto('pabellon-direccion', 'Dirección', 'direccion', direccion, setDireccion)}
            {campoTexto('pabellon-cancha1', 'Primera cancha', 'cancha1Nombre', cancha1Nombre, setCancha1Nombre)}
            {campoTexto('pabellon-cancha2', 'Segunda cancha', 'cancha2Nombre', cancha2Nombre, setCancha2Nombre)}
          </>
        )}

        {error && (
          <p role="alert" className="text-sm font-body text-danger">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <SecondaryButton type="button" onClick={onCerrar} disabled={guardando}>
            Cancelar
          </SecondaryButton>
          <PrimaryButton type="submit" disabled={guardando || sinPabellonesClub}>
            {guardando ? 'Guardando…' : 'Guardar'}
          </PrimaryButton>
        </div>
      </form>
    </Modal>
  )
}
