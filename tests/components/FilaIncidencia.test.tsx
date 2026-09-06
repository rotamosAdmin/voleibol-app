import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { ComponentProps } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import FilaIncidencia from '@/app/admin/incidencias/FilaIncidencia'
import { actualizarEstadoIncidencia } from '@/app/admin/incidencias/actions'

// Migrado a Server Action en la techdebt #118: el componente llama a
// actualizarEstadoIncidencia() (app/admin/incidencias/actions.ts) en vez de
// al SDK de Supabase directamente.

const routerRefresh = vi.fn()

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: routerRefresh }),
}))

vi.mock('@/app/admin/incidencias/actions', () => ({
  actualizarEstadoIncidencia: vi.fn(),
}))

type Incidencia = ComponentProps<typeof FilaIncidencia>['incidencia']

const INCIDENCIA_ABIERTA: Incidencia = {
  id: 'incidencia-1',
  tipo: 'material',
  descripcion: 'Falta una red',
  fotoUrl: null,
  fotoError: null,
  estado: 'abierta',
  fechaHora: '2026-09-05T18:00:00+02:00',
  resueltaEn: null,
  resueltaPorNombre: null,
  reportadoPor: 'Ana Ruiz',
  contexto: 'Alevín A · Benlliure · Pista 1',
}

function renderFila(incidencia = INCIDENCIA_ABIERTA) {
  return render(<FilaIncidencia incidencia={incidencia} />)
}

describe('FilaIncidencia — alternar estado', () => {
  beforeEach(() => {
    routerRefresh.mockClear()
    vi.mocked(actualizarEstadoIncidencia).mockReset()
  })

  it('abierta: "Marcar resuelta" llama a la Server Action con "resuelta" y cambia la etiqueta', async () => {
    const usuario = userEvent.setup()
    vi.mocked(actualizarEstadoIncidencia).mockResolvedValue({ ok: true })
    renderFila()

    await usuario.click(screen.getByRole('button', { name: 'Marcar resuelta' }))

    await screen.findByRole('button', { name: 'Reabrir' })
    expect(screen.getByText('Resuelta')).toBeInTheDocument()
    expect(routerRefresh).toHaveBeenCalled()
    expect(actualizarEstadoIncidencia).toHaveBeenCalledWith('incidencia-1', 'resuelta')
  })

  it('resuelta: "Reabrir" llama a la Server Action con "abierta" y cambia la etiqueta', async () => {
    const usuario = userEvent.setup()
    vi.mocked(actualizarEstadoIncidencia).mockResolvedValue({ ok: true })
    renderFila({ ...INCIDENCIA_ABIERTA, estado: 'resuelta' })

    await usuario.click(screen.getByRole('button', { name: 'Reabrir' }))

    await screen.findByRole('button', { name: 'Marcar resuelta' })
    expect(actualizarEstadoIncidencia).toHaveBeenCalledWith('incidencia-1', 'abierta')
  })

  it('con error, muestra el mensaje y no cambia la etiqueta', async () => {
    const usuario = userEvent.setup()
    vi.mocked(actualizarEstadoIncidencia).mockResolvedValue({
      ok: false,
      error: 'No se ha podido actualizar: fallo de red',
    })
    renderFila()

    await usuario.click(screen.getByRole('button', { name: 'Marcar resuelta' }))

    expect(await screen.findByText('No se ha podido actualizar: fallo de red')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Marcar resuelta' })).toBeInTheDocument()
    expect(routerRefresh).not.toHaveBeenCalled()
  })
})

describe('FilaIncidencia — foto', () => {
  it('con fotoUrl, muestra la miniatura y al hacer clic abre la vista ampliada', async () => {
    const usuario = userEvent.setup()
    renderFila({ ...INCIDENCIA_ABIERTA, fotoUrl: 'https://ejemplo.test/foto.jpg' })

    expect(screen.getAllByAltText('Foto de la incidencia')).toHaveLength(1)
    await usuario.click(screen.getByRole('button', { name: 'Ver foto en grande' }))

    expect(screen.getByAltText('Foto de la incidencia ampliada')).toBeInTheDocument()
  })

  it('sin fotoUrl, no muestra ninguna miniatura', () => {
    renderFila({ ...INCIDENCIA_ABIERTA, fotoUrl: null })

    expect(screen.queryByAltText('Foto de la incidencia')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Ver foto en grande' })).not.toBeInTheDocument()
  })

  it('con fotoError, muestra el aviso de que la foto no llegó', () => {
    renderFila({ ...INCIDENCIA_ABIERTA, fotoError: 'timeout al subir' })

    expect(screen.getByText('Quiso adjuntar una foto pero no llegó: timeout al subir')).toBeInTheDocument()
  })
})
