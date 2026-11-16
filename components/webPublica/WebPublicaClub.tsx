'use client'

import { Suspense, useEffect, useRef, useState } from 'react'
import { CloudOff, RefreshCw, Users } from 'lucide-react'
import AppLayout from '@/layout/AppLayout'
import CabeceraPartidos from '@/components/partidos/CabeceraPartidos'
import ListaClasificaciones from '@/components/competiciones/ListaClasificaciones'
import FranjaPatrocinadores from '@/components/patrocinadores/FranjaPatrocinadores'
import EmptyState from '@/components/ui/EmptyState'
import VolleyballIcon from '@/components/ui/VolleyballIcon'
import { cssPaleta } from '@/lib/paletaClub'
import { prefijoWebPublica } from '@/lib/competiciones/urlEscudo'
import type { PatrocinadorVisible } from '@/lib/patrocinadores'
import { FICHERO_DATOS_WEB_PUBLICA, esDatosWebPublicaValidos, type DatosWebPublica } from '@/lib/webPublica/formato'
import { enviarVisitaWebPublica } from '@/lib/webPublica/enviarVisita'
import { patrocinadoresWebPublica } from '@/lib/webPublica/patrocinadoresWebPublica'
import { guardarSeleccionEquipos, idsVisibles, leerSeleccionEquipos, type SeleccionEquipos } from '@/lib/webPublica/seleccionEquipos'
import ModalElegirEquipos from './ModalElegirEquipos'
import PartidosWebPublica from './PartidosWebPublica'
import PoweredByRotamos from './PoweredByRotamos'
import ProveedorAnalisisRivalWebPublica from './ProveedorAnalisisRivalWebPublica'
import { fechaCorta, horaEnZona } from '@/lib/formatoFecha'
import { ZONA_HORARIA_POR_DEFECTO } from '@/lib/zonaHoraria'
import ProveedorZonaClub from '@/components/ProveedorZonaClub'
import ProveedorEscudoClub from '@/components/ProveedorEscudoClub'

type WebPublicaClubProps = {
  slug: string
  pagina: 'partidos' | 'clasificacion'
}

type Estado =
  | { tipo: 'cargando' }
  | { tipo: 'error' }
  /** `datos.json` de otra versión del formato (estructura y datos se publican por separado). */
  | { tipo: 'desactualizado' }
  /** `patrocinadores`: los de `datos`, ya barajados si el club eligió «Orden aleatorio». */
  | { tipo: 'listo'; datos: DatosWebPublica; patrocinadores: PatrocinadorVisible[] }

function textoActualizado(iso: string, zona: string): string {
  return `Actualizado el ${fechaCorta(iso, zona)} a las ${horaEnZona(iso, zona)}`
}

/**
 * Web pública de partidos y clasificación de un club (feature #728,
 * `rotamos.github.io/<slug>/`): sin usuario, de solo consulta. La página es
 * estática y no sabe nada del club hasta cargar `datos.json` de su carpeta,
 * que regenera un workflow de GitHub Actions — por eso hasta entonces no
 * pinta la cabecera (ni los colores por defecto, que luego cambiarían por
 * los del club).
 *
 * La primera visita pregunta "todo el club o unos equipos"
 * (`ModalElegirEquipos`) y lo recuerda en el navegador; todo lo demás
 * (partidos, filtro de equipo, clasificaciones) se limita a esa elección.
 */
