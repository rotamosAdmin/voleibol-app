// Catálogo de equipo_deportista_posiciones.posicion (issue #281, épica #24
// F-005.5): la base guarda un código neutro en minúscula, el texto
// inclusivo que ve la persona usuaria es cosa de esta etiqueta — mismo
// criterio que persona_roles.rol (lib/auth/roles.ts).
export const POSICIONES = [
  { valor: 'colocador', etiqueta: 'Colocador/a' },
  { valor: 'central', etiqueta: 'Central' },
  { valor: 'receptor_atacante', etiqueta: 'Receptor/a-atacante' },
  { valor: 'opuesto', etiqueta: 'Opuesto/a' },
  { valor: 'libero', etiqueta: 'Líbero/a' },
] as const

export type Posicion = (typeof POSICIONES)[number]['valor']
