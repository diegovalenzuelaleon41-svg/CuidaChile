-- ════════════════════════════════════════════════════════════════════════
-- CuidaChile — Guardar los datos del registro al crear la cuenta
--
-- Problema: con "Confirm email" activado, signUp() no devuelve sesión y el
-- frontend no puede escribir en perfil (RLS). Se perdían el teléfono, la
-- comuna y la aceptación de los términos (Ley 19.628 y 21.719).
--
-- Solución: /registro los envía en los metadatos de signUp() y el trigger que
-- ya crea el perfil los copia. Claves: telefono, comuna, terminos_version.
--
--  · La fecha de aceptación la pone el servidor, no el teléfono.
--  · Los metadatos los escribe el cliente: se validan antes de copiarlos.
--    rol y operador_estado NO se leen de ahí.
--  · Si un dato no se puede guardar, igual se crean la cuenta y el perfil.
--  · Google no envía estas claves: su consentimiento se guarda como hasta
--    ahora, en /auth/callback.
--
-- Solo cambia la función; el trigger on_auth_user_created_perfil ya la usa.
-- No modifica cuentas existentes. Idempotente.
-- ════════════════════════════════════════════════════════════════════════

create or replace function public.crear_perfil_usuario_nuevo()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_telefono text := btrim(new.raw_user_meta_data ->> 'telefono');
  v_comuna   text := btrim(new.raw_user_meta_data ->> 'comuna');
  v_terminos text := btrim(new.raw_user_meta_data ->> 'terminos_version');
begin
  -- 1. El perfil, igual que antes.
  begin
    insert into public.perfil (id, nombre, email, rol)
    values (
      new.id,
      coalesce(
        nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''),
        nullif(btrim(new.raw_user_meta_data ->> 'name'), ''),
        nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
        'Usuario'
      ),
      coalesce(new.email, 'usuario-' || new.id || '@cuidachile.local'),
      null
    )
    on conflict (id) do nothing;
  exception when others then
    -- Nunca bloquear el registro; el frontend crea la fila si falta.
    raise warning 'crear_perfil_usuario_nuevo(%): %', new.id, sqlerrm;
    return new;
  end;

  -- 2. Consentimiento. Aparte, para que un teléfono rechazado no lo pierda.
  if v_terminos ~ '^v[0-9]+-[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
    begin
      update public.perfil
         set terminos_version = v_terminos,
             terminos_aceptado_en = now()
       where id = new.id;
    exception when others then
      raise warning 'crear_perfil_usuario_nuevo(%), terminos: %', new.id, sqlerrm;
    end;
  end if;

  -- 3. Teléfono: solo celulares chilenos, como los envía el formulario.
  if v_telefono ~ '^\+569[0-9]{8}$' then
    begin
      update public.perfil set telefono = v_telefono where id = new.id;
    exception when others then
      raise warning 'crear_perfil_usuario_nuevo(%), telefono: %', new.id, sqlerrm;
    end;
  end if;

  -- 4. Comuna (se guarda en direccion, como hasta ahora).
  if char_length(v_comuna) between 1 and 80 then
    begin
      update public.perfil set direccion = v_comuna where id = new.id;
    exception when others then
      raise warning 'crear_perfil_usuario_nuevo(%), comuna: %', new.id, sqlerrm;
    end;
  end if;

  return new;
end;
$$;
