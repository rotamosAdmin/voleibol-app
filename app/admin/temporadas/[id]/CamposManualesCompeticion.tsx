import FormField from '@/components/ui/FormField'

export type CampoManual = 'categoria' | 'genero' | 'division' | 'grupo'

const FILAS: { id: CampoManual; etiqueta: string }[][] = [
  [
    { id: 'categoria', etiqueta: 'Categoría' },
    { id: 'genero', etiqueta: 'Género' },
  ],
  [
    { id: 'division', etiqueta: 'División' },
    { id: 'grupo', etiqueta: 'Grupo' },
  ],
]

type Props = {
  valores: Record<CampoManual, string>
  onCambiar: (campo: CampoManual, valor: string) => void
}

/** Proveedor manual (sin catálogo): categoría, género, división y grupo en texto libre. */
export default function CamposManualesCompeticion({ valores, onCambiar }: Props) {
  return (
    <>
      {FILAS.map((fila) => (
        <div key={fila[0].id} className="flex gap-3">
          {fila.map(({ id, etiqueta }) => (
            <div key={id} className="min-w-0 flex-1">
              <FormField label={etiqueta} htmlFor={`competicion-${id}`}>
                <input
                  id={`competicion-${id}`}
                  type="text"
                  value={valores[id]}
                  onChange={(e) => onCambiar(id, e.target.value)}
                  placeholder="Opcional"
                  className="h-11 w-full rounded-lg border border-line px-3 text-sm font-body focus:border-club focus:outline-none"
                />
              </FormField>
            </div>
          ))}
        </div>
      ))}
    </>
  )
}
