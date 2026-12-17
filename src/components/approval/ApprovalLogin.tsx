'use client';

import Image from 'next/image';
import { useId, useState, type FormEvent } from 'react';
import { Check, KeyRound, LoaderCircle, LogOut } from 'lucide-react';

// Login do link de aprovação de vídeos (/aprovar e /approval). Usuário sem diferença de maiúsculas.

export function ApprovalLogin({ onLoggedIn }: { onLoggedIn: () => void }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const userId = useId();
  const passId = useId();

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (sending) return;
    if (!username.trim() || !password) {
      setError('Preencha usuário e senha.');
      return;
    }
    setSending(true);
    setError('');
    try {
      const response = await fetch('/api/approval-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), password }),
      });
      if (response.ok) {
        onLoggedIn();
        return;
      }
      setError(response.status === 401 ? 'Usuário ou senha não conferem.' : 'Não foi possível entrar agora. Tente de novo.');
    } catch {
      setError('Sem conexão. Verifique a internet e tente de novo.');
    } finally {
      setSending(false);
    }
  };

  const field =
    'mt-2 min-h-12 w-full rounded-xl border border-bh-linha bg-bh-papel px-3.5 text-base text-bh-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bh-mata';

  return (
    <main className="flex min-h-dvh items-center justify-center bg-bh-cal px-5 py-10 font-display text-bh-tinta antialiased">
      <div className="w-full max-w-sm">
        <Image
          src="/bahia-homes-logo.png"
          alt="Bahia Homes"
          width={1834}
          height={276}
          priority
          className="mx-auto mb-10 h-auto w-36 mix-blend-multiply"
        />
        <h1 className="text-center text-[1.75rem] font-light leading-tight">Entrar para aprovar</h1>
        <p className="mt-2 text-center text-base leading-relaxed text-bh-tinta-suave">
          Use o usuário e a senha que a equipe Bahia Homes enviou.
        </p>
        <form onSubmit={submit} className="mt-8 space-y-4" noValidate>
          <div>
            <label htmlFor={userId} className="block text-[0.95rem] font-medium">Usuário</label>
            <input
              id={userId}
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              className={field}
            />
          </div>
          <div>
            <label htmlFor={passId} className="block text-[0.95rem] font-medium">Senha</label>
            <input
              id={passId}
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="current-password"
              className={field}
            />
          </div>
          {error && <p role="alert" className="text-[0.95rem] text-bh-madeira">{error}</p>}
          <button
            type="submit"
            disabled={sending}
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-bh-mata px-5 text-base font-medium text-white transition-colors duration-150 ease-out hover:bg-bh-mata/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bh-mata disabled:opacity-60"
          >
            {sending && <LoaderCircle aria-hidden="true" size={18} className="animate-spin motion-reduce:animate-none" />}
            {sending ? 'Entrando…' : 'Entrar'}
          </button>
        </form>
      </div>
    </main>
  );
}

