-- Up Migration

-- Techdebt #985 (cierre de #892): las políticas de datos personales de la
-- feature #583 llamaban a sus funciones de apoyo (app_es_sistema(),
-- app_club_id(), puede_gestionar_personas()…) sin envolver, y Postgres las
-- evaluaba en cada fila. Misma lógica, con cada llamada en `(select …)`,
-- como el resto de políticas (docs/DATABASE.md §"Row Level Security"; lo
-- comprueba tests/rpc/rlsReal.test.ts).

DROP POLICY "Cada usuario registra sus propios acuses" ON "public"."aceptaciones_textos_legales";
CREATE POLICY "Cada usuario registra sus propios acuses" ON "public"."aceptaciones_textos_legales" FOR INSERT TO "app_voleibol"
  WITH CHECK (((select app_es_sistema()) OR ((usuario_id = (select app_current_user_id())) AND (club_id = (select app_club_id())))));
DROP POLICY "Ver los propios acuses o los del club si gestiona personas" ON "public"."aceptaciones_textos_legales";
CREATE POLICY "Ver los propios acuses o los del club si gestiona personas" ON "public"."aceptaciones_textos_legales" FOR SELECT TO "app_voleibol"
  USING (((select app_es_sistema()) OR (usuario_id = (select app_current_user_id())) OR ((club_id = (select app_club_id())) AND (select puede_gestionar_personas()))));
DROP POLICY "Admin ve la auditoría de su club" ON "public"."auditoria_datos_personales";
CREATE POLICY "Admin ve la auditoría de su club" ON "public"."auditoria_datos_personales" FOR SELECT TO "app_voleibol"
  USING (((club_id = (select app_club_id())) AND (select es_admin())));
DROP POLICY "Admin o secretaria gestiona los datos federativos de su club" ON "public"."datos_federativos_persona";
CREATE POLICY "Admin o secretaria gestiona los datos federativos de su club" ON "public"."datos_federativos_persona" TO "app_voleibol"
  USING (((select app_es_sistema()) OR ((select persona_es_de_mi_club(persona_id)) AND (select puede_gestionar_personas()))))
  WITH CHECK (((select app_es_sistema()) OR ((select persona_es_de_mi_club(persona_id)) AND (select puede_gestionar_personas()))));
DROP POLICY "Ver los datos federativos propios o del club si gestiona" ON "public"."datos_federativos_persona";
CREATE POLICY "Ver los datos federativos propios o del club si gestiona" ON "public"."datos_federativos_persona" FOR SELECT TO "app_voleibol"
  USING (((select app_es_sistema()) OR (persona_id = (select app_persona_id())) OR ((select persona_es_de_mi_club(persona_id)) AND (select puede_gestionar_personas()))));
DROP POLICY "Admin o secretaria gestiona los tutores de su club" ON "public"."familia_tutores";
CREATE POLICY "Admin o secretaria gestiona los tutores de su club" ON "public"."familia_tutores" TO "app_voleibol"
  USING (((select app_es_sistema()) OR ((select familia_es_de_mi_club(familia_id)) AND (select puede_gestionar_personas()))))
  WITH CHECK (((select app_es_sistema()) OR ((select familia_es_de_mi_club(familia_id)) AND (select puede_gestionar_personas()))));
DROP POLICY "Ver los tutores de las familias del propio club" ON "public"."familia_tutores";
CREATE POLICY "Ver los tutores de las familias del propio club" ON "public"."familia_tutores" FOR SELECT TO "app_voleibol"
  USING (((select app_es_sistema()) OR (select familia_es_de_mi_club(familia_id))));
DROP POLICY "Admin o secretaria gestiona los hijos de las familias del club" ON "public"."familiares_deportista";
CREATE POLICY "Admin o secretaria gestiona los hijos de las familias del club" ON "public"."familiares_deportista" TO "app_voleibol"
  USING (((select app_es_sistema()) OR ((select familia_es_de_mi_club(familia_id)) AND (select puede_gestionar_personas()))))
  WITH CHECK (((select app_es_sistema()) OR ((select familia_es_de_mi_club(familia_id)) AND (select puede_gestionar_personas()))));
