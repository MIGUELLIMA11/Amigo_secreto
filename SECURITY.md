# Limitação de sigilo

Os resultados ficam sem leitura direta para `anon` e `authenticated` no banco e a Edge Function nunca retorna o mapa completo ao painel. Ainda assim, o proprietário do projeto Supabase, alguém com `service_role` ou alguém que obtenha um link secreto pode descobrir o pareamento. Como o organizador também participa, o MVP não promete sigilo absoluto contra quem controla a infraestrutura.

Para um sorteio em que o organizador não possa acessar os pares, uma pessoa de confiança deve controlar o projeto Supabase e distribuir os links individuais, sem entregar `service_role` nem acesso de proprietário ao organizador.
