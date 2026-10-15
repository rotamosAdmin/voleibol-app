'use client'

import { useEffect, useRef, useState } from 'react'
import { Handshake } from 'lucide-react'
import Modal from '@/components/ui/Modal'
import PrimaryButton from '@/components/ui/PrimaryButton'
import type { PatrocinadorContacto } from '@/lib/patrocinadores'
import LineasContactoPatrocinador from './LineasContactoPatrocinador'

type Disposicion = { columnas: 1 | 2 | 3; ancho: 'md' | 'xl' | '2xl' }

/**
 * Columnas de la modal según cuántos patrocinadores hay: hasta 3, una (la
 * lista vertical del mockup); de 4 a 6, dos; desde 7, tres — la modal se
 * ensancha con ellas para no obligar a un scroll largo en escritorio. En
 * móvil siempre una; dos desde `md` y tres desde `lg`.
 */
export function disposicionPatrocinadores(cuantos: number): Disposicion {
  if (cuantos <= 3) return { columnas: 1, ancho: 'md' }
  if (cuantos <= 6) return { columnas: 2, ancho: 'xl' }
  return { columnas: 3, ancho: '2xl' }
}

const CLASE_COLUMNAS: Record<Disposicion['columnas'], string> = {
  1: '',
  2: 'md:grid-cols-2',
  3: 'md:grid-cols-2 lg:grid-cols-3',
}

/**
 * «Patrocinadores» de la cabecera (feature #814, mockups
 * `public/Mocks/ads/Ajustes_Patrocinadores_Desktop.png` — botón, a la
 * izquierda del usuario — y `Patrocinadores_Vista_Mobile.png` — botón en
 * móvil y modal): `Handshake` con el rótulo debajo (en móvil, solo el
 * icono); abre una modal con los
 * patrocinadores activos en su orden — logotipo, nombre, descripción y
 * contacto, con la «Acción de contacto» configurada como enlace —, que se
 * cierra con la `X`, «Cerrar», Escape o pulsando fuera. Al abrirla, el foco
 * va al título; al cerrarla, vuelve al botón. Con muchos patrocinadores,
 * en filas y columnas (`disposicionPatrocinadores`).
 *
 * Lo monta `PatrocinadoresCabecera`, solo con patrocinadores activos.
 */
export default function BotonPatrocinadores({ patrocinadores }: { patrocinadores: PatrocinadorContacto[] }) {
  const [abierto, setAbierto] = useState(false)
  const botonRef = useRef<HTMLButtonElement>(null)
  const tituloRef = useRef<HTMLHeadingElement>(null)
  const { columnas, ancho } = disposicionPatrocinadores(patrocinadores.length)

  useEffect(() => {
    if (abierto) tituloRef.current?.focus()
  }, [abierto])

  function cerrar() {
    setAbierto(false)
    botonRef.current?.focus()
  }

  return (
    <>
      <button
        ref={botonRef}
        type="button"
        aria-haspopup="dialog"
        aria-label="Patrocinadores"
        onClick={() => setAbierto(true)}
        className="flex h-9 w-9 shrink-0 flex-col items-center justify-center gap-1 rounded-full text-white hover:bg-white/10 md:h-[72px] md:w-auto md:rounded-none md:px-3"
      >
        <Handshake size={22} strokeWidth={1.75} aria-hidden="true" />
        {/* En móvil solo el icono: el rótulo no cabe junto al club y el perfil. */}
        <span className="hidden font-body text-xs leading-none md:block" aria-hidden="true">
          Patrocinadores
        </span>
      </button>

      {abierto && (
        <Modal
          titulo="Patrocinadores"
          onCerrar={cerrar}
          ancho={ancho}
          conCerrar
          cabecera={
            <div className="border-b border-line pb-4 pr-8">
              <div className="flex items-center gap-3">
                <Handshake size={28} strokeWidth={1.75} className="shrink-0 text-club" aria-hidden="true" />
                <h2
                  ref={tituloRef}
                  tabIndex={-1}
                  className="font-display text-xl font-bold uppercase tracking-wide text-ink focus:outline-none"
                >
                  Patrocinadores
                </h2>
              </div>
              <p className="mt-2 font-body text-sm text-text-secondary">
                Nuestros patrocinadores hacen posible el desarrollo del club.
              </p>
            </div>
          }
        >
          <ul className={`grid gap-x-8 ${CLASE_COLUMNAS[columnas]}`}>
            {patrocinadores.map((patrocinador) => (
              <FilaPatrocinador key={patrocinador.id} patrocinador={patrocinador} />
            ))}
          </ul>
          <PrimaryButton type="button" onClick={cerrar} className="mt-4 w-full">
            Cerrar
          </PrimaryButton>
        </Modal>
      )}
    </>
  )
}

function FilaPatrocinador({ patrocinador }: { patrocinador: PatrocinadorContacto }) {
  const { nombre, descripcion, logoUrl, web, destinoLogo } = patrocinador
  const imagen = (
    // eslint-disable-next-line @next/next/no-img-element -- logotipo guardado en Storage
    <img src={logoUrl} alt={nombre} className="max-h-full max-w-full object-contain" />
  )
  return (
    <li className="flex items-start gap-4 border-b border-line py-4">
      <div className="flex h-16 w-24 shrink-0 items-center justify-center sm:w-28">
        {destinoLogo === 'web' ? (
          <a href={web} target="_blank" rel="noopener noreferrer" className="flex h-full max-w-full items-center justify-center">
            {imagen}
            <span className="sr-only"> (se abre en una pestaña nueva)</span>
          </a>
        ) : (
          imagen
        )}
      </div>
      <div className="min-w-0 flex-1">
        <p className="font-body text-base font-semibold text-ink">{nombre}</p>
        {descripcion && <p className="mt-0.5 font-body text-sm text-text-secondary">{descripcion}</p>}
        <LineasContactoPatrocinador patrocinador={patrocinador} conEnlace />
      </div>
    </li>
  )
}
