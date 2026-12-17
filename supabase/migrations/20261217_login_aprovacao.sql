-- Login no link de aprovação de vídeos (/aprovar/[token] e /approval/[token]).
-- Cada pessoa (Renata, Thereza, Laura, Cainan, Ana...) entra com usuário e senha; o nome dela
-- fica gravado nas mensagens e nas respostas, e todos veem os comentários de todos.
-- Senhas ficam só como hash (bcrypt via pgcrypto). Os usuários NÃO são criados aqui
-- (senha não vai para arquivo versionado): criar no SQL Editor com
--   select public.approval_user_upsert('renata', 'Renata', '<senha>');
-- Só o servidor (chave de serviço) acessa as tabelas e funções.
-- Rodar no SQL Editor do Supabase (depois da 20261126c_chat_aprovacao.sql).

create extension if not exists pgcrypto with schema extensions;

create table if not exists public.approval_users (
  id uuid primary key default gen_random_uuid(),
  username text not null unique check (username = lower(btrim(username)) and username ~ '^[a-z0-9._-]{2,40}$'),
  display_name text not null check (char_length(btrim(display_name)) between 1 and 60),
  password_hash text not null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.approval_sessions (
  token_hash text primary key,
  user_id uuid not null references public.approval_users (id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index if not exists approval_sessions_user_idx on public.approval_sessions (user_id);

alter table public.approval_users enable row level security;
alter table public.approval_sessions enable row level security;
revoke all on public.approval_users from anon, authenticated;
revoke all on public.approval_sessions from anon, authenticated;

-- Cria ou troca a senha de um usuário do link (usuário sem diferença de maiúsculas).
create or replace function public.approval_user_upsert(p_username text, p_display_name text, p_password text)
returns uuid language plpgsql security definer set search_path = public, extensions
as $$
declare uid uuid;
begin
  if char_length(coalesce(p_password, '')) < 6 then
    raise exception 'senha curta demais';
  end if;
  insert into public.approval_users (username, display_name, password_hash)
  values (lower(btrim(p_username)), btrim(p_display_name), extensions.crypt(p_password, extensions.gen_salt('bf', 10)))
  on conflict (username) do update
    set display_name = excluded.display_name, password_hash = excluded.password_hash, active = true
  returning id into uid;
  return uid;
end $$;

-- Confere usuário e senha; devolve id e nome (nada se não confere ou está desativado).
create or replace function public.approval_user_check(p_username text, p_password text)
returns table (id uuid, display_name text) language sql security definer set search_path = public, extensions
as $$
  select u.id, u.display_name
    from public.approval_users u
   where u.username = lower(btrim(p_username))
     and u.active
     and u.password_hash = extensions.crypt(p_password, u.password_hash);
$$;

revoke all on function public.approval_user_upsert(text, text, text) from public, anon, authenticated;
revoke all on function public.approval_user_check(text, text) from public, anon, authenticated;
grant execute on function public.approval_user_upsert(text, text, text) to service_role;
grant execute on function public.approval_user_check(text, text) to service_role;

-- Notificação do sininho com o nome de quem escreveu no link (antes era sempre "Cliente").
create or replace function public.log_post_message()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if new.author_kind = 'aprovadora' then
    insert into public.activity_log (actor_id, actor_label, action, entity_type, entity_id, details)
    select null, coalesce(nullif(new.author_label, ''), 'Cliente (link de aprovação)'), 'post.mensagem', 'post', new.post_id::text,
           jsonb_build_object('titulo', p.title, 'comentario', new.body)
      from public.posts p where p.id = new.post_id;
  end if;
  return null;
end $$;

-- Troca de senha pela própria pessoa no link (confere a senha atual). Devolve true se trocou.
create or replace function public.approval_user_change_password(p_id uuid, p_old text, p_new text)
returns boolean language plpgsql security definer set search_path = public, extensions
as $$
begin
  if char_length(coalesce(p_new, '')) < 6 then
    raise exception 'senha curta demais';
  end if;
  update public.approval_users u
     set password_hash = extensions.crypt(p_new, extensions.gen_salt('bf', 10))
   where u.id = p_id and u.active and u.password_hash = extensions.crypt(p_old, u.password_hash);
  return found;
end $$;

revoke all on function public.approval_user_change_password(uuid, text, text) from public, anon, authenticated;
grant execute on function public.approval_user_change_password(uuid, text, text) to service_role;
