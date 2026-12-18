export interface Sm2State {
  box: number; // 0 = unseen, 1 = learning, 2 = familiar, 3 = mastered
  easeFactor: number;
  intervalDays: number;
  streak: number;
  correctCount: number;
  wrongCount: number;
}

export interface Sm2Update extends Sm2State {
  nextReviewAt: string;
}

/**
 * Updates spaced repetition state using an SM-2 + mastery box hybrid.
 * quality:
 *   0 = Forgot / Wrong
 *   1 = Hard / Still learning
 *   2 = Good / Familiar
 *   3 = Easy / Mastered
 */
export function calculateNextReview(
  prev: Sm2State,
  quality: 0 | 1 | 2 | 3,
  now: Date = new Date()
): Sm2Update {
  let { box, easeFactor, intervalDays, streak, correctCount, wrongCount } = prev;

  if (quality === 0) {
    wrongCount += 1;
    streak = 0;
    box = 1;
    intervalDays = 0.01; // ~15 minutes re-queue
    easeFactor = Math.max(1.3, easeFactor - 0.2);
  } else {
    correctCount += 1;
    streak += 1;

    if (quality === 1) {
      // Hard: keeps card in learning/familiar
      box = Math.min(2, Math.max(1, box));
      intervalDays = intervalDays < 1 ? 0.5 : Math.max(1, Math.round(intervalDays * 1.2 * 10) / 10);
      easeFactor = Math.max(1.3, easeFactor - 0.12);
    } else if (quality === 2) {
      // Good
      if (streak === 1) intervalDays = 1;
      else if (streak === 2) intervalDays = 3;
      else intervalDays = Math.round(intervalDays * easeFactor * 10) / 10;

      box = streak >= 2 || box >= 2 ? (streak >= 3 ? 3 : 2) : 1;
    } else {
      // Easy / Know
      if (streak === 1) intervalDays = 3;
      else if (streak === 2) intervalDays = 6;
      else intervalDays = Math.round(intervalDays * easeFactor * 1.3 * 10) / 10;

      easeFactor = Math.min(3.0, easeFactor + 0.1);
      box = streak >= 2 ? 3 : 2;
    }
  }

  const nextMs = now.getTime() + intervalDays * 24 * 60 * 60 * 1000;
  return {
    box,
    easeFactor: Math.round(easeFactor * 100) / 100,
    intervalDays,
    streak,
    correctCount,
    wrongCount,
    nextReviewAt: new Date(nextMs).toISOString(),
  };
}

/**
 * Strip markdown/LaTeX delimiters and normalize whitespace for fair answer comparison.
 */
export function normalizeAnswer(input: string, ignoreParentheticals = true): string {
  let s = input
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/\*(.*?)\*/g, '$1')
    .replace(/`(.*?)`/g, '$1')
    .replace(/\$(.*?)\$/g, '$1')
    .trim()
    .toLowerCase();

  if (ignoreParentheticals) {
    s = s.replace(/\s*\([^)]*\)\s*/g, ' ');
  }

  // Strip accents for tolerant matching (e.g., Spanish/French)
  s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  // Keep contractions contiguous (don't -> dont) before stripping punctuation
  s = s.replace(/['’]/g, '');
  // Replace remaining punctuation with spaces
  s = s.replace(/[.,!?;:"¿¡\-–—/\\()[\]{}]/g, ' ').replace(/\s+/g, ' ').trim();
  return s;
}

export function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;

  const dp = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost
      );
    }
  }
  return dp[m][n];
}

export interface GradeResult {
  correct: boolean;
  exact: boolean;
  typoForgiven: boolean;
  semanticMatch?: boolean;
  similarity?: number;
  matchedVariant?: string;
}

const STOP_WORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'of', 'to', 'in', 'on', 'at', 'for', 'by', 'with',
  'from', 'as', 'into', 'onto', 'upon', 'is', 'are', 'was', 'were', 'be', 'been',
  'being', 'that', 'which', 'who', 'whom', 'whose', 'this', 'these', 'those', 'it',
  'its', 'they', 'their', 'them', 'can', 'could', 'may', 'might', 'will', 'would',
  'shall', 'should', 'such', 'via', 'per', 'etc', 'used', 'using',
]);

