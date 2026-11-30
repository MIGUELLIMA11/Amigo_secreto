-- Correções incrementais de segurança. Não reexecute a migration inicial.

create or replace function public.prevent_event_control_field_changes()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Requisições autenticadas de organizadores não podem alterar a identidade
  -- do evento, o distribuidor ou o estado do sorteio diretamente.
  -- A função finalize_draw é executada com privilégios do servidor.
  if tg_op = 'UPDATE'
     and (
       new.organizer_id is distinct from old.organizer_id
       or new.distributor_id is distinct from old.distributor_id
       or (
         new.draw_status is distinct from old.draw_status
         and current_setting('app.finalize_draw', true) is distinct from 'on'
       )
     )
     and auth.uid() is not null then
    raise exception 'Campos protegidos do evento só podem ser alterados pelo servidor.';
  end if;
  return new;
end;
$$;

drop trigger if exists protect_event_control_fields on public.event_settings;
create trigger protect_event_control_fields
before update on public.event_settings
for each row execute function public.prevent_event_control_field_changes();

create or replace function public.prevent_participant_changes_after_draw()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  target_event uuid;
  target_status public.draw_status;
begin
  target_event := case when tg_op = 'DELETE' then old.event_id else new.event_id end;

  -- O lock da linha do evento serializa alterações de participantes/restrições
  -- com finalize_draw. Uma alteração concorrente aguarda e então revalida o
  -- estado, impedindo mudanças após o sorteio.
  select draw_status into target_status
    from public.event_settings
    where id = target_event
    for update;

  if not found then
    raise exception 'Evento inexistente.';
  end if;

  if tg_op = 'UPDATE' and old.event_id is distinct from new.event_id then
    raise exception 'O participante não pode ser movido entre eventos.';
  end if;

  if target_status <> 'pending' then
    raise exception 'Participantes e restrições não podem ser alterados após o sorteio.';
  end if;

  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

create or replace function public.validate_restriction_participants()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (
    select 1 from public.participants
    where id = new.from_participant_id and event_id = new.event_id
  ) or not exists (
    select 1 from public.participants
    where id = new.to_participant_id and event_id = new.event_id
  ) then
    raise exception 'Os participantes da restrição devem pertencer ao mesmo evento.';
  end if;
  return new;
end;
$$;

drop trigger if exists restrictions_participants_same_event on public.draw_restrictions;
create constraint trigger restrictions_participants_same_event
after insert or update on public.draw_restrictions
deferrable initially immediate
for each row execute function public.validate_restriction_participants();

create or replace function public.finalize_draw(
  p_event_id uuid,
  p_assignments jsonb,
  p_tokens jsonb
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  expected_count integer;
  inserted_count integer;
  assignment_count integer;
  invalid_count integer;
  token_invalid_count integer;
begin
  -- O advisory lock evita duas execuções simultâneas; o lock da linha impede
  -- alterações concorrentes do evento e dos participantes.
  perform pg_advisory_xact_lock(hashtextextended(p_event_id::text, 0));

  perform 1
    from public.event_settings
    where id = p_event_id and draw_status = 'pending'
    for update;
  if not found then
    raise exception 'O sorteio já foi iniciado ou concluído.';
  end if;

  if jsonb_typeof(p_assignments) <> 'array'
     or jsonb_typeof(p_tokens) <> 'array' then
    raise exception 'Resultado incompleto ou inválido.';
  end if;

  select count(*) into expected_count
    from public.participants where event_id = p_event_id;
  assignment_count := jsonb_array_length(p_assignments);

  select count(*) into invalid_count
    from jsonb_array_elements(p_assignments) item
    where not exists (
      select 1 from public.participants p
      where p.event_id = p_event_id and p.id = (item->>'giver_id')::uuid
    )
    or not exists (
      select 1 from public.participants p
      where p.event_id = p_event_id and p.id = (item->>'receiver_id')::uuid
    )
    or (item->>'giver_id')::uuid = (item->>'receiver_id')::uuid
    or exists (
      select 1 from public.draw_restrictions r
      where r.event_id = p_event_id
        and (
          (r.from_participant_id = (item->>'giver_id')::uuid
            and r.to_participant_id = (item->>'receiver_id')::uuid)
          or (r.mutual
            and r.from_participant_id = (item->>'receiver_id')::uuid
            and r.to_participant_id = (item->>'giver_id')::uuid)
        )
    );

  if expected_count < 2
     or assignment_count <> expected_count
     or invalid_count > 0
     or (select count(distinct item->>'giver_id') from jsonb_array_elements(p_assignments) item) <> expected_count
     or (select count(distinct item->>'receiver_id') from jsonb_array_elements(p_assignments) item) <> expected_count then
    raise exception 'Resultado incompleto ou inválido.';
  end if;

  if jsonb_array_length(p_tokens) <> expected_count
     or (select count(distinct item->>'participant_id') from jsonb_array_elements(p_tokens) item) <> expected_count
     or (select count(distinct item->>'token_hash') from jsonb_array_elements(p_tokens) item) <> expected_count then
    raise exception 'Tokens incompletos ou duplicados.';
  end if;

  select count(*) into token_invalid_count
    from jsonb_array_elements(p_tokens) item
    where nullif(item->>'participant_id', '') is null
       or nullif(item->>'token_hash', '') is null
       or not exists (
         select 1 from public.participants p
         where p.event_id = p_event_id and p.id = (item->>'participant_id')::uuid
       );
  if token_invalid_count > 0 then
    raise exception 'Tokens inválidos para o evento.';
  end if;

  perform set_config('app.finalize_draw', 'on', true);
  update public.event_settings
    set draw_status = 'running', updated_at = now()
    where id = p_event_id;

  insert into public.participant_secret_tokens(participant_id, token_hash)
    select (item->>'participant_id')::uuid, item->>'token_hash'
    from jsonb_array_elements(p_tokens) item;

  insert into public.draw_results(event_id, giver_id, receiver_id)
    select p_event_id, (item->>'giver_id')::uuid, (item->>'receiver_id')::uuid
    from jsonb_array_elements(p_assignments) item;
  get diagnostics inserted_count = row_count;

  if inserted_count <> expected_count
     or (select count(*) from public.draw_results where event_id = p_event_id) <> expected_count then
    raise exception 'Resultado incompleto ou inválido.';
  end if;

  update public.event_settings
    set draw_status = 'completed', updated_at = now()
    where id = p_event_id;
  -- Qualquer erro nesta função faz rollback de toda a transação; não há
  -- necessidade de apagar manualmente registros por janela de tempo.
end;
$$;

revoke execute on function public.finalize_draw(uuid, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.finalize_draw(uuid, jsonb, jsonb) to service_role;
