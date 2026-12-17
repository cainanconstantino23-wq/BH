import { NextResponse } from 'next/server';
import { createAdminClient } from '@/utils/supabase/admin';
import { houseLabel } from '@/lib/house';
import { isVideoMedia } from '@/lib/media';
import { getApprovalUser } from '@/lib/approvalAuth-server';

// Rota pública da lista de aprovação: com um token ativo, devolve os vídeos em aprovação,
// os com ajuste pedido e os aprovados ainda não publicados no Instagram (os mais recentes).
// Expõe só o necessário para o cartão; cada post abre na página dele (/approval/[token]).

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{16,128}$/;
const noStore = { 'Cache-Control': 'private, no-store' };

export interface ApprovalListItem {
  token: string;
  houseName: string;
  coverUrl: string;
  mediaType: 'image' | 'video';
  format: string;
  scheduledDate: string;
  scheduledTime: string;
  status: 'pending' | 'changes_requested' | 'approved';
  version: number;
  feedback: string;
}

const APPROVED_LIMIT = 40;

const text = (value: unknown) => (typeof value === 'string' ? value : '');

export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const token = decodeURIComponent((await params).token).trim();
  if (!TOKEN_PATTERN.test(token)) return NextResponse.json({ error: 'not_found' }, { status: 404, headers: noStore });
  const viewer = await getApprovalUser();
  if (!viewer) return NextResponse.json({ error: 'login_required' }, { status: 401, headers: noStore });

  const admin = createAdminClient();
  const { data: link, error: linkError } = await admin
    .from('approval_list_links')
    .select('token')
    .eq('token', token)
    .is('revoked_at', null)
    .maybeSingle();
  if (linkError) {
    console.error('Falha ao validar o link da lista:', linkError.message);
    return NextResponse.json({ error: 'lookup_failed' }, { status: 500, headers: noStore });
  }
  if (!link) return NextResponse.json({ error: 'not_found' }, { status: 404, headers: noStore });

  const columns =
    'id, approval_token, house_name, house_number, title, image_url, media_type, platform, scheduled_date, time_string, approval_status, client_feedback';
  const [open, approved] = await Promise.all([
    admin
      .from('posts')
      .select(columns)
      .in('approval_status', ['pending', 'changes_requested'])
      .not('approval_token', 'is', null)
      .eq('media_type', 'video') // lista da Aprovação vídeos: fotos são aprovadas pelo link de capa
      .order('created_at', { ascending: true }),
    admin
      .from('posts')
      .select(columns)
      .eq('approval_status', 'approved')
      .not('approval_token', 'is', null)
      .eq('media_type', 'video')
      .or('publish_status.is.null,publish_status.neq.published') // já publicado sai da lista
      .order('created_at', { ascending: false })
      .limit(APPROVED_LIMIT),
  ]);
  const error = open.error ?? approved.error;
  const posts = [...(open.data ?? []), ...(approved.data ?? [])];
  if (error) {
    console.error('Falha ao buscar posts da lista:', error.message);
    return NextResponse.json({ error: 'lookup_failed' }, { status: 500, headers: noStore });
  }

  const rows = (posts ?? []) as Record<string, unknown>[];
  const versions = new Map<string, number>();
  if (rows.length) {
    const { data: versionRows } = await admin
      .from('post_versions')
      .select('post_id, version')
      .in('post_id', rows.map((row) => row.id));
    for (const v of (versionRows ?? []) as { post_id: number; version: number }[]) {
      versions.set(String(v.post_id), Math.max(versions.get(String(v.post_id)) ?? 0, v.version));
    }
  }

  const items: ApprovalListItem[] = rows.map((row) => {
    const coverUrl = text(row.image_url);
    return {
      token: text(row.approval_token).replace(/[()]/g, '').trim(),
      houseName: houseLabel(text(row.house_name), text(row.house_number)) || text(row.title) || 'Casa',
      coverUrl,
      mediaType: isVideoMedia(coverUrl, text(row.media_type)) ? 'video' : 'image',
      format: text(row.platform),
      scheduledDate: text(row.scheduled_date),
      scheduledTime: text(row.time_string),
      status:
        row.approval_status === 'changes_requested' ? 'changes_requested' : row.approval_status === 'approved' ? 'approved' : 'pending',
      version: versions.get(String(row.id)) ?? 1,
      feedback: row.approval_status === 'changes_requested' ? text(row.client_feedback) : '',
    };
  });

  return NextResponse.json({ items, viewer: { name: viewer.name } }, { headers: noStore });
}
