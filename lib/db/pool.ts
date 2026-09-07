import { Pool, types } from 'pg'

// pg parsea date/timestamp/timestamptz como objetos Date de JS por
// defecto — PostgREST (Supabase SDK) siempre los serializaba como texto
// ISO sobre JSON. Todo el código de la app (fechas comparadas/recortadas
// como string, p. ej. `fecha_hora.slice(0, 10)`) asume ese formato de
// texto — se desactiva el parseo a Date para mantener el mismo
// comportamiento con ambos drivers (techdebt #173).
types.setTypeParser(types.builtins.DATE, (valor) => valor)
types.setTypeParser(types.builtins.TIMESTAMP, (valor) => valor)
types.setTypeParser(types.builtins.TIMESTAMPTZ, (valor) => valor)

// Driver Postgres estándar (techdebt #149, fase 2 de la épica #33 —
// "Independencia de Supabase"). Todavía no sustituye a ningún llamador:
// convive con lib/supabaseServer.ts/supabaseAdmin.ts hasta que las
// siguientes sub-issues de la #119 migren módulo a módulo.
export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
})
