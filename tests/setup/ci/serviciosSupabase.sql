-- Solo para la base efímera de GitHub Actions (.github/workflows/tests.yml),
-- nunca en un club. Techdebt #912: la integración arranca únicamente la
-- imagen `supabase/postgres`, sin GoTrue ni Storage. La imagen ya trae el
-- esquema `auth` completo para lo que usan las migraciones (auth.users,
-- auth.uid(), auth.role()), pero de `storage` solo el esquema vacío y el rol
-- `supabase_storage_admin`: sus tablas las crean las migraciones del propio
-- servicio de Storage al arrancar. Esto crea `storage.buckets` y
-- `storage.objects` con la definición de Storage (columnas, claves, dueño,
-- permisos y RLS, copiados de un `supabase start` con la CLI de
-- package.json), sin sus triggers ni funciones internas, que nada del
-- proyecto usa. Las migraciones insertan buckets y crean policies sobre
-- ellas, y tests/rpc/bucketIncidenciasPrivado.test.ts comprueba su
-- configuración.
--
-- Se ejecuta como `supabase_admin`, antes de supabase/migrations/*.

create table storage.buckets (
  id text not null primary key,
  name text not null,
  owner uuid,
  created_at timestamp with time zone default now(),
  updated_at timestamp with time zone default now(),
  public boolean default false,
  avif_autodetection boolean default false,
  file_size_limit bigint,
  allowed_mime_types text[],
  owner_id text
);
create unique index bname on storage.buckets using btree (name);

create table storage.objects (
  id uuid default gen_random_uuid() not null primary key,
  bucket_id text references storage.buckets (id),
  name text,
  owner uuid,
  created_at timestamp with time zone default now(),
  updated_at timestamp with time zone default now(),
  last_accessed_at timestamp with time zone default now(),
  metadata jsonb,
  path_tokens text[] generated always as (string_to_array(name, '/')) stored,
  version text,
  owner_id text,
  user_metadata jsonb
);
create unique index bucketid_objname on storage.objects using btree (bucket_id, name);

-- Mismo dueño que en Supabase: `postgres` crea las policies de
-- storage.objects de las migraciones por su pertenencia a este rol.
alter table storage.buckets owner to supabase_storage_admin;
alter table storage.objects owner to supabase_storage_admin;

alter table storage.buckets enable row level security;
alter table storage.objects enable row level security;

grant all on table storage.buckets to postgres with grant option;
grant all on table storage.objects to postgres with grant option;
grant all on table storage.buckets to service_role, authenticated, anon;
grant all on table storage.objects to service_role, authenticated, anon;
