import { cache } from 'react'
import type { PoolClient } from 'pg'
import { conTransaccionSistema } from './db/conTransaccion'
import type { DatosConfiguracionGuardada } from './configuracionPortable'
import type { DatosIdentidadClub } from './identidadClub'
import { paletaDesdeBD, type PaletaClub } from './paletaClub'

export type Club = {
  nombre: string
  /** Feature #672: línea grande de la cabecera y del login (ver lib/partirNombreClub.ts). */
  nombreCorto: string
  /** `null` sin escudo: la cabecera y el login muestran un icono en su lugar. */
  escudoUrl: string | null
  /** `null` sin imagen: el panel del login queda en verde institucional sólido. */
  loginImagenUrl: string | null
  /** IANA (`clubes.zona_horaria`, Ajustes › General): la zona de todas las fechas y horas de la app. */
  zonaHoraria: string
}

/**
 * La fila de `clubes` que se usa en cada petición (cabecera, paleta, zona
 * horaria y duración por defecto), en una sola lectura cacheada por
 * renderizado (techdebt #899): de aquí salen `obtenerClubActual()`,
 * `obtenerPaletaClub()` y `obtenerDuracionEntrenamientoClub()`.
 */
const leerClub = cache(async () => {
  return conTransaccionSistema(async (client) => {
    const { rows } = await client.query<Club & { nombreApp: string | null; paleta: unknown; duracionEntrenamientoMinutos: number; marcadorDirecto: boolean }>(
      `select nombre, nombre_corto as "nombreCorto", escudo_url as "escudoUrl",
              login_imagen_url as "loginImagenUrl", zona_horaria as "zonaHoraria",
              nombre_app as "nombreApp", paleta, duracion_entrenamiento_minutos as "duracionEntrenamientoMinutos",
              marcador_directo as "marcadorDirecto"
       from clubes limit 1`
    )
    return rows[0]
  })
})

/**
 * Club único de la app (issue #240/#241, Fase 0 de la #239 — todavía sin
 * multi-tenant real, siempre hay exactamente una fila en `clubes`). Análoga
 * en estilo a obtenerUsuarioActual() (lib/auth/sesion.ts), pero sin sesión.
 * Se llama en cada layout y llega a componentes cliente (AppHeader): solo lo
 * que pintan la cabecera y el login — el resto de la identidad, con
 * obtenerIdentidadClub(). `cache()`: una lectura por petición de renderizado
 * aunque la pidan el layout, la página y `obtenerZonaClub()`.
 */
export const obtenerClubActual = cache(async (): Promise<Club> => {
  const { nombre, nombreCorto, escudoUrl, loginImagenUrl, zonaHoraria } = await leerClub()
  return { nombre, nombreCorto, escudoUrl, loginImagenUrl, zonaHoraria }
})

/**
 * Zona horaria del club (Ajustes › General) para el código de servidor que
 * formatea fechas o construye límites de fecha (lib/zonaHoraria.ts,
 * lib/formatoFecha.ts). Sale de la misma lectura que `obtenerClubActual()`,
 * cacheada por petición de renderizado con `cache()` (en una Server Action,
 * una lectura por llamada).
 */
export async function obtenerZonaClub(): Promise<string> {
  return (await obtenerClubActual()).zonaHoraria
}

/**
 * La zona del club dentro de una transacción ya abierta (`zona_horaria_club()`),
 * sin pedir otra conexión al pool: `obtenerZonaClub()` abre la suya y, llamada
 * con una conexión ya tomada, puede agotar el pool.
 */
export async function zonaClubDe(client: PoolClient): Promise<string> {
  const { rows } = await client.query<{ zona: string }>('select zona_horaria_club() as zona')
  return rows[0].zona
}

/**
 * Paleta de colores del club (feature #673, Ajustes › Apariencia), ya
 * completada con los valores por defecto. `personalizada` es `false` si
 * `clubes.paleta` es NULL: app/layout.tsx no inyecta nada y manda `@theme`.
 */
export async function obtenerPaletaClub(): Promise<{ paleta: PaletaClub; personalizada: boolean }> {
  const guardada = (await leerClub())?.paleta ?? null
  return { paleta: paletaDesdeBD(guardada), personalizada: guardada !== null }
}

/**
 * Nombre con el que se instala la aplicación en el móvil (feature #1020,
 * Ajustes › Identidad › «Nombre de la aplicación»): sin él, el nombre corto.
 * Sale de la misma lectura cacheada que `obtenerClubActual()`.
 */
export async function obtenerNombreAppClub(): Promise<string> {
  const { nombreApp, nombreCorto } = await leerClub()
  return nombreApp ?? nombreCorto
}

/**
 * El club y su paleta de una sola lectura, para el manifiesto de la
 * aplicación instalable (feature #1015, `app/manifest.ts`). Fuera de un
 * renderizado `cache()` no deduplica, así que `obtenerClubActual()` más
 * `obtenerPaletaClub()` abrirían dos transacciones.
 */
export async function obtenerClubYPaleta(): Promise<{ club: Club; nombreApp: string; paleta: PaletaClub }> {
  const fila = await leerClub()
  const { nombre, nombreCorto, escudoUrl, loginImagenUrl, zonaHoraria } = fila
  return {
    club: { nombre, nombreCorto, escudoUrl, loginImagenUrl, zonaHoraria },
    nombreApp: fila.nombreApp ?? nombreCorto,
    paleta: paletaDesdeBD(fila?.paleta ?? null),
  }
}

