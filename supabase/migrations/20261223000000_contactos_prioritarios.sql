-- ════════════════════════════════════════════════════════════════════════
-- CuidaChile — Círculo de confianza ilimitado con contactos prioritarios
--
-- · El límite de 5 contactos vivía solo en la app (Usuario.tsx); aquí no
--   había ninguno, así que no hay nada que quitar en la base.
-- · contactos.prioritario: los prioritarios aparecen primero al avisar a los
--   contactos durante un SOS o una ruta (AvisarContactos.tsx).
-- · Editar un contacto y marcarlo prioritario necesitan UPDATE sobre la fila
--   propia: se agrega esa política. Las demás políticas de contactos (select,
--   insert, delete) se crearon fuera de las migraciones y no se tocan aquí.
--   Si RLS no está activo en contactos, esta política no tiene efecto: revisar
--   en el panel de Supabase (ver auditoría, CUI-002).
--
-- Idempotente: se puede ejecutar más de una vez sin romper nada.
-- ════════════════════════════════════════════════════════════════════════

alter table public.contactos
  add column if not exists prioritario boolean not null default false;

-- Prioritarios primero dentro de cada usuario.
create index if not exists contactos_usuario_prioritario
  on public.contactos (usuario_id, prioritario desc, nombre);

-- Cada usuario edita solo sus contactos, y no puede pasarlos a otra cuenta.
drop policy if exists contactos_update_propio on public.contactos;
create policy contactos_update_propio on public.contactos
  for update to authenticated
  using (usuario_id = (select auth.uid()))
  with check (usuario_id = (select auth.uid()));
