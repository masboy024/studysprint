/**
 * StudySprint local NLP engine.
 *
 * Everything in this file runs 100% in the browser: no network calls, no API
 * keys, no model downloads. The "AI" is classical, transparent NLP:
 *
 *  - Extractive summarisation with a TextRank-style graph algorithm
 *    (sentences are nodes, word-overlap similarity is the edge weight,
 *    PageRank finds the most central sentences).
 *  - Key-term extraction from word statistics plus definition patterns
 *    ("X is …", "X refers to …") to build flashcards.
 *  - Cloze (fill-in-the-blank) quiz generation: the most important sentences
 *    lose their most important keyword, and distractors are sampled from the
 *    other key terms of the same text.
 *
 * Because the algorithms are deterministic and inspectable, the app can show
 * the user *why* a sentence or term was picked — no black box.
 */

export interface SummarySentence {
  text: string
  index: number
  /** TextRank score, normalised so the best sentence is 1. */
  score: number
}

export interface Keyword {
  word: string
  count: number
}

export interface Flashcard {
  term: string
  definition: string
}

export interface QuizQuestion {
  /** Sentence with the answer replaced by "_____". */
  blanked: string
  answer: string
  options: string[]
}

export interface Analysis {
  summary: SummarySentence[]
  keywords: Keyword[]
  flashcards: Flashcard[]
  quiz: QuizQuestion[]
  stats: {
    words: number
    sentences: number
    readingMinutes: number
  }
}

const STOPWORDS = new Set(
  (
    'a an the and or but if while with without within of at by for in into on to from up down out over under ' +
    'again further then once here there when where why how all any both each few more most other some such no nor ' +
    'not only own same so than too very can will just is are was were be been being have has had having do does did ' +
    'doing would should could ought i you he she it we they them his her its our their this that these those am as ' +
    'also one two first second new many much may might must shall per via etc among between through during before ' +
    'after above below because until against about off who whom which what whose'
  ).split(' '),
)

