-- Corrige a validacao do WhatsApp sem alterar a migration inicial ja executada.
alter table public.participants
  drop constraint if exists participants_whatsapp_check;

alter table public.participants
  add constraint participants_whatsapp_check
  check (whatsapp ~ '^[+]?[0-9 ()-]{10,20}$');
