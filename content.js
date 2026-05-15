// MindShift - content.js
// Watches for mindless scrolling and injects a live question from real APIs

const SCROLL_DISTANCE_THRESHOLD = 1500;
const MIN_TIME_ON_PAGE = 20000;
const TIME_THRESHOLD = 60000;
const SNOOZE_DURATION = 5 * 60 * 1000;

let totalScrollDistance = 0;
let cardShown = false;
let snoozedUntil = 0;
let startTime = Date.now();
let timeRedirected = 0;

// -------------------------------------------------------------------
// API FETCHERS
// -------------------------------------------------------------------

function decodeHTML(str) {
  const txt = document.createElement('textarea');
  txt.innerHTML = str;
  return txt.value;
}

async function fetchFromOpenTDB(categoryId, label) {
  const url = `https://opentdb.com/api.php?amount=1&category=${categoryId}&type=multiple&encode=url3986`;
  const res = await fetch(url);
  const data = await res.json();
  if (!data.results || data.results.length === 0) throw new Error('No results');
  const q = data.results[0];
  const correct = decodeURIComponent(q.correct_answer);
  const incorrect = q.incorrect_answers.map(a => decodeURIComponent(a));
  const options = [...incorrect, correct].sort(() => Math.random() - 0.5);
  return {
    type: 'mcq',
    topic: label,
    question: decodeURIComponent(q.question),
    answer: correct,
    options,
    difficulty: q.difficulty,
  };
}

async function fetchFromTriviaAPI(category, label) {
  const url = `https://the-trivia-api.com/v2/questions?categories=${category}&limit=1`;
  const res = await fetch(url);
  const data = await res.json();
  if (!data || data.length === 0) throw new Error('No results');
  const q = data[0];
  const options = [...q.incorrectAnswers, q.correctAnswer].sort(() => Math.random() - 0.5);
  return {
    type: 'mcq',
    topic: label,
    question: q.question.text,
    answer: q.correctAnswer,
    options,
    difficulty: q.difficulty,
  };
}

function getGoalCard(goalText) {
  return {
    type: 'goal',
    topic: 'Daily Goal',
    question: goalText || "What's one thing you want to focus on today?",
    answer: null,
  };
}

const TOPIC_FETCHERS = {
  history:     () => fetchFromOpenTDB(23, 'History'),
  science:     () => fetchFromOpenTDB(17, 'Science'),
  geography:   () => fetchFromTriviaAPI('geography', 'Geography'),
  general:     () => fetchFromOpenTDB(9,  'General Knowledge'),
  computers:   () => fetchFromOpenTDB(18, 'Computers'),
  mathematics: () => fetchFromOpenTDB(19, 'Mathematics'),
  books:       () => fetchFromOpenTDB(10, 'Books'),
  film:        () => fetchFromOpenTDB(11, 'Film'),
  music:       () => fetchFromOpenTDB(12, 'Music'),
  sports:      () => fetchFromOpenTDB(21, 'Sports'),
  // Coding topics via the-trivia-api tags
  python:      () => fetchFromTriviaAPI('science', 'Python / Coding'),
  javascript:  () => fetchFromTriviaAPI('science', 'JavaScript / Coding'),
};

async function fetchCard(topics, goalText) {
  const pool = [...topics];
  if (goalText && goalText.trim()) pool.push('__goal__');
  if (pool.length === 0) return fetchFromOpenTDB(9, 'General Knowledge');

  const chosen = pool[Math.floor(Math.random() * pool.length)];
  if (chosen === '__goal__') return getGoalCard(goalText);

  const fetcher = TOPIC_FETCHERS[chosen];
  if (!fetcher) return fetchFromOpenTDB(9, 'General Knowledge');

  try {
    return await fetcher();
  } catch (e) {
    return fetchFromOpenTDB(9, 'General Knowledge');
  }
}

// -------------------------------------------------------------------
// CARD UI
// -------------------------------------------------------------------

function buildCardHTML(card) {
  if (card.type === 'goal') {
    return `
      <div class="ms-card-type">🎯 Daily Goal</div>
      <div class="ms-card-question">${card.question}</div>
      <div class="ms-card-answer" style="display:block">Take 10 seconds to think before you scroll. 💪</div>
    `;
  }

  const optionsHTML = (card.options || []).map((opt, i) => `
    <button class="ms-option" data-answer="${encodeURIComponent(opt)}" data-correct="${encodeURIComponent(card.answer)}">
      <span class="ms-option-letter">${['A','B','C','D'][i]}</span>
      <span class="ms-option-text">${opt}</span>
    </button>`).join('');

  const diffBadge = card.difficulty
    ? `<span class="ms-difficulty ms-diff-${card.difficulty}">${card.difficulty}</span>`
    : '';

  return `
    <div class="ms-card-type">🧠 ${card.topic} ${diffBadge}</div>
    <div class="ms-card-question">${card.question}</div>
    <div class="ms-options">${optionsHTML}</div>
    <div class="ms-card-answer" id="ms-answer" style="display:none">✅ Correct answer: <strong>${card.answer}</strong></div>
  `;
}

