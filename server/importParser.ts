export interface ParsedCard {
  term: string;
  definition: string;
  hint?: string;
}

export interface ImportParseResult {
  title?: string;
  description?: string;
  detectedFormat: string;
  cards: ParsedCard[];
}

function normalizeLineEndings(raw: string): string {
  // Strip UTF-8 BOM if present and normalize CRLF/CR to LF
  return raw.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

function isHeaderRow(term: string, definition: string): boolean {
  const t = term.trim().toLowerCase();
  const d = definition.trim().toLowerCase();
  const termHeaders = ['term', 'front', 'question', 'prompt', 'word'];
  const defHeaders = ['definition', 'back', 'answer', 'meaning', 'translation'];
  return termHeaders.includes(t) && defHeaders.includes(d);
}

/**
 * RFC 4180-compliant CSV parser supporting quoted fields, escaped quotes (""),
 * and newlines inside quoted cells.
 */
export function parseCsvRows(input: string, delimiter = ','): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    const next = input[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else {
      if (ch === '"' && cell.length === 0) {
        inQuotes = true;
      } else if (ch === delimiter) {
        row.push(cell);
        cell = '';
      } else if (ch === '\n') {
        row.push(cell);
        if (row.some((c) => c.trim() !== '')) {
          rows.push(row);
        }
        row = [];
        cell = '';
      } else {
        cell += ch;
      }
    }
  }

  row.push(cell);
  if (row.some((c) => c.trim() !== '')) {
    rows.push(row);
  }
  return rows;
}

function tryParseJsonImport(raw: string): ImportParseResult | null {
  const trimmed = raw.trim();
  if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) return null;

  try {
    const parsed = JSON.parse(trimmed) as unknown;
    let title: string | undefined;
    let description: string | undefined;
    let items: unknown[] = [];

    if (Array.isArray(parsed)) {
      items = parsed;
    } else if (parsed && typeof parsed === 'object') {
      const obj = parsed as Record<string, unknown>;
      if (typeof obj.title === 'string') title = obj.title;
      if (typeof obj.description === 'string') description = obj.description;
      if (Array.isArray(obj.cards)) items = obj.cards;
      else if (Array.isArray(obj.terms)) items = obj.terms;
    }

    const cards: ParsedCard[] = [];
    for (const item of items) {
      if (Array.isArray(item) && item.length >= 2) {
        const term = String(item[0] ?? '').trim();
        const definition = String(item[1] ?? '').trim();
        const hint = item[2] != null ? String(item[2]).trim() : undefined;
        if (term && definition) cards.push({ term, definition, ...(hint ? { hint } : {}) });
      } else if (item && typeof item === 'object') {
        const c = item as Record<string, unknown>;
        const term = String(c.term ?? c.front ?? c.question ?? '').trim();
        const definition = String(c.definition ?? c.back ?? c.answer ?? '').trim();
        const hint = c.hint != null ? String(c.hint).trim() : undefined;
        if (term && definition) cards.push({ term, definition, ...(hint ? { hint } : {}) });
      }
    }

    if (cards.length > 0) {
      return { title, description, detectedFormat: 'JSON', cards };
    }
  } catch {
    return null;
  }
  return null;
}

function splitDelimitedBlock(block: string, termDelimiter: string): ParsedCard | null {
  const idx = block.indexOf(termDelimiter);
  if (idx !== -1) {
    const term = block.slice(0, idx).trim();
    const definition = block.slice(idx + termDelimiter.length).trim();
    if (term && definition) return { term, definition };
    return null;
  }

  // Tolerate missing trailing space when user picked ": " or " - "
  const trimmedDelim = termDelimiter.trim();
  if (trimmedDelim && trimmedDelim !== termDelimiter) {
    const fallbackIdx =
      trimmedDelim === ':' ? block.search(/:(?!\/\/)/) : block.indexOf(trimmedDelim);
    if (fallbackIdx !== -1) {
      const term = block.slice(0, fallbackIdx).trim();
      const definition = block.slice(fallbackIdx + trimmedDelim.length).trim();
      if (term && definition) return { term, definition };
    }
  }
  return null;
}

