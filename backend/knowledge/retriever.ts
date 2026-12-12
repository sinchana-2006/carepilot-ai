import fs from 'node:fs';
import path from 'node:path';
import { CONFIG } from '../config.ts';

export interface KnowledgeChunk {
  source: string;
  title: string;
  text: string;
  tokens: string[];
}

export interface SearchResultChunk {
  source: string;
  title: string;
  text: string;
  score: number;
}

const SYNONYMS: Record<string, string[]> = {
  fast: ['fasting', 'empty', 'stomach', 'khali', 'pet', 'eat', 'food', 'water'],
  fasting: ['fast', 'empty', 'stomach', 'khali', 'pet', 'blood'],
  khali: ['fasting', 'fast', 'blood'],
  skin: ['dermatology', 'dermatologist', 'makeup', 'cream'],
  dermatology: ['skin', 'hair', 'nail', 'makeup', 'fasting'],
  heart: ['cardiology', 'ecg', 'chest', 'lotion'],
  ecg: ['cardiology', 'lotion', 'fasting', 'clothing'],
  bone: ['orthopaedics', 'xray', 'x-ray', 'joint', 'metal'],
  xray: ['x-ray', 'orthopaedics', 'metal', 'radiology', 'fasting'],
  cancel: ['cancellation', 'refund', 'reschedule', 'fee'],
  reschedule: ['rescheduling', 'change', 'cancel', 'hours'],
  report: ['reports', 'lab', 'collection', 'desk', 'whatsapp', 'diagnostic'],
  bill: ['billing', 'payment', 'upi', 'insurance', 'cashless', 'tpa'],
  timing: ['hours', 'visiting', 'opd', 'open', 'sunday'],
  location: ['floor', 'wing', 'directions', 'where', 'gate'],
  carry: ['bring', 'documents', 'id', 'aadhaar', 'prescription'],
  emergency: ['108', 'ambulance', 'gate', 'urgent', 'trauma'],
  queue: ['token', 'wait', 'checkin', 'check-in', 'priority'],
};

const STOP_WORDS = new Set([
  'the', 'is', 'at', 'of', 'on', 'and', 'a', 'to', 'in', 'for', 'with', 'or', 'do', 'i', 'need',
  'my', 'what', 'can', 'you', 'me', 'about', 'are', 'be', 'it', 'this', 'that', 'have', 'should',
  'kya', 'hai', 'mein', 'ko', 'se', 'ke', 'ka', 'ki', 'mujhe', 'chahiye',
]);

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\u0900-\u097f\s-]/g, ' ')
    .split(/\s+/)
    .map((t) => t.replace(/^-+|-+$/g, ''))
    .filter((t) => t.length > 1 && !STOP_WORDS.has(t));
}

function expandQueryTokens(tokens: string[]): string[] {
  const expanded = new Set<string>(tokens);
  for (const t of tokens) {
    const syns = SYNONYMS[t];
    if (syns) {
      for (const s of syns) expanded.add(s);
    }
  }
  return Array.from(expanded);
}

let cachedChunks: KnowledgeChunk[] | null = null;

export function loadKnowledgeChunks(forceReload = false): KnowledgeChunk[] {
  if (cachedChunks && !forceReload) return cachedChunks;
  const dir = CONFIG.KNOWLEDGE_DIR;
  if (!fs.existsSync(dir)) return [];

  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.md')).sort();
  const chunks: KnowledgeChunk[] = [];

  for (const file of files) {
    const fullPath = path.join(dir, file);
    const raw = fs.readFileSync(fullPath, 'utf-8');
    const lines = raw.split('\n');
    const titleLine = lines.find((l) => l.startsWith('# ')) || `# ${file}`;
    const title = titleLine.replace(/^#\s+/, '').trim();

    // Whole document chunk + per-bullet chunks for precise matching
    const fullBody = lines.filter((l) => !l.startsWith('# ')).join('\n').trim();
    chunks.push({
      source: file,
      title,
      text: fullBody,
      tokens: tokenize(`${title} ${file.replace(/_/g, ' ')} ${fullBody}`),
    });
  }

  cachedChunks = chunks;
  return chunks;
}

/**
 * BM25-style keyword retrieval over hospital knowledge markdown docs.
 */
export function searchKnowledge(query: string, topK = 3): {
  found: boolean;
  query: string;
  chunks: SearchResultChunk[];
} {
  const chunks = loadKnowledgeChunks();
  if (chunks.length === 0) {
    return { found: false, query, chunks: [] };
  }

  const rawTokens = tokenize(query);
  if (rawTokens.length === 0) {
    return { found: false, query, chunks: [] };
  }
  const queryTokens = expandQueryTokens(rawTokens);
  const rawSet = new Set(rawTokens);

  const N = chunks.length;
  const avgDocLen = chunks.reduce((acc, c) => acc + c.tokens.length, 0) / Math.max(1, N);
  const k1 = 1.5;
  const b = 0.75;

  // Document frequency per term
  const df = new Map<string, number>();
  for (const term of queryTokens) {
    let count = 0;
    for (const c of chunks) {
      if (c.tokens.includes(term)) count++;
    }
    df.set(term, count);
  }

  const scored: SearchResultChunk[] = [];

  for (const chunk of chunks) {
    const tf = new Map<string, number>();
    for (const t of chunk.tokens) {
      tf.set(t, (tf.get(t) || 0) + 1);
    }

    let score = 0;
    const dl = chunk.tokens.length;
    for (const term of queryTokens) {
      const freq = tf.get(term) || 0;
      if (freq === 0) continue;
      const docFreq = df.get(term) || 0;
      const idf = Math.log(1 + (N - docFreq + 0.5) / (docFreq + 0.5));
      const weight = rawSet.has(term) ? 1.5 : 0.7;
      const bm25 = idf * ((freq * (k1 + 1)) / (freq + k1 * (1 - b + (b * dl) / avgDocLen)));
      score += bm25 * weight;
    }

    if (score > 0.35) {
      scored.push({
        source: chunk.source,
        title: chunk.title,
        text: chunk.text,
        score: Number(score.toFixed(3)),
      });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  const top = scored.slice(0, topK);

  return {
    found: top.length > 0,
    query,
    chunks: top,
  };
}
