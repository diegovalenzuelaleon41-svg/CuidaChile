-- ════════════════════════════════════════════════════════════════════════
-- CuidaChile — Contactar al ciudadano de un caso (SOS o acompañamiento)
--
-- Problema: el teléfono se copiaba a la alerta solo al crearla. Si el perfil
-- no lo tenía (registro con Google, o con correo sin confirmar) el caso
-- quedaba sin teléfono para siempre. Además viajaba en la fila de la alerta,
-- que leen TODOS los operadores aprobados (RLS filtra filas, no columnas).
--
-- 1. normalizar_telefono(): formato único +569XXXXXXXX. Un trigger lo aplica
--    al guardar perfil.telefono.
-- 2. private.caso_contacto: copia, al abrir el caso, del teléfono y de los
--    contactos prioritarios. Ningún cliente la lee directamente.
--    alertas/acompanamientos.usuario_telefono quedan en NULL.
-- 3. Si el ciudadano agrega su teléfono con el caso abierto, la copia se
--    actualiza y el operador se entera por la bitácora.
-- 4. public.caso_bitacora: llamadas, intentos y solicitudes. Solo se agrega
--    (por funciones), nunca contiene números.
-- 5. Funciones para el operador ASIGNADO y con el caso abierto:
--      contacto_caso(caso)            → teléfono enmascarado y prioritarios
--      iniciar_llamada(caso,contacto) → entrega el número y lo registra
--      solicitar_telefono(caso)       → mensaje de chat con botón
--    Los fallos vuelven como { ok:false, codigo }, no como excepción: una
--    excepción desharía el registro del intento.
--
-- Aplicar DESPUÉS de publicar la app nueva: la anterior lee usuario_telefono.
-- Requiere 20261118000000. Idempotente.
-- ════════════════════════════════════════════════════════════════════════

begin;

create schema if not exists private;

-- De 20261223000000, por si aún no está aplicada (la app también necesita su política).
alter table public.contactos add column if not exists prioritario boolean not null default false;

-- ── 1. Normalizar ───────────────────────────────────────────────────────
-- "9 1234 5678", "56912345678", "+56 9 1234-5678" → "+56912345678".
-- Acepta fijos chilenos (9 dígitos) y extranjeros solo con "+". Con 8 dígitos
-- no adivina: en una emergencia un número equivocado es peor que ninguno.
create or replace function public.normalizar_telefono(p text)
returns text
language plpgsql
immutable
set search_path = public
as $$
declare
  v_mas boolean := btrim(coalesce(p, '')) ~ '^(\+|00)';
  d     text := regexp_replace(coalesce(p, ''), '\D', '', 'g');
begin
  d := regexp_replace(d, '^00', '');
  if d ~ '^56[2-9][0-9]{8}$' then return '+' || d; end if;
  if d ~ '^56' then return null; end if;
  if v_mas then
    return case when d ~ '^[1-9][0-9]{7,14}$' then '+' || d end;
  end if;
  d := regexp_replace(d, '^0', '');
  return case when d ~ '^[2-9][0-9]{8}$' then '+56' || d end;
end;
$$;

create or replace function public.normalizar_telefono_perfil()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if nullif(btrim(new.telefono), '') is null then
    new.telefono := null;
    return new;
  end if;
  if tg_op = 'UPDATE' and new.telefono is not distinct from old.telefono then
    return new;
  end if;
  new.telefono := public.normalizar_telefono(new.telefono);
  if new.telefono is null then
    raise exception 'El teléfono no es válido.' using errcode = '22023', hint = 'telefono_invalido';
  end if;
  return new;
end;
$$;

drop trigger if exists perfil_normalizar_telefono on public.perfil;
create trigger perfil_normalizar_telefono
  before insert or update of telefono on public.perfil
  for each row execute function public.normalizar_telefono_perfil();

-- Perfiles existentes: solo los que se pueden convertir con certeza.
update public.perfil
   set telefono = public.normalizar_telefono(telefono)
 where telefono is not null
   and public.normalizar_telefono(telefono) is not null
   and telefono is distinct from public.normalizar_telefono(telefono);

