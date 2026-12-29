import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import EnlaceCronologia from '@/components/partidos/EnlaceCronologia'
import RecogidaMarcador from '@/components/partidos/RecogidaMarcador'
import ProveedorMarcador from '@/components/partidos/ProveedorMarcador'
import BloqueResultadoManual from '@/components/partidos/BloqueResultadoManual'
import CalendarioPartidosCard from '@/components/deportista/CalendarioPartidosCard'
import type { CronologiaPartido } from '@/lib/marcador/cronologia'
import type { PartidoCalendarioDeportista } from '@/lib/deportista/obtenerCalendarioPartidosDeportista'
import type { PartidoEditable } from '@/lib/partidos/gestionPartidos'

// Feature #1110: el resultado provisional y la cronología en pantalla.

const recoger = vi.fn()
const cronologia = vi.fn()
const conProveedor = (hijos: ReactNode, disponible = true) => (
  <ProveedorMarcador disponible={disponible} consultar={async () => ({ anotar: null, enlaceSeguir: null })} anotar={vi.fn()} recoger={recoger} cronologia={cronologia}>
    {hijos}
  </ProveedorMarcador>
)

const EN = '2026-12-12T10:00:00.000Z'
const CRONOLOGIA: CronologiaPartido = {
  localNombre: 'Infantil Rojo',
  visitanteNombre: 'Leganés',
  terminado: true,
  setsLocal: 2,
  setsVisitante: 0,
  puntosSets: [null, { local: 25, visitante: 6 }],
  inicio: { set: 2, local: 24, visitante: 5 },
  cronologia: [
    { tipo: 'inicio_set', set: 2, equipo: 'visitante', local: 24, visitante: 5, en: EN },
    { tipo: 'punto', set: 2, equipo: 'visitante', local: 24, visitante: 6, en: EN },
    { tipo: 'tiempo_muerto', set: 2, equipo: 'local', local: 24, visitante: 6, en: EN },
    { tipo: 'punto', set: 2, equipo: 'local', local: 25, visitante: 6, en: EN },
    { tipo: 'fin_set', set: 2, local: 25, visitante: 6, en: EN },
  ],
  otroResultado: false,
}

beforeEach(() => {
  recoger.mockReset().mockResolvedValue(undefined)
  cronologia.mockReset().mockResolvedValue(CRONOLOGIA)
})

describe('EnlaceCronologia', () => {
  async function abrir(cambios: Partial<CronologiaPartido> = {}) {
    cronologia.mockResolvedValue({ ...CRONOLOGIA, ...cambios })
    // Con el marcador desactivado: lo guardado se ve igual.
    render(conProveedor(<EnlaceCronologia partidoId="p1" />, false))
    fireEvent.click(screen.getByRole('button', { name: 'Ver cronología' }))
    await screen.findByText(/Anotado en el marcador en directo/)
  }

  it('empezado en el set 2: lo dice, y el primer set sale sin puntos', async () => {
    await abrir()
    expect(screen.getByText(/Se empezó a anotar en el set 2, con 24-5/)).toBeInTheDocument()
    expect(screen.getByText('Sin puntos anotados')).toBeInTheDocument()
    expect(screen.getByText(/Tiempos muertos:/)).toHaveTextContent('Infantil Rojo')
    expect(screen.queryByText(/otro resultado/)).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Evolución del set 2' }))
    // El primer punto anotado es del visitante aunque el local ya tuviera 24.
    const [primero, segundo] = screen.getAllByRole('listitem').filter((li) => li.title)
    expect(primero).toHaveTextContent('24-6')
    expect(primero.className).toContain('bg-marfil')
    expect(segundo.className).toContain('text-club')
  })

  it('avisa si no se terminó y si el resultado oficial es otro', async () => {
    await abrir({ terminado: false, setsLocal: null, setsVisitante: null, otroResultado: true })
    expect(screen.getByText(/No se terminó de anotar/)).toHaveTextContent('Se anotó con otro resultado')
  })

  it('sin proveedor (web pública) no se pinta; si no se puede ver, lo dice', async () => {
    const { container } = render(<EnlaceCronologia partidoId="p1" />)
    expect(container).toBeEmptyDOMElement()
    cronologia.mockResolvedValue(null)
    render(conProveedor(<EnlaceCronologia partidoId="p1" />))
    fireEvent.click(screen.getByRole('button', { name: 'Ver cronología' }))
    expect(await screen.findByText('No se ha podido cargar la cronología.')).toBeInTheDocument()
  })
})

