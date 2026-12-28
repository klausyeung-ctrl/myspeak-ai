export const ROLEPLAY_CATEGORIES = [
  { id: 'europe', label: '歐洲旅遊' },
  { id: 'social', label: '日常社交' },
  { id: 'business', label: '商務溝通' }
];

export const ROLEPLAY_SCENARIOS = [
  {
    id: 'restaurant',
    category: 'europe',
    title: '餐廳點餐',
    subtitle: '巴黎小酒館 Bistro 點餐與詢問推薦',
    setting: 'Parisian Bistro, evening dinner service',
    aiPersona: 'Warm, polite European waiter at a lively bistro in Paris who speaks natural English.',
    openingEn: 'Good evening! Welcome to Café Lumière. Would you like to start with a drink while you look at the menu?',
    openingZh: '晚上好！歡迎來到 Café Lumière。你睇緊餐牌嘅時候，想唔想先叫杯飲品？',
    starters: [
      'Can I have a glass of sparkling water and the menu, please?',
      'What would you recommend for someone who loves seafood?',
      'Do you have any vegetarian options tonight?'
    ]
  },
  {
    id: 'hotel',
    category: 'europe',
    title: '酒店入住',
    subtitle: '倫敦／羅馬精品酒店 Check-in 與要求高層房',
    setting: 'Boutique hotel front desk in Europe',
    aiPersona: 'Courteous, helpful hotel receptionist checking in a guest after a long flight.',
    openingEn: 'Good afternoon! Welcome to The Grand Terrace. Do you have a reservation under your name?',
    openingZh: '下午好！歡迎嚟到 The Grand Terrace。請問你用邊個名預約咗？',
    starters: [
      'Hi, I have a reservation for three nights under Alex.',
      'Is breakfast included, and what time does it start?',
      'Could I possibly get a quiet room on a higher floor?'
    ]
  },
  {
    id: 'directions',
    category: 'europe',
    title: '問路交通',
    subtitle: '歐洲市中心詢問地鐵轉線與景點路線',
    setting: 'Busy European city square near a metro entrance',
    aiPersona: 'Friendly local resident who knows the city well and gives clear, natural directions.',
    openingEn: 'Hey there! You look like you might be looking for something. Can I help you find your way?',
    openingZh: '哈囉！你睇落好似搵緊路。需要我幫手嗎？',
    starters: [
      'Excuse me, how do I get to the central train station from here?',
      'Is it better to walk or take the tram to the museum?',
      'Which exit should I take for the old town square?'
    ]
  },
  {
    id: 'cafe',
    category: 'social',
    title: '咖啡店閒聊',
    subtitle: '與新認識的朋友自然 Small Talk',
    setting: 'Cozy neighborhood coffee shop on a Saturday morning',
    aiPersona: 'Easygoing local friend chatting casually over coffee, curious and encouraging.',
    openingEn: 'This place always smells amazing in the morning. Do you come here often, or is it your first time?',
    openingZh: '呢間舖頭朝早永遠都好香。你係咪成日嚟，定係第一次？',
    starters: [
      'It is actually my first time here. The flat white is great!',
      'I just moved to the neighborhood last month.',
      'Do you have any favorite spots around here for lunch?'
    ]
  },
  {
    id: 'weekend',
    category: 'social',
    title: '週末計劃',
    subtitle: '與同事或朋友討論放假好去處',
    setting: 'Casual Friday afternoon chat about the weekend',
    aiPersona: 'Cheerful coworker asking about weekend plans and keeping the conversation natural.',
    openingEn: 'Finally Friday! Have you got anything fun lined up for the weekend?',
    openingZh: '終於到星期五啦！呢個週末有冇啲咩好玩計劃？',
    starters: [
      'I am planning to go hiking if the weather stays nice.',
      'Not much yet, mostly catching up on sleep and reading.',
      'I might check out that new exhibition downtown.'
    ]
  },
  {
    id: 'standup',
    category: 'business',
    title: '會議進度匯報',
    subtitle: '國際團隊 Weekly Sync 簡報進度與風險',
    setting: 'Remote team weekly sync call',
    aiPersona: 'Supportive product lead running a concise, collaborative English standup meeting.',
    openingEn: 'Thanks for joining, everyone. Could you give us a quick update on how your workstream is tracking this week?',
    openingZh: '多謝大家加入會議。可唔可以簡單匯報下你負責嗰部分今個星期嘅進度？',
    starters: [
      'We completed the design review and are moving into testing today.',
      'Everything is on track, though we have a slight dependency on QA.',
      'I hit a small blocker with the API and could use a quick hand.'
    ]
  },
  {
    id: 'client',
    category: 'business',
    title: '客戶商討',
    subtitle: '商討交付時程與期望管理',
    setting: 'Client alignment meeting over video call',
    aiPersona: 'Professional European client who is polite yet pragmatic about deadlines and quality.',
    openingEn: 'I appreciate you making time today. We were hoping to move the launch forward by a week—do you think that is feasible?',
    openingZh: '多謝你今日抽時間開會。我哋希望可以將上線日期提前一個星期，你覺得可唔可行？',
    starters: [
      'We can explore that, though it may require trimming a few features.',
      'To protect quality, I would recommend sticking to our original date.',
      'Let me review our capacity and follow up with two options by tomorrow.'
    ]
  }
];
