import 'server-only'
import { Pool, types } from 'pg'
import { opcionesConexion } from './conexionSegura'

// pg parsea date/timestamp/timestamptz como objetos Date de JS por
// defecto — PostgREST (Supabase SDK) siempre los serializaba como texto
// ISO sobre JSON. Todo el código de la app (fechas comparadas/recortadas
// como string) asume ese formato de texto — se desactiva el parseo a Date
// para mantener el mismo comportamiento con ambos drivers (techdebt #173).
// Ojo: un TIMESTAMPTZ llega en UTC (la sesión de Postgres corre en UTC);
// su día de calendario se saca con `fechaHoyEnZonaClub(zona, new Date(...))`
// (lib/zonaHoraria.ts), nunca con `slice(0, 10)` (issues #454 y #700).
types.setTypeParser(types.builtins.DATE, (valor) => valor)
types.setTypeParser(types.builtins.TIMESTAMP, (valor) => valor)
types.setTypeParser(types.builtins.TIMESTAMPTZ, (valor) => valor)

// Driver Postgres estándar (techdebt #149, fase 2 de la épica #33 —
// "Independencia de Supabase"). lib/supabaseServer.ts se retiró en la
// techdebt #413 (última RPC de lectura migrada); lib/supabaseAdmin.ts sigue
// vivo para Storage y rutas API que necesitan saltarse RLS.
//
// `max` explícito (bugfix #264): `pool` es un singleton por proceso, y en
// despliegue serverless (Vercel) cada instancia concurrente es su propio
// proceso con su propio Pool — sin techo, cada una podría abrir hasta el
// default de `pg` (10) contra el pooler remoto de Supabase, multiplicando
// conexiones con el número de instancias activas. En Producción la app va
// por el Transaction pooler (puerto 6543, techdebt #899; ver docs/CI.md):
// cada cliente de este pool es una conexión al pooler, que solo ocupa una
// conexión real de Postgres mientras dura una transacción, así que 5 por
// instancia no agota nada. Menos de 2 bloquearía: una transacción abierta
// puede pedir otra de sistema (`obtenerZonaClub()` dentro de una lectura).
//
// Feature #583 (RLS real): la app conecta con el rol `app_voleibol` (no
// propietario, sujeto a RLS) vía DATABASE_URL_APP. DATABASE_URL queda solo
// para las migraciones (node-pg-migrate), que siguen corriendo como dueño.
// Sin fallback a DATABASE_URL a propósito: un despliegue sin configurar
// seguiría funcionando como dueño en silencio, sin ninguna política activa.
// La comprobación va al conectar (conTransaccion), no al importar: importar
// este módulo sin base de datos (build, tests de componentes) no debe fallar.
// TLS con la CA de Supabase fuera de local (lib/db/conexionSegura.ts): sin
// el certificado, una URL remota sí falla al importar, a propósito, para que
// el build de Vercel no publique una app sin base de datos.
export const pool = new Pool({
  ...opcionesConexion(process.env.DATABASE_URL_APP),
  max: 5,
})
