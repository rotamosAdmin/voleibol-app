insert into pabellones (id, nombre, direccion)
values ('00000000-0000-0000-0000-000000000001', 'Pabellón de pruebas', 'Calle Test 1');

insert into canchas (id, pabellon_id, nombre)
values ('00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'Pista de pruebas');

insert into canchas_balones (cancha_id, tipo_balon, cantidad)
values ('00000000-0000-0000-0000-000000000002', 'v4000', 10), ('00000000-0000-0000-0000-000000000002', 'v5000', 10);