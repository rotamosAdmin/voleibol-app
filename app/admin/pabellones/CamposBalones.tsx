'use client'

import FormField from '@/components/ui/FormField'
import { cantidadDeTexto, ERROR_CANTIDAD_BALONES, TIPOS_BALON, type BalonesAGuardar, type BalonesAsignados } from '@/lib/pabellones/tiposBalon'
import { CampoTexto } from '@/components/ui/Campo'

/** Texto de cada campo por tipo de balón; vacío = sin configurar. */
export type TextosBalones = Partial<Record<string, string>>

export function textosDeBalones(balones: BalonesAsignados): TextosBalones {
  return Object.fromEntries(Object.entries(balones).map(([tipo, cantidad]) => [tipo, String(cantidad)]))
}

/** Textos → cantidades a guardar, o el error de la primera cantidad inválida. */
export function balonesDeTextos(textos: TextosBalones): { ok: true; valor: BalonesAGuardar } | { ok: false; error: string } {
  const valor: BalonesAGuardar = {}
  for (const tipo of TIPOS_BALON) {
    const cantidad = cantidadDeTexto(textos[tipo.id] ?? '')
    if (cantidad === undefined) return { ok: false, error: `${tipo.etiqueta}: ${ERROR_CANTIDAD_BALONES}` }
    valor[tipo.id] = cantidad
  }
  return { ok: true, valor }
}

/**
 * Cantidad esperada de balones de una cancha (feature #845): un campo por tipo
 * del catálogo, apilados en una columna en móvil y en dos desde `sm`. Vacío
 * deja el tipo «sin configurar», que no es lo mismo que 0.
 */
export default function CamposBalones({
  idPrefix,
  textos,
  onCambio,
  deshabilitado = false,
  error,
}: {
  idPrefix: string
  textos: TextosBalones
  onCambio: (tipo: string, texto: string) => void
  deshabilitado?: boolean
  error?: string
}) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {TIPOS_BALON.map((tipo, indice) => (
        <FormField
          key={tipo.id}
          label={`Balones ${tipo.etiqueta}`}
          htmlFor={`${idPrefix}-${tipo.id}`}
          error={indice === 0 ? error : undefined}
        >
          <CampoTexto
            id={`${idPrefix}-${tipo.id}`}
            type="number"
            inputMode="numeric"
            min={0}
            step={1}
            placeholder="Sin configurar"
            value={textos[tipo.id] ?? ''}
            onChange={(e) => onCambio(tipo.id, e.target.value)}
            disabled={deshabilitado}
            aria-invalid={indice === 0 && error ? true : undefined} invalido={indice === 0 && error}
          />
        </FormField>
      ))}
    </div>
  )
}
