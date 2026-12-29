import { SENTENCE_BANK } from './sentences.js';
import { ROLEPLAY_CATEGORIES, ROLEPLAY_SCENARIOS } from './roleplay.js';
import {
  loadState,
  updateSettings,
  getEngineMode,
  getTodayStr,
  getDateStrOffset,
  getDisplayStreak,
  recordPracticeActivity,
  upsertErrorWords,
  toggleWordMastered,
  removeErrorWord,
  exportProgressJson,
  importProgressJson,
  resetProgress,
  saveState
} from './storage.js';
import { SupabaseSyncAdapter } from './supabaseSync.js';
import { AudioRecorder, blobToWav16k, TTSPlayer } from './audio.js';
import { assessPronunciationAzure } from './azure.js';
import { getCantoneseCoaching, analyzeFallbackWithGemini, roleplayTurn, generatePracticeSentences } from './gemini.js';

// ---------- Utilities ----------
function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getTier(score) {
  if (score >= 80) return 'green';
  if (score >= 60) return 'yellow';
  return 'red';
}

function getTierColor(score) {
  if (score >= 80) return '#34d399';
  if (score >= 60) return '#fbbf24';
  return '#fb7185';
}

function formatShortTime(iso) {
  if (!iso) return '';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  const hh = String(dt.getHours()).padStart(2, '0');
  const mi = String(dt.getMinutes()).padStart(2, '0');
  return `${mm}/${dd} ${hh}:${mi}`;
}

// ---------- State ----------
let state = loadState();
const supabase = new SupabaseSyncAdapter({
  url: state.settings.supabaseUrl,
  anonKey: state.settings.supabaseAnonKey
});
const tts = new TTSPlayer();
const practiceRecorder = new AudioRecorder();
const chatRecorder = new AudioRecorder();

let currentTab = 'practice';
let currentLevel = 'A1';
let currentIndex = 0;
let customSentence = null;
const aiGeneratedByLevel = { A1: [], A2: [], B1: [], B2: [], C1: [] };
let lastPlaybackUrl = null;
let lastAnalysis = null;
let lastAzureRetryContext = null;
let selectedWordIndex = null;
let speedOptions = [0.75, 0.92, 1.05];
let speedIdx = 1;

let activeCategory = 'europe';
let activeScenarioId = 'restaurant';
let isScenarioCompact = false;
let chatHistory = [];
let vocabFilter = 'active';
let deferredInstallPrompt = null;
let toastTimer = null;

// ---------- DOM Helpers ----------
const $ = (id) => document.getElementById(id);

function isGeminiEnabled() {
  return state.settings.geminiEnabled !== false;
}

function setGeminiEnabled(enabled, { silent = false } = {}) {
  const nextVal = Boolean(enabled);
  updateSettings(state, { geminiEnabled: nextVal });
  renderHeaderAndEngine();
  if (!silent) {
    showToast(
      nextVal
        ? '已開啟 Gemini AI 教練'
        : '已關閉 Gemini（純 Azure 模式）',
      2400
    );
  }
}

