# Amigo Secreto da Família

MVP mobile-first em React, Vite, TypeScript, Tailwind e Supabase.

## Rodar localmente

```bash
npm install
copy .env.example .env.local
npm run dev
```

Sem `.env.local`, o projeto abre em modo demonstrativo local, sem persistência nem sorteio real.

## Supabase

1. Crie um projeto Supabase e um usuário de autenticação para o organizador.
2. Copie [.env.example](./.env.example) para `.env.local` e preencha apenas `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` e `VITE_EVENT_ID`.
3. Execute `supabase/migrations/20261130000000_initial.sql` no SQL Editor do projeto. Esta etapa não é executada automaticamente.
4. Insira o evento inicial em `event_settings`, usando o UUID do usuário organizador. Preencha `distributor_id` com o UUID de uma pessoa de confiança que não participa.
5. Configure o bucket privado `participant-photos` (a migration já o cria) e confira as políticas de Storage.
6. Faça deploy de `draw-secret-friend`, `reveal-secret` e `distribute-invites` com `supabase functions deploy`. As funções usam `SUPABASE_SERVICE_ROLE_KEY` apenas no ambiente Edge; essa chave nunca deve ir para o frontend.

## Fluxo seguro

O organizador cadastra participantes, restrições, data e valor. O sorteio é confirmado uma vez e bloqueia alterações. O painel nunca recebe o mapa completo nem tokens individuais.

Uma pessoa de confiança, configurada em `distributor_id`, chama `distribute-invites` e recebe temporariamente os links individuais para abrir os links `wa.me`. A mesma função pode ser usada para reenvio: ela rotaciona os tokens e invalida os anteriores, sem armazenar tokens em texto puro. O utilitário de mensagem fica em `src/lib/whatsapp.ts`.

O link público usa `/reveal/[token]`. A prévia valida o convite sem registrar revelação; o estado só é marcado após o botão “Abrir meu presente”. O resultado retorna somente o par do token apresentado, nunca o mapa completo.

## Vercel

Importe o projeto, configure as três variáveis `VITE_*` no ambiente da Vercel e publique. O arquivo `vercel.json` reescreve `/reveal/[token]` para a aplicação SPA. As Edge Functions continuam hospedadas no Supabase.

## Primeiro sorteio real

1. Teste com dados fictícios e confirme as RLS.
2. Cadastre o usuário organizador e o distribuidor confiável.
3. Preencha o evento e revise participantes/restrições.
4. Confirme o sorteio uma única vez.
5. O distribuidor chama `distribute-invites` e envia cada mensagem individualmente pelo WhatsApp Web usando os links `wa.me`.
6. Não registre tokens, resultados ou URLs completas em logs, analytics, tickets ou screenshots.

## Limitação de privacidade

O organizador não recebe tokens e não consegue consultar resultados pelo painel. Ainda assim, quem controla o projeto Supabase ou a chave `service_role` pode acessar os dados. Por isso, o distribuidor e a infraestrutura devem ficar sob controle de uma pessoa de confiança que não participe do sorteio. O MVP não promete sigilo absoluto contra o proprietário da infraestrutura.

## Validação

```bash
npm test
npm run lint
npm run build
```

Os testes locais cobrem o algoritmo, simulações, tokens, WhatsApp e mensagens. Testes de integração com Supabase, Storage, concorrência real e Edge Functions dependem de um projeto configurado e não são executados automaticamente.
