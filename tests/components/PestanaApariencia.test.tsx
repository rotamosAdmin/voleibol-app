import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import PestanaApariencia from '@/app/admin/ajustes/apariencia/PestanaApariencia'
import { PALETA_POR_DEFECTO } from '@/lib/paletaClub'

// Feature #673 (mockup docs/mockups/adjustments/Apariencia_Desktop.png):
// colores editables con vista previa de componentes reales, paleta guardada
// aparte, contraste y "Restaurar" / "Descartar" / "Guardar".

const guardarPaletaClub = vi.fn()
vi.mock('@/app/admin/ajustes/apariencia/actions', () => ({
  guardarPaletaClub: (paleta: unknown) => guardarPaletaClub(paleta),
}))
vi.mock('next/navigation', () => ({
  usePathname: () => '/admin/ajustes/apariencia',
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}))

const PERSONALIZADA = { ...PALETA_POR_DEFECTO, primario: '#0F766E' }
const CLUB = { nombre: 'Club Voleibol Collado Villalba', nombreCorto: 'Collado Villalba', escudoUrl: null }

function montar(paleta = PERSONALIZADA) {
  return render(<PestanaApariencia paleta={paleta} club={CLUB} nombreUsuario="Ana" />)
}

const campo = (etiqueta: string) => screen.getByLabelText(`${etiqueta} *`) as HTMLInputElement
const boton = (nombre: RegExp) => screen.getByRole('button', { name: nombre })
const variable = (testId: string, nombre: string) => screen.getByTestId(testId).style.getPropertyValue(nombre)

beforeEach(() => {
  guardarPaletaClub.mockReset()
})

describe('PestanaApariencia', () => {
  it('muestra los siete colores, la paleta guardada y la vista previa, sin cambios pendientes', () => {
    montar()

    for (const etiqueta of ['Color primario', 'Color secundario', 'Color de acento', 'Fondo', 'Tarjetas', 'Texto secundario', 'Bordes']) {
      expect(campo(etiqueta)).toBeInTheDocument()
    }
    expect(campo('Color primario').value).toBe('#0F766E')
    expect(within(screen.getByRole('list', { name: 'Paleta guardada' })).getByText('#0F766E')).toBeInTheDocument()
    expect(screen.getByText('Personalizada')).toBeInTheDocument()
    // Componentes reales en la vista previa.
    const vista = screen.getByTestId('vista-previa-apariencia')
    expect(within(vista).getByText('Equipos activos')).toBeInTheDocument()
    expect(within(vista).getByText('Infantil A · Entrenamiento')).toBeInTheDocument()
    expect(vista).toHaveAttribute('inert')
    expect(variable('vista-previa-apariencia', '--color-club')).toBe('#0F766E')
    expect(boton(/Guardar cambios/)).toBeDisabled()
  })

  it('la vista previa y los ejemplos cambian al editar; la paleta guardada no', () => {
    montar()

    fireEvent.change(campo('Color primario'), { target: { value: '#1e3a8a' } })

    expect(variable('vista-previa-apariencia', '--color-club')).toBe('#1E3A8A')
    expect(variable('ejemplos-apariencia', '--color-club')).toBe('#1E3A8A')
    expect(within(screen.getByRole('list', { name: 'Paleta guardada' })).getByText('#0F766E')).toBeInTheDocument()
    expect(screen.getByText(/Tienes cambios sin guardar/)).toBeInTheDocument()
    expect(boton(/Guardar cambios/)).toBeEnabled()
  })

  it('el selector nativo de la muestra también cambia el color', () => {
    montar()

    fireEvent.change(screen.getByLabelText('Selector de color secundario'), { target: { value: '#f59e0b' } })

    expect(campo('Color secundario').value).toBe('#F59E0B')
    expect(variable('vista-previa-apariencia', '--color-competicion')).toBe('#F59E0B')
  })

  it('un color inválido no se puede guardar y la vista previa mantiene el guardado', () => {
    montar()

    fireEvent.change(campo('Fondo'), { target: { value: '#12' } })

    expect(screen.getByText('Introduce un color hexadecimal, por ejemplo #0F5A2A.')).toBeInTheDocument()
    expect(campo('Fondo')).toHaveAttribute('aria-invalid', 'true')
    expect(variable('vista-previa-apariencia', '--color-marfil')).toBe(PALETA_POR_DEFECTO.fondo)
    expect(boton(/Guardar cambios/)).toBeDisabled()
  })

  it('un texto sin contraste suficiente impide guardar; bordes con poco contraste solo avisan', () => {
    montar()

    expect(screen.getAllByText(/Bordes de campos y tarjetas: .* \(recomendado 3:1\)/).length).toBeGreaterThan(0)

    fireEvent.change(campo('Color primario'), { target: { value: '#8CC63F' } })

    expect(screen.getAllByText(/Texto blanco sobre el color primario: .* \(mínimo 4,5:1\)/).length).toBeGreaterThan(0)
    expect(boton(/Guardar cambios/)).toBeDisabled()
  })

  it('"Restaurar" carga la paleta por defecto como pendiente y "Descartar" vuelve a la guardada', () => {
    montar()

    fireEvent.click(boton(/Restaurar paleta de colores/))

    expect(campo('Color primario').value).toBe(PALETA_POR_DEFECTO.primario)
    expect(boton(/Restaurar paleta de colores/)).toBeDisabled()
    expect(boton(/Guardar cambios/)).toBeEnabled()
    expect(guardarPaletaClub).not.toHaveBeenCalled()

    fireEvent.click(boton(/Descartar cambios/))

    expect(campo('Color primario').value).toBe('#0F766E')
    expect(boton(/Guardar cambios/)).toBeDisabled()
  })

  it('guarda la paleta normalizada y la pasa a "Paleta actual"', async () => {
    const nueva = { ...PERSONALIZADA, primario: '#1E3A8A' }
    guardarPaletaClub.mockResolvedValue({ ok: true, paleta: nueva })
    montar()

    fireEvent.change(campo('Color primario'), { target: { value: '1e3a8a' } })
    fireEvent.click(boton(/Guardar cambios/))

    expect(guardarPaletaClub).toHaveBeenCalledWith(nueva)
    expect(await screen.findByRole('status')).toHaveTextContent('Cambios guardados.')
    expect(within(screen.getByRole('list', { name: 'Paleta guardada' })).getByText('#1E3A8A')).toBeInTheDocument()
    expect(boton(/Guardar cambios/)).toBeDisabled()
  })

  it('si el servidor rechaza, mantiene lo editado y muestra el error junto al color', async () => {
    guardarPaletaClub.mockResolvedValue({ ok: false, error: 'Revisa los colores marcados.', errores: { primario: 'Color rechazado.' } })
    montar()

    fireEvent.change(campo('Color primario'), { target: { value: '#1E3A8A' } })
    fireEvent.click(boton(/Guardar cambios/))

    expect(await screen.findByRole('alert')).toHaveTextContent('Revisa los colores marcados.')
    expect(screen.getByText('Color rechazado.')).toBeInTheDocument()
    expect(campo('Color primario').value).toBe('#1E3A8A')
  })

  it('con la paleta por defecto, "Restaurar" está deshabilitado y se indica "Por defecto"', () => {
    montar(PALETA_POR_DEFECTO)

    expect(screen.getByText('Por defecto')).toBeInTheDocument()
    expect(boton(/Restaurar paleta de colores/)).toBeDisabled()
  })
})
