const STORAGE_KEY = 'myspeak_ai_state_v1';

export function getTodayStr() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getDateStrOffset(offsetDays) {
  const dt = new Date();
  dt.setDate(dt.getDate() + offsetDays);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function createDefaultState() {
  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    settings: {
      geminiEnabled: true,
      geminiKey: '',
      geminiModel: 'gemini-3.5-flash-lite',
      azureKey: '',
      azureRegion: 'eastasia',
      ttsRate: 0.92,
      ttsVoice: '',
      autoPlayReply: true,
      supabaseUrl: '',
      supabaseAnonKey: ''
    },
    progress: {
      totalXp: 0,
      dailyXp: {},
      dailyGoal: 100,
      streak: 0,
      longestStreak: 0,
      lastActiveDate: '',
      activeDates: [],
      practiceCount: 0,
      sessions: []
    },
    errorBank: []
  };
}

function deepMergeState(raw) {
  const base = createDefaultState();
  if (!raw || typeof raw !== 'object') return base;
  const settings = { ...base.settings, ...(raw.settings || {}) };
  if (typeof settings.geminiEnabled !== 'boolean') {
    settings.geminiEnabled = true;
  }
  if (!settings.geminiModel || settings.geminiModel === 'gemini-2.5-flash') {
    settings.geminiModel = 'gemini-3.5-flash-lite';
  }
  return {
    version: 1,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : base.updatedAt,
    settings,
    progress: {
      ...base.progress,
      ...(raw.progress || {}),
      dailyXp: { ...(raw.progress?.dailyXp || {}) },
      activeDates: Array.isArray(raw.progress?.activeDates) ? raw.progress.activeDates : [],
      sessions: Array.isArray(raw.progress?.sessions) ? raw.progress.sessions.slice(0, 50) : []
    },
    errorBank: Array.isArray(raw.errorBank) ? raw.errorBank : []
  };
}

export function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultState();
    const parsed = JSON.parse(raw);
    const merged = deepMergeState(parsed);
    if (parsed?.settings?.geminiModel === 'gemini-2.5-flash') {
      saveState(merged);
    }
    return merged;
  } catch (err) {
    console.warn('Failed to load state from LocalStorage:', err);
    return createDefaultState();
  }
}

export function saveState(state) {
  state.updatedAt = new Date().toISOString();
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (err) {
    console.warn('Failed to save state to LocalStorage:', err);
  }
  return state;
}

export function updateSettings(state, partialSettings) {
  state.settings = { ...state.settings, ...partialSettings };
  return saveState(state);
}

export function getEngineMode(settings) {
  const enabled = settings.geminiEnabled !== false;
  const hasGemini = Boolean(settings.geminiKey?.trim());
  const hasAzure = Boolean(settings.azureKey?.trim() && settings.azureRegion?.trim());
  if (!enabled) {
    return hasAzure ? 'azure-pure' : 'gemini-disabled';
  }
  if (hasAzure && hasGemini) return 'dual';
  if (hasGemini) return 'gemini-only';
  if (hasAzure) return 'azure-only';
  return 'none';
}

function computeStreak(activeDates) {
  if (!activeDates.length) return 0;
  const set = new Set(activeDates);
  const today = getTodayStr();
  const yesterday = getDateStrOffset(-1);

  let cursor = set.has(today) ? 0 : set.has(yesterday) ? -1 : null;
  if (cursor === null) return 0;

  let count = 0;
  while (set.has(getDateStrOffset(cursor))) {
    count += 1;
    cursor -= 1;
  }
  return count;
}

