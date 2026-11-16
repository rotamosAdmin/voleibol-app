import { describe, it, vi } from 'vitest'
import { fireEvent, render } from '@testing-library/react'
import { Users } from 'lucide-react'
import { esperarSinInfraccionesAxe } from './setup/axe'
import { CampoAreaTexto, CampoSelect, CampoTexto } from '@/components/ui/Campo'
import EmptyState from '@/components/ui/EmptyState'
import FormField from '@/components/ui/FormField'
import Interruptor from '@/components/ui/Interruptor'
import KpiCard from '@/components/ui/KpiCard'
import Modal from '@/components/ui/Modal'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import SegmentTabs from '@/components/ui/SegmentTabs'
import SelectorArea from '@/components/ui/SelectorArea'
import SelectorMultiple from '@/components/ui/SelectorMultiple'
import StatusBadge from '@/components/ui/StatusBadge'

vi.mock('next/navigation', () => ({ usePathname: () => '/entrenador' }))

// Techdebt #905: axe-core sobre los componentes base de components/ui/ (nombres
// accesibles que faltan, roles y atributos ARIA inválidos, etiquetas de campos).
describe('Accesibilidad (axe) de los componentes base', () => {
  it('campos con su etiqueta', async () => {
    const { container } = render(
      <form>
        <FormField label="Nombre" htmlFor="nombre" helper="Como en el DNI">
          <CampoTexto id="nombre" />
        </FormField>
        <FormField label="Equipo" htmlFor="equipo" error="Obligatorio">
          <CampoSelect id="equipo" invalido="Obligatorio">
            <option value="">Elige</option>
          </CampoSelect>
        </FormField>
        <FormField label="Notas" htmlFor="notas">
          <CampoAreaTexto id="notas" />
        </FormField>
      </form>,
    )
    await esperarSinInfraccionesAxe(container)
  })

  it('botones, insignias, interruptor, pestañas, tarjeta y estado vacío', async () => {
    const { container } = render(
      <main>
        <PrimaryButton>Guardar</PrimaryButton>
        <SecondaryButton>Cancelar</SecondaryButton>
        <StatusBadge label="Activo" tono="exito" />
        <Interruptor activo onCambiar={() => {}} etiqueta="Activo" />
        <SegmentTabs opciones={[{ id: 'a', etiqueta: 'Uno' }, { id: 'b', etiqueta: 'Dos' }]} activa="a" onCambiar={() => {}} />
        <SelectorArea
          activa="entrenador"
          opciones={[
            { id: 'entrenador', etiqueta: 'Entrenador', href: '/entrenador', icono: <Users size={20} aria-hidden="true" /> },
            { id: 'familia', etiqueta: 'Familia', href: '/familia', icono: null },
          ]}
        />
        <KpiCard titulo="Sesiones" valor={12} onClick={() => {}} />
        <EmptyState icono={<Users size={48} aria-hidden="true" />} titulo="Sin equipos" descripcion="Aún no hay equipos" />
      </main>,
    )
    await esperarSinInfraccionesAxe(container)
  })

  it('selector múltiple desplegado', async () => {
    const opciones = [{ value: 'federado', label: 'Federado' }, { value: 'ads', label: 'ADS' }]
    const { container, getByRole } = render(
      <main>
        <SelectorMultiple etiqueta="Tipo de liga" opciones={opciones} valor={['federado']} onCambiar={() => {}} />
      </main>,
    )
    fireEvent.click(getByRole('button', { name: /^Tipo de liga/ }))
    await esperarSinInfraccionesAxe(container)
  })

  it('Modal con título, con cabecera propia y lateral', async () => {
    render(
      <>
        <Modal titulo="Editar" onCerrar={() => {}} conCerrar pie={<button type="button">Guardar</button>}>
          <p>Contenido</p>
        </Modal>
        <Modal etiqueta="Detalle" onCerrar={() => {}} cabecera={<h2>Detalle del partido</h2>} posicion="superior">
          <p>Contenido</p>
        </Modal>
        <Modal titulo="Pabellón" onCerrar={() => {}} posicion="lateral">
          <p>Contenido</p>
        </Modal>
      </>,
    )
    await esperarSinInfraccionesAxe(document.body)
  })
})
