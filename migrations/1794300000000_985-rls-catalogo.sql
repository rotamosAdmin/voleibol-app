-- Up Migration

-- Techdebt #985 (fase 5 de #892, la última): RLS real en el catálogo y la
-- configuración. Con ella ya no queda ninguna política "Acceso de la
-- aplicación (RLS real pendiente)". Sustituye también las que quedaban
-- anuladas por ella ("Lectura para autenticados", "Solo admin gestiona …",
-- que habrían dejado a dirección técnica sin equipos ni temporadas).
--
-- - Lectura: cualquier usuario del club. Las páginas públicas leen el club y
--   los textos legales por el camino de sistema, y la web pública, por sus
--   vistas.
-- - Club, pabellones, canchas, checklist, patrocinadores, textos legales y
--   configuración de alertas: el admin (gestionarClub). Los balones de cada
--   cancha, el admin o el responsable de material (gestionarBalones).
-- - Cierres de pabellón: el personal del club (los completa el entrenador).
-- - Equipos, temporadas y competiciones (catálogo, clasificaciones,
--   organizadores, proveedores): la gestión deportiva o la sincronización.
-- - Escudos de los clubes rivales: cualquier usuario del club; es una caché
--   que rellena quien ve el escudo por primera vez.
--
-- Todas aceptan además el camino de sistema.

DROP POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."canchas";
DROP POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."canchas_balones";
DROP POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."catalogo_competiciones_proveedor";
DROP POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."cierres_pabellon";
DROP POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."cierres_pabellon_items";
DROP POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."clasificaciones";
DROP POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."clubes";
DROP POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."competiciones";
DROP POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."configuracion_alertas";
DROP POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."equipos";
DROP POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."escudos_clubes";
DROP POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."pabellon_checklist_items";
DROP POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."pabellones";
DROP POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."patrocinadores";
DROP POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."proveedores_competicion";
DROP POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."temporada_organizadores";
DROP POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."temporadas";
DROP POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."textos_legales";
DROP POLICY "Lectura para autenticados" ON "public"."canchas";
DROP POLICY "Lectura para autenticados" ON "public"."clubes";
DROP POLICY "Lectura para autenticados" ON "public"."equipos";
DROP POLICY "Lectura para autenticados" ON "public"."pabellones";
DROP POLICY "Lectura para autenticados" ON "public"."temporadas";
DROP POLICY "Solo admin gestiona canchas" ON "public"."canchas";
DROP POLICY "Solo admin gestiona clubes" ON "public"."clubes";
DROP POLICY "Solo admin gestiona equipos" ON "public"."equipos";
DROP POLICY "Solo admin gestiona pabellones" ON "public"."pabellones";
DROP POLICY "Solo admin gestiona temporadas" ON "public"."temporadas";

CREATE POLICY "Lectura para los usuarios del club" ON "public"."clubes" FOR SELECT TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select app_club_id()) IS NOT NULL);
CREATE POLICY "El admin gestiona el club" ON "public"."clubes" TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select es_admin()))
  WITH CHECK ((select app_es_sistema()) OR (select es_admin()));
CREATE POLICY "Lectura para los usuarios del club" ON "public"."pabellones" FOR SELECT TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select app_club_id()) IS NOT NULL);
CREATE POLICY "El admin gestiona los pabellones" ON "public"."pabellones" TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select es_admin()))
  WITH CHECK ((select app_es_sistema()) OR (select es_admin()));
CREATE POLICY "Lectura para los usuarios del club" ON "public"."canchas" FOR SELECT TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select app_club_id()) IS NOT NULL);
CREATE POLICY "El admin gestiona las canchas" ON "public"."canchas" TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select es_admin()))
  WITH CHECK ((select app_es_sistema()) OR (select es_admin()));
CREATE POLICY "Lectura para los usuarios del club" ON "public"."pabellon_checklist_items" FOR SELECT TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select app_club_id()) IS NOT NULL);
CREATE POLICY "El admin gestiona la checklist" ON "public"."pabellon_checklist_items" TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select es_admin()))
  WITH CHECK ((select app_es_sistema()) OR (select es_admin()));
