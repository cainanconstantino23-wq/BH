'use client';

import Image from 'next/image';
import { useId, useState, type FormEvent } from 'react';
import { LoaderCircle, LogOut } from 'lucide-react';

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

/** "Você entrou como Renata · Sair", no topo do link. */
export function ApprovalViewerBar({ name, onLoggedOut }: { name: string; onLoggedOut: () => void }) {
  const [leaving, setLeaving] = useState(false);
  const logout = async () => {
    setLeaving(true);
    await fetch('/api/approval-login', { method: 'DELETE' }).catch(() => {});
    onLoggedOut();
  };
  return (
    <div className="flex items-center justify-end gap-3 px-5 pt-[calc(0.75rem+env(safe-area-inset-top))] text-[0.9rem] text-bh-tinta-suave sm:px-8">
      <span>
        Você entrou como <strong className="font-medium text-bh-tinta">{name}</strong>
      </span>
      <button
        type="button"
        onClick={() => void logout()}
        disabled={leaving}
        className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-bh-linha px-3 text-bh-tinta transition-colors hover:bg-bh-papel focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bh-mata disabled:opacity-60"
      >
        <LogOut aria-hidden="true" size={14} /> Sair
      </button>
    </div>
  );
}
