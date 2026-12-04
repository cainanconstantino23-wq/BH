// Confere o vídeo antes de enviar para aprovação: o cliente vê exatamente este arquivo.
// width/height = tamanho exibido pelo navegador. codedWidth/codedHeight = pixels gravados no
// arquivo (lidos do cabeçalho MP4/MOV). Um 1080×1080 com pixel não quadrado aparece como
// 1080×1920 no navegador, mas só tem 1080 linhas de verdade: é o vídeo "esticado".

export const MIN_SHORT_SIDE = 1080;
export const MAX_MBPS = 25;
export const MIN_MBPS = 6;

export type VideoInfo = { width: number; height: number; duration: number; size: number; codedWidth?: number; codedHeight?: number };

export function videoMbps({ size, duration }: Pick<VideoInfo, 'size' | 'duration'>) {
  if (!duration || !Number.isFinite(duration) || duration <= 0) return 0;
  return (size * 8) / duration / 1_000_000;
}

/** Devolve o aviso (ou null se o vídeo está bom). Não bloqueia o envio. */
export function videoQualityWarning(info: VideoInfo): string | null {
  const problems: string[] = [];
  const { codedWidth: cw, codedHeight: ch } = info;
  if (cw && ch && info.width && info.height && (cw < info.width * 0.95 || ch < info.height * 0.95)) {
    problems.push(
      `vídeo esticado: o arquivo tem ${cw} × ${ch} pixels e aparece como ${info.width} × ${info.height} (pixel não quadrado). O cliente vê sem nitidez. Exporte em 1080 × 1920 com pixel quadrado (1.0).`,
    );
  }
  const shortSide = Math.min(info.width, info.height);
  if (shortSide > 0 && shortSide < MIN_SHORT_SIDE) {
    problems.push(
      `resolução baixa (${info.width} × ${info.height}): o cliente vai ver o vídeo sem nitidez. Exporte em 1080 × 1920 com pixel quadrado (1.0).`,
    );
  }
  const mbps = videoMbps(info);
  if (mbps > MAX_MBPS) {
    problems.push(
      `arquivo pesado (${Math.round(mbps)} Mbps): pode travar no celular do cliente. Exporte em H.264 com 12 a 16 Mbps.`,
    );
  }
  if (mbps > 0 && mbps < MIN_MBPS) {
    problems.push(
      `compressão forte (${mbps.toFixed(1).replace('.', ',')} Mbps): a imagem fica borrada. Exporte em H.264 com 12 a 16 Mbps.`,
    );
  }
  if (!problems.length) return null;
  return `Atenção, ${problems.join(' E ')}`;
}

const VIDEO_ENTRIES = ['avc1', 'avc3', 'hvc1', 'hev1'];
const ascii = (b: Uint8Array, i: number) => String.fromCharCode(b[i], b[i + 1], b[i + 2], b[i + 3]);

/** Tamanho gravado (largura × altura) da faixa de vídeo, procurando a entrada avc1/hvc1 dentro do moov. */
export function codedSizeFromMoov(moov: Uint8Array): { width: number; height: number } | null {
  for (let i = 4; i + 32 <= moov.length; i++) {
    if (!VIDEO_ENTRIES.includes(ascii(moov, i))) continue;
    // entrada de amostra: tipo(4) + reservado(6) + índice(2) + pré-definido/reservado(16) + largura(2) + altura(2)
    const width = (moov[i + 28] << 8) | moov[i + 29];
    const height = (moov[i + 30] << 8) | moov[i + 31];
    if (width > 0 && height > 0) return { width, height };
  }
  return null;
}

type ReadBytes = (start: number, end: number) => Promise<Uint8Array>;

/** Acha o moov pelas caixas do topo (lê só os cabeçalhos) e devolve o tamanho gravado do vídeo. */
export async function readCodedSize(read: ReadBytes, fileSize: number): Promise<{ width: number; height: number } | null> {
  let offset = 0;
  for (let guard = 0; offset + 8 <= fileSize && guard < 64; guard++) {
    const head = await read(offset, Math.min(offset + 16, fileSize));
    const view = new DataView(head.buffer, head.byteOffset, head.byteLength);
    let size = view.getUint32(0);
    const type = ascii(head, 4);
    let headerSize = 8;
    if (size === 1 && head.length >= 16) {
      size = view.getUint32(8) * 2 ** 32 + view.getUint32(12);
      headerSize = 16;
    } else if (size === 0) {
      size = fileSize - offset;
    }
    if (size < headerSize) return null;
    if (type === 'moov') {
      if (size > 64 * 1024 * 1024) return null;
      return codedSizeFromMoov(await read(offset, Math.min(offset + size, fileSize)));
    }
    offset += size;
  }
  return null;
}