function showToast(msg, duration = 2600) {
  const el = $('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), duration);
}

function getCurrentSentences() {
  return [
    ...SENTENCE_BANK.filter((s) => s.level === currentLevel),
    ...(aiGeneratedByLevel[currentLevel] || [])
  ];
}

function getActiveSentenceObj() {
  if (customSentence) return customSentence;
  const list = getCurrentSentences();
  if (!list.length) return SENTENCE_BANK[0];
  currentIndex = ((currentIndex % list.length) + list.length) % list.length;
  return list[currentIndex];
}

function getActiveScenario() {
  return ROLEPLAY_SCENARIOS.find((s) => s.id === activeScenarioId) || ROLEPLAY_SCENARIOS[0];
}

// ---------- Navigation ----------
function switchTab(tab) {
  currentTab = tab;
  document.querySelectorAll('.tab-view').forEach((v) => v.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach((b) => b.classList.remove('active'));
  const view = $(`view-${tab}`);
  const navBtn = document.querySelector(`.nav-item[data-tab="${tab}"]`);
  if (view) view.classList.add('active');
  if (navBtn) navBtn.classList.add('active');
  if (tab === 'roleplay') {
    $('roleplayGeminiOffBanner')?.classList.toggle('hidden', isGeminiEnabled());
  }
  if (tab === 'progress') renderProgressTab();
  if (tab === 'settings') renderSettingsTab();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

// ---------- Header & Status ----------
function renderHeaderAndEngine() {
  const geminiOn = isGeminiEnabled();
  const mode = getEngineMode(state.settings);
  const labelMap = {
    dual: 'Azure + Gemini 雙引擎',
    'gemini-only': 'Gemini 單引擎降級模式',
    'azure-only': '僅 Azure（請補 Gemini Key）',
    'azure-pure': '純 Azure 模式（已關閉 Gemini）',
    'gemini-disabled': '已關閉 Gemini（免 VPN）',
    none: '示範模式・未設定 Key'
  };
  const headerLabel = $('headerEngineLabel');
  if (headerLabel) headerLabel.textContent = labelMap[mode] || labelMap.none;

  // Sync top-right header Gemini toggle pill
  const headerToggle = $('headerGeminiToggle');
  const headerToggleText = $('headerGeminiToggleText');
  if (headerToggle) {
    headerToggle.setAttribute('aria-checked', String(geminiOn));
    headerToggle.classList.toggle('is-on', geminiOn);
    headerToggle.classList.toggle('is-off', !geminiOn);
  }
  if (headerToggleText) {
    headerToggleText.textContent = geminiOn ? 'AI 開' : 'AI 關';
  }

  // Sync settings toggle checkbox
  const settingsToggle = $('settingsGeminiEnabledToggle');
  if (settingsToggle) {
    settingsToggle.checked = geminiOn;
  }

  // Sync Roleplay Gemini-off notice banner
  $('roleplayGeminiOffBanner')?.classList.toggle('hidden', geminiOn);

  const todayXp = state.progress.dailyXp[getTodayStr()] || 0;
  const streak = getDisplayStreak(state);
  $('headerStreakVal').textContent = String(streak);
  $('headerXpVal').textContent = String(todayXp);

  // Settings banner
  const dot = $('settingsEngineDot');
  const title = $('settingsEngineTitle');
  const desc = $('settingsEngineDesc');
  const supaTag = $('supabaseStatusTag');
  if (title && desc && dot) {
    dot.className = 'status-dot';
    if (mode === 'dual') {
      dot.classList.add('dot-green');
      title.textContent = 'Azure + Gemini 雙引擎已就緒';
      desc.textContent = '將先以 Microsoft Azure 進行逐個音標精準打分，再交由 Gemini 以地道廣東話分析舌位與口音盲點。';
    } else if (mode === 'azure-pure') {
      dot.classList.add('dot-yellow');
      title.textContent = '純 Azure 模式（已關閉 Gemini）';
      desc.textContent = '目前完全不會呼叫 Gemini API，免 VPN 亦可順暢使用 Azure 逐字紅／黃／綠燈評分。開啟 VPN 後打開開關即可恢復 AI 教練。';
    } else if (mode === 'gemini-disabled') {
      dot.classList.add('dot-gray');
      title.textContent = '已關閉 Gemini AI 教練';
      desc.textContent = '系統目前不會呼叫 Gemini API。填入 Azure Speech Key 即可免 VPN 進行純音標評分，或開啟 Gemini 開關恢復 AI 功能。';
    } else if (mode === 'gemini-only') {
      dot.classList.add('dot-yellow');
      title.textContent = 'Gemini 單引擎降級模式';
      desc.textContent = '未輸入 Azure Key，系統會自動單靠 Gemini 聆聽錄音並提供紅黃綠燈評分與廣東話糾音建議。';
    } else if (mode === 'azure-only') {
      dot.classList.add('dot-yellow');
      title.textContent = '僅設定 Azure Speech Key';
      desc.textContent = '已可進行音標評分，建議補上 Gemini API Key 以開啟廣東話糾音教練同 AI 情境對話。';
    } else {
      dot.classList.add('dot-gray');
      title.textContent = '尚未設定 API Key';
      desc.textContent = '填入 Gemini Key 即可啟用單引擎分析；再加入 Azure Speech Key 即可解鎖精準逐字音標雙引擎。也可先在首頁按「體驗示範分析」。';
    }
  }
  if (supaTag) {
    const ready = Boolean(state.settings.supabaseUrl?.trim() && state.settings.supabaseAnonKey?.trim());
    supaTag.textContent = ready ? '已設定接口' : 'LocalStorage';
    supaTag.className = `badge ${ready ? 'badge-accent' : 'badge-muted'}`;
  }
}

// ---------- Pronunciation Tab ----------
function renderSentenceCard() {
  const s = getActiveSentenceObj();
  const list = getCurrentSentences();
  const levelTag = $('sentenceLevelTag');
  if (customSentence) {
    levelTag.textContent = '自訂句子';
    levelTag.className = 'badge';
  } else if (s.isAi) {
    levelTag.textContent = `CEFR ${s.level} · AI 新句`;
    levelTag.className = 'badge badge-accent';
  } else {
    levelTag.textContent = `CEFR ${s.level}`;
    levelTag.className = 'badge';
  }
  $('sentenceFocusTag').textContent = s.focus ? `重點：${s.focus}` : '';
  $('sentenceCounter').textContent = customSentence ? 'Custom' : `${currentIndex + 1} / ${list.length}`;
  $('targetSentenceText').textContent = s.text;
  $('targetSentenceIpa').textContent = s.ipa || '';
  $('targetSentenceIpa').classList.toggle('hidden', !s.ipa);
  $('targetSentenceZh').textContent = s.zh || '';
  $('targetSentenceZh').classList.toggle('hidden', !s.zh);

  // Sync speed button text
  const rate = Number(state.settings.ttsRate) || 0.92;
  $('speedToggleBtn').textContent = `${rate.toFixed(2).replace(/0$/, '')}x`;
}

async function handleAiGenerateSentences() {
  if (!isGeminiEnabled()) {
    showToast('此功能需要 Gemini，請先連接 VPN 並開啟 Gemini 開關', 3200);
    return;
  }

  const btn = $('aiGenerateSentencesBtn');
  const label = $('aiGenerateBtnLabel');
  const hasGemini = Boolean(state.settings.geminiKey?.trim());

  if (!hasGemini) {
    customSentence = null;
    currentIndex += 5;
    renderSentenceCard();
    showToast('已換一批內建句子！到「設定」填入 Gemini Key 即可 AI 無限生成新句。', 3200);
    return;
  }

  btn.disabled = true;
  if (label) label.textContent = 'AI 生成中...';

  try {
    const existing = getCurrentSentences().map((s) => s.text);
    const newSentences = await generatePracticeSentences({
      apiKey: state.settings.geminiKey,
      model: state.settings.geminiModel,
      level: currentLevel,
      existingTexts: existing,
      onStatus: (msg) => {
        if (label) label.textContent = '重試／切換中...';
        showToast(msg, 2400);
      }
    });

    if (!aiGeneratedByLevel[currentLevel]) aiGeneratedByLevel[currentLevel] = [];
    const startIdx = getCurrentSentences().length;
    aiGeneratedByLevel[currentLevel].push(...newSentences);
    customSentence = null;
    currentIndex = startIdx;
    renderSentenceCard();
    showToast(`已用 Gemini 生成 5 句全新 ${currentLevel} 練習句！`, 2800);
  } catch (err) {
    console.error(err);
    showToast(err.message || 'AI 生成新句失敗，請稍後再試。', 3600);
  } finally {
    btn.disabled = false;
    if (label) label.textContent = '換一批／AI 生成';
  }
}

function updateWaveform(level) {
  const bars = document.querySelectorAll('#waveformBars span');
  const ring = $('micRing');
  if (ring) {
    ring.style.transform = `scale(${1 + level * 0.42})`;
  }
  bars.forEach((bar, i) => {
    const weight = 1 - Math.abs(i - 4) * 0.16;
    const h = Math.max(6, Math.round(6 + level * 18 * weight * (0.75 + Math.random() * 0.5)));
    bar.style.height = `${h}px`;
  });
}

function resetWaveform() {
  const barsWrap = $('waveformBars');
  barsWrap.classList.remove('active');
  barsWrap.querySelectorAll('span').forEach((b) => { b.style.height = '6px'; });
  $('micRing').style.transform = 'scale(1)';
}

async function togglePracticeRecord() {
  if (practiceRecorder.isRecording) {
    try {
      const { blob, durationMs } = await practiceRecorder.stop();
      resetWaveform();
      $('recordBtn').classList.remove('recording');
      $('micIcon').classList.remove('hidden');
      $('stopIcon').classList.add('hidden');
      $('recordStatusText').textContent = '錄音完成，正在處理音訊...';

      if (durationMs < 550 || blob.size < 800) {
        $('recordStatusText').textContent = '錄音太短，請再讀一次。';
        showToast('錄音時間太短，請至少講半秒以上。');
        return;
      }

      if (lastPlaybackUrl) URL.revokeObjectURL(lastPlaybackUrl);
      lastPlaybackUrl = URL.createObjectURL(blob);
      $('userAudioPlayer').src = lastPlaybackUrl;
      $('userPlaybackWrap').classList.remove('hidden');

      await runPronunciationPipeline(blob);
    } catch (err) {
      resetWaveform();
      $('recordBtn').classList.remove('recording');
      $('micIcon').classList.remove('hidden');
      $('stopIcon').classList.add('hidden');
      $('recordStatusText').textContent = '撳一下麥克風開始朗讀';
      showToast(err.message || '錄音失敗');
    }
    return;
  }

  // Start recording
  tts.stop();
  const mode = getEngineMode(state.settings);
  if (mode === 'none') {
    showToast('未設定 API Key，錄音後將先幫你重播，並可按「體驗示範分析」預覽報告。', 3200);
  }
  try {
    await practiceRecorder.start((level) => updateWaveform(level));
    $('waveformBars').classList.add('active');
    $('recordBtn').classList.add('recording');
    $('micIcon').classList.add('hidden');
    $('stopIcon').classList.remove('hidden');
    $('recordStatusText').textContent = '錄音中... 讀完再撳一次停止';
  } catch (err) {
    showToast(err.message || '無法開啟麥克風', 3600);
  }
}

async function runPronunciationPipeline(rawBlob) {
  const mode = getEngineMode(state.settings);
  const referenceText = getActiveSentenceObj().text;

  if (mode === 'gemini-disabled') {
    $('recordStatusText').textContent = '已關閉 Gemini（純 Azure 模式），填入 Azure Key 後即可評分。';
    showToast('目前已關閉 Gemini，請填入 Azure Key 或開啟右上角 Gemini 開關。', 3400);
    return;
  }

  if (mode === 'none') {
    $('recordStatusText').textContent = '已錄好音！填入 API Key 即可分析，或試下示範報告。';
    return;
  }

  $('analysisLoading').classList.remove('hidden');
  $('analysisResults').classList.add('hidden');
  lastAzureRetryContext = null;

  try {
    $('loadingTitle').textContent = '正在將錄音轉成 16kHz PCM WAV...';
    $('loadingSub').textContent = mode === 'azure-pure'
      ? '純 Azure 模式・準備上傳音標分析'
      : '確保 Azure Speech 同 Gemini 收到最清晰音質';
    const { wavBlob, base64 } = await blobToWav16k(rawBlob);

    let result;
    if (mode === 'dual') {
      $('loadingTitle').textContent = 'Azure 正在分析逐字音標...';
      $('loadingSub').textContent = `Region: ${state.settings.azureRegion}・IPA 音素級評分`;
      const azureRes = await assessPronunciationAzure({
        key: state.settings.azureKey,
        region: state.settings.azureRegion,
        wavBlob,
        referenceText
      });

      // Cache Azure result so user can retry Gemini coaching without re-recording
      lastAzureRetryContext = { wavBase64: base64, referenceText, azureResult: azureRes };

      $('loadingTitle').textContent = 'Gemini 廣東話教練正在撰寫建議...';
      $('loadingSub').textContent = '結合 Azure 錯音數據同你嘅實際發音';
      try {
        const coach = await getCantoneseCoaching({
          apiKey: state.settings.geminiKey,
          model: state.settings.geminiModel,
          wavBase64: base64,
          referenceText,
          azureResult: azureRes,
          onStatus: (msg) => {
            $('loadingSub').textContent = msg;
          }
        });
        result = { ...azureRes, coach: { ...coach, coachState: 'ok' } };
      } catch (coachErr) {
        console.warn('Gemini coaching unavailable after retries, showing Azure results:', coachErr);
        result = {
          ...azureRes,
          coach: {
            headline: 'AI 教練暫時繁忙',
            overallFeedback: 'Azure 逐字紅黃綠燈音標評分已先為你顯示。Gemini 目前高負載或連線逾時，可按下方按鈕重試廣東話建議。',
            wordTips: [],
            coachState: 'retry'
          }
        };
      }
    } else if (mode === 'azure-pure') {
      $('loadingTitle').textContent = 'Azure 正在分析逐字音標...';
      $('loadingSub').textContent = `純 Azure 模式（已關閉 Gemini）· Region: ${state.settings.azureRegion}`;
      const azureRes = await assessPronunciationAzure({
        key: state.settings.azureKey,
        region: state.settings.azureRegion,
        wavBlob,
        referenceText
      });
      lastAzureRetryContext = { wavBase64: base64, referenceText, azureResult: azureRes };
      result = {
        ...azureRes,
        engine: 'azure-pure',
        coach: {
          headline: '已關閉 Gemini（純 Azure 模式）',
          overallFeedback: '已關閉 Gemini（純 Azure 模式），開啟 VPN 後可打開右上角開關取得 AI 建議。',
          wordTips: [],
          coachState: 'disabled'
        }
      };
    } else if (mode === 'gemini-only') {
      $('loadingTitle').textContent = 'Gemini 單引擎降級分析中...';
      $('loadingSub').textContent = '未輸入 Azure Key，正由 Gemini 直接評估發音與廣東話建議';
      result = await analyzeFallbackWithGemini({
        apiKey: state.settings.geminiKey,
        model: state.settings.geminiModel,
        wavBase64: base64,
        referenceText,
        onStatus: (msg) => {
          $('loadingSub').textContent = msg;
        }
      });
    } else {
      // azure-only (Gemini enabled, no Gemini Key entered)
      $('loadingTitle').textContent = 'Azure 正在分析逐字音標...';
      $('loadingSub').textContent = '建議同時填入 Gemini Key 以開啟廣東話糾音教練';
      const azureRes = await assessPronunciationAzure({
        key: state.settings.azureKey,
        region: state.settings.azureRegion,
        wavBlob,
        referenceText
      });
      lastAzureRetryContext = { wavBase64: base64, referenceText, azureResult: azureRes };
      result = {
        ...azureRes,
        engine: 'azure-only',
        coach: {
          headline: '已完成 Azure 精準音標評分',
          overallFeedback: '逐字音標紅黃綠燈已計算好！如果想取得地道廣東話嘅舌位同嘴形指導，請到設定頁填入 Gemini API Key。',
          wordTips: [],
          practiceDrill: referenceText,
          coachState: 'no-key'
        }
      };
    }

    finalizeAnalysis(result, referenceText, false);
    $('recordStatusText').textContent = result.coach?.coachState === 'retry'
      ? 'Azure 評分完成！AI 教練繁忙中，可隨時點按重試。'
      : '分析完成！點擊任何單字可睇音標細節。';
  } catch (err) {
    console.error(err);
    $('recordStatusText').textContent = '分析失敗，請再試一次或檢查設定。';
    showToast(err.message || '發音分析發生錯誤', 4200);
  } finally {
    $('analysisLoading').classList.add('hidden');
  }
}

function finalizeAnalysis(result, referenceText, isDemo = false) {
  lastAnalysis = result;
  selectedWordIndex = null;

  // Build tips map for error word bank
  const tipsMap = {};
  for (const t of result.coach?.wordTips || []) {
    if (t.word) {
      tipsMap[t.word.toLowerCase().replace(/[^a-z0-9']/g, '')] = t.mouthTip || t.issue || '';
    }
  }

  const xpEarned = isDemo ? 15 : result.scores.overall >= 85 ? 35 : result.scores.overall >= 70 ? 25 : 20;
  recordPracticeActivity(state, {
    xp: xpEarned,
    type: isDemo ? 'demo' : 'pronunciation',
    label: referenceText.slice(0, 38) + (referenceText.length > 38 ? '…' : ''),
    score: result.scores.overall
  });
  upsertErrorWords(state, result.words || [], referenceText, tipsMap);
  renderHeaderAndEngine();

  renderAnalysisResults(result, xpEarned, isDemo);
  $('analysisResults').classList.remove('hidden');
  $('analysisResults').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function renderAnalysisResults(result, xpEarned, isDemo) {
  const badge = $('resultEngineBadge');
  if (isDemo) {
    badge.textContent = '示範分析（Azure + Gemini 效果預覽）';
    badge.className = 'badge badge-warn';
  } else if (result.engine === 'azure-pure') {
    badge.textContent = '純 Azure 模式（已關閉 Gemini）';
    badge.className = 'badge badge-warn';
  } else if (result.engine === 'azure+gemini') {
    badge.textContent = result.coach?.coachState === 'retry'
      ? 'Azure 評分完成（AI 繁忙中）'
      : 'Azure + Gemini 雙引擎';
    badge.className = result.coach?.coachState === 'retry'
      ? 'badge badge-warn'
      : 'badge badge-accent';
  } else if (result.engine === 'gemini-only') {
    badge.textContent = 'Gemini 單引擎降級模式';
    badge.className = 'badge badge-warn';
  } else {
    badge.textContent = 'Azure 音標引擎';
    badge.className = 'badge';
  }

  $('resultXpToast').textContent = `+${xpEarned} XP`;

  const { overall, accuracy, fluency, completeness, prosody } = result.scores;
  const circumference = 2 * Math.PI * 50; // 314.16
  const ring = $('overallRingCircle');
  ring.style.stroke = getTierColor(overall);
  ring.style.strokeDashoffset = String(circumference - (Math.max(0, Math.min(100, overall)) / 100) * circumference);

  $('scoreOverallVal').textContent = String(overall);
  $('scoreAccuracyVal').textContent = String(accuracy);
  $('scoreFluencyVal').textContent = String(fluency);
  $('scoreCompletenessVal').textContent = String(completeness);
  $('scoreProsodyVal').textContent = String(prosody);

  const setBar = (id, val) => {
    const el = $(id);
    if (!el) return;
    el.style.width = `${Math.max(0, Math.min(100, val))}%`;
    el.style.background = getTierColor(val);
  };
  setBar('barAccuracy', accuracy);
  setBar('barFluency', fluency);
  setBar('barCompleteness', completeness);
  setBar('barProsody', prosody);

  // Word chips
  const grid = $('wordChipsGrid');
  grid.innerHTML = '';
  (result.words || []).forEach((w, idx) => {
    const tier = getTier(w.score);
    const ipaText = w.phonemes?.length ? `/${w.phonemes.map((p) => p.ipa).join('')}/` : '';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `word-chip tier-${tier}`;
    btn.innerHTML = `
      <span class="word-chip-text">${escapeHtml(w.word)}</span>
      ${ipaText ? `<span class="word-chip-ipa">${escapeHtml(ipaText)}</span>` : ''}
      <span class="word-chip-score">${w.score} 分</span>
    `;
    btn.addEventListener('click', () => selectWordDetail(idx));
    grid.appendChild(btn);
  });

  // Auto-select the lowest scoring word under 80 for immediate insight
  const lowestIdx = (result.words || []).reduce((best, w, i, arr) => {
    if (w.score < (arr[best]?.score ?? 101)) return i;
    return best;
  }, 0);
  if (result.words?.length) {
    selectWordDetail(lowestIdx);
  } else {
    $('phonemeDetailBox').classList.add('hidden');
  }

  // Cantonese Coach Card
  renderCoachCard(result.coach || {});
}

function renderCoachCard(coach = {}) {
  const coachState = coach.coachState || 'ok';
  $('coachHeadline').textContent = coach.headline || '已完成分析';
  $('coachOverallText').textContent = coach.overallFeedback || '';

  const retryWrap = $('coachRetryWrap');
  const retryBtn = $('retryCoachBtn');
  if (retryWrap && retryBtn) {
    const showRetry = coachState === 'retry';
    retryWrap.classList.toggle('hidden', !showRetry);
    retryBtn.disabled = false;
    retryBtn.textContent = 'AI 教練繁忙中，點此重試';
  }

  const tipsWrap = $('coachTipsList');
  tipsWrap.innerHTML = '';
  const tips = coach.wordTips || [];
  if (tips.length) {
    tips.forEach((tip) => {
      const card = document.createElement('div');
      card.className = 'coach-tip-item';
      card.innerHTML = `
        <div class="coach-tip-word">
          <strong>${escapeHtml(tip.word)}</strong>
          <button class="mini-play-btn" type="button" data-speak="${escapeHtml(tip.word)}">聽讀音</button>
        </div>
        ${tip.issue ? `<p><span class="lbl">問題：</span>${escapeHtml(tip.issue)}</p>` : ''}
        ${tip.mouthTip ? `<p><span class="lbl">舌位嘴形：</span>${escapeHtml(tip.mouthTip)}</p>` : ''}
        ${tip.hkBlindSpot ? `<p><span class="lbl">港人盲點：</span>${escapeHtml(tip.hkBlindSpot)}</p>` : ''}
      `;
      card.querySelector('[data-speak]')?.addEventListener('click', () => {
        tts.speak(tip.word, { rate: 0.78 });
      });
      tipsWrap.appendChild(card);
    });
  } else if (coachState === 'retry' || coachState === 'disabled' || coachState === 'no-key') {
    // Keep the card clean without showing "great pronunciation" placeholder when coaching wasn't run
  } else {
    tipsWrap.innerHTML = '<div class="empty-state">今次發音好穩陣，暫時無明顯錯音盲點！繼續保持。</div>';
  }

  if (coach.practiceDrill) {
    $('coachDrillText').textContent = coach.practiceDrill;
    $('coachDrillBox').classList.remove('hidden');
  } else {
    $('coachDrillBox').classList.add('hidden');
  }
}

async function handleRetryCoach() {
  if (!isGeminiEnabled()) {
    showToast('此功能需要 Gemini，請先連接 VPN 並開啟 Gemini 開關', 3200);
    return;
  }
  if (!state.settings.geminiKey?.trim()) {
    showToast('尚未填入 Gemini API Key，請先到「設定」頁面填入。', 3200);
    return;
  }
  if (!lastAzureRetryContext) {
    showToast('暫無可重試嘅錄音數據，請重新朗讀一次。', 2800);
    return;
  }

  const retryBtn = $('retryCoachBtn');
  retryBtn.disabled = true;
  retryBtn.textContent = '正在連線 AI 教練...';

  try {
    const coach = await getCantoneseCoaching({
      apiKey: state.settings.geminiKey,
      model: state.settings.geminiModel,
      wavBase64: lastAzureRetryContext.wavBase64,
      referenceText: lastAzureRetryContext.referenceText,
      azureResult: lastAzureRetryContext.azureResult,
      onStatus: (msg) => {
        retryBtn.textContent = msg;
      }
    });

    const nextCoach = { ...coach, coachState: 'ok' };
    if (lastAnalysis) {
      lastAnalysis.coach = nextCoach;
    }

    const tipsMap = {};
    for (const t of nextCoach.wordTips || []) {
      if (t.word) {
        tipsMap[t.word.toLowerCase().replace(/[^a-z0-9']/g, '')] = t.mouthTip || t.issue || '';
      }
    }
    upsertErrorWords(state, lastAzureRetryContext.azureResult.words || [], lastAzureRetryContext.referenceText, tipsMap);

    const badge = $('resultEngineBadge');
    if (badge) {
      badge.textContent = 'Azure + Gemini 雙引擎';
      badge.className = 'badge badge-accent';
    }
    renderCoachCard(nextCoach);
    $('recordStatusText').textContent = '廣東話糾音建議已更新！';
    showToast('已成功取得廣東話糾音建議！', 2600);
  } catch (err) {
    console.warn('Retry coaching failed:', err);
    retryBtn.disabled = false;
    retryBtn.textContent = 'AI 教練繁忙中，點此重試';
    showToast(err.message || 'AI 教練仍然繁忙，請稍後再試。', 3600);
  }
}

function selectWordDetail(idx) {
  if (!lastAnalysis?.words?.[idx]) return;
  selectedWordIndex = idx;
  const word = lastAnalysis.words[idx];
  document.querySelectorAll('#wordChipsGrid .word-chip').forEach((el, i) => {
    el.classList.toggle('selected', i === idx);
  });

  const box = $('phonemeDetailBox');
  const phonemes = word.phonemes || [];
  const errLabel = word.errorType && word.errorType !== 'None' ? ` · ${escapeHtml(word.errorType)}` : '';
  box.innerHTML = `
    <div class="phoneme-detail-head">
      <strong>${escapeHtml(word.word)} <small style="color:var(--text-muted);font-weight:500;">${word.score} 分${errLabel}</small></strong>
      <button type="button" class="mini-play-btn" id="speakSelectedWordBtn">播放單字</button>
    </div>
    <div class="phoneme-row">
      ${phonemes.length
        ? phonemes
            .map((ph) => {
              const t = getTier(ph.score);
              const alt = ph.actualIpa ? ` → /${escapeHtml(ph.actualIpa)}/` : '';
              return `<span class="phoneme-pill tier-${t}"><span>/${escapeHtml(ph.ipa)}/${alt}</span><small>${ph.score}</small></span>`;
            })
            .join('')
        : '<span class="helper-text">無獨立音標明細</span>'}
    </div>
  `;
  box.classList.remove('hidden');
  box.querySelector('#speakSelectedWordBtn')?.addEventListener('click', () => {
    tts.speak(word.word, { rate: 0.78 });
  });
}

function runDemoAnalysis() {
  const s = getActiveSentenceObj();
  const demoResult = {
    engine: 'azure+gemini',
    recognizedText: s.text,
    scores: { overall: 74, accuracy: 72, fluency: 78, completeness: 96, prosody: 68 },
    words: [
      { word: 'I', score: 94, errorType: 'None', phonemes: [{ ipa: 'aɪ', score: 94 }] },
      {
        word: 'think',
        score: 52,
        errorType: 'Mispronunciation',
        phonemes: [
          { ipa: 'θ', score: 38, actualIpa: 's' },
          { ipa: 'ɪ', score: 74 },
          { ipa: 'ŋ', score: 86 },
          { ipa: 'k', score: 48 }
        ]
      },
      {
        word: 'this',
        score: 68,
        errorType: 'Mispronunciation',
        phonemes: [
          { ipa: 'ð', score: 56, actualIpa: 'd' },
          { ipa: 'ɪ', score: 78 },
          { ipa: 's', score: 82 }
        ]
      },
      {
        word: 'coffee',
        score: 88,
        errorType: 'None',
        phonemes: [
          { ipa: 'k', score: 90 },
          { ipa: 'ɒ', score: 84 },
          { ipa: 'f', score: 89 },
          { ipa: 'i', score: 90 }
        ]
      },
      {
        word: 'is',
        score: 91,
        errorType: 'None',
        phonemes: [
          { ipa: 'ɪ', score: 92 },
          { ipa: 'z', score: 89 }
        ]
      },
      {
        word: 'very',
        score: 58,
        errorType: 'Mispronunciation',
        phonemes: [
          { ipa: 'v', score: 42, actualIpa: 'w' },
          { ipa: 'ɛ', score: 79 },
          { ipa: 'r', score: 66 },
          { ipa: 'i', score: 84 }
        ]
      },
      {
        word: 'good.',
        score: 76,
        errorType: 'None',
        phonemes: [
          { ipa: 'ɡ', score: 88 },
          { ipa: 'ʊ', score: 74 },
          { ipa: 'd', score: 61 }
        ]
      }
    ],
    coach: {
      headline: '節奏幾順，但 /θ/ 同 /v/ 要執執！',
      overallFeedback:
        '你成句完整度好高（96分），讀得幾流暢，不過有幾個香港人最常見嘅「母音夠、子音鬆」情況：咬舌音 /θ/ 聽落似 /s/，而 very 個 /v/ 變咗 /w/。跟住下面三個嘴形貼士再試一次，保證即刻標準好多！',
      wordTips: [
        {
          word: 'think',
          issue: '起首 /θ/ 錯讀成 /s/（聽落似 sink），而且尾音 /k/ 漏讀咗。',
          mouthTip: '將舌尖輕輕伸出上下門牙之間（唔使咬死，掂到就夠），順勢吹氣唔震聲帶；最後喉嚨後位輕輕爆一下 /k/ 音。',
          hkBlindSpot: '廣東話無 /θ/ 咬舌音，亦習慣入聲尾音唔除阻，所以香港人特別易吞咗字尾 /k/。'
        },
        {
          word: 'very',
          issue: '/v/ 音雙唇嘟圓咗，聽落似「wery」。',
          mouthTip: '記得「上門牙輕貼下嘴唇」，先震動聲帶吐出摩擦氣流，千祈唔好用兩塊嘴唇夾埋。',
          hkBlindSpot: '粵語冇唇齒濁擦音 /v/，好多港人會自動用 /w/ 代替，可以對住鏡練 very vs wary。'
        },
        {
          word: 'this',
          issue: '濁音 /ð/ 偏向中文「d」音，略為硬身。',
          mouthTip: '同樣係舌尖掂上下門牙，但今次喉嚨要震動（好似蜜蜂「嗡嗡聲」），再順滑過渡去 /ɪs/。',
          hkBlindSpot: '香港人讀 this / that / the 時，容易太快收舌，變咗類似「dis / dat」。'
        }
      ],
      practiceDrill: 'think / sink · very / wary · this / dis（慢速對比各讀 3 次）'
    }
  };
  finalizeAnalysis(demoResult, s.text, true);
  $('recordStatusText').textContent = '示範分析已顯示！試下撳唔同顏色單字睇音標。';
}

// ---------- Roleplay Tab ----------
function setScenarioCompact(compact) {
  isScenarioCompact = Boolean(compact);
  $('roleplayPickerWrap')?.classList.toggle('hidden', isScenarioCompact);
  $('roleplayCompactBar')?.classList.toggle('hidden', !isScenarioCompact);
  $('chatPanel')?.classList.toggle('compact-mode', isScenarioCompact);
  if (isScenarioCompact) {
    renderCompactScenarioPills();
  }
}

function renderCompactScenarioPills() {
  const wrap = $('compactScenarioPills');
  if (!wrap) return;
  wrap.innerHTML = '';
  ROLEPLAY_SCENARIOS.forEach((sc) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `compact-pill ${sc.id === activeScenarioId ? 'active' : ''}`;
    btn.textContent = sc.title;
    btn.addEventListener('click', () => {
      activeScenarioId = sc.id;
      activeCategory = sc.category;
      document.querySelectorAll('#roleplayCategories .level-pill').forEach((b) => {
        b.classList.toggle('active', b.dataset.cat === activeCategory);
      });
      renderScenarioList();
      renderCompactScenarioPills();
      initScenarioChat();
      setScenarioCompact(true);
    });
    wrap.appendChild(btn);
  });
  wrap.querySelector('.compact-pill.active')?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
}

function renderScenarioList() {
  const wrap = $('scenarioList');
  const filtered = ROLEPLAY_SCENARIOS.filter((s) => s.category === activeCategory);
  if (!filtered.some((s) => s.id === activeScenarioId)) {
    activeScenarioId = filtered[0]?.id || ROLEPLAY_SCENARIOS[0].id;
  }
  wrap.innerHTML = '';
  filtered.forEach((sc) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `scenario-card ${sc.id === activeScenarioId ? 'active' : ''}`;
    btn.innerHTML = `<strong>${escapeHtml(sc.title)}</strong><span>${escapeHtml(sc.subtitle)}</span>`;
    btn.addEventListener('click', () => {
      activeScenarioId = sc.id;
      renderScenarioList();
      initScenarioChat();
      setScenarioCompact(true);
    });
    wrap.appendChild(btn);
  });
}

function initScenarioChat() {
  const sc = getActiveScenario();
  $('activeScenarioTitle').textContent = sc.title;
  $('activeScenarioSub').textContent = sc.subtitle;
  chatHistory = [
    {
      role: 'ai',
      text: sc.openingEn,
      zh: sc.openingZh
    }
  ];
  renderChatMessages();
  renderStarters(sc.starters || []);
}

function renderStarters(starters) {
  const row = $('chatStarters');
  row.innerHTML = '';
  starters.forEach((txt) => {
    const item = document.createElement('div');
    item.className = 'starter-item';

    const textBtn = document.createElement('button');
    textBtn.type = 'button';
    textBtn.className = 'starter-text-btn';
    textBtn.textContent = txt;
    textBtn.addEventListener('click', () => {
      row.querySelectorAll('.starter-item').forEach((el) => el.classList.remove('selected'));
      item.classList.add('selected');
      $('chatTextInput').value = txt;
      $('chatTextInput').focus();
    });

    const speakBtn = document.createElement('button');
    speakBtn.type = 'button';
    speakBtn.className = 'starter-speak-btn';
    speakBtn.setAttribute('aria-label', '試聽建議回覆');
    speakBtn.setAttribute('title', '試聽呢句發音');
    speakBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>';
    speakBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      tts.speak(txt, { rate: Number(state.settings.ttsRate) || 0.92 });
    });

    item.appendChild(textBtn);
    item.appendChild(speakBtn);
    row.appendChild(item);
  });
}

function renderChatMessages() {
  const container = $('chatMessages');
  container.innerHTML = '';
  chatHistory.forEach((msg) => {
    const bubble = document.createElement('div');
    bubble.className = `chat-bubble ${msg.role}`;
    if (msg.role === 'ai') {
      bubble.innerHTML = `
        <div>${escapeHtml(msg.text)}</div>
        ${msg.zh ? `<p class="chat-zh">${escapeHtml(msg.zh)}</p>` : ''}
        <div class="chat-bubble-actions">
          <button type="button" class="mini-play-btn">播放語音</button>
        </div>
      `;
      bubble.querySelector('.mini-play-btn')?.addEventListener('click', () => {
        tts.speak(msg.text, { rate: Number(state.settings.ttsRate) || 0.92 });
      });
      container.appendChild(bubble);
    } else {
      bubble.textContent = msg.text;
      container.appendChild(bubble);
      if (msg.betterExpression?.nativeVersion) {
        const box = document.createElement('div');
        box.className = 'better-box';
        box.innerHTML = `
          <span class="better-box-label">更道地說法建議</span>
          <div class="better-native">${escapeHtml(msg.betterExpression.nativeVersion)}</div>
          <p class="better-explain">${escapeHtml(msg.betterExpression.explanationZh || '')}</p>
        `;
        container.appendChild(box);
      }
    }
  });
  container.scrollTop = container.scrollHeight;
}

function setChatNote(text) {
  const note = $('chatStatusNote');
  if (!text) {
    note.classList.add('hidden');
    note.textContent = '';
  } else {
    note.textContent = text;
    note.classList.remove('hidden');
  }
}

async function submitRoleplayTurn({ text = '', audioBlob = null }) {
  if (!isGeminiEnabled()) {
    showToast('此功能需要 Gemini，請先連接 VPN 並開啟 Gemini 開關', 3200);
    return;
  }

  setScenarioCompact(true);
  const sc = getActiveScenario();
  const hasGemini = Boolean(state.settings.geminiKey?.trim());
  if (!hasGemini) {
    showToast('AI 情境對話需要 Gemini API Key，請先到「設定」頁填入。', 3400);
    // Provide helpful local demo reply when user sends text without key
    if (text) {
      chatHistory.push({
        role: 'user',
        text,
        betterExpression: {
          nativeVersion: `I'd love to check — ${text.charAt(0).toLowerCase() + text.slice(1)}`,
          explanationZh: '（預覽提示）填入 Gemini Key 後，AI 會為你嘅真實對答提供度身訂造嘅道地改寫與翻譯。'
        }
      });
      chatHistory.push({
        role: 'ai',
        text: "Of course! I'd be happy to help with that. (Preview reply — add your Gemini API Key in Settings for live AI conversation.)",
        zh: '當然無問題！好樂意幫到你。（預覽回覆：請到「設定」頁填入 Gemini Key 以開啟即時對話。）'
      });
      renderChatMessages();
    }
    return;
  }

  $('chatSendBtn').disabled = true;
  $('chatMicBtn').disabled = true;
  setChatNote(audioBlob ? '正在辨識語音並生成 AI 回覆...' : 'AI 正在思考回覆...');

  try {
    let wavBase64 = null;
    if (audioBlob) {
      const converted = await blobToWav16k(audioBlob);
      wavBase64 = converted.base64;
    }

    const reply = await roleplayTurn({
      apiKey: state.settings.geminiKey,
      model: state.settings.geminiModel,
      scenario: sc,
      history: chatHistory,
      userAudioBase64: wavBase64,
      userText: text,
      onStatus: (msg) => setChatNote(msg)
    });

    chatHistory.push({
      role: 'user',
      text: reply.userTranscript,
      betterExpression: reply.betterExpression
    });
    chatHistory.push({
      role: 'ai',
      text: reply.aiReply,
      zh: reply.zhTranslation
    });

    recordPracticeActivity(state, {
      xp: 15,
      type: 'roleplay',
      label: `對話：${sc.title}`,
      score: null
    });
    renderHeaderAndEngine();
    renderChatMessages();

    if (state.settings.autoPlayReply) {
      tts.speak(reply.aiReply, { rate: Number(state.settings.ttsRate) || 0.92 });
    }
  } catch (err) {
    showToast(err.message || '對話請求失敗', 3800);
  } finally {
    $('chatSendBtn').disabled = false;
    $('chatMicBtn').disabled = false;
    setChatNote('');
  }
}

async function toggleChatMic() {
  if (!chatRecorder.isRecording && !isGeminiEnabled()) {
    showToast('此功能需要 Gemini，請先連接 VPN 並開啟 Gemini 開關', 3200);
    return;
  }
  if (chatRecorder.isRecording) {
    try {
      const { blob, durationMs } = await chatRecorder.stop();
      $('chatMicBtn').classList.remove('recording');
      $('chatMicIcon').classList.remove('hidden');
      $('chatStopIcon').classList.add('hidden');
      if (durationMs < 500) {
        showToast('語音太短，請再講一次。');
        return;
      }
      await submitRoleplayTurn({ audioBlob: blob });
    } catch (err) {
      $('chatMicBtn').classList.remove('recording');
      $('chatMicIcon').classList.remove('hidden');
      $('chatStopIcon').classList.add('hidden');
      showToast(err.message || '錄音失敗');
    }
    return;
  }

  tts.stop();
  try {
    await chatRecorder.start();
    $('chatMicBtn').classList.add('recording');
    $('chatMicIcon').classList.add('hidden');
    $('chatStopIcon').classList.remove('hidden');
    setChatNote('錄音中... 講完再撳一下發送');
  } catch (err) {
    showToast(err.message || '無法開啟麥克風', 3600);
  }
}

// ---------- Progress & Error Bank Tab ----------
function renderProgressTab() {
  const p = state.progress;
  const today = getTodayStr();
  const todayXp = p.dailyXp[today] || 0;
  const goal = p.dailyGoal || 100;
  const pct = Math.min(100, Math.round((todayXp / goal) * 100));

  $('progStreakVal').innerHTML = `${getDisplayStreak(state)} <span>日</span>`;
  $('progTotalXpVal').textContent = String(p.totalXp || 0);
  $('progCountVal').textContent = String(p.practiceCount || 0);
  $('progDailyGoalText').textContent = `${todayXp} / ${goal} XP`;
  $('progDailyGoalBar').style.width = `${pct}%`;

  // 7-day check-in strip
  const strip = $('weekCheckinStrip');
  const dayNames = ['日', '一', '二', '三', '四', '五', '六'];
  const activeSet = new Set(p.activeDates || []);
  strip.innerHTML = '';
  for (let offset = -6; offset <= 0; offset += 1) {
    const dStr = getDateStrOffset(offset);
    const dt = new Date(`${dStr}T00:00:00`);
    const isDone = activeSet.has(dStr);
    const isToday = offset === 0;
    const cell = document.createElement('div');
    cell.className = `day-cell ${isDone ? 'done' : ''} ${isToday ? 'today' : ''}`;
    cell.innerHTML = `
      <span>${isToday ? '今日' : '週' + dayNames[dt.getDay()]}</span>
      <span class="day-dot">${isDone ? '✓' : ''}</span>
    `;
    strip.appendChild(cell);
  }

  // Error Word Bank
  const bankWrap = $('errorBankList');
  const filteredWords = (state.errorBank || []).filter((w) =>
    vocabFilter === 'mastered' ? w.mastered : !w.mastered
  );
  bankWrap.innerHTML = '';
  if (!filteredWords.length) {
    bankWrap.innerHTML = `<div class="empty-state">${
      vocabFilter === 'mastered' ? '暫時仲未有已掌握嘅錯題生字。' : '好叻！目前冇待加強嘅錯題生字。完成發音練習後低於 80 分嘅字會自動收錄喺呢度。'
    }</div>`;
  } else {
    filteredWords.forEach((item) => {
      const tier = getTier(item.score);
      const card = document.createElement('div');
      card.className = 'vocab-item';
      card.innerHTML = `
        <div class="vocab-top">
          <div class="vocab-word-wrap">
            <strong>${escapeHtml(item.word)}</strong>
            ${item.ipa ? `<span class="vocab-ipa">${escapeHtml(item.ipa)}</span>` : ''}
          </div>
          <span class="leg leg-${tier}">${item.score} 分</span>
        </div>
        ${item.tip ? `<p class="vocab-tip">${escapeHtml(item.tip)}</p>` : ''}
        <div class="vocab-actions">
          <button type="button" class="btn btn-secondary btn-sm" data-action="practice">立即重練</button>
          <button type="button" class="btn btn-ghost btn-sm" data-action="listen">聽發音</button>
          <button type="button" class="btn btn-ghost btn-sm" data-action="toggle">${item.mastered ? '放回加強' : '標記掌握'}</button>
          <button type="button" class="btn btn-danger-ghost btn-sm" data-action="delete">刪除</button>
        </div>
      `;
      card.querySelector('[data-action="practice"]').addEventListener('click', () => {
        customSentence = {
          id: 'vocab-practice',
          level: '自訂',
          text: item.sentence || item.word,
          ipa: item.ipa || '',
          zh: `生字重練：${item.word}`,
          focus: item.word
        };
        renderSentenceCard();
        switchTab('practice');
        showToast(`已載入「${item.word}」到發音練習`);
      });
      card.querySelector('[data-action="listen"]').addEventListener('click', () => {
        tts.speak(item.word, { rate: 0.78 });
      });
      card.querySelector('[data-action="toggle"]').addEventListener('click', () => {
        toggleWordMastered(state, item.word);
        renderProgressTab();
      });
      card.querySelector('[data-action="delete"]').addEventListener('click', () => {
        removeErrorWord(state, item.word);
        renderProgressTab();
      });
      bankWrap.appendChild(card);
    });
  }

  // Recent sessions
  const sessWrap = $('recentSessionsList');
  const sessions = p.sessions || [];
  sessWrap.innerHTML = '';
  if (!sessions.length) {
    sessWrap.innerHTML = '<div class="empty-state">尚未有練習紀錄，立即去讀第一句賺 XP 啦！</div>';
  } else {
    sessions.slice(0, 10).forEach((s) => {
      const row = document.createElement('div');
      row.className = 'session-item';
      const typeLabel = s.type === 'roleplay' ? '情境對話' : s.type === 'demo' ? '示範分析' : '發音練習';
      row.innerHTML = `
        <div class="session-info">
          <strong>${escapeHtml(s.label || typeLabel)}</strong>
          <span>${typeLabel} · ${formatShortTime(s.at)}</span>
        </div>
        <span class="session-score">${s.score !== null && s.score !== undefined ? `${s.score} 分 · ` : ''}+${s.xp} XP</span>
      `;
      sessWrap.appendChild(row);
    });
  }
}

// ---------- Settings Tab ----------
function renderSettingsTab() {
  const s = state.settings;
  $('settingsGeminiEnabledToggle').checked = isGeminiEnabled();
  $('geminiKeyInput').value = s.geminiKey || '';
  const modelSelect = $('geminiModelInput');
  modelSelect.value = s.geminiModel || 'gemini-3.5-flash-lite';
  if (!modelSelect.value) {
    modelSelect.value = 'gemini-3.5-flash-lite';
  }
  $('azureKeyInput').value = s.azureKey || '';
  $('azureRegionInput').value = s.azureRegion || 'eastasia';
  $('ttsRateInput').value = String(s.ttsRate || 0.92);
  $('ttsRateVal').textContent = `${Number(s.ttsRate || 0.92).toFixed(2)}x`;
  $('autoPlayReplyToggle').checked = Boolean(s.autoPlayReply);
  $('supabaseUrlInput').value = s.supabaseUrl || '';
  $('supabaseKeyInput').value = s.supabaseAnonKey || '';
  renderHeaderAndEngine();
}

function handleSaveSettings() {
  updateSettings(state, {
    geminiEnabled: $('settingsGeminiEnabledToggle').checked,
    geminiKey: $('geminiKeyInput').value.trim(),
    geminiModel: $('geminiModelInput').value,
    azureKey: $('azureKeyInput').value.trim(),
    azureRegion: $('azureRegionInput').value,
    ttsRate: Number($('ttsRateInput').value) || 0.92,
    autoPlayReply: $('autoPlayReplyToggle').checked,
    supabaseUrl: $('supabaseUrlInput').value.trim(),
    supabaseAnonKey: $('supabaseKeyInput').value.trim()
  });
  supabase.configure({
    url: state.settings.supabaseUrl,
    anonKey: state.settings.supabaseAnonKey
  });
  renderHeaderAndEngine();
  renderSentenceCard();
  showToast('設定已儲存到本地 LocalStorage！');
}

// ---------- Event Binding ----------
function bindEvents() {
  // Bottom nav
  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });
  $('headerGeminiToggle').addEventListener('click', () => {
    setGeminiEnabled(!isGeminiEnabled());
  });
  $('settingsGeminiEnabledToggle').addEventListener('change', (e) => {
    setGeminiEnabled(e.target.checked);
  });
  $('retryCoachBtn').addEventListener('click', handleRetryCoach);
  $('headerStreakBtn').addEventListener('click', () => switchTab('progress'));
  $('headerXpBtn').addEventListener('click', () => switchTab('progress'));
  $('goSettingsQuickBtn').addEventListener('click', () => switchTab('settings'));

  // CEFR levels
  document.querySelectorAll('#view-practice .level-pill[data-level]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#view-practice .level-pill').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      currentLevel = btn.dataset.level;
      currentIndex = 0;
      customSentence = null;
      $('customSentencePanel').classList.add('hidden');
      renderSentenceCard();
    });
  });

  // Custom sentence drawer
  $('toggleCustomBtn').addEventListener('click', () => {
    $('customSentencePanel').classList.toggle('hidden');
    if (!$('customSentencePanel').classList.contains('hidden')) {
      $('customSentenceInput').focus();
    }
  });
  $('cancelCustomBtn').addEventListener('click', () => {
    $('customSentencePanel').classList.add('hidden');
  });
  $('applyCustomBtn').addEventListener('click', () => {
    const val = $('customSentenceInput').value.trim();
    if (!val) {
      showToast('請先輸入英文句子');
      return;
    }
    customSentence = {
      id: 'custom',
      level: '自訂',
      text: val,
      ipa: '',
      zh: '自訂練習句子',
      focus: '自選內容'
    };
    document.querySelectorAll('#view-practice .level-pill').forEach((b) => b.classList.remove('active'));
    $('toggleCustomBtn').classList.add('active');
    $('customSentencePanel').classList.add('hidden');
    renderSentenceCard();
    showToast('已套用自訂句子');
  });

  // Sentence controls
  $('prevSentenceBtn').addEventListener('click', () => {
    customSentence = null;
    currentIndex -= 1;
    renderSentenceCard();
  });
  $('nextSentenceBtn').addEventListener('click', () => {
    customSentence = null;
    currentIndex += 1;
    renderSentenceCard();
  });
  $('aiGenerateSentencesBtn').addEventListener('click', handleAiGenerateSentences);
  $('playTtsBtn').addEventListener('click', () => {
    const s = getActiveSentenceObj();
    tts.speak(s.text, { rate: Number(state.settings.ttsRate) || 0.92 });
  });
  $('speedToggleBtn').addEventListener('click', () => {
    speedIdx = (speedIdx + 1) % speedOptions.length;
    const rate = speedOptions[speedIdx];
    updateSettings(state, { ttsRate: rate });
    renderSentenceCard();
    showToast(`播放語速已切換至 ${rate}x`);
  });

  // Recorder & demo
  $('recordBtn').addEventListener('click', togglePracticeRecord);
  $('demoAnalyzeBtn').addEventListener('click', runDemoAnalysis);

  // Roleplay
  document.querySelectorAll('#roleplayCategories .level-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#roleplayCategories .level-pill').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      activeCategory = btn.dataset.cat;
      renderScenarioList();
      initScenarioChat();
    });
  });
  $('expandScenariosBtn').addEventListener('click', () => {
    setScenarioCompact(false);
  });
  $('resetChatBtn').addEventListener('click', () => {
    initScenarioChat();
    showToast('已重新開始對話');
  });
  $('chatSendBtn').addEventListener('click', () => {
    const input = $('chatTextInput');
    const txt = input.value.trim();
    if (!txt) return;
    input.value = '';
    submitRoleplayTurn({ text: txt });
  });
  $('chatTextInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      $('chatSendBtn').click();
    }
  });
  $('chatMicBtn').addEventListener('click', toggleChatMic);

  // Progress filter chips
  document.querySelectorAll('.filter-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      document.querySelectorAll('.filter-chip').forEach((c) => c.classList.remove('active'));
      chip.classList.add('active');
      vocabFilter = chip.dataset.filter;
      renderProgressTab();
    });
  });

  // Settings
  $('ttsRateInput').addEventListener('input', (e) => {
    $('ttsRateVal').textContent = `${Number(e.target.value).toFixed(2)}x`;
  });
  $('saveApiSettingsBtn').addEventListener('click', handleSaveSettings);

  $('syncSupabaseBtn').addEventListener('click', async () => {
    handleSaveSettings();
    try {
      const res = await supabase.sync(state);
      if (res.status === 'pulled') {
        saveState(state);
        renderHeaderAndEngine();
      }
      showToast(res.message, 3200);
    } catch (err) {
      showToast(err.message || 'Supabase 同步失敗', 3600);
    }
  });

  $('exportJsonBtn').addEventListener('click', () => {
    const json = exportProgressJson(state);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `myspeak-ai-backup-${getTodayStr()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('已匯出學習進度備份');
  });

  $('importJsonInput').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      importProgressJson(state, text);
      renderHeaderAndEngine();
      renderProgressTab();
      showToast('已成功匯入備份進度');
    } catch (err) {
      showToast(`匯入失敗：${err.message}`);
    } finally {
      e.target.value = '';
    }
  });

  $('resetProgressBtn').addEventListener('click', () => {
    if (!confirm('確定要清除所有 XP、打卡紀錄與錯題生字庫嗎？（API Key 會保留）')) return;
    resetProgress(state);
    renderHeaderAndEngine();
    renderProgressTab();
    showToast('已重設學習進度');
  });

  // PWA Install Prompt (Android Chrome)
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    $('pwaInstallBtn').classList.remove('hidden');
  });
  $('pwaInstallBtn').addEventListener('click', async () => {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    const choice = await deferredInstallPrompt.userChoice;
    if (choice?.outcome === 'accepted') {
      showToast('多謝安裝 MySpeak AI！');
    }
    deferredInstallPrompt = null;
    $('pwaInstallBtn').classList.add('hidden');
  });
}

// ---------- Service Worker ----------
function registerServiceWorker() {
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker
        .register('./sw.js')
        .catch((err) => console.warn('Service Worker registration failed:', err));
    });
  }
}

// ---------- Init ----------
function init() {
  renderHeaderAndEngine();
  renderSentenceCard();
  renderScenarioList();
  initScenarioChat();
  renderSettingsTab();
  bindEvents();
  registerServiceWorker();

  // Deep link from PWA manifest shortcuts
  const hash = window.location.hash.replace('#', '');
  if (['practice', 'roleplay', 'progress', 'settings'].includes(hash)) {
    switchTab(hash);
  }
}

init();
