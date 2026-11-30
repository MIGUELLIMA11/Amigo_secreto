create extension if not exists pgcrypto;
insert into storage.buckets (id, name, public) values ('participant-photos', 'participant-photos', false) on conflict (id) do nothing;

create type public.draw_status as enum ('pending', 'running', 'completed');

create table public.event_settings (
  id uuid primary key default gen_random_uuid(),
  organizer_id uuid not null references auth.users(id) on delete restrict,
  distributor_id uuid references auth.users(id) on delete restrict,
  name text not null default 'Amigo Secreto da Família',
  celebration_date date,
  suggested_gift_value numeric(10,2) check (suggested_gift_value is null or suggested_gift_value >= 0),
  draw_status public.draw_status not null default 'pending',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.participants (
  id uuid primary key default gen_random_uuid(), event_id uuid not null references public.event_settings(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 2 and 80), whatsapp text not null check (whatsapp ~ '^\\+?[0-9 ()-]{10,20}$'),
  photo_path text, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

create table public.draw_restrictions (
  id uuid primary key default gen_random_uuid(), event_id uuid not null references public.event_settings(id) on delete cascade,
  from_participant_id uuid not null references public.participants(id) on delete cascade,
  to_participant_id uuid not null references public.participants(id) on delete cascade,
  mutual boolean not null default false, unique (event_id, from_participant_id, to_participant_id), check (from_participant_id <> to_participant_id)
);

create table public.draw_results (
  id uuid primary key default gen_random_uuid(), event_id uuid not null references public.event_settings(id) on delete cascade,
  giver_id uuid not null references public.participants(id) on delete restrict, receiver_id uuid not null references public.participants(id) on delete restrict,
  created_at timestamptz not null default now(), unique (event_id, giver_id), unique (event_id, receiver_id), check (giver_id <> receiver_id)
);

create table public.reveal_state (
  participant_id uuid primary key references public.participants(id) on delete cascade, revealed_at timestamptz
);

create table public.participant_secret_tokens (
  participant_id uuid primary key references public.participants(id) on delete cascade, token_hash text not null unique,
  created_at timestamptz not null default now(), expires_at timestamptz
);

create index participants_event_id_idx on public.participants(event_id);
create index draw_restrictions_event_id_idx on public.draw_restrictions(event_id);

create or replace function public.is_event_organizer(target_event uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.event_settings where id = target_event and organizer_id = auth.uid());
$$;

create or replace function public.prevent_participant_changes_after_draw() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.event_settings where id = coalesce(new.event_id, old.event_id) and draw_status <> 'pending') then
    raise exception 'Participantes não podem ser alterados após o sorteio.';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
create trigger participants_locked_after_draw before insert or update or delete on public.participants for each row execute function public.prevent_participant_changes_after_draw();
create trigger restrictions_locked_after_draw before insert or update or delete on public.draw_restrictions for each row execute function public.prevent_participant_changes_after_draw();

create or replace function public.finalize_draw(p_event_id uuid, p_assignments jsonb, p_tokens jsonb) returns void language plpgsql security definer set search_path = public as $$
declare expected_count integer; inserted_count integer; assignment_count integer; invalid_count integer;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_event_id::text, 0));
  update public.event_settings set draw_status = 'running', updated_at = now() where id = p_event_id and draw_status = 'pending';
  if not found then raise exception 'O sorteio já foi iniciado ou concluído.'; end if;
  select count(*) into expected_count from public.participants where event_id = p_event_id;
  select count(*) into assignment_count from jsonb_array_elements(p_assignments);
  select count(*) into invalid_count from jsonb_array_elements(p_assignments) item
    where not exists (select 1 from public.participants p where p.event_id = p_event_id and p.id = (item->>'giver_id')::uuid)
       or not exists (select 1 from public.participants p where p.event_id = p_event_id and p.id = (item->>'receiver_id')::uuid)
       or (item->>'giver_id')::uuid = (item->>'receiver_id')::uuid
       or exists (select 1 from public.draw_restrictions r where r.event_id = p_event_id and r.from_participant_id = (item->>'giver_id')::uuid and (r.to_participant_id = (item->>'receiver_id')::uuid or (r.mutual and r.from_participant_id = (item->>'receiver_id')::uuid and r.to_participant_id = (item->>'giver_id')::uuid)));
  if expected_count < 2 or assignment_count <> expected_count or invalid_count > 0 or (select count(distinct item->>'giver_id') from jsonb_array_elements(p_assignments) item) <> expected_count or (select count(distinct item->>'receiver_id') from jsonb_array_elements(p_assignments) item) <> expected_count then raise exception 'Resultado incompleto ou inválido.'; end if;
  insert into public.participant_secret_tokens(participant_id, token_hash)
    select (item->>'participant_id')::uuid, item->>'token_hash' from jsonb_array_elements(p_tokens) item;
  insert into public.draw_results(event_id, giver_id, receiver_id)
    select p_event_id, (item->>'giver_id')::uuid, (item->>'receiver_id')::uuid from jsonb_array_elements(p_assignments) item;
  get diagnostics inserted_count = row_count;
  if expected_count < 2 or jsonb_array_length(p_tokens) <> expected_count or inserted_count <> expected_count or (select count(*) from public.draw_results where event_id = p_event_id) <> expected_count then raise exception 'Resultado incompleto ou inválido.'; end if;
  update public.event_settings set draw_status = 'completed', updated_at = now() where id = p_event_id;
exception when others then
  delete from public.draw_results where event_id = p_event_id and created_at >= now() - interval '1 minute';
  delete from public.participant_secret_tokens where participant_id in (select id from public.participants where event_id = p_event_id);
  update public.event_settings set draw_status = 'pending', updated_at = now() where id = p_event_id;
  raise;
end;
$$;

alter table public.event_settings enable row level security;
alter table public.participants enable row level security;
alter table public.draw_restrictions enable row level security;
alter table public.draw_results enable row level security;
alter table public.reveal_state enable row level security;
alter table public.participant_secret_tokens enable row level security;

create policy organizer_event on public.event_settings for all using (organizer_id = auth.uid()) with check (organizer_id = auth.uid());
create policy organizer_participants on public.participants for all using (public.is_event_organizer(event_id)) with check (public.is_event_organizer(event_id));
create policy organizer_restrictions on public.draw_restrictions for all using (public.is_event_organizer(event_id)) with check (public.is_event_organizer(event_id));
create policy organizer_reveal_status on public.reveal_state for select using (exists (select 1 from public.participants p where p.id = participant_id and public.is_event_organizer(p.event_id)));
revoke all on public.draw_results from anon, authenticated;
revoke all on public.participant_secret_tokens from anon, authenticated;
revoke execute on function public.finalize_draw(uuid, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.finalize_draw(uuid, jsonb, jsonb) to service_role;

create policy organizer_photo_read on storage.objects for select to authenticated using (bucket_id = 'participant-photos' and public.is_event_organizer((storage.foldername(name))[1]::uuid));
create policy organizer_photo_write on storage.objects for insert to authenticated with check (bucket_id = 'participant-photos' and public.is_event_organizer((storage.foldername(name))[1]::uuid));
create policy organizer_photo_update on storage.objects for update to authenticated using (bucket_id = 'participant-photos' and public.is_event_organizer((storage.foldername(name))[1]::uuid));
create policy organizer_photo_delete on storage.objects for delete to authenticated using (bucket_id = 'participant-photos' and public.is_event_organizer((storage.foldername(name))[1]::uuid));
