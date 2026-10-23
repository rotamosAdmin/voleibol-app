import { TriangleAlert, Send, Swords, MessageSquare, User } from 'lucide-react'
import PantallaMas, { type EnlaceMas } from '@/components/ui/PantallaMas'
import { exigirPermiso } from '@/lib/auth/permisos'

// Incidencia, Solicitud, Partidos y (desde la issue #440) Mensaje al
// equipo no caben ya en las 4 columnas de BottomNav (issue #335) —
// Inicio/Cuadrante/Entreno extra se quedan directos en
// app/entrenador/layout.tsx. Mismo criterio que app/admin/mas/page.tsx
// (issue #321): reporte/acción puntual va a "Más", consulta diaria se
// queda fija. Partidos (issue #347, Fase 5 del análisis #239) no es diario
// como un entrenamiento, así que su listado vive aquí en vez de en un tab
// propio — icono `Swords`, el que identificaba "partidos" en la ficha de
// temporada de Admin (issue #346; la feature #755 llevó esa gestión al
// módulo Partidos).
const ENLACES: EnlaceMas[] = [
  {
    href: '/entrenador/partido',
    titulo: 'Partidos',
    descripcion: 'Consulta y organiza tus partidos',
    icon: <Swords size={20} strokeWidth={1.75} />,
  },
  {
    href: '/entrenador/incidencia/nueva',
    titulo: 'Incidencia general',
    descripcion: 'Reporta un problema fuera de un entrenamiento concreto',
    icon: <TriangleAlert size={20} strokeWidth={1.75} />,
  },
  {
    href: '/entrenador/solicitud/nueva',
    titulo: 'Solicitud',
    descripcion: 'Pide un cambio o una acción al club',
    icon: <Send size={20} strokeWidth={1.75} />,
  },
  {
    href: '/entrenador/mensaje',
    titulo: 'Mensaje al equipo',
    descripcion: 'Publica un aviso para tus jugadores',
    icon: <MessageSquare size={20} strokeWidth={1.75} />,
  },
  {
    // Feature #723: la cuenta propia, también desde el avatar de la cabecera.
    href: '/entrenador/cuenta',
    titulo: 'Mi cuenta',
    descripcion: 'Tus datos de acceso: nombre, correo y contraseña',
    icon: <User size={20} strokeWidth={1.75} />,
  },
]

/**
 * Pantalla "Más" de Entrenador en móvil (issue #335) — mismo patrón que
 * /admin/mas (issue #321): fila icono+título+descripción+`ChevronRight`,
 * sin componente canónico propio, primera vez que Entrenador la necesita.
 * Sin fila de "Cerrar sesión" (a diferencia de /admin/mas): está en el menú
 * del avatar de la cabecera (`MenuUsuario`, feature #723), que no se oculta
 * en móvil, así que duplicarla aquí no aporta nada sin un mockup que lo pida.
 * "Mi cuenta" sí tiene fila (feature #723), como en Admin.
 */
export default async function PaginaMasEntrenador() {
  await exigirPermiso('accederEntrenador')
  return <PantallaMas subtitulo="Accede al resto de herramientas" enlaces={ENLACES} />
}
