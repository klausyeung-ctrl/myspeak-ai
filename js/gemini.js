function stripCodeFences(text) {
  return String(text || '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
}

function parseJsonSafe(rawText) {
  const cleaned = stripCodeFences(rawText);
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start >= 0 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1));
    }
    throw new Error('Gemini 回傳格式無法解析，請再試一次。');
  }
}

const GEMINI_FALLBACK_MODELS = [
  'gemini-2.5-flash-lite',
  'gemini-2.0-flash-lite',
  'gemini-2.0-flash'
];
const MAX_RETRIES_PER_MODEL = 2;
const RETRY_DELAY_MS = 2000;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function buildModelChain(model) {
  const requestedModel = (model || '').trim();
  const primary = (!requestedModel || requestedModel === 'gemini-2.5-flash')
    ? 'gemini-3.5-flash-lite'
    : requestedModel;
  const seen = new Set();
  const chain = [];
  for (const m of [primary, ...GEMINI_FALLBACK_MODELS]) {
    if (m && !seen.has(m)) {
      seen.add(m);
      chain.push(m);
    }
  }
  return chain;
}

async function callGeminiJson({ apiKey, model = 'gemini-3.5-flash-lite', parts, temperature = 0.45, onStatus }) {
  const cleanKey = (apiKey || '').trim();
  if (!cleanKey) {
    throw new Error('尚未輸入 Gemini API Key，請先到「設定」頁面填入。');
  }

  const modelChain = buildModelChain(model);
  let lastError = null;

  for (let mIdx = 0; mIdx < modelChain.length; mIdx += 1) {
    const activeModel = modelChain[mIdx];
    const nextModel = modelChain[mIdx + 1] || null;
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(activeModel)}:generateContent?key=${encodeURIComponent(cleanKey)}`;

    for (let attempt = 0; attempt <= MAX_RETRIES_PER_MODEL; attempt += 1) {
      let res;
      try {
        res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts }],
            generationConfig: {
              temperature,
              responseMimeType: 'application/json'
            }
          })
        });
      } catch {
        lastError = new Error('無法連線至 Gemini API，請檢查網絡連線。');
        break; // Move on to next model or fail
      }

      if (res.status === 400 || res.status === 401 || res.status === 403) {
        const body = await res.json().catch(() => ({}));
        throw new Error(`Gemini API 金鑰或請求無效（${res.status}）：${body?.error?.message || '請檢查 API Key'}`);
      }

      if (res.status === 503 || res.status === 429) {
        const body = await res.json().catch(() => ({}));
        const detail = body?.error?.message || (res.status === 503 ? '伺服器高負載' : '請求過於頻密');
        lastError = new Error(`Gemini 暫時繁忙（${res.status}）：${detail}`);
        if (attempt < MAX_RETRIES_PER_MODEL) {
          onStatus?.(`Gemini 繁忙（${res.status}），2 秒後自動重試（第 ${attempt + 1}/${MAX_RETRIES_PER_MODEL} 次）...`);
          await sleep(RETRY_DELAY_MS);
          continue;
        }
        // Exhausted retries on this model -> seamlessly switch to next fallback model
        if (nextModel) {
          onStatus?.(`模型 ${activeModel} 持續繁忙，正在切換至備用模型 ${nextModel}...`);
        }
        break;
      }

      if (res.status === 404) {
        const body = await res.json().catch(() => ({}));
        lastError = new Error(`模型 ${activeModel} 無法使用（404）：${body?.error?.message || 'Not Found'}`);
        if (nextModel) {
          onStatus?.(`正在切換至備用模型 ${nextModel}...`);
        }
        break;
      }

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(`Gemini API 錯誤（${res.status}）：${body?.error?.message || '未知錯誤'}`);
      }

      const data = await res.json();
      const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
      if (!text) {
        throw new Error('Gemini 未能回傳分析內容，請再試一次。');
      }
      return parseJsonSafe(text);
    }
  }

  throw lastError || new Error('Gemini 暫時繁忙，請稍後再試。');
}

/**
 * Dual-engine mode: Azure provides exact phoneme scores, Gemini listens to the
 * audio + reads Azure's error report to give authentic Hong Kong Cantonese coaching.
 */
export async function getCantoneseCoaching({ apiKey, model, wavBase64, referenceText, azureResult, onStatus }) {
  const weakSummary = azureResult.weakPhonemes.length
    ? azureResult.weakPhonemes
        .map((w) => `- ${w.word} (${w.score}分, 類型:${w.errorType}) ${w.phonemes.join(', ')}`)
        .join('\n')
    : '所有單字均達 80 分以上，整體非常標準！';

  const prompt = `你係一位親切、專業嘅香港英語發音教練，精通語音學，專門用地道廣東話（繁體中文＋自然粵語口語，例如「唔該」、「嗰個」、「放喺」、「咬實」）教香港人糾正英語發音盲點。

目標句子： "${referenceText}"
Azure 語音評分：
- 整體：${azureResult.scores.overall}
- 準確度：${azureResult.scores.accuracy}
- 流利度：${azureResult.scores.fluency}
- 完整度：${azureResult.scores.completeness}
- 語調：${azureResult.scores.prosody}

Azure 檢測到嘅失分單字與音標：
${weakSummary}

請結合你聽到嘅實際錄音同 Azure 數據，回傳嚴格 JSON（唔好加任何 markdown），結構如下：
{
  "headline": "一句簡短鼓勵＋核心問題總結（廣東話，20字內）",
  "overallFeedback": "整體評價，包括節奏、連音、尾音或語調表現（廣東話，2至3句）",
  "wordTips": [
    {
      "word": "需要改善嘅單字（原文拼寫）",
      "issue": "點解聽落唔夠準，例如 /θ/ 錯讀成 /s/、漏咗尾音 /t/ 或 /v/ 變咗 /w/（廣東話）",
      "mouthTip": "具體舌位、牙齒、嘴唇、送氣點擺（地道廣東話，夠生動易跟）",
      "hkBlindSpot": "針對香港人母語負遷移嘅盲點提醒（廣東話）"
    }
  ],
  "practiceDrill": "一句即時跟讀嘅小練習或對比字組（例如 think vs sink）"
}`;

  const parts = [{ text: prompt }];
  if (wavBase64) {
    parts.push({ inlineData: { mimeType: 'audio/wav', data: wavBase64 } });
  }

  return callGeminiJson({ apiKey, model, parts, temperature: 0.4, onStatus });
}

/**
 * Fallback / degraded mode: Gemini directly analyzes the user's audio and
 * produces both traffic-light word/phoneme scores and Cantonese coaching.
 */
export async function analyzeFallbackWithGemini({ apiKey, model, wavBase64, referenceText, onStatus }) {
  const prompt = `你係一位結合語音評分同廣東話教學嘅香港英語發音教練。使用者目前未輸入 Azure Speech Key，請你單靠聆聽呢段錄音，對照目標英文句子做嚴格而客觀嘅發音評估，並用地道廣東話（繁體中文＋自然粵語口語）教佢點樣改善舌位、嘴形同香港人常見口音盲點。

目標句子： "${referenceText}"

評分標準（0-100 分，80+ 綠燈、60-79 黃燈、<60 紅燈）：
- accuracy（準確度）
- fluency（流利度）
- completeness（完整度）
- prosody（語調）
- overall（整體）
逐個單字提供 score、errorType（"None" | "Mispronunciation" | "Omission"），以及主要 IPA phonemes 陣列（每個含 ipa 與 score）。

請回傳嚴格 JSON（唔好加任何 markdown），結構如下：
{
  "recognizedText": "你實際聽到使用者講嘅英文句子",
  "scores": { "accuracy": 82, "fluency": 78, "completeness": 95, "prosody": 76, "overall": 81 },
  "words": [
    {
      "word": "think",
      "score": 55,
      "errorType": "Mispronunciation",
      "phonemes": [
        { "ipa": "θ", "score": 45, "actualIpa": "s" },
        { "ipa": "ɪ", "score": 78, "actualIpa": "" },
        { "ipa": "ŋ", "score": 82, "actualIpa": "" },
        { "ipa": "k", "score": 65, "actualIpa": "" }
      ]
    }
  ],
  "coach": {
    "headline": "一句簡短總結（廣東話，20字內）",
    "overallFeedback": "整體評價（廣東話，2至3句）",
    "wordTips": [
      {
        "word": "單字",
        "issue": "錯音原因（廣東話）",
        "mouthTip": "舌位與嘴形擺法（地道廣東話）",
        "hkBlindSpot": "香港人口音盲點提醒（廣東話）"
      }
    ],
    "practiceDrill": "一句對比練習建議"
  }
}`;

  const parts = [
    { text: prompt },
    { inlineData: { mimeType: 'audio/wav', data: wavBase64 } }
  ];

  const data = await callGeminiJson({ apiKey, model, parts, temperature: 0.35, onStatus });

  const clamp = (v) => Math.max(0, Math.min(100, Math.round(Number(v ?? 0))));
  const s = data.scores || {};
  const accuracy = clamp(s.accuracy ?? 75);
  const fluency = clamp(s.fluency ?? 75);
  const completeness = clamp(s.completeness ?? 85);
  const prosody = clamp(s.prosody ?? 72);
  const overall = clamp(s.overall ?? Math.round(accuracy * 0.4 + fluency * 0.25 + completeness * 0.2 + prosody * 0.15));

  const words = Array.isArray(data.words)
    ? data.words.map((w) => ({
        word: String(w.word || ''),
        score: clamp(w.score ?? 75),
        errorType: w.errorType || 'None',
        phonemes: Array.isArray(w.phonemes)
          ? w.phonemes.map((ph) => ({
              ipa: String(ph.ipa || ''),
              score: clamp(ph.score ?? w.score ?? 75),
              actualIpa: String(ph.actualIpa || '')
            }))
          : []
      }))
    : [];

  return {
    engine: 'gemini-only',
    recognizedText: data.recognizedText || referenceText,
    scores: { accuracy, fluency, completeness, prosody, overall },
    words,
    weakPhonemes: words
      .filter((w) => w.score < 80)
      .map((w) => ({
        word: w.word,
        score: w.score,
        errorType: w.errorType,
        phonemes: w.phonemes.filter((ph) => ph.score < 80).map((ph) => `/${ph.ipa}/(${ph.score})`)
      })),
    coach: data.coach || {
      headline: '已完成 AI 發音分析',
      overallFeedback: 'Gemini 已根據錄音完成初步評估。如果想取得更精準嘅逐個音標打分，可到設定頁加入 Azure Speech Key。',
      wordTips: [],
      practiceDrill: referenceText
    }
  };
}

/**
 * AI Roleplay turn handler: accepts voice (wavBase64) or typed text,
 * returns natural reply, Traditional Chinese translation, and a more native phrasing tip.
 */
export async function roleplayTurn({ apiKey, model, scenario, history, userAudioBase64, userText, onStatus }) {
  const recentHistory = (history || [])
    .slice(-8)
    .map((m) => `${m.role === 'user' ? 'Learner' : 'AI'}: ${m.text}`)
    .join('\n');

  const inputInstruction = userAudioBase64
    ? '使用者剛剛用英語錄音回應，請先準確聽寫佢講嘅英文內容（userTranscript），再回覆。'
    : `使用者輸入嘅英語句子： "${userText}"`;

  const prompt = `你正在進行英語情境角色扮演練習。
情境：${scenario.title}（${scenario.setting}）
你嘅角色：${scenario.aiPersona}

最近對話紀錄：
${recentHistory || '（對話開始）'}

${inputInstruction}

請以自然、地道、長度適中（1至3句英文）嘅方式繼續對話，同時用繁體中文（帶香港人易明嘅自然口語）提供：
1. 你回覆嘅中文翻譯（zhTranslation）
2. 針對使用者啱啱嗰句嘅「更道地說法建議」（betterExpression）：如果佢講得已經好自然，可以俾一個更優雅或更地道嘅替代說法。

回傳嚴格 JSON（唔好加任何 markdown）：
{
  "userTranscript": "使用者實際講／輸入嘅英文句子",
  "aiReply": "你嘅自然英語回覆（1-3句）",
  "zhTranslation": "aiReply 嘅繁體中文翻譯",
  "betterExpression": {
    "original": "使用者原句",
    "nativeVersion": "更道地嘅英文說法",
    "explanationZh": "簡短廣東話／繁中解釋點解咁講更自然"
  }
}`;

  const parts = [{ text: prompt }];
  if (userAudioBase64) {
    parts.push({ inlineData: { mimeType: 'audio/wav', data: userAudioBase64 } });
  }

  const data = await callGeminiJson({ apiKey, model, parts, temperature: 0.65, onStatus });
  return {
    userTranscript: data.userTranscript || userText || '(語音內容)',
    aiReply: data.aiReply || 'That sounds great! Could you tell me a little more?',
    zhTranslation: data.zhTranslation || '聽落好好呀！可唔可以講多啲？',
    betterExpression: data.betterExpression || null
  };
}

/**
 * Generate 5 fresh CEFR-leveled English practice sentences targeting Hong Kong
 * learner pronunciation blind spots, with IPA and Cantonese translation.
 */
export async function generatePracticeSentences({ apiKey, model, level = 'A1', existingTexts = [], onStatus }) {
  const avoidList = (existingTexts || [])
    .slice(-12)
    .map((t) => `- ${t}`)
    .join('\n');

  const prompt = `你係一位專業香港英語發音教練。請根據 CEFR 等級 **${level}**，即時創作 **5 句全新、自然、實用** 嘅英文口說練習句，重點針對香港人常見發音盲點（例如 /θ/ vs /s/、/ð/ vs /d/、/l/ vs /r/、Dark /l/、/v/ vs /w/、尾音 -t/-d/-k、長短母音 /ɪ/ vs /iː/、/ʊ/ vs /uː/、/æ/ vs /ɛ/、子音群與連讀）。

請避免同以下現有句子重複：
${avoidList || '（無）'}

要求：
1. 句子長度與難度嚴格符合 CEFR ${level}（生活、旅遊、社交或職場實用句）。
2. ipa 請用標準 IPA 音標（前後加斜線 /.../）。
3. zh 請用地道廣東話／繁體中文自然翻譯。
4. focus 請簡短標示呢句重點操練邊個發音盲點（15 字內）。

請回傳嚴格 JSON（唔好加任何 markdown）：
{
  "sentences": [
    {
      "text": "Fresh English sentence here.",
      "ipa": "/frɛʃ ˈɪŋɡlɪʃ ˈsɛntəns hɪər/",
      "zh": "地道廣東話翻譯",
      "focus": "/θ/ vs /s/、尾音 -t"
    }
  ]
}`;

  const data = await callGeminiJson({
    apiKey,
    model,
    parts: [{ text: prompt }],
    temperature: 0.85,
    onStatus
  });

  const list = Array.isArray(data.sentences) ? data.sentences : [];
  if (!list.length) {
    throw new Error('Gemini 未能生成練習句，請再試一次。');
  }

  const stamp = Date.now();
  return list
    .filter((item) => item && typeof item.text === 'string' && item.text.trim())
    .slice(0, 5)
    .map((item, idx) => ({
      id: `ai-${level}-${stamp}-${idx}`,
      level,
      text: item.text.trim(),
      ipa: String(item.ipa || '').trim(),
      zh: String(item.zh || '').trim(),
      focus: String(item.focus || 'AI 精選盲點').trim(),
      isAi: true
    }));
}

