/**
 * Fingerprint visual da arte da carta (YCbCr + rejeição de reflexo branco + média aparada 75%).
 * Compara apenas a faixa da ilustração (9%..91% X, 16%..52% Y) para desempatar candidatos no Scanner.
 */
import type { CardCandidate } from "./card-types";

const ART_W = 96;
const ART_H = 64;

function sampleGrid(rgba: Uint8ClampedArray, w: number, h: number, gw: number, gh: number) {
  const n = gw * gh;
  const L = new Float64Array(n);
  const A = new Float64Array(n);
  const B = new Float64Array(n);
  const count = new Int32Array(n);

  for (let y = 0; y < h; y++) {
    const gy = Math.min(gh - 1, Math.floor((y / h) * gh));
    for (let x = 0; x < w; x++) {
      const gx = Math.min(gw - 1, Math.floor((x / w) * gw));
      const idx = gy * gw + gx;
      const o = (y * w + x) * 4;
      const r = rgba[o];
      const g = rgba[o + 1];
      const b = rgba[o + 2];
      // Ignora pixels estourados por flash/reflexo de sleeve quando já houver amostras na célula
      if (r > 248 && g > 248 && b > 248 && count[idx] > 2) continue;
      L[idx] += 0.299 * r + 0.587 * g + 0.114 * b;
      A[idx] += r - g;
      B[idx] += b - (r + g) / 2;
      count[idx] += 1;
    }
  }

  for (let i = 0; i < n; i++) {
    const c = count[i] || 1;
    L[i] /= c;
    A[i] /= c;
    B[i] /= c;
  }
  return { L, A, B };
}

function mean(arr: Float64Array): number {
  let s = 0;
  for (let i = 0; i < arr.length; i++) s += arr[i];
  return s / (arr.length || 1);
}

export function computeArtFingerprint(source: CanvasImageSource, srcW: number, srcH: number): Int8Array | null {
  if (!srcW || !srcH) return null;
  const canvas = document.createElement("canvas");
  canvas.width = ART_W;
  canvas.height = ART_H;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;

  const sx = Math.round(srcW * 0.09);
  const sy = Math.round(srcH * 0.16);
  const sw = Math.max(10, Math.round(srcW * 0.82));
  const sh = Math.max(10, Math.round(srcH * 0.36));
  ctx.drawImage(source, sx, sy, sw, sh, 0, 0, ART_W, ART_H);

  const rgba = ctx.getImageData(0, 0, ART_W, ART_H).data;
  const fine = sampleGrid(rgba, ART_W, ART_H, 16, 12);
  const coarse = sampleGrid(rgba, ART_W, ART_H, 8, 6);

  const mL = mean(fine.L);
  let varL = 0;
  for (let i = 0; i < fine.L.length; i++) varL += (fine.L[i] - mL) ** 2;
  const sdL = Math.sqrt(varL / fine.L.length) || 1;
  const mA = mean(coarse.A);
  const mB = mean(coarse.B);

  const total = fine.L.length + coarse.A.length + coarse.B.length;
  const out = new Int8Array(total);
  let ptr = 0;
  for (let i = 0; i < fine.L.length; i++) {
    out[ptr++] = Math.max(-8, Math.min(7, Math.round(((fine.L[i] - mL) / sdL) * 3)));
  }
  for (let i = 0; i < coarse.A.length; i++) {
    out[ptr++] = Math.max(-8, Math.min(7, Math.round(((coarse.A[i] - mA) / sdL) * 3)));
  }
  for (let i = 0; i < coarse.B.length; i++) {
    out[ptr++] = Math.max(-8, Math.min(7, Math.round(((coarse.B[i] - mB) / sdL) * 3)));
  }
  return out;
}

/**
 * Compara duas assinaturas usando média aparada dos 75% melhores blocos (ignora reflexos localizados).
 * Retorna um score intuitivo de 0 a 100 (% de similaridade visual).
 */
export function compareFingerprints(a: Int8Array, b: Int8Array): number {
  if (a.length !== b.length || a.length === 0) return 0;
  const diffs = new Float64Array(a.length);
  for (let i = 0; i < a.length; i++) {
    const d = a[i] - b[i];
    diffs[i] = d * d;
  }
  diffs.sort();
  const keep = Math.max(1, Math.floor(diffs.length * 0.75));
  let sum = 0;
  for (let i = 0; i < keep; i++) sum += diffs[i];
  const mse = sum / keep;
  // mse <= 0.8 => ~95-100%; mse >= 8.0 => baixa similaridade
  return Math.max(0, Math.min(100, Math.round(100 * Math.exp(-mse / 4.2))));
}

export async function fingerprintFromUrl(url: string): Promise<Int8Array | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    const timer = setTimeout(() => resolve(null), 4500);
    img.onload = () => {
      clearTimeout(timer);
      try {
        resolve(computeArtFingerprint(img, img.naturalWidth, img.naturalHeight));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => {
      clearTimeout(timer);
      resolve(null);
    };
    img.src = url;
  });
}

export interface MatchPartition {
  primary: CardCandidate[];
  alternatives: CardCandidate[];
  isExact: boolean;
}

/**
 * Separa o match certeiro (ou gêmeos visuais muito próximos >= 75%) do restante das variações,
 * evitando poluir a Etapa 2 quando a carta já foi identificada com alta confiança.
 */
export function selectPrimaryMatches(ranked: CardCandidate[]): MatchPartition {
  if (ranked.length <= 1) {
    const topScore = ranked[0]?.visualScore ?? 0;
    return { primary: ranked, alternatives: [], isExact: topScore >= 75 };
  }

  const top = ranked[0];
  const second = ranked[1];
  const topScore = top.visualScore ?? 0;
  const secondScore = second.visualScore ?? 0;
  const numberConfirmed = Boolean(top.matchReason?.includes("Nº + Total"));

  const strongConfidence =
    topScore >= 85 ||
    (topScore >= 75 && (topScore - secondScore >= 18 || numberConfirmed));

  if (!strongConfidence) {
    return { primary: ranked, alternatives: [], isExact: false };
  }

  // Se houver reimpressão gêmea com arte praticamente idêntica e dentro da margem de 12 pts, mantém ambas; caso contrário fica só #1
  const cutoff = Math.max(72, topScore - 12);
  const primary = ranked.filter((item, idx) => {
    if (idx === 0) return true;
    const score = item.visualScore ?? 0;
    if (numberConfirmed && !item.matchReason?.includes("Nº + Total")) return false;
    return score >= cutoff;
  });

  const primaryIds = new Set(primary.map((c) => `${c.language}:${c.id}`));
  const alternatives = ranked.filter((item) => !primaryIds.has(`${item.language}:${item.id}`));

  return {
    primary,
    alternatives,
    isExact: primary.length === 1 || topScore >= 85,
  };
}
