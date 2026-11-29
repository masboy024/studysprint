# ⚡ StudySprint

**Turn any reading into a focused 15-minute study sprint.**

Students drown in long chapters and lecture notes, unsure what actually matters.
StudySprint fixes that in one click: paste any text — a textbook section, an article,
your lecture notes — and it instantly builds a complete study session:

1. **📋 Sprint plan** — a 15-minute, 4-step plan with a built-in countdown timer and progress checkboxes.
2. **📄 Key-sentences summary** — the most central sentences of your text, extracted and ranked.
3. **🃏 Flashcards** — key terms with definitions, pulled automatically from the text itself.
4. **❓ Cloze quiz** — fill-in-the-blank questions generated from the most important sentences, with instant feedback and a live score.

A built-in sample chapter (photosynthesis) is included, so you can try the whole flow
with a single click on **Load sample text**.

## The AI: 100% local, no API key, works offline

StudySprint's AI is classical, transparent NLP that runs **entirely in your browser**
(`src/nlp.ts`, zero dependencies, ~14 KB of JavaScript total). Nothing is uploaded,
tracked or stored — paste exam prep or personal notes safely.

- **TextRank summarisation.** Sentences become nodes in a graph, linked by shared
  vocabulary (classic TextRank overlap similarity). PageRank then finds the most
  central sentences — the ones the text keeps coming back to. The UI shows a
  centrality bar per sentence, so you can see *why* each was picked.
- **Term extraction.** Definition patterns (`X is …`, `X refers to …`) plus
  word- and phrase-frequency statistics (including bigrams like “carbon dioxide”)
  find the key concepts and turn them into flashcards.
- **Cloze generation.** The strongest key term is blanked out of the top-ranked
  sentences; distractors are sampled from the other key terms of the same text, so
  every option is plausible. Generation is deterministic — the same text always
  produces the same sprint.
- **Optional cloud path.** The architecture keeps the analysis behind one function
  (`analyze()`), so a cloud model could be plugged in later — but the core product
  never requires a key, an account, or a network connection.

This is responsible AI by design: private (on-device), inspectable (no black box),
and honest about its limits (it is an extractive study aid, not a tutor).

## Run it

```bash
npm install
npm run dev      # development server
npm run build    # production build into dist/
npm run preview  # serve the production build (port 4174)
```

The built app is a static site — host `dist/` anywhere (GitHub Pages, Netlify,
a school server). It also works fully offline once loaded.

## Project structure

```
src/
  nlp.ts     — the local NLP engine (TextRank, term extraction, cloze quiz)
  sample.ts  — built-in sample chapter
  main.ts    — UI logic (plan, flashcards, quiz, timer)
  style.css  — styling
index.html   — page shell
```

## Built for

SLAY HACKS 2026 (Devpost) — an original project by Masboy (masboy024).

## License

MIT — see [LICENSE](LICENSE).
