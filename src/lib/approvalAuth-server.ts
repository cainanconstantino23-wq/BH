import 'server-only';

import { createHash, randomBytes } from 'node:crypto';
import { cookies } from 'next/headers';
import { createAdminClient } from '@/utils/supabase/admin';
import { approverLabel } from '@/lib/videoApproval';

// Login do link de aprovação de vídeos (migração 20261217_login_aprovacao.sql).
// Cookie httpOnly com um token aleatório; no banco fica só o hash (approval_sessions).

export const APPROVAL_COOKIE = 'bh_aprovacao';
const SESSION_DAYS = 60;

export interface ApprovalUser {
  id: string;
  name: string;
  /** Rótulo gravado nas mensagens e respostas, ex.: "Renata (link de aprovação)". */
  label: string;
}

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

/** Quem está logado no link (ou null). */
export async function getApprovalUser(): Promise<ApprovalUser | null> {
  const token = (await cookies()).get(APPROVAL_COOKIE)?.value;
  if (!token || !/^[A-Za-z0-9_-]{32,128}$/.test(token)) return null;
  const admin = createAdminClient();
  const { data, error } = await admin
    .from('approval_sessions')
    .select('expires_at, approval_users!inner(id, display_name, active)')
    .eq('token_hash', hashToken(token))
    .maybeSingle();
  if (error) {
    console.error('Falha ao ler a sessão do link de aprovação:', error.message);
    return null;
  }
  const row = data as { expires_at: string; approval_users: { id: string; display_name: string; active: boolean } } | null;
  if (!row || !row.approval_users?.active || Date.parse(row.expires_at) < Date.now()) return null;
  const name = row.approval_users.display_name;
  return { id: row.approval_users.id, name, label: approverLabel(name) };
}

/** Confere usuário/senha (sem diferença de maiúsculas no usuário) e abre a sessão. */
export async function loginApprovalUser(username: string, password: string): Promise<ApprovalUser | null> {
  const admin = createAdminClient();
  const { data, error } = await admin.rpc('approval_user_check', { p_username: username, p_password: password });
  if (error) throw new Error(error.message);
  const found = (data as { id: string; display_name: string }[] | null)?.[0];
  if (!found) return null;

  const token = randomBytes(32).toString('base64url');
  const expires = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  const { error: insertError } = await admin
    .from('approval_sessions')
    .insert({ token_hash: hashToken(token), user_id: found.id, expires_at: expires.toISOString() });
  if (insertError) throw new Error(insertError.message);

  (await cookies()).set(APPROVAL_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    expires,
  });
  return { id: found.id, name: found.display_name, label: approverLabel(found.display_name) };
}

export async function logoutApprovalUser() {
  const store = await cookies();
  const token = store.get(APPROVAL_COOKIE)?.value;
  if (token) {
    const { error } = await createAdminClient().from('approval_sessions').delete().eq('token_hash', hashToken(token));
    if (error) console.warn('Não foi possível apagar a sessão do link:', error.message);
  }
  store.delete(APPROVAL_COOKIE);
}

/**
 * A própria pessoa troca a senha (confere a atual). Sessões em outros aparelhos são encerradas;
 * a deste aparelho continua. Devolve 'ok', 'wrong_password' ou lança erro.
 */
export async function changeApprovalPassword(user: ApprovalUser, current: string, next: string): Promise<'ok' | 'wrong_password'> {
  const admin = createAdminClient();
  const { data, error } = await admin.rpc('approval_user_change_password', { p_id: user.id, p_old: current, p_new: next });
  if (error) throw new Error(error.message);
  if (data !== true) return 'wrong_password';
  const token = (await cookies()).get(APPROVAL_COOKIE)?.value;
  if (token) {
    const { error: cleanError } = await admin
      .from('approval_sessions')
      .delete()
      .eq('user_id', user.id)
      .neq('token_hash', hashToken(token));
    if (cleanError) console.warn('Não foi possível encerrar as outras sessões:', cleanError.message);
  }
  return 'ok';
}
