-- Pasta de cima de cada item do Drive, aprendida nas listagens (02/12/2026).
-- Motivo: em algumas pastas compartilhadas o Google não devolve "parents" em files.get, mas devolve na listagem da pasta.
-- Sem isso, quem tem acesso só a pastas escolhidas (team_members.drive_folders) fica bloqueado nas pastas mais fundas.
-- Só o servidor lê e grava (chave de serviço); RLS ligado e sem políticas = fechado para o navegador.

create table if not exists public.drive_parents (
  id text primary key,
  parent text not null,
  seen_at timestamptz not null default now()
);

alter table public.drive_parents enable row level security;
