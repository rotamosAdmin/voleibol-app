import { config } from 'dotenv'; config({ path: '.env.test' })

export const SUPABASE_LOCAL_URL = 'http://127.0.0.1:54321'
export const SUPABASE_LOCAL_ANON_KEY = process.env.SUPABASE_LOCAL_ANON_KEY!
export const SUPABASE_LOCAL_SERVICE_ROLE_KEY = process.env.SUPABASE_LOCAL_SERVICE_ROLE_KEY!