-- Solo para la base efímera de GitHub Actions (.github/workflows/tests.yml),
-- nunca en un club. Techdebt #912: la integración arranca únicamente la
-- imagen `supabase/postgres`, sin GoTrue ni Storage. Esa imagen ya crea los
-- esquemas `auth` y `storage` (auth.users, auth.uid(), auth.role(),
-- storage.buckets, storage.objects...); esto añade lo que en un Supabase real
-- crean las migraciones propias de Storage al arrancar el servicio y que las
-- migraciones del proyecto dan por hecho. Idempotente.
--
-- Se ejecuta como `supabase_admin` (las tablas de `storage` no son de
-- `postgres`), antes de supabase/migrations/*.

alter table storage.buckets add column if not exists public boolean default false;
alter table storage.buckets add column if not exists avif_autodetection boolean default false;
alter table storage.buckets add column if not exists file_size_limit bigint;
alter table storage.buckets add column if not exists allowed_mime_types text[];

-- Storage activa RLS en sus tablas: sin ella, las policies de
-- storage.objects de las migraciones no se aplicarían.
alter table storage.buckets enable row level security;
alter table storage.objects enable row level security;