function attachCardEvents(overlay, cardStartTime) {
  // MCQ option clicks
  overlay.querySelectorAll('.ms-option').forEach(btn => {
    btn.addEventListener('click', () => {
      const chosen = decodeURIComponent(btn.dataset.answer);
      const correct = decodeURIComponent(btn.dataset.correct);
      overlay.querySelectorAll('.ms-option').forEach(b => {
        b.classList.add(decodeURIComponent(b.dataset.answer) === correct ? 'ms-correct' : 'ms-wrong');
        b.disabled = true;
      });
      if (chosen !== correct) {
        const ans = overlay.querySelector('#ms-answer');
        if (ans) ans.style.display = 'block';
      }
    });
  });

  const nextBtn = overlay.querySelector('#ms-next-btn');
  if (nextBtn) {
    nextBtn.addEventListener('click', () => {
      timeRedirected += Date.now() - cardStartTime;
      saveTimeRedirected();
      removeCard();
      totalScrollDistance = 0;
      setTimeout(() => showCard(), 150);
    });
  }

  overlay.querySelector('#ms-snooze-btn')?.addEventListener('click', () => {
    timeRedirected += Date.now() - cardStartTime;
    saveTimeRedirected();
    snoozedUntil = Date.now() + SNOOZE_DURATION;
    removeCard();
    totalScrollDistance = 0;
  });

  overlay.querySelector('#ms-dismiss-btn')?.addEventListener('click', () => {
    timeRedirected += Date.now() - cardStartTime;
    saveTimeRedirected();
    removeCard();
    totalScrollDistance = 0;
  });
}

async function showCard() {
  if (cardShown) return;
  if (Date.now() < snoozedUntil) return;
  cardShown = true;

  const cardStartTime = Date.now();

  // Show loading state first
  document.body.classList.add('ms-blurred');
  const overlay = document.createElement('div');
  overlay.id = 'ms-overlay';
  overlay.innerHTML = `
    <div id="ms-card">
      <div id="ms-header">
        <span id="ms-logo">⚡ MindShift</span>
        <span id="ms-tagline">You've been scrolling for a bit...</span>
      </div>
      <div id="ms-card-body">
        <div class="ms-loading">
          <div class="ms-spinner"></div>
          <span>Fetching a question...</span>
        </div>
      </div>
      <div id="ms-actions">
        <button class="ms-btn ms-btn-snooze" id="ms-snooze-btn">Snooze 5 min</button>
        <button class="ms-btn ms-btn-dismiss" id="ms-dismiss-btn">Back to Feed</button>
      </div>
      <div id="ms-stats">⏱ Time redirected today: <span id="ms-time-count">${formatTime(timeRedirected)}</span></div>
    </div>
  `;
  document.body.appendChild(overlay);

  // Wire snooze/dismiss even during loading
  overlay.querySelector('#ms-snooze-btn').addEventListener('click', () => {
    snoozedUntil = Date.now() + SNOOZE_DURATION;
    removeCard(); totalScrollDistance = 0;
  });
  overlay.querySelector('#ms-dismiss-btn').addEventListener('click', () => {
    removeCard(); totalScrollDistance = 0;
  });

  // Fetch question
  chrome.storage.local.get(['selectedTopics', 'dailyGoal'], async (data) => {
    const topics = data.selectedTopics || [];
    const goal = data.dailyGoal || '';
    let card;
    try {
      card = await fetchCard(topics, goal);
    } catch (e) {
      card = { type: 'goal', topic: 'Tip', question: "Couldn't load a question — check your connection.", answer: null };
    }

    if (!document.getElementById('ms-overlay')) return; // dismissed during load

    const body = overlay.querySelector('#ms-card-body');
    body.innerHTML = buildCardHTML(card);

    // Inject Next Card button
    const actions = overlay.querySelector('#ms-actions');
    const nextBtn = document.createElement('button');
    nextBtn.className = 'ms-btn ms-btn-next';
    nextBtn.id = 'ms-next-btn';
    nextBtn.textContent = 'Next Card →';
    actions.insertBefore(nextBtn, actions.firstChild);

    attachCardEvents(overlay, cardStartTime);
  });
}

function removeCard() {
  const overlay = document.getElementById('ms-overlay');
  if (overlay) {
    overlay.classList.add('ms-fadeout');
    setTimeout(() => overlay.remove(), 400);
  }
  document.body.classList.remove('ms-blurred');
  cardShown = false;
}

function formatTime(ms) {
  const totalSeconds = Math.floor(ms / 1000);
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins}m ${secs}s`;
}

function saveTimeRedirected() {
  const today = new Date().toDateString();
  chrome.storage.local.get(['timeRedirected', 'timeDate'], (data) => {
    let total = (data.timeDate === today) ? (data.timeRedirected || 0) : 0;
    total += timeRedirected;
    timeRedirected = 0;
    chrome.storage.local.set({ timeRedirected: total, timeDate: today });
  });
}

// -------------------------------------------------------------------
// SCROLL TRIGGER
// -------------------------------------------------------------------
let lastScrollY = window.scrollY;

window.addEventListener('scroll', () => {
  const currentScrollY = window.scrollY;
  totalScrollDistance += Math.abs(currentScrollY - lastScrollY);
  lastScrollY = currentScrollY;

  if (
    totalScrollDistance >= SCROLL_DISTANCE_THRESHOLD &&
    (Date.now() - startTime) >= MIN_TIME_ON_PAGE &&
    !cardShown &&
    Date.now() > snoozedUntil
  ) {
    showCard();
  }
}, { passive: true });

setTimeout(() => {
  if (!cardShown && Date.now() > snoozedUntil) showCard();
}, TIME_THRESHOLD);