const NEGATION_WORDS = new Set([
  'not', 'no', 'never', 'without', 'neither', 'nor', 'none', 'nothing', 'nowhere',
  'cannot', 'cant', 'dont', 'doesnt', 'didnt', 'isnt', 'arent', 'wasnt', 'werent',
  'wont', 'wouldnt', 'shouldnt', 'couldnt', 'hasnt', 'havent', 'hadnt', 'unable',
  'impossible', 'false', 'incorrect', 'invalid', 'non',
]);

const SYNONYM_GROUPS: string[][] = [
  ['info', 'information', 'details'],
  ['fake', 'false', 'fabricated', 'madeup', 'forged', 'bogus'],
  ['elicit', 'extract', 'obtain', 'gain', 'steal', 'acquire', 'get', 'gather'],
  ['scenario', 'story', 'situation', 'pretext', 'circumstance'],
  ['identity', 'persona', 'impersonation', 'character'],
  ['sensitive', 'confidential', 'private', 'secret', 'privileged', 'protected'],
  ['auth', 'authentication', 'authenticate'],
  ['db', 'database'],
  ['app', 'application'],
  ['config', 'configuration', 'configure'],
  ['net', 'network'],
  ['proto', 'protocol'],
  ['msg', 'message'],
  ['mem', 'memory'],
  ['proc', 'process'],
  ['addr', 'address'],
  ['max', 'maximum'],
  ['min', 'minimum'],
  ['approx', 'approximately', 'about', 'around'],
  ['prevent', 'stop', 'block', 'mitigate', 'protect'],
  ['allow', 'permit', 'enable'],
  ['send', 'transmit', 'forward'],
  ['receive', 'accept'],
  ['encrypt', 'encode', 'cipher'],
  ['decrypt', 'decode', 'decipher'],
];

const SYNONYM_MAP = new Map<string, number>();
SYNONYM_GROUPS.forEach((group, groupId) => {
  group.forEach((w) => SYNONYM_MAP.set(w, groupId));
});

function stemWord(word: string): string {
  let w = word;
  if (w.length <= 3) return w;

  if (w.endsWith('ies') && w.length > 4) {
    w = w.slice(0, -3) + 'y';
  } else if (w.endsWith('ves') && w.length > 4) {
    w = w.slice(0, -3) + 'f';
  } else if (/(?:s|x|z|ch|sh)es$/.test(w) && w.length > 4) {
    w = w.slice(0, -2);
  } else if (w.endsWith('s') && !w.endsWith('ss') && !w.endsWith('us') && !w.endsWith('is') && w.length > 3) {
    w = w.slice(0, -1);
  }

  if (w.endsWith('ing') && w.length > 5) {
    w = w.slice(0, -3);
  } else if (w.endsWith('ed') && w.length > 4) {
    w = w.slice(0, -2);
  } else if (w.endsWith('ly') && w.length > 4) {
    w = w.slice(0, -2);
  }

  // Normalize trailing 'e' so fabricate / fabricated / fabricating align
  if (w.endsWith('e') && w.length > 4) {
    w = w.slice(0, -1);
  }
  return w;
}

function extractNumbers(norm: string): string[] {
  return norm.match(/\d+/g) || [];
}

function hasSameNumbers(userNorm: string, expNorm: string): boolean {
  const expNums = extractNumbers(expNorm);
  if (expNums.length === 0) return true;
  const userNums = new Set(extractNumbers(userNorm));
  return expNums.every((n) => userNums.has(n));
}

function hasSameNegationPolarity(userNorm: string, expNorm: string): boolean {
  const userNegs = userNorm.split(' ').filter((w) => NEGATION_WORDS.has(w)).length;
  const expNegs = expNorm.split(' ').filter((w) => NEGATION_WORDS.has(w)).length;
  return userNegs % 2 === expNegs % 2 && (userNegs > 0) === (expNegs > 0);
}

