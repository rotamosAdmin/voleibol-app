import FormularioRestablecerContrasena from './FormularioRestablecerContrasena'

export default async function PaginaRestablecerContrasena({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>
}) {
  const { token } = await searchParams

  return (
    <div
      className="min-h-screen flex items-center justify-center px-4"
      style={{ backgroundColor: 'var(--verde-claro)' }}
    >
      <div className="w-full max-w-sm">
        <div className="flex flex-col items-center mb-6">
          <span className="w-16 h-16 rounded-full bg-white shadow-sm flex items-center justify-center mb-3 overflow-hidden">
            <img src="/escudo.png" alt="Escudo del club" width={54} height={54} className="object-contain" />
          </span>
          <p className="font-display uppercase text-xs tracking-[0.15em] text-[var(--verde-oscuro)]/70">
            Club Voleibol
          </p>
          <h1 className="font-display uppercase text-lg font-semibold tracking-wide text-[var(--verde-oscuro)]">
            Collado Villalba
          </h1>
        </div>

        <FormularioRestablecerContrasena token={token ?? ''} />
      </div>
    </div>
  )
}