/** Split raw text into clean sentences. */
export function splitSentences(text: string): string[] {
  const clean = text.replace(/\s+/g, ' ').trim()
  if (!clean) return []
  const parts = clean.match(/[^.!?]+[.!?]+["')\]]*|\S[^.!?]*$/g) ?? [clean]
  return parts.map((s) => s.trim()).filter((s) => s.length > 1)
}

/** Lowercase word tokens of a string (letters, digits, hyphens, apostrophes). */
export function tokenize(text: string): string[] {
  return (text.toLowerCase().match(/[a-z0-9][a-z0-9'’-]*/g) ?? []).map((w) =>
    w.replace(/['’]s$/, '').replace(/^[-']+|[-']+$/g, ''),
  )
}

/** Content words only (no stopwords, minimum length 3). */
function contentWords(text: string): string[] {
  return tokenize(text).filter((w) => w.length >= 3 && !STOPWORDS.has(w))
}

/** Word-frequency map over the whole document. */
function wordFrequencies(sentences: string[]): Map<string, number> {
  const freq = new Map<string, number>()
  for (const s of sentences) {
    for (const w of contentWords(s)) freq.set(w, (freq.get(w) ?? 0) + 1)
  }
  return freq
}

/**
 * Frequencies of adjacent content-word bigrams ("carbon dioxide",
 * "calvin cycle"). Multi-word terms read far better as single keywords,
 * flashcards and quiz answers than their split halves do.
 */
function phraseFrequencies(sentences: string[]): Map<string, number> {
  const freq = new Map<string, number>()
  for (const s of sentences) {
    const toks = tokenize(s)
    for (let i = 0; i + 1 < toks.length; i++) {
      const a = toks[i]
      const b = toks[i + 1]
      if (a.length >= 3 && b.length >= 3 && !STOPWORDS.has(a) && !STOPWORDS.has(b)) {
        const phrase = `${a} ${b}`
        freq.set(phrase, (freq.get(phrase) ?? 0) + 1)
      }
    }
  }
  return freq
}

/** True when `term` (word or phrase) occurs in the sentence as a whole unit. */
function sentenceHasTerm(sentence: string, term: string): boolean {
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`\\b${escaped}\\b`, 'i').test(sentence)
}

/** TextRank similarity between two sentences (classic overlap formula). */
function similarity(a: string[], b: string[]): number {
  if (a.length === 0 || b.length === 0) return 0
  const setB = new Set(b)
  let common = 0
  for (const w of new Set(a)) if (setB.has(w)) common++
  const denom = Math.log(a.length + 1) + Math.log(b.length + 1)
  return denom === 0 ? 0 : common / denom
}

/** PageRank over the sentence-similarity graph. Returns one score per sentence. */
function textRank(sentences: string[]): number[] {
  const n = sentences.length
  if (n === 0) return []
  if (n === 1) return [1]
  const words = sentences.map(contentWords)
  const weights: number[][] = Array.from({ length: n }, () => new Array(n).fill(0))
  const outSum = new Array(n).fill(0)
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      if (i === j) continue
      const w = similarity(words[i], words[j])
      weights[i][j] = w
      outSum[i] += w
    }
  }
  const damping = 0.85
  let scores = new Array(n).fill(1 / n)
  for (let iter = 0; iter < 40; iter++) {
    const next = new Array(n).fill((1 - damping) / n)
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        if (i === j || outSum[j] === 0) continue
        next[i] += damping * (weights[j][i] / outSum[j]) * scores[j]
      }
    }
    scores = next
  }
  return scores
}

/** Deterministic PRNG (mulberry32) so the same text always yields the same quiz. */
function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function shuffle<T>(arr: T[], rand: () => number): T[] {
  const out = [...arr]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

const BAD_TERM_START = new Set([
  'it', 'this', 'that', 'there', 'he', 'she', 'they', 'we', 'i', 'you', 'one',
  'in', 'on', 'at', 'for', 'with', 'as', 'by', 'from', 'when', 'while', 'if',
  'but', 'and', 'the', 'a', 'an', 'however', 'therefore', 'thus', 'so',
])

/**
 * Extract flashcards: explicit definition patterns first ("Photosynthesis is
 * the process…"), then the most frequent key terms backed by their best
 * sentence.
 */
function extractFlashcards(
  sentences: string[],
  keywords: Keyword[],
  rankedIdx: number[],
): Flashcard[] {
  const cards: Flashcard[] = []
  const seen = new Set<string>()

  const defPatterns: RegExp[] = [
    /^(.{2,60}?)\s+(?:is|are)\s+(?:a\s+|an\s+|the\s+)?(.{12,220})$/,
    /^(.{2,60}?)\s+(?:refers to|means|describes)\s+(.{12,220})$/,
  ]

  for (const s of sentences) {
    if (cards.length >= 8) break
    for (const re of defPatterns) {
      const m = s.match(re)
      if (!m) continue
      let term = m[1].trim().replace(/^(the|a|an)\s+/i, '')
      term = term.replace(/[,;:]+$/, '')
      const firstWord = (tokenize(term)[0] ?? '').toLowerCase()
      if (
        term.split(/\s+/).length > 5 ||
        term.length < 3 ||
        BAD_TERM_START.has(firstWord) ||
        // Generic subjects ("The second stage is the Calvin cycle…") name a
        // position in the text, not a concept — skip them as card terms.
        /^(first|second|third|next|final|last|main|other)\s+(stage|step|part|phase|section)$/i.test(term) ||
        contentWords(term).length === 0
      ) {
        continue
      }
      const key = term.toLowerCase()
      if (seen.has(key)) continue
      seen.add(key)
      const definition = m[2].trim().replace(/[.!?]+$/, '')
      cards.push({
        term: term.charAt(0).toUpperCase() + term.slice(1),
        definition: definition.charAt(0).toUpperCase() + definition.slice(1) + '.',
      })
      break
    }
  }

  // Fallback / fill-up: frequent key terms + their most central sentence.
  if (cards.length < 8) {
    const sentenceOf = (word: string): string | null => {
      for (const idx of rankedIdx) {
        if (sentenceHasTerm(sentences[idx], word)) return sentences[idx]
      }
      return null
    }
    for (const kw of keywords) {
      if (cards.length >= 8) break
      if (seen.has(kw.word)) continue
      const s = sentenceOf(kw.word)
      if (!s) continue
      seen.add(kw.word)
      cards.push({
        term: kw.word.charAt(0).toUpperCase() + kw.word.slice(1),
        definition: s,
      })
    }
  }
  return cards
}

/**
 * Build cloze questions: take top-ranked sentences that contain a strong
 * keyword, blank the keyword, and sample distractors from the other key
 * terms of the same text (preferring similar-length words).
 */
function buildQuiz(
  sentences: string[],
  keywords: Keyword[],
  rankedIdx: number[],
  rand: () => number,
): QuizQuestion[] {
  const strong = keywords.filter((k) => k.word.length >= 5)
  const pool = strong.length >= 4 ? strong : keywords.filter((k) => k.word.length >= 4)
  const questions: QuizQuestion[] = []
  const usedAnswers = new Set<string>()

  for (const idx of rankedIdx) {
    if (questions.length >= 5) break
    const sentence = sentences[idx]
    // Prefer multi-word key phrases as answers — they test real concepts.
    const candidates = pool
      .filter((k) => sentenceHasTerm(sentence, k.word) && !usedAnswers.has(k.word))
      .sort(
        (a, b) =>
          Number(b.word.includes(' ')) - Number(a.word.includes(' ')) || b.count - a.count,
      )
    if (candidates.length === 0) continue
    const answer = candidates[0].word

    const blanked = sentence.replace(
      new RegExp(`\\b${answer.replace(/[.*+?^${'{}'}()|[\\]\\\\]/g, '\\$&')}\\b`, 'i'),
      '_____',
    )
    if (blanked === sentence) continue

    const distractors = shuffle(
      pool.filter((k) => k.word !== answer),
      rand,
    )
      .sort((a, b) => Math.abs(a.word.length - answer.length) - Math.abs(b.word.length - answer.length))
      .slice(0, 3)
      .map((k) => k.word)
    if (distractors.length < 3) continue

    usedAnswers.add(answer)
    questions.push({ blanked, answer, options: shuffle([answer, ...distractors], rand) })
  }
  return questions
}

/** Run the full local analysis pipeline over a text. */
export function analyze(rawText: string): Analysis {
  const sentences = splitSentences(rawText)
  const words = tokenize(rawText)
  const freq = wordFrequencies(sentences)

  // Merge unigrams with frequent bigrams ("carbon dioxide" beats "carbon"
  // and "dioxide" as separate fragments). Unigram counts are reduced by the
  // occurrences already explained by a selected phrase.
  const phrases: Keyword[] = [...phraseFrequencies(sentences).entries()]
    .map(([word, count]) => ({ word, count }))
    .filter((p) => p.count >= 2)
    .sort((a, b) => b.count - a.count)
    .slice(0, 6)
  const unigrams: Keyword[] = [...freq.entries()]
    .map(([word, count]) => {
      let adjusted = count
      for (const p of phrases) if (p.word.split(' ').includes(word)) adjusted -= p.count
      return { word, count: adjusted }
    })
    .filter((k) => k.count >= 2 || sentences.length <= 3)
  const keywords: Keyword[] = [...phrases, ...unigrams]
    .sort((a, b) => b.count - a.count || b.word.length - a.word.length)
    .slice(0, 14)

  const scores = textRank(sentences)
  const maxScore = Math.max(...scores, 0.0001)
  const rankedIdx = sentences
    .map((_, i) => i)
    .sort((a, b) => scores[b] - scores[a])

  const summaryCount = Math.max(2, Math.min(6, Math.round(sentences.length / 3)))
  const summary: SummarySentence[] = rankedIdx
    .slice(0, summaryCount)
    .map((i) => ({ text: sentences[i], index: i, score: scores[i] / maxScore }))
    .sort((a, b) => a.index - b.index)

  const flashcards = extractFlashcards(sentences, keywords, rankedIdx)
  const rand = rng(words.length * 31 + sentences.length * 7 + 13)
  const quiz = buildQuiz(sentences, keywords, rankedIdx, rand)

  return {
    summary,
    keywords,
    flashcards,
    quiz,
    stats: {
      words: words.length,
      sentences: sentences.length,
      readingMinutes: Math.max(1, Math.round(words.length / 200)),
    },
  }
}