DROP POLICY "Ver los deportistas de las familias del propio club" ON "public"."familiares_deportista";
CREATE POLICY "Ver los deportistas de las familias del propio club" ON "public"."familiares_deportista" FOR SELECT TO "app_voleibol"
  USING (((select app_es_sistema()) OR (select familia_es_de_mi_club(familia_id))));
DROP POLICY "Admin o secretaria gestiona las familias de su club" ON "public"."familias";
CREATE POLICY "Admin o secretaria gestiona las familias de su club" ON "public"."familias" TO "app_voleibol"
  USING (((select app_es_sistema()) OR ((club_id = (select app_club_id())) AND (select puede_gestionar_personas()))))
  WITH CHECK (((select app_es_sistema()) OR ((club_id = (select app_club_id())) AND (select puede_gestionar_personas()))));
DROP POLICY "Ver las familias del propio club" ON "public"."familias";
CREATE POLICY "Ver las familias del propio club" ON "public"."familias" FOR SELECT TO "app_voleibol"
  USING (((select app_es_sistema()) OR (club_id = (select app_club_id()))));
DROP POLICY "Admin o secretaria gestiona los roles de su club" ON "public"."persona_roles";
CREATE POLICY "Admin o secretaria gestiona los roles de su club" ON "public"."persona_roles" TO "app_voleibol"
  USING (((select app_es_sistema()) OR ((club_id = (select app_club_id())) AND ((select es_admin()) OR ((select puede_gestionar_personas()) AND (rol <> ALL (ARRAY['admin'::text, 'secretaria'::text, 'director_tecnico'::text, 'responsable_material'::text])))))))
  WITH CHECK (((select app_es_sistema()) OR ((club_id = (select app_club_id())) AND ((select es_admin()) OR ((select puede_gestionar_personas()) AND (rol <> ALL (ARRAY['admin'::text, 'secretaria'::text, 'director_tecnico'::text, 'responsable_material'::text])))))));
DROP POLICY "Ver los roles del propio club" ON "public"."persona_roles";
CREATE POLICY "Ver los roles del propio club" ON "public"."persona_roles" FOR SELECT TO "app_voleibol"
  USING (((select app_es_sistema()) OR (club_id = (select app_club_id()))));
DROP POLICY "Admin o secretaria gestiona las personas de su club" ON "public"."personas";
CREATE POLICY "Admin o secretaria gestiona las personas de su club" ON "public"."personas" TO "app_voleibol"
  USING (((select app_es_sistema()) OR ((club_id = (select app_club_id())) AND (select puede_gestionar_personas()))))
  WITH CHECK (((select app_es_sistema()) OR ((club_id = (select app_club_id())) AND (select puede_gestionar_personas()))));
DROP POLICY "Ver las personas del propio club" ON "public"."personas";
CREATE POLICY "Ver las personas del propio club" ON "public"."personas" FOR SELECT TO "app_voleibol"
  USING (((select app_es_sistema()) OR (club_id = (select app_club_id()))));
DROP POLICY "Admin o secretaria gestiona los usuarios de su club" ON "public"."usuarios";
CREATE POLICY "Admin o secretaria gestiona los usuarios de su club" ON "public"."usuarios" TO "app_voleibol"
  USING (((select app_es_sistema()) OR ((select persona_es_de_mi_club(persona_id)) AND (select puede_gestionar_personas()))))
  WITH CHECK (((select app_es_sistema()) OR ((select persona_es_de_mi_club(persona_id)) AND (select puede_gestionar_personas()))));
DROP POLICY "Cada usuario actualiza su propia fila" ON "public"."usuarios";
CREATE POLICY "Cada usuario actualiza su propia fila" ON "public"."usuarios" FOR UPDATE TO "app_voleibol"
  USING ((id = (select app_current_user_id())))
  WITH CHECK ((id = (select app_current_user_id())));
DROP POLICY "Ver los usuarios del propio club" ON "public"."usuarios";
CREATE POLICY "Ver los usuarios del propio club" ON "public"."usuarios" FOR SELECT TO "app_voleibol"
  USING (((select app_es_sistema()) OR (id = (select app_current_user_id())) OR (select persona_es_de_mi_club(persona_id))));


