import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import MensajeEntrenadorEditable from '@/components/entrenador/MensajeEntrenadorEditable'
import type { ComunicadoVigenteEntrenador, EquipoEntrenador } from '@/lib/entrenador/gestionarMensajeEquipo'

const EQUIPOS: EquipoEntrenador[] = [
  { id: 'cadete', nombre: 'Cadete Negro' },
  { id: 'juvenil', nombre: 'Juvenil Verde' },
  { id: 'infantil', nombre: 'Infantil A' },
]

const PARA_TODOS: ComunicadoVigenteEntrenador = {
  id: 'm1',
  titulo: 'Camiseta blanca',
  contenido: 'Llevar camiseta blanca. El calentamiento comenzará 15 minutos antes del inicio.',
  publicadoEn: '2025-09-22T08:00:00.000Z',
  // Inicio exclusivo del 6 oct en Madrid → vigente hasta el 5 oct inclusive.
  expiraEn: '2025-10-05T22:00:00.000Z',
  equipoIds: ['cadete', 'juvenil', 'infantil'],
}

const SOLO_INFANTIL: ComunicadoVigenteEntrenador = {
  id: 'm2',
  titulo: 'Cambio de pista',
  contenido: 'Hoy entrenamos en la pista 2.',
  publicadoEn: '2025-09-23T08:00:00.000Z',
  expiraEn: null,
  equipoIds: ['infantil'],
}

const noGuardar = vi.fn(async () => ({ ok: true as const, id: 'x' }))

describe('MensajeEntrenadorEditable', () => {
  it('con "Todos los equipos" muestra el comunicado vigente más reciente, con su contador, fecha y destinatarios', () => {
    render(<MensajeEntrenadorEditable equipos={EQUIPOS} comunicados={[SOLO_INFANTIL, PARA_TODOS]} onGuardar={noGuardar} />)

    expect(screen.getByText('Mensaje del entrenador')).toBeInTheDocument()
    expect(screen.getByText('Activo')).toBeInTheDocument()
    expect(screen.getByText('Cambio de pista')).toBeInTheDocument()
    expect(screen.getByText(`${SOLO_INFANTIL.contenido.length}/300`)).toBeInTheDocument()
    expect(screen.getByText('· Infantil A')).toBeInTheDocument()
  })

  it('al elegir un equipo en el selector muestra el comunicado de ese equipo', () => {
    render(<MensajeEntrenadorEditable equipos={EQUIPOS} comunicados={[SOLO_INFANTIL, PARA_TODOS]} onGuardar={noGuardar} />)

    fireEvent.change(screen.getByLabelText('Equipos destinatarios'), { target: { value: 'cadete' } })

    expect(screen.getByText('Camiseta blanca')).toBeInTheDocument()
    expect(screen.getByText('· Todos los equipos')).toBeInTheDocument()
    expect(screen.getByText(/Hasta 5 oct/)).toBeInTheDocument()
  })

  it('sin comunicado vigente muestra el EmptyState y no el badge "Activo"', () => {
    render(<MensajeEntrenadorEditable equipos={EQUIPOS} comunicados={[]} onGuardar={noGuardar} />)

    expect(screen.getByText('Sin mensaje activo')).toBeInTheDocument()
    expect(screen.queryByText('Activo')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Nuevo mensaje/ })).toBeInTheDocument()
  })

  it('sin equipos muestra el EmptyState y ninguna acción', () => {
    render(<MensajeEntrenadorEditable equipos={[]} comunicados={[]} onGuardar={noGuardar} />)

    expect(screen.getByText('Sin equipo asignado')).toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('"Editar mensaje" abre el editor precargado con el comunicado visible, sus destinatarios y su vigencia', () => {
    render(<MensajeEntrenadorEditable equipos={EQUIPOS} comunicados={[PARA_TODOS]} onGuardar={noGuardar} />)

    fireEvent.click(screen.getByRole('button', { name: /Editar mensaje/ }))

    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByLabelText('Título')).toHaveValue('Camiseta blanca')
    expect(screen.getByLabelText('Contenido')).toHaveValue(PARA_TODOS.contenido)
    expect(screen.getByLabelText('Válido hasta (opcional)')).toHaveValue('2025-10-05')
    expect(screen.getByRole('checkbox', { name: 'Todos los equipos' })).toBeChecked()
    expect(screen.getByText('Guardar sustituye el mensaje activo de los equipos marcados.')).toBeInTheDocument()
  })

  it('guarda con los equipos marcados y la vigencia opcional, y avisa al terminar', async () => {
    const onGuardar = vi.fn(async () => ({ ok: true as const, id: 'nuevo' }))
    const onGuardado = vi.fn()
    render(<MensajeEntrenadorEditable equipos={EQUIPOS} comunicados={[]} onGuardar={onGuardar} onGuardado={onGuardado} />)

    fireEvent.click(screen.getByRole('button', { name: /Nuevo mensaje/ }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Todos los equipos' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Juvenil Verde' }))
    fireEvent.change(screen.getByLabelText('Título'), { target: { value: ' Convocatoria ' } })
    fireEvent.change(screen.getByLabelText('Contenido'), { target: { value: 'Trae la equipación' } })
    expect(screen.getByText('18/300')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Guardar mensaje/ }))

    await waitFor(() => expect(onGuardado).toHaveBeenCalled())
    expect(onGuardar).toHaveBeenCalledWith({
      equipoIds: ['juvenil'],
      titulo: 'Convocatoria',
      contenido: 'Trae la equipación',
      expiraFecha: null,
    })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('no guarda sin destinatarios y muestra el error del servidor si falla', async () => {
    const onGuardar = vi.fn(async () => ({ ok: false as const, error: 'No eres entrenador de este equipo' }))
    render(<MensajeEntrenadorEditable equipos={EQUIPOS} comunicados={[PARA_TODOS]} onGuardar={onGuardar} />)

    fireEvent.click(screen.getByRole('button', { name: /Editar mensaje/ }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Todos los equipos' }))
    fireEvent.click(screen.getByRole('button', { name: /Guardar mensaje/ }))
    expect(screen.getByText('Elige al menos un equipo destinatario.')).toBeInTheDocument()
    expect(onGuardar).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('checkbox', { name: 'Cadete Negro' }))
    fireEvent.click(screen.getByRole('button', { name: /Guardar mensaje/ }))
    expect(await screen.findByText('No eres entrenador de este equipo')).toBeInTheDocument()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })
})
