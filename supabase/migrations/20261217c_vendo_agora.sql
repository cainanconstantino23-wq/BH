-- "Vendo agora" só com login: a página do link (logada) avisa o servidor a cada 20 s que continua aberta
-- e, ao fechar, que saiu. O servidor confere o login e grava last_seen_at em approval_views.
-- Substitui o canal de presença do Realtime, que não passava pelo login.
-- Rodar no SQL Editor do Supabase (depois da 20261217b_visualizacoes_aprovacao.sql).

alter table public.approval_views add column if not exists last_seen_at timestamptz;

-- Abrir o vídeo também conta como "vendo agora".
create or replace function public.record_approval_view(p_post_id bigint, p_user_id uuid, p_name text)
returns void language sql security definer set search_path = public
as $$
  insert into public.approval_views (post_id, approval_user_id, viewer_name, last_seen_at)
  values (p_post_id, p_user_id, coalesce(p_name, ''), now())
  on conflict (post_id, approval_user_id) do update
    set last_viewed_at = now(),
        last_seen_at = now(),
        view_count = public.approval_views.view_count + 1,
        viewer_name = excluded.viewer_name;
$$;

-- Sinal da página aberta (p_leave = false) ou fechada (p_leave = true). Não soma visualização.
create or replace function public.touch_approval_view(p_post_id bigint, p_user_id uuid, p_leave boolean)
returns void language sql security definer set search_path = public
as $$
  update public.approval_views
     set last_seen_at = case when p_leave then null else now() end
   where post_id = p_post_id and approval_user_id = p_user_id;
$$;

revoke all on function public.touch_approval_view(bigint, uuid, boolean) from public, anon, authenticated;
grant execute on function public.touch_approval_view(bigint, uuid, boolean) to service_role;
