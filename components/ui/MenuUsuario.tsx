'use client'

import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ChevronDown, LogOut, User } from 'lucide-react'
import type { UsuarioCabecera } from '@/lib/cuentaPropia'

/**
 * Perfil de `AppHeader` (feature #723, mockups
 * `docs/mockups/Player/VistaJugador_Desktop.png` y
 * `docs/mockups/users/responsive/F056_Admin_Mobile_More.png`): círculo con
 * las iniciales, nombre, rol y `ChevronDown` (en móvil, solo el círculo:
 * feature #814); abre un menú con "Mi cuenta"
 * y "Cerrar sesión". Se cierra con Escape (devolviendo el foco al botón),
 * con un clic fuera, con Tab y al elegir una opción; las flechas, Inicio y
 * Fin recorren las opciones. Popover: única excepción con sombra (§Reglas).
 *
 * Bugfix #802: la Server Action de cerrar sesión llega en
 * `usuario.cerrarSesion`, no se importa aquí. `AppHeader` importa este
 * componente y la web pública (`output: "export"`) importa `AppHeader`:
 * una Server Action en ese árbol impide la exportación estática aunque el
 * menú no se pinte (mismo motivo que `actualizarResultado` de
 * `PartidosExplorer`, #728).
 */
export default function MenuUsuario({ usuario }: { usuario: UsuarioCabecera }) {
  const router = useRouter()
  const [abierto, setAbierto] = useState(false)
  const [saliendo, setSaliendo] = useState(false)
  const contenedorRef = useRef<HTMLDivElement>(null)
  const botonRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const idMenu = useId()

  const opciones = () => Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])

  useEffect(() => {
    if (!abierto) return
    menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus()
    function alPulsarFuera(evento: MouseEvent) {
      if (!contenedorRef.current?.contains(evento.target as Node)) setAbierto(false)
    }
    document.addEventListener('mousedown', alPulsarFuera)
    return () => document.removeEventListener('mousedown', alPulsarFuera)
  }, [abierto])

  function cerrar(devolverFoco: boolean) {
    setAbierto(false)
    if (devolverFoco) botonRef.current?.focus()
  }

  function alTeclearBoton(evento: KeyboardEvent<HTMLButtonElement>) {
    if (evento.key === 'ArrowDown' || evento.key === 'ArrowUp') {
      evento.preventDefault()
      setAbierto(true)
    }
  }

  function alTeclearMenu(evento: KeyboardEvent<HTMLDivElement>) {
    const items = opciones()
    const actual = items.indexOf(document.activeElement as HTMLElement)
    const ir = (indice: number) => items[(indice + items.length) % items.length]?.focus()
    switch (evento.key) {
      case 'Escape':
        evento.preventDefault()
        cerrar(true)
        break
      case 'Tab':
        cerrar(false)
        break
      case 'ArrowDown':
        evento.preventDefault()
        ir(actual + 1)
        break
      case 'ArrowUp':
        evento.preventDefault()
        ir(actual - 1)
        break
      case 'Home':
        evento.preventDefault()
        ir(0)
        break
      case 'End':
        evento.preventDefault()
        ir(items.length - 1)
        break
    }
  }

  async function salir() {
    setSaliendo(true)
    await usuario.cerrarSesion()
    setAbierto(false)
    router.push('/login')
    // refresh-cliente: tras una acción de sesión va con `router.push`: la acción no puede recargar la página de destino
    router.refresh()
  }

  return (
    <div ref={contenedorRef} className="relative min-w-0">
      <button
        ref={botonRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={abierto}
        aria-controls={abierto ? idMenu : undefined}
        aria-label={`${usuario.nombre}${usuario.rol ? `, ${usuario.rol}` : ''}: menú de la cuenta`}
        onClick={() => setAbierto((valor) => !valor)}
        onKeyDown={alTeclearBoton}
        className="flex min-w-0 items-center gap-2 rounded-full text-left text-white hover:bg-white/10 md:gap-3 md:rounded-lg md:py-1 md:pl-1 md:pr-2"
      >
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface font-display text-sm font-bold text-club md:h-11 md:w-11 md:text-base">
          {usuario.iniciales}
        </span>
        {/* En móvil solo el círculo: nombre, rol y flecha no caben junto al club. */}
        <span className="hidden min-w-0 max-w-[12rem] leading-tight md:block">
          <span className="block truncate font-body text-sm font-semibold">{usuario.nombre}</span>
          {usuario.rol && <span className="block truncate font-body text-xs text-white/80">{usuario.rol}</span>}
        </span>
        <ChevronDown size={18} className={`hidden shrink-0 transition-transform md:block ${abierto ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>

      {abierto && (
        <div
          ref={menuRef}
          id={idMenu}
          role="menu"
          aria-label="Menú de la cuenta"
          onKeyDown={alTeclearMenu}
          className="absolute right-0 top-full z-40 mt-2 w-56 rounded-lg border border-line bg-surface py-1 shadow-md"
        >
          <Link
            href={usuario.hrefCuenta}
            role="menuitem"
            onClick={() => setAbierto(false)}
            className="flex items-center gap-3 px-4 py-3 font-body text-sm text-ink hover:bg-marfil focus:bg-marfil focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-club"
          >
            <User size={18} strokeWidth={1.75} className="shrink-0 text-club" aria-hidden="true" />
            Mi cuenta
          </Link>
          <button
            type="button"
            role="menuitem"
            onClick={salir}
            disabled={saliendo}
            className="flex w-full items-center gap-3 border-t border-line px-4 py-3 text-left font-body text-sm text-ink hover:bg-marfil focus:bg-marfil focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-club disabled:opacity-60"
          >
            <LogOut size={18} strokeWidth={1.75} className="shrink-0 text-club" aria-hidden="true" />
            {saliendo ? 'Saliendo…' : 'Cerrar sesión'}
          </button>
        </div>
      )}
    </div>
  )
}
