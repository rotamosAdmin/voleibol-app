import { Pool } from 'pg'

// Driver Postgres estándar (techdebt #149, fase 2 de la épica #33 —
// "Independencia de Supabase"). Todavía no sustituye a ningún llamador:
// convive con lib/supabaseServer.ts/supabaseAdmin.ts hasta que las
// siguientes sub-issues de la #119 migren módulo a módulo.
export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
})
