import { config } from 'dotenv'; config({ path: '.env.test' })

export const SUPABASE_LOCAL_URL = 'http://127.0.0.1:54321'
export const SUPABASE_LOCAL_ANON_KEY = process.env.SUPABASE_LOCAL_ANON_KEY!
export const SUPABASE_LOCAL_SERVICE_ROLE_KEY = process.env.SUPABASE_LOCAL_SERVICE_ROLE_KEY!
const DATABASE_URL_LOCAL = process.env.DATABASE_URL!

// lib/supabaseAdmin.ts (y el propio admin/service-role client de este
// fichero, más abajo) leen estas variables directamente de process.env (no
// de este fichero) — sin esto apuntarían al Supabase de Producción de
// .env.local, que es lo que usa `next dev`, y los tests de integración de
// rutas API golpearían Producción por accidente.
process.env.NEXT_PUBLIC_SUPABASE_URL = SUPABASE_LOCAL_URL
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = SUPABASE_LOCAL_ANON_KEY
process.env.SUPABASE_SERVICE_ROLE_KEY = SUPABASE_LOCAL_SERVICE_ROLE_KEY
// lib/db/pool.ts (techdebt #149) lee DATABASE_URL directamente de
// process.env — mismo motivo que las tres variables anteriores.
process.env.DATABASE_URL = DATABASE_URL_LOCAL
// lib/email/transportador.ts (techdebt #586) exige las variables SMTP_* y
// falla si falta alguna. Los tests mockean nodemailer, así que nunca se
// conecta a este host: solo hacen falta valores presentes y no reales.
process.env.SMTP_HOST = 'smtp.test.invalid'
process.env.SMTP_PORT = '587'
process.env.SMTP_USER = 'usuario-smtp-de-prueba'
process.env.SMTP_PASSWORD = 'contrasena-smtp-de-prueba'
process.env.SMTP_FROM = 'remitente@test.invalid'