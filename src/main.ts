import { analyze, type Analysis, type QuizQuestion } from './nlp'
import { SAMPLE_TEXT } from './sample'

const $ = <T extends HTMLElement>(sel: string) => {
  const el = document.querySelector<T>(sel)
  if (!el) throw new Error(`Missing element ${sel}`)
  return el
}

const inputText = $<HTMLTextAreaElement>('#input-text')
const inputStats = $('#input-stats')
const inputError = $('#input-error')
const results = $('#results')

let current: Analysis | null = null
let cardIndex = 0
let quizState: (number | null)[] = []

/* ---------------- input ---------------- */

function updateStats() {
  const words = inputText.value.trim() ? inputText.value.trim().split(/\s+/).length : 0
  inputStats.textContent = `${words} word${words === 1 ? '' : 's'}`
}
inputText.addEventListener('input', updateStats)

$('#btn-sample').addEventListener('click', () => {
  inputText.value = SAMPLE_TEXT
  updateStats()
  inputError.hidden = true
})

$('#btn-build').addEventListener('click', () => {
  const text = inputText.value.trim()
  const words = text ? text.split(/\s+/).length : 0
  if (words < 40) {
    inputError.textContent =
      'That text is a bit short to sprint with — paste at least ~40 words (a few paragraphs works best).'
    inputError.hidden = false
    return
  }
  inputError.hidden = true
  current = analyze(text)
  cardIndex = 0
  quizState = current.quiz.map(() => null)
  renderAll(current)
  results.hidden = false
  $('#plan-section').scrollIntoView({ behavior: 'smooth' })
})

/* ---------------- rendering ---------------- */

function renderAll(a: Analysis) {
  renderPlan(a)
  renderSummary(a)
  renderFlashcard(a)
  renderQuiz(a)
}

function renderPlan(a: Analysis) {
  const steps = [
    {
      minutes: 3,
      title: 'Skim the summary',
      detail: `Read the ${a.summary.length} key sentences below. This is the whole text, compressed — get the map before the territory.`,
    },
    {
      minutes: 5,
      title: 'Flip the flashcards',
      detail: `Go through all ${a.flashcards.length} key terms. Say each definition out loud before you flip the card.`,
    },
    {
      minutes: 5,
      title: 'Take the quiz',
      detail: `Answer ${a.quiz.length} fill-in-the-blank questions from the most important sentences of your text.`,
    },
    {
      minutes: 2,
      title: 'Review your misses',
      detail: 'Re-read the summary sentence behind every question you got wrong. That is exactly where your understanding is thin.',
    },
  ]
  const list = $('#plan-list')
  list.innerHTML = ''
  for (const step of steps) {
    const li = document.createElement('li')
    li.className = 'plan-step'
    li.innerHTML = `
      <label>
        <input type="checkbox" class="plan-check" />
        <span class="plan-min">${step.minutes} min</span>
        <span class="plan-text"><strong>${step.title}.</strong> ${step.detail}</span>
      </label>`
    list.appendChild(li)
  }
  const progress = $('#plan-progress')
  const updateProgress = () => {
    const boxes = [...document.querySelectorAll<HTMLInputElement>('.plan-check')]
    const done = boxes.filter((b) => b.checked).length
    progress.textContent =
      done === boxes.length
        ? '🏁 Sprint complete — nice work! Load a new text whenever you are ready for the next one.'
        : `${done} of ${boxes.length} steps done · total planned time: 15 minutes`
  }
  list.querySelectorAll('.plan-check').forEach((b) => b.addEventListener('change', updateProgress))
  updateProgress()
}

function renderSummary(a: Analysis) {
  const list = $('#summary-list')
  list.innerHTML = ''
  for (const s of a.summary) {
    const li = document.createElement('li')
    li.innerHTML = `
      <div class="summary-text">${escapeHtml(s.text)}</div>
      <div class="score-bar"><div class="score-fill" style="width:${Math.round(s.score * 100)}%"></div></div>`
    list.appendChild(li)
  }
  const row = $('#keyword-row')
  row.innerHTML = a.keywords
    .slice(0, 10)
    .map((k) => `<span class="chip">${escapeHtml(k.word)} · ${k.count}×</span>`)
    .join('')
}

