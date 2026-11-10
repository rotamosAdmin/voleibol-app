import { etiquetaDe } from '@/lib/clasificacionEquipos'
import { calcularEdad, formatearFechaNacimiento } from '@/lib/fechaNacimiento'
import { POSICIONES } from '@/lib/posicionesDeportista'
import type { EquipoSeleccionable } from './ModalEquipoDeportista'
import type { FamiliaTutorada } from '@/lib/personas/fichasPersonas'

export type DatosFichaDeportista = {
  deportista: {
    /** `personas.id` (feature #579): un menor de 14 no tiene cuenta. */
    id: string
    usuarioId: string | null
    nombre: string
    /** Nombre en tres partes (feature #144), para editarlo. */
    nombrePila: string
    primerApellido: string
    segundoApellido: string | null
    email: string | null
    username: string | null
    telefono: string | null
    dni: string | null
    email_contacto: string | null
    direccion: string | null
    fecha_nacimiento: string | null
    fecha_nacimiento_solo_anio: boolean
    /** Sin fecha, consta que ha cumplido 14 (feature #622). */
    mayor_de_14_sin_fecha: boolean
    activo: boolean
    ultimo_login_en: string | null
    /** Baja lógica (feature #585), `date` "AAAA-MM-DD". */
    fecha_baja: string | null
    /** Feature #646: la llave envía el enlace (true) o genera una contraseña temporal (false). */
    tieneEmailRecuperacion: boolean
    /** Verificación en dos pasos activa: se puede quitar (techdebt #1056). */
    tieneSegundoFactor: boolean
  }
  /** Alta activa en la temporada activa (feature #638: un solo equipo por temporada). */
  equipoActual: {
    /** `equipo_deportistas.id`, para cambiar/quitar el equipo o editar dorsal y posiciones. */
    equipoDeportistaId: string
    id: string
    nombre: string
    categoria: string | null
    temporadaId: string
    temporadaNombre: string
    dorsal: number | null
    posiciones: { posicion: string; esPrincipal: boolean }[]
  } | null
  /** Equipos elegibles al asignar o cambiar de equipo (feature #638). */
  equiposTemporadaActiva: EquipoSeleccionable[]
  equiposActivos: { id: string; nombre: string; temporadaId: string }[]
  historial: {
    id: string
    equipoNombre: string
    categoria: string | null
    temporadaNombre: string
    dorsal: number | null
  }[]
  tutores: { nombre: string; telefono: string | null; email: string | null }[]
  hermanos: { id: string; nombre: string }[]
  /** Familias de las que es tutor (bugfix #1073). */
  familiasTutoradas: FamiliaTutorada[]
  invitacionEnviadaEn: string | null
}

export type EquipoActualDeportista = NonNullable<DatosFichaDeportista['equipoActual']>

function etiquetaPosicion(valor: string): string {
  return etiquetaDe(POSICIONES, valor)
}

export function combinarPosiciones(posiciones: { posicion: string; esPrincipal: boolean }[]): string | null {
  if (posiciones.length === 0) return null
  const principal = posiciones.find((p) => p.esPrincipal)
  const otras = posiciones.filter((p) => !p.esPrincipal)
  const partes = [principal ? etiquetaPosicion(principal.posicion) : null, ...otras.map((p) => etiquetaPosicion(p.posicion))].filter(
    (p): p is string => !!p
  )
  return partes.join(' · ')
}

/** Con solo el año (feature #579) se muestra "2012", sin edad: el 31/12 es una suposición. */
export function formatoFechaNacimiento(fechaISO: string | null, soloAnio: boolean, hoyISO: string): string {
  if (!fechaISO) return '—'
  const fechaTexto = formatearFechaNacimiento(fechaISO, soloAnio)
  return soloAnio ? fechaTexto : `${fechaTexto} (${calcularEdad(fechaISO, hoyISO)} años)`
}

export function iniciales(nombre: string) {
  return nombre.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase()
}

/** Etiqueta y tono del estado de la cuenta: la baja prevalece sobre «Sin cuenta». */
export function estadoDeportista(deportista: DatosFichaDeportista['deportista'], tieneCuenta: boolean) {
  return deportista.fecha_baja
    ? { label: 'De baja', tono: 'neutral' as const }
    : !tieneCuenta
      ? { label: 'Sin cuenta', tono: 'neutral' as const }
      : deportista.activo
        ? { label: 'Activo', tono: 'exito' as const }
        : { label: 'Inactivo', tono: 'neutral' as const }
}
