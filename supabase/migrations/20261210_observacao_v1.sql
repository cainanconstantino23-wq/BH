-- Observação do envio para aprovação (V1): o painel grava o texto em post_versions.note da V1.
-- A V1 é criada pelo gatilho create_first_post_version; o navegador não pode alterar post_versions,
-- então a gravação passa por esta função. V2+ já recebem a nota por submit_post_version.
-- Pode ser rodado mais de uma vez. Rodar no Supabase: SQL Editor > New query > colar tudo > Run.

begin;

create or replace function public.set_first_version_note(p_post_id bigint, p_note text)
returns void language plpgsql security definer set search_path = public
as $$
begin
  if not (public.has_permission('criar_publicacoes') or public.has_permission('editar_publicacoes')) then
    raise exception 'Sem permissão para escrever a observação.';
  end if;

  update public.post_versions
     set note = nullif(btrim(left(p_note, 1000)), '')
   where post_id = p_post_id and version = 1;
end $$;

revoke execute on function public.set_first_version_note(bigint, text) from public, anon;
grant execute on function public.set_first_version_note(bigint, text) to authenticated;

commit;
