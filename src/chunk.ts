export const DEFAULT_MAX_CHARS = 1200;
export const DEFAULT_OVERLAP_CHARS = 180;

export type Chunk = {
  source: string;
  documentHash: string;
  chunkIndex: number;
  startChar: number;
  endChar: number;
  text: string;
};

export type ChunkOptions = {
  documentHash: string;
  maxChars?: number;
  overlapChars?: number;
};

const SEPARATORS = ["\n\n", "\n", ". ", "? ", "! ", "; ", ", ", " "] as const;

function findSplitEnd(text: string, start: number, maxChars: number): number {
  const hardEnd = Math.min(start + maxChars, text.length);
  if (hardEnd === text.length) {
    return hardEnd;
  }

  const minEnd = start + Math.floor(maxChars * 0.5);

  for (const sep of SEPARATORS) {
    const idx = text.lastIndexOf(sep, hardEnd - sep.length);
    if (idx >= minEnd) {
      return idx + sep.trim().length;
    }
  }

  return hardEnd;
}

function snapForwardToBoundary(text: string, pos: number, limit: number): number {
  let cursor = pos;
  while (cursor < limit && /\s/.test(text[cursor])) {
    cursor++;
  }
  if (cursor > 0 && cursor < limit && !/\s/.test(text[cursor - 1])) {
    const nextSpace = text.indexOf(" ", cursor);
    if (nextSpace !== -1 && nextSpace + 1 < limit) {
      cursor = nextSpace + 1;
      while (cursor < limit && /\s/.test(text[cursor])) {
        cursor++;
      }
    }
  }
  return cursor;
}

export function chunkText(
  text: string,
  source: string,
  options: ChunkOptions,
): Chunk[] {
  const maxChars = options.maxChars ?? DEFAULT_MAX_CHARS;
  const overlapChars = options.overlapChars ?? DEFAULT_OVERLAP_CHARS;

  if (!Number.isInteger(maxChars) || maxChars <= 0) {
    throw new RangeError(`maxChars must be a positive integer (got ${maxChars})`);
  }
  if (!Number.isInteger(overlapChars) || overlapChars < 0 || overlapChars >= maxChars) {
    throw new RangeError(
      `overlapChars must be an integer in [0, ${maxChars - 1}] (got ${overlapChars})`,
    );
  }

  if (text.trim() === "") {
    return [];
  }

  const chunks: Chunk[] = [];
  let cursor = 0;

  while (cursor < text.length) {
    while (cursor < text.length && /\s/.test(text[cursor])) {
      cursor++;
    }
    if (cursor >= text.length) {
      break;
    }

    const rawEnd = findSplitEnd(text, cursor, maxChars);
    let trimmedEnd = rawEnd;
    while (trimmedEnd > cursor && /\s/.test(text[trimmedEnd - 1])) {
      trimmedEnd--;
    }

    if (trimmedEnd > cursor) {
      chunks.push({
        source,
        documentHash: options.documentHash,
        chunkIndex: chunks.length,
        startChar: cursor,
        endChar: trimmedEnd,
        text: text.slice(cursor, trimmedEnd),
      });
    }

    if (rawEnd >= text.length) {
      break;
    }

    const rawNext = rawEnd - overlapChars;
    const snappedNext = overlapChars > 0
      ? snapForwardToBoundary(text, Math.max(cursor + 1, rawNext), rawEnd)
      : rawEnd;

    cursor = Math.max(cursor + 1, snappedNext);
  }

  return chunks;
}