/** "Você entrou como Renata · Trocar senha · Sair", no topo do link. */
export function ApprovalViewerBar({ name, onLoggedOut }: { name: string; onLoggedOut: () => void }) {
  const [leaving, setLeaving] = useState(false);
  const [changing, setChanging] = useState(false);
  const [changed, setChanged] = useState(false);
  const logout = async () => {
    setLeaving(true);
    await fetch('/api/approval-login', { method: 'DELETE' }).catch(() => {});
    onLoggedOut();
  };
  const pill =
    'inline-flex min-h-9 items-center gap-1.5 rounded-full border border-bh-linha px-3 text-bh-tinta transition-colors hover:bg-bh-papel focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bh-mata disabled:opacity-60';
  return (
    <div className="px-5 pt-[calc(0.75rem+env(safe-area-inset-top))] text-[0.9rem] text-bh-tinta-suave sm:px-8">
      <div className="flex flex-wrap items-center justify-end gap-2 sm:gap-3">
        <span className="mr-auto sm:mr-0">
          Você entrou como <strong className="font-medium text-bh-tinta">{name}</strong>
        </span>
        <button
          type="button"
          onClick={() => {
            setChanging((open) => !open);
            setChanged(false);
          }}
          aria-expanded={changing}
          className={pill}
        >
          <KeyRound aria-hidden="true" size={14} /> Trocar senha
        </button>
        <button type="button" onClick={() => void logout()} disabled={leaving} className={pill}>
          <LogOut aria-hidden="true" size={14} /> Sair
        </button>
      </div>
      {changed && !changing && (
        <p role="status" className="mt-2 flex items-center justify-end gap-1.5 text-bh-mata">
          <Check aria-hidden="true" size={15} /> Senha trocada. Use a nova senha no próximo acesso.
        </p>
      )}
      {changing && (
        <ChangePasswordForm
          onDone={() => {
            setChanging(false);
            setChanged(true);
          }}
          onCancel={() => setChanging(false)}
          onLoggedOut={onLoggedOut}
        />
      )}
    </div>
  );
}

function ChangePasswordForm({ onDone, onCancel, onLoggedOut }: { onDone: () => void; onCancel: () => void; onLoggedOut: () => void }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [repeat, setRepeat] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const currentId = useId();
  const nextId = useId();
  const repeatId = useId();

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (sending) return;
    if (!current) return setError('Digite a senha atual.');
    if (next.length < 6) return setError('A nova senha precisa ter pelo menos 6 caracteres.');
    if (next !== repeat) return setError('A nova senha e a confirmação não são iguais.');
    setSending(true);
    setError('');
    try {
      const response = await fetch('/api/approval-login', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword: current, newPassword: next }),
      });
      if (response.ok) return onDone();
      if (response.status === 401) return onLoggedOut();
      setError(response.status === 403 ? 'A senha atual não confere.' : 'Não foi possível trocar a senha agora. Tente de novo.');
    } catch {
      setError('Sem conexão. Verifique a internet e tente de novo.');
    } finally {
      setSending(false);
    }
  };

  const field =
    'mt-1.5 min-h-11 w-full rounded-xl border border-bh-linha bg-bh-papel px-3.5 text-base text-bh-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bh-mata';

  return (
    <form
      onSubmit={submit}
      noValidate
      aria-label="Trocar senha"
      className="ml-auto mt-3 max-w-sm space-y-3 rounded-2xl border border-bh-linha bg-bh-papel/70 p-4 text-bh-tinta"
    >
      <div>
        <label htmlFor={currentId} className="block text-[0.9rem] font-medium">Senha atual</label>
        <input id={currentId} type="password" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" className={field} />
      </div>
      <div>
        <label htmlFor={nextId} className="block text-[0.9rem] font-medium">Nova senha</label>
        <input id={nextId} type="password" value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" className={field} />
        <p className="mt-1 text-[0.85rem] text-bh-tinta-suave">Pelo menos 6 caracteres.</p>
      </div>
      <div>
        <label htmlFor={repeatId} className="block text-[0.9rem] font-medium">Repita a nova senha</label>
        <input id={repeatId} type="password" value={repeat} onChange={(e) => setRepeat(e.target.value)} autoComplete="new-password" className={field} />
      </div>
      {error && <p role="alert" className="text-[0.9rem] text-bh-madeira">{error}</p>}
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={sending}
          className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-bh-mata px-4 text-base font-medium text-white transition-colors hover:bg-bh-mata/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bh-mata disabled:opacity-60"
        >
          {sending && <LoaderCircle aria-hidden="true" size={17} className="animate-spin motion-reduce:animate-none" />}
          {sending ? 'Salvando…' : 'Salvar nova senha'}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="min-h-11 rounded-xl px-4 text-base text-bh-tinta hover:bg-bh-cal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bh-mata"
        >
          Cancelar
        </button>
      </div>
    </form>
  );
}
