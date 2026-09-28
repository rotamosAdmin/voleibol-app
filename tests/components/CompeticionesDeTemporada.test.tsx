import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import CompeticionesDeTemporada, {
  type CompeticionRow,
  type ProveedorOpcion,
} from '@/app/admin/temporadas/[id]/CompeticionesDeTemporada'
import type { EquipoOpcion } from '@/app/admin/temporadas/[id]/PartidosDeTemporada'
import { sincronizarCompeticionAction, sincronizarTemporadaAction } from '@/app/admin/temporadas/competicionesActions'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}))

// Mismo criterio que PartidosDeTemporada.test.tsx: mockear los sub-componentes
// que traen su propia Server Action para no arrastrarla aquí.
vi.mock('@/app/admin/temporadas/[id]/FormularioCompeticion', () => ({ default: () => <p>formulario-nueva-competicion</p> }))
vi.mock('@/app/admin/temporadas/[id]/ModalCompeticion', () => ({ default: () => <p>modal-competicion</p> }))

vi.mock('@/app/admin/temporadas/competicionesActions', () => ({
  sincronizarCompeticionAction: vi.fn(),
  sincronizarTemporadaAction: vi.fn(),
}))

const TEMPORADA_ID = 'temporada-1'

function selectDeFiltro(etiqueta: string): HTMLSelectElement {
  const candidato = screen.getAllByText(etiqueta).find((el) => el.tagName === 'SPAN')
  const select = candidato?.parentElement?.querySelector('select')
  if (!select) throw new Error(`No se encontró el filtro "${etiqueta}"`)
  return select as HTMLSelectElement
}

const EQUIPO_A: EquipoOpcion = { id: 'equipo-a', nombre: 'Infantil A', entrenadorPrincipalId: null }
const EQUIPO_B: EquipoOpcion = { id: 'equipo-b', nombre: 'Cadete B', entrenadorPrincipalId: null }

const PROVEEDOR_MANUAL: ProveedorOpcion = { id: 'prov-manual', code: 'manual', nombre: 'Manual', tipo: 'manual' }
const PROVEEDOR_FMVB: ProveedorOpcion = { id: 'prov-fmvb', code: 'fmvb', nombre: 'Federación Madrileña de Voleibol', tipo: 'federacion' }

const COMPETICION_MANUAL: CompeticionRow = {
  id: 'comp-1',
  equipoId: EQUIPO_A.id,
  equipoNombre: EQUIPO_A.nombre,
  proveedorId: PROVEEDOR_MANUAL.id,
  proveedorNombre: PROVEEDOR_MANUAL.nombre,
  proveedorCode: PROVEEDOR_MANUAL.code,
  categoria: 'Infantil',
  genero: 'Femenino',
  division: null,
  grupo: null,
  nombre: 'Liga Manual',
  tipoCompeticion: null,
  estadoSync: 'pendiente',
  ultimaSincronizacionEn: null,
  ultimoError: null,
  tienePartidoFinalizado: false,
}

const COMPETICION_FMVB: CompeticionRow = {
  ...COMPETICION_MANUAL,
  id: 'comp-2',
  equipoId: EQUIPO_B.id,
  equipoNombre: EQUIPO_B.nombre,
  proveedorId: PROVEEDOR_FMVB.id,
  proveedorNombre: PROVEEDOR_FMVB.nombre,
  proveedorCode: PROVEEDOR_FMVB.code,
  nombre: 'Liga FMVB',
  estadoSync: 'sincronizado',
}

