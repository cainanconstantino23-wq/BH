-- Quem visualizou cada vídeo no link de aprovação (com login por pessoa, migração 20261217_login_aprovacao.sql).
-- Uma linha por vídeo e pessoa: primeira e última vez e quantas vezes abriu.
-- O servidor grava (chave de serviço) ao abrir /approval/[token]; a equipe lê no painel da Aprovação vídeos.
-- Rodar no SQL Editor do Supabase.

create table if not exists public.approval_views (
  post_id bigint not null references public.posts (id) on delete cascade,
  approval_user_id uuid not null references public.approval_users (id) on delete cascade,
  viewer_name text not null default '',
  first_viewed_at timestamptz not null default now(),
  last_viewed_at timestamptz not null default now(),
  view_count integer not null default 1,
  primary key (post_id, approval_user_id)
);

alter table public.approval_views enable row level security;
revoke all on public.approval_views from anon, authenticated;
grant select on public.approval_views to authenticated;

drop policy if exists "approval_views: quem vê publicações lê" on public.approval_views;
create policy "approval_views: quem vê publicações lê" on public.approval_views
  for select to authenticated using (public.has_permission('ver_publicacoes'));

-- Registra uma visualização (soma 1 se a pessoa já tinha aberto o vídeo).
create or replace function public.record_approval_view(p_post_id bigint, p_user_id uuid, p_name text)
returns void language sql security definer set search_path = public
as $$
  insert into public.approval_views (post_id, approval_user_id, viewer_name)
  values (p_post_id, p_user_id, coalesce(p_name, ''))
  on conflict (post_id, approval_user_id) do update
    set last_viewed_at = now(),
        view_count = public.approval_views.view_count + 1,
        viewer_name = excluded.viewer_name;
$$;

revoke all on function public.record_approval_view(bigint, uuid, text) from public, anon, authenticated;
grant execute on function public.record_approval_view(bigint, uuid, text) to service_role;

-- Painel atualiza "Visto por" sozinho.
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'approval_views') then
    alter publication supabase_realtime add table public.approval_views;
  end if;
end $$;
