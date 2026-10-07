// Catálogo de equipo_deportistas.capitania (feature #640): la base guarda un
// código neutro, el texto que ve la persona usuaria sale del género del
// equipo — la persona no guarda género, el equipo sí (`equipos.genero`).
export const CAPITANIAS = [
  { valor: 'capitan', etiqueta: 'Capitán/a', abreviatura: 'C' },
  { valor: 'subcapitan', etiqueta: 'Subcapitán/a', abreviatura: 'SC' },
] as const

export type Capitania = (typeof CAPITANIAS)[number]['valor']

const ETIQUETA_POR_GENERO: Record<Capitania, { masculino: string; femenino: string }> = {
  capitan: { masculino: 'Capitán', femenino: 'Capitana' },
  subcapitan: { masculino: 'Subcapitán', femenino: 'Subcapitana' },
}

/** "Capitana" en un equipo femenino, "Capitán" en uno masculino y "Capitán/a" en uno mixto o sin género. */
export function etiquetaCapitania(capitania: Capitania, generoEquipo: string | null): string {
  if (generoEquipo === 'masculino' || generoEquipo === 'femenino') return ETIQUETA_POR_GENERO[capitania][generoEquipo]
  return CAPITANIAS.find((c) => c.valor === capitania)!.etiqueta
}

export function abreviaturaCapitania(capitania: Capitania): string {
  return CAPITANIAS.find((c) => c.valor === capitania)!.abreviatura
}

export function esCapitania(valor: unknown): valor is Capitania {
  return CAPITANIAS.some((c) => c.valor === valor)
}
