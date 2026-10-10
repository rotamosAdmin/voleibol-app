import { config } from 'dotenv'; config({ path: '.env.test' })

export const SUPABASE_LOCAL_URL = 'http://127.0.0.1:54321'
export const SUPABASE_LOCAL_ANON_KEY = process.env.SUPABASE_LOCAL_ANON_KEY!
export const SUPABASE_LOCAL_SERVICE_ROLE_KEY = process.env.SUPABASE_LOCAL_SERVICE_ROLE_KEY!
const DATABASE_URL_LOCAL = process.env.DATABASE_URL!

// Feature #583 (RLS real): la app (lib/db/pool.ts) conecta con el rol
// `app_voleibol`, sujeto a RLS, vía DATABASE_URL_APP; DATABASE_URL (dueño)
// queda para sembrar/limpiar (tests/setup/conTransaccionPropietario.ts). Por
// defecto se deriva de la URL local cambiando solo el usuario, con la
// contraseña de desarrollo `app_voleibol` (ver docs/CI.md) — nunca se toma
// de una variable ya definida en la shell, que podría apuntar a Producción.
const urlApp = new URL(DATABASE_URL_LOCAL)
urlApp.username = 'app_voleibol'
urlApp.password = 'app_voleibol'
export const DATABASE_URL_PROPIETARIO = DATABASE_URL_LOCAL
const DATABASE_URL_APP_LOCAL = urlApp.toString()

// Feature #728: rol de solo lectura de la web pública, con la contraseña de
// desarrollo `web_publica` (docs/CI.md). Solo lo usa
// tests/lib/obtenerDatosWebPublica.test.ts para probar el rol de verdad.
const urlWebPublica = new URL(DATABASE_URL_LOCAL)
urlWebPublica.username = 'web_publica'
urlWebPublica.password = 'web_publica'
export const DATABASE_URL_WEB_PUBLICA_LOCAL = urlWebPublica.toString()

// lib/supabaseAdmin.ts (y el propio admin/service-role client de este
// fichero, más abajo) leen estas variables directamente de process.env (no
// de este fichero) — sin esto apuntarían al Supabase de Producción de
// .env.local, que es lo que usa `next dev`, y los tests de integración de
// rutas API golpearían Producción por accidente.
process.env.NEXT_PUBLIC_SUPABASE_URL = SUPABASE_LOCAL_URL
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = SUPABASE_LOCAL_ANON_KEY
process.env.SUPABASE_SERVICE_ROLE_KEY = SUPABASE_LOCAL_SERVICE_ROLE_KEY
// lib/db/pool.ts (techdebt #149) lee DATABASE_URL_APP directamente de
// process.env — mismo motivo que las tres variables anteriores.
process.env.DATABASE_URL = DATABASE_URL_LOCAL
process.env.DATABASE_URL_APP = DATABASE_URL_APP_LOCAL
// lib/email/transportador.ts (techdebt #586) exige las variables SMTP_* y
// falla si falta alguna. Los tests mockean nodemailer, así que nunca se
// conecta a este host: solo hacen falta valores presentes y no reales.
process.env.SMTP_HOST = 'smtp.test.invalid'
process.env.SMTP_PORT = '587'
process.env.SMTP_USER = 'usuario-smtp-de-prueba'
process.env.SMTP_PASSWORD = 'contrasena-smtp-de-prueba'
process.env.SMTP_FROM = 'remitente@test.invalid'