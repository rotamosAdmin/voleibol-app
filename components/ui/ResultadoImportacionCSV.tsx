import StatusBadge from './StatusBadge'

export type ResultadoFilaImportacion = {
  fila: number
  estado: 'ok' | 'aviso' | 'error'
  mensaje: string
  /** Contraseña temporal de una cuenta creada sin email (feature #647). */
  contrasena?: string
}

export type ResultadoImportacion = {
  total: number
  ok: number
  avisos: number
  errores: number
  resultados: ResultadoFilaImportacion[]
}

const TONO_ESTADO = {
  ok: 'exito',
  aviso: 'advertencia',
  error: 'error',
} as const

const ETIQUETA_ESTADO = {
  ok: 'OK',
  aviso: 'Aviso',
  error: 'Error',
} as const

/**
 * Resultado de una importación por CSV de Administración: recuento (total,
 * creadas, con aviso, con errores) y detalle fila a fila, para corregir el
 * archivo y volver a subirlo. Extraído de la importación de horarios
 * (`/admin/cuadrante/importar`) en la feature #637 para reutilizarlo tal
 * cual en la de deportistas (`/admin/personas/importar`). Desde la feature
 * #647, una fila puede traer la contraseña temporal de la cuenta creada sin
 * email: solo existe en este resultado, así que se avisa de copiarlas.
 */
export default function ResultadoImportacionCSV({ resultado }: { resultado: ResultadoImportacion }) {
  const conContrasenas = resultado.resultados.some((r) => r.contrasena)

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-3">
        <div className="rounded-lg border border-line bg-surface px-4 py-3">
          <p className="text-xs font-body text-text-secondary">Total de filas</p>
          <p className="font-display text-2xl font-bold text-ink">{resultado.total}</p>
        </div>
        <div className="rounded-lg border border-line bg-surface px-4 py-3">
          <p className="text-xs font-body text-text-secondary">Creadas correctamente</p>
          <p className="font-display text-2xl font-bold text-club">{resultado.ok}</p>
        </div>
        <div className="rounded-lg border border-line bg-surface px-4 py-3">
          <p className="text-xs font-body text-text-secondary">Creadas con aviso</p>
          <p className="font-display text-2xl font-bold text-ink">{resultado.avisos}</p>
        </div>
        <div className="rounded-lg border border-line bg-surface px-4 py-3">
          <p className="text-xs font-body text-text-secondary">Con errores</p>
          <p className={`font-display text-2xl font-bold ${resultado.errores > 0 ? 'text-danger' : 'text-ink'}`}>
            {resultado.errores}
          </p>
        </div>
      </div>

      {conContrasenas && (
        <p className="text-sm font-body text-text-secondary">
          Las cuentas creadas sin email tienen una contraseña temporal que no se volverá a mostrar: cópialas antes de salir
          y házselas llegar por otro medio. Tendrán que cambiarla en su primer inicio de sesión.
        </p>
      )}

      <div className="divide-y divide-line rounded-lg border border-line bg-surface">
        {resultado.resultados.map((r) => (
          <div key={r.fila} className="flex items-center gap-3 p-3 text-sm font-body">
            <span className="w-16 shrink-0 text-text-secondary">Fila {r.fila}</span>
            <span className="w-16 shrink-0">
              <StatusBadge label={ETIQUETA_ESTADO[r.estado]} tono={TONO_ESTADO[r.estado]} />
            </span>
            {r.contrasena ? (
              <div className="flex min-w-0 flex-col items-start gap-1">
                <span className="text-ink">{r.mensaje}</span>
                <span
                  className="select-all rounded-lg border border-line bg-marfil px-2 py-0.5 tracking-wider text-ink"
                  data-testid="contrasena-temporal"
                >
                  {r.contrasena}
                </span>
              </div>
            ) : (
              <span className="text-ink">{r.mensaje}</span>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
