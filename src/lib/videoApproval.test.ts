import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GROUPS, STAGES, approverLabel, approverName, chatItems, edicaoCopyText, groupOf, isLinkLabel, stageOf, stagePath, timelineEvents } from './videoApproval.ts';

const v = (version: number, decision = '', extra: Record<string, string> = {}) => ({
  version, decision, created_at: `2026-11-${10 + version}T12:00:00Z`, created_by_label: 'Ana', note: '', feedback: '', responded_at: '', responded_by_label: '', ...extra,
});

test('STAGES na ordem da linha do tempo', () => {
  assert.deepEqual(STAGES.map((s) => s.id), ['aguardando', 'alteracao', 'reenviado', 'aprovado', 'reprovado']);
});

test('stageOf separa aguardando de reenviado pela versão', () => {
  assert.equal(stageOf('pending', 1), 'aguardando');
  assert.equal(stageOf('pending', 0), 'aguardando');
  assert.equal(stageOf('pending', 2), 'reenviado');
  assert.equal(stageOf('changes_requested', 1), 'alteracao');
  assert.equal(stageOf('approved', 3), 'aprovado');
  assert.equal(stageOf('rejected', 1), 'reprovado');
  assert.equal(stageOf('', 1), 'aguardando');
});

test('stagePath mostra o caminho de cada versão', () => {
  assert.deepEqual(stagePath('pending', [v(1)]), ['aguardando']);
  assert.deepEqual(stagePath('changes_requested', [v(1, 'changes_requested')]), ['aguardando', 'alteracao']);
  assert.deepEqual(stagePath('pending', [v(1, 'changes_requested'), v(2)]), ['aguardando', 'alteracao', 'reenviado']);
  assert.deepEqual(
    stagePath('approved', [v(1, 'changes_requested'), v(2, 'changes_requested'), v(3, 'approved')]),
    ['aguardando', 'alteracao', 'reenviado', 'alteracao', 'reenviado', 'aprovado'],
  );
  assert.deepEqual(stagePath('rejected', [v(1, 'rejected')]), ['aguardando', 'reprovado']);
});

test('stagePath sem versões usa a situação atual', () => {
  assert.deepEqual(stagePath('pending', []), ['aguardando']);
  assert.deepEqual(stagePath('approved', []), ['aguardando', 'aprovado']);
});

test('timelineEvents: envio, resposta com comentário e espera', () => {
  const events = timelineEvents([
    v(1, 'changes_requested', { feedback: 'Trocar a música', responded_at: '2026-11-12T15:00:00Z' }),
    v(2, '', { note: 'música trocada' }),
  ]);
  assert.deepEqual(
    events.map((e) => [e.kind, e.stage, e.version, e.text]),
    [
      ['enviado', 'aguardando', 1, ''],
      ['resposta', 'alteracao', 1, 'Trocar a música'],
      ['enviado', 'reenviado', 2, 'música trocada'],
      ['esperando', 'reenviado', 2, ''],
    ],
  );
  assert.equal(events[1].at, '2026-11-12T15:00:00Z');
  assert.equal(events[0].by, 'Ana');
});

test('timelineEvents termina sem espera quando a última versão foi respondida', () => {
  const events = timelineEvents([v(1, 'approved', { responded_at: '2026-11-12T15:00:00Z' })]);
  assert.deepEqual(events.map((e) => e.kind), ['enviado', 'resposta']);
});

test('groupOf junta as etapas em Aguardando aprovação, Ajuste e Aprovado', () => {
  assert.deepEqual(GROUPS.map((g) => g.id), ['aguardando', 'ajuste', 'aprovado']);
  assert.equal(groupOf('aguardando'), 'aguardando');
  assert.equal(groupOf('reenviado'), 'aguardando');
  assert.equal(groupOf('alteracao'), 'ajuste');
  assert.equal(groupOf('reprovado'), 'ajuste');
  assert.equal(groupOf('aprovado'), 'aprovado');
  assert.deepEqual(GROUPS.flatMap((g) => g.stages).sort(), STAGES.map((s) => s.id).sort());
});

test('resposta anterior fica no caminho e na linha do tempo depois de voltar para aguardando', () => {
  const past = { decision: 'changes_requested', feedback: 'não quero postar esse reels ainda', responded_at: '2026-11-26T13:34:10Z', responded_by_label: 'Aprovador pelo link', reopened_at: '2026-11-26T21:12:16Z', reopened_by: 'Cainan' };
  const versions = [{ ...v(1), history: [past] }];
  assert.deepEqual(stagePath('pending', versions), ['aguardando', 'alteracao', 'aguardando']);
  assert.deepEqual(
    timelineEvents(versions).map((e) => [e.kind, e.stage, e.text]),
    [
      ['enviado', 'aguardando', ''],
      ['resposta', 'alteracao', 'não quero postar esse reels ainda'],
      ['reaberto', 'aguardando', ''],
      ['esperando', 'aguardando', ''],
    ],
  );
});

