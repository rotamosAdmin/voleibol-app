'use client'

import type { ReactNode } from 'react'
import type { ActaLigaClub } from '@/lib/partidos/actaLiga'
import SetDelActa from './SetDelActa'
import { diaHora } from '@/lib/formatoFecha'
import { useZonaClub } from '@/components/ProveedorZonaClub'

function Dato({ etiqueta, children }: { etiqueta: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-line py-2 last:border-b-0">
      <dt className="font-body text-sm text-text-secondary">{etiqueta}</dt>
      <dd className="text-right font-body text-sm font-medium text-ink">{children}</dd>
    </div>
  )
}

/**
 * Contenido del acta de un partido de liga (features #876 y #877): quién lo
 * arbitró, hora de inicio y fin del partido y de cada set, el marcador por
 * sets (cada set se despliega con la evolución de los puntos), quién no se
 * presentó y las correcciones posteriores a la finalización. Lo comparten el
 * acta del árbitro (`ModalActaPartidoLiga`) y la que ve el club y la web
 * pública (`EnlaceActa`). Sin `arbitroInicia`/`correcciones` (web pública, que
 * no lleva datos de personas) esas líneas no salen. Sin hooks ni Server
 * Actions: sirve en la web pública estática y en la página pública del acta
 * (`/liga/acta/<id>`, feature #966), que lo monta desde un Server Component.
 */
export default function ContenidoActaPartidoLiga({ acta }: { acta: ActaLigaClub }) {
  const zona = useZonaClub()
  const conArbitro = acta.arbitroInicia !== undefined
  const correcciones = acta.correcciones ?? []
  return (
    <>
      <dl>
        {conArbitro && <Dato etiqueta="Árbitro">{acta.arbitroInicia ?? 'Sin registrar'}</Dato>}
        {acta.arbitroFinaliza && <Dato etiqueta="Lo finalizó">{acta.arbitroFinaliza}</Dato>}
        <Dato etiqueta="Inicio del partido">{acta.inicioEn ? diaHora(acta.inicioEn, zona) : '-'}</Dato>
        <Dato etiqueta="Fin del partido">{acta.finEn ? diaHora(acta.finEn, zona) : '-'}</Dato>
        {acta.ausenteNombre && <Dato etiqueta="No se presentó">{acta.ausenteNombre}</Dato>}
      </dl>

      {acta.sets.length > 0 && (
        <div className="flex flex-col gap-1">
          <h3 className="font-body text-sm font-bold text-ink">Sets</h3>
          <ul>
            {acta.sets.map((set, i) => (
              <SetDelActa key={i} indice={i} set={set} localNombre={acta.localNombre} visitanteNombre={acta.visitanteNombre} />
            ))}
          </ul>
        </div>
      )}

      {correcciones.length > 0 && (
        <div className="flex flex-col gap-1">
          <h3 className="font-body text-sm font-bold text-ink">Correcciones</h3>
          <ul>
            {correcciones.map((correccion, i) => (
              <li key={i} className="border-b border-line py-2 font-body text-sm text-ink last:border-b-0">
                Resultado corregido por {correccion.nombre ?? 'una persona que ya no está'} · {diaHora(correccion.en, zona)}
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  )
}