-- ── 2. Copia privada por caso ───────────────────────────────────────────
create table if not exists private.caso_contacto (
  caso_id         uuid primary key,          -- alertas.id o acompanamientos.id
  usuario_id      uuid not null references public.perfil(id) on delete cascade,
  telefono        text,
  prioritarios    jsonb not null default '[]'::jsonb,  -- [{id, nombre, relacion, telefono}]
  contactos_total integer not null default 0,
  creado_en       timestamptz not null default now()
);
alter table private.caso_contacto enable row level security;
revoke all on private.caso_contacto from public, anon, authenticated;

create or replace function private.copiar_contacto_caso(p_caso uuid, p_usuario uuid)
returns void
language sql
security definer
set search_path = public
as $$
  insert into private.caso_contacto (caso_id, usuario_id, telefono, prioritarios, contactos_total)
  select p_caso, p.id, public.normalizar_telefono(p.telefono),
         coalesce((
           select jsonb_agg(jsonb_build_object(
                    'id', c.id, 'nombre', c.nombre, 'relacion', c.relacion,
                    'telefono', public.normalizar_telefono(c.telefono)) order by c.nombre)
             from public.contactos c
            where c.usuario_id = p.id and c.prioritario), '[]'::jsonb),
         (select count(*) from public.contactos c where c.usuario_id = p.id)
    from public.perfil p
   where p.id = p_usuario
  on conflict (caso_id) do nothing;
$$;
revoke all on function private.copiar_contacto_caso(uuid, uuid) from public, anon, authenticated;

create or replace function public.guardar_contacto_caso()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform private.copiar_contacto_caso(new.id, new.usuario_id);
  return new;
exception when others then
  -- Un SOS nunca se cae por esto.
  raise warning 'guardar_contacto_caso(%): %', new.id, sqlstate;
  return new;
end;
$$;
revoke execute on function public.guardar_contacto_caso() from public, anon, authenticated;

drop trigger if exists alertas_contacto_caso on public.alertas;
create trigger alertas_contacto_caso
  after insert on public.alertas
  for each row execute function public.guardar_contacto_caso();

drop trigger if exists acompanamientos_contacto_caso on public.acompanamientos;
create trigger acompanamientos_contacto_caso
  after insert on public.acompanamientos
  for each row execute function public.guardar_contacto_caso();

-- La fila visible para todos los operadores ya no lleva el teléfono.
create or replace function public.completar_alerta()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  select p.nombre into new.usuario_nombre from public.perfil p where p.id = new.usuario_id;
  new.usuario_telefono := null;

  if auth.uid() is not null then
    new.estado         := 'activa';
    new.operador_id    := null;
    new.atendida_en    := null;
    new.cerrada_en     := null;
    new.motivo_cierre  := null;
    new.creada_en      := now();
    new.coaccion       := false;
    new.coaccion_en    := null;
  end if;
  new.actualizado_en := now();
  return new;
end;
$$;
revoke execute on function public.completar_alerta() from public, anon, authenticated;

create or replace function public.completar_acompanamiento()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  select p.nombre into new.usuario_nombre from public.perfil p where p.id = new.usuario_id;
  new.usuario_telefono := null;
  return new;
end;
$$;
revoke execute on function public.completar_acompanamiento() from public, anon, authenticated;

-- Casos abiertos ahora: copia completa. Los cerrados conservan solo su teléfono.
select private.copiar_contacto_caso(id, usuario_id) from public.alertas where estado in ('activa', 'en_atencion');
select private.copiar_contacto_caso(id, usuario_id) from public.acompanamientos where estado in ('PENDIENTE', 'EN_CURSO');

insert into private.caso_contacto (caso_id, usuario_id, telefono)
select id, usuario_id, usuario_telefono from public.alertas where usuario_telefono is not null
union all
select id, usuario_id, usuario_telefono from public.acompanamientos where usuario_telefono is not null
on conflict (caso_id) do nothing;