-- Down Migration

DROP POLICY "Cada usuario registra sus propios acuses" ON "public"."aceptaciones_textos_legales";
CREATE POLICY "Cada usuario registra sus propios acuses" ON "public"."aceptaciones_textos_legales" FOR INSERT TO "app_voleibol" WITH CHECK (("public"."app_es_sistema"() OR (("usuario_id" = "public"."app_current_user_id"()) AND ("club_id" = "public"."app_club_id"()))));
DROP POLICY "Ver los propios acuses o los del club si gestiona personas" ON "public"."aceptaciones_textos_legales";
CREATE POLICY "Ver los propios acuses o los del club si gestiona personas" ON "public"."aceptaciones_textos_legales" FOR SELECT TO "app_voleibol" USING (("public"."app_es_sistema"() OR ("usuario_id" = "public"."app_current_user_id"()) OR (("club_id" = "public"."app_club_id"()) AND "public"."puede_gestionar_personas"())));
DROP POLICY "Admin ve la auditoría de su club" ON "public"."auditoria_datos_personales";
CREATE POLICY "Admin ve la auditoría de su club" ON "public"."auditoria_datos_personales" FOR SELECT TO "app_voleibol" USING ((("club_id" = "public"."app_club_id"()) AND "public"."es_admin"()));
DROP POLICY "Admin o secretaria gestiona los datos federativos de su club" ON "public"."datos_federativos_persona";
CREATE POLICY "Admin o secretaria gestiona los datos federativos de su club" ON "public"."datos_federativos_persona" TO "app_voleibol" USING (("public"."app_es_sistema"() OR ("public"."persona_es_de_mi_club"("persona_id") AND "public"."puede_gestionar_personas"()))) WITH CHECK (("public"."app_es_sistema"() OR ("public"."persona_es_de_mi_club"("persona_id") AND "public"."puede_gestionar_personas"())));
DROP POLICY "Ver los datos federativos propios o del club si gestiona" ON "public"."datos_federativos_persona";
CREATE POLICY "Ver los datos federativos propios o del club si gestiona" ON "public"."datos_federativos_persona" FOR SELECT TO "app_voleibol" USING (("public"."app_es_sistema"() OR ("persona_id" = "public"."app_persona_id"()) OR ("public"."persona_es_de_mi_club"("persona_id") AND "public"."puede_gestionar_personas"())));
DROP POLICY "Admin o secretaria gestiona los tutores de su club" ON "public"."familia_tutores";
CREATE POLICY "Admin o secretaria gestiona los tutores de su club" ON "public"."familia_tutores" TO "app_voleibol" USING (("public"."app_es_sistema"() OR ("public"."familia_es_de_mi_club"("familia_id") AND "public"."puede_gestionar_personas"()))) WITH CHECK (("public"."app_es_sistema"() OR ("public"."familia_es_de_mi_club"("familia_id") AND "public"."puede_gestionar_personas"())));
DROP POLICY "Ver los tutores de las familias del propio club" ON "public"."familia_tutores";
CREATE POLICY "Ver los tutores de las familias del propio club" ON "public"."familia_tutores" FOR SELECT TO "app_voleibol" USING (("public"."app_es_sistema"() OR "public"."familia_es_de_mi_club"("familia_id")));
DROP POLICY "Admin o secretaria gestiona los hijos de las familias del club" ON "public"."familiares_deportista";
CREATE POLICY "Admin o secretaria gestiona los hijos de las familias del club" ON "public"."familiares_deportista" TO "app_voleibol" USING (("public"."app_es_sistema"() OR ("public"."familia_es_de_mi_club"("familia_id") AND "public"."puede_gestionar_personas"()))) WITH CHECK (("public"."app_es_sistema"() OR ("public"."familia_es_de_mi_club"("familia_id") AND "public"."puede_gestionar_personas"())));
DROP POLICY "Ver los deportistas de las familias del propio club" ON "public"."familiares_deportista";
CREATE POLICY "Ver los deportistas de las familias del propio club" ON "public"."familiares_deportista" FOR SELECT TO "app_voleibol" USING (("public"."app_es_sistema"() OR "public"."familia_es_de_mi_club"("familia_id")));
DROP POLICY "Admin o secretaria gestiona las familias de su club" ON "public"."familias";
CREATE POLICY "Admin o secretaria gestiona las familias de su club" ON "public"."familias" TO "app_voleibol" USING (("public"."app_es_sistema"() OR (("club_id" = "public"."app_club_id"()) AND "public"."puede_gestionar_personas"()))) WITH CHECK (("public"."app_es_sistema"() OR (("club_id" = "public"."app_club_id"()) AND "public"."puede_gestionar_personas"())));
DROP POLICY "Ver las familias del propio club" ON "public"."familias";
CREATE POLICY "Ver las familias del propio club" ON "public"."familias" FOR SELECT TO "app_voleibol" USING (("public"."app_es_sistema"() OR ("club_id" = "public"."app_club_id"())));
DROP POLICY "Admin o secretaria gestiona los roles de su club" ON "public"."persona_roles";
CREATE POLICY "Admin o secretaria gestiona los roles de su club" ON "public"."persona_roles" TO "app_voleibol" USING (("public"."app_es_sistema"() OR (("club_id" = "public"."app_club_id"()) AND ("public"."es_admin"() OR ("public"."puede_gestionar_personas"() AND ("rol" <> ALL (ARRAY['admin'::"text", 'secretaria'::"text", 'director_tecnico'::"text", 'responsable_material'::"text"]))))))) WITH CHECK (("public"."app_es_sistema"() OR (("club_id" = "public"."app_club_id"()) AND ("public"."es_admin"() OR ("public"."puede_gestionar_personas"() AND ("rol" <> ALL (ARRAY['admin'::"text", 'secretaria'::"text", 'director_tecnico'::"text", 'responsable_material'::"text"])))))));
DROP POLICY "Ver los roles del propio club" ON "public"."persona_roles";
CREATE POLICY "Ver los roles del propio club" ON "public"."persona_roles" FOR SELECT TO "app_voleibol" USING (("public"."app_es_sistema"() OR ("club_id" = "public"."app_club_id"())));
DROP POLICY "Admin o secretaria gestiona las personas de su club" ON "public"."personas";
CREATE POLICY "Admin o secretaria gestiona las personas de su club" ON "public"."personas" TO "app_voleibol" USING (("public"."app_es_sistema"() OR (("club_id" = "public"."app_club_id"()) AND "public"."puede_gestionar_personas"()))) WITH CHECK (("public"."app_es_sistema"() OR (("club_id" = "public"."app_club_id"()) AND "public"."puede_gestionar_personas"())));
DROP POLICY "Ver las personas del propio club" ON "public"."personas";
CREATE POLICY "Ver las personas del propio club" ON "public"."personas" FOR SELECT TO "app_voleibol" USING (("public"."app_es_sistema"() OR ("club_id" = "public"."app_club_id"())));
DROP POLICY "Admin o secretaria gestiona los usuarios de su club" ON "public"."usuarios";
CREATE POLICY "Admin o secretaria gestiona los usuarios de su club" ON "public"."usuarios" TO "app_voleibol" USING (("public"."app_es_sistema"() OR ("public"."persona_es_de_mi_club"("persona_id") AND "public"."puede_gestionar_personas"()))) WITH CHECK (("public"."app_es_sistema"() OR ("public"."persona_es_de_mi_club"("persona_id") AND "public"."puede_gestionar_personas"())));
DROP POLICY "Cada usuario actualiza su propia fila" ON "public"."usuarios";
CREATE POLICY "Cada usuario actualiza su propia fila" ON "public"."usuarios" FOR UPDATE TO "app_voleibol" USING (("id" = "public"."app_current_user_id"())) WITH CHECK (("id" = "public"."app_current_user_id"()));
DROP POLICY "Ver los usuarios del propio club" ON "public"."usuarios";
CREATE POLICY "Ver los usuarios del propio club" ON "public"."usuarios" FOR SELECT TO "app_voleibol" USING (("public"."app_es_sistema"() OR ("id" = "public"."app_current_user_id"()) OR "public"."persona_es_de_mi_club"("persona_id")));
