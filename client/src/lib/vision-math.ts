/**
 * Matemática pura de vetor perceptual YCbCr (zero dependências DOM/Canvas).
 * Compartilhada em runtime entre `vision.ts` e `visual-index.ts`, e espelhada
 * exatamente pelo script de build `scripts/build_visual_index.py`.
 */

export const ART_W = 96;
export const ART_H = 64;
export const VECTOR_DIM = 288; // 192 (16x12 Luma) + 48 (8x6 A) + 48 (8x6 B)
export const PACKED_VECTOR_BYTES = 144; // 2 valores de 4 bits [-8..+7] por byte

function sampleGrid(rgba: Uint8ClampedArray | Uint8Array, w: number, h: number, gw: number, gh: number) {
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
      // Rejeita estouros de brilho branco (flash / reflexo de sleeve) mantendo amostras mínimas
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

/** Quantiza um buffer RGBA (96x64) no vetor perceptual normalizado de 288 dimensões [-8..+7]. */
export function quantizeVectorFromRgba(rgba: Uint8ClampedArray | Uint8Array, w = ART_W, h = ART_H): Int8Array {
  const fine = sampleGrid(rgba, w, h, 16, 12);
  const coarse = sampleGrid(rgba, w, h, 8, 6);

  const colMeans = new Float64Array(16);
  const rowMeans = new Float64Array(12);
  for (let r = 0; r < 12; r++) {
    let rs = 0;
    for (let c = 0; c < 16; c++) rs += fine.L[r * 16 + c];
    rowMeans[r] = rs / 16;
  }
  for (let c = 0; c < 16; c++) {
    let cs = 0;
    for (let r = 0; r < 12; r++) cs += fine.L[r * 16 + c];
    colMeans[c] = cs / 12;
  }
  const globalMean = mean(fine.L);
  const deRamped = new Float64Array(fine.L.length);
  for (let r = 0; r < 12; r++) {
    for (let c = 0; c < 16; c++) {
      const i = r * 16 + c;
      const drift = (rowMeans[r] - globalMean) * 0.35 + (colMeans[c] - globalMean) * 0.25;
      deRamped[i] = fine.L[i] - drift;
    }
  }

  const mL = mean(deRamped);
  let varL = 0;
  for (let i = 0; i < deRamped.length; i++) varL += (deRamped[i] - mL) ** 2;
  const sdL = Math.sqrt(varL / deRamped.length) || 1;
  const mA = mean(coarse.A);
  const mB = mean(coarse.B);

  const out = new Int8Array(VECTOR_DIM);
  let ptr = 0;
  for (let i = 0; i < deRamped.length; i++) {
    out[ptr++] = Math.max(-8, Math.min(7, Math.round(((deRamped[i] - mL) / sdL) * 3)));
  }
  for (let i = 0; i < coarse.A.length; i++) {
    out[ptr++] = Math.max(-8, Math.min(7, Math.round(((coarse.A[i] - mA) / sdL) * 3)));
  }
  for (let i = 0; i < coarse.B.length; i++) {
    out[ptr++] = Math.max(-8, Math.min(7, Math.round(((coarse.B[i] - mB) / sdL) * 3)));
  }
  return out;
}

/** Compacta 288 dimensões [-8..+7] em 144 bytes (2 nibbles/byte). */
export function packNibbleVector(vec: Int8Array): Uint8Array {
  const out = new Uint8Array(PACKED_VECTOR_BYTES);
  for (let i = 0; i < PACKED_VECTOR_BYTES; i++) {
    const hi = (vec[i * 2] + 8) & 0x0f;
    const lo = (vec[i * 2 + 1] + 8) & 0x0f;
    out[i] = (hi << 4) | lo;
  }
  return out;
}

/** Descompacta 144 bytes em `Int8Array(288)`. */
export function unpackNibbleVector(packed: Uint8Array, offsetBytes: number, out = new Int8Array(VECTOR_DIM)): Int8Array {
  for (let i = 0; i < PACKED_VECTOR_BYTES; i++) {
    const b = packed[offsetBytes + i];
    out[i * 2] = (b >> 4) - 8;
    out[i * 2 + 1] = (b & 0x0f) - 8;
  }
  return out;
}

export function mseToVisualScore(mse: number): number {
  return Math.max(0, Math.min(100, Math.round(100 * Math.exp(-mse / 4.2))));
}

/**
 * Compara duas assinaturas usando média aparada dos 75% melhores blocos (ignora reflexos localizados).
 * Retorna score de 0 a 100 (% de similaridade visual).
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
  return mseToVisualScore(sum / keep);
}
