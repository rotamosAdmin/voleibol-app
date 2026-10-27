#!/usr/bin/env bash
# Copia de seguridad de todos los clubes (techdebt #903). Solo para
# .github/workflows/copia-seguridad.yml; ver docs/CI.md §"Copias de seguridad".
#
# Por cada club de COPIAS_CLUBES (lo genera `npm run copias:clubes`):
#   - base: `pg_dump` de los datos de `public` con el rol de solo lectura
#     `copia_seguridad`, precedido de lo necesario para cargarlo en un
#     proyecto recién montado con `esquema:club` (restaurar.sql);
#   - Storage (con STORAGE=true): todos los buckets, por la API S3 del
#     proyecto.
# Cada parte se empaqueta, se cifra con `age` para la clave pública de la
# encargada (la privada no está en GitHub) y se sube a Backblaze B2:
#   <club>/base/<fecha>.tar.gz.age
#   <club>/storage/<fecha>.tar.gz.age
# Nada sin cifrar sale del runner. La retención (30 días) la aplica la regla
# de ciclo de vida del bucket de B2, no este script.
#
# Un club que falla no para los demás; el script acaba con error si falla
# alguno, y el aviso de fallos abre una issue (avisar-fallos.yml).
#
# Requiere: pg_dump/psql 17, age, aws, jq. Variables: COPIAS_CLUBES,
# AGE_DESTINATARIO, B2_ENDPOINT, B2_BUCKET, B2_KEY_ID, B2_APPLICATION_KEY y
# STORAGE (true/false).
set -euo pipefail

for variable in COPIAS_CLUBES AGE_DESTINATARIO B2_ENDPOINT B2_BUCKET B2_KEY_ID B2_APPLICATION_KEY; do
  if [ -z "${!variable:-}" ]; then
    echo "::error::Falta $variable (docs/CI.md, \"Copias de seguridad\")."
    exit 1
  fi
done

# TLS verificando el certificado y el nombre del servidor contra la CA de
# Supabase, como el resto de conexiones (lib/db/conexionSegura.ts): el
# `prefer` por defecto de libpq no comprueba al servidor y se puede degradar
# a una conexión en claro.
ca_supabase="$(cd "$(dirname "$0")/../.." && pwd)/certificados/supabase-ca.crt"
if [ ! -s "$ca_supabase" ]; then
  echo "::error::Falta certificados/supabase-ca.crt (docs/CI.md, \"Conexión TLS a Postgres\")."
  exit 1
fi
export PGSSLMODE=verify-full
export PGSSLROOTCERT="$ca_supabase"

# Supabase Storage y B2 no admiten las sumas de comprobación que la CLI de AWS
# añade por defecto desde la 2.23.
export AWS_REQUEST_CHECKSUM_CALCULATION=when_required
export AWS_RESPONSE_CHECKSUM_VALIDATION=when_required

fecha="$(date -u +%Y-%m-%d)"
trabajo="$(mktemp -d)"
trap 'rm -rf "$trabajo"' EXIT

# Las transferencias de `aws s3` (sync, cp) usan el cliente CRT, que firma por
# su cuenta: Supabase Storage responde SignatureDoesNotMatch a sus GetObject
# (#954). El clásico firma con botocore, como el resto de la CLI. No hay
# variable de entorno para esto: solo el fichero de configuración.
export AWS_CONFIG_FILE="$trabajo/aws-config"
printf '[default]\ns3 =\n  preferred_transfer_client = classic\n' > "$AWS_CONFIG_FILE"

fallidos=()

# Ejecuta "$@" en una subshell con `set -e` y deja su estado en $ESTADO.
# Se llama como orden suelta, nunca en un `if`/`||`: ahí bash desactiva
# `set -e` en todo lo que se ejecuta dentro, y un paso fallido (p. ej.
# `pg_dump`) no pararía la copia de ese club.
en_subshell() {
  set +e
  ( set -e; "$@" )
  ESTADO=$?
  set -e
}

# Cifra el directorio $1 y lo sube a B2 como $2.
cifrar_y_subir() {
  local origen="$1" destino="$2" cifrado="$trabajo/subida.tar.gz.age"
  tar -czf - -C "$origen" . | age --encrypt --recipient "$AGE_DESTINATARIO" --output "$cifrado"
  AWS_ACCESS_KEY_ID="$B2_KEY_ID" AWS_SECRET_ACCESS_KEY="$B2_APPLICATION_KEY" \
    aws s3 cp --no-progress --endpoint-url "$B2_ENDPOINT" "$cifrado" "s3://$B2_BUCKET/$destino"
  echo "  ✔ $destino ($(du -h "$cifrado" | cut -f1))"
  rm -f "$cifrado"
}