CREATE POLICY "Lectura para los usuarios del club" ON "public"."patrocinadores" FOR SELECT TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select app_club_id()) IS NOT NULL);
CREATE POLICY "El admin gestiona los patrocinadores" ON "public"."patrocinadores" TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select es_admin()))
  WITH CHECK ((select app_es_sistema()) OR (select es_admin()));
CREATE POLICY "Lectura para los usuarios del club" ON "public"."textos_legales" FOR SELECT TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select app_club_id()) IS NOT NULL);
CREATE POLICY "El admin gestiona los textos legales" ON "public"."textos_legales" TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select es_admin()))
  WITH CHECK ((select app_es_sistema()) OR (select es_admin()));
CREATE POLICY "Lectura para los usuarios del club" ON "public"."configuracion_alertas" FOR SELECT TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select app_club_id()) IS NOT NULL);
CREATE POLICY "El admin configura las alertas" ON "public"."configuracion_alertas" TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select es_admin()))
  WITH CHECK ((select app_es_sistema()) OR (select es_admin()));
CREATE POLICY "Lectura para los usuarios del club" ON "public"."canchas_balones" FOR SELECT TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select app_club_id()) IS NOT NULL);
CREATE POLICY "Admin o material gestiona los balones" ON "public"."canchas_balones" TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select usuario_activo_con_rol(app_current_user_id(), ARRAY['admin'::text, 'responsable_material'::text])))
  WITH CHECK ((select app_es_sistema()) OR (select usuario_activo_con_rol(app_current_user_id(), ARRAY['admin'::text, 'responsable_material'::text])));
CREATE POLICY "Lectura para los usuarios del club" ON "public"."cierres_pabellon" FOR SELECT TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select app_club_id()) IS NOT NULL);
CREATE POLICY "El personal del club cierra el pabellon" ON "public"."cierres_pabellon" TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select es_personal_del_club()))
  WITH CHECK ((select app_es_sistema()) OR (select es_personal_del_club()));
CREATE POLICY "Lectura para los usuarios del club" ON "public"."cierres_pabellon_items" FOR SELECT TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select app_club_id()) IS NOT NULL);
CREATE POLICY "El personal del club cierra el pabellon" ON "public"."cierres_pabellon_items" TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select es_personal_del_club()))
  WITH CHECK ((select app_es_sistema()) OR (select es_personal_del_club()));
CREATE POLICY "Lectura para los usuarios del club" ON "public"."equipos" FOR SELECT TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select app_club_id()) IS NOT NULL);
CREATE POLICY "La gestion deportiva escribe" ON "public"."equipos" TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select puede_gestionar_deportivo()))
  WITH CHECK ((select app_es_sistema()) OR (select puede_gestionar_deportivo()));
CREATE POLICY "Lectura para los usuarios del club" ON "public"."temporadas" FOR SELECT TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select app_club_id()) IS NOT NULL);
CREATE POLICY "La gestion deportiva escribe" ON "public"."temporadas" TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select puede_gestionar_deportivo()))
  WITH CHECK ((select app_es_sistema()) OR (select puede_gestionar_deportivo()));
CREATE POLICY "Lectura para los usuarios del club" ON "public"."temporada_organizadores" FOR SELECT TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select app_club_id()) IS NOT NULL);
CREATE POLICY "La gestion deportiva escribe" ON "public"."temporada_organizadores" TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select puede_gestionar_deportivo()))
  WITH CHECK ((select app_es_sistema()) OR (select puede_gestionar_deportivo()));
CREATE POLICY "Lectura para los usuarios del club" ON "public"."competiciones" FOR SELECT TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select app_club_id()) IS NOT NULL);
CREATE POLICY "La gestion deportiva escribe" ON "public"."competiciones" TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select puede_gestionar_deportivo()))
  WITH CHECK ((select app_es_sistema()) OR (select puede_gestionar_deportivo()));
CREATE POLICY "Lectura para los usuarios del club" ON "public"."proveedores_competicion" FOR SELECT TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select app_club_id()) IS NOT NULL);
CREATE POLICY "La gestion deportiva escribe" ON "public"."proveedores_competicion" TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select puede_gestionar_deportivo()))
  WITH CHECK ((select app_es_sistema()) OR (select puede_gestionar_deportivo()));