describe('CompeticionesDeTemporada (issue #359)', () => {
  it('sin equipos en la temporada, muestra el estado vacío sin botón de alta', () => {
    render(<CompeticionesDeTemporada temporadaId={TEMPORADA_ID} competiciones={[]} clasificaciones={[]} equipos={[]} proveedores={[]} catalogo={[]} temporadaCerrada={false} />)

    expect(screen.getByText(/todavía no tiene ningún equipo/i)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Nueva competición/i })).not.toBeInTheDocument()
  })

  it('con equipos pero sin competiciones, ofrece el botón de alta y abre el formulario', async () => {
    const usuario = userEvent.setup()
    render(
      <CompeticionesDeTemporada temporadaId={TEMPORADA_ID} competiciones={[]} clasificaciones={[]} equipos={[EQUIPO_A]} proveedores={[PROVEEDOR_MANUAL]} catalogo={[]} temporadaCerrada={false} />
    )

    expect(screen.getByText(/todavía no hay ninguna competición enlazada/i)).toBeInTheDocument()

    await usuario.click(screen.getAllByRole('button', { name: /Nueva competición/i })[0])
    expect(screen.getByText('formulario-nueva-competicion')).toBeInTheDocument()
  })

  // Issue #513: la columna "Competición" antepone el tipo cuando la
  // competición lo tiene, para que no sea indistinguible de otra con la
  // misma categoría/género/división/grupo (o el mismo nombre) pero de un
  // tipo distinto (p. ej. "Federadas" vs "Copa CAM" en FMVB).
  it('la columna "Competición" antepone el tipo de competición cuando lo hay', () => {
    render(
      <CompeticionesDeTemporada
        temporadaId={TEMPORADA_ID}
        competiciones={[{ ...COMPETICION_FMVB, tipoCompeticion: 'Copa CAM' }]}
        clasificaciones={[]}
        equipos={[EQUIPO_A, EQUIPO_B]}
        proveedores={[PROVEEDOR_MANUAL, PROVEEDOR_FMVB]}
        catalogo={[]}
        temporadaCerrada={false}
      />
    )

    expect(screen.getAllByText('Copa CAM · Liga FMVB').length).toBeGreaterThan(0)
  })

  it('filtra por equipo y por proveedor', async () => {
    const usuario = userEvent.setup()
    render(
      <CompeticionesDeTemporada
        temporadaId={TEMPORADA_ID}
        competiciones={[COMPETICION_MANUAL, COMPETICION_FMVB]}
        clasificaciones={[]}
        equipos={[EQUIPO_A, EQUIPO_B]}
        proveedores={[PROVEEDOR_MANUAL, PROVEEDOR_FMVB]}
        catalogo={[]}
      temporadaCerrada={false}
      />
    )

    // DataTable monta a la vez la fila de escritorio y la tarjeta móvil
    // (oculta por CSS, no por el DOM) — el nombre de la competición aparece
    // en ambas, de ahí `getAllByText` en vez de `getByText`.
    expect(screen.getAllByText('Liga Manual').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Liga FMVB').length).toBeGreaterThan(0)

    await usuario.selectOptions(selectDeFiltro('Equipo'), EQUIPO_A.id)
    expect(screen.getAllByText('Liga Manual').length).toBeGreaterThan(0)
    expect(screen.queryByText('Liga FMVB')).not.toBeInTheDocument()

    await usuario.selectOptions(selectDeFiltro('Equipo'), 'todos')
    await usuario.selectOptions(selectDeFiltro('Proveedor'), PROVEEDOR_FMVB.id)
    expect(screen.queryByText('Liga Manual')).not.toBeInTheDocument()
    expect(screen.getAllByText('Liga FMVB').length).toBeGreaterThan(0)
  })

  it('abre el detalle de una competición al pulsar la acción de la fila', async () => {
    const usuario = userEvent.setup()
    render(
      <CompeticionesDeTemporada
        temporadaId={TEMPORADA_ID}
        competiciones={[COMPETICION_MANUAL]}
        clasificaciones={[]}
        equipos={[EQUIPO_A]}
        proveedores={[PROVEEDOR_MANUAL]}
        catalogo={[]}
      temporadaCerrada={false}
      />
    )

    await usuario.click(screen.getAllByRole('button', { name: /Ver detalle/i })[0])
    expect(screen.getByText('modal-competicion')).toBeInTheDocument()
  })

  it('oculta "Sincronizar ahora" para una competición de proveedor manual', () => {
    render(
      <CompeticionesDeTemporada
        temporadaId={TEMPORADA_ID}
        competiciones={[COMPETICION_MANUAL]}
        clasificaciones={[]}
        equipos={[EQUIPO_A]}
        proveedores={[PROVEEDOR_MANUAL]}
        catalogo={[]}
      temporadaCerrada={false}
      />
    )

    expect(screen.queryByRole('button', { name: /Sincronizar ahora/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Actualizar todo/i })).not.toBeInTheDocument()
  })

  it('issue #361: con la temporada cerrada, oculta el alta y "Sincronizar ahora" aunque el proveedor no sea manual', () => {
    render(
      <CompeticionesDeTemporada
        temporadaId={TEMPORADA_ID}
        competiciones={[COMPETICION_FMVB]}
        clasificaciones={[]}
        equipos={[EQUIPO_A, EQUIPO_B]}
        proveedores={[PROVEEDOR_FMVB]}
        catalogo={[]}
        temporadaCerrada={true}
      />
    )

    expect(screen.queryByRole('button', { name: /Nueva competición/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Sincronizar ahora/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Actualizar todo/i })).not.toBeInTheDocument()
  })

  it('sincroniza desde la fila de una competición con proveedor no manual', async () => {
    const usuario = userEvent.setup()
    vi.mocked(sincronizarCompeticionAction).mockResolvedValue({ ok: true })
    render(
      <CompeticionesDeTemporada
        temporadaId={TEMPORADA_ID}
        competiciones={[COMPETICION_FMVB]}
        clasificaciones={[]}
        equipos={[EQUIPO_B]}
        proveedores={[PROVEEDOR_FMVB]}
        catalogo={[]}
      temporadaCerrada={false}
      />
    )

    await usuario.click(screen.getAllByRole('button', { name: /Sincronizar ahora/i })[0])
    expect(sincronizarCompeticionAction).toHaveBeenCalledWith(COMPETICION_FMVB.id)
  })

  // Issue #494 (épica #486): botón "Actualizar todo" en vez de sincronizar
  // una a una con "Sincronizar ahora".
  describe('"Actualizar todo"', () => {
    it('no aparece si ninguna competición tiene proveedor no manual', () => {
      render(
        <CompeticionesDeTemporada
          temporadaId={TEMPORADA_ID}
          competiciones={[COMPETICION_MANUAL]}
          clasificaciones={[]}
          equipos={[EQUIPO_A]}
          proveedores={[PROVEEDOR_MANUAL]}
          catalogo={[]}
          temporadaCerrada={false}
        />
      )

      expect(screen.queryByRole('button', { name: /Actualizar todo/i })).not.toBeInTheDocument()
    })

    it('sincroniza toda la temporada al pulsarlo y muestra el resumen', async () => {
      const usuario = userEvent.setup()
      vi.mocked(sincronizarTemporadaAction).mockResolvedValue({ ok: true, sincronizadas: 2, errores: 0 })
      render(
        <CompeticionesDeTemporada
          temporadaId={TEMPORADA_ID}
          competiciones={[COMPETICION_MANUAL, COMPETICION_FMVB]}
          clasificaciones={[]}
          equipos={[EQUIPO_A, EQUIPO_B]}
          proveedores={[PROVEEDOR_MANUAL, PROVEEDOR_FMVB]}
          catalogo={[]}
          temporadaCerrada={false}
        />
      )

      await usuario.click(screen.getByRole('button', { name: /Actualizar todo/i }))

      expect(sincronizarTemporadaAction).toHaveBeenCalledWith(TEMPORADA_ID)
      expect(await screen.findByText(/2 competición\(es\) actualizada\(s\)\./i)).toBeInTheDocument()
    })

    it('muestra el error si la sincronización masiva falla', async () => {
      const usuario = userEvent.setup()
      vi.mocked(sincronizarTemporadaAction).mockResolvedValue({ ok: false, error: 'No se ha podido sincronizar todo.' })
      render(
        <CompeticionesDeTemporada
          temporadaId={TEMPORADA_ID}
          competiciones={[COMPETICION_FMVB]}
          clasificaciones={[]}
          equipos={[EQUIPO_B]}
          proveedores={[PROVEEDOR_FMVB]}
          catalogo={[]}
          temporadaCerrada={false}
        />
      )

      await usuario.click(screen.getByRole('button', { name: /Actualizar todo/i }))

      expect(await screen.findByText('No se ha podido sincronizar todo.')).toBeInTheDocument()
    })
  })
})
