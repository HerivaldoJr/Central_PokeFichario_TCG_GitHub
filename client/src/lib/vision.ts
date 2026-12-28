/**
 * Motor visual perceptual multi-zona para cartas TCG:
 * - Auto-recorte de margens externas (trimCardMargins)
 * - 4 janelas (Padrão, Justa, Ampla, Carta Inteira Full-Art) via vision-math.ts
 * - Análise em tempo real de nitidez + estabilidade para Auto-Captura sem clicar no botão
 */
import type { CardCandidate } from "./card-types";
import { ART_H, ART_W, compareFingerprints, quantizeVectorFromRgba } from "./vision-math";

export { compareFingerprints };

export interface MultiArtFingerprint {
  std: Int8Array;
  tight: Int8Array;
  wide: Int8Array;
  full: Int8Array;
}

export interface RefArtFingerprint {
  std: Int8Array;
  full: Int8Array;
}

export interface LiveFrameMetrics {
  cardReady: boolean;
  steady: boolean;
  sharpness: number;
  contrastSd: number;
  signature: Float64Array;
}

function buildZoneVector(
  source: CanvasImageSource,
  srcW: number,
  srcH: number,
  rx: number,
  ry: number,
  rw: number,
  rh: number,
): Int8Array | null {
  if (!srcW || !srcH) return null;
  const canvas = document.createElement("canvas");
  canvas.width = ART_W;
  canvas.height = ART_H;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;

  const sx = Math.max(0, Math.round(srcW * rx));
  const sy = Math.max(0, Math.round(srcH * ry));
  const sw = Math.max(10, Math.min(srcW - sx, Math.round(srcW * rw)));
  const sh = Math.max(10, Math.min(srcH - sy, Math.round(srcH * rh)));
  ctx.drawImage(source, sx, sy, sw, sh, 0, 0, ART_W, ART_H);

  const rgba = ctx.getImageData(0, 0, ART_W, ART_H).data;
  return quantizeVectorFromRgba(rgba, ART_W, ART_H);
}

/**
 * Tenta aparar margens externas vazias ao redor da carta (mesa/mão/sleeve) antes de extrair texto e arte.
 */
