import { describe, it, expect } from 'vitest'
import { conTransaccionPropietario } from '../setup/conTransaccionPropietario'

// Techdebt #590 (épica #572, Compliance RGPD, riesgo R5): el bucket
// `incidencias` es privado (migración 1790965899771_590-bucket-incidencias-privado)
// y la app solo accede a él con la service role. Se comprueba la
// configuración en la base, que es lo que decide Storage: (a) el bucket no es
// público, así que la URL pública no sirve el objeto; (b) ninguna policy deja
// a anon/authenticated leer ni listar sus objetos — la de listado que retiró
// la #308 sigue sin existir; (c) storage.objects tiene RLS, sin la cual las
// policies no se aplicarían. Techdebt #912: sin el servicio de Storage en la
// integración, ya no se sube un objeto real.

const BUCKET = 'incidencias'

describe('bucket privado "incidencias" (techdebt #590)', () => {
  it('el bucket no es público', async () => {
    const { rows } = await conTransaccionPropietario((client) =>
      client.query<{ public: boolean }>('select public from storage.buckets where id = $1', [BUCKET])
    )
    expect(rows).toEqual([{ public: false }])
  })

  it('ninguna policy de lectura de storage.objects alcanza el bucket (issue #308)', async () => {
    const { rows } = await conTransaccionPropietario((client) =>
      client.query<{ policyname: string }>(
        `select policyname from pg_policies
          where schemaname = 'storage' and tablename = 'objects'
            and cmd in ('SELECT', 'ALL')
            -- Una policy sin condición de bucket vale para todos, también este.
            and (qual is null or qual not like '%bucket_id%' or qual like '%' || $1 || '%')`,
        [BUCKET]
      )
    )
    expect(rows).toEqual([])
  })

  it('storage.objects tiene RLS activado', async () => {
    const { rows } = await conTransaccionPropietario((client) =>
      client.query<{ relrowsecurity: boolean }>(`select relrowsecurity from pg_class where oid = 'storage.objects'::regclass`)
    )
    expect(rows).toEqual([{ relrowsecurity: true }])
  })
})