-- Sin los triggers de validación: cambiarían actualizado_en, y con eso el
-- panel ocultaría una "señal perdida" real.
alter table public.alertas disable trigger alertas_validar;
update public.alertas set usuario_telefono = null where usuario_telefono is not null;
alter table public.alertas enable trigger alertas_validar;
alter table public.acompanamientos disable trigger acompanamientos_validar;
update public.acompanamientos set usuario_telefono = null where usuario_telefono is not null;
alter table public.acompanamientos enable trigger acompanamientos_validar;

-- ── 3. Bitácora de contacto ─────────────────────────────────────────────
create table if not exists public.caso_bitacora (
  id                uuid primary key default gen_random_uuid(),
  alerta_id         uuid references public.alertas(id) on delete cascade,
  acompanamiento_id uuid references public.acompanamientos(id) on delete cascade,
  operador_id       uuid references public.perfil(id) on delete set null,
  evento            text not null check (evento in (
                      'llamada_iniciada', 'llamada_sin_telefono', 'contacto_llamado',
                      'telefono_solicitado', 'telefono_registrado')),
  contacto_id       uuid,          -- a quién se llamó (sin nombre ni número)
  creado_en         timestamptz not null default now(),
  constraint caso_bitacora_un_caso check (num_nonnulls(alerta_id, acompanamiento_id) = 1)
);
comment on table public.caso_bitacora is
  'Auditoría de contacto con el ciudadano (Ley 19.628 y 21.719). Solo se agrega; nunca guarda teléfonos.';

create index if not exists caso_bitacora_alerta on public.caso_bitacora (alerta_id, creado_en) where alerta_id is not null;
create index if not exists caso_bitacora_acomp on public.caso_bitacora (acompanamiento_id, creado_en) where acompanamiento_id is not null;

alter table public.caso_bitacora enable row level security;
revoke all on public.caso_bitacora from public, anon, authenticated;
grant select on public.caso_bitacora to authenticated;

drop policy if exists caso_bitacora_select on public.caso_bitacora;
create policy caso_bitacora_select on public.caso_bitacora
  for select to authenticated
  using (
    ((select public.es_operador_aprobado()) and (
      exists (select 1 from public.alertas a where a.id = caso_bitacora.alerta_id and a.operador_id = (select auth.uid()))
      or exists (select 1 from public.acompanamientos a where a.id = caso_bitacora.acompanamiento_id and a.operador_id = (select auth.uid()))
    ))
    or exists (select 1 from public.perfil p where p.id = (select auth.uid()) and p.rol::text in ('supervisor', 'admin'))
  );

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'caso_bitacora'
  ) then
    alter publication supabase_realtime add table public.caso_bitacora;
  end if;
end $$;

-- El ciudadano agregó o corrigió su teléfono con un caso abierto.
create or replace function public.actualizar_telefono_casos()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.telefono is null or new.telefono is not distinct from old.telefono then
    return null;
  end if;
  with abiertos as (
    select id as alerta, null::uuid as acomp from public.alertas
     where usuario_id = new.id and estado in ('activa', 'en_atencion')
    union all
    select null, id from public.acompanamientos
     where usuario_id = new.id and estado in ('PENDIENTE', 'EN_CURSO')
  ), copia as (
    update private.caso_contacto c set telefono = new.telefono
      from abiertos where c.caso_id = coalesce(abiertos.alerta, abiertos.acomp)
    returning c.caso_id
  )
  insert into public.caso_bitacora (alerta_id, acompanamiento_id, evento)
  select alerta, acomp, 'telefono_registrado' from abiertos
   where coalesce(alerta, acomp) in (select caso_id from copia);
  return null;
exception when others then
  raise warning 'actualizar_telefono_casos(%): %', new.id, sqlstate;
  return null;
end;
$$;
revoke execute on function public.actualizar_telefono_casos() from public, anon, authenticated;

drop trigger if exists perfil_telefono_casos on public.perfil;
create trigger perfil_telefono_casos
  after update of telefono on public.perfil
  for each row execute function public.actualizar_telefono_casos();

