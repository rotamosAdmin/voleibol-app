import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ModalCompeticion from '@/app/admin/temporadas/[id]/ModalCompeticion'
import type { CompeticionRow, ClasificacionRow } from '@/app/admin/temporadas/[id]/CompeticionesDeTemporada'
import { sincronizarCompeticionAction } from '@/app/admin/temporadas/competicionesActions'

// DataTable (Clasificación) llama a useRouter() incondicionalmente aunque no
// se use `filaHref` aquí — mismo mock que PartidosDeTemporada.test.tsx.
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}))

vi.mock('@/app/admin/temporadas/competicionesActions', () => ({
  sincronizarCompeticionAction: vi.fn(),
}))

const COMPETICION_FMVB: CompeticionRow = {
  id: 'comp-1',
  equipoId: 'equipo-1',
  equipoNombre: 'Infantil A',
  proveedorId: 'prov-fmvb',
  proveedorNombre: 'FMVB',
  proveedorCode: 'fmvb',
  categoria: 'Infantil',
  genero: 'Femenino',
  division: 'Primera',
  grupo: '3',
  nombre: null,
  estadoSync: 'error',
  ultimaSincronizacionEn: null,
  ultimoError: 'La API no respondió',
}

const COMPETICION_MANUAL: CompeticionRow = {
  ...COMPETICION_FMVB,
  id: 'comp-2',
  proveedorId: 'prov-manual',
  proveedorNombre: 'Manual',
  proveedorCode: 'manual',
  estadoSync: 'pendiente',
  ultimoError: null,
}

const CLASIFICACION: ClasificacionRow[] = [
  { competicionId: COMPETICION_FMVB.id, equipoNombre: 'Rival FC', equipoId: null, posicion: 1, puntos: 10, partidosJugados: 5, partidosGanados: 5, partidosPerdidos: 0 },
]

describe('ModalCompeticion (issue #359)', () => {
  beforeEach(() => {
    vi.mocked(sincronizarCompeticionAction).mockReset()
  })

  it('muestra el último error de sincronización', () => {
    render(<ModalCompeticion competicion={COMPETICION_FMVB} clasificacion={[]} onCerrar={vi.fn()} onSincronizado={vi.fn()} temporadaCerrada={false} />)

    expect(screen.getByText('La API no respondió')).toBeInTheDocument()
  })

  it('sin clasificación, muestra el estado vacío', () => {
    render(<ModalCompeticion competicion={COMPETICION_FMVB} clasificacion={[]} onCerrar={vi.fn()} onSincronizado={vi.fn()} temporadaCerrada={false} />)

    expect(screen.getByText('Sin clasificación')).toBeInTheDocument()
  })

  it('con clasificación, la muestra en la tabla', () => {
    render(<ModalCompeticion competicion={COMPETICION_FMVB} clasificacion={CLASIFICACION} onCerrar={vi.fn()} onSincronizado={vi.fn()} temporadaCerrada={false} />)

    expect(screen.getByText('Rival FC')).toBeInTheDocument()
    expect(screen.getByText('10')).toBeInTheDocument()
  })

  it('oculta "Sincronizar ahora" para proveedor manual', () => {
    render(<ModalCompeticion competicion={COMPETICION_MANUAL} clasificacion={[]} onCerrar={vi.fn()} onSincronizado={vi.fn()} temporadaCerrada={false} />)

    expect(screen.queryByRole('button', { name: /Sincronizar ahora/i })).not.toBeInTheDocument()
  })

  it('issue #361: con la temporada cerrada, oculta "Sincronizar ahora" aunque el proveedor no sea manual', () => {
    render(<ModalCompeticion competicion={COMPETICION_FMVB} clasificacion={[]} onCerrar={vi.fn()} onSincronizado={vi.fn()} temporadaCerrada={true} />)

    expect(screen.queryByRole('button', { name: /Sincronizar ahora/i })).not.toBeInTheDocument()
  })

  it('sincroniza y avisa al padre cuando termina bien', async () => {
    const usuario = userEvent.setup()
    const onSincronizado = vi.fn()
    vi.mocked(sincronizarCompeticionAction).mockResolvedValue({ ok: true })
    render(<ModalCompeticion competicion={COMPETICION_FMVB} clasificacion={[]} onCerrar={vi.fn()} onSincronizado={onSincronizado} temporadaCerrada={false} />)

    await usuario.click(screen.getByRole('button', { name: /Sincronizar ahora/i }))

    await waitFor(() => expect(onSincronizado).toHaveBeenCalled())
    expect(sincronizarCompeticionAction).toHaveBeenCalledWith(COMPETICION_FMVB.id)
  })

  it('si falla la sincronización, muestra el error sin cerrar', async () => {
    const usuario = userEvent.setup()
    const onSincronizado = vi.fn()
    vi.mocked(sincronizarCompeticionAction).mockResolvedValue({ ok: false, error: 'No se ha podido sincronizar: timeout' })
    render(<ModalCompeticion competicion={COMPETICION_FMVB} clasificacion={[]} onCerrar={vi.fn()} onSincronizado={onSincronizado} temporadaCerrada={false} />)

    await usuario.click(screen.getByRole('button', { name: /Sincronizar ahora/i }))

    await waitFor(() => expect(screen.getByText(/No se ha podido sincronizar: timeout/)).toBeInTheDocument())
    expect(onSincronizado).not.toHaveBeenCalled()
  })
})
