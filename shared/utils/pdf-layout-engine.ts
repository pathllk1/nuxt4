export interface RichTextToken {
  str: string;
  x: number;
  y: number; // PDF bottom-up Y coordinate
  width: number;
  height: number;
  fontSize: number;
  bold?: boolean;
  italic?: boolean;
  monospace?: boolean;
  colorHex?: string;
}

export interface VectorLineSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  thickness?: number;
  colorHex?: string;
}

export interface VectorFillRect {
  x: number;
  y: number;
  width: number;
  height: number;
  colorHex: string;
}

export interface ExtractedPageImage {
  id: string;
  x: number;
  y: number; // PDF bottom-left Y
  width: number;
  height: number;
  pixelWidth: number;
  pixelHeight: number;
  pngBytes?: Uint8Array;
}

export interface PageGeometryInput {
  pageNumber: number;
  pageWidth: number;
  pageHeight: number;
  tokens: RichTextToken[];
  lines?: VectorLineSegment[];
  rects?: VectorFillRect[];
  images?: ExtractedPageImage[];
}

export interface StyledRun {
  text: string;
  bold?: boolean;
  italic?: boolean;
  monospace?: boolean;
  colorHex?: string;
  fontSize?: number;
}

export interface StructuredTableCell {
  row: number;
  col: number;
  rowSpan: number;
  colSpan: number;
  text: string;
  numericValue?: number;
  isPercent?: boolean;
  runs: StyledRun[];
  bold: boolean;
  align: 'left' | 'center' | 'right';
  fillColorHex?: string;
  isHeader?: boolean;
}

export interface StructuredTable {
  bbox: { minX: number; minY: number; maxX: number; maxY: number };
  numRows: number;
  numCols: number;
  columnWidthRatios: number[];
  hasExplicitBorders: boolean;
  cells: StructuredTableCell[];
  /** Dense matrix flattened for table preview & simple exporters */
  matrix: (string | number)[][];
}

export interface StructuredBlock {
  type: 'heading' | 'paragraph' | 'table' | 'image';
  bbox: { minX: number; minY: number; maxX: number; maxY: number };
  level?: 1 | 2;
  text?: string;
  runs?: StyledRun[];
  align?: 'left' | 'center' | 'right';
  fontSize?: number;
  table?: StructuredTable;
  image?: ExtractedPageImage;
}

export interface StructuredPageResult {
  pageNumber: number;
  pageWidth: number;
  pageHeight: number;
  blocks: StructuredBlock[];
}

