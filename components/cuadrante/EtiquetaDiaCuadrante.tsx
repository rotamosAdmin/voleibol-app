import StatusBadge from '@/components/ui/StatusBadge'
import { NOMBRES_DIA_CORTO } from '@/lib/calendario/construirSemanaCuadrante'

/**
 * Etiqueta de cabecera de un día del cuadrante ("Lun 24 nov" + badge "Hoy")
 * — idéntica en las 4 pantallas que arman una semana de cuadrante (admin,
 * entrenador, deportista, familia), extraída como parte de la unificación de
 * la techdebt #412.
 */
export default function EtiquetaDiaCuadrante({ fecha, esHoy }: { fecha: string; esHoy: boolean }) {
  const diaSemanaNum = new Date(`${fecha}T12:00:00`).getDay()

  return (
    <div className="flex items-center gap-2">
      <span className={`text-sm font-medium font-body ${esHoy ? 'text-club' : 'text-ink'}`}>
        {NOMBRES_DIA_CORTO[diaSemanaNum]}{' '}
        {new Date(`${fecha}T12:00:00`).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}
      </span>
      {esHoy && <StatusBadge label="Hoy" tono="exito" />}
    </div>
  )
}
