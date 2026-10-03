-- Up Migration

-- Feature #583: dos nombres de política de 1791063011561_583-rls-real
-- pasaban de 63 caracteres (límite de identificadores de Postgres) y quedaron
-- truncados, uno de ellos acabado en espacio. Se renombran a nombres que caben.

ALTER POLICY "Admin o secretaria gestiona los deportistas de las familias de " ON public.familiares_deportista
    RENAME TO "Admin o secretaria gestiona los hijos de las familias del club";

ALTER POLICY "Ver los propios datos federativos o los del club si gestiona pe" ON public.datos_federativos_persona
    RENAME TO "Ver los datos federativos propios o del club si gestiona";

-- Down Migration

ALTER POLICY "Ver los datos federativos propios o del club si gestiona" ON public.datos_federativos_persona
    RENAME TO "Ver los propios datos federativos o los del club si gestiona pe";

ALTER POLICY "Admin o secretaria gestiona los hijos de las familias del club" ON public.familiares_deportista
    RENAME TO "Admin o secretaria gestiona los deportistas de las familias de ";
