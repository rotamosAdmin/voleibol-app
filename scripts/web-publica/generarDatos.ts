/**
 * Datos de la web pública de partidos (feature #728): por cada club de
 * `WEB_PUBLICA_CLUBES`, lee las vistas `web_publica_*` con el rol de solo
 * lectura `web_publica` y escribe en `<salida>/<slug>/`:
 *
 *   - `datos.json` (`DatosWebPublica`, lib/webPublica/formato.ts);
 *   - `escudos/<proveedor>-<id>.png`, los escudos de equipos y rivales
 *     (mismo origen que el proxy `/api/escudos` de la app);
 *   - `escudo-club.png`, el escudo de Ajustes › Identidad.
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
 * Un escudo que no se puede descargar no para nada (la web pinta `Shield`);
 * un fallo de base de datos sí: sale con error y el workflow no publica.
 */
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { Client } from 'pg'
import sharp from 'sharp'
import { obtenerEscudoDelProveedor } from '@/lib/competiciones/proveedores/construirAdaptador'
import { nombreFicheroEscudo } from '@/lib/competiciones/urlEscudo'
import { FICHERO_DATOS_WEB_PUBLICA, FICHERO_ESCUDO_CLUB_WEB_PUBLICA } from '@/lib/webPublica/formato'
import { escudosNecesarios, obtenerDatosWebPublica } from '@/lib/webPublica/obtenerDatosWebPublica'

type ClubWebPublica = { slug: string; databaseUrl: string; clubId?: string }

/** Lado máximo de los escudos en la web (los pinta a 28-64 px; el doble para pantallas de alta densidad). */
const LADO_ESCUDO = 128

function leerClubes(): ClubWebPublica[] {
  const texto = process.env.WEB_PUBLICA_CLUBES
  if (!texto) throw new Error('Falta WEB_PUBLICA_CLUBES (JSON con slug y databaseUrl de cada club).')
  const clubes: unknown = JSON.parse(texto)
  if (!Array.isArray(clubes) || clubes.length === 0) throw new Error('WEB_PUBLICA_CLUBES debe ser una lista con al menos un club.')
  return clubes.map((c, i) => {
    if (!c || typeof c.slug !== 'string' || !/^[a-z0-9-]+$/.test(c.slug)) throw new Error(`Club ${i + 1}: slug no válido.`)
    if (typeof c.databaseUrl !== 'string' || !c.databaseUrl) throw new Error(`Club ${c.slug}: falta databaseUrl.`)
    return { slug: c.slug, databaseUrl: c.databaseUrl, clubId: typeof c.clubId === 'string' ? c.clubId : undefined }
  })
}

async function aPng(entrada: Buffer | ArrayBuffer): Promise<Buffer> {
  return sharp(Buffer.from(entrada as ArrayBuffer))
    .resize(LADO_ESCUDO, LADO_ESCUDO, { fit: 'inside', withoutEnlargement: true })
    .png()
    .toBuffer()
}

/** `clubes.escudo_url`: un fichero de `public/` (`/escudo.png`, valor inicial) o la URL pública del bucket `club`. */
async function leerEscudoClub(origen: string): Promise<Buffer | null> {
  if (/^\/[\w.-]+$/.test(origen)) return readFile(path.join(process.cwd(), 'public', origen)).catch(() => null)
  if (!/^https:\/\//.test(origen)) return null
  const respuesta = await fetch(origen)
  return respuesta.ok ? Buffer.from(await respuesta.arrayBuffer()) : null
}

async function generarClub(club: ClubWebPublica, salida: string): Promise<void> {
  const cliente = new Client({ connectionString: club.databaseUrl })
  await cliente.connect()
  let resultado
  try {
    // Solo lectura: lo que haga falta cambiar, nunca desde aquí.
    await cliente.query('begin read only')
    resultado = await obtenerDatosWebPublica(cliente, club.clubId ?? null)
    await cliente.query('commit')
  } finally {
    await cliente.end()
  }
  const { datos, escudoClubOrigen } = resultado

  const carpeta = path.join(salida, club.slug)
  const carpetaEscudos = path.join(carpeta, 'escudos')
  // Escudos de cero en cada generación: no se arrastran los de equipos que ya no salen.
  await rm(carpetaEscudos, { recursive: true, force: true })
  await mkdir(carpetaEscudos, { recursive: true })

  const pares = escudosNecesarios(datos)
  let descargados = 0
  for (const { proveedorCode, clubIdExterno } of pares) {
    try {
      const escudo = await obtenerEscudoDelProveedor(proveedorCode, clubIdExterno)
      if (!escudo) continue
      await writeFile(path.join(carpetaEscudos, nombreFicheroEscudo(proveedorCode, clubIdExterno)), await aPng(escudo.cuerpo))
      descargados++
    } catch (error) {
      console.warn(`[${club.slug}] Escudo ${proveedorCode}/${clubIdExterno} no disponible: ${(error as Error).message}`)
    }
  }

  const ficheroEscudoClub = path.join(carpeta, FICHERO_ESCUDO_CLUB_WEB_PUBLICA)
  await rm(ficheroEscudoClub, { force: true })
  if (escudoClubOrigen) {
    try {
      const contenido = await leerEscudoClub(escudoClubOrigen)
      if (contenido) {
        await writeFile(ficheroEscudoClub, await aPng(contenido))
        datos.club.escudoUrl = FICHERO_ESCUDO_CLUB_WEB_PUBLICA
      }
    } catch (error) {
      console.warn(`[${club.slug}] Escudo del club no disponible: ${(error as Error).message}`)
    }
  }

  await writeFile(path.join(carpeta, FICHERO_DATOS_WEB_PUBLICA), JSON.stringify(datos))
  console.log(
    `[${club.slug}] ${datos.partidos.length} partidos, ${datos.clasificaciones.length} clasificaciones, ` +
      `${datos.equipos.length} equipos, ${descargados}/${pares.length} escudos.`
  )
}

async function main() {
  const salida = path.resolve(process.argv[2] ?? 'dist-web-publica')
  for (const club of leerClubes()) await generarClub(club, salida)
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