export function trimCardMargins(canvas: HTMLCanvasElement): HTMLCanvasElement {
  const w = canvas.width;
  const h = canvas.height;
  if (w < 120 || h < 160) return canvas;

  const sw = 120;
  const sh = 168;
  const probe = document.createElement("canvas");
  probe.width = sw;
  probe.height = sh;
  const pctx = probe.getContext("2d", { willReadFrequently: true });
  if (!pctx) return canvas;
  pctx.drawImage(canvas, 0, 0, sw, sh);
  const data = pctx.getImageData(0, 0, sw, sh).data;

  const edgeSpread = (vals: number[]) => {
    let min = 255;
    let max = 0;
    for (const v of vals) {
      if (v < min) min = v;
      if (v > max) max = v;
    }
    return max - min;
  };
  const colUniform = (x: number) => {
    const ls: number[] = [];
    for (let y = 10; y < sh - 10; y += 2) {
      const i = (y * sw + x) * 4;
      ls.push(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
    }
    return edgeSpread(ls) < 28;
  };
  const rowUniform = (y: number) => {
    const ls: number[] = [];
    for (let x = 10; x < sw - 10; x += 2) {
      const i = (y * sw + x) * 4;
      ls.push(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
    }
    return edgeSpread(ls) < 28;
  };

  let left = 0;
  while (left < 14 && colUniform(left)) left++;
  let right = sw - 1;
  while (right > sw - 15 && colUniform(right)) right--;
  let top = 0;
  while (top < 18 && rowUniform(top)) top++;
  let bottom = sh - 1;
  while (bottom > sh - 19 && rowUniform(bottom)) bottom--;

  const rx = left / sw;
  const ry = top / sh;
  const rw = (right - left + 1) / sw;
  const rh = (bottom - top + 1) / sh;

  if (rw < 0.72 || rh < 0.72 || (rx < 0.015 && ry < 0.015 && rw > 0.97 && rh > 0.97)) {
    return canvas;
  }

  const out = document.createElement("canvas");
  out.width = Math.round(w * rw);
  out.height = Math.round(h * rh);
  const octx = out.getContext("2d", { willReadFrequently: true });
  if (!octx) return canvas;
  octx.drawImage(canvas, Math.round(w * rx), Math.round(h * ry), out.width, out.height, 0, 0, out.width, out.height);
  return out;
}

export function computeArtFingerprint(source: CanvasImageSource, srcW: number, srcH: number): Int8Array | null {
  return buildZoneVector(source, srcW, srcH, 0.09, 0.16, 0.82, 0.36);
}

export function computeMultiArtFingerprints(source: CanvasImageSource, srcW: number, srcH: number): MultiArtFingerprint | null {
  const std = buildZoneVector(source, srcW, srcH, 0.09, 0.16, 0.82, 0.36);
  const tight = buildZoneVector(source, srcW, srcH, 0.13, 0.19, 0.74, 0.3);
  const wide = buildZoneVector(source, srcW, srcH, 0.06, 0.13, 0.88, 0.4);
  const full = buildZoneVector(source, srcW, srcH, 0.08, 0.11, 0.84, 0.74);
  if (!std || !tight || !wide || !full) return null;
  return { std, tight, wide, full };
}

export function compareMultiArt(captured: MultiArtFingerprint, ref: RefArtFingerprint): number {
  const s1 = compareFingerprints(captured.std, ref.std);
  const s2 = compareFingerprints(captured.tight, ref.std);
  const s3 = compareFingerprints(captured.wide, ref.std);
  const sFull = Math.round(compareFingerprints(captured.full, ref.full) * 0.96);
  return Math.max(s1, s2, s3, sFull);
}

export async function fingerprintFromUrl(url: string): Promise<RefArtFingerprint | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    const timer = setTimeout(() => resolve(null), 5000);
    img.onload = () => {
      clearTimeout(timer);
      try {
        const std = buildZoneVector(img, img.naturalWidth, img.naturalHeight, 0.09, 0.16, 0.82, 0.36);
        const full = buildZoneVector(img, img.naturalWidth, img.naturalHeight, 0.08, 0.11, 0.84, 0.74);
        resolve(std && full ? { std, full } : null);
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

export function analyzeLiveGuideFrame(
  video: HTMLVideoElement,
  guide: HTMLElement,
  prevSig: Float64Array | null,
): LiveFrameMetrics | null {
  const videoRect = video.getBoundingClientRect();
  const guideRect = guide.getBoundingClientRect();
  const sw = video.videoWidth;
  const sh = video.videoHeight;
  if (!sw || !sh || !videoRect.width || !videoRect.height) return null;

  const scale = Math.max(videoRect.width / sw, videoRect.height / sh);
  const rx = (guideRect.left - videoRect.left + (sw * scale - videoRect.width) / 2) / scale;
  const ry = (guideRect.top - videoRect.top + (sh * scale - videoRect.height) / 2) / scale;
  const rw = guideRect.width / scale;
  const rh = guideRect.height / scale;

  const pw = 96;
  const ph = 134;
  const probe = document.createElement("canvas");
  probe.width = pw;
  probe.height = ph;
  const ctx = probe.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(video, Math.max(0, rx), Math.max(0, ry), Math.min(sw, rw), Math.min(sh, rh), 0, 0, pw, ph);

  const d = ctx.getImageData(0, 0, pw, ph).data;
  const luma = new Float64Array(pw * ph);
  let sumL = 0;
  for (let i = 0, p = 0; i < d.length; i += 4, p++) {
    const l = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    luma[p] = l;
    sumL += l;
  }
  const mL = sumL / luma.length;
  let varL = 0;
  for (let i = 0; i < luma.length; i++) varL += (luma[i] - mL) ** 2;
  const contrastSd = Math.sqrt(varL / luma.length);

  let gradSum = 0;
  let gradCount = 0;
  for (let y = 12; y < ph - 12; y++) {
    for (let x = 10; x < pw - 10; x++) {
      const idx = y * pw + x;
      const gx = Math.abs(luma[idx + 1] - luma[idx - 1]);
      const gy = Math.abs(luma[idx + pw] - luma[idx - pw]);
      gradSum += gx + gy;
      gradCount++;
    }
  }
  const sharpness = gradSum / (gradCount || 1);

  const sig = new Float64Array(48);
  const sigCount = new Int32Array(48);
  for (let y = 0; y < ph; y++) {
    const gy = Math.min(5, Math.floor((y / ph) * 6));
    for (let x = 0; x < pw; x++) {
      const gx = Math.min(7, Math.floor((x / pw) * 8));
      const idx = gy * 8 + gx;
      sig[idx] += luma[y * pw + x];
      sigCount[idx]++;
    }
  }
  let motion = 999;
  let diffSum = 0;
  for (let i = 0; i < 48; i++) {
    sig[i] /= sigCount[i] || 1;
    if (prevSig) diffSum += Math.abs(sig[i] - prevSig[i]);
  }
  if (prevSig) motion = diffSum / 48;

  return {
    cardReady: sharpness >= 14.5 && contrastSd >= 22,
    steady: motion <= 4.5,
    sharpness,
    contrastSd,
    signature: sig,
  };
}

export interface MatchPartition {
  primary: CardCandidate[];
  alternatives: CardCandidate[];
  isExact: boolean;
}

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