CREATE POLICY "Lectura para los usuarios del club" ON "public"."catalogo_competiciones_proveedor" FOR SELECT TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select app_club_id()) IS NOT NULL);
CREATE POLICY "La gestion deportiva escribe" ON "public"."catalogo_competiciones_proveedor" TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select puede_gestionar_deportivo()))
  WITH CHECK ((select app_es_sistema()) OR (select puede_gestionar_deportivo()));
CREATE POLICY "Lectura para los usuarios del club" ON "public"."clasificaciones" FOR SELECT TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select app_club_id()) IS NOT NULL);
CREATE POLICY "La gestion deportiva escribe" ON "public"."clasificaciones" TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select puede_gestionar_deportivo()))
  WITH CHECK ((select app_es_sistema()) OR (select puede_gestionar_deportivo()));
CREATE POLICY "Lectura para los usuarios del club" ON "public"."escudos_clubes" FOR SELECT TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select app_club_id()) IS NOT NULL);
CREATE POLICY "Los usuarios del club guardan escudos" ON "public"."escudos_clubes" TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select app_club_id()) IS NOT NULL)
  WITH CHECK ((select app_es_sistema()) OR (select app_club_id()) IS NOT NULL);


-- Down Migration

DROP POLICY "Lectura para los usuarios del club" ON "public"."clubes";
DROP POLICY "El admin gestiona el club" ON "public"."clubes";
DROP POLICY "Lectura para los usuarios del club" ON "public"."pabellones";
DROP POLICY "El admin gestiona los pabellones" ON "public"."pabellones";
DROP POLICY "Lectura para los usuarios del club" ON "public"."canchas";
DROP POLICY "El admin gestiona las canchas" ON "public"."canchas";
DROP POLICY "Lectura para los usuarios del club" ON "public"."pabellon_checklist_items";
DROP POLICY "El admin gestiona la checklist" ON "public"."pabellon_checklist_items";
DROP POLICY "Lectura para los usuarios del club" ON "public"."patrocinadores";
DROP POLICY "El admin gestiona los patrocinadores" ON "public"."patrocinadores";
DROP POLICY "Lectura para los usuarios del club" ON "public"."textos_legales";
DROP POLICY "El admin gestiona los textos legales" ON "public"."textos_legales";
DROP POLICY "Lectura para los usuarios del club" ON "public"."configuracion_alertas";
DROP POLICY "El admin configura las alertas" ON "public"."configuracion_alertas";
DROP POLICY "Lectura para los usuarios del club" ON "public"."canchas_balones";
DROP POLICY "Admin o material gestiona los balones" ON "public"."canchas_balones";
DROP POLICY "Lectura para los usuarios del club" ON "public"."cierres_pabellon";
DROP POLICY "El personal del club cierra el pabellon" ON "public"."cierres_pabellon";
DROP POLICY "Lectura para los usuarios del club" ON "public"."cierres_pabellon_items";
DROP POLICY "El personal del club cierra el pabellon" ON "public"."cierres_pabellon_items";
DROP POLICY "Lectura para los usuarios del club" ON "public"."equipos";
DROP POLICY "La gestion deportiva escribe" ON "public"."equipos";
DROP POLICY "Lectura para los usuarios del club" ON "public"."temporadas";
DROP POLICY "La gestion deportiva escribe" ON "public"."temporadas";
DROP POLICY "Lectura para los usuarios del club" ON "public"."temporada_organizadores";
DROP POLICY "La gestion deportiva escribe" ON "public"."temporada_organizadores";
DROP POLICY "Lectura para los usuarios del club" ON "public"."competiciones";
DROP POLICY "La gestion deportiva escribe" ON "public"."competiciones";
DROP POLICY "Lectura para los usuarios del club" ON "public"."proveedores_competicion";
DROP POLICY "La gestion deportiva escribe" ON "public"."proveedores_competicion";
DROP POLICY "Lectura para los usuarios del club" ON "public"."catalogo_competiciones_proveedor";
DROP POLICY "La gestion deportiva escribe" ON "public"."catalogo_competiciones_proveedor";
DROP POLICY "Lectura para los usuarios del club" ON "public"."clasificaciones";
DROP POLICY "La gestion deportiva escribe" ON "public"."clasificaciones";
DROP POLICY "Lectura para los usuarios del club" ON "public"."escudos_clubes";
DROP POLICY "Los usuarios del club guardan escudos" ON "public"."escudos_clubes";

