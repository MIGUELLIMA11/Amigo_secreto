-- Impede exclusão e alteração da identidade do evento por APIs autenticadas.
-- Não reexecute migrations anteriores.

drop policy if exists organizer_event on public.event_settings;

create policy organizer_event_select
on public.event_settings for select
using (organizer_id = auth.uid());

create policy organizer_event_insert
on public.event_settings for insert
with check (organizer_id = auth.uid());

create policy organizer_event_update
on public.event_settings for update
using (organizer_id = auth.uid())
with check (organizer_id = auth.uid());

create or replace function public.prevent_event_control_field_changes()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'UPDATE'
     and auth.uid() is not null
     and (
       new.id is distinct from old.id
       or new.organizer_id is distinct from old.organizer_id
       or new.distributor_id is distinct from old.distributor_id
       or (
         new.draw_status is distinct from old.draw_status
         and current_setting('app.finalize_draw', true) is distinct from 'on'
       )
     ) then
    raise exception 'A identidade e o estado do evento só podem ser alterados pelo servidor.';
  end if;
  return new;
end;
$$;

drop policy if exists organizer_event_delete on public.event_settings;