function autoParseLine(line: string): ParsedCard | null {
  if (line.includes('\t')) {
    const parts = line.split('\t');
    const term = parts[0]?.trim() || '';
    const definition = parts[1]?.trim() || '';
    const hint = parts[2]?.trim() || undefined;
    if (term && definition) return { term, definition, ...(hint ? { hint } : {}) };
  }

  // Match spaced dashes or colons (avoid splitting URLs like https://)
  const sepMatch =
    line.match(/^(.+?)\s+(?:—|–|-|\|)\s+(.+)$/) ||
    line.match(/^(.+?)\s*:(?!\/\/)\s*(.+)$/) ||
    line.match(/^(.+?)\s*;\s*(.+)$/);
  if (sepMatch) {
    const term = sepMatch[1].trim();
    const definition = sepMatch[2].trim();
    if (term && definition) return { term, definition };
  }

  return null;
}

function rowsToCards(rows: string[][]): ParsedCard[] {
  const cards: ParsedCard[] = [];
  rows.forEach((cols, idx) => {
    const term = (cols[0] ?? '').trim();
    const definition = (cols[1] ?? '').trim();
    const hint = (cols[2] ?? '').trim() || undefined;
    if (idx === 0 && isHeaderRow(term, definition)) return;
    if (term && definition) {
      cards.push({ term, definition, ...(hint ? { hint } : {}) });
    }
  });
  return cards;
}

/**
 * Parses bulk card text or file contents (JSON, CSV, TSV, TXT, Quizlet exports).
 */
export function parseImportContent(
  rawInput: string,
  termDelimiter = 'auto',
  cardDelimiter = '\n',
  fileName = ''
): ImportParseResult {
  const raw = normalizeLineEndings(rawInput);
  if (!raw.trim()) return { detectedFormat: 'empty', cards: [] };

  const actualCardDelim = cardDelimiter === '\\n' ? '\n' : cardDelimiter === '\\n\\n' ? '\n\n' : cardDelimiter;
  const actualTermDelim = termDelimiter === '\\t' ? '\t' : termDelimiter;
  const lowerName = fileName.toLowerCase();

  // 1. JSON check (by extension or syntax)
  if (lowerName.endsWith('.json') || actualTermDelim === 'auto') {
    const jsonRes = tryParseJsonImport(raw);
    if (jsonRes) return jsonRes;
  }

  // 2. Explicit CSV or auto-detected CSV
  const looksLikeCsvFile = lowerName.endsWith('.csv');
  const lines = raw.split('\n').map((l) => l.trim()).filter(Boolean);
  const looksLikeCsvText =
    lines.length >= 1 &&
    !raw.includes('\t') &&
    lines.every((l) => l.includes(',')) &&
    // Prefer CSV if first line is header or most lines lack ": " / " - "
    (isHeaderRow(lines[0].split(',')[0] || '', lines[0].split(',')[1] || '') ||
      lines.some((l) => l.startsWith('"')) ||
      !lines.every((l) => /\s+[-—–:]\s+/.test(l)));

  if (actualTermDelim === ',' || (actualTermDelim === 'auto' && (looksLikeCsvFile || looksLikeCsvText))) {
    const rows = parseCsvRows(raw, ',');
    const cards = rowsToCards(rows);
    if (cards.length > 0 || actualTermDelim === ',') {
      return { detectedFormat: 'CSV', cards };
    }
  }

  // 3. Explicit TSV or auto-detected TSV
  if (actualTermDelim === '\t' || (actualTermDelim === 'auto' && (lowerName.endsWith('.tsv') || raw.includes('\t')))) {
    const blocks = raw.split(actualCardDelim).map((b) => b.trim()).filter(Boolean);
    const tsvRows = blocks.map((b) => b.split('\t'));
    const cards = rowsToCards(tsvRows);
    if (cards.length > 0) {
      return { detectedFormat: 'TSV (Tab-separated)', cards };
    }
  }

  // 4. Generic delimiter splitting
  const blocks = raw.split(actualCardDelim).map((b) => b.trim()).filter(Boolean);
  const cards: ParsedCard[] = [];

  for (let i = 0; i < blocks.length; i++) {
    const block = blocks[i];
    const parsed =
      actualTermDelim === 'auto' ? autoParseLine(block) : splitDelimitedBlock(block, actualTermDelim);
    if (parsed) {
      if (i === 0 && isHeaderRow(parsed.term, parsed.definition)) continue;
      cards.push(parsed);
    }
  }

  return {
    detectedFormat: actualTermDelim === 'auto' ? 'Auto-detected text' : 'Custom delimiter',
    cards,
  };
}

export function parseBulkCards(
  raw: string,
  termDelimiter = 'auto',
  cardDelimiter = '\n'
): ParsedCard[] {
  return parseImportContent(raw, termDelimiter, cardDelimiter).cards;
}