CREATE POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."canchas" TO "app_voleibol" USING (true) WITH CHECK (true);
CREATE POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."canchas_balones" TO "app_voleibol" USING (true) WITH CHECK (true);
CREATE POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."catalogo_competiciones_proveedor" TO "app_voleibol" USING (true) WITH CHECK (true);
CREATE POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."cierres_pabellon" TO "app_voleibol" USING (true) WITH CHECK (true);
CREATE POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."cierres_pabellon_items" TO "app_voleibol" USING (true) WITH CHECK (true);
CREATE POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."clasificaciones" TO "app_voleibol" USING (true) WITH CHECK (true);
CREATE POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."clubes" TO "app_voleibol" USING (true) WITH CHECK (true);
CREATE POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."competiciones" TO "app_voleibol" USING (true) WITH CHECK (true);
CREATE POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."configuracion_alertas" TO "app_voleibol" USING (true) WITH CHECK (true);
CREATE POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."equipos" TO "app_voleibol" USING (true) WITH CHECK (true);
CREATE POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."escudos_clubes" TO "app_voleibol" USING (true) WITH CHECK (true);
CREATE POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."pabellon_checklist_items" TO "app_voleibol" USING (true) WITH CHECK (true);
CREATE POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."pabellones" TO "app_voleibol" USING (true) WITH CHECK (true);
CREATE POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."patrocinadores" TO "app_voleibol" USING (true) WITH CHECK (true);
CREATE POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."proveedores_competicion" TO "app_voleibol" USING (true) WITH CHECK (true);
CREATE POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."temporada_organizadores" TO "app_voleibol" USING (true) WITH CHECK (true);
CREATE POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."temporadas" TO "app_voleibol" USING (true) WITH CHECK (true);
CREATE POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."textos_legales" TO "app_voleibol" USING (true) WITH CHECK (true);
CREATE POLICY "Lectura para autenticados" ON "public"."canchas" FOR SELECT TO "app_voleibol" USING (("public"."app_current_user_id"() IS NOT NULL));
CREATE POLICY "Lectura para autenticados" ON "public"."clubes" FOR SELECT TO "app_voleibol" USING (("public"."app_current_user_id"() IS NOT NULL));
CREATE POLICY "Lectura para autenticados" ON "public"."equipos" FOR SELECT TO "app_voleibol" USING (("public"."app_current_user_id"() IS NOT NULL));
CREATE POLICY "Lectura para autenticados" ON "public"."pabellones" FOR SELECT TO "app_voleibol" USING (("public"."app_current_user_id"() IS NOT NULL));
CREATE POLICY "Lectura para autenticados" ON "public"."temporadas" FOR SELECT TO "app_voleibol" USING (("public"."app_current_user_id"() IS NOT NULL));
CREATE POLICY "Solo admin gestiona canchas" ON "public"."canchas" TO "app_voleibol" USING ("public"."es_admin"()) WITH CHECK ("public"."es_admin"());
CREATE POLICY "Solo admin gestiona clubes" ON "public"."clubes" TO "app_voleibol" USING ("public"."es_admin"()) WITH CHECK ("public"."es_admin"());
CREATE POLICY "Solo admin gestiona equipos" ON "public"."equipos" TO "app_voleibol" USING ("public"."es_admin"()) WITH CHECK ("public"."es_admin"());
CREATE POLICY "Solo admin gestiona pabellones" ON "public"."pabellones" TO "app_voleibol" USING ("public"."es_admin"()) WITH CHECK ("public"."es_admin"());
CREATE POLICY "Solo admin gestiona temporadas" ON "public"."temporadas" TO "app_voleibol" USING ("public"."es_admin"()) WITH CHECK ("public"."es_admin"());
