import { parseBulkCards, type ParsedCard } from './importParser.js';
export { parseBulkCards, type ParsedCard };

export interface GeneratedStudyGuide {
  title: string;
  summaryMd: string;
  keyConcepts: { concept: string; explanation: string }[];
  cards: ParsedCard[];
}

/**
 * Generates flashcards and a structured study guide locally from raw notes/markdown/text.
 */
export function generateGuideLocally(rawText: string, customTitle?: string): GeneratedStudyGuide {
  const lines = rawText.split(/\r?\n/).map((l) => l.trim());
  const cards: ParsedCard[] = [];
  let title = customTitle?.trim() || '';

  // Detect title from first markdown heading or first short line
  for (const line of lines) {
    if (!line) continue;
    if (line.startsWith('#')) {
      title = title || line.replace(/^#+\s*/, '').trim();
      break;
    }
    if (line.length <= 72 && !line.includes(':') && !line.includes(' - ')) {
      title = title || line;
      break;
    }
    break;
  }
  if (!title) title = 'Smart Study Guide';

  // Pattern 1: Q: ... / A: ... pairs
  for (let i = 0; i < lines.length - 1; i++) {
    const q = lines[i].match(/^(?:q|question)\s*[:\-]\s*(.+)$/i);
    const a = lines[i + 1].match(/^(?:a|answer)\s*[:\-]\s*(.+)$/i);
    if (q && a) {
      cards.push({ term: q[1].trim(), definition: a[1].trim() });
      i++;
    }
  }

  // Pattern 2: Cloze deletions {{answer}} inside sentences
  for (const line of lines) {
    const clozeMatches = [...line.matchAll(/\{\{([^}]+)\}\}/g)];
    if (clozeMatches.length > 0) {
      const answer = clozeMatches.map((m) => m[1].trim()).join(', ');
      const prompt = line.replace(/\{\{([^}]+)\}\}/g, '______').replace(/^[-*•]\s*/, '');
      cards.push({ term: prompt, definition: answer, hint: 'Fill in the blank' });
    }
  }

  // Pattern 3: Term: Definition or **Term** - Definition or Bullet items
  for (const line of lines) {
    if (!line || line.startsWith('#') || /^(?:q|question|a|answer)\s*[:\-]/i.test(line)) continue;
    if (/\{\{[^}]+\}\}/.test(line)) continue;

    const clean = line.replace(/^[-*•\d+.)]+\s*/, '').trim();
    const boldMatch = clean.match(/^\*\*(.+?)\*\*\s*(?:[:—–-]\s*|\s+is\s+|\s+are\s+)(.+)$/i);
    if (boldMatch) {
      cards.push({ term: boldMatch[1].trim(), definition: boldMatch[2].trim() });
      continue;
    }

    const colonMatch = clean.match(/^([^:]{2,70}):\s+(.{3,})$/);
    if (colonMatch) {
      cards.push({ term: colonMatch[1].trim(), definition: colonMatch[2].trim() });
      continue;
    }

    const dashMatch = clean.match(/^(.{2,70}?)\s+[—–-]\s+(.{3,})$/);
    if (dashMatch) {
      cards.push({ term: dashMatch[1].trim(), definition: dashMatch[2].trim() });
      continue;
    }

    const isMatch = clean.match(/^([A-Z][^.!?,]{2,50}?)\s+(?:is defined as|refers to|means)\s+(.+)$/i);
    if (isMatch) {
      cards.push({ term: isMatch[1].trim(), definition: isMatch[2].trim() });
    }
  }

  // Pattern 4: Markdown headings followed by paragraph
  if (cards.length === 0) {
    for (let i = 0; i < lines.length; i++) {
      const h = lines[i].match(/^#{2,4}\s+(.+)$/);
      if (h) {
        const body: string[] = [];
        for (let j = i + 1; j < lines.length && !lines[j].startsWith('#'); j++) {
          if (lines[j]) body.push(lines[j]);
        }
        if (body.length > 0) {
          cards.push({ term: h[1].trim(), definition: body.join(' ').slice(0, 320) });
        }
      }
    }
  }

  // Deduplicate by lowercase term
  const seen = new Set<string>();
  const deduped: ParsedCard[] = [];
  for (const c of cards) {
    const key = c.term.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      deduped.push(c);
    }
  }

  const keyConcepts = deduped.slice(0, 12).map((c) => ({
    concept: c.term,
    explanation: c.definition,
  }));

  const bulletSummary =
    keyConcepts.length > 0
      ? keyConcepts.map((k) => `- **${k.concept}**: ${k.explanation}`).join('\n')
      : lines.filter(Boolean).slice(0, 6).map((l) => `- ${l}`).join('\n');

  const summaryMd = `### Key Takeaways\n\n${bulletSummary}\n\n---\n*Extracted ${deduped.length} study card${deduped.length === 1 ? '' : 's'} from your notes.*`;

  return {
    title,
    summaryMd,
    keyConcepts,
    cards: deduped,
  };
}

/**
 * Optional OpenAI-compatible AI study guide generator. Falls back to local parser on error or if unconfigured.
 */
export async function generateGuideWithOptionalAI(
  rawText: string,
  opts: { title?: string; apiUrl?: string; apiKey?: string; model?: string }
): Promise<GeneratedStudyGuide & { usedAi: boolean }> {
  const apiUrl = (opts.apiUrl || '').trim();
  const apiKey = (opts.apiKey || '').trim();
  if (!apiUrl || !apiKey || !/^https?:\/\//i.test(apiUrl)) {
    return { ...generateGuideLocally(rawText, opts.title), usedAi: false };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const endpoint = apiUrl.replace(/\/+$/, '') + '/chat/completions';
    const response = await fetch(endpoint, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: opts.model || 'gpt-4o-mini',
        temperature: 0.3,
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'system',
            content:
              'You convert study notes into structured flashcards and a concise study guide. Return strict JSON with keys: title (string), summaryMd (markdown string), keyConcepts (array of {concept, explanation}), cards (array of {term, definition, hint}).',
          },
          {
            role: 'user',
            content: `Title hint: ${opts.title || 'Auto'}\n\nNotes:\n${rawText.slice(0, 14000)}`,
          },
        ],
      }),
    });

    if (!response.ok) {
      return { ...generateGuideLocally(rawText, opts.title), usedAi: false };
    }

    const data = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = data.choices?.[0]?.message?.content;
    if (!content) {
      return { ...generateGuideLocally(rawText, opts.title), usedAi: false };
    }

    const parsed = JSON.parse(content) as Partial<GeneratedStudyGuide>;
    if (!Array.isArray(parsed.cards) || parsed.cards.length === 0) {
      return { ...generateGuideLocally(rawText, opts.title), usedAi: false };
    }

    const cleanCards = parsed.cards
      .filter((c) => c && c.term && c.definition)
      .map((c) => ({ term: String(c.term), definition: String(c.definition), hint: c.hint ? String(c.hint) : undefined }));
    if (cleanCards.length === 0) {
      return { ...generateGuideLocally(rawText, opts.title), usedAi: false };
    }

    return {
      title: parsed.title || opts.title || 'AI Study Guide',
      summaryMd: parsed.summaryMd || '',
      keyConcepts: Array.isArray(parsed.keyConcepts) ? parsed.keyConcepts : [],
      cards: cleanCards,
      usedAi: true,
    };
  } catch {
    return { ...generateGuideLocally(rawText, opts.title), usedAi: false };
  } finally {
    clearTimeout(timer);
  }
}