function tokenMatchScore(rawA: string, rawB: string): number {
  if (rawA === rawB) return 1.0;

  const stemA = stemWord(rawA);
  const stemB = stemWord(rawB);
  if (stemA === stemB) return 1.0;

  const synA = SYNONYM_MAP.get(rawA) ?? SYNONYM_MAP.get(stemA);
  const synB = SYNONYM_MAP.get(rawB) ?? SYNONYM_MAP.get(stemB);
  if (synA !== undefined && synA === synB) return 0.95;

  // Shared meaningful prefix (e.g. encrypt / encryption, fabricate / fabrication)
  const minStem = Math.min(stemA.length, stemB.length);
  if (minStem >= 5 && (stemA.startsWith(stemB) || stemB.startsWith(stemA))) {
    return 0.9;
  }

  // Minor typo inside an individual word
  const maxLen = Math.max(stemA.length, stemB.length);
  if (minStem >= 4) {
    const dist = levenshtein(stemA, stemB);
    if ((maxLen >= 5 && dist <= 1) || (maxLen >= 8 && dist <= 2)) {
      return 0.85;
    }
  }

  return 0;
}

function evaluateConceptualMatch(userNorm: string, expNorm: string): number {
  const expAll = expNorm.split(' ').filter(Boolean);
  const userAll = userNorm.split(' ').filter(Boolean);

  const expContent = expAll.filter((w) => !STOP_WORDS.has(w));
  const userContent = userAll.filter((w) => !STOP_WORDS.has(w));

  // Need at least 2 content words to use concept-level matching
  if (expContent.length < 2 || userContent.length === 0) return 0;

  let recallSum = 0;
  for (const et of expContent) {
    let best = 0;
    for (const ut of userContent) {
      const score = tokenMatchScore(ut, et);
      if (score > best) best = score;
      if (best === 1.0) break;
    }
    recallSum += best;
  }

  let precisionSum = 0;
  for (const ut of userContent) {
    let best = 0;
    for (const et of expContent) {
      const score = tokenMatchScore(ut, et);
      if (score > best) best = score;
      if (best === 1.0) break;
    }
    precisionSum += best;
  }

  const recall = recallSum / expContent.length;
  const precision = precisionSum / userContent.length;

  // Require both strong coverage of expected concepts and low noise
  if (recall >= 0.72 && precision >= 0.58) {
    return Math.round(((recall * 0.65 + precision * 0.35) * 100)) / 100;
  }
  return 0;
}

/**
 * Smart grading engine:
 * - Supports multiple accepted variants separated by `;` or `/`
 * - Ignores parenthetical hints like "(informal)" unless user typed them
 * - Preserves negation polarity and numeric accuracy
 * - Forgives minor typos proportionally to answer length
 * - Performs token-level stemming, synonym equivalence, and conceptual coverage for multi-word definitions
 */
export function gradeWrittenAnswer(
  userAnswer: string,
  expected: string,
  smartGrading = true
): GradeResult {
  const userNorm = normalizeAnswer(userAnswer, true);
  if (!userNorm) {
    return { correct: false, exact: false, typoForgiven: false };
  }

  const rawVariants = [expected, ...expected.split(/[;/]/).map((v) => v.trim()).filter(Boolean)];
  const uniqueVariants = [...new Set(rawVariants)];

  for (const variant of uniqueVariants) {
    const expNorm = normalizeAnswer(variant, true);
    const expFull = normalizeAnswer(variant, false);

    if (userNorm === expNorm || userNorm === expFull) {
      return { correct: true, exact: true, typoForgiven: false, similarity: 1, matchedVariant: variant };
    }

    if (!smartGrading) continue;

    // Never forgive answers that flip negation or get key numbers wrong
    if (!hasSameNegationPolarity(userNorm, expNorm) || !hasSameNumbers(userNorm, expNorm)) {
      continue;
    }

    // Check proportional character edit distance
    if (expNorm.length >= 4) {
      const dist = levenshtein(userNorm, expNorm);
      const maxTypos =
        expNorm.length >= 25
          ? Math.min(6, Math.floor(expNorm.length * 0.08))
          : expNorm.length >= 9
          ? 2
          : 1;
      if (dist <= maxTypos) {
        return {
          correct: true,
          exact: false,
          typoForgiven: true,
          similarity: Math.round((1 - dist / expNorm.length) * 100) / 100,
          matchedVariant: variant,
        };
      }
    }

    // Check conceptual / semantic token coverage for multi-word definitions
    const semanticScore = evaluateConceptualMatch(userNorm, expNorm);
    if (semanticScore > 0) {
      return {
        correct: true,
        exact: false,
        typoForgiven: true,
        semanticMatch: true,
        similarity: semanticScore,
        matchedVariant: variant,
      };
    }
  }

  return { correct: false, exact: false, typoForgiven: false };
}