export function sanitizePdfText(raw: string): string {
  return String(raw || '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '');
}

export function isNearWhiteHex(hex?: string): boolean {
  if (!hex) return true;
  const h = hex.replace('#', '').toLowerCase();
  if (!/^[0-9a-f]{6}$/.test(h)) return false;
  const r = Number.parseInt(h.slice(0, 2), 16);
  const g = Number.parseInt(h.slice(2, 4), 16);
  const b = Number.parseInt(h.slice(4, 6), 16);
  return r >= 250 && g >= 250 && b >= 250;
}

export function parseSmartSpreadsheetValue(raw: string): {
  display: string;
  numericValue?: number;
  isPercent?: boolean;
} {
  const str = sanitizePdfText(raw).trim();
  if (!str) return { display: '' };

  // Avoid converting IDs/codes with leading zeros, slashes, or dashes like invoice numbers/dates
  if (/^0\d+$/.test(str) || /^\d{1,2}[-/]\d{1,2}[-/]\d{2,4}$/.test(str)) {
    return { display: str };
  }

  // Percent check (e.g. 18% or 12.5%)
  const pctMatch = str.match(/^([-+]?\d{1,3}(?:,\d{2,3})*(?:\.\d+)?)\s*%$/);
  if (pctMatch && pctMatch[1]) {
    const n = Number(pctMatch[1].replace(/,/g, ''));
    if (Number.isFinite(n)) {
      return { display: str, numericValue: n / 100, isPercent: true };
    }
  }

  // Currency / formatted number check (e.g. ₹ 1,25,400.50 or (450.00) or INR 500)
  const stripped = str
    .replace(/^(INR|Rs\.?|[₹$€£])\s*/i, '')
    .replace(/^\((.+)\)$/, '-$1')
    .replace(/,/g, '');

  if (/^[-+]?\d+(\.\d+)?$/.test(stripped)) {
    const n = Number(stripped);
    if (Number.isFinite(n)) {
      return { display: str, numericValue: n };
    }
  }

  return { display: str };
}

interface AxisSegment {
  coord: number; // fixed y for horizontal, fixed x for vertical
  start: number;
  end: number;
}

function coalesceAxisSegments(raw: AxisSegment[], coordTol = 2.5, gapTol = 2.5): AxisSegment[] {
  if (raw.length === 0) return [];
  const sorted = [...raw].sort((a, b) => a.coord - b.coord || a.start - b.start);
  const groups: AxisSegment[][] = [];

  for (const seg of sorted) {
    const prevGroup = groups[groups.length - 1];
    if (prevGroup && Math.abs(prevGroup[0]!.coord - seg.coord) <= coordTol) {
      prevGroup.push(seg);
    } else {
      groups.push([seg]);
    }
  }

  const merged: AxisSegment[] = [];
  for (const group of groups) {
    const avgCoord = group.reduce((s, g) => s + g.coord, 0) / group.length;
    const byStart = [...group].sort((a, b) => a.start - b.start);
    let curStart = byStart[0]!.start;
    let curEnd = byStart[0]!.end;

    for (let i = 1; i < byStart.length; i++) {
      const next = byStart[i]!;
      if (next.start <= curEnd + gapTol) {
        curEnd = Math.max(curEnd, next.end);
      } else {
        if (curEnd - curStart >= 6) merged.push({ coord: avgCoord, start: curStart, end: curEnd });
        curStart = next.start;
        curEnd = next.end;
      }
    }
    if (curEnd - curStart >= 6) {
      merged.push({ coord: avgCoord, start: curStart, end: curEnd });
    }
  }

  return merged;
}

function clusterValues(vals: number[], tol = 3.0): number[] {
  if (vals.length === 0) return [];
  const sorted = [...vals].sort((a, b) => a - b);
  const clusters: number[][] = [[sorted[0]!]];
  for (let i = 1; i < sorted.length; i++) {
    const v = sorted[i]!;
    const last = clusters[clusters.length - 1]!;
    const avg = last.reduce((s, n) => s + n, 0) / last.length;
    if (Math.abs(v - avg) <= tol) {
      last.push(v);
    } else {
      clusters.push([v]);
    }
  }
  return clusters.map(c => c.reduce((s, n) => s + n, 0) / c.length);
}

interface TextLineChunk {
  x: number;
  y: number;
  maxX: number;
  fontSize: number;
  text: string;
  runs: StyledRun[];
  bold: boolean;
  italic: boolean;
}

/**
 * Deduplicate faux-bold shadow tokens (common in wkhtmltopdf / GeM / Chrome print PDFs
 * where bold glyphs are drawn twice at ~0.2-1.5pt offset) while marking retained token bold.
 */
export function deduplicateFauxBoldTokens(tokens: RichTextToken[]): RichTextToken[] {
  const valid = tokens
    .map(t => ({ ...t, str: sanitizePdfText(t.str) }))
    .filter(t => t.str && t.str.trim().length > 0);
  if (valid.length <= 1) return valid;

  const sorted = [...valid].sort((a, b) => b.y - a.y || a.x - b.x);
  const kept: RichTextToken[] = [];

  for (const tok of sorted) {
    const tTrim = tok.str.trim();
    let isShadowDup = false;
    for (let i = kept.length - 1; i >= 0; i--) {
      const prev = kept[i]!;
      if (Math.abs(prev.y - tok.y) > 2.5) {
        if (prev.y - tok.y > 4) break;
        continue;
      }
      if (Math.abs(prev.x - tok.x) <= 3.2 && prev.str.trim() === tTrim) {
        prev.bold = true;
        isShadowDup = true;
        break;
      }
    }
    if (!isShadowDup) {
      kept.push({ ...tok });
    }
  }
  return kept;
}

function buildLineChunksFromTokens(tokens: RichTextToken[]): TextLineChunk[] {
  const valid = deduplicateFauxBoldTokens(tokens);
  if (valid.length === 0) return [];

  // Sort top-to-bottom (Y desc), left-to-right (X asc)
  const sorted = [...valid].sort((a, b) => b.y - a.y || a.x - b.x);
  const rows: RichTextToken[][] = [];
  let curRow: RichTextToken[] = [];
  let curY: number | null = null;

  for (const tok of sorted) {
    const tol = Math.max(3.5, (tok.fontSize || 10) * 0.42);
    if (curY === null || Math.abs(tok.y - curY) > tol) {
      if (curRow.length > 0) rows.push(curRow);
      curRow = [tok];
      curY = tok.y;
    } else {
      curRow.push(tok);
    }
  }
  if (curRow.length > 0) rows.push(curRow);

  const chunks: TextLineChunk[] = [];
  for (const row of rows) {
    row.sort((a, b) => a.x - b.x);
    let curRuns: RichTextToken[] = [];
    let curMaxX = 0;

    const flushChunk = () => {
      if (curRuns.length === 0) return;
      let combined = '';
      const mergedRuns: StyledRun[] = [];

      for (let i = 0; i < curRuns.length; i++) {
        const t = curRuns[i]!;
        const prev = i > 0 ? curRuns[i - 1]! : null;
        const gap = prev ? t.x - (prev.x + prev.width) : 0;
        const space = prev && gap > Math.max(1.2, (t.fontSize || 10) * 0.16) ? ' ' : '';
        const textPiece = space + t.str;
        combined += textPiece;

        const lastRun = mergedRuns[mergedRuns.length - 1];
        if (
          lastRun
          && Boolean(lastRun.bold) === Boolean(t.bold)
          && Boolean(lastRun.italic) === Boolean(t.italic)
          && (lastRun.colorHex || '') === (t.colorHex || '')
        ) {
          lastRun.text += textPiece;
        } else {
          mergedRuns.push({
            text: textPiece,
            bold: t.bold,
            italic: t.italic,
            monospace: t.monospace,
            colorHex: t.colorHex,
            fontSize: t.fontSize,
          });
        }
      }

      const first = curRuns[0]!;
      const avgY = curRuns.reduce((s, r) => s + r.y, 0) / curRuns.length;
      const maxFs = Math.max(...curRuns.map(r => r.fontSize || 10));
      const boldChars = curRuns.filter(r => r.bold).reduce((s, r) => s + r.str.length, 0);
      const totalChars = Math.max(1, combined.trim().length);
      const italicChars = curRuns.filter(r => r.italic).reduce((s, r) => s + r.str.length, 0);

      chunks.push({
        x: first.x,
        y: avgY,
        maxX: Math.max(...curRuns.map(r => r.x + Math.max(r.width, r.str.length * (r.fontSize || 10) * 0.45))),
        fontSize: maxFs,
        text: combined.trim(),
        runs: mergedRuns,
        bold: boldChars >= totalChars * 0.5,
        italic: italicChars >= totalChars * 0.5,
      });
      curRuns = [];
    };

    for (const tok of row) {
      const tokRight = tok.x + Math.max(tok.width, tok.str.length * (tok.fontSize || 10) * 0.42);
      if (curRuns.length === 0) {
        curRuns = [tok];
        curMaxX = tokRight;
      } else {
        const gap = tok.x - curMaxX;
        const splitGap = Math.max(10, (tok.fontSize || 10) * 1.15);
        if (gap <= splitGap) {
          curRuns.push(tok);
          curMaxX = Math.max(curMaxX, tokRight);
        } else {
          flushChunk();
          curRuns = [tok];
          curMaxX = tokRight;
        }
      }
    }
    flushChunk();
  }

  return chunks;
}

/**
 * Detect explicit bordered tables (Camelot Lattice algorithm in TypeScript).
 * Reconstructs grid lines, merged spans (`rowSpan`/`colSpan`), shading fills,
 * and multi-line wrapped text inside exact cell boxes.
 */
export function detectLatticeTables(input: PageGeometryInput): {
  tables: StructuredTable[];
  consumedTokenSet: Set<RichTextToken>;
  consumedRectSet: Set<VectorFillRect>;
} {
  const cleanTokens = deduplicateFauxBoldTokens(input.tokens);
  const hRaw: AxisSegment[] = [];
  const vRaw: AxisSegment[] = [];
  const shadingRects: VectorFillRect[] = [];
  const consumedTokenSet = new Set<RichTextToken>();
  const consumedRectSet = new Set<VectorFillRect>();

  for (const seg of input.lines || []) {
    const dx = Math.abs(seg.x2 - seg.x1);
    const dy = Math.abs(seg.y2 - seg.y1);
    if (dy <= 1.5 && dx >= 8) {
      hRaw.push({ coord: (seg.y1 + seg.y2) / 2, start: Math.min(seg.x1, seg.x2), end: Math.max(seg.x1, seg.x2) });
    } else if (dx <= 1.5 && dy >= 8) {
      vRaw.push({ coord: (seg.x1 + seg.x2) / 2, start: Math.min(seg.y1, seg.y2), end: Math.max(seg.y1, seg.y2) });
    }
  }

  for (const rect of input.rects || []) {
    if (rect.height <= 3 && rect.width >= 10 && !isNearWhiteHex(rect.colorHex)) {
      hRaw.push({ coord: rect.y + rect.height / 2, start: rect.x, end: rect.x + rect.width });
    } else if (rect.width <= 3 && rect.height >= 10 && !isNearWhiteHex(rect.colorHex)) {
      vRaw.push({ coord: rect.x + rect.width / 2, start: rect.y, end: rect.y + rect.height });
    } else if (rect.width >= 12 && rect.height >= 7 && !isNearWhiteHex(rect.colorHex)) {
      shadingRects.push(rect);
    }
  }

  // Synthesize grid edges from contiguous shaded cell boxes (including bridging zebra-striped white rows!)
  const cellShadingBoxes = shadingRects.filter(
    r => r.width <= Math.max(200, input.pageWidth * 0.55) && r.height <= 90
  );
  if (cellShadingBoxes.length >= 6) {
    // Group boxes by horizontal row strip (Y-center within 4pt)
    const boxRows: VectorFillRect[][] = [];
    for (const r of [...cellShadingBoxes].sort((a, b) => b.y - a.y || a.x - b.x)) {
      const prevRow = boxRows[boxRows.length - 1];
      if (prevRow && Math.abs((prevRow[0]!.y + prevRow[0]!.height / 2) - (r.y + r.height / 2)) <= 5) {
        prevRow.push(r);
      } else {
        boxRows.push([r]);
      }
    }

    // Emit box borders for every shaded cell
    for (const r of cellShadingBoxes) {
      hRaw.push({ coord: r.y, start: r.x, end: r.x + r.width });
      hRaw.push({ coord: r.y + r.height, start: r.x, end: r.x + r.width });
      vRaw.push({ coord: r.x, start: r.y, end: r.y + r.height });
      vRaw.push({ coord: r.x + r.width, start: r.y, end: r.y + r.height });
    }

    // Bridge vertical column lines across alternating white zebra rows between shaded rows sharing column layout
    for (let bi = 0; bi < boxRows.length - 1; bi++) {
      const topRow = boxRows[bi]!;
      const botRow = boxRows[bi + 1]!;
      if (topRow.length < 2 || botRow.length < 2) continue;
      const topMinY = Math.min(...topRow.map(b => b.y));
      const botMaxY = Math.max(...botRow.map(b => b.y + b.height));
      const verticalGap = topMinY - botMaxY;
      if (verticalGap <= 0.5 || verticalGap > 80) continue;

      const topEdgesX = topRow.flatMap(b => [b.x, b.x + b.width]);
      const botEdgesX = botRow.flatMap(b => [b.x, b.x + b.width]);
      const sharedCols = topEdgesX.filter(tx => botEdgesX.some(bx => Math.abs(bx - tx) <= 3.5));
      if (sharedCols.length >= Math.min(topRow.length, botRow.length)) {
        const uniqueShared = clusterValues(sharedCols, 3.0);
        for (const cx of uniqueShared) {
          vRaw.push({ coord: cx, start: botMaxY - 1, end: topMinY + 1 });
        }
      }
    }

    // Also extend column dividers 1 row down below the final shaded row if an unshaded trailing zebra row sits directly below it
    const lastBoxRow = boxRows[boxRows.length - 1];
    if (lastBoxRow && lastBoxRow.length >= 2) {
      const lastBotY = Math.min(...lastBoxRow.map(b => b.y));
      const tblMinX = Math.min(...lastBoxRow.map(b => b.x));
      const tblMaxX = Math.max(...lastBoxRow.map(b => b.x + b.width));
      const avgRowH = Math.max(12, cellShadingBoxes.reduce((s, b) => s + b.height, 0) / cellShadingBoxes.length);
      const trailingTokens = cleanTokens.filter(
        t => t.x >= tblMinX - 4 && t.x <= tblMaxX + 4 && t.y < lastBotY - 1 && t.y >= lastBotY - avgRowH * 2.4
      );
      if (trailingTokens.length >= 2) {
        const tailMinY = Math.min(...trailingTokens.map(t => t.y)) - 3;
        const lastColEdges = clusterValues(lastBoxRow.flatMap(b => [b.x, b.x + b.width]), 3.0);
        for (const cx of lastColEdges) {
          vRaw.push({ coord: cx, start: tailMinY, end: lastBotY + 1 });
        }
        hRaw.push({ coord: tailMinY, start: tblMinX, end: tblMaxX });
      }
    }
  }

  const hLines = coalesceAxisSegments(hRaw, 2.5, 2.5);
  const vLines = coalesceAxisSegments(vRaw, 2.5, 2.5);
  if (hLines.length < 2 || vLines.length < 2) {
    return { tables: [], consumedTokenSet, consumedRectSet };
  }

  // Adjacency between H-lines and V-lines that intersect within 3pt tolerance
  const tol = 3.0;
  const hVisited = new Array(hLines.length).fill(false);
  const vVisited = new Array(vLines.length).fill(false);

  const intersects = (h: AxisSegment, v: AxisSegment) =>
    v.coord >= h.start - tol && v.coord <= h.end + tol && h.coord >= v.start - tol && h.coord <= v.end + tol;

  const tables: StructuredTable[] = [];

  for (let hi = 0; hi < hLines.length; hi++) {
    if (hVisited[hi]) continue;
    const compH: AxisSegment[] = [];
    const compV: AxisSegment[] = [];
    const q: { type: 'h' | 'v'; idx: number }[] = [{ type: 'h', idx: hi }];
    hVisited[hi] = true;

    while (q.length > 0) {
      const cur = q.shift()!;
      if (cur.type === 'h') {
        const hSeg = hLines[cur.idx]!;
        compH.push(hSeg);
        for (let vi = 0; vi < vLines.length; vi++) {
          if (!vVisited[vi] && intersects(hSeg, vLines[vi]!)) {
            vVisited[vi] = true;
            q.push({ type: 'v', idx: vi });
          }
        }
      } else {
        const vSeg = vLines[cur.idx]!;
        compV.push(vSeg);
        for (let hj = 0; hj < hLines.length; hj++) {
          if (!hVisited[hj] && intersects(hLines[hj]!, vSeg)) {
            hVisited[hj] = true;
            q.push({ type: 'h', idx: hj });
          }
        }
      }
    }

    if (compH.length < 2 || compV.length < 2) continue;

    const xs = clusterValues(compV.map(v => v.coord), 3.0);
    const ys = clusterValues(compH.map(h => h.coord), 3.0).sort((a, b) => b - a); // top-to-bottom (Y desc)
    if (xs.length < 2 || ys.length < 2) continue;

    const numRows = ys.length - 1;
    const numCols = xs.length - 1;
    if (numRows * numCols < 2) continue;

    const bbox = {
      minX: xs[0]!,
      maxX: xs[xs.length - 1]!,
      minY: ys[ys.length - 1]!,
      maxY: ys[0]!,
    };

    const hasVerticalWall = (colBoundaryX: number, yLow: number, yHigh: number) =>
      compV.some(
        v => Math.abs(v.coord - colBoundaryX) <= tol && v.start <= yLow + tol && v.end >= yHigh - tol
      );
    const hasHorizontalWall = (rowBoundaryY: number, xLow: number, xHigh: number) =>
      compH.some(
        h => Math.abs(h.coord - rowBoundaryY) <= tol && h.start <= xLow + tol && h.end >= xHigh - tol
      );

    const occupied = Array.from({ length: numRows }, () => new Array<boolean>(numCols).fill(false));
    const cells: StructuredTableCell[] = [];
    const matrix: (string | number)[][] = Array.from({ length: numRows }, () => new Array(numCols).fill(''));

    // Filter tokens inside this table bounding box
    const rawCandidateTokens = cleanTokens.filter((t) => {
      if (consumedTokenSet.has(t) || !t.str.trim()) return false;
      const cx = t.x + Math.max(2, t.width / 2);
      const cy = t.y + (t.fontSize || 10) * 0.35;
      return cx >= bbox.minX - tol && cx <= bbox.maxX + tol && cy >= bbox.minY - tol && cy <= bbox.maxY + tol;
    });

    if (rawCandidateTokens.length === 0) continue;

    // Split multi-word tokens that PDF.js accidentally concatenated across solid vertical cell borders
    const candidateTokens: RichTextToken[] = [];
    const splitCrossingToken = (tok: RichTextToken, depth = 0): RichTextToken[] => {
      if (depth >= 4 || tok.width < 8 || !/\s+/.test(tok.str.trim())) return [tok];
      const cy = tok.y + (tok.fontSize || 10) * 0.35;
      let rIdx = -1;
      for (let ri = 0; ri < numRows; ri++) {
        if (cy >= ys[ri + 1]! - 1.5 && cy <= ys[ri]! + 1.5) {
          rIdx = ri;
          break;
        }
      }
      if (rIdx < 0) return [tok];

      const tokRight = tok.x + tok.width;
      for (let ci = 1; ci < numCols; ci++) {
        const wallX = xs[ci]!;
        if (
          tok.x < wallX - 2.5
          && tokRight > wallX + 2.5
          && hasVerticalWall(wallX, ys[rIdx + 1]!, ys[rIdx]!)
        ) {
          const frac = (wallX - tok.x) / Math.max(1, tok.width);
          const targetCharIdx = frac * tok.str.length;
          let bestSpaceIdx = -1;
          let bestDist = Infinity;
          for (let s = 1; s < tok.str.length - 1; s++) {
            if (tok.str[s] === ' ') {
              const dist = Math.abs(s - targetCharIdx);
              if (dist < bestDist) {
                bestDist = dist;
                bestSpaceIdx = s;
              }
            }
          }
          if (bestSpaceIdx > 0) {
            const leftStr = tok.str.slice(0, bestSpaceIdx).trimEnd();
            const rightStr = tok.str.slice(bestSpaceIdx + 1).trimStart();
            if (leftStr && rightStr) {
              const leftW = Math.max(2, (bestSpaceIdx / tok.str.length) * tok.width);
              const rightStartX = Math.max(wallX + 1, tok.x + ((bestSpaceIdx + 1) / tok.str.length) * tok.width);
              const rightW = Math.max(2, tokRight - rightStartX);
              const leftTok: RichTextToken = { ...tok, str: leftStr, width: leftW };
              const rightTok: RichTextToken = { ...tok, str: rightStr, x: rightStartX, width: rightW };
              return [
                ...splitCrossingToken(leftTok, depth + 1),
                ...splitCrossingToken(rightTok, depth + 1),
              ];
            }
          }
        }
      }
      return [tok];
    };
    for (const t of rawCandidateTokens) {
      candidateTokens.push(...splitCrossingToken(t));
    }

    // Also map consumed tokens back onto original input.tokens by coordinate/text match so analyzePageLayout drops them
    const rawInside = input.tokens.filter((t) => {
      if (!t.str.trim()) return false;
      const cx = t.x + Math.max(2, t.width / 2);
      const cy = t.y + (t.fontSize || 10) * 0.35;
      return cx >= bbox.minX - tol && cx <= bbox.maxX + tol && cy >= bbox.minY - tol && cy <= bbox.maxY + tol;
    });
    rawInside.forEach(t => consumedTokenSet.add(t));

    for (let r = 0; r < numRows; r++) {
      for (let c = 0; c < numCols; c++) {
        if (occupied[r]![c]) continue;

        let colSpan = 1;
        while (c + colSpan < numCols && !hasVerticalWall(xs[c + colSpan]!, ys[r + 1]!, ys[r]!)) {
          colSpan++;
        }

        let rowSpan = 1;
        while (r + rowSpan < numRows) {
          const wallY = ys[r + rowSpan]!;
          let blocked = false;
          for (let sc = c; sc < c + colSpan; sc++) {
            if (hasHorizontalWall(wallY, xs[sc]!, xs[sc + 1]!)) {
              blocked = true;
              break;
            }
          }
          if (blocked) break;
          rowSpan++;
        }

        for (let rr = r; rr < r + rowSpan; rr++) {
          for (let cc = c; cc < c + colSpan; cc++) {
            occupied[rr]![cc] = true;
          }
        }

        const x0 = xs[c]!;
        const x1 = xs[c + colSpan]!;
        const yTop = ys[r]!;
        const yBot = ys[r + rowSpan]!;

        const cellTokens = candidateTokens.filter((t) => {
          const cx = t.x + Math.max(2, t.width / 2);
          const cy = t.y + (t.fontSize || 10) * 0.35;
          return cx >= x0 - 1.5 && cx <= x1 + 1.5 && cy >= yBot - 1.5 && cy <= yTop + 1.5;
        });
        cellTokens.forEach(t => consumedTokenSet.add(t));

        const lineChunks = buildLineChunksFromTokens(cellTokens);
        const text = lineChunks.map(ch => ch.text).join('\n').trim();
        const runs: StyledRun[] = [];
        lineChunks.forEach((ch, idx) => {
          if (idx > 0) runs.push({ text: '\n' });
          runs.push(...ch.runs);
        });

        const parsed = parseSmartSpreadsheetValue(text);
        const cellBold = lineChunks.length > 0 && lineChunks.every(ch => ch.bold);

        // Determine alignment from line chunk X vs cell box width
        let align: 'left' | 'center' | 'right' = parsed.numericValue !== undefined ? 'right' : 'left';
        if (lineChunks.length > 0 && x1 - x0 > 18) {
          const leftPad = Math.min(...lineChunks.map(ch => ch.x - x0));
          const rightPad = Math.min(...lineChunks.map(ch => x1 - ch.maxX));
          if (Math.abs(leftPad - rightPad) < 12 && leftPad > 8) align = 'center';
          else if (rightPad < leftPad * 0.45 && rightPad < 14) align = 'right';
        }

        // Background shading rect lookup
        let fillColorHex: string | undefined;
        for (const rect of shadingRects) {
          const overlapX = Math.max(0, Math.min(x1, rect.x + rect.width) - Math.max(x0, rect.x));
          const overlapY = Math.max(0, Math.min(yTop, rect.y + rect.height) - Math.max(yBot, rect.y));
          const cellArea = Math.max(1, (x1 - x0) * (yTop - yBot));
          if ((overlapX * overlapY) / cellArea > 0.45) {
            fillColorHex = rect.colorHex;
            consumedRectSet.add(rect);
            break;
          }
        }

        const isHeader = r === 0 && (Boolean(fillColorHex) || cellBold);

        cells.push({
          row: r,
          col: c,
          rowSpan,
          colSpan,
          text,
          numericValue: parsed.numericValue,
          isPercent: parsed.isPercent,
          runs,
          bold: cellBold,
          align,
          fillColorHex,
          isHeader,
        });

        matrix[r]![c] = parsed.numericValue !== undefined && !parsed.isPercent
          ? parsed.numericValue
          : parsed.display;
      }
    }

    // Compact out completely empty ghost rows (divider strips absorbed into vertical spans)
    const rowHasText = new Array<boolean>(numRows).fill(false);
    const colHasText = new Array<boolean>(numCols).fill(false);
    for (const c of cells) {
      if (c.text.trim().length > 0) {
        rowHasText[c.row] = true;
        colHasText[c.col] = true;
      }
    }

    const activeRows = rowHasText.map((has, r) => (has ? r : -1)).filter(r => r >= 0);
    const activeCols = colHasText.map((has, c) => (has ? c : -1)).filter(c => c >= 0);
    if (activeRows.length === 0 || activeCols.length === 0) continue;

    const rowMap = new Map<number, number>();
    activeRows.forEach((origR, newR) => rowMap.set(origR, newR));
    const colMap = new Map<number, number>();
    activeCols.forEach((origC, newC) => colMap.set(origC, newC));

    const compactedCells: StructuredTableCell[] = [];
    const compactedMatrix: (string | number)[][] = Array.from(
      { length: activeRows.length },
      () => new Array(activeCols.length).fill('')
    );

    for (const c of cells) {
      const mappedR = rowMap.get(c.row);
      const mappedC = colMap.get(c.col);
      if (mappedR === undefined || mappedC === undefined) continue;

      let keptRowSpan = 0;
      for (let rr = c.row; rr < c.row + c.rowSpan; rr++) {
        if (rowMap.has(rr)) keptRowSpan++;
      }
      let keptColSpan = 0;
      for (let cc = c.col; cc < c.col + c.colSpan; cc++) {
        if (colMap.has(cc)) keptColSpan++;
      }

      const finalRowSpan = Math.max(1, keptRowSpan);
      const finalColSpan = Math.max(1, keptColSpan);
      compactedCells.push({
        ...c,
        row: mappedR,
        col: mappedC,
        rowSpan: finalRowSpan,
        colSpan: finalColSpan,
        isHeader: mappedR === 0 && (Boolean(c.fillColorHex) || c.bold),
      });
      compactedMatrix[mappedR]![mappedC] = matrix[c.row]![c.col]!;
    }

    const totalWidth = Math.max(1, bbox.maxX - bbox.minX);
    const columnWidthRatios: number[] = [];
    for (const origC of activeCols) {
      columnWidthRatios.push(Math.max(5, Math.round(((xs[origC + 1]! - xs[origC]!) / totalWidth) * 100)));
    }

    tables.push({
      bbox,
      numRows: activeRows.length,
      numCols: activeCols.length,
      columnWidthRatios,
      hasExplicitBorders: true,
      cells: compactedCells,
      matrix: compactedMatrix,
    });
  }

  return { tables, consumedTokenSet, consumedRectSet };
}

interface PositionedRegion {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  block?: StructuredBlock;
  chunk?: TextLineChunk;
}

/** Recursive XY-Cut++ to enforce true multi-column Top-to-Bottom, Left-to-Right reading order. */
export function orderRegionsByXYCut<T extends { minX: number; minY: number; maxX: number; maxY: number }>(
  regions: T[],
  contentWidth: number
): T[] {
  if (regions.length <= 1) return regions;

  // 1. Pre-mask wide spanning bands (> 68% width) so full-width headers split page vertically first
  const wideAnchorIdx = regions.findIndex(r => (r.maxX - r.minX) > contentWidth * 0.68);
  if (wideAnchorIdx >= 0 && regions.length > 2) {
    const wide = regions[wideAnchorIdx]!;
    const above = regions.filter((r, idx) => idx !== wideAnchorIdx && r.minY >= wide.maxY - 2);
    const below = regions.filter((r, idx) => idx !== wideAnchorIdx && r.maxY <= wide.minY + 2);
    const overlapping = regions.filter(
      (r, idx) => idx !== wideAnchorIdx && !(r.minY >= wide.maxY - 2) && !(r.maxY <= wide.minY + 2)
    );
    if (above.length + below.length > 0 && overlapping.length === 0) {
      return [
        ...orderRegionsByXYCut(above, contentWidth),
        wide,
        ...orderRegionsByXYCut(below, contentWidth),
      ];
    }
  }

  // 2. Search for clean vertical column gutter (X-projection gap >= 12pt)
  const byX = [...regions].sort((a, b) => a.minX - b.minX);
  let maxRight = byX[0]!.maxX;
  for (let i = 1; i < byX.length; i++) {
    if (byX[i]!.minX - maxRight >= 12) {
      const leftSide = byX.slice(0, i);
      const rightSide = byX.slice(i);
      return [
        ...orderRegionsByXYCut(leftSide, contentWidth),
        ...orderRegionsByXYCut(rightSide, contentWidth),
      ];
    }
    maxRight = Math.max(maxRight, byX[i]!.maxX);
  }

  // 3. Otherwise search for horizontal cut (Y-projection gap >= 4pt, top-to-bottom)
  const byYDesc = [...regions].sort((a, b) => b.maxY - a.maxY || a.minX - b.minX);
  let minBottom = byYDesc[0]!.minY;
  for (let i = 1; i < byYDesc.length; i++) {
    if (minBottom - byYDesc[i]!.maxY >= 4) {
      const topPart = byYDesc.slice(0, i);
      const botPart = byYDesc.slice(i);
      return [
        ...orderRegionsByXYCut(topPart, contentWidth),
        ...orderRegionsByXYCut(botPart, contentWidth),
      ];
    }
    minBottom = Math.min(minBottom, byYDesc[i]!.minY);
  }

  return byYDesc;
}

/** Detect borderless (Stream) tables inside an ordered slice of horizontal lines sharing >= 2 columns. */
function buildStreamTableFromRows(rowGroups: TextLineChunk[][]): StructuredTable | null {
  if (rowGroups.length < 2) return null;

  const allChunks = rowGroups.flat();
  const minAllX = Math.min(...allChunks.map(c => c.x));
  const maxAllX = Math.max(...allChunks.map(c => c.maxX));
  const tableSpanW = Math.max(100, maxAllX - minAllX);

  // Prefer dense multi-column rows when discovering column X-bands so wide key-value headers/footers don't bridge separate columns
  const sortedRowLens = rowGroups.map(r => r.length).sort((a, b) => a - b);
  const medianRowLen = sortedRowLens[Math.floor(sortedRowLens.length / 2)] || 2;
  const maxRowLen = sortedRowLens[sortedRowLens.length - 1] || 2;
  const denseMinLen = maxRowLen >= 4 ? Math.max(2, Math.floor(medianRowLen * 0.7)) : 2;
  const denseChunks = rowGroups.filter(r => r.length >= denseMinLen).flat();
  const seedChunks = denseChunks.length >= 4 ? denseChunks : allChunks;

  // Exclude extra-wide banner/description lines (> 42% width) when discovering column X-bands
  const bandInputs = seedChunks
    .filter(c => (c.maxX - c.x) <= tableSpanW * 0.42)
    .map(c => ({ minX: c.x, maxX: c.maxX }))
    .sort((a, b) => a.minX - b.minX);

  const colBands: { minX: number; maxX: number }[] = [];
  for (const iv of (bandInputs.length >= 2 ? bandInputs : seedChunks.map(c => ({ minX: c.x, maxX: c.maxX })).sort((a, b) => a.minX - b.minX))) {
    const prev = colBands[colBands.length - 1];
    if (prev && iv.minX <= prev.maxX + 2.5) {
      prev.maxX = Math.max(prev.maxX, iv.maxX);
    } else {
      colBands.push({ minX: iv.minX, maxX: iv.maxX });
    }
  }
  if (colBands.length < 2) return null;

  const boundaries: number[] = [];
  for (let i = 0; i < colBands.length - 1; i++) {
    boundaries.push((colBands[i]!.maxX + colBands[i + 1]!.minX) / 2);
  }
  const colIndexForChunk = (x: number, maxX: number) => {
    let bestIdx = -1;
    let bestOverlap = 0;
    for (let i = 0; i < colBands.length; i++) {
      const ov = Math.min(maxX, colBands[i]!.maxX) - Math.max(x, colBands[i]!.minX);
      if (ov > bestOverlap) {
        bestOverlap = ov;
        bestIdx = i;
      }
    }
    if (bestIdx >= 0) return bestIdx;
    for (let i = 0; i < boundaries.length; i++) {
      if (x < boundaries[i]!) return i;
    }
    return boundaries.length;
  };
  const colIndexForX = (x: number) => colIndexForChunk(x, x + 2);

  // Merge wrapped description sub-rows (single text chunk with empty numeric cols) into parent row
  const stitchedRows: TextLineChunk[][] = [];
  for (const row of rowGroups) {
    const prev = stitchedRows[stitchedRows.length - 1];
    if (
      prev
      && row.length === 1
      && prev.length >= 2
      && Math.abs(prev[0]!.y - row[0]!.y) <= row[0]!.fontSize * 1.55
      && parseSmartSpreadsheetValue(row[0]!.text).numericValue === undefined
    ) {
      const targetCol = colIndexForChunk(row[0]!.x, row[0]!.maxX);
      const matchingPrev = prev.find(c => colIndexForChunk(c.x, c.maxX) === targetCol) || prev[0]!;
      matchingPrev.text = `${matchingPrev.text} ${row[0]!.text}`;
      matchingPrev.runs.push({ text: ` ${row[0]!.text}`, fontSize: row[0]!.fontSize });
    } else {
      stitchedRows.push(row.map(c => ({ ...c, runs: [...c.runs] })));
    }
  }

  if (stitchedRows.length < 2) return null;

  const numCols = colBands.length;
  const numRows = stitchedRows.length;
  const cells: StructuredTableCell[] = [];
  const matrix: (string | number)[][] = [];

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  stitchedRows.forEach((chunks, r) => {
    const rowCols: TextLineChunk[][] = Array.from({ length: numCols }, () => []);
    for (const ch of chunks) {
      minX = Math.min(minX, ch.x);
      minY = Math.min(minY, ch.y);
      maxX = Math.max(maxX, ch.maxX);
      maxY = Math.max(maxY, ch.y + ch.fontSize);
      const targetIdx = (ch.maxX - ch.x) > tableSpanW * 0.42
        ? colIndexForX(ch.x)
        : colIndexForChunk(ch.x, ch.maxX);
      rowCols[targetIdx]!.push(ch);
    }

    const rowMatrix: (string | number)[] = [];
    for (let c = 0; c < numCols; c++) {
      const colChunks = rowCols[c]!;
      const text = colChunks.map(ch => ch.text).join(' ').trim();
      const runs = colChunks.flatMap(ch => ch.runs);
      const parsed = parseSmartSpreadsheetValue(text);
      const isBold = colChunks.length > 0 && colChunks.every(ch => ch.bold);

      cells.push({
        row: r,
        col: c,
        rowSpan: 1,
        colSpan: 1,
        text,
        numericValue: parsed.numericValue,
        isPercent: parsed.isPercent,
        runs,
        bold: isBold,
        align: parsed.numericValue !== undefined ? 'right' : 'left',
        isHeader: r === 0 && (isBold || parsed.numericValue === undefined),
      });

      rowMatrix.push(
        parsed.numericValue !== undefined && !parsed.isPercent
          ? parsed.numericValue
          : parsed.display
      );
    }
    matrix.push(rowMatrix);
  });

  // Drop completely empty spacer columns from Stream table
  const nonEmptyCols: number[] = [];
  for (let c = 0; c < numCols; c++) {
    if (matrix.some(row => String(row[c] ?? '').trim().length > 0)) {
      nonEmptyCols.push(c);
    }
  }
  if (nonEmptyCols.length === 0) return null;

  const finalColsCount = nonEmptyCols.length;
  const colRemap = new Map<number, number>();
  nonEmptyCols.forEach((oldC, newC) => colRemap.set(oldC, newC));

  const cleanCells = cells
    .filter(cell => colRemap.has(cell.col))
    .map(cell => ({ ...cell, col: colRemap.get(cell.col)! }));
  const cleanMatrix = matrix.map(row => nonEmptyCols.map(oldC => row[oldC]!));

  const width = Math.max(1, maxX - minX);
  const columnWidthRatios = nonEmptyCols.map((oldIdx) => {
    const left = oldIdx === 0 ? minX : boundaries[oldIdx - 1]!;
    const right = oldIdx === numCols - 1 ? maxX : boundaries[oldIdx]!;
    return Math.max(8, Math.round(((right - left) / width) * 100));
  });

  return {
    bbox: { minX, minY, maxX, maxY },
    numRows,
    numCols: finalColsCount,
    columnWidthRatios,
    hasExplicitBorders: false,
    cells: cleanCells,
    matrix: cleanMatrix,
  };
}

/**
 * Full page geometric layout analyzer:
 * 1. Explicit Vector Border Lattice tables (`getOperatorList`)
 * 2. Embedded raster images (`paintImageXObject`)
 * 3. Remaining text chunks -> Stream tables + Recursive XY-Cut++ reading order
 */
export function analyzePageLayout(input: PageGeometryInput): StructuredPageResult {
  const dedupedInput: PageGeometryInput = {
    ...input,
    tokens: deduplicateFauxBoldTokens(input.tokens),
  };
  const { tables: latticeTables, consumedTokenSet } = detectLatticeTables(dedupedInput);
  const remainingTokens = dedupedInput.tokens.filter(t => !consumedTokenSet.has(t) && t.str && t.str.trim().length > 0);

  const fontSizes = input.tokens.filter(t => t.str.trim()).map(t => t.fontSize || 10).sort((a, b) => a - b);
  const medianFontSize = fontSizes[Math.floor(fontSizes.length / 2)] || 10;

  // Group remaining tokens into horizontal chunks
  const chunks = buildLineChunksFromTokens(remainingTokens);

  // Pair chunks sharing the exact same baseline into candidate Stream table rows
  const yRows: TextLineChunk[][] = [];
  for (const ch of [...chunks].sort((a, b) => b.y - a.y || a.x - b.x)) {
    const lastRow = yRows[yRows.length - 1];
    if (lastRow && Math.abs(lastRow[0]!.y - ch.y) <= Math.max(3.5, ch.fontSize * 0.45)) {
      lastRow.push(ch);
    } else {
      yRows.push([ch]);
    }
  }

  const pageRegions: PositionedRegion[] = [];

  for (const tbl of latticeTables) {
    pageRegions.push({
      ...tbl.bbox,
      block: { type: 'table', bbox: tbl.bbox, table: tbl },
    });
  }

  for (const img of input.images || []) {
    if (img.width < 12 || img.height < 12) continue;
    const bbox = { minX: img.x, minY: img.y, maxX: img.x + img.width, maxY: img.y + img.height };
    pageRegions.push({
      ...bbox,
      block: { type: 'image', bbox, image: img },
    });
  }

  // Segment candidate Stream tables (>= 2 consecutive rows with >= 2 aligned columns)
  let streamBuf: TextLineChunk[][] = [];
  const flushStream = () => {
    if (streamBuf.length === 0) return;
    if (streamBuf.length >= 2) {
      const tbl = buildStreamTableFromRows(streamBuf);
      if (tbl) {
        pageRegions.push({
          ...tbl.bbox,
          block: { type: 'table', bbox: tbl.bbox, table: tbl },
        });
        streamBuf = [];
        return;
      }
    }
    for (const row of streamBuf) {
      for (const ch of row) {
        pageRegions.push({
          minX: ch.x,
          minY: ch.y,
          maxX: ch.maxX,
          maxY: ch.y + ch.fontSize,
          chunk: ch,
        });
      }
    }
    streamBuf = [];
  };

  for (let i = 0; i < yRows.length; i++) {
    const row = yRows[i]!;
    if (streamBuf.length > 0) {
      const prevRow = streamBuf[streamBuf.length - 1]!;
      const vGap = prevRow[0]!.y - row[0]!.y;
      const prevMaxLen = Math.max(...streamBuf.map(r => r.length));
      if (
        vGap > row[0]!.fontSize * 3.8
        || (row.length >= 4 && prevMaxLen <= 3 && row.length >= prevMaxLen * 2 && vGap > row[0]!.fontSize * 1.8)
      ) {
        flushStream();
      }
    }
    if (row.length >= 2) {
      // Reject wide 2-column magazine prose by checking if gap is huge AND spans are long sentences
      const isLongProsePair = row.length === 2 && row.every(c => c.text.length > 36);
      if (!isLongProsePair) {
        streamBuf.push(row);
        continue;
      }
    } else if (
      streamBuf.length >= 1
      && row.length === 1
      && parseSmartSpreadsheetValue(row[0]!.text).numericValue === undefined
      && Math.abs(streamBuf[streamBuf.length - 1]![0]!.y - row[0]!.y) <= row[0]!.fontSize * 1.65
      && (
        row[0]!.x > (streamBuf[0]?.[0]?.x ?? 0) + 15
        || (yRows[i + 1] && yRows[i + 1]!.length >= 2)
      )
    ) {
      streamBuf.push(row);
      continue;
    }

    flushStream();
    for (const ch of row) {
      pageRegions.push({
        minX: ch.x,
        minY: ch.y,
        maxX: ch.maxX,
        maxY: ch.y + ch.fontSize,
        chunk: ch,
      });
    }
  }
  flushStream();

  // Order all regions with Recursive XY-Cut++
  const ordered = orderRegionsByXYCut(pageRegions, Math.max(100, input.pageWidth * 0.9));

  const blocks: StructuredBlock[] = [];
  for (const reg of ordered) {
    if (reg.block) {
      blocks.push(reg.block);
      continue;
    }
    const ch = reg.chunk;
    if (!ch) continue;

    const isH1 = ch.fontSize >= medianFontSize * 1.35 || (ch.bold && ch.fontSize >= medianFontSize * 1.18 && ch.text.length < 90);
    const isH2 = !isH1 && (ch.fontSize >= medianFontSize * 1.15 || (ch.bold && ch.text.length < 65));

    const centerRatio = Math.abs(((ch.x + ch.maxX) / 2) - input.pageWidth / 2) / Math.max(1, input.pageWidth);
    const rightMarginRatio = (input.pageWidth - ch.maxX) / Math.max(1, input.pageWidth);
    const leftMarginRatio = ch.x / Math.max(1, input.pageWidth);
    let align: 'left' | 'center' | 'right' = 'left';
    if (centerRatio < 0.06 && leftMarginRatio > 0.14 && rightMarginRatio > 0.14) align = 'center';
    else if (leftMarginRatio > 0.52 && rightMarginRatio < 0.15) align = 'right';

    if (isH1 || isH2) {
      blocks.push({
        type: 'heading',
        level: isH1 ? 1 : 2,
        bbox: { minX: reg.minX, minY: reg.minY, maxX: reg.maxX, maxY: reg.maxY },
        text: ch.text,
        runs: ch.runs,
        align,
        fontSize: ch.fontSize,
      });
      continue;
    }

    // Merge consecutive paragraph lines in the same column if Y gap <= 1.55x line height & same align
    const prev = blocks[blocks.length - 1];
    if (
      prev
      && prev.type === 'paragraph'
      && prev.align === align
      && prev.bbox.minY - reg.maxY <= ch.fontSize * 1.2
      && prev.bbox.minY >= reg.minY - 4
      && Math.abs(prev.bbox.minX - reg.minX) < 35
    ) {
      prev.text = `${prev.text || ''} ${ch.text}`;
      prev.runs = [...(prev.runs || []), { text: ' ' }, ...ch.runs];
      prev.bbox = {
        minX: Math.min(prev.bbox.minX, reg.minX),
        minY: Math.min(prev.bbox.minY, reg.minY),
        maxX: Math.max(prev.bbox.maxX, reg.maxX),
        maxY: Math.max(prev.bbox.maxY, reg.maxY),
      };
    } else {
      blocks.push({
        type: 'paragraph',
        bbox: { minX: reg.minX, minY: reg.minY, maxX: reg.maxX, maxY: reg.maxY },
        text: ch.text,
        runs: ch.runs,
        align,
        fontSize: ch.fontSize,
      });
    }
  }

  return {
    pageNumber: input.pageNumber,
    pageWidth: input.pageWidth,
    pageHeight: input.pageHeight,
    blocks,
  };
}

/**
 * Identify repeating header/footer strings across multi-page documents (>= 3 pages)
 * so Word places them once inside native Header/Footer XML sections instead of body noise.
 */
export function extractRepeatingHeadersFooters(pages: StructuredPageResult[]): {
  headerText?: string;
  footerText?: string;
  cleanedPages: StructuredPageResult[];
} {
  if (pages.length < 3) return { cleanedPages: pages };

  const normalize = (s: string) => s.trim().replace(/\d+/g, '#').toLowerCase();
  const topCounts = new Map<string, { sample: string; count: number }>();
  const botCounts = new Map<string, { sample: string; count: number }>();

  for (const page of pages) {
    const topThreshold = page.pageHeight * 0.88;
    const botThreshold = page.pageHeight * 0.12;
    const seenTop = new Set<string>();
    const seenBot = new Set<string>();

    for (const blk of page.blocks) {
      if ((blk.type !== 'paragraph' && blk.type !== 'heading') || !blk.text) continue;
      if (blk.bbox.minY >= topThreshold) {
        const key = normalize(blk.text);
        if (key.length > 2 && !seenTop.has(key)) {
          seenTop.add(key);
          const cur = topCounts.get(key) || { sample: blk.text, count: 0 };
          cur.count++;
          topCounts.set(key, cur);
        }
      } else if (blk.bbox.maxY <= botThreshold) {
        const key = normalize(blk.text);
        if (key.length > 2 && !seenBot.has(key)) {
          seenBot.add(key);
          const cur = botCounts.get(key) || { sample: blk.text, count: 0 };
          cur.count++;
          botCounts.set(key, cur);
        }
      }
    }
  }

  const minPages = Math.ceil(pages.length * 0.6);
  const recurringTop = new Set<string>();
  const recurringBot = new Set<string>();
  let headerText: string | undefined;
  let footerText: string | undefined;

  for (const [k, v] of topCounts.entries()) {
    if (v.count >= minPages) {
      recurringTop.add(k);
      if (!headerText) headerText = v.sample;
    }
  }
  for (const [k, v] of botCounts.entries()) {
    if (v.count >= minPages) {
      recurringBot.add(k);
      if (!footerText) footerText = v.sample;
    }
  }

  if (recurringTop.size === 0 && recurringBot.size === 0) {
    return { cleanedPages: pages };
  }

  const cleanedPages = pages.map((page) => {
    const topThreshold = page.pageHeight * 0.88;
    const botThreshold = page.pageHeight * 0.12;
    return {
      ...page,
      blocks: page.blocks.filter((blk) => {
        if ((blk.type !== 'paragraph' && blk.type !== 'heading') || !blk.text) return true;
        const key = normalize(blk.text);
        if (blk.bbox.minY >= topThreshold && recurringTop.has(key)) return false;
        if (blk.bbox.maxY <= botThreshold && recurringBot.has(key)) return false;
        return true;
      }),
    };
  });

  return { headerText, footerText, cleanedPages };
}
