/**
 * Datos de la web pública de partidos (feature #728): por cada club de
 * `WEB_PUBLICA_CLUBES`, lee las vistas `web_publica_*` con el rol de solo
 * lectura `web_publica` y escribe en `<salida>/<slug>/`:
 *
 *   - `datos.json` (`DatosWebPublica`, lib/webPublica/formato.ts);
 *   - `escudos/<proveedor>-<id>.png`, los escudos de equipos y rivales,
 *     copiados del bucket `escudos` de la app (vista `web_publica_escudos`,
 *     techdebt #738) — nunca de la federación. Solo se copian los que aún
 *     no están en `<salida>` (la web ya publicada): un escudo guardado no
 *     cambia;
 *   - `escudo-club.png`, el escudo de Ajustes › Identidad, y con él el
 *     favicon (`favicon.png`) y el icono de Apple (`apple-touch-icon.png`)
 *     de la web (feature #810);
 *   - `patrocinadores/<id>.png`, los logotipos de los patrocinadores activos
 *     (bugfix #823), copiados del bucket `club` en cada generación (un
 *     logotipo editado conserva el id) y sin los que ya no salen.
 *
 * Y en la raíz de `<salida>`, `.well-known/security.txt` (techdebt #1043,
 * lib/securityTxt.ts): se reescribe en cada regeneración para que su
 * `Expires` no caduque.
 *
 * Uso: `npm run datos:web-publica -- <salida>` (por defecto
 * `dist-web-publica`). Sin compilar la app: es lo que ejecuta cada
 * regeneración programada (docs/CI.md).
 *
 * `WEB_PUBLICA_CLUBES` (JSON): `[{ "slug": "...", "databaseUrl": "...",
 * "clubId": "..." }]` — `clubId` solo si esa base de datos tiene más de un
 * club. En local, la conexión puede ser la del dueño
 * (`postgresql://postgres:postgres@127.0.0.1:54322/postgres`); en GitHub
 * Actions, la del rol `web_publica`.
 *
 * Un escudo que no se puede descargar no para nada (la web pinta `Shield`),
 * ni un logotipo (ese patrocinador no sale en la franja); un fallo de base de datos sí: sale con error y el workflow no publica.
 */
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { Client } from 'pg'
import { opcionesConexion } from '@/lib/db/conexionSegura'
import { normalizarEscudo } from '@/lib/competiciones/normalizarEscudo'
import { nombreFicheroEscudo } from '@/lib/competiciones/urlEscudo'
import { iconoClub, LADO_FAVICON, LADO_ICONO_APPLE } from '@/lib/iconoClub'
import { contenidoSecurityTxt, RUTA_SECURITY_TXT } from '@/lib/securityTxt'
import {
  CARPETA_PATROCINADORES_WEB_PUBLICA,
  FICHERO_DATOS_WEB_PUBLICA,
  FICHERO_ESCUDO_CLUB_WEB_PUBLICA,
  FICHERO_FAVICON_WEB_PUBLICA,
  FICHERO_ICONO_APPLE_WEB_PUBLICA,
} from '@/lib/webPublica/formato'
import {
  escudosGuardadosWebPublica,
  escudosNecesarios,
  obtenerDatosWebPublica,
  type EscudoGuardadoWebPublica,
} from '@/lib/webPublica/obtenerDatosWebPublica'
import type { PatrocinadorVisible } from '@/lib/patrocinadores'

type ClubWebPublica = { slug: string; databaseUrl: string; clubId?: string; appUrl?: string }

function leerClubes(): ClubWebPublica[] {
  const texto = process.env.WEB_PUBLICA_CLUBES
  if (!texto) throw new Error('Falta WEB_PUBLICA_CLUBES (JSON con slug y databaseUrl de cada club).')
  const clubes: unknown = JSON.parse(texto)
  if (!Array.isArray(clubes) || clubes.length === 0) throw new Error('WEB_PUBLICA_CLUBES debe ser una lista con al menos un club.')
  return clubes.map((c, i) => {
    if (!c || typeof c.slug !== 'string' || !/^[a-z0-9-]+$/.test(c.slug)) throw new Error(`Club ${i + 1}: slug no válido.`)
    if (typeof c.databaseUrl !== 'string' || !c.databaseUrl) throw new Error(`Club ${c.slug}: falta databaseUrl.`)
    return {
      slug: c.slug,
      databaseUrl: c.databaseUrl,
      clubId: typeof c.clubId === 'string' ? c.clubId : undefined,
      appUrl: typeof c.appUrl === 'string' && c.appUrl.startsWith('https://') ? c.appUrl.replace(/\/+$/, '') : undefined,
    }
  })
}

/**
 * `clubes.escudo_url`: un fichero de `public/` (`/escudo.png`, valor inicial)
 * o la URL pública del bucket `club`. También `patrocinadores.logo_url`
 * (siempre del bucket).
 */
