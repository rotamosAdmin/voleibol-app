import type { ComponentProps } from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import PantallaPartido from '@/app/entrenador/partido/[id]/PantallaPartido'
import {
  actualizarBalonesEntregados,
  actualizarDevolucionBalones,
  reasignarPartido,
} from '@/app/entrenador/partido/[id]/actions'
import { crearSolicitud } from '@/lib/operaciones/crearSolicitud'
import { cargarChecklistCierre, cerrarPartidoMaterial } from '@/app/entrenador/cierre-pabellon/actions'

// Detalle de partido del entrenador (issue #347; rediseñado en la feature
// #587): cabecera igual que el detalle de Deportista, quién lo lleva,
// balones del club solo si es local (valor inicial = total del pabellón,
// editables solo por quien lo lleva), reasignar/deshacer, solicitar
// aplazamiento y reportar incidencia.

const routerPush = vi.fn()
const routerRefresh = vi.fn()

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: routerPush, refresh: routerRefresh }),
}))

vi.mock('@/app/entrenador/partido/[id]/actions', () => ({
  actualizarBalonesEntregados: vi.fn(),
  actualizarDevolucionBalones: vi.fn(),
  reasignarPartido: vi.fn(),
}))

vi.mock('@/app/entrenador/cierre-pabellon/actions', () => ({
  cerrarPartidoMaterial: vi.fn(),
  cargarChecklistCierre: vi.fn(),
  completarChecklistCierre: vi.fn(),
  reasignarChecklistCierre: vi.fn(),
  subirFotoChecklist: vi.fn(),
}))

vi.mock('@/lib/operaciones/crearSolicitud', () => ({
  crearSolicitud: vi.fn(),
}))

const PRINCIPAL = 'u-principal'
const TERCERO = 'u-tercero'

const ENTRENADORES = [
  { id: PRINCIPAL, nombre: 'Ana Principal' },
  { id: TERCERO, nombre: 'Tomás Tercero' },
]

type Overrides = Record<string, unknown> & { cabecera?: Record<string, unknown> }

function partidoBase(overrides: Overrides = {}) {
  const { cabecera, ...resto } = overrides
  return {
    id: 'p1',
    estado: 'confirmado',
    esLocal: true,
    balonesEntregados: 3 as number | null,
    todosDevueltos: true,
    balonesNoDevueltos: 0,
    cierreMaterial: false,
    balonesPabellon: 40 as number | null,
    entrenadorAsignadoId: PRINCIPAL as string | null,
    entrenadorAsignadoNombre: 'Ana Principal' as string | null,
    entrenadorRealId: null as string | null,
    entrenadorRealNombre: null as string | null,
    ...resto,
    cabecera: {
      fechaHora: '2026-11-15T18:00:00+01:00',
      equipoNombre: 'Alevín A',
      rival: 'Club Rival',
      esLocal: (resto.esLocal as boolean | undefined) ?? true,
      pabellonNombre: 'Benlliure',
      pabellonDireccion: null,
      canchaNombre: 'Pista 1',
      lugar: null,
      direccion: null,
      tipoLiga: 'federado',
      tipoCompeticion: 'Liga autonómica',
      categoria: 'alevin',
      competicionGrupo: null,
      jornada: 'Jornada 5',
      origen: 'manual',
      clubIdExterno: null,
      rivalClubIdExterno: null,
      proveedorCode: null,
      ...cabecera,
    },
  }
}

function renderPantalla(
  overrides: Overrides = {},
  props: { usuarioId?: string; accesoPermanente?: boolean; esAdmin?: boolean } = {}
) {
  return render(
    <PantallaPartido
      partido={partidoBase(overrides) as ComponentProps<typeof PantallaPartido>['partido']}
      entrenadores={ENTRENADORES}
      usuarioId={props.usuarioId ?? PRINCIPAL}
      accesoPermanente={props.accesoPermanente ?? true}
      esAdmin={props.esAdmin ?? false}
    />
  )
}