test('chatItems junta envios, decisões e mensagens por horário', () => {
  const versions = [{
    ...v(1, 'changes_requested', { feedback: 'Olá Thereza', responded_at: '2026-11-26T21:23:00Z', responded_by_label: 'Cainan' }),
    history: [{ decision: 'changes_requested', feedback: 'não quero ainda', responded_at: '2026-11-26T13:34:00Z', responded_by_label: 'Aprovador pelo link', reopened_at: '2026-11-26T21:12:00Z', reopened_by: 'Cainan' }],
  }];
  const msg = (id: number, at: string, kind: 'equipe' | 'aprovadora' = 'equipe') => ({ id, author_kind: kind, author_id: 'u', author_label: 'X', body: `m${id}`, created_at: at });
  const items = chatItems(versions, [msg(1, '2026-11-26T21:20:00Z'), msg(2, '2026-11-26T09:00:00Z', 'aprovadora')]);
  assert.deepEqual(items.map((i) => i.kind === 'decisao' ? `decisao:${i.fromLink}` : i.kind === 'mensagem' ? `m${i.message.id}` : i.kind), [
    'enviado', 'm2', 'decisao:true', 'reaberto', 'm1', 'decisao:false',
  ]);
  const pending = chatItems([v(1)], [msg(3, '2026-11-20T00:00:00Z')]);
  assert.deepEqual(pending.map((i) => i.kind), ['enviado', 'mensagem', 'esperando']);
});

test('edicaoCopyText: casa, pedido da versão atual + mensagens da Thereza depois dela, vídeo e linha da Edição', () => {
  const texto = edicaoCopyText({
    house_label: 'Casa 11 · Lia',
    media_url: 'https://pub-x.r2.dev/uploads/1.mp4',
    versions: [
      { version: 1, media_url: 'https://pub-x.r2.dev/uploads/1.mp4', created_at: '2026-11-10T12:00:00Z', feedback: 'antigo' },
      { version: 2, media_url: 'https://pub-x.r2.dev/uploads/2.MOV', created_at: '2026-11-12T12:00:00Z', feedback: 'Mostrar mais a piscina' },
    ],
    messages: [
      { author_kind: 'aprovadora', body: 'mensagem velha', created_at: '2026-11-11T12:00:00Z' },
      { author_kind: 'equipe', body: 'ok, vamos ajustar', created_at: '2026-11-13T12:00:00Z' },
      { author_kind: 'aprovadora', body: 'Tirar a música', created_at: '2026-11-13T13:00:00Z' },
      { author_kind: 'aprovadora', body: 'Mostrar mais a piscina', created_at: '2026-11-13T14:00:00Z' },
    ],
  });
  const linha = texto.split('\n').at(-1)!;
  assert.ok(linha.startsWith('#edicao-daime '));
  assert.deepEqual(JSON.parse(linha.slice('#edicao-daime '.length)), {
    v: 1, casa: 'Casa 11 · Lia', pedido: 'Mostrar mais a piscina\nTirar a música', video: 'https://pub-x.r2.dev/uploads/2.MOV', nome: 'Casa 11 · Lia V2.mov',
  });
  assert.match(texto, /^Para a Edição Daime/);
});

test('edicaoCopyText sem versões usa o vídeo e a resposta do post', () => {
  const linha = edicaoCopyText({ house_label: 'Casa', media_url: 'https://pub-x.r2.dev/uploads/a.mp4', client_feedback: 'Cortar o início', versions: [], messages: [] }).split('\n').at(-1)!;
  const d = JSON.parse(linha.slice('#edicao-daime '.length));
  assert.equal(d.pedido, 'Cortar o início');
  assert.equal(d.nome, 'Casa.mp4');
});

test('nome de quem usou o link de aprovação', () => {
  assert.equal(approverLabel(' Renata '), 'Renata (link de aprovação)');
  assert.equal(approverName('Renata (link de aprovação)'), 'Renata');
  assert.equal(approverName('Aprovador pelo link'), 'Thereza');
  assert.equal(approverName(''), 'Thereza');
  assert.equal(isLinkLabel('Laura (link de aprovação)'), true);
  assert.equal(isLinkLabel('Aprovador pelo link'), true);
  assert.equal(isLinkLabel('Cainan Constantino'), false);
});
