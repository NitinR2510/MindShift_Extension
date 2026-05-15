// MindShift - popup.js

function formatTime(ms) {
  if (!ms) return '0m 0s';
  const totalSeconds = Math.floor(ms / 1000);
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins}m ${secs}s`;
}

document.addEventListener('DOMContentLoaded', () => {
  const today = new Date().toDateString();
  const chips = document.querySelectorAll('.topic-chip');
  const goalInput = document.getElementById('goal-input');
  const saveBtn = document.getElementById('save-btn');
  const savedMsg = document.getElementById('saved-msg');

  // Load saved state
  chrome.storage.local.get(['timeRedirected', 'timeDate', 'selectedTopics', 'dailyGoal'], (data) => {
    // Stats
    const total = (data.timeDate === today) ? (data.timeRedirected || 0) : 0;
    document.getElementById('time-display').textContent = formatTime(total);

    // Topics
    const saved = data.selectedTopics || [];
    chips.forEach(chip => {
      if (saved.includes(chip.dataset.topic)) chip.classList.add('active');
    });

    // Goal
    if (data.dailyGoal) goalInput.value = data.dailyGoal;
  });

  // Toggle topic chips
  chips.forEach(chip => {
    chip.addEventListener('click', () => chip.classList.toggle('active'));
  });

  // Save
  saveBtn.addEventListener('click', () => {
    const selected = [...document.querySelectorAll('.topic-chip.active')]
      .map(c => c.dataset.topic);
    const goal = goalInput.value.trim();

    chrome.storage.local.set({ selectedTopics: selected, dailyGoal: goal }, () => {
      savedMsg.textContent = '✓ Saved!';
      setTimeout(() => { savedMsg.textContent = ''; }, 2000);
    });
  });
});
