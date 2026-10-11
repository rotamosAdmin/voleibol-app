import { ReactNode } from 'react'
import PageHeader from '@/components/ui/PageHeader'
import PestanasPartidos from './PestanasPartidos'

type CabeceraPartidosProps = {
  /** Mismo icono que la entrada "Partidos" del sidebar de cada rol. */
  icono: ReactNode
  subtitulo: string
  /**
   * Ruta de la pestaña Partidos — ver `PestanasPartidos`. Sin ella, sin
   * pestañas: Entrenador no las lleva porque su clasificación va siempre en
   * la columna derecha (decisión de la usuaria, feature #704).
   */
  base?: string
  /** Acciones a la derecha del título — «+ Nuevo partido» en Admin (feature #755). */
  acciones?: ReactNode
}

/**
 * Cabecera del módulo Partidos (feature #704): `PageHeader` con icono sin
 * separador y, en Admin, pestañas Partidos / Clasificación, igual que la de
 * Ajustes (`app/admin/ajustes/layout.tsx`).
 */
export default function CabeceraPartidos({ icono, subtitulo, base, acciones }: CabeceraPartidosProps) {
  return (
    <>
      <PageHeader titulo="Partidos" subtitulo={subtitulo} icono={icono} acciones={acciones} sinSeparador />
      {base && <PestanasPartidos base={base} />}
    </>
  )
}