-- ── 4. Mensaje de chat con botón ────────────────────────────────────────
alter table public.mensajes add column if not exists accion text;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'mensajes_accion_valida' and conrelid = 'public.mensajes'::regclass) then
    alter table public.mensajes
      add constraint mensajes_accion_valida check (accion is null or accion = 'solicitar_telefono');
  end if;
end $$;

-- La hora la pone el servidor, y `accion` solo la pone solicitar_telefono().
create or replace function public.sellar_mensaje()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.creado_en := now();
  if coalesce(current_setting('cuidachile.mensaje_accion', true), '') <> 'on' then
    new.accion := null;
  end if;
  return new;
end;
$$;

-- ── 5. Funciones del operador ───────────────────────────────────────────
-- Caso abierto y asignado a quien llama, o ninguna fila.
create or replace function private.caso_del_operador(p_caso uuid)
returns table (alerta_id uuid, acompanamiento_id uuid, coaccion boolean)
language sql
stable
security definer
set search_path = public
as $$
  select a.id, null::uuid, a.coaccion from public.alertas a
   where a.id = p_caso and a.operador_id = auth.uid() and a.estado = 'en_atencion' and public.es_operador_aprobado()
  union all
  select null, r.id, false from public.acompanamientos r
   where r.id = p_caso and r.operador_id = auth.uid() and r.estado = 'EN_CURSO' and public.es_operador_aprobado()
$$;
revoke all on function private.caso_del_operador(uuid) from public, anon, authenticated;

create or replace function public.contacto_caso(p_caso uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_caso record;
  v_c    private.caso_contacto;
begin
  select * into v_caso from private.caso_del_operador(p_caso);
  if not found then
    return jsonb_build_object('ok', false, 'codigo', 'CASE_NOT_ASSIGNED');
  end if;
  select * into v_c from private.caso_contacto where caso_id = p_caso;
  return jsonb_build_object(
    'ok', true,
    'tiene_telefono', v_c.telefono is not null,
    'telefono_oculto', case when v_c.telefono is not null then '•••• ' || right(v_c.telefono, 4) end,
    'contactos', coalesce(v_c.contactos_total, 0),
    'prioritarios', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', e ->> 'id', 'nombre', e ->> 'nombre', 'relacion', e ->> 'relacion',
               'tiene_telefono', e ->> 'telefono' is not null) order by n)
        from jsonb_array_elements(v_c.prioritarios) with ordinality as t(e, n)), '[]'::jsonb)
  );
end;
$$;

