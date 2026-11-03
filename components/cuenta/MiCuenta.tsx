'use client'

import { User } from 'lucide-react'
import PageHeader from '@/components/ui/PageHeader'
import type { CuentaPropia } from '@/lib/cuentaPropia'
import { useCuentaPropia } from './useCuentaPropia'
import DatosCuentaPropia from './DatosCuentaPropia'
import CambiarContrasenaCuenta from './CambiarContrasenaCuenta'
import SegundoFactorCuenta from './SegundoFactorCuenta'
import CerrarOtrasSesionesCuenta from './CerrarOtrasSesionesCuenta'
import ResumenCuenta from './ResumenCuenta'
import { AvisoCambiosCuenta, BotonesGuardarCuenta } from './GuardarCuentaPropia'

const AVISO_SALIR = 'Tienes cambios sin guardar en Mi cuenta. ¿Salir y descartarlos?'

/**
 * "Mi cuenta" (feature #723), desde el avatar de la cabecera de cualquier
 * área: la misma cuenta propia que Ajustes › Administrador (feature #675,
 * mockup `docs/mockups/adjustments/Administrador_Desktop.png`) — datos
 * editables, métodos de acceso, "Cambiar contraseña", la verificación en
 * dos pasos (techdebt #1056), «Cerrar las demás sesiones» (feature #1057) y la columna Resumen
 * con sus privilegios (lo que no puede hacer, solo si es el administrador:
 * `verNoPuede`) —, sin lo que es solo del admin ("En futuras
 * versiones" y el equipo de administración). Siempre la cuenta de la sesión.
 */
export default function MiCuenta({ cuenta, verNoPuede }: { cuenta: CuentaPropia; verNoPuede: boolean }) {
  const estado = useCuentaPropia(cuenta, AVISO_SALIR)
  return (
    <div className="space-y-6">
      <PageHeader
        titulo="Mi cuenta"
        subtitulo="Consulta y corrige tus datos de acceso"
        icono={<User size={40} strokeWidth={1.75} className="text-club" />}
        sinSeparador
      />

      <div className="grid gap-6 rounded-lg border border-line bg-surface p-4 md:p-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] lg:items-start">
        <section className="rounded-lg border border-line bg-surface p-4 md:p-6">
          <div>
            <h2 className="font-display text-xl font-bold uppercase tracking-wide text-ink">Tus datos</h2>
            <p className="mt-1 text-sm font-body text-text-secondary">Nombre, correo y forma de acceder a la aplicación.</p>
          </div>

          <div className="mt-6">
            <DatosCuentaPropia cuenta={cuenta} estado={estado} idPrefix="cuenta" />
          </div>

          <div className="mt-6 grid gap-6 border-t border-line pt-6 md:grid-cols-2">
            <SegundoFactorCuenta estado={cuenta.segundoFactor} />
            {cuenta.tieneContrasena && (
              <CambiarContrasenaCuenta cuenta={cuenta} estado={estado} className="md:border-l md:border-line md:pl-6" />
            )}
            <CerrarOtrasSesionesCuenta className={cuenta.tieneContrasena ? '' : 'md:border-l md:border-line md:pl-6'} />
          </div>

          <AvisoCambiosCuenta estado={estado} className="mt-6" />
        </section>

        <BotonesGuardarCuenta estado={estado} className="lg:col-span-2 lg:row-start-2" />

        <aside aria-label="Resumen" className="lg:col-start-2 lg:row-start-1">
          <ResumenCuenta persona={cuenta} titulo="Resumen de tu cuenta" propia verNoPuede={verNoPuede} />
        </aside>
      </div>
    </div>
  )
}