function renderFlashcard(a: Analysis) {
  const card = $('#flashcard')
  card.classList.remove('flipped')
  const c = a.flashcards[cardIndex]
  if (!c) return
  $('#flashcard-term').textContent = c.term
  $('#flashcard-def').textContent = c.definition
  $('#card-counter').textContent = `Card ${cardIndex + 1} of ${a.flashcards.length}`
}

function flipCard() {
  $('#flashcard').classList.toggle('flipped')
}
$('#flashcard').addEventListener('click', flipCard)
$('#btn-card-flip').addEventListener('click', flipCard)
$('#btn-card-prev').addEventListener('click', () => {
  if (!current) return
  cardIndex = (cardIndex - 1 + current.flashcards.length) % current.flashcards.length
  renderFlashcard(current)
})
$('#btn-card-next').addEventListener('click', () => {
  if (!current) return
  cardIndex = (cardIndex + 1) % current.flashcards.length
  renderFlashcard(current)
})

function renderQuiz(a: Analysis) {
  const list = $('#quiz-list')
  list.innerHTML = ''
  a.quiz.forEach((q, qi) => {
    const block = document.createElement('div')
    block.className = 'quiz-q'
    const prompt = document.createElement('p')
    prompt.className = 'quiz-prompt'
    prompt.textContent = `${qi + 1}. ${q.blanked}`
    block.appendChild(prompt)
    const opts = document.createElement('div')
    opts.className = 'quiz-options'
    q.options.forEach((opt, oi) => {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'quiz-option'
      btn.textContent = opt
      btn.addEventListener('click', () => answer(qi, oi, q, opts))
      opts.appendChild(btn)
    })
    block.appendChild(opts)
    list.appendChild(block)
  })
  updateQuizScore(a)
}

function answer(qi: number, oi: number, q: QuizQuestion, container: HTMLElement) {
  if (!current || quizState[qi] !== null) return
  quizState[qi] = oi
  const buttons = [...container.querySelectorAll<HTMLButtonElement>('.quiz-option')]
  buttons.forEach((b, bi) => {
    b.disabled = true
    if (q.options[bi] === q.answer) b.classList.add('correct')
    else if (bi === oi) b.classList.add('wrong')
  })
  updateQuizScore(current)
}

function updateQuizScore(a: Analysis) {
  const answered = quizState.filter((s) => s !== null).length
  const correct = quizState.filter((s, i) => s !== null && a.quiz[i].options[s] === a.quiz[i].answer).length
  $('#quiz-score').textContent =
    answered === 0
      ? `Score: 0 / ${a.quiz.length}`
      : answered === a.quiz.length
        ? `Score: ${correct} / ${a.quiz.length} — quiz complete 🎉`
        : `Score: ${correct} / ${a.quiz.length} (${answered} answered)`
}

$('#btn-quiz-reset').addEventListener('click', () => {
  if (!current) return
  quizState = current.quiz.map(() => null)
  renderQuiz(current)
})

/* ---------------- timer ---------------- */

const SPRINT_SECONDS = 15 * 60
let secondsLeft = SPRINT_SECONDS
let timerId: number | null = null

function renderTimer() {
  const m = Math.floor(secondsLeft / 60)
  const s = secondsLeft % 60
  $('#timer-display').textContent = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

$('#btn-timer').addEventListener('click', () => {
  const btn = $('#btn-timer')
  if (timerId !== null) {
    window.clearInterval(timerId)
    timerId = null
    btn.textContent = 'Start timer'
    return
  }
  btn.textContent = 'Pause'
  timerId = window.setInterval(() => {
    secondsLeft = Math.max(0, secondsLeft - 1)
    renderTimer()
    if (secondsLeft === 0 && timerId !== null) {
      window.clearInterval(timerId)
      timerId = null
      btn.textContent = 'Start timer'
    }
  }, 1000)
})

$('#btn-timer-reset').addEventListener('click', () => {
  if (timerId !== null) {
    window.clearInterval(timerId)
    timerId = null
    $('#btn-timer').textContent = 'Start timer'
  }
  secondsLeft = SPRINT_SECONDS
  renderTimer()
})

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

updateStats()
renderTimer()
