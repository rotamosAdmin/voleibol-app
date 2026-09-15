'use client'

import { notFound } from 'next/navigation'
import AppLayout from '@/layout/AppLayout'
import AppHeader from '@/components/ui/AppHeader'
import PageHeader from '@/components/ui/PageHeader'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import StatusBadge from '@/components/ui/StatusBadge'
import FormField from '@/components/ui/FormField'
import WeekSelector from '@/components/ui/WeekSelector'
import PersonHeader from '@/components/ui/PersonHeader'
import DataCard from '@/components/ui/DataCard'
import VolleyballIcon from '@/components/ui/VolleyballIcon'
import { CalendarDays, Shield, FileText } from 'lucide-react'

// Referencia visual interna del sistema de diseño (docs/DESIGN.md,
// épica #72 / issue #96) — no forma parte de la navegación de la
// aplicación y no se enlaza desde ninguna pantalla.
export default function PaginaDesignSystem() {
  if (process.env.NODE_ENV === 'production') notFound()

  return (
    <AppLayout
      nombreClub="Club Voleibol Collado Villalba"
      nombre="Diseñador"
      tabs={[
        { href: '/design-system', label: 'Design System' },
      ]}
    >
      <div className="flex flex-col gap-10">
        <PageHeader titulo="Design System" subtitulo="Referencia visual de components/ui — docs/DESIGN.md" />

        <section className="flex flex-col gap-4">
          <h2 className="font-display uppercase text-[24px] font-bold text-ink">AppHeader</h2>
          <div className="overflow-hidden rounded-lg border border-line">
            <AppHeader nombreClub="Club Voleibol Collado Villalba" nombre="Dani" />
          </div>
        </section>

        <section className="flex flex-col gap-4">
          <h2 className="font-display uppercase text-[24px] font-bold text-ink">Botones</h2>
          <div className="flex flex-wrap items-center gap-3">
            <PrimaryButton>Guardar</PrimaryButton>
            <PrimaryButton tono="accion">Crear entrenamiento</PrimaryButton>
            <SecondaryButton>Cancelar</SecondaryButton>
            <PrimaryButton disabled>Deshabilitado</PrimaryButton>
          </div>
        </section>

        <section className="flex flex-col gap-4">
          <h2 className="font-display uppercase text-[24px] font-bold text-ink">StatusBadge</h2>
          <div className="flex flex-wrap items-center gap-3">
            <StatusBadge label="Federado" tono="info" />
            <StatusBadge label="Pendiente" tono="advertencia" />
            <StatusBadge label="Cancelado" tono="error" />
            <StatusBadge label="Planificado" tono="neutral" />
            <StatusBadge label="Finalizado" tono="exito" />
          </div>
        </section>

        <section className="flex max-w-sm flex-col gap-6">
          <h2 className="font-display uppercase text-[24px] font-bold text-ink">FormField</h2>
          <FormField label="Correo electrónico" htmlFor="ds-email" helper="Nunca se comparte con terceros">
            <input
              id="ds-email"
              type="email"
              className="h-11 rounded-lg border border-line px-3 text-sm font-body focus:border-club focus:outline-none"
              placeholder="tu@correo.com"
            />
          </FormField>
          <FormField label="Contraseña" htmlFor="ds-pass" error="La contraseña es obligatoria">
            <input
              id="ds-pass"
              type="password"
              className="h-11 rounded-lg border border-danger px-3 text-sm font-body focus:outline-none"
            />
          </FormField>
        </section>

        <section className="flex flex-col gap-4">
          <h2 className="font-display uppercase text-[24px] font-bold text-ink">WeekSelector</h2>
          <WeekSelector rangoTexto="31 AGO – 6 SEP 2025" onAnterior={() => {}} onSiguiente={() => {}} onHoy={() => {}} />
        </section>

        <section className="flex flex-col gap-4">
          <h2 className="font-display uppercase text-[24px] font-bold text-ink">PersonHeader</h2>
          <PersonHeader
            foto={null}
            iniciales="SV"
            onCambiarFoto={() => {}}
            estadoLabel="Activa"
            activo
            nombre="Sofía Vargas"
            subtitulo="Alevín B · 12 años"
            telefono="610 556 667"
            email="sofia.vargas@email.com"
            direccion="C/ Las Rozas, 12, Collado Villalba (Madrid)"
            equipoNombre="Alevín B"
            equipoHref="/admin/equipos/demo"
            fechaNacimiento="03/06/2013 (12 años)"
            dni="12345678A"
            dorsal={12}
            posicion="Receptora / Atacante"
            onEditar={() => {}}
            onMenu={() => {}}
          />
          <PersonHeader
            foto={null}
            iniciales="DR"
            estadoLabel="Activo"
            activo
            nombre="Daniel Ruiz"
            subtitulo="Entrenador"
            telefono="611 222 333"
            email="daniel.ruiz@email.com"
            onEditar={() => {}}
            onMenu={() => {}}
          />
        </section>

        <section className="flex flex-col gap-4">
          <h2 className="font-display uppercase text-[24px] font-bold text-ink">DataCard</h2>
          <div className="flex flex-wrap items-start gap-4">
            <div className="w-full max-w-2xl">
              <DataCard
                variante="completa"
                foto={null}
                iniciales="SV"
                estadoLabel="Activa"
                tono="exito"
                nombre="Sofía Vargas"
                subtitulo="Alevín B · 12 años"
                telefono="610 556 667"
                email="sofia.vargas@email.com"
                direccion="C/ Las Rozas, 12, Collado Villalba (Madrid)"
                datos={[
                  { icono: <VolleyballIcon size={18} />, etiqueta: 'Equipo', valor: 'Infantil B' },
                  { icono: <CalendarDays size={18} />, etiqueta: 'Fecha nac.', valor: '03/06/2013 (12 años)' },
                  { icono: <Shield size={18} />, etiqueta: 'Posición', valor: 'Receptora / Atacante' },
                  { icono: <FileText size={18} />, etiqueta: 'DNI', valor: '12345678A' },
                ]}
                familia={{ texto: 'García López' }}
                onVerFicha={() => {}}
                onEditar={() => {}}
                onEliminar={() => {}}
                onMenu={() => {}}
              />
            </div>
            <div className="w-full max-w-xs">
              <DataCard
                variante="compacta"
                foto={null}
                iniciales="SV"
                estadoLabel="Activa"
                tono="exito"
                nombre="Sofía Vargas"
                subtitulo="Alevín B · 12 años"
                href="#"
                datos={[
                  { icono: <VolleyballIcon size={16} />, etiqueta: 'Equipo', valor: 'Infantil B' },
                  { icono: <CalendarDays size={16} />, etiqueta: 'Fecha nac.', valor: '03/06/2013 (12 años)' },
                  { icono: <Shield size={16} />, etiqueta: 'Posición', valor: 'Receptora / Atacante' },
                ]}
              />
            </div>
            <div className="w-full max-w-xs">
              <DataCard variante="pequena" foto={null} iniciales="SV" estadoLabel="Activa" tono="exito" nombre="Sofía Vargas" subtitulo="Alevín B · 12 años" href="#" />
            </div>
          </div>
        </section>
      </div>
    </AppLayout>
  )
}
