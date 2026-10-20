import { exigirPermiso } from '@/lib/auth/permisos'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { obtenerDuracionEntrenamientoClub, obtenerZonaClub } from '@/lib/club'
import { opcionesZonaHoraria } from '@/lib/zonaHoraria'
import PestanaGeneral from './PestanaGeneral'

export default async function PaginaAjustesGeneral() {
  const { usuarioId } = await exigirPermiso('gestionarClub')
  const [duracionEntrenamientoMinutos, zona, eventosFuturos] = await Promise.all([
    obtenerDuracionEntrenamientoClub(),
    obtenerZonaClub(),
    // Lo que avisa el cambio de zona: estos conservan su instante.
    conTransaccion(async (client) => {
      const { rows } = await client.query<{ total: number }>(
        `select count(*)::int as total from eventos where fecha_hora >= now() and estado <> 'cancelado'`
      )
      return rows[0].total
    }, usuarioId),
  ])
  // En el servidor: el desfase depende de la fecha y así no difiere al hidratar.
  return (
    <PestanaGeneral
      duracionEntrenamientoMinutos={duracionEntrenamientoMinutos}
      zonaHoraria={zona}
      opcionesZona={opcionesZonaHoraria(zona)}
      eventosFuturos={eventosFuturos}
    />
  )
}
