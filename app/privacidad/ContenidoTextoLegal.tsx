import ReactMarkdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'

/**
 * Pinta el Markdown de un texto legal versionado (`textos_legales.contenido`,
 * feature #577) con la tipografía del Design System — página editorial
 * (docs/DESIGN.md §1): la jerarquía la dan Oswald/Inter, sin tarjetas.
 * `remark-gfm` por la tabla de la primera capa. react-markdown no pinta HTML
 * incrustado, así que un dato del club con `<...>` sale como texto.
 */
const COMPONENTES: Components = {
  h2: ({ children }) => <h2 className="mt-10 font-display text-[20px] font-bold uppercase text-ink first:mt-0">{children}</h2>,
  h3: ({ children }) => <h3 className="mt-6 font-body text-base font-semibold text-ink">{children}</h3>,
  p: ({ children }) => <p className="mt-3 font-body text-sm leading-relaxed text-ink">{children}</p>,
  ul: ({ children }) => <ul className="mt-3 list-disc space-y-1 pl-5 font-body text-sm leading-relaxed text-ink">{children}</ul>,
  strong: ({ children }) => <strong className="font-semibold">{children}</strong>,
  a: ({ href, children }) => (
    <a href={href} className="text-club underline">
      {children}
    </a>
  ),
  hr: () => <hr className="my-8 border-line" />,
  table: ({ children }) => (
    <div className="mt-4 overflow-x-auto">
      <table className="w-full border-collapse border border-line bg-surface font-body text-sm text-ink">{children}</table>
    </div>
  ),
  // La tabla de la primera capa es de dos columnas sin cabecera (`| | |` en
  // Markdown): sin esto saldría una fila de cabecera vacía con bordes.
  th: ({ children }) =>
    children == null || (Array.isArray(children) && children.length === 0) ? null : (
      <th className="border border-line px-3 py-2 text-left align-top font-semibold">{children}</th>
    ),
  td: ({ children }) => <td className="border border-line px-3 py-2 align-top">{children}</td>,
}

export default function ContenidoTextoLegal({ contenido }: { contenido: string }) {
  return (
    <div>
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={COMPONENTES}>
        {contenido}
      </ReactMarkdown>
    </div>
  )
}
