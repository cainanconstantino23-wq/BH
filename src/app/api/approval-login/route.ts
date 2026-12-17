import { NextResponse } from 'next/server';
import { getApprovalUser, loginApprovalUser, logoutApprovalUser } from '@/lib/approvalAuth-server';

// Login do link de aprovação de vídeos.
// GET    → { user: { name } | null }
// POST   { username, password } → entra (usuário sem diferença de maiúsculas)
// DELETE → sai

const noStore = { 'Cache-Control': 'private, no-store' };

export async function GET() {
  const user = await getApprovalUser();
  return NextResponse.json({ user: user ? { name: user.name } : null }, { headers: noStore });
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { username?: unknown; password?: unknown };
  const username = typeof body.username === 'string' ? body.username.trim() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  if (!username || !password || username.length > 60 || password.length > 200) {
    return NextResponse.json({ error: 'invalid_login' }, { status: 401, headers: noStore });
  }
  try {
    const user = await loginApprovalUser(username, password);
    if (!user) {
      // atraso pequeno para dificultar tentativas em sequência
      await new Promise((resolve) => setTimeout(resolve, 600));
      return NextResponse.json({ error: 'invalid_login' }, { status: 401, headers: noStore });
    }
    return NextResponse.json({ user: { name: user.name } }, { headers: noStore });
  } catch (error) {
    console.error('Falha no login do link de aprovação:', error);
    return NextResponse.json({ error: 'login_failed' }, { status: 500, headers: noStore });
  }
}

export async function DELETE() {
  await logoutApprovalUser();
  return NextResponse.json({ ok: true }, { headers: noStore });
}