describe('RecogidaMarcador', () => {
  const partidos = [{ id: 'a', marcadorPendiente: true }, { id: 'b' }]

  it('pregunta solo por los que se están anotando, y otra vez al volver a la pantalla', async () => {
    render(conProveedor(<RecogidaMarcador partidos={partidos} />))
    await waitFor(() => expect(recoger).toHaveBeenCalledWith(['a']))
    act(() => void document.dispatchEvent(new Event('visibilitychange')))
    expect(recoger).toHaveBeenCalledTimes(2)
  })

  it('sin partidos en juego o con el marcador desactivado, no pregunta', () => {
    render(conProveedor(<RecogidaMarcador partidos={[{ id: 'b' }]} />))
    render(conProveedor(<RecogidaMarcador partidos={partidos} />, false))
    expect(recoger).not.toHaveBeenCalled()
  })
})

describe('resultado provisional', () => {
  const partido = {
    id: 'p1', eventoId: 'e1', equipoId: 'eq1', equipoNombre: 'Infantil Rojo', rival: 'Leganés', esLocal: true, estado: 'confirmado',
    fechaHora: new Date(Date.now() - 2 * 3_600_000).toISOString(), duracionMinutos: 90, tipoLiga: 'federado', categoria: 'infantil',
    competicionGrupo: null, tipoCompeticion: null, jornada: '3', lugar: null, direccion: null, pabellonNombre: null, pabellonDireccion: null,
    canchaNombre: null, origen: 'manual', clubIdExterno: null, rivalClubIdExterno: null, proveedorCode: null, respuestaActual: null, convocatoria: null,
    setsFavor: 3, setsContra: 1, detalleSets: null, resultadoProvisional: true, conCronologia: true,
  } satisfies PartidoCalendarioDeportista

  it('sale en «Últimos resultados» con su etiqueta, y el detalle lleva a la cronología', () => {
    render(conProveedor(<CalendarioPartidosCard partidos={[partido]} titulo="Últimos resultados" icono={null} soloResultados />))
    expect(screen.getByText('· provisional')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Leganés/ }))
    expect(screen.getByText('Provisional')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ver cronología' })).toBeInTheDocument()
  })

  it('con el oficial desaparece la etiqueta y la cronología sigue', () => {
    render(conProveedor(<CalendarioPartidosCard partidos={[{ ...partido, estado: 'finalizado', resultadoProvisional: false }]} titulo="Últimos resultados" icono={null} soloResultados />))
    expect(screen.queryByText('· provisional')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Leganés/ }))
    expect(screen.queryByText('Provisional')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ver cronología' })).toBeInTheDocument()
  })

  it('«Gestionar partido» propone el del marcador y solo se guarda al confirmarlo', async () => {
    const guardarResultado = vi.fn().mockResolvedValue({ ok: true })
    const editable = {
      id: 'p1', rival: 'Leganés', setsFavor: null, setsContra: null, detalleSets: null, setsPorPartido: null, resultadoManual: false, sincronizado: false,
      resultadoPropuesto: { setsFavor: 3, setsContra: 1, parciales: [] },
    } as unknown as PartidoEditable
    render(<BloqueResultadoManual partido={editable} equipoNombre="Infantil Rojo" acciones={{ guardarResultado, quitarResultado: vi.fn() }} onGuardado={vi.fn()} />)

    expect(screen.getByLabelText('Sets de Infantil Rojo')).toHaveValue(3)
    expect(screen.getByText(/Es el resultado del marcador en directo/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Quitar resultado' })).not.toBeInTheDocument()
    expect(guardarResultado).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Guardar resultado' }))
    await waitFor(() => expect(guardarResultado).toHaveBeenCalledWith('p1', { setsFavor: 3, setsContra: 1, parciales: [] }))
  })
})