async function leerImagenClub(origen: string): Promise<Buffer | null> {
  if (/^\/[\w.-]+$/.test(origen)) return readFile(path.join(process.cwd(), 'public', origen)).catch(() => null)
  if (!/^https:\/\//.test(origen)) return null
  const respuesta = await fetch(origen)
  return respuesta.ok ? Buffer.from(await respuesta.arrayBuffer()) : null
}

async function generarClub(club: ClubWebPublica, salida: string): Promise<void> {
  const cliente = new Client(opcionesConexion(club.databaseUrl))
  await cliente.connect()
  let resultado
  let pares: ReturnType<typeof escudosNecesarios>
  let guardados: EscudoGuardadoWebPublica[]
  try {
    // Solo lectura: lo que haga falta cambiar, nunca desde aquí.
    await cliente.query('begin read only')
    resultado = await obtenerDatosWebPublica(cliente, club.clubId ?? null)
    pares = escudosNecesarios(resultado.datos)
    guardados = await escudosGuardadosWebPublica(cliente, pares)
    await cliente.query('commit')
  } finally {
    await cliente.end()
  }
  const { datos, escudoClubOrigen, patrocinadoresOrigen } = resultado

  const carpeta = path.join(salida, club.slug)
  const carpetaEscudos = path.join(carpeta, 'escudos')
  await mkdir(carpetaEscudos, { recursive: true })

  // Techdebt #738: se conservan los ya publicados (un escudo guardado no
  // cambia) y solo se copian del bucket los que falten; se borran los de
  // equipos que ya no salen. Uno que la app aún no tiene guardado no se
  // publica (la web pinta `Shield`) hasta que lo guarde una sincronización.
  const ficheros = new Map(guardados.map((e) => [nombreFicheroEscudo(e.proveedorCode, e.clubIdExterno), e.url]))
  const publicados = new Set(await readdir(carpetaEscudos))
  for (const fichero of publicados) {
    if (!ficheros.has(fichero)) await rm(path.join(carpetaEscudos, fichero), { force: true })
  }
  let copiados = 0
  for (const [fichero, url] of ficheros) {
    if (publicados.has(fichero)) continue
    try {
      const respuesta = await fetch(url)
      if (!respuesta.ok) throw new Error(`HTTP ${respuesta.status}`)
      await writeFile(path.join(carpetaEscudos, fichero), Buffer.from(await respuesta.arrayBuffer()))
      copiados++
    } catch (error) {
      console.warn(`[${club.slug}] Escudo ${fichero} no disponible: ${(error as Error).message}`)
    }
  }

  // Feature #810: los iconos salen del mismo escudo; sin él, ninguno.
  const iconos = [
    { fichero: FICHERO_FAVICON_WEB_PUBLICA, lado: LADO_FAVICON },
    { fichero: FICHERO_ICONO_APPLE_WEB_PUBLICA, lado: LADO_ICONO_APPLE },
  ]
  const ficheroEscudoClub = path.join(carpeta, FICHERO_ESCUDO_CLUB_WEB_PUBLICA)
  await rm(ficheroEscudoClub, { force: true })
  for (const { fichero } of iconos) await rm(path.join(carpeta, fichero), { force: true })
  if (escudoClubOrigen) {
    try {
      const contenido = await leerImagenClub(escudoClubOrigen)
      if (contenido) {
        await writeFile(ficheroEscudoClub, await normalizarEscudo(contenido))
        for (const { fichero, lado } of iconos) await writeFile(path.join(carpeta, fichero), await iconoClub(contenido, lado))
        datos.club.escudoUrl = FICHERO_ESCUDO_CLUB_WEB_PUBLICA
      }
    } catch (error) {
      console.warn(`[${club.slug}] Escudo del club no disponible: ${(error as Error).message}`)
    }
  }

  // Bugfix #823: la franja de patrocinadores, con sus logotipos en la propia
  // web (como el escudo), sin depender del bucket al visitarla.
  const carpetaPatrocinadores = path.join(carpeta, CARPETA_PATROCINADORES_WEB_PUBLICA)
  await rm(carpetaPatrocinadores, { recursive: true, force: true })
  if (patrocinadoresOrigen.length > 0) await mkdir(carpetaPatrocinadores, { recursive: true })
  const patrocinadores: PatrocinadorVisible[] = []
  for (const patrocinador of patrocinadoresOrigen) {
    const fichero = `${patrocinador.id}.png`
    try {
      const contenido = await leerImagenClub(patrocinador.logoUrl)
      if (!contenido) throw new Error('sin contenido')
      await writeFile(path.join(carpetaPatrocinadores, fichero), contenido)
      patrocinadores.push({ ...patrocinador, logoUrl: `${CARPETA_PATROCINADORES_WEB_PUBLICA}/${fichero}` })
    } catch (error) {
      console.warn(`[${club.slug}] Logotipo del patrocinador ${patrocinador.nombre} no disponible: ${(error as Error).message}`)
    }
  }
  datos.patrocinadores = patrocinadores
  // Contador de visitas (feature #774): sin `appUrl` la web no avisa de nada.
  if (club.appUrl) datos.appUrl = club.appUrl

  await writeFile(path.join(carpeta, FICHERO_DATOS_WEB_PUBLICA), JSON.stringify(datos))
  console.log(
    `[${club.slug}] ${datos.partidos.length} partidos, ${datos.clasificaciones.length} clasificaciones, ` +
      `${datos.equipos.length} equipos, ${guardados.length}/${pares.length} escudos (${copiados} nuevos), ` +
      `${patrocinadores.length}/${patrocinadoresOrigen.length} patrocinadores.`
  )
}

async function main() {
  const salida = path.resolve(process.argv[2] ?? 'dist-web-publica')
  for (const club of leerClubes()) await generarClub(club, salida)
  const securityTxt = path.join(salida, RUTA_SECURITY_TXT)
  await mkdir(path.dirname(securityTxt), { recursive: true })
  await writeFile(securityTxt, contenidoSecurityTxt())
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