create or replace function public.iniciar_llamada(p_caso uuid, p_contacto uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caso record;
  v_c    private.caso_contacto;
  v_tel  text;
begin
  select * into v_caso from private.caso_del_operador(p_caso);
  if not found then
    return jsonb_build_object('ok', false, 'codigo', 'CASE_NOT_ASSIGNED');
  end if;
  -- Llamarlo podría delatarlo ante quien lo está obligando.
  if v_caso.coaccion and p_contacto is null then
    return jsonb_build_object('ok', false, 'codigo', 'DURESS_ACTIVE');
  end if;

  select * into v_c from private.caso_contacto where caso_id = p_caso;
  if p_contacto is null then
    v_tel := v_c.telefono;
  else
    select e ->> 'telefono' into v_tel
      from jsonb_array_elements(coalesce(v_c.prioritarios, '[]'::jsonb)) e
     where e ->> 'id' = p_contacto::text;
    if not found then
      return jsonb_build_object('ok', false, 'codigo', 'CONTACT_NOT_FOUND');
    end if;
  end if;

  -- Un doble clic no llena la bitácora de intentos fallidos iguales.
  if v_tel is not null or not exists (
    select 1 from public.caso_bitacora b
     where coalesce(b.alerta_id, b.acompanamiento_id) = p_caso and b.evento = 'llamada_sin_telefono'
       and b.contacto_id is not distinct from p_contacto and b.creado_en > now() - interval '1 minute'
  ) then
    insert into public.caso_bitacora (alerta_id, acompanamiento_id, operador_id, evento, contacto_id)
    values (v_caso.alerta_id, v_caso.acompanamiento_id, auth.uid(),
            case when v_tel is null then 'llamada_sin_telefono'
                 when p_contacto is null then 'llamada_iniciada'
                 else 'contacto_llamado' end,
            p_contacto);
  end if;

  if v_tel is null then
    return jsonb_build_object('ok', false, 'codigo', 'PHONE_NOT_REGISTERED');
  end if;
  return jsonb_build_object('ok', true, 'telefono', v_tel);
end;
$$;

create or replace function public.solicitar_telefono(p_caso uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caso record;
begin
  select * into v_caso from private.caso_del_operador(p_caso);
  if not found then
    return jsonb_build_object('ok', false, 'codigo', 'CASE_NOT_ASSIGNED');
  end if;
  if v_caso.coaccion then
    return jsonb_build_object('ok', false, 'codigo', 'DURESS_ACTIVE');
  end if;
  if exists (select 1 from private.caso_contacto where caso_id = p_caso and telefono is not null) then
    return jsonb_build_object('ok', false, 'codigo', 'PHONE_ALREADY_REGISTERED');
  end if;
  if exists (
    select 1 from public.caso_bitacora b
     where coalesce(b.alerta_id, b.acompanamiento_id) = p_caso
       and b.evento = 'telefono_solicitado' and b.creado_en > now() - interval '2 minutes'
  ) then
    return jsonb_build_object('ok', false, 'codigo', 'ALREADY_REQUESTED');
  end if;

  perform set_config('cuidachile.mensaje_accion', 'on', true);
  insert into public.mensajes (alerta_id, acompanamiento_id, emisor_id, emisor_rol, contenido, accion)
  values (v_caso.alerta_id, v_caso.acompanamiento_id, auth.uid(), 'operador',
          'No tenemos tu número de teléfono. ¿Puedes agregarlo para poder llamarte?', 'solicitar_telefono');
  perform set_config('cuidachile.mensaje_accion', '', true);

  insert into public.caso_bitacora (alerta_id, acompanamiento_id, operador_id, evento)
  values (v_caso.alerta_id, v_caso.acompanamiento_id, auth.uid(), 'telefono_solicitado');
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.contacto_caso(uuid) from public, anon;
revoke all on function public.iniciar_llamada(uuid, uuid) from public, anon;
revoke all on function public.solicitar_telefono(uuid) from public, anon;
grant execute on function public.contacto_caso(uuid) to authenticated;
grant execute on function public.iniciar_llamada(uuid, uuid) to authenticated;
grant execute on function public.solicitar_telefono(uuid) to authenticated;

-- ── 6. Contexto del ciudadano: agrega cuántos contactos son prioritarios ─
create or replace function public.contexto_ciudadano(p_usuario_id uuid)
returns json
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.es_operador_aprobado() then
    raise exception 'Solo operadores aprobados.' using errcode = '42501';
  end if;

  -- Solo ciudadanos que hoy están pidiendo ayuda.
  if not exists (
    select 1 from public.alertas
     where usuario_id = p_usuario_id and estado in ('activa', 'en_atencion')
    union all
    select 1 from public.acompanamientos
     where usuario_id = p_usuario_id and estado in ('PENDIENTE', 'EN_CURSO')
  ) then
    raise exception 'Este ciudadano no tiene casos abiertos.' using errcode = '42501';
  end if;

  return json_build_object(
    'alertas_previas', (
      select count(*) from public.alertas
       where usuario_id = p_usuario_id and tipo = 'sos' and estado not in ('activa', 'en_atencion')
    ),
    'ultima_alerta_previa', (
      select max(creada_en) from public.alertas
       where usuario_id = p_usuario_id and tipo = 'sos' and estado not in ('activa', 'en_atencion')
    ),
    'contactos', (select count(*) from public.contactos where usuario_id = p_usuario_id),
    'prioritarios', (select count(*) from public.contactos where usuario_id = p_usuario_id and prioritario)
  );
end;
$$;

commit;
