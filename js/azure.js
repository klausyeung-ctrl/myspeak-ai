function utf8ToBase64(str) {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function getField(obj, nestedObj, key, fallback = 0) {
  if (nestedObj && nestedObj[key] !== undefined) return nestedObj[key];
  if (obj && obj[key] !== undefined) return obj[key];
  return fallback;
}

export async function assessPronunciationAzure({ key, region, wavBlob, referenceText, language = 'en-US' }) {
  const cleanKey = (key || '').trim();
  const cleanRegion = (region || '').trim().toLowerCase();
  if (!cleanKey || !cleanRegion) {
    throw new Error('Azure Speech Key 或 Region 未填寫。');
  }

  const assessmentParams = {
    ReferenceText: referenceText.trim(),
    GradingSystem: 'HundredMark',
    Granularity: 'Phoneme',
    Dimension: 'Comprehensive',
    EnableMiscue: true,
    PhonemeAlphabet: 'IPA',
    EnableProsodyAssessment: true
  };

  const endpoint = `https://${cleanRegion}.stt.speech.microsoft.com/speech/recognition/conversation/cognitiveservices/v1?language=${encodeURIComponent(language)}&format=detailed`;

  let res;
  try {
    res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Ocp-Apim-Subscription-Key': cleanKey,
        'Content-Type': 'audio/wav; codecs=audio/pcm; samplerate=16000',
        Accept: 'application/json',
        'Pronunciation-Assessment': utf8ToBase64(JSON.stringify(assessmentParams))
      },
      body: wavBlob
    });
  } catch (err) {
    throw new Error(`無法連線至 Azure Speech (${cleanRegion})：請檢查網絡或 Region 設定。`);
  }

  if (res.status === 401 || res.status === 403) {
    throw new Error('Azure Speech Key 無效或與 Region 不符（HTTP ' + res.status + '）。');
  }
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Azure Speech 分析失敗（HTTP ${res.status}）${errText ? '：' + errText.slice(0, 120) : ''}`);
  }

  const data = await res.json();
  if (data.RecognitionStatus !== 'Success' || !data.NBest?.length) {
    throw new Error('Azure 未能清楚辨識錄音內容，請靠近麥克風再讀一次。');
  }

  const best = data.NBest[0];
  const pa = best.PronunciationAssessment || {};

  const accuracy = Math.round(Number(getField(best, pa, 'AccuracyScore', 0)));
  const fluency = Math.round(Number(getField(best, pa, 'FluencyScore', 0)));
  const completeness = Math.round(Number(getField(best, pa, 'CompletenessScore', 0)));
  const prosodyRaw = getField(best, pa, 'ProsodyScore', null);
  const prosody = prosodyRaw !== null && prosodyRaw !== undefined ? Math.round(Number(prosodyRaw)) : Math.round((accuracy + fluency) / 2);
  const pronScoreRaw = getField(best, pa, 'PronScore', null);
  const overall = pronScoreRaw !== null && pronScoreRaw !== undefined
    ? Math.round(Number(pronScoreRaw))
    : Math.round((accuracy * 0.4 + fluency * 0.25 + completeness * 0.2 + prosody * 0.15));

  const words = (best.Words || []).map((w) => {
    const wpa = w.PronunciationAssessment || {};
    const score = Math.round(Number(getField(w, wpa, 'AccuracyScore', 0)));
    const errorType = getField(w, wpa, 'ErrorType', 'None');
    const phonemes = (w.Phonemes || []).map((ph) => {
      const ppa = ph.PronunciationAssessment || {};
      const nBestPh = ppa.NBestPhonemes || ph.NBestPhonemes || [];
      const topAlt = nBestPh.find((n) => n.Phoneme && n.Phoneme !== ph.Phoneme);
      return {
        ipa: ph.Phoneme || '',
        score: Math.round(Number(getField(ph, ppa, 'AccuracyScore', score))),
        actualIpa: topAlt && getField(ph, ppa, 'AccuracyScore', score) < 80 ? topAlt.Phoneme : ''
      };
    });

    return {
      word: w.Word || '',
      score,
      errorType,
      phonemes
    };
  });

  const weakPhonemes = [];
  for (const w of words) {
    if (w.score < 80 || (w.errorType && w.errorType !== 'None')) {
      const badPh = w.phonemes
        .filter((ph) => ph.score < 80)
        .map((ph) => (ph.actualIpa ? `/${ph.ipa}/→誤讀似/${ph.actualIpa}/(${ph.score})` : `/${ph.ipa}/(${ph.score})`));
      weakPhonemes.push({
        word: w.word,
        score: w.score,
        errorType: w.errorType,
        phonemes: badPh
      });
    }
  }

  return {
    engine: 'azure+gemini',
    recognizedText: best.Display || data.DisplayText || referenceText,
    scores: { accuracy, fluency, completeness, prosody, overall },
    words,
    weakPhonemes
  };
}
