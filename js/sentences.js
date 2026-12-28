export const CEFR_LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1'];

export const SENTENCE_BANK = [
  // A1 (5)
  {
    id: 'a1-1',
    level: 'A1',
    text: 'I think this coffee is very good.',
    ipa: '/aɪ θɪŋk ðɪs ˈkɒfi ɪz ˈvɛri ɡʊd/',
    zh: '我覺得呢杯咖啡好好飲。',
    focus: '/θ/ vs /s/、/v/ vs /w/'
  },
  {
    id: 'a1-2',
    level: 'A1',
    text: 'Can I have the bill, please?',
    ipa: '/kæn aɪ hæv ðə bɪl pliːz/',
    zh: '唔該，可以俾張單我嗎？',
    focus: '尾音 /l/ 及 /z/'
  },
  {
    id: 'a1-3',
    level: 'A1',
    text: 'Where is the nearest train station?',
    ipa: '/wɛr ɪz ðə ˈnɪərɪst treɪn ˈsteɪʃən/',
    zh: '請問最近嘅火車站喺邊度？',
    focus: '/ð/ 咬舌音、尾音 /st/'
  },
  {
    id: 'a1-4',
    level: 'A1',
    text: 'I live with my three brothers.',
    ipa: '/aɪ lɪv wɪð maɪ θriː ˈbrʌðərz/',
    zh: '我同我三個哥哥／弟弟一齊住。',
    focus: '短母音 /ɪ/、/θ/ 與 /ð/'
  },
  {
    id: 'a1-5',
    level: 'A1',
    text: 'What time does the restaurant open?',
    ipa: '/wɒt taɪm dʌz ðə ˈrɛstərɒnt ˈoʊpən/',
    zh: '請問餐廳幾點開門？',
    focus: '字尾 /t/ 與 /m/ 閉唇音'
  },

  // A2 (5)
  {
    id: 'a2-1',
    level: 'A2',
    text: 'Could you speak a little more slowly?',
    ipa: '/kʊd juː spiːk ə ˈlɪtəl mɔːr ˈsloʊli/',
    zh: '唔好意思，可唔可以講慢少少？',
    focus: '長短音 /iː/ vs /ɪ/、連音'
  },
  {
    id: 'a2-2',
    level: 'A2',
    text: 'I would like to check in for two nights.',
    ipa: '/aɪ wʊd laɪk tə tʃɛk ɪn fɔːr tuː naɪts/',
    zh: '我想辦理入住，住兩晚。',
    focus: '尾音 /ts/、雙元音 /aɪ/'
  },
  {
    id: 'a2-3',
    level: 'A2',
    text: 'Actually, I prefer sitting by the window.',
    ipa: '/ˈæktʃuəli aɪ prɪˈfɜːr ˈsɪtɪŋ baɪ ðə ˈwɪndoʊ/',
    zh: '其實，我比較鍾意坐窗邊。',
    focus: '字中 /tʃ/、Dark /l/'
  },
  {
    id: 'a2-4',
    level: 'A2',
    text: 'The weather in Europe is cooler than expected.',
    ipa: '/ðə ˈwɛðər ɪn ˈjʊərəp ɪz ˈkuːlər ðæn ɪkˈspɛktɪd/',
    zh: '歐洲嘅天氣比預期中涼爽。',
    focus: '/ð/ 濁音、過去分詞 -ed'
  },
  {
    id: 'a2-5',
    level: 'A2',
    text: 'Do you take contactless payment or cash?',
    ipa: '/duː juː teɪk ˈkɒntæktləs ˈpeɪmənt ɔːr kæʃ/',
    zh: '請問收唔收感應式付款定現金？',
    focus: '/æ/ 張口音、/ʃ/ 尾音'
  },

  // B1 (5)
  {
    id: 'b1-1',
    level: 'B1',
    text: 'Thank you for recommending such a lovely place.',
    ipa: '/θæŋk juː fɔːr ˌrɛkəˈmɛndɪŋ sʌtʃ ə ˈlʌvli pleɪs/',
    zh: '多謝你推薦咗一個咁正嘅地方。',
    focus: '/θ/ 起首音、/v/ 咬唇音'
  },
  {
    id: 'b1-2',
    level: 'B1',
    text: 'I need to confirm our reservation before Friday.',
    ipa: '/aɪ niːd tə kənˈfɜːrm ˈaʊər ˌrɛzərˈveɪʃən bɪˈfɔːr ˈfraɪdeɪ/',
    zh: '我要喺星期五之前確認我哋嘅預約。',
    focus: '長音 /ɜː/、重音節奏'
  },
  {
    id: 'b1-3',
    level: 'B1',
    text: 'There is a slight delay on the westbound line.',
    ipa: '/ðɛr ɪz ə slaɪt dɪˈleɪ ɒn ðə ˈwɛstbaʊnd laɪn/',
    zh: '西行線列車有輕微延誤。',
    focus: '尾音 /t/ /d/、/n/ /l/ 區分'
  },
  {
    id: 'b1-4',
    level: 'B1',
    text: 'We should review the project timeline together.',
    ipa: '/wiː ʃʊd rɪˈvjuː ðə ˈprɒdʒɛkt ˈtaɪmlaɪn təˈɡɛðər/',
    zh: '我哋應該一齊檢視下個項目時間表。',
    focus: '/v/ vs /w/、字尾 /kt/'
  },
  {
    id: 'b1-5',
    level: 'B1',
    text: 'I have been thinking about switching to a new role.',
    ipa: '/aɪ hæv biːn ˈθɪŋkɪŋ əˈbaʊt ˈswɪtʃɪŋ tuː ə nuː roʊl/',
    zh: '我最近一直有諗過轉去新崗位。',
    focus: '/θ/、捲舌 /r/ 與 Dark /l/'
  },

  // B2 (5)
  {
    id: 'b2-1',
    level: 'B2',
    text: 'Although the budget is tight, we can still deliver quality.',
    ipa: '/ɔːlˈðoʊ ðə ˈbʌdʒɪt ɪz taɪt wiː kæn stɪl dɪˈlɪvər ˈkwɒlɪti/',
    zh: '雖然預算緊絀，但我哋依然可以維持質素。',
    focus: '重弱讀節奏、/l/ 與 /ð/'
  },
  {
    id: 'b2-2',
    level: 'B2',
    text: 'From my perspective, consistency matters more than perfection.',
    ipa: '/frɒm maɪ pərˈspɛktɪv kənˈsɪstənsi ˈmætərz mɔːr ðæn pərˈfɛkʃən/',
    zh: '喺我睇嚟，持之以恆比完美更加重要。',
    focus: '/v/ 尾音、語調升降'
  },
  {
    id: 'b2-3',
    level: 'B2',
    text: 'Could you walk me through the updated proposal briefly?',
    ipa: '/kʊd juː wɔːk miː θruː ði ʌpˈdeɪtɪd prəˈpoʊzəl ˈbriːfli/',
    zh: '可唔可以簡單同我講解下份更新咗嘅提案？',
    focus: '/θr/ 連讀、母音 /uː/ vs /ʊ/'
  },
  {
    id: 'b2-4',
    level: 'B2',
    text: 'It is worth checking whether breakfast is included.',
    ipa: '/ɪt ɪz wɜːrθ ˈtʃɛkɪŋ ˈwɛðər ˈbrɛkfəst ɪz ɪnˈkluːdɪd/',
    zh: '值得確認下有冇包埋早餐。',
    focus: '/wɜːrθ/ 尾音、/ð/'
  },
  {
    id: 'b2-5',
    level: 'B2',
    text: 'I genuinely appreciate your thoughtful feedback today.',
    ipa: '/aɪ ˈdʒɛnjuɪnli əˈpriːʃieɪt jɔːr ˈθɔːtfəl ˈfiːdbæk təˈdeɪ/',
    zh: '我真心感激你今日咁細心嘅意見。',
    focus: '/dʒ/、/θɔːt/、尾音 /t/ /k/'
  },

  // C1 (5)
  {
    id: 'c1-1',
    level: 'C1',
    text: 'Thoroughly evaluating the trade-offs helps us avoid costly revisions.',
    ipa: '/ˈθɜːroʊli ɪˈvæljueɪtɪŋ ðə ˈtreɪd ɒfs hɛlps ʌs əˈvɔɪd ˈkɒstli rɪˈvɪʒənz/',
    zh: '全面評估當中嘅取捨，有助避免昂貴嘅修改。',
    focus: '/θ/ /v/ /ʒ/、長句停頓'
  },
  {
    id: 'c1-2',
    level: 'C1',
    text: 'Notwithstanding the initial setback, the rollout proceeded smoothly.',
    ipa: '/ˌnɒtwɪθˈstændɪŋ ði ɪˈnɪʃəl ˈsɛtbæk ðə ˈroʊlaʊt prəˈsiːdɪd ˈsmuːðli/',
    zh: '儘管起初遇上挫折，推行過程依然順利。',
    focus: '/θs/ 子音群、濁音 /ð/'
  },
  {
    id: 'c1-3',
    level: 'C1',
    text: 'We ought to articulate our value proposition with greater clarity.',
    ipa: '/wiː ɔːt tuː ɑːrˈtɪkjəleɪt ˈaʊər ˈvæljuː ˌprɒpəˈzɪʃən wɪð ˈɡreɪtər ˈklærɪti/',
    zh: '我哋應該更清晰咁表達我哋嘅價值主張。',
    focus: '多音節重音、/v/ /r/ /l/'
  },
  {
    id: 'c1-4',
    level: 'C1',
    text: 'Subtle nuances in intonation often shape how listeners perceive confidence.',
    ipa: '/ˈsʌtəl ˈnjuːɑːnsɪz ɪn ˌɪntəˈneɪʃən ˈɒfən ʃeɪp haʊ ˈlɪsənərz pərˈsiːv ˈkɒnfɪdəns/',
    zh: '語調入面嘅微妙變化，往往會影響聽眾對你自信度嘅觀感。',
    focus: '不發音 b、語調抑揚'
  },
  {
    id: 'c1-5',
    level: 'C1',
    text: 'Rather than rushing to conclusions, let us examine the underlying evidence.',
    ipa: '/ˈrɑːðər ðæn ˈrʌʃɪŋ tə kənˈkluːʒənz lɛt ʌs ɪɡˈzæmɪn ði ˌʌndərˈlaɪɪŋ ˈɛvɪdəns/',
    zh: '與其急住下定論，不如我哋先檢視背後嘅證據。',
    focus: '/ð/ 連續出現、/ʒ/ /z/'
  }
];
