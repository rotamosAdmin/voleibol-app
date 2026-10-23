import {
  LIMITE_ARCHIVOS_BYTES,
  LIMITE_BASE_BYTES,
  PORCENTAJE_AVISO,
  formatearTamano,
  porcentajeDelLimite,
  type UsoAlmacenamiento,
} from '@/lib/compliance/usoAlmacenamiento'

type Props = { uso: UsoAlmacenamiento }

/**
 * Uso del almacenamiento (techdebt #914): lo que ocupan la base de datos y
 * los archivos del club frente al plan gratuito, y lo que más ocupa, para
 * ver si las reglas de conservación de la purga bastan. Solo lectura.
 */
export default function BloqueUsoAlmacenamiento({ uso }: Props) {
  const archivosBytes = uso.buckets?.reduce((total, b) => total + b.bytes, 0) ?? null

  return (
    <div className="mt-6 border-t border-line pt-6">
      <h3 className="font-display text-base font-bold uppercase tracking-wide text-ink">Uso del almacenamiento</h3>
      <p className="mt-1 text-sm font-body text-text-secondary">
        Lo que ocupa el club en el plan gratuito. La purga diaria borra o resume lo que vence según la política de
        conservación.
      </p>

      <ul className="mt-4 divide-y divide-line rounded-lg border border-line">
        <FilaTotal etiqueta="Base de datos" bytes={uso.baseBytes} limite={LIMITE_BASE_BYTES} />
        <FilaTotal etiqueta="Archivos" bytes={archivosBytes} limite={LIMITE_ARCHIVOS_BYTES} />
      </ul>

      <p className="mt-4 text-sm font-semibold font-body text-ink">Lo que más ocupa</p>
      <ul className="mt-2 divide-y divide-line rounded-lg border border-line">
        {uso.tablas.map((t) => (
          <FilaDetalle key={`tabla-${t.tabla}`} nombre={t.tabla} detalle={`${t.filas.toLocaleString('es-ES')} filas`} bytes={t.bytes} />
        ))}
        {uso.buckets?.map((b) => (
          <FilaDetalle
            key={`bucket-${b.bucket}`}
            nombre={`Archivos · ${b.bucket}`}
            detalle={`${b.archivos.toLocaleString('es-ES')} ${b.archivos === 1 ? 'archivo' : 'archivos'}`}
            bytes={b.bytes}
          />
        ))}
      </ul>
    </div>
  )
}

function FilaTotal({ etiqueta, bytes, limite }: { etiqueta: string; bytes: number | null; limite: number }) {
  const porcentaje = bytes === null ? null : porcentajeDelLimite(bytes, limite)
  const cerca = porcentaje !== null && porcentaje >= PORCENTAJE_AVISO
  return (
    <li className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-3 py-2">
      <span className="text-sm font-semibold font-body text-ink">{etiqueta}</span>
      <span className={`text-sm font-body ${cerca ? 'text-danger' : 'text-text-secondary'}`}>
        {bytes === null
          ? 'No disponible'
          : `${formatearTamano(bytes)} de ${formatearTamano(limite)} · ${porcentaje} %${cerca ? ' · Cerca del límite' : ''}`}
      </span>
    </li>
  )
}

function FilaDetalle({ nombre, detalle, bytes }: { nombre: string; detalle: string; bytes: number }) {
  return (
    <li className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-3 py-2">
      <span className="min-w-0 truncate text-sm font-body text-ink">{nombre}</span>
      <span className="text-sm font-body text-text-secondary">{`${formatearTamano(bytes)} · ${detalle}`}</span>
    </li>
  )
}