/**
 * Duración por defecto de un entrenamiento (feature #674, Ajustes › General):
 * la hora de fin que precargan el alta de horario planificado y la de
 * entrenamiento puntual. Nunca se aplica a eventos ya creados (ver
 * lib/duracionEntrenamiento.ts).
 */
export async function obtenerDuracionEntrenamientoClub(): Promise<number> {
  return (await leerClub()).duracionEntrenamientoMinutos
}

/**
 * El ajuste «Marcador en directo» (feature #1108, Ajustes › General). Solo es
 * lo que eligió el club: para saber si la función está disponible,
 * `marcadorDisponible()` (lib/marcador/disponible.ts).
 */
export async function obtenerMarcadorDirectoClub(): Promise<boolean> {
  return (await leerClub()).marcadorDirecto
}

export type IdentidadClub = DatosIdentidadClub & {
  escudoUrl: string | null
  loginImagenUrl: string | null
}

/**
 * Todos los datos de Ajustes › Identidad (feature #672). Solo para esa
 * pestaña: ninguna otra pantalla necesita la descripción ni los datos de
 * registro.
 */
export async function obtenerIdentidadClub(): Promise<IdentidadClub> {
  return conTransaccionSistema(async (client) => {
    const { rows } = await client.query<IdentidadClub>(
      `select nombre, nombre_corto as "nombreCorto", nombre_app as "nombreApp", subtitulo, ciudad,
              email_contacto as "emailContacto", telefono, web, descripcion, cif,
              numero_registro as "numeroRegistro",
              to_char(fecha_constitucion, 'YYYY-MM-DD') as "fechaConstitucion",
              red_instagram as "redInstagram", red_x as "redX",
              red_facebook as "redFacebook", red_youtube as "redYoutube",
              escudo_url as "escudoUrl", login_imagen_url as "loginImagenUrl"
       from clubes limit 1`
    )
    return rows[0]
  })
}

/**
 * Lo que exporta "Exportar configuración" (feature #677): los valores
 * guardados de Identidad, Apariencia y General, en una sola lectura para
 * que el fichero salga de un mismo estado de la fila. `paleta` es `null` si
 * el club usa la paleta por defecto.
 */
export async function obtenerConfiguracionGuardadaClub(): Promise<
  DatosConfiguracionGuardada & { escudoUrl: string | null; loginImagenUrl: string | null }
> {
  return conTransaccionSistema(async (client) => {
    const { rows } = await client.query<
      IdentidadClub & { paleta: unknown; duracionEntrenamientoMinutos: number; zonaHoraria: string }
    >(
      `select nombre, nombre_corto as "nombreCorto", nombre_app as "nombreApp", subtitulo, ciudad,
              email_contacto as "emailContacto", telefono, web, descripcion, cif,
              numero_registro as "numeroRegistro",
              to_char(fecha_constitucion, 'YYYY-MM-DD') as "fechaConstitucion",
              red_instagram as "redInstagram", red_x as "redX",
              red_facebook as "redFacebook", red_youtube as "redYoutube",
              escudo_url as "escudoUrl", login_imagen_url as "loginImagenUrl",
              paleta, duracion_entrenamiento_minutos as "duracionEntrenamientoMinutos",
              zona_horaria as "zonaHoraria"
       from clubes limit 1`
    )
    const { paleta, duracionEntrenamientoMinutos, zonaHoraria, escudoUrl, loginImagenUrl, ...identidad } = rows[0]
    return {
      identidad,
      paleta: paleta === null ? null : paletaDesdeBD(paleta),
      duracionEntrenamientoMinutos,
      zonaHoraria,
      escudoUrl,
      loginImagenUrl,
    }
  })
}

/** `null` en lo que el club aún no haya rellenado (todas nullables en BD). */
export type ResponsableTratamiento = {
  razonSocial: string | null
  cif: string | null
  domicilio: string | null
  emailProteccionDatos: string | null
  dpdContacto: string | null
}

/**
 * Datos del club como responsable del tratamiento (feature #575, épica
 * #572). La página de privacidad (#577) no la llama: lee `textos_legales`,
 * cuyo contenido ya trae estos datos rellenos por la migración que publica
 * cada versión (así el texto aceptado no cambia al editar el club). Hoy sin
 * llamadores en la app; queda para generar versiones nuevas cuando exista
 * la pantalla de "Ajustes". Función aparte de
 * obtenerClubActual() a propósito: esa se llama en cada layout y su
 * resultado llega a componentes cliente (AppHeader), donde no pintan nada el
 * CIF ni el domicilio. Mismo criterio de club único que obtenerClubActual().
 */
export async function obtenerResponsableTratamiento(): Promise<ResponsableTratamiento> {
  return conTransaccionSistema(async (client) => {
    const { rows } = await client.query<ResponsableTratamiento>(
      `select razon_social as "razonSocial", cif, domicilio,
              email_proteccion_datos as "emailProteccionDatos",
              dpd_contacto as "dpdContacto"
       from clubes limit 1`,
    )
    return rows[0]
  })
}
