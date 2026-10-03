import { conTransaccionSistema } from './db/conTransaccion'

export type Club = {
  nombre: string
}

/**
 * Club único de la app (issue #240/#241, Fase 0 de la #239 — todavía sin
 * multi-tenant real, siempre hay exactamente una fila en `clubes`). Análoga
 * en estilo a obtenerUsuarioActual() (lib/auth/sesion.ts), pero sin sesión.
 */
export async function obtenerClubActual(): Promise<Club> {
  return conTransaccionSistema(async (client) => {
    const { rows } = await client.query<{ nombre: string }>('select nombre from clubes limit 1')
    return { nombre: rows[0].nombre }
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