export default function WebPublicaClub({ slug, pagina }: WebPublicaClubProps) {
  const [estado, setEstado] = useState<Estado>({ tipo: 'cargando' })
  const [seleccion, setSeleccion] = useState<SeleccionEquipos | null>(null)
  const [eligiendo, setEligiendo] = useState(false)
  const visitaEnviada = useRef(false)

  // Contador de visitas (feature #774): una por carga de la página, cuando
  // `datos.json` ha dicho a qué app avisar. Cambiar de equipos o de filtros no
  // vuelve a pasar por aquí.
  useEffect(() => {
    if (estado.tipo !== 'listo' || visitaEnviada.current) return
    visitaEnviada.current = true
    enviarVisitaWebPublica(estado.datos.appUrl, slug, pagina)
  }, [estado, slug, pagina])

  useEffect(() => {
    let cancelado = false
    fetch(`${prefijoWebPublica()}${FICHERO_DATOS_WEB_PUBLICA}`, { cache: 'no-cache' })
      .then((respuesta) => (respuesta.ok ? respuesta.json() : Promise.reject(new Error(String(respuesta.status)))))
      .then((datos: unknown) => {
        if (cancelado) return
        if (!esDatosWebPublicaValidos(datos)) {
          setEstado({ tipo: 'desactualizado' })
          return
        }
        const guardada = leerSeleccionEquipos(slug, datos.equipos.map((e) => e.id))
        setSeleccion(guardada)
        setEligiendo(!guardada)
        setEstado({ tipo: 'listo', datos, patrocinadores: patrocinadoresWebPublica(datos, prefijoWebPublica()) })
        document.title = `${datos.club.nombre} · Partidos`
      })
      .catch(() => {
        if (!cancelado) setEstado({ tipo: 'error' })
      })
    return () => {
      cancelado = true
    }
  }, [slug])

  if (estado.tipo !== 'listo') {
    return (
      <main className="flex min-h-screen items-center justify-center bg-marfil p-4">
        {estado.tipo === 'cargando' ? (
          <p className="font-body text-sm text-text-secondary" role="status">
            Cargando…
          </p>
        ) : (
          <div className="w-full max-w-md rounded-lg border border-line bg-surface p-6">
            {estado.tipo === 'desactualizado' ? (
              <EmptyState
                icono={<RefreshCw size={32} className="text-club" />}
                titulo="Datos en actualización"
                descripcion="La web se está actualizando. Vuelve a intentarlo en unos minutos."
              />
            ) : (
              <EmptyState
                icono={<CloudOff size={32} className="text-club" />}
                titulo="No se han podido cargar los datos"
                descripcion="Comprueba la conexión y vuelve a intentarlo."
              />
            )}
          </div>
        )}
      </main>
    )
  }

  const { datos, patrocinadores } = estado
  const zona = datos.club.zonaHoraria ?? ZONA_HORARIA_POR_DEFECTO
  const escudoClubUrl = datos.club.escudoUrl ? `${prefijoWebPublica()}${datos.club.escudoUrl}` : null
  const visibles = new Set(idsVisibles(seleccion, datos.equipos.map((e) => e.id)))
  const equipos = datos.equipos.filter((e) => visibles.has(e.id))
  const partidos = datos.partidos.filter((p) => visibles.has(p.equipoId))
  const clasificaciones = datos.clasificaciones.filter((c) => visibles.has(c.equipoId))

  function elegir(nueva: SeleccionEquipos) {
    guardarSeleccionEquipos(slug, nueva)
    setSeleccion(nueva)
    setEligiendo(false)
  }

  return (
    <ProveedorZonaClub zona={zona}>
      <ProveedorEscudoClub url={escudoClubUrl}>
      {datos.club.paleta && <style id="paleta-club">{cssPaleta(datos.club.paleta)}</style>}
      <AppLayout
        club={{
          nombre: datos.club.nombre,
          nombreCorto: datos.club.nombreCorto,
          escudoUrl: escudoClubUrl,
        }}
        acciones={
          <button
            type="button"
            onClick={() => setEligiendo(true)}
            aria-label="Cambiar equipos"
            className="flex h-9 items-center gap-2 rounded-lg px-3 font-body text-sm font-medium text-white hover:bg-white/10"
          >
            <Users size={18} strokeWidth={1.75} aria-hidden="true" />
            <span className="hidden sm:inline">Cambiar equipos</span>
          </button>
        }
        patrocinadores={<FranjaPatrocinadores patrocinadores={patrocinadores} />}
        pie={
          <div className="flex flex-col items-center gap-2">
            <p className="font-body text-xs text-text-secondary">{textoActualizado(datos.generadoEn, zona)}</p>
            <PoweredByRotamos />
          </div>
        }
      >
        <div className="flex flex-col gap-6">
          <CabeceraPartidos
            base={`/${slug}`}
            subtitulo={seleccion?.modo === 'equipos' ? 'Partidos y clasificación de tus equipos' : 'Todos los partidos del club y la clasificación'}
            icono={<VolleyballIcon size={40} className="text-club" />}
          />

          <ProveedorAnalisisRivalWebPublica datos={datos}>
            {pagina === 'partidos' ? (
              <Suspense>
                <PartidosWebPublica
                  slug={slug}
                  partidos={partidos}
                  equipos={equipos}
                  clasificaciones={clasificaciones}
                  temporadaNombre={datos.temporadaNombre}
                  nombreClub={datos.club.nombre}
                />
              </Suspense>
            ) : (
              <ListaClasificaciones
                clasificaciones={clasificaciones}
                equipos={equipos}
                descripcionVacia="Todavía no hay datos de clasificación para estos equipos."
              />
            )}
          </ProveedorAnalisisRivalWebPublica>
        </div>
      </AppLayout>

      {eligiendo && (
        <ModalElegirEquipos
          equipos={datos.equipos}
          actual={seleccion}
          onElegir={elegir}
          // Cerrar sin elegir no guarda nada: en la primera visita se ve todo
          // el club y se vuelve a preguntar la próxima vez.
          onCerrar={() => setEligiendo(false)}
        />
      )}
      </ProveedorEscudoClub>
    </ProveedorZonaClub>
  )
}