export function recordPracticeActivity(state, { xp = 20, type = 'pronunciation', label = '', score = null }) {
  const today = getTodayStr();
  const p = state.progress;

  p.totalXp = (p.totalXp || 0) + xp;
  p.dailyXp[today] = (p.dailyXp[today] || 0) + xp;
  p.practiceCount = (p.practiceCount || 0) + 1;
  p.lastActiveDate = today;

  if (!p.activeDates.includes(today)) {
    p.activeDates.push(today);
    if (p.activeDates.length > 365) {
      p.activeDates = p.activeDates.slice(-365);
    }
  }

  p.streak = computeStreak(p.activeDates);
  if (p.streak > (p.longestStreak || 0)) {
    p.longestStreak = p.streak;
  }

  p.sessions.unshift({
    id: `s-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    type,
    label,
    score,
    xp,
    at: new Date().toISOString()
  });
  p.sessions = p.sessions.slice(0, 40);

  return saveState(state);
}

export function getDisplayStreak(state) {
  return computeStreak(state.progress.activeDates || []);
}

export function upsertErrorWords(state, words, sentence, tipsMap = {}) {
  const now = new Date().toISOString();
  const bank = state.errorBank;

  for (const w of words) {
    if (!w || !w.word) continue;
    const cleanWord = w.word.replace(/^[^a-zA-Z0-9']+|[^a-zA-Z0-9']+$/g, '');
    if (!cleanWord) continue;
    const score = Math.round(Number(w.score ?? 100));
    const lower = cleanWord.toLowerCase();
    const existing = bank.find((item) => item.word.toLowerCase() === lower);

    // If word scored < 80, add or update in error bank
    if (score < 80) {
      const ipa = w.phonemes && w.phonemes.length
        ? `/${w.phonemes.map((ph) => ph.ipa).join('')}/`
        : (existing?.ipa || '');
      const weak = (w.phonemes || []).filter((ph) => ph.score < 80).map((ph) => `/${ph.ipa}/`).join(' ');
      const tip = tipsMap[lower] || (weak ? `重點音標：${weak}（上次得分 ${score}）` : `發音得分 ${score}，建議慢速跟讀。`);

      if (existing) {
        existing.score = score;
        existing.count = (existing.count || 1) + 1;
        existing.ipa = ipa || existing.ipa;
        existing.tip = tip || existing.tip;
        existing.sentence = sentence || existing.sentence;
        existing.mastered = false;
        existing.updatedAt = now;
      } else {
        bank.unshift({
          word: cleanWord,
          ipa,
          score,
          count: 1,
          tip,
          sentence: sentence || '',
          mastered: false,
          updatedAt: now
        });
      }
    } else if (existing && !existing.mastered && score >= 88) {
      // Reward high score on a previously missed word by updating score
      existing.score = score;
      existing.updatedAt = now;
    }
  }

  state.errorBank = bank.slice(0, 120);
  return saveState(state);
}

export function toggleWordMastered(state, word) {
  const lower = word.toLowerCase();
  const item = state.errorBank.find((w) => w.word.toLowerCase() === lower);
  if (item) {
    item.mastered = !item.mastered;
    item.updatedAt = new Date().toISOString();
    saveState(state);
  }
  return state;
}

export function removeErrorWord(state, word) {
  const lower = word.toLowerCase();
  state.errorBank = state.errorBank.filter((w) => w.word.toLowerCase() !== lower);
  return saveState(state);
}

export function exportProgressJson(state) {
  const payload = {
    app: 'MySpeak AI',
    exportedAt: new Date().toISOString(),
    progress: state.progress,
    errorBank: state.errorBank
  };
  return JSON.stringify(payload, null, 2);
}

export function importProgressJson(state, jsonText) {
  const parsed = JSON.parse(jsonText);
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('JSON 格式無效');
  }
  const merged = deepMergeState({
    ...state,
    progress: parsed.progress || state.progress,
    errorBank: parsed.errorBank || state.errorBank,
    updatedAt: new Date().toISOString()
  });
  Object.assign(state, merged);
  return saveState(state);
}

export function resetProgress(state) {
  const fresh = createDefaultState();
  state.progress = fresh.progress;
  state.errorBank = fresh.errorBank;
  return saveState(state);
}