beforeEach(() => {
  routerPush.mockReset()
  routerRefresh.mockReset()
  vi.mocked(actualizarBalonesEntregados).mockReset().mockResolvedValue({ ok: true })
  vi.mocked(actualizarDevolucionBalones).mockReset().mockResolvedValue({ ok: true })
  vi.mocked(reasignarPartido).mockReset().mockResolvedValue({ ok: true })
  vi.mocked(crearSolicitud).mockReset().mockResolvedValue({ ok: true })
  vi.mocked(cerrarPartidoMaterial).mockReset().mockResolvedValue({ ok: true })
  vi.mocked(cargarChecklistCierre).mockReset()
})

describe('PantallaPartido', () => {
  it('muestra la cabecera de Deportista (equipos, información del partido) y el estado, sin "¿Asistirás?"', () => {
    renderPantalla()

    expect(screen.getByRole('heading', { name: 'Alevín A vs Club Rival' })).toBeInTheDocument()
    expect(screen.getByText('Información del partido')).toBeInTheDocument()
    expect(screen.getByText('Jornada 5')).toBeInTheDocument()
    expect(screen.getAllByText('Liga autonómica').length).toBeGreaterThan(0)
    expect(screen.getByText('Confirmado')).toBeInTheDocument()
    expect(screen.queryByText('¿Asistirás?')).not.toBeInTheDocument()
  })

  it('muestra quién lo lleva: el principal, o "Sustituido por" si está reasignado', () => {
    const { unmount } = renderPantalla()
    expect(screen.getByText('Entrenador principal: Ana Principal')).toBeInTheDocument()
    unmount()

    renderPantalla({ entrenadorRealId: TERCERO, entrenadorRealNombre: 'Tomás Tercero' })
    expect(screen.getByText('Sustituido por: Tomás Tercero')).toBeInTheDocument()
  })

  it('partido local: muestra los balones del club y persiste el contador de entregados', async () => {
    const usuario = userEvent.setup()
    renderPantalla()

    expect(screen.getByText('Balones entregados')).toBeInTheDocument()

    await usuario.click(screen.getByLabelText('Sumar balón entregado'))

    expect(screen.getByText('4')).toBeInTheDocument()
    await waitFor(() => expect(actualizarBalonesEntregados).toHaveBeenCalledWith('p1', 4))
  })

  it('feature #587: sin balones entregados guardados, arranca con el total del pabellón', () => {
    renderPantalla({ balonesEntregados: null, balonesPabellon: 40 })

    expect(screen.getByText('40')).toBeInTheDocument()
  })

  it('feature #587: quien no lleva el partido ve los balones pero no puede cambiarlos', () => {
    renderPantalla(
      { entrenadorRealId: TERCERO, entrenadorRealNombre: 'Tomás Tercero' },
      { usuarioId: PRINCIPAL }
    )

    expect(screen.getByLabelText('Sumar balón entregado')).toBeDisabled()
    expect(screen.getByLabelText('Todos los balones han sido devueltos')).toBeDisabled()
    expect(screen.getByText(/lo lleva ahora Tomás Tercero/)).toBeInTheDocument()
  })

  it('desmarcar "todos devueltos" revela el contador de no devueltos y lo persiste', async () => {
    const usuario = userEvent.setup()
    renderPantalla()

    expect(screen.queryByText('Balones no devueltos')).not.toBeInTheDocument()

    await usuario.click(screen.getByLabelText('Todos los balones han sido devueltos'))

    expect(screen.getByText('Balones no devueltos')).toBeInTheDocument()
    await waitFor(() => expect(actualizarDevolucionBalones).toHaveBeenCalledWith('p1', false, 0))
  })

  it('partido de visitante: no muestra la sección de balones', () => {
    renderPantalla({ esLocal: false, cabecera: { lugar: 'Pabellón del rival', pabellonNombre: null, canchaNombre: null } })

    expect(screen.queryByText('Balones entregados')).not.toBeInTheDocument()
    expect(screen.getAllByText(/Pabellón del rival/).length).toBeGreaterThan(0)
  })

  it('feature #587: reasignar a otro entrenador llama a reasignarPartido y muestra "Sustituido por"', async () => {
    const usuario = userEvent.setup()
    renderPantalla()

    await usuario.click(screen.getByRole('button', { name: /reasignar/i }))
    await usuario.selectOptions(screen.getByRole('combobox'), TERCERO)
    await usuario.click(screen.getByRole('button', { name: 'OK' }))

    await waitFor(() => expect(reasignarPartido).toHaveBeenCalledWith('p1', TERCERO))
    expect(await screen.findByText('Sustituido por: Tomás Tercero')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Deshacer reasignación' })).toBeInTheDocument()
    expect(routerPush).not.toHaveBeenCalled()
  })

  it('feature #587: "Deshacer reasignación" devuelve el partido al asignado', async () => {
    const usuario = userEvent.setup()
    renderPantalla({ entrenadorRealId: TERCERO, entrenadorRealNombre: 'Tomás Tercero' })

    await usuario.click(screen.getByRole('button', { name: 'Deshacer reasignación' }))

    await waitFor(() => expect(reasignarPartido).toHaveBeenCalledWith('p1', null))
    expect(await screen.findByText('Entrenador principal: Ana Principal')).toBeInTheDocument()
  })

  it('feature #587: un tercero que cede el partido pierde el acceso y vuelve al inicio', async () => {
    const usuario = userEvent.setup()
    renderPantalla(
      { entrenadorRealId: TERCERO, entrenadorRealNombre: 'Tomás Tercero' },
      { usuarioId: TERCERO, accesoPermanente: false }
    )

    await usuario.click(screen.getByRole('button', { name: /reasignar/i }))
    await usuario.selectOptions(screen.getByRole('combobox'), PRINCIPAL)
    await usuario.click(screen.getByRole('button', { name: 'OK' }))

    await waitFor(() => expect(routerPush).toHaveBeenCalledWith('/entrenador'))
  })

  it('feature #587: un partido cancelado no se puede reasignar', () => {
    renderPantalla({ estado: 'cancelado' })

    expect(screen.getByRole('button', { name: /reasignar/i })).toBeDisabled()
  })

  it('desde un estado sin aplazamiento disponible, la acción aparece deshabilitada', () => {
    renderPantalla({ estado: 'aplazado' })

    expect(screen.getByRole('button', { name: /aplazamiento/i })).toBeDisabled()
  })

  it('solicitar aplazamiento: envía el motivo con el id del partido y refleja el nuevo estado', async () => {
    const usuario = userEvent.setup()
    renderPantalla()

    await usuario.click(screen.getByRole('button', { name: /aplazamiento/i }))
    await usuario.type(screen.getByLabelText('Motivo'), 'Lesión de varias deportistas')
    await usuario.click(screen.getByRole('button', { name: /enviar solicitud/i }))

    await waitFor(() => expect(crearSolicitud).toHaveBeenCalledWith('Lesión de varias deportistas', 'p1'))
    expect(await screen.findByText('Solicitud de aplazamiento')).toBeInTheDocument()
  })

  it('si crearSolicitud falla, muestra el error y no cierra el modal', async () => {
    vi.mocked(crearSolicitud).mockResolvedValue({ ok: false, error: 'Este partido ya no admite una solicitud de aplazamiento.' })
    const usuario = userEvent.setup()
    renderPantalla()

    await usuario.click(screen.getByRole('button', { name: /aplazamiento/i }))
    await usuario.type(screen.getByLabelText('Motivo'), 'Motivo cualquiera')
    await usuario.click(screen.getByRole('button', { name: /enviar solicitud/i }))

    expect(await screen.findByText('Este partido ya no admite una solicitud de aplazamiento.')).toBeInTheDocument()
  })

  it('el enlace de incidencia lleva el partidoId', () => {
    renderPantalla()

    expect(screen.getByRole('link', { name: /incidencia/i })).toHaveAttribute(
      'href',
      '/entrenador/incidencia/nueva?partidoId=p1'
    )
  })

  it('partido local: "Ver en Google Maps" usa la dirección del pabellón', () => {
    renderPantalla({ cabecera: { pabellonDireccion: 'Calle Real 1' } })

    const enlace = screen.getByRole('link', { name: 'Ver en Google Maps' })
    expect(enlace).toHaveAttribute('href', 'https://www.google.com/maps/search/?api=1&query=Calle%20Real%201')
    expect(enlace).toHaveAttribute('target', '_blank')
  })

  it('partido de visitante: "Ver en Google Maps" usa partidos.direccion, con `lugar` de respaldo', () => {
    const visitante = { esLocal: false }
    const { unmount } = renderPantalla({
      ...visitante,
      cabecera: { lugar: 'Pabellón Rival', direccion: 'Av. Lejana 9', pabellonNombre: null, canchaNombre: null },
    })
    expect(screen.getByRole('link', { name: 'Ver en Google Maps' })).toHaveAttribute(
      'href',
      'https://www.google.com/maps/search/?api=1&query=Av.%20Lejana%209'
    )
    unmount()

    renderPantalla({ ...visitante, cabecera: { lugar: 'Pabellón Rival', direccion: null, pabellonNombre: null, canchaNombre: null } })
    expect(screen.getByRole('link', { name: 'Ver en Google Maps' })).toHaveAttribute(
      'href',
      'https://www.google.com/maps/search/?api=1&query=Pabell%C3%B3n%20Rival'
    )
  })

  it('sin lugar conocido (visitante sin `lugar` ni dirección) o cancelado, no hay enlace a Maps', () => {
    const { unmount } = renderPantalla({
      esLocal: false,
      cabecera: { lugar: null, direccion: null, pabellonNombre: null, canchaNombre: null },
    })
    expect(screen.queryByRole('link', { name: 'Ver en Google Maps' })).not.toBeInTheDocument()
    unmount()

    renderPantalla({ estado: 'cancelado' })
    expect(screen.queryByRole('link', { name: 'Ver en Google Maps' })).not.toBeInTheDocument()
  })
})

// Feature #450: «Finalizar partido» cierra el partido para la gestión del
// material, distinto de que la federación lo dé por finalizado.
describe('PantallaPartido · Finalizar partido (feature #450)', () => {
  it('cierra el partido para el material y deja el botón deshabilitado', async () => {
    const usuario = userEvent.setup()
    renderPantalla()

    await usuario.click(screen.getByRole('button', { name: 'Finalizar partido' }))

    await waitFor(() => expect(cerrarPartidoMaterial).toHaveBeenCalledWith('p1'))
    expect(await screen.findByRole('button', { name: 'Partido finalizado' })).toBeDisabled()
  })

  it('un partido que la federación da por finalizado sigue ofreciendo cerrarlo para el material', () => {
    renderPantalla({ estado: 'finalizado' })
    expect(screen.getByRole('button', { name: 'Finalizar partido' })).toBeEnabled()
  })

  it('un partido ya cerrado para el material llega con el botón deshabilitado', () => {
    renderPantalla({ cierreMaterial: true })
    expect(screen.getByRole('button', { name: 'Partido finalizado' })).toBeDisabled()
  })

  it('si es lo último del día en un pabellón con checklist, la abre en vez de cerrar', async () => {
    vi.mocked(cerrarPartidoMaterial).mockResolvedValue({ ok: false, error: 'Completa la checklist', requiereChecklist: true })
    vi.mocked(cargarChecklistCierre).mockResolvedValue({
      ok: true,
      pabellonId: 'pab',
      pabellonNombre: 'Benlliure',
      fecha: '2026-11-15',
      items: [{ id: 'i1', texto: 'Puerta cerrada', requiereFoto: false, orden: 1 }],
      companeros: [],
    })
    const usuario = userEvent.setup()
    renderPantalla()

    await usuario.click(screen.getByRole('button', { name: 'Finalizar partido' }))

    expect(await screen.findByText('Checklist de cierre')).toBeInTheDocument()
    expect(cargarChecklistCierre).toHaveBeenCalledWith({ tipo: 'partido', id: 'p1' })
    expect(screen.getByRole('button', { name: 'Finalizar partido' })).toBeEnabled()
  })

  it('un visitante no gestiona material: no hay botón', () => {
    renderPantalla({ esLocal: false, balonesEntregados: null, balonesPabellon: null, todosDevueltos: null })
    expect(screen.queryByRole('button', { name: 'Finalizar partido' })).not.toBeInTheDocument()
  })
})
