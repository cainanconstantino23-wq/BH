-- Excluir a versão mais recente de um vídeo (ex.: V3 enviada por engano).
-- Só a última versão pode sair, e o vídeo precisa ficar com pelo menos uma.
-- O post volta a mostrar a versão anterior (mídia, legenda) com a resposta que ela tinha.
-- As mensagens do chat ficam como estão.
-- Requer 20261113_versoes_aprovacao.sql e 20261126b_historico_respostas.sql. Pode ser rodado mais de uma vez.
-- Rodar no Supabase: SQL Editor > New query > colar tudo > Run.

begin;

create or replace function public.delete_post_version(p_post_id bigint, p_version integer)
returns integer language plpgsql security definer set search_path = public
as $$
declare
  latest integer;
  prev public.post_versions%rowtype;
begin
  if not public.has_permission('editar_publicacoes') then
    raise exception 'Sem permissão para excluir versões.';
  end if;

  perform 1 from public.posts where id = p_post_id for update;
  if not found then
    raise exception 'Publicação não encontrada.';
  end if;

  select max(version) into latest from public.post_versions where post_id = p_post_id;
  if latest is null or p_version <> latest then
    raise exception 'Só dá para excluir a versão mais recente.';
  end if;
  if latest <= 1 then
    raise exception 'O vídeo precisa ter pelo menos uma versão. Para apagar tudo, exclua o vídeo.';
  end if;

  delete from public.post_versions where post_id = p_post_id and version = latest;

  select * into prev from public.post_versions
   where post_id = p_post_id order by version desc limit 1;

  -- volta o post para a versão anterior; a guarda deixa mudar o status como no envio de versão
  perform set_config('bh.nova_versao', 'sim', true);
  update public.posts
     set image_url = coalesce(prev.media_url, image_url),
         media_type = coalesce(prev.media_type, media_type),
         media_items = coalesce(prev.media_items, '[]'::jsonb),
         caption = coalesce(prev.caption, caption),
         content = coalesce(prev.caption, content),
         approval_status = coalesce(prev.decision, 'pending'),
         client_feedback = prev.feedback
   where id = p_post_id;
  perform set_config('bh.nova_versao', '', true);

  -- o gatilho de resposta reescreve a versão atual ao mudar o status; devolve como estava
  update public.post_versions
     set decision = prev.decision,
         feedback = prev.feedback,
         responded_at = prev.responded_at,
         responded_by_label = prev.responded_by_label,
         history = prev.history
   where id = prev.id;

  return prev.version;
end $$;

revoke execute on function public.delete_post_version(bigint, integer) from public, anon;
grant execute on function public.delete_post_version(bigint, integer) to authenticated;

commit;