copiar_base() {
  local club="$1" url="$2" ref="$3" dir="$trabajo/$1/base"
  mkdir -p "$dir"

  local tablas version
  tablas="$(psql "$url" -At -v ON_ERROR_STOP=1 -c \
    "select string_agg(format('%I.%I', schemaname, tablename), ', ' order by tablename) from pg_tables where schemaname = 'public'")"
  version="$(psql "$url" -At -v ON_ERROR_STOP=1 -c \
    'select name from public.pgmigrations order by run_on desc, id desc limit 1')"
  [ -n "$tablas" ] && [ -n "$version" ] || { echo "  ✖ base vacía o sin pgmigrations"; return 1; }

  {
    echo "-- Copia de seguridad del club «$club» (proyecto $ref), $fecha."
    echo "-- Última migración aplicada: $version"
    echo "-- Restauración: docs/INSTALACION_CLUB.md §\"Restaurar una copia de seguridad\"."
    echo "-- Se carga en una transacción sobre un proyecto montado con esquema:club"
    echo "-- en esa misma migración: vacía sus tablas y carga los datos sin disparar"
    echo "-- triggers ni comprobar claves ajenas hasta el final."
    echo "SET session_replication_role = replica;"
    echo "TRUNCATE TABLE $tablas;"
  } > "$dir/restaurar.sql"
  pg_dump "$url" --schema=public --data-only >> "$dir/restaurar.sql"
  echo "$version" > "$dir/version.txt"
  echo "$ref" > "$dir/ref.txt"

  cifrar_y_subir "$dir" "$club/base/$fecha.tar.gz.age"
}

copiar_storage() {
  local club="$1" ref="$2" region="$3" clave="$4" secreto="$5" dir="$trabajo/$1/storage"
  local endpoint="https://$ref.supabase.co/storage/v1/s3"
  mkdir -p "$dir"

  local buckets
  buckets="$(AWS_ACCESS_KEY_ID="$clave" AWS_SECRET_ACCESS_KEY="$secreto" \
    aws s3api list-buckets --endpoint-url "$endpoint" --region "$region" --query 'Buckets[].Name' --output text)"
  for bucket in $buckets; do
    AWS_ACCESS_KEY_ID="$clave" AWS_SECRET_ACCESS_KEY="$secreto" \
      aws s3 sync --no-progress --only-show-errors --endpoint-url "$endpoint" --region "$region" \
      "s3://$bucket" "$dir/$bucket"
  done
  echo "$ref" > "$dir/ref.txt"

  cifrar_y_subir "$dir" "$club/storage/$fecha.tar.gz.age"
}

total="$(jq 'length' <<< "$COPIAS_CLUBES")"
[ "$total" -gt 0 ] || { echo "::error::COPIAS_CLUBES no tiene ningún club."; exit 1; }

for i in $(seq 0 $((total - 1))); do
  club="$(jq -r ".[$i].club" <<< "$COPIAS_CLUBES")"
  ref="$(jq -r ".[$i].ref" <<< "$COPIAS_CLUBES")"
  url="$(jq -r ".[$i].databaseUrl" <<< "$COPIAS_CLUBES")"
  clave="$(jq -r ".[$i].s3AccessKeyId" <<< "$COPIAS_CLUBES")"
  secreto="$(jq -r ".[$i].s3SecretAccessKey" <<< "$COPIAS_CLUBES")"
  # GitHub enmascara el secreto entero, no cada valor que se saca de él.
  echo "::add-mask::$url"
  echo "::add-mask::$secreto"
  # La región del proyecto es la del pooler (aws-1-<region>.pooler.supabase.com).
  region="$(sed -nE 's/.*@aws-[0-9]+-([a-z0-9-]+)\.pooler\.supabase\.com.*/\1/p' <<< "$url")"

  echo "::group::$club ($ref)"
  en_subshell copiar_base "$club" "$url" "$ref"
  if [ "$ESTADO" -ne 0 ]; then
    echo "::error::$club: la copia de la base ha fallado."
    fallidos+=("$club (base)")
  fi
  if [ "${STORAGE:-false}" = "true" ]; then
    if [ -z "$region" ]; then
      echo "::error::$club: no se deduce la región de la URL del pooler."
      fallidos+=("$club (storage)")
    else
      en_subshell copiar_storage "$club" "$ref" "$region" "$clave" "$secreto"
      if [ "$ESTADO" -ne 0 ]; then
        echo "::error::$club: la copia de Storage ha fallado."
        fallidos+=("$club (storage)")
      fi
    fi
  fi
  rm -rf "${trabajo:?}/$club"
  echo "::endgroup::"
done

if [ "${#fallidos[@]}" -gt 0 ]; then
  echo "::error::Copias fallidas: ${fallidos[*]}."
  exit 1
fi
echo "Copias de $fecha subidas: $total clubes$([ "${STORAGE:-false}" = "true" ] && echo ', con Storage')."
