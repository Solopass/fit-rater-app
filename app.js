(function () {
  'use strict';

  /* __KFR_CORE_START__ */
  // =========================================================================
  // 1. Config & Seed Data (Pure)
  // =========================================================================
  const SCRIPT_VERSION = '4.3.0'; // Shown in the panel; keep in step with @version
  const IN_APP = true; // The Fit Rater app is built from this file, with this set to true
  const SCHEMA_VERSION = 1;
  const DB_NAME = 'kpop-fit-rater';
  const DB_VERSION = 1;
  const STORE_SESSIONS = 'sessions';
  const STORE_FRAMES = 'frames';
  const STORE_THUMBS = 'thumbnails';

  const GM_KEY_SETTINGS = 'kfr_settings_v1';
  const GM_KEY_ROSTERS = 'kfr_rosters_v1';
  const GM_KEY_SEEDED_IDS = 'kfr_seeded_ids_v1';
  const GM_KEY_AUTO_DOWNLOADED = 'kfr_auto_downloaded_until_v1';

  // Settings with a fixed list of choices: [value, label]. The first entry is the default.
  const SETTING_OPTIONS = {
    panelLook: [
      ['classic', 'Classic'],
      ['lookbook', 'Lookbook'],
      ['lookbook-dark', 'Lookbook, dark'],
      ['photocard', 'Photocards'],
      ['photocard-dark', 'Photocards, dark'],
      ['musicshow', 'Music show'],
    ],
    captureFormat: [
      ['jpeg', 'JPEG, standard'],
      ['jpeg-high', 'JPEG, high quality'],
      ['png', 'PNG, lossless (large files)'],
    ],
    captureMaxWidth: [
      [1920, 'Up to 1920 px'],
      [1280, 'Up to 1280 px'],
      [2560, 'Up to 2560 px'],
      [0, 'Full video size'],
    ],
    removedKeepHours: [
      [1, '1 hour'],
      [24, '1 day'],
      [168, '1 week'],
      [720, '30 days'],
    ],
    autoDownload: [
      ['off', 'Off'],
      ['1', 'After every capture'],
      ['10', 'Every 10 captures'],
      ['25', 'Every 25 captures'],
      ['50', 'Every 50 captures'],
      ['15m', 'Every 15 minutes'],
      ['30m', 'Every 30 minutes'],
      ['60m', 'Every hour'],
    ],
    zipFolders: [
      ['none', 'One folder'],
      ['video', 'A folder per video'],
      ['group', 'A folder per group'],
      ['member', 'A folder per member'],
    ],
    folderPictures: [
      ['files', 'Separate pictures'],
      ['zip', 'One ZIP file'],
    ],
    fileNames: [
      ['date', 'Date, group, song, member'],
      ['member', 'Member, group, song, date'],
      ['group', 'Group, member, song, date'],
    ],
    dateSource: [
      ['title', 'Video title, then upload date'],
      ['upload', 'Upload date only'],
      ['title-only', 'Video title only'],
    ],
    openAs: [
      ['last', 'The way I last used it'],
      ['panel', 'Panel on the YouTube page'],
      ['window', 'Separate window'],
    ],
    popoutPosition: [
      ['remember', 'Where I last put it'],
      ['youtube', 'Always on the YouTube monitor'],
    ],
    panelWidth: [
      [380, 'Normal'],
      [460, 'Wide'],
      [560, 'Extra wide'],
    ],
    textSize: [
      [1, 'Normal'],
      [1.15, 'Large'],
      [1.3, 'Extra large'],
    ],
    burstCount: [
      [5, '5 frames'],
      [3, '3 frames'],
      [9, '9 frames'],
    ],
    burstSpacing: [
      [200, '0.2 seconds apart'],
      [100, '0.1 seconds apart'],
      [500, 'Half a second apart'],
    ],
    stageEvery: [
      [3, 'Every 3 seconds'],
      [2, 'Every 2 seconds'],
      [5, 'Every 5 seconds'],
      [10, 'Every 10 seconds'],
    ],
    stageFrom: [
      ['start', 'From the start of the video'],
      ['here', 'From where I am in the video'],
    ],
    stageKeep: [
      ['sharp', 'Leave out blurry ones'],
      ['sharpest', 'Keep only the sharpest'],
      ['all', 'Keep every one'],
    ],
    frameStepFps: [
      [30, '1/30 second (most videos)'],
      [60, '1/60 second (60 fps videos)'],
    ],
    logLevel: [
      ['all', 'Everything'],
      ['problems', 'Only problems'],
    ],
  };

  const MAX_MEMBERS = 16;
  const MAX_THUMB_WIDTH = 320;
  const THUMB_QUALITY = 0.8;
  const LOW_LUMA_THRESHOLD = 8;
  const SAVE_DEBOUNCE_MS = 500;
  const NAV_RETRY_INTERVAL_MS = 250;
  const NAV_RETRY_MAX_MS = 3000;

  // Presets that were renamed. Saved sessions and captures switch to the new name.
  const RENAMED_TAGS = { Outfit: 'Cute fit' };

  // Lowest score for each tier. Anything under C is D.
  const DEFAULT_TIER_CUTS = { S: 9, A: 8, B: 7, C: 6 };
  let tierCuts = DEFAULT_TIER_CUTS;

  // What a saved setup remembers: how pictures are taken, and in the app also how the card looks
  const SETUP_KEYS = ['captureFormat', 'captureMaxWidth', 'burstCount', 'burstSpacing'];
  const BUILT_IN_SETUPS = [
    { name: 'Quick', values: { captureFormat: 'jpeg', captureMaxWidth: 1280, burstCount: 3, burstSpacing: 200 } },
    { name: 'Full quality', values: { captureFormat: 'png', captureMaxWidth: 0, burstCount: 9, burstSpacing: 100 } },
  ];
  const MAX_SETUPS = 12;

  const FONT_STACK =
    '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Malgun Gothic", "Apple SD Gothic Neo", "Noto Sans KR", "Noto Sans CJK KR", sans-serif';

  const DEFAULT_SETTINGS = {
    schemaVersion: SCHEMA_VERSION,
    autoDeleteSessions: false, // Off: saved sessions stay until deleted by hand
    maxSessions: 10,
    keepAllCaptures: false,
    burstForMembers: false,
    stageSend: true, // Opens the app for a whole stage and sends the pictures as they come
    autoSend: true, // Only acts while the app's window is open
    ...Object.fromEntries(Object.entries(SETTING_OPTIONS).map(([key, opts]) => [key, opts[0][0]])),
    zipDetails: true,
    videoMessages: true,
    startWithRoster: true,
    tierCuts: null, // null = DEFAULT_TIER_CUTS
    setups: [], // Saved by name: [{ name, values }]
    poppedOut: false,
    popoutPlace: null, // { w, h } plus { x, y } once the person has moved the window
    hotkeys: {
      toggleDrawer: { code: 'KeyF', alt: true, shift: true, ctrl: false, enabled: true },
      captureStaging: { code: 'Backquote', alt: false, shift: false, ctrl: false, enabled: true },
      burst: { code: 'Backslash', alt: false, shift: false, ctrl: false, enabled: true },
      stage: { code: 'Backslash', alt: false, shift: true, ctrl: false, enabled: true },
      stepBack: { code: 'BracketLeft', alt: false, shift: false, ctrl: false, enabled: true },
      stepForward: { code: 'BracketRight', alt: false, shift: false, ctrl: false, enabled: true },
      captureSlotsEnabled: true, // Shift+Digit1..9 by default
      slotModifiers: { alt: false, shift: true, ctrl: false },
    },
  };

  const DEFAULT_ROSTERS = [
    {
      id: 'aespa',
      name: 'aespa',
      aliases: ['aespa', '에스파'],
      members: [
        { id: 'm1', name: 'Karina' },
        { id: 'm2', name: 'Giselle' },
        { id: 'm3', name: 'Winter' },
        { id: 'm4', name: 'Ningning' },
      ],
    },
    {
      id: 'le-sserafim',
      name: 'LE SSERAFIM',
      aliases: ['le sserafim', 'lesserafim', '르세라핌', 'lsf'],
      members: [
        { id: 'm1', name: 'Sakura' },
        { id: 'm2', name: 'Chaewon' },
        { id: 'm3', name: 'Yunjin' },
        { id: 'm4', name: 'Kazuha' },
        { id: 'm5', name: 'Eunchae' },
      ],
    },
    {
      id: 'illit',
      name: 'ILLIT',
      aliases: ['illit', '아일릿'],
      members: [
        { id: 'm1', name: 'Yunah' },
        { id: 'm2', name: 'Minju' },
        { id: 'm3', name: 'Moka' },
        { id: 'm4', name: 'Wonhee' },
        { id: 'm5', name: 'Iroha' },
      ],
    },
    {
      id: 'babymonster',
      name: 'BABYMONSTER',
      aliases: ['babymonster', 'baby monster', 'baemon', '베이비몬스터'],
      members: [
        { id: 'm1', name: 'Ruka' },
        { id: 'm2', name: 'Pharita' },
        { id: 'm3', name: 'Asa' },
        { id: 'm4', name: 'Ahyeon' },
        { id: 'm5', name: 'Rami' },
        { id: 'm6', name: 'Rora' },
        { id: 'm7', name: 'Chiquita' },
      ],
    },
    {
      id: 'meovv',
      name: 'MEOVV',
      aliases: ['meovv', '미야오'],
      members: [
        { id: 'm1', name: 'Sooin' },
        { id: 'm2', name: 'Gawon' },
        { id: 'm3', name: 'Anna' },
        { id: 'm4', name: 'Narin' },
        { id: 'm5', name: 'Ella' },
      ],
    },
    {
      id: 'kiiikiii',
      name: 'KiiiKiii',
      aliases: ['kiiikiii', '키키'],
      members: [
        { id: 'm1', name: 'Jiyu' },
        { id: 'm2', name: 'Leesol' },
        { id: 'm3', name: 'Sui' },
        { id: 'm4', name: 'Haum' },
        { id: 'm5', name: 'Kya' },
      ],
    },
    {
      id: 'ive',
      name: 'IVE',
      aliases: ['ive', '아이브'],
      members: [
        { id: 'm1', name: 'Yujin' },
        { id: 'm2', name: 'Gaeul' },
        { id: 'm3', name: 'Rei' },
        { id: 'm4', name: 'Wonyoung' },
        { id: 'm5', name: 'Liz' },
        { id: 'm6', name: 'Leeseo' },
      ],
    },
    {
      id: 'newjeans',
      name: 'NewJeans',
      aliases: ['newjeans', 'new jeans', 'njz', '뉴진스', '엔제이지'],
      members: [
        { id: 'm1', name: 'Minji' },
        { id: 'm2', name: 'Hanni' },
        { id: 'm3', name: 'Haerin' },
        { id: 'm4', name: 'Hyein' },
      ],
    },
    {
      id: 'nmixx',
      name: 'NMIXX',
      aliases: ['nmixx', '엔믹스'],
      members: [
        { id: 'm1', name: 'Lily' },
        { id: 'm2', name: 'Haewon' },
        { id: 'm3', name: 'Sullyoon' },
        { id: 'm4', name: 'Bae' },
        { id: 'm5', name: 'Jiwoo' },
        { id: 'm6', name: 'Kyujin' },
      ],
    },
    {
      id: 'izna',
      name: 'izna',
      aliases: ['izna', '이즈나'],
      members: [
        { id: 'm1', name: 'Mai' },
        { id: 'm2', name: 'Jeemin' },
        { id: 'm3', name: 'Koko' },
        { id: 'm4', name: 'Sarang' },
        { id: 'm5', name: 'Jungeun' },
        { id: 'm6', name: 'Saebi' },
      ],
    },
    {
      id: 'twice',
      name: 'TWICE',
      aliases: ['twice', '트와이스'],
      members: [
        { id: 'm1', name: 'Nayeon' },
        { id: 'm2', name: 'Jeongyeon' },
        { id: 'm3', name: 'Momo' },
        { id: 'm4', name: 'Sana' },
        { id: 'm5', name: 'Jihyo' },
        { id: 'm6', name: 'Mina' },
        { id: 'm7', name: 'Dahyun' },
        { id: 'm8', name: 'Chaeyoung' },
        { id: 'm9', name: 'Tzuyu' },
      ],
    },
    {
      id: 'itzy',
      name: 'ITZY',
      aliases: ['itzy'],
      members: [
        { id: 'm1', name: 'Yeji' },
        { id: 'm2', name: 'Lia' },
        { id: 'm3', name: 'Ryujin' },
        { id: 'm4', name: 'Chaeryeong' },
        { id: 'm5', name: 'Yuna' },
      ],
    },
    {
      id: 'red-velvet',
      name: 'Red Velvet',
      aliases: ['red velvet', '레드벨벳'],
      members: [
        { id: 'm1', name: 'Irene' },
        { id: 'm2', name: 'Seulgi' },
        { id: 'm3', name: 'Wendy' },
        { id: 'm4', name: 'Joy' },
        { id: 'm5', name: 'Yeri' },
      ],
    },
    {
      id: 'blackpink',
      name: 'BLACKPINK',
      aliases: ['blackpink', '블랙핑크'],
      members: [
        { id: 'm1', name: 'Jisoo' },
        { id: 'm2', name: 'Jennie' },
        { id: 'm3', name: 'Rosé' },
        { id: 'm4', name: 'Lisa' },
      ],
    },
    {
      id: 'i-dle',
      name: 'i-dle',
      aliases: ['i-dle', '(g)i-dle', 'gidle', '(여자)아이들', '여자아이들'],
      members: [
        { id: 'm1', name: 'Miyeon' },
        { id: 'm2', name: 'Minnie' },
        { id: 'm3', name: 'Soyeon' },
        { id: 'm4', name: 'Yuqi' },
        { id: 'm5', name: 'Shuhua' },
      ],
    },
    {
      id: 'stayc',
      name: 'STAYC',
      aliases: ['stayc', '스테이씨'],
      members: [
        { id: 'm1', name: 'Sumin' },
        { id: 'm2', name: 'Sieun' },
        { id: 'm3', name: 'Isa' },
        { id: 'm4', name: 'Seeun' },
        { id: 'm5', name: 'Yoon' },
        { id: 'm6', name: 'J' },
      ],
    },
    {
      id: 'hearts2hearts',
      name: 'Hearts2Hearts',
      aliases: ['hearts2hearts', '하츠투하츠', 'h2h'],
      members: [
        { id: 'm1', name: 'Carmen' },
        { id: 'm2', name: 'Jiwoo' },
        { id: 'm3', name: 'Yuha' },
        { id: 'm4', name: 'Stella' },
        { id: 'm5', name: 'Juun' },
        { id: 'm6', name: 'A-na' },
        { id: 'm7', name: 'Ian' },
        { id: 'm8', name: 'Ye-on' },
      ],
    },
    {
      id: 'kiss-of-life',
      name: 'KISS OF LIFE',
      aliases: ['kiss of life', '키스오브라이프', '키스 오브 라이프', 'kiof'],
      members: [
        { id: 'm1', name: 'Julie' },
        { id: 'm2', name: 'Natty' },
        { id: 'm3', name: 'Belle' },
        { id: 'm4', name: 'Haneul' },
      ],
    },
    {
      id: 'fromis-9',
      name: 'fromis_9',
      aliases: ['fromis_9', 'fromis 9', '프로미스나인'],
      members: [
        { id: 'm1', name: 'Hayoung' },
        { id: 'm2', name: 'Jiwon' },
        { id: 'm3', name: 'Chaeyoung' },
        { id: 'm4', name: 'Nagyung' },
        { id: 'm5', name: 'Jiheon' },
      ],
    },
    {
      id: 'kep1er',
      name: 'Kep1er',
      aliases: ['kep1er', '케플러'],
      members: [
        { id: 'm1', name: 'Yujin' },
        { id: 'm2', name: 'Xiaoting' },
        { id: 'm3', name: 'Chaehyun' },
        { id: 'm4', name: 'Dayeon' },
        { id: 'm5', name: 'Hikaru' },
        { id: 'm6', name: 'Bahiyyih' },
      ],
    },
    {
      id: 'viviz',
      name: 'VIVIZ',
      aliases: ['viviz', '비비지'],
      members: [
        { id: 'm1', name: 'Eunha' },
        { id: 'm2', name: 'SinB' },
        { id: 'm3', name: 'Umji' },
      ],
    },
  ];

  // Groups without a built-in roster. Knowing the name helps find the song in a title.
  const OTHER_GROUPS = [
    ["Girls' Generation", "girls' generation", 'girls generation', 'snsd', '소녀시대'],
    ['tripleS', '트리플에스'],
    ['Billlie', '빌리'],
    ['BADVILLAIN', '배드빌런'],
    ['UNIS', '유니스'],
    ['H1-KEY', '하이키'],
    ['ALLDAY PROJECT', '올데이 프로젝트'],
    ['MAMAMOO', '마마무'],
    ['OH MY GIRL', '오마이걸'],
    ['Apink', '에이핑크'],
    ['Dreamcatcher', '드림캐쳐'],
    ['Weki Meki', '위키미키'],
    ['EVERGLOW', '에버글로우'],
    ['PURPLE KISS', '퍼플키스'],
    ['Lapillus', '라필루스'],
    ['LOONA', '이달의 소녀'],
    ['GFRIEND', '여자친구'],
    ['IZ*ONE', '아이즈원'],
    ['BTS', '방탄소년단'],
    ['SEVENTEEN', '세븐틴'],
    ['Stray Kids', '스트레이 키즈', '스트레이키즈'],
    ['TOMORROW X TOGETHER', 'txt', '투모로우바이투게더'],
    ['ENHYPEN', '엔하이픈'],
    ['ATEEZ', '에이티즈'],
    ['NCT DREAM', '엔시티 드림'],
    ['NCT WISH', '엔시티 위시'],
    ['NCT 127', '엔시티 127'],
    ['RIIZE', '라이즈'],
    ['ZEROBASEONE', '제로베이스원'],
    ['BOYNEXTDOOR', '보이넥스트도어'],
    ['TWS', '투어스'],
    ['CORTIS', '코르티스'],
    ['THE BOYZ', '더보이즈'],
    ['MONSTA X', '몬스타엑스'],
    ['SHINee', '샤이니'],
    ['EXO', '엑소'],
  ].map(([name, ...aliases]) => ({ id: '', name, aliases: [name, ...aliases] }));

  // Everyday English words that only mean the group when written exactly like this
  const EXACT_CASE_ALIASES = {
    twice: 'TWICE',
    seventeen: 'SEVENTEEN',
    'kiss of life': 'KISS OF LIFE',
    'oh my girl': 'OH MY GIRL',
    'purple kiss': 'PURPLE KISS',
    'red velvet': 'Red Velvet',
    dreamcatcher: 'Dreamcatcher',
  };

  const SHOW_PATTERNS = [
    { name: 'Show! Music Core', latin: ['show! music core', 'show music core', 'music core'], hangul: ['쇼! 음악중심', '음악중심', '음중'] },
    { name: 'M Countdown', latin: ['m countdown', 'mcountdown', 'm! countdown'], hangul: ['엠카운트다운', '엠카'] },
    { name: 'Music Bank', latin: ['music bank', 'musicbank'], hangul: ['뮤직뱅크', '뮤뱅'] },
    { name: 'Inkigayo', latin: ['inkigayo'], hangul: ['인기가요'] },
    { name: 'Studio Choom', latin: ['studio choom', 'be original'], hangul: ['스튜디오 춤'] },
    { name: 'Show Champion', latin: ['show champion'], hangul: ['쇼 챔피언', '쇼챔피언', '쇼챔'] },
    { name: 'The Show', latin: ['the show'], hangul: ['더 쇼', '더쇼'] },
    { name: 'Relay Dance', latin: ['relay dance'], hangul: ['릴레이댄스', '릴레이 댄스'] },
    { name: 'Simply K-Pop', latin: ['simply k-pop'], hangul: ['심플리케이팝'] },
    { name: 'Official MV', latin: ['official mv', 'official m/v', 'official music video', 'music video', 'm/v'], hangul: ['뮤직비디오'] },
  ];

  // =========================================================================
  // 2. Pure Helpers & Math
  // =========================================================================
  function clamp(val, min, max) {
    return Math.min(max, Math.max(min, val));
  }

  function escapeRegExp(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function normalizeText(str) {
    if (typeof str !== 'string') return '';
    return str.normalize('NFKC').toLowerCase();
  }

  function hasLatinChars(str) {
    return /[a-z0-9]/i.test(str);
  }

  function hasHangulChars(str) {
    return /[\uac00-\ud7af\u1100-\u11ff\u3130-\u318f]/.test(str);
  }

  function matchesAlias(normalizedText, rawAlias) {
    const alias = normalizeText(rawAlias).trim();
    if (!alias) return false;
    if (hasHangulChars(alias) && !hasLatinChars(alias)) {
      return normalizedText.includes(alias);
    }
    const pattern = new RegExp(`(?<![a-z0-9])${escapeRegExp(alias)}(?![a-z0-9])`, 'i');
    return pattern.test(normalizedText);
  }

  function isValidCalendarDate(year, month, day) {
    if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return false;
    if (year < 2000 || year > 2099) return false;
    if (month < 1 || month > 12) return false;
    if (day < 1 || day > 31) return false;
    const d = new Date(Date.UTC(year, month - 1, day));
    return d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day;
  }

  function formatIsoDate(year, month, day) {
    return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }

  function extractDateFromText(rawText) {
    const text = (typeof rawText === 'string' ? rawText : '').normalize('NFKC');
    // YYYY.MM.DD, YYYY-MM-DD, YYYY/MM/DD
    const fullRegex = /(?<!\d)(20\d{2})[./-](\d{1,2})[./-](\d{1,2})(?!\d)/g;
    let m;
    while ((m = fullRegex.exec(text)) !== null) {
      const y = Number(m[1]);
      const mo = Number(m[2]);
      const d = Number(m[3]);
      if (isValidCalendarDate(y, mo, d)) {
        return { value: formatIsoDate(y, mo, d), confidence: 'high', raw: m[0] };
      }
    }
    // YYYYMMDD
    const longRegex = /(?<!\d)(20\d{2})(\d{2})(\d{2})(?!\d)/g;
    while ((m = longRegex.exec(text)) !== null) {
      const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
      if (isValidCalendarDate(y, mo, d)) {
        return { value: formatIsoDate(y, mo, d), confidence: 'high', raw: m[0] };
      }
    }
    // YYMMDD (6 digits not surrounded by digits)
    const compactRegex = /(?<!\d)(\d{2})(\d{2})(\d{2})(?!\d)/g;
    while ((m = compactRegex.exec(text)) !== null) {
      const yy = Number(m[1]);
      const mo = Number(m[2]);
      const d = Number(m[3]);
      const y = 2000 + yy;
      if (isValidCalendarDate(y, mo, d)) {
        return { value: formatIsoDate(y, mo, d), confidence: 'high', raw: m[0] };
      }
    }
    return { value: '', confidence: 'none', raw: '' };
  }

  // =========================================================================
  // 3. Parser (Pure)
  // =========================================================================
  function parseShow(rawTitle, rawChannel) {
    const normTitle = normalizeText(rawTitle);
    const normChannel = normalizeText(rawChannel);
    for (const show of SHOW_PATTERNS) {
      const allAliases = show.latin.concat(show.hangul);
      for (const alias of allAliases) {
        if (matchesAlias(normTitle, alias)) {
          return { value: show.name, confidence: 'high' };
        }
      }
    }
    for (const show of SHOW_PATTERNS) {
      const allAliases = show.latin.concat(show.hangul);
      for (const alias of allAliases) {
        if (matchesAlias(normChannel, alias)) {
          return { value: show.name, confidence: 'medium' };
        }
      }
    }
    // Standalone MV fallback (word boundary so "mve" doesn't match)
    if (/(?<![a-z0-9])mv(?![a-z0-9])/i.test(normTitle)) {
      return { value: 'Official MV', confidence: 'medium' };
    }
    return { value: '', confidence: 'none' };
  }

  // Position of a group's alias in the text, or -1
  function findAlias(rawText, rawAlias) {
    const alias = normalizeText(rawAlias).trim();
    if (!alias) return -1;
    const exact = Object.hasOwn(EXACT_CASE_ALIASES, alias) ? EXACT_CASE_ALIASES[alias] : '';
    const text = (typeof rawText === 'string' ? rawText : '').normalize('NFKC');
    if (exact) return text.search(new RegExp(`(?<![A-Za-z0-9])${escapeRegExp(exact)}(?![A-Za-z0-9])`));
    const lower = text.toLowerCase();
    if (hasHangulChars(alias) && !hasLatinChars(alias)) return lower.indexOf(alias);
    return lower.search(new RegExp(`(?<![a-z0-9])${escapeRegExp(alias)}(?![a-z0-9])`));
  }

  function groupAliases(group) {
    return Array.isArray(group.aliases) && group.aliases.length > 0 ? group.aliases : [group.name];
  }

  // The group named first wins, so a cover isn't credited to the original artist.
  // Rosters come before OTHER_GROUPS, and only they give an id.
  function parseGroup(rawTitle, rawChannel, rosters) {
    const list = (Array.isArray(rosters) ? rosters : DEFAULT_ROSTERS).concat(OTHER_GROUPS);
    for (const [text, confidence] of [[rawTitle, 'high'], [rawChannel, 'medium']]) {
      let best = null;
      for (const group of list) {
        for (const alias of groupAliases(group)) {
          const at = findAlias(text, alias);
          if (at < 0) continue;
          if (!best || at < best.at || (at === best.at && alias.length > best.len)) best = { group, at, len: alias.length };
        }
      }
      if (best) {
        const { id, name } = best.group;
        return { id, value: name, aliases: [name, ...groupAliases(best.group)], confidence };
      }
    }
    return { id: '', value: '', aliases: [], confidence: 'none' };
  }

  function stripOuterUnbalancedParens(str) {
    let s = str;
    // Only trim unmatched leading '(' or trailing ')' so balanced titles like "Cherish (My Love)" stay intact
    const count = (ch) => {
      let n = 0;
      for (const c of s) if (c === ch) n++;
      return n;
    };
    while (s.endsWith(')') && count(')') > count('(')) s = s.slice(0, -1).trim();
    while (s.startsWith('(') && count('(') > count(')')) s = s.slice(1).trim();
    return s;
  }

  function cleanSongCandidate(str) {
    let s = str.normalize('NFKC').trim();
    // Remove leading/trailing separators & quotes, preserving parentheses for balanced check below
    s = s.replace(/^[\s\-–—|:[\]'‘’"“”]+|[\s\-–—|:[\]'‘’"“”]+$/g, '');
    // Strip trailing tags like Official MV, M/V, 4K, Fancam, Inkigayo, date
    // Note: JS \b does not work around Hangul, so strip Hangul suffixes separately.
    s = s.replace(/\s+\b(official\s*m\/?v|official\s*music\s*video|m\/?v|mv|4k|8k|hd|fancam|(?:(?:comeback|special|encore|debut)\s+)?stage|performance|live|full\s*cam)\b.*$/i, '');
    s = s.replace(/(?:^|\s)(직캠|페이스캠)(?:\s|$).*$/i, '');
    s = s.replace(/\s*\|\s*.*$/, '');
    s = s.replace(/\s*\(@[^)]+\)\s*$/, '');
    s = s.replace(/^[\s\-–—|:[\]'‘’"“”]+|[\s\-–—|:[\]'‘’"“”]+$/g, '');
    s = stripOuterUnbalancedParens(s);
    // Strip wrapping empty or leftover outer parens around nothing, then re-trim separators
    s = s.replace(/\(\s*\)$/g, '').trim();
    s = s.replace(/^[\s\-–—|:[\]'‘’"“”]+|[\s\-–—|:[\]'‘’"“”]+$/g, '');
    return s.trim();
  }

  function extractQuotedSongCandidates(text) {
    const out = [];
    // Paired quote patterns: avoid opening a single-quote match on an apostrophe inside a word (e.g. "aespa's")
    const patterns = [
      /(?<![a-z0-9])'([^']{2,48})'(?![a-z0-9])/gi,
      /"([^"]{2,48})"/g,
      /‘([^’]{2,48})’/g,
      /“([^”]{2,48})”/g,
      /「([^」]{2,48})」/g,
      /『([^』]{2,48})』/g,
    ];
    for (const re of patterns) {
      let m;
      while ((m = re.exec(text)) !== null) {
        out.push({ value: m[1], index: m.index });
      }
    }
    out.sort((a, b) => a.index - b.index);
    return out.map((x) => x.value);
  }

  // Words that describe the video. A phrase made only of these isn't a song.
  const LABEL_WORDS = /^(?:official|full|special|comeback|hot|debut|encore|relay|solo|live|performance|dance|lyrics?|music|stage|practice|video|ver\.?|version|clip|cam|focused|unfiltered|mirrored|choreography)$/i;
  const SURE_LABEL_WORDS = /^(?:m\/?v|fancam|teaser|trailer|visualizer|showcase|vlog|diy|tutorial|unboxing|reaction|podcast|interview|4k|8k|u?hd|\d+p|\d+fps|ep\.?\d*|최초|공개|컴백|데뷔|스페셜|스테이지|무대|직캠|페이스캠|풀캠|세로|방송|1위|앵콜|교차편집)$/i;

  // One ordinary word such as "Encore" or "Debut" may be a real song, so it needs company
  function isLabel(text) {
    const words = text.split(/[\s·:!#,.]+/).filter(Boolean);
    if (words.length === 0) return true;
    if (/^(?:kbs|mbc|sbs|mnet|jtbc|arirang)(?:\s|$)/i.test(text) && words.length <= 5) return true;
    const sure = words.some((w) => SURE_LABEL_WORDS.test(w));
    return (sure || words.length > 1) && words.every((w) => SURE_LABEL_WORDS.test(w) || LABEL_WORDS.test(w) || /^\d+$/.test(w));
  }

  function hasShow(text) {
    const norm = normalizeText(text);
    return SHOW_PATTERNS.some((sp) => sp.latin.concat(sp.hangul).some((alias) => matchesAlias(norm, alias)));
  }

  function parseSong(rawTitle, groupMatch, dateMatch, rawChannel) {
    const none = { value: '', confidence: 'none' };
    if (!rawTitle || typeof rawTitle !== 'string') return none;
    const hasGroup = (text) => groupMatch.aliases.some((alias) => findAlias(text, alias) >= 0);
    const isSong = (text) => Boolean(text) && text.length <= 48 && !hasGroup(text) && !hasShow(text) && !isLabel(text);
    // Drops labels in brackets, then tidies the rest. Text naming the group comes back empty.
    const stripTrailingShow = (str) => {
      let s = str.trim();
      for (const sp of SHOW_PATTERNS) {
        for (const alias of sp.latin.concat(sp.hangul)) {
          const re = new RegExp(`\\s+(?:(?:sbs|kbs|mbc|mnet|jtbc|arirang)\\s+)?${escapeRegExp(alias)}$`, 'i');
          const next = s.replace(re, '').trim();
          if (next && next !== s) return next;
        }
      }
      return s;
    };
    const clean = (text) => {
      const bare = text.replace(/\(([^()]*)\)/g, (all, inner) => {
        const t = inner.trim();
        return isLabel(t) || hasShow(t) || hasGroup(t) || /^(?:live|official|performance|encore|relay|full\s*cam|selfie\s*cam|fan\s*cam)$/i.test(t) || /^(?:feat|ft|prod|with)\b/i.test(t) ? ' ' : all;
      });
      if (hasGroup(bare)) return '';
      return stripTrailingShow(cleanSongCandidate(bare).replace(/\s+/g, ' '));
    };

    let text = rawTitle.normalize('NFKC');
    if (dateMatch && dateMatch.raw) text = text.replace(dateMatch.raw, ' ');
    // Trailing hashtags and "@show" credits
    text = text.replace(/(?<=[^\s\-–—|:]\s+)#.*$/, '').replace(/\s\(?@(?!.*\s[-–—]\s).*$/, '');

    // Pattern 1: a quoted song title
    for (const quoted of extractQuotedSongCandidates(text)) {
      const song = clean(quoted);
      if (!isLabel(quoted.trim()) && isSong(song)) return { value: song, confidence: 'high' };
    }

    // Pattern 2: "Group - Song" or "Song - Group", between "|" separators
    const songFirst = /\[music bank\]\s*(?:\||$)/i.test(text) || /kbs world/i.test(rawChannel || '');
    const sections = text
      .replace(/【[^】]*】|《[^》]*》/g, ' ')
      .replace(/\[([^\]]*)\]/g, (all, inner) => (hasGroup(inner) && /\s[-–—]\s/.test(inner) ? ` ${inner} ` : ' '))
      .split(/\s*[|ㅣ]\s*|\sl\s/)
      .map((part) => part.split(/\s[-–—]\s/));
    const known = Boolean(groupMatch.value) && hasGroup(text);
    if (!known) {
      // Either the channel is the group's, or nobody we know is named
      const songs = (sections.find((x) => x.length > 1) || []).map(clean).filter(isSong);
      if (songs.length === 0 || (songs.length === 1 && !groupMatch.value)) return none;
      return { value: songFirst || songs.length === 1 ? songs[0] : songs[1], confidence: 'medium' };
    }
    const own = sections.find((x) => x.length > 1 && x.some(hasGroup));
    let parts = own || [];
    // "Group | Song | Show" only counts when something says this is a performance
    if (!own && (hasShow(rawTitle) || (dateMatch && dateMatch.raw))) parts = sections.flat();
    const song = parts.map(clean).find(isSong);
    return song ? { value: song, confidence: 'medium' } : none;
  }

  // YouTube gives a plain date or a timestamp. A timestamp becomes the viewer's local date.
  function uploadDateToIso(raw) {
    const text = typeof raw === 'string' ? raw : '';
    const m = text.match(/^(\d{4})-(\d{2})-(\d{2})(T.+)?$/);
    if (!m) return '';
    let [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
    if (m[4]) {
      const at = new Date(text);
      if (Number.isNaN(at.getTime())) return '';
      [y, mo, d] = [at.getFullYear(), at.getMonth() + 1, at.getDate()];
    }
    return isValidCalendarDate(y, mo, d) ? formatIsoDate(y, mo, d) : '';
  }

  function chooseDate(parsed, uploadDate, source) {
    if (source !== 'upload' && parsed.date) return { date: parsed.date, dateConfidence: parsed.dateConfidence };
    if (source !== 'title-only' && uploadDate) return { date: uploadDate, dateConfidence: 'upload' };
    return { date: '', dateConfidence: 'none' };
  }

  // Where the separate window goes. `page` is the YouTube window and `screen` its monitor.
  function popoutRect(position, place, page, screen) {
    const w = place ? place.w : Math.min(1360, screen.w - 40);
    const h = place ? place.h : Math.min(940, screen.h - 80);
    if (position === 'remember' && place && Number.isFinite(place.x)) return { x: place.x, y: place.y, w, h };
    return {
      x: Math.round(clamp(page.x + page.w - w - 20, screen.x, Math.max(screen.x, screen.x + screen.w - w))),
      y: Math.round(screen.y + 40),
      w,
      h,
    };
  }

  // Times a burst grabs: mostly before the key press, because people react late
  function burstTimes(now, count, spacingSec, duration) {
    const last = Number.isFinite(duration) && duration > 0 ? duration : Infinity;
    const times = [];
    for (let i = 0; i < count; i++) {
      const t = clamp(now + (i - (count - 2)) * spacingSec, 0, last);
      if (!times.includes(t)) times.push(t);
    }
    return times;
  }

  // The moments a whole stage is captured at. A long video gets them further apart, so it stays
  // within a number of pictures someone can sort.
  const MAX_STAGE_MOMENTS = 200;
  function stageMoments(from, duration, every) {
    const length = duration - 1 - from; // The very end would start the next video
    if (!(length > 0)) return { step: every, times: [] };
    const step = Math.max(every, length / MAX_STAGE_MOMENTS);
    const count = Math.max(1, Math.floor(length / step));
    return { step, times: Array.from({ length: count }, (_, i) => from + (i + 0.5) * Math.min(step, length)) };
  }

  // Leaves out moments that already have a picture, so a stopped capture goes on where it was
  function momentsLeft(times, step, taken) {
    return times.filter((t) => !taken.some((x) => Math.abs(x - t) < step / 2));
  }

  // How soft a picture is, from 0 (crisp) to 1 (blurry), by how little changes when it is blurred
  // again. Unlike counting edges, this doesn't mistake a close-up on a plain background for a blurry shot.
  function softnessOf(rgba, width, height) {
    const grey = new Float32Array(width * height);
    for (let i = 0; i < grey.length; i++) grey[i] = rgba[i * 4] * 0.299 + rgba[i * 4 + 1] * 0.587 + rgba[i * 4 + 2] * 0.114;
    const along = (step, length, nextLine, lines) => {
      let all = 0;
      let lost = 0;
      for (let line = 0; line < lines; line++) {
        const start = line * nextLine;
        let sum = 0;
        for (let i = 0; i < 9; i++) sum += grey[start + i * step];
        let before = sum / 9;
        for (let i = 5; i < length - 4; i++) {
          sum += grey[start + (i + 4) * step] - grey[start + (i - 5) * step];
          const change = Math.abs(grey[start + i * step] - grey[start + (i - 1) * step]);
          all += change;
          lost += Math.max(0, change - Math.abs(sum / 9 - before));
          before = sum / 9;
        }
      }
      return all > 0 ? 1 - lost / all : 1;
    };
    return (along(1, width, width, height) + along(width, height, 1, width)) / 2;
  }

  // The softest a picture of this stage may be. Videos differ, so it follows the shots seen so far.
  function softLimit(seen, keep) {
    if (keep === 'all') return Infinity;
    if (seen.length < 3) return 0.6;
    const middle = [...seen].sort((a, b) => a - b)[Math.floor(seen.length / 2)];
    return Math.max(keep === 'sharpest' ? 0.35 : 0.5, middle + (keep === 'sharpest' ? 0.05 : 0.15));
  }

  function hotkeyLabel(hk) {
    const names = { Backslash: '\\', Backquote: '`', BracketLeft: '[', BracketRight: ']', Semicolon: ';', Quote: "'", Slash: '/' };
    const key = names[hk.code] || hk.code.replace(/^(Key|Digit)/, '');
    return [hk.ctrl && 'Ctrl', hk.alt && 'Alt', hk.shift && 'Shift', key].filter(Boolean).join('+');
  }

  function renameTags(tags) {
    return Array.isArray(tags) ? [...new Set(tags.map((t) => (Object.hasOwn(RENAMED_TAGS, t) ? RENAMED_TAGS[t] : t)))] : [];
  }

  function parseVideoTitle(rawTitle, rawChannel, rosters) {
    const title = typeof rawTitle === 'string' ? rawTitle : '';
    const channel = typeof rawChannel === 'string' ? rawChannel : '';
    const date = extractDateFromText(title);
    const show = parseShow(title, channel);
    const group = parseGroup(title, channel, rosters);
    const song = parseSong(title, group, date, channel);
    return {
      groupId: group.id,
      group: group.value,
      groupConfidence: group.confidence,
      song: song.value,
      songConfidence: song.confidence,
      show: show.value,
      showConfidence: show.confidence,
      date: date.value,
      dateConfidence: date.confidence,
    };
  }

  // =========================================================================
  // 4. Looks (Pure). The panel wears them here, and the app draws cards in them.
  // =========================================================================
  const LOOK_LAYOUTS = ['lookbook', 'photocard', 'musicshow'];

  // =========================================================================
  // 6. Scores (Pure). Earlier sessions have them, and picture details list them.
  // =========================================================================
  function normalizeScore(score) {
    if (score === null || score === undefined || score === '') return null;
    const num = Number(score);
    if (!Number.isFinite(num)) return null;
    const stepped = Math.round(num * 2) / 2;
    return clamp(stepped, 1.0, 10.0);
  }

  function scoreToTier(score) {
    const s = normalizeScore(score);
    if (s === null) return null;
    for (const t of ['S', 'A', 'B', 'C']) if (s >= tierCuts[t]) return t;
    return 'D';
  }

  // =========================================================================
  // 7. Schema Migrations & Retention Logic (Pure)
  // =========================================================================
  function migrateSession(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const s = { ...raw };
    if (!s.schemaVersion || s.schemaVersion < 1) {
      s.schemaVersion = 1;
    }
    if (!Number.isInteger(s.revision) || s.revision < 1) s.revision = 1;
    if (!s.status) s.status = 'draft';
    s.pinned = Boolean(s.pinned);
    if (!s.meta || typeof s.meta !== 'object') {
      s.meta = { show: '', date: '', song: '', era: '', outfitName: '', videoTitle: '', manualFields: [] };
    }
    s.meta.era = typeof s.meta.era === 'string' ? s.meta.era.trim().slice(0, 40) : '';
    s.meta.outfitName = typeof s.meta.outfitName === 'string' ? s.meta.outfitName.trim().slice(0, 24) : '';
    if (!Array.isArray(s.meta.manualFields)) s.meta.manualFields = [];
    if (!Array.isArray(s.order)) s.order = [];
    if (!s.members || typeof s.members !== 'object') s.members = {};
    for (const m of Object.values(s.members)) {
      if (m && Array.isArray(m.tags)) m.tags = renameTags(m.tags);
      if (m) m.favorite = Boolean(m.favorite);
    }
    if (!Array.isArray(s.staging)) s.staging = [];
    if (!s.createdAt) s.createdAt = Date.now();
    if (!s.updatedAt) s.updatedAt = s.createdAt;
    if (IN_APP) tidyPictures(s);
    return s;
  }

  // Each outfit in a video is its own session. The first is stored under the video's ID, later ones
  // under `ID~2`, `ID~3` and so on. YouTube IDs never contain a `~`.
  function videoOf(sessionId) {
    return String(sessionId || '').split('~')[0];
  }

  function outfitNumber(sessionId) {
    return Number(String(sessionId || '').split('~')[1]) || 1;
  }

  function outfitId(videoId, number) {
    return number > 1 ? `${videoOf(videoId)}~${number}` : videoOf(videoId);
  }

  // Custom outfit name if set, otherwise 'Outfit 2' and up (first has no label by default).
  function outfitLabel(s) {
    const custom = s && s.meta && typeof s.meta.outfitName === 'string' ? s.meta.outfitName.trim() : '';
    if (custom) return custom;
    const n = outfitNumber(s && s.videoId);
    return n > 1 ? `Outfit ${n}` : '';
  }

  function watchUrl(sessionId) {
    return `https://www.youtube.com/watch?v=${encodeURIComponent(videoOf(sessionId))}`;
  }

  // Names match whatever their capitals, width or stray spaces
  function nameKey(name) {
    return normalizeText(name || '').trim();
  }

  // The group's own spelling of a name, or the name itself when nobody in the group uses it
  function linkedName(name, roster) {
    const key = nameKey(name);
    const members = (roster && roster.members) || [];
    const found = key && (members.find((m) => nameKey(m.name) === key) ||
      members.find((m) => (m.aliases || []).some((a) => nameKey(a) === key)));
    return found ? found.name : String(name || '').trim();
  }

  // Links a spelling to one member. A spelling belongs to one member at a time.
  function addAlias(roster, member, spelling) {
    const name = String(spelling || '').trim();
    const key = nameKey(name);
    if (!key || roster.members.some((m) => nameKey(m.name) === key)) return false;
    for (const m of roster.members) {
      if (m.aliases) m.aliases = m.aliases.filter((a) => nameKey(a) !== key);
    }
    member.aliases = [...(member.aliases || []), name];
    return true;
  }

  // Keeps only setup settings with a valid value
  function pickSetupValues(source, keys = SETUP_KEYS) {
    const out = {};
    for (const key of keys) {
      const value = source[key];
      const opts = SETTING_OPTIONS[key];
      if (opts) {
        if (opts.some(([v]) => v === value)) out[key] = value;
      } else if (IN_APP && isCardValue(key, value)) out[key] = value;
    }
    return out;
  }

  function setupMatches(settings, values) {
    return Object.entries(values).every(([key, value]) => settings[key] === value);
  }

  // Cutoffs run from S down to C in half points, each at least half a point under the one above
  function normalizeTierCuts(raw) {
    const out = {};
    let ceiling = 10;
    const tiers = ['S', 'A', 'B', 'C'];
    tiers.forEach((t, i) => {
      const floor = 1.5 + (tiers.length - 1 - i) * 0.5;
      const num = Number(raw && raw[t]);
      const value = Number.isFinite(num) && num > 0 ? Math.round(num * 2) / 2 : DEFAULT_TIER_CUTS[t];
      out[t] = clamp(value, floor, ceiling);
      ceiling = out[t] - 0.5;
    });
    return out;
  }

  function setTierCuts(cuts) {
    tierCuts = cuts ? normalizeTierCuts(cuts) : DEFAULT_TIER_CUTS;
  }

  function migrateSettings(raw) {
    const base = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
    if (!raw || typeof raw !== 'object') return base;
    const out = { ...base, ...raw };
    out.schemaVersion = SCHEMA_VERSION;
    out.hotkeys = {
      ...base.hotkeys,
      ...(raw.hotkeys || {}),
    };
    for (const [key, hotkey] of Object.entries(base.hotkeys)) {
      if (typeof hotkey === 'object') out.hotkeys[key] = { ...hotkey, ...((raw.hotkeys && raw.hotkeys[key]) || {}) };
    }
    out.autoDeleteSessions = Boolean(out.autoDeleteSessions);
    out.maxSessions = clamp(Number(out.maxSessions) || 10, 1, 100);
    out.keepAllCaptures = Boolean(out.keepAllCaptures);
    out.burstForMembers = Boolean(out.burstForMembers);
    out.stageSend = Boolean(out.stageSend);
    out.autoSend = Boolean(out.autoSend);
    out.zipDetails = Boolean(out.zipDetails);
    out.videoMessages = Boolean(out.videoMessages);
    out.poppedOut = Boolean(out.poppedOut);
    delete out.popoutGeo; // Up to v0.4.0: could hold a spot the browser chose, and grew on every open
    const place = out.popoutPlace;
    out.popoutPlace = null;
    if (place && place.w >= 320 && place.h >= 320) {
      out.popoutPlace = { w: place.w, h: place.h };
      if (Number.isFinite(place.x) && Number.isFinite(place.y)) Object.assign(out.popoutPlace, { x: place.x, y: place.y });
    }
    for (const [key, opts] of Object.entries(SETTING_OPTIONS)) {
      if (!opts.some(([value]) => value === out[key])) out[key] = base[key];
    }
    out.startWithRoster = Boolean(out.startWithRoster);
    out.tierCuts = out.tierCuts ? normalizeTierCuts(out.tierCuts) : null;
    out.setups = (Array.isArray(out.setups) ? out.setups : [])
      .filter((x) => x && typeof x.name === 'string' && x.name.trim() && x.values && typeof x.values === 'object')
      .map((x) => ({ name: x.name.trim().slice(0, 40), values: IN_APP ? pickSetupValues(x.values) : { ...x.values } }))
      .slice(0, MAX_SETUPS);
    // The script leaves the app's settings as they are stored
    if (IN_APP) cleanCardSettings(out);
    return out;
  }

  // Captures taken while "Keep every capture" is on get a `k-` id. Cleanup never removes them,
  // even after the setting is turned off. They go only when the person deletes them.
  function isKeptFrameId(id) {
    return String(id).startsWith('k-');
  }

  function activeSessionMembers(s) {
    if (!s || !s.members) return [];
    if (Array.isArray(s.order) && s.order.length > 0) {
      return s.order.map((id) => s.members[id]).filter(Boolean);
    }
    return Object.values(s.members).filter(Boolean);
  }

  function hasKeptFrames(s) {
    return (
      activeSessionMembers(s).some((m) => isKeptFrameId(m.frameId)) ||
      (s.staging || []).some((x) => x && isKeptFrameId(x.frameId))
    );
  }

  // True for a session that was created automatically and never used
  function isUntouchedSession(s) {
    if (s.startedByUser || s.pinned || s.status === 'finalized') return false;
    if ((s.staging || []).length > 0 || ((s.meta && s.meta.manualFields) || []).length > 0) return false;
    return !activeSessionMembers(s).some(
      (m) => m.frameId || typeof m.score === 'number' || m.note || (m.tags || []).length > 0
    );
  }

  function selectSessionsToPrune(sessions, maxSessions, activeVideoId) {
    const limit = Math.max(1, Number(maxSessions) || 10);
    // Older versions saved a session for every video opened. Those shouldn't push out real ones.
    const untouched = sessions.filter((s) => s.videoId !== activeVideoId && isUntouchedSession(s));
    const real = sessions.filter((s) => !untouched.includes(s));
    const prunable = real
      .filter((s) => s.status !== 'finalized' && !s.pinned && s.videoId !== activeVideoId && !hasKeptFrames(s))
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));

    const protectedCount = real.length - prunable.length;
    const keepPrunable = Math.max(0, limit - protectedCount);
    return [...untouched, ...prunable.slice(keepPrunable)].map((s) => s.videoId);
  }

  function findOrphanFrameIds(sessions, allFrameIds, protectedFrameIds) {
    const referenced = new Set(protectedFrameIds || []);
    for (const s of sessions) {
      for (const id of sessionFrameIds(s)) referenced.add(id);
    }
    return allFrameIds.filter((id) => !referenced.has(id));
  }

  // Frame ids are `f-<base36 ms timestamp>-<random>` (see genId).
  function isRecentFrameId(id, now, keepHours) {
    const m = /^f-([0-9a-z]+)-/.exec(String(id));
    return Boolean(m) && now - parseInt(m[1], 36) < keepHours * 60 * 60 * 1000;
  }

  function checkRevisionConflict(storedRevision, expectedRevision) {
    if (typeof storedRevision !== 'number' || typeof expectedRevision !== 'number') return false;
    return storedRevision > expectedRevision;
  }

  // Everything known about one capture. The saved session wins, because it has later edits;
  // `frame.info` covers captures whose session no longer refers to them.
  function describeCapture(frame, session, groupName) {
    const info = frame.info || {};
    const meta = (session && session.meta) || {};
    const activeMembers = activeSessionMembers(session);
    // The app can give a member several pictures, and has piles for the group and for skipped ones
    const sorted = ((session && session.sorted) || []).find((x) => x && x.frameId === frame.id);
    const member = (sorted ? session.members[sorted.to] : activeMembers.find((m) => m && m.frameId === frame.id)) || null;
    const staged = Boolean(session && Array.isArray(session.staging) && session.staging.some((x) => x && x.frameId === frame.id));
    const rated = member || info;
    const score = typeof rated.score === 'number' ? rated.score : null;
    const seconds = Math.max(0, Math.floor(Number(frame.time) || 0));
    return {
      id: frame.id,
      videoId: videoOf(frame.videoId),
      sessionId: session ? session.videoId : frame.videoId,
      outfit: outfitNumber(session ? session.videoId : frame.videoId),
      outfitName: meta.outfitName || '',
      videoUrl: `${watchUrl(frame.videoId)}&t=${seconds}s`,
      videoTitle: meta.videoTitle || info.videoTitle || '',
      time: Number(frame.time) || 0,
      capturedAt: new Date(frame.createdAt || 0).toISOString(),
      width: frame.width,
      height: frame.height,
      group: groupName || info.group || '',
      song: meta.song || info.song || '',
      show: meta.show || info.show || '',
      date: meta.date || info.date || '',
      member: (member && member.name) || (sorted && sorted.to === 'group' ? 'Group' : info.member) || '',
      place: member ? 'member' : sorted ? sorted.to : staged ? 'staging' : 'library',
      score,
      tier: score === null ? '' : scoreToTier(score),
      tags: renameTags(rated.tags),
      note: rated.note || '',
      favorite: Boolean(rated.favorite),
      crop: sorted ? ((session.crops || {})[frame.id] || null) : rated.crop ? { ...rated.crop } : null,
    };
  }

  // `createdTimes` are the captures not downloaded yet
  function isAutoDownloadDue(option, createdTimes, now) {
    if (option === 'off' || createdTimes.length === 0) return false;
    if (option.endsWith('m')) return now - Math.min(...createdTimes) >= parseInt(option, 10) * 60 * 1000;
    return createdTimes.length >= Number(option);
  }

  const CRC_TABLE = new Uint32Array(256).map((_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c;
  });

  function crc32(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }

  // Uncompressed ZIP layout (JPEGs don't shrink). Each file is { name, size, crc, date }.
  // Returns one local header per file, plus the directory that goes after the last file.
  function buildZipHeaders(files) {
    const ZIP_LIMIT = 0xffffffff;
    if (files.length > 65000) throw new Error('Too many captures for one ZIP. Export one video at a time.');
    const enc = new TextEncoder();
    const locals = [];
    const central = [];
    let offset = 0;
    for (const f of files) {
      const name = enc.encode(f.name);
      const d = f.date instanceof Date && !Number.isNaN(f.date.getTime()) ? f.date : new Date();
      const year = clamp(d.getFullYear(), 1980, 2107);
      const dosTime = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
      const dosDate = ((year - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
      const fill = (v, at) => {
        v.setUint16(at, 20, true); // Version needed
        v.setUint16(at + 2, 0x0800, true); // UTF-8 names
        v.setUint16(at + 4, 0, true); // Stored
        v.setUint16(at + 6, dosTime, true);
        v.setUint16(at + 8, dosDate, true);
        v.setUint32(at + 10, f.crc, true);
        v.setUint32(at + 14, f.size, true);
        v.setUint32(at + 18, f.size, true);
        v.setUint16(at + 22, name.length, true);
      };
      const local = new Uint8Array(30 + name.length);
      const lv = new DataView(local.buffer);
      lv.setUint32(0, 0x04034b50, true);
      fill(lv, 4);
      local.set(name, 30);
      locals.push(local);

      const entry = new Uint8Array(46 + name.length);
      const cv = new DataView(entry.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      fill(cv, 6);
      cv.setUint32(42, offset, true);
      entry.set(name, 46);
      central.push(entry);
      offset += local.length + f.size;
    }
    const centralSize = central.reduce((n, e) => n + e.length, 0);
    if (offset + centralSize > ZIP_LIMIT) {
      throw new Error('These captures are over 4 GB. Export one video at a time.');
    }
    const directory = new Uint8Array(centralSize + 22);
    let at = 0;
    for (const e of central) {
      directory.set(e, at);
      at += e.length;
    }
    const ev = new DataView(directory.buffer);
    ev.setUint32(at, 0x06054b50, true);
    ev.setUint16(at + 8, files.length, true);
    ev.setUint16(at + 10, files.length, true);
    ev.setUint32(at + 12, centralSize, true);
    ev.setUint32(at + 16, offset, true);
    return { locals, directory };
  }

  // =========================================================================
  // Packages: what this script hands to the Fit Rater app (Pure)
  // =========================================================================
  const PACKAGE_FORMAT = 'kfr-package';
  const PACKAGE_VERSION = 1;
  const PACKAGE_MAX_BYTES = 100 * 1024 * 1024; // Bigger moves are split into several packages

  // Settings that belong to one computer or to capturing, so they don't travel
  const LOCAL_SETTINGS = [
    'schemaVersion', 'poppedOut', 'popoutPlace', 'keepAllCaptures', 'autoDeleteSessions', 'maxSessions', 'autoDownload', 'autoSend',
  ];

  // Every picture a session refers to, with the ones the app added
  function sessionFrameIds(s) {
    const ids = Object.values((s && s.originals) || {});
    for (const x of (s && s.sorted) || []) if (x) ids.push(x.frameId);
    for (const m of Object.values((s && s.members) || {})) if (m) ids.push(m.frameId, m.originalFrameId);
    for (const item of (s && s.staging) || []) if (item) ids.push(item.frameId);
    return [...new Set(ids.filter(Boolean))];
  }

  // Splits a send into packages of a manageable size. `frames` are { id, size } to include.
  // A session comes with its first pictures, and pictures outside any session go last.
  function planPackages(sessions, frames, maxBytes) {
    const left = new Map(frames.map((f) => [f.id, f.size || 0]));
    const plans = [];
    let plan = null;
    let bytes = 0;
    const start = () => {
      plan = { sessions: [], frameIds: [] };
      bytes = 0;
      plans.push(plan);
    };
    const addFrame = (id) => {
      if (!left.has(id)) return;
      const size = left.get(id);
      if (plan.frameIds.length > 0 && bytes + size > maxBytes) start();
      plan.frameIds.push(id);
      bytes += size;
      left.delete(id);
    };
    start();
    for (const s of sessions) {
      if (bytes >= maxBytes) start();
      plan.sessions.push(s);
      sessionFrameIds(s).forEach(addFrame);
    }
    [...left.keys()].forEach(addFrame);
    return plans.filter((p) => p.sessions.length > 0 || p.frameIds.length > 0);
  }

  // =========================================================================
  // App only: rating, cards, history and incoming packages (Pure)
  // build-app.js puts this file at the end of the userscript's core.
  // =========================================================================
  Object.assign(SETTING_OPTIONS, {
    cardTheme: [
      ['violet', 'Violet'],
      ['rose', 'Rose'],
      ['sky', 'Sky'],
      ['mint', 'Mint'],
      ['gold', 'Gold'],
      ['light', 'Light'],
      ['custom', 'Custom'],
    ],
    photoSize: [
      ['standard', 'Standard'],
      ['big', 'Big photos'],
    ],
    lookColors: [
      ['own', 'Original'],
      ['photo', 'From the top photo'],
    ],
    // How several pictures of one member share their box, and how many there are
    cardArrange: [
      ['side', 'Side by side'],
      ['main', 'Main and small'],
      ['film', 'Film strip'],
      ['one', 'One'],
    ],
    cardPictures: [
      [3, '3'],
      [1, '1'],
      [2, '2'],
      [4, '4'],
      [5, '5'],
    ],
    cardColumns: [
      [0, 'Automatic'],
      [1, '1 column'],
      [2, '2 columns'],
      [3, '3 columns'],
      [4, '4 columns'],
      [5, '5 columns'],
    ],
    capturesLayout: [
      ['auto', 'Same as the look'],
      ['lookbook', 'Lookbook'],
      ['photocard', 'Photocards'],
      ['musicshow', 'Music show'],
    ],
  });

  // The part of a setup that belongs to the card. Export presets save and apply only these.
  const CARD_SETUP_KEYS = ['cardLayout', 'cardAspect', 'cardStory', 'cardGroup', 'cardEach', 'cardArrange', 'cardPictures', 'cardTheme', 'photoSize', 'lookColors', 'customThemeBg', 'customThemeAccent', 'cardColumns', 'cardAccentFrame', 'cardWatermark', 'showVideoUrlOnCard', 'showRankStrip', 'showAverage', 'showMvp', 'showScores', 'showNotesOnCard', 'includeMissing', 'cardGap', 'cardRound', 'cardShare', 'cardBack', 'cardInk', 'cardMark'];
  // Undo on the Card page also covers these
  const CARD_UNDO_KEYS = [...CARD_SETUP_KEYS, 'ratingMode', 'cardFooter', 'cardEraBadge', 'handle'];
  // Smallest and largest: space between members, round corners, percent for the main picture (0 is the usual)
  const CARD_NUMBERS = { cardGap: [0, 60], cardRound: [0, 80], cardShare: [0, 85] };
  const CARD_COLORS = ['cardBack', 'cardInk', 'cardMark']; // '' is the look's own color
  SETUP_KEYS.push(...CARD_SETUP_KEYS);

  Object.assign(DEFAULT_SETTINGS, {
    guessWho: true, // Look for faces and suggest a member on Sort
    guessLimit: 'balanced', // 'strict' | 'balanced' | 'more'
    rememberFaces: false, // Opt-in: keep per-group face descriptions locally across stages
    cardAspect: '4:5',
    cardStory: false, // 9:16, apart from cardAspect because older versions only know two shapes
    cardGroup: false, // The group picture under the title
    cardEach: false, // One card per member
    ratingMode: 'score', // 'score' | 'tier'
    includeMissing: true,
    showNotesOnCard: true,
    handle: '',
    cardFooter: '',
    cardEraBadge: '',
    showAverage: true,
    showMvp: true,
    showScores: true,
    showRankStrip: false,
    cardAccentFrame: 'none',
    cardWatermark: false,
    cardGap: 0,
    cardRound: 0,
    cardShare: 0,
    cardBack: '',
    cardInk: '',
    cardMark: '',
    showVideoUrlOnCard: false,
    cardLayout: 'grid',
    customThemeBg: '#0f0f14',
    customThemeAccent: '#8b5cf6',
    tags: null, // null = DEFAULT_TAGS
    ...Object.fromEntries(['cardTheme', 'photoSize', 'lookColors', 'cardArrange', 'cardPictures', 'cardColumns', 'capturesLayout'].map((key) => [key, SETTING_OPTIONS[key][0][0]])),
  });
  DEFAULT_SETTINGS.hotkeys.rate = { code: 'KeyR', alt: true, shift: true, ctrl: false, enabled: true };

  function isCardValue(key, value) {
    if (key === 'cardAspect') return value === '4:5' || value === '1:1';
    if (key === 'cardLayout') return CARD_LAYOUTS.some(([v]) => v === value);
    if (key === 'cardAccentFrame') return Boolean(value) && normalizeAccentFrame(value) === value;
    if (key === 'customThemeBg' || key === 'customThemeAccent') return Boolean(value) && normalizeHexColor(value, '') === value;
    if (CARD_NUMBERS[key]) return Number.isFinite(value) && value === clamp(value, ...CARD_NUMBERS[key]);
    if (CARD_COLORS.includes(key)) return value === '' || normalizeHexColor(value, '') === value;
    return typeof value === 'boolean';
  }

  function cleanCardSettings(out) {
    if (Array.isArray(out.tags)) {
      const names = out.tags.filter((t) => typeof t === 'string').map((t) => t.trim().slice(0, MAX_TAG_LENGTH));
      out.tags = [...new Set(names.filter(Boolean))].slice(0, MAX_PRESET_TAGS);
    } else {
      out.tags = null;
    }
    for (const key of ['guessWho', 'rememberFaces', 'cardStory', 'cardGroup', 'cardEach', 'showAverage', 'showMvp', 'showScores', 'showRankStrip', 'cardWatermark', 'showVideoUrlOnCard', 'cardCaps', 'showNames']) out[key] = Boolean(out[key]);
    out.guessLimit = ['strict', 'balanced', 'more'].includes(out.guessLimit) ? out.guessLimit : 'balanced';
    out.cardFooter = typeof out.cardFooter === 'string' ? out.cardFooter.slice(0, 80) : '';
    out.cardEraBadge = normalizeEraBadge(out.cardEraBadge);
    out.cardAccentFrame = normalizeAccentFrame(out.cardAccentFrame);
    out.cardLayout = CARD_LAYOUTS.some(([v]) => v === out.cardLayout) ? out.cardLayout : 'grid';
    for (const key of [...Object.keys(CARD_NUMBERS), ...CARD_COLORS]) if (!isCardValue(key, out[key])) out[key] = DEFAULT_SETTINGS[key];
    out.customThemeBg = normalizeHexColor(out.customThemeBg, '#0f0f14');
    out.customThemeAccent = normalizeHexColor(out.customThemeAccent, '#8b5cf6');
    tidyPresets(out);
  }

  const DEFAULT_TAGS = [
    'Best fit',
    'Cute fit',
    'Cool fit',
    'Elegant',
    'Sporty',
    'Y2K',
    'Unique',
    'Colors',
    'Accessories',
    'Hair carries',
    'Makeup',
    'Styling',
    'Stage presence',
    'Needs work',
  ];

  const MAX_PRESET_TAGS = 40;
  const MAX_TAG_LENGTH = 40;

  // Card colors. `accent` marks the average and A tier.
  const CARD_THEMES = {
    violet: { bg: ['#0f0f14', '#15151d', '#0d0d12'], text: '#f8fafc', sub: '#a1a1aa', accent: '#8b5cf6', pill: '#241b3d', mvp: '#fbbf24', line: 'rgba(255,255,255,0.08)', empty: '#22222a' },
    rose: { bg: ['#160d12', '#22111b', '#120a0f'], text: '#fff1f5', sub: '#c4a3b0', accent: '#f43f5e', pill: '#3d1526', mvp: '#fda4af', line: 'rgba(255,255,255,0.08)', empty: '#2a1c23' },
    sky: { bg: ['#0a1018', '#0f1b2b', '#080d14'], text: '#f0f9ff', sub: '#94a9bd', accent: '#38bdf8', pill: '#0f2a43', mvp: '#7dd3fc', line: 'rgba(255,255,255,0.08)', empty: '#1a2533' },
    mint: { bg: ['#0a120f', '#0f1f19', '#08100d'], text: '#ecfdf5', sub: '#93b3a6', accent: '#34d399', pill: '#0f3226', mvp: '#6ee7b7', line: 'rgba(255,255,255,0.08)', empty: '#1a2a23' },
    gold: { bg: ['#13100a', '#1f1a0f', '#0f0d08'], text: '#fefce8', sub: '#b8ad8c', accent: '#d4a017', pill: '#3a2f0e', mvp: '#fcd34d', line: 'rgba(255,255,255,0.08)', empty: '#28231a' },
    light: { bg: ['#ffffff', '#f4f2fa', '#ebe8f5'], text: '#18181b', sub: '#52525b', accent: '#7c3aed', pill: '#ede9fe', mvp: '#b45309', line: 'rgba(0,0,0,0.1)', empty: '#d4d4d8', isLight: true },
  };

  function cardShape(settings) {
    return settings.cardStory ? '9:16' : settings.cardAspect;
  }

  // Card layouts, as [value, label]
  const CARD_LAYOUTS = [
    ['grid', 'Classic grid'],
    ['tierlist', 'Tier list'],
    ['lookbook', 'Lookbook'],
    ['photocard', 'Photocards'],
    ['musicshow', 'Music show'],
    ['wall', 'Photo wall'],
    ['solo', 'One per member'],
    ['frames', 'Full frames'],
  ];

  const CARD_PRESETS = {
    '4:5': {
      id: '4:5',
      width: 1080,
      height: 1350,
      margin: 24,
      gap: 16,
      headerH: 160,
      footerH: 60,
    },
    '1:1': {
      id: '1:1',
      width: 1080,
      height: 1080,
      margin: 24,
      gap: 16,
      headerH: 120,
      footerH: 60,
    },
    '9:16': {
      id: '9:16',
      width: 1080,
      height: 1920,
      margin: 24,
      gap: 16,
      headerH: 160,
      footerH: 60,
    },
  };

  // Keys for the first tags on Rate. The other letters have a job there: Z undo, F full screen,
  // L favorite, X, C, V, B, N and M.
  const RATE_TAG_KEYS = ['Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P', 'A', 'S', 'D', 'G', 'H', 'J', 'K'];

  // 8 becomes 8.5 and back again. 10 has no half above it.
  function toggleHalf(score) {
    if (score === null || score === undefined || score >= 10) return score;
    return Number.isInteger(score) ? score + 0.5 : score - 0.5;
  }

  // Sessions matching every filter. Member, tag and score filters must all hold for one member.
  function searchSessions(sessions, query, groupNames) {
    const words = normalizeText(query.text || '').split(' ').filter(Boolean);
    const minScore = Number(query.minScore) || 0;
    const perMember = Boolean(query.member || query.tag || query.favorite || minScore);
    const out = [];
    for (const s of sessions) {
      if (query.group && s.groupId !== query.group) continue;
      const all = s.order.map((id) => s.members[id]).filter(Boolean);
      const meta = s.meta || {};
      const haystack = normalizeText([
        s.videoId, groupNames[s.groupId] || '', meta.song, meta.show, meta.date, meta.videoTitle,
        ...all.map((m) => `${m.name} ${m.typedName || ''} ${m.note || ''}`),
      ].join(' '));
      if (!words.every((w) => haystack.includes(w))) continue;
      const matched = !perMember ? [] : all.filter((m) =>
        (!query.member || m.name === query.member) &&
        (!query.tag || (Array.isArray(m.tags) && m.tags.includes(query.tag))) &&
        (!query.favorite || m.favorite) &&
        (!minScore || (m.score !== null && m.score >= minScore)));
      if (perMember && matched.length === 0) continue;
      out.push({ session: s, matched });
    }
    return out;
  }

  function solveGrid(count, aspectKey, columns) {
    const preset = CARD_PRESETS[aspectKey] || CARD_PRESETS['4:5'];
    const innerW = preset.width - preset.margin * 2;
    const innerH = preset.height - preset.margin * 2 - preset.headerH - preset.footerH;
    const gap = preset.gap;

    const n = Math.max(0, Math.floor(count));
    if (n === 0) {
      return {
        preset,
        innerW,
        innerH,
        cols: 1,
        rows: 0,
        rowCounts: [],
        tileW: innerW,
        tileH: innerH,
        tileAspect: innerW / innerH,
        tiles: [],
      };
    }

    const candidates = [];
    const MIN_RATIO = 0.6;
    const MAX_RATIO = 1.0;

    const fixed = columns ? Math.min(columns, n) : 0;
    for (let cols = 1; cols <= n; cols++) {
      const rows = Math.ceil(n / cols);
      const lastRowCount = n - cols * (rows - 1);
      if (fixed ? cols !== fixed : n >= 5 && lastRowCount === 1) continue;

      const cellW = (innerW - gap * (cols - 1)) / cols;
      const cellH = (innerH - gap * (rows - 1)) / rows;
      if (cellW <= 0 || cellH <= 0) continue;

      // Fit tile inside cell while clamping aspect ratio tileW/tileH to [0.6, 1.0]
      let tileW = cellW;
      let tileH = cellH;
      const cellRatio = cellW / cellH;
      if (cellRatio < MIN_RATIO) {
        tileH = cellW / MIN_RATIO;
      } else if (cellRatio > MAX_RATIO) {
        tileW = cellH * MAX_RATIO;
      }

      const emptySlots = cols * rows - n;
      candidates.push({
        cols,
        rows,
        tileW,
        tileH,
        ratio: tileW / tileH,
        area: tileW * tileH,
        emptySlots,
      });
    }

    const pool = candidates.length > 0 ? candidates : [{
      cols: n,
      rows: 1,
      tileW: (innerW - gap * (n - 1)) / n,
      tileH: innerH,
      ratio: ((innerW - gap * (n - 1)) / n) / innerH,
      area: ((innerW - gap * (n - 1)) / n) * innerH,
      emptySlots: 0,
    }];

    pool.sort((a, b) => {
      const areaDiff = b.area - a.area;
      if (Math.abs(areaDiff) > 0.5) return areaDiff;
      return a.emptySlots - b.emptySlots;
    });

    const best = pool[0];
    const rowCounts = [];
    let remaining = n;
    for (let r = 0; r < best.rows; r++) {
      const c = Math.min(best.cols, remaining);
      rowCounts.push(c);
      remaining -= c;
    }

    const gridStartY = preset.margin + preset.headerH;
    const totalGridH = best.rows * best.tileH + (best.rows - 1) * gap;
    const offsetY = gridStartY + Math.max(0, (innerH - totalGridH) / 2);

    const tiles = [];
    let idx = 0;
    for (let r = 0; r < rowCounts.length; r++) {
      const cnt = rowCounts[r];
      const rowW = cnt * best.tileW + (cnt - 1) * gap;
      const startX = preset.margin + (innerW - rowW) / 2;
      const y = offsetY + r * (best.tileH + gap);
      for (let c = 0; c < cnt; c++) {
        tiles.push({
          index: idx++,
          row: r,
          col: c,
          x: startX + c * (best.tileW + gap),
          y,
          w: best.tileW,
          h: best.tileH,
        });
      }
    }

    return {
      preset,
      innerW,
      innerH,
      cols: best.cols,
      rows: best.rows,
      rowCounts,
      tileW: best.tileW,
      tileH: best.tileH,
      tileAspect: best.ratio,
      tiles,
    };
  }

  const PHOTOCARD_RATIO = 1.56; // Height over width of a whole photocard, border included
  const PHOTOCARD_PHOTO = 0.7; // Width over height of the photo in it

  // Best score first, favorites winning ties. Fits that are still equal share a place.
  // Without scores it is just the session's order.
  function rankMembers(members, showScores) {
    if (!showScores) return members.map((m) => ({ member: m, place: 0 }));
    const value = (m) => normalizeScore(m.score) ?? -1;
    const sorted = [...members].sort(compareFits);
    return sorted.map((m) => ({
      member: m,
      place: value(m) < 0 ? 0 : sorted.findIndex((x) => compareFits(x, m) === 0) + 1,
    }));
  }

  function solveLookbook(count, aspectKey) {
    const width = 1080;
    const { height } = CARD_PRESETS[aspectKey] || CARD_PRESETS['4:5'];
    const n = Math.max(1, count);
    const top = aspectKey === '1:1' ? 188 : 236;
    const footer = 58;
    const gap = 4;
    let best = null;
    for (let rows = 1; rows <= Math.min(4, n); rows++) {
      const cols = Math.ceil(n / rows);
      if (Math.ceil(n / cols) !== rows) continue;
      const w = (width - gap * (cols - 1)) / cols;
      const numeral = Math.min(132, w * 0.5, rows > 2 ? 60 : rows > 1 ? 88 : 132);
      const name = clamp(numeral * 0.24, 17, 27);
      const caption = Math.round(numeral * 0.86 + name * 1.35 + clamp(name * 0.72, 14, 19) * (rows > 2 ? 1.5 : 2.6) + 14);
      const photoH = (height - top - footer) / rows - caption;
      // A standing person is about three times as tall as they are wide
      const shown = Math.min(photoH, w * 2);
      if (photoH > 60 && (!best || shown > best.shown)) best = { rows, cols, w, photoH, caption, numeral, name, shown };
    }
    const tiles = Array.from({ length: Math.max(0, count) }, (_, i) => ({
      x: (i % best.cols) * (best.w + gap),
      y: top + Math.floor(i / best.cols) * (best.photoH + best.caption),
      w: best.w,
      h: best.photoH,
    }));
    return { width, height, top, footer, ...best, tiles };
  }

  // The first tile is the big one
  function solvePhotocards(count, aspectKey) {
    const width = 1080;
    const { height } = CARD_PRESETS[aspectKey] || CARD_PRESETS['4:5'];
    const n = Math.max(0, count);
    const margin = 58;
    const top = aspectKey === '1:1' ? 196 : 250;
    const bottom = height - 150;
    const box = (x, y, h) => ({ x, y, w: h / PHOTOCARD_RATIO, h });
    if (n === 0) return { width, height, top, tiles: [], columns: 0 };
    if (n <= 4) {
      const heroH = bottom - top;
      const hero = box(margin, top, heroH);
      if (n === 1) return { width, height, top, tiles: [box((width - hero.w) / 2, top, heroH)], columns: 1 };
      const rest = n - 1;
      const left = margin + hero.w + 44;
      const roomW = width - margin - left;
      const gap = 30;
      const roomH = height - margin * 2;
      const h = Math.min((roomH - gap * (rest - 1)) / rest, roomW * PHOTOCARD_RATIO);
      const used = h * rest + gap * (rest - 1);
      const tiles = [hero];
      for (let i = 0; i < rest; i++) {
        const w = h / PHOTOCARD_RATIO;
        tiles.push(box(left + (roomW - w) / 2, (height - used) / 2 + i * (h + gap), h));
      }
      return { width, height, top, tiles, columns: 1 };
    }
    // The big card covers two rows and two columns of the small ones
    let best = null;
    const gap = 20;
    for (let cols = 3; cols <= 8; cols++) {
      const rows = Math.max(2, Math.ceil((n + 3) / cols));
      const w = Math.min((width - margin * 2 - gap * (cols - 1)) / cols, ((bottom - top - gap * (rows - 1)) / rows) / PHOTOCARD_RATIO);
      if (!best || w > best.w) best = { cols, rows, w };
    }
    const { cols, rows, w } = best;
    const h = w * PHOTOCARD_RATIO;
    const x0 = (width - (cols * w + (cols - 1) * gap)) / 2;
    const y0 = top + (bottom - top - (rows * h + (rows - 1) * gap)) / 2;
    const heroH = Math.min(h * 2 + gap, (w * 2 + gap) * PHOTOCARD_RATIO);
    const tiles = [box(x0 + (w * 2 + gap - heroH / PHOTOCARD_RATIO) / 2, y0, heroH)];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols && tiles.length < n; c++) {
        if (r < 2 && c < 2) continue;
        tiles.push(box(x0 + c * (w + gap), y0 + r * (h + gap), h));
      }
    }
    return { width, height, top, tiles, columns: cols };
  }

  // The first tile is the winner's photo, the rest are the small ones in the ranking
  function solveMusicShow(count, aspectKey) {
    const width = 1080;
    const { height } = CARD_PRESETS[aspectKey] || CARD_PRESETS['4:5'];
    const n = Math.max(0, count);
    const rest = Math.max(0, n - 1);
    const cols = rest > 4 ? 2 : 1;
    const lines = Math.ceil(rest / cols);
    const footer = 74;
    const hero = rest === 0 ? height - footer : aspectKey === '1:1' ? 640 : 830;
    const slant = 40;
    const y0 = hero + 34;
    const gap = 14;
    const rowH = lines ? Math.min(118, (height - footer - y0 - gap * (lines - 1)) / lines) : 0;
    const tiles = n ? [{ x: 330, y: 0, w: 750, h: hero - slant * 0.3 }] : [];
    const colW = (width - 104 - (cols - 1) * 40) / cols;
    const rows = [];
    for (let i = 0; i < rest; i++) {
      const x = 52 + Math.floor(i / lines) * (colW + 40);
      const y = y0 + (i % lines) * (rowH + gap);
      rows.push({ x, y, w: colW, h: rowH });
      tiles.push({ x: x + rowH * 0.68, y, w: rowH * 1.3, h: rowH });
    }
    return { width, height, hero, slant, footer, rowH, rows, tiles };
  }

  // Layouts made of photos first. 'solo' is one member per picture, 'frames' shows whole video frames.
  const PHOTO_LAYOUTS = ['wall', 'solo', 'frames'];
  const BIG_CARD_BORDER = 9;
  const BIG_CARD_NAME = 48;

  function isLookLayout(key) {
    return LOOK_LAYOUTS.includes(key) || PHOTO_LAYOUTS.includes(key);
  }

  // Fills an area with full rows. Earlier rows hold fewer photos, so those are bigger.
  // Picks the row count that shows a standing person largest without cropping to a thin strip.
  // `part` is the share of a box that a member's biggest picture gets.
  function fillRows(count, area, gap, caption, part = { w: 1, h: 1 }) {
    let best = null;
    for (let rows = 1; rows <= count; rows++) {
      const small = Math.floor(count / rows);
      const wide = rows - (count % rows); // Rows holding the smaller number
      const h = (area.h - gap * (rows - 1)) / rows - caption;
      const w = (area.w - gap * (Math.ceil(count / rows) - 1)) / Math.ceil(count / rows);
      const shown = Math.min(h * part.h, w * part.w * 1.58);
      if (h > 0 && (!best || shown > best.shown)) best = { rows, small, wide, h, shown };
    }
    const tiles = [];
    for (let r = 0; best && r < best.rows; r++) {
      const n = r < best.wide ? best.small : best.small + 1;
      const w = (area.w - gap * (n - 1)) / n;
      for (let c = 0; c < n; c++) tiles.push({ x: area.x + c * (w + gap), y: area.y + r * (best.h + caption + gap), w, h: best.h });
    }
    return tiles;
  }

  // `less` is room kept free under the title, for a group picture.
  function solveBigPhotos(layout, count, aspectKey, part, less = 0) {
    const width = 1080;
    const height = (CARD_PRESETS[aspectKey] || CARD_PRESETS['4:5']).height - less;
    const n = Math.max(0, count);
    if (layout === 'frames') {
      const top = 108;
      const gap = 6;
      const cols = n > 8 ? 2 : 1;
      const w = (width - gap * (cols - 1)) / cols;
      const h = (w * 9) / 16;
      const tiles = Array.from({ length: n }, (_, i) => ({ x: (i % cols) * (w + gap), y: top + Math.floor(i / cols) * (h + gap), w, h }));
      // An odd one out gets the full width, at the top
      if (cols === 2 && n % 2) {
        const full = (width * 9) / 16;
        tiles[0] = { x: 0, y: top, w: width, h: full };
        for (let i = 1; i < n; i++) tiles[i] = { x: ((i - 1) % 2) * (w + gap), y: top + full + gap + Math.floor((i - 1) / 2) * (h + gap), w, h };
      }
      const last = tiles[n - 1];
      return { width, height: Math.round(last ? last.y + last.h : 300), top, tiles };
    }
    if (MORE_LOOK_COLORS[layout]) return solveMoreLook(layout, n, width, height, part);
    if (layout === 'solo') return { width, height, tiles: n ? [{ x: 0, y: 0, w: width, h: height }] : [] };
    if (layout === 'wall') return { width, height, tiles: fillRows(n, { x: 0, y: 50, w: width, h: height - 50 }, 4, 0, part) };
    if (layout === 'photocard') {
      const top = 96;
      return { width, height, top, tiles: fillRows(n, { x: 18, y: top, w: width - 36, h: height - top - 18 }, 14, 0, part) };
    }
    if (layout === 'lookbook') {
      const top = 112;
      const caption = 60;
      return { width, height, top, caption, tiles: fillRows(n, { x: 0, y: top, w: width, h: height - top }, 4, caption, part) };
    }
    const top = 112;
    const caption = 46;
    const heroCaption = 128;
    const rest = n - 1;
    if (aspectKey === '9:16' && rest > 0) {
      // The winner across the top, the others below
      const heroH = Math.round((height - top) * 0.52);
      const y = top + heroH + heroCaption + 6;
      const others = fillRows(rest, { x: 0, y, w: width, h: height - y }, 6, caption, part);
      return { width, height, top, caption, heroCaption, tiles: [{ x: 0, y: top, w: width, h: heroH }, ...others] };
    }
    const heroW = rest < 1 ? width : rest <= 4 ? 640 : 560;
    const tiles = n ? [{ x: 0, y: top, w: heroW, h: height - top - heroCaption }] : [];
    if (rest > 0) tiles.push(...fillRows(rest, { x: heroW + 6, y: top, w: width - heroW - 6, h: height - top }, 6, caption, part));
    return { width, height, top, caption, heroCaption, tiles };
  }

  // The tall story shape only has the big version of each look
  function usesBigPhotos(layout, big, aspectKey) {
    return big || aspectKey === '9:16' || PHOTO_LAYOUTS.includes(layout);
  }

  // Can this layout show a group picture under the title?
  function hasGroupBand(layout, big, aspectKey) {
    return !['solo', 'cover', 'podium'].includes(layout) && isLookLayout(layout) && usesBigPhotos(layout, big, aspectKey);
  }

  // `extra.part` comes from biggestPart(), and `extra.band` is the height of the group picture
  function solveLook(layout, count, aspectKey, big, extra = {}) {
    if (usesBigPhotos(layout, big, aspectKey)) {
      const band = (layout !== 'solo' && extra.band) || 0;
      const solved = solveBigPhotos(layout, count, aspectKey, extra.part, band);
      if (!band) return solved;
      const top = layout === 'wall' ? 50 : solved.top;
      const tiles = solved.tiles.map((t) => ({ ...t, y: t.y + band }));
      return { ...solved, height: solved.height + band, tiles, groupBox: { x: 0, y: top, w: solved.width, h: band - 6 } };
    }
    if (layout === 'lookbook') return solveLookbook(count, aspectKey);
    if (layout === 'photocard') return solvePhotocards(count, aspectKey);
    return solveMusicShow(count, aspectKey);
  }

  function hslToHex(h, s, l) {
    const f = (k0) => {
      const k = (k0 + h / 30) % 12;
      const v = l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
      return Math.round(v * 255).toString(16).padStart(2, '0');
    };
    return `#${f(0)}${f(8)}${f(4)}`;
  }

  function hexLuminance(hex) {
    const c = [1, 3, 5].map((i) => {
      const v = parseInt(hex.slice(i, i + 2), 16) / 255;
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  }

  function contrastRatio(a, b) {
    const [hi, lo] = [hexLuminance(a), hexLuminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  }

  // The strongest hue in RGBA pixels, or null for a photo that is close to grey
  function dominantHue(data) {
    const bins = new Array(24).fill(0);
    let pixels = 0;
    for (let i = 0; i + 3 < data.length; i += 4) {
      const r = data[i] / 255;
      const g = data[i + 1] / 255;
      const b = data[i + 2] / 255;
      const max = Math.max(r, g, b);
      const d = max - Math.min(r, g, b);
      pixels += 1;
      if (max < 0.15 || d / max < 0.3) continue;
      const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
      bins[Math.floor(h * 4) % 24] += d;
    }
    const top = bins.indexOf(Math.max(...bins));
    return bins[top] > pixels * 0.02 ? top * 15 + 7.5 : null;
  }

  // Card colors for a look. A hue from the photo moves the main color but keeps text readable.
  function lookPalette(layout, hue) {
    const dark = (h, s, ratio) => {
      let l = 0.5;
      while (l > 0.08 && contrastRatio(hslToHex(h, s, l), '#ffffff') < ratio) l -= 0.01;
      return hslToHex(h, s, l);
    };
    if (MORE_LOOK_COLORS[layout]) return moreLookColors(layout, hue);
    if (PHOTO_LAYOUTS.includes(layout)) {
      return { bg: '#0c0c0f', ink: '#ffffff', sub: '#c9c9d2', accent: '#ffe14a', score: '#ffe14a', label: '#0c0c0f', labelInk: '#ffffff', empty: '#24242b' };
    }
    if (layout === 'lookbook') {
      return { bg: '#ffffff', ink: '#111111', sub: '#444444', accent: hue === null ? '#1f3fd6' : dark(hue, 0.78, 5), empty: '#ececec' };
    }
    if (layout === 'photocard') {
      return hue === null
        ? { bg: '#bfe0ff', ink: '#23345f', sub: '#23345f', accent: '#ff5c93', empty: '#dfeaf5' }
        : { bg: hslToHex(hue, 0.8, 0.87), ink: dark(hue, 0.5, 13), sub: dark(hue, 0.5, 13), accent: '#ff5c93', empty: '#eeeeee' };
    }
    return hue === null
      ? { bg: '#1a2ec4', deep: '#0e1c86', ink: '#ffffff', sub: '#ffffff', accent: '#ff2f86', score: '#ffe14a', empty: '#2c42dd' }
      : { bg: dark(hue, 0.78, 7.5), deep: dark(hue, 0.8, 13), ink: '#ffffff', sub: '#ffffff', accent: hue > 285 || hue < 20 ? '#ffffff' : '#ff2f86', score: '#ffe14a', empty: dark(hue, 0.6, 5) };
  }

  function longDate(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
    const month = m && ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][Number(m[2]) - 1];
    return month ? `${Number(m[3])} ${month} ${m[1]}` : String(iso || '');
  }

  const TIER_TILE = { w: 248, h: 310 };

  // These rank by score unless the card has its own order. The others keep the session's order.
  const RANKED_LAYOUTS = ['photocard', 'musicshow', 'solo'];

  function lookOrder(settings, members) {
    if (!RANKED_LAYOUTS.includes(settings.cardLayout)) return members.map((member) => ({ member, place: 0 }));
    const ranked = rankMembers(members, settings.showScores);
    if (!settings.edits || !settings.edits.order.length) return ranked;
    return members.map((member) => ranked.find((x) => x.member === member));
  }

  // Puts the listed ids in their new order. Ids that aren't listed keep their place.
  function reorderIds(order, ids) {
    const next = ids.filter((id) => order.includes(id));
    const moving = new Set(next);
    return order.map((id) => (moving.has(id) ? next.shift() : id));
  }

  function normalizeCrop(crop) {
    const fx = crop && Number.isFinite(crop.fx) ? clamp(crop.fx, 0, 1) : 0.5;
    const fy = crop && Number.isFinite(crop.fy) ? clamp(crop.fy, 0, 1) : 0.35;
    const zoom = crop && Number.isFinite(crop.zoom) ? clamp(crop.zoom, 1, 4) : 1;
    return { fx, fy, zoom };
  }

  function sourceRect(imageW, imageH, targetAspect, rawCrop) {
    const imgW = Math.max(1, Number(imageW) || 1);
    const imgH = Math.max(1, Number(imageH) || 1);
    const aspect = Math.max(0.05, Number(targetAspect) || 1);
    const crop = normalizeCrop(rawCrop);

    const imgAspect = imgW / imgH;
    let baseW;
    let baseH;
    if (imgAspect > aspect) {
      // Image is wider than target -> fit height, crop width
      baseH = imgH;
      baseW = imgH * aspect;
    } else {
      // Image is taller than target -> fit width, crop height
      baseW = imgW;
      baseH = imgW / aspect;
    }

    const sw = Math.min(imgW, baseW / crop.zoom);
    const sh = Math.min(imgH, baseH / crop.zoom);

    const rawSx = crop.fx * imgW - sw / 2;
    const rawSy = crop.fy * imgH - sh / 2;

    const sx = clamp(rawSx, 0, imgW - sw);
    const sy = clamp(rawSy, 0, imgH - sh);

    return { sx, sy, sw, sh };
  }

  // The usual score for a tier, moved inside the tier if the cutoffs were changed
  function tierToDefaultScore(tier) {
    const t = String(tier || '').toUpperCase();
    const usual = { S: 9.5, A: 8.5, B: 7.5, C: 6.5, D: 5 }[t];
    if (usual === undefined) return null;
    const low = t === 'D' ? 1 : tierCuts[t];
    const above = { A: 'S', B: 'A', C: 'B', D: 'C' }[t];
    const high = above ? tierCuts[above] - 0.5 : 10;
    return clamp(usual, low, high);
  }

  function tierBorderColor(tier) {
    if (tier === 'S') return '#f59e0b'; // gold
    if (tier === 'A') return '#8b5cf6'; // violet
    return '#475569'; // slate
  }

  function computeSessionRatings(memberList) {
    const rated = [];
    for (const m of memberList) {
      const s = normalizeScore(m.score);
      if (s !== null) {
        rated.push({ id: m.id, name: m.name, score: s, favorite: Boolean(m.favorite) });
      }
    }
    if (rated.length === 0) {
      return { ratedCount: 0, average: null, maxScore: null, mvpIds: [], mvpNames: [] };
    }
    const sum = rated.reduce((acc, item) => acc + item.score, 0);
    const average = sum / rated.length;
    const maxScore = Math.max(...rated.map((r) => r.score));
    const top = rated.filter((r) => r.score === maxScore);
    const mvps = top.some((r) => r.favorite) ? top.filter((r) => r.favorite) : top;
    return {
      ratedCount: rated.length,
      average,
      maxScore,
      mvpIds: mvps.map((r) => r.id),
      mvpNames: mvps.map((r) => r.name),
    };
  }

  function formatRatingDisplay(score, mode) {
    const s = normalizeScore(score);
    if (s === null) return '—';
    if (mode === 'tier') return scoreToTier(s) || '—';
    return Number.isInteger(s) ? `${s}.0` : s.toFixed(1);
  }

  // Sorts best first. Among equal scores, favorites come first.
  function compareFits(a, b) {
    const value = (m) => normalizeScore(m.score) ?? -1;
    return value(b) - value(a) || Number(Boolean(b.favorite)) - Number(Boolean(a.favorite));
  }

  // Copies of the sessions with linked names, for screens that follow a member across sessions
  function linkSessionNames(sessions, rosterList) {
    const byId = new Map((rosterList || []).map((x) => [x.id, x]));
    return sessions.map((s) => {
      const roster = byId.get(s.groupId);
      const members = Object.fromEntries(Object.entries(s.members || {}).map(([id, m]) => {
        const name = m && linkedName(m.name, roster);
        return [id, m && name !== m.name ? { ...m, name, typedName: m.name } : m];
      }));
      return { ...s, members };
    });
  }

  // Names used in a group's sessions that match nobody in the group
  function unlinkedNames(sessions, roster) {
    if (!roster) return [];
    const known = new Set(roster.members.flatMap((m) => [m.name, ...(m.aliases || [])]).map((n) => nameKey(n)));
    const found = new Map();
    for (const s of sessions) {
      if (s.groupId !== roster.id) continue;
      for (const m of activeSessionMembers(s)) {
        const key = nameKey(m.name);
        if (key && !known.has(key) && !found.has(key)) found.set(key, m.name.trim());
      }
    }
    return [...found.values()].sort((a, b) => a.localeCompare(b));
  }

  function computeHistoryStats(sessions, groupFilter) {
    const filtered = (Array.isArray(sessions) ? sessions : []).filter(
      (s) => s && (!groupFilter || s.groupId === groupFilter)
    );
    const byMember = new Map();
    const tagCounts = new Map();
    let scoreSum = 0;
    let ratedCount = 0;

    for (const s of filtered) {
      const members = s.members && typeof s.members === 'object' ? Object.values(s.members) : [];
      const ratings = computeSessionRatings(members);
      const mvps = new Set(ratings.mvpNames);
      for (const m of members) {
        if (!m || !m.name) continue;
        if (Array.isArray(m.tags)) {
          for (const t of m.tags) {
            if (!t) continue;
            tagCounts.set(t, (tagCounts.get(t) || 0) + 1);
          }
        }
        if (typeof m.score !== 'number' || !Number.isFinite(m.score)) continue;
        scoreSum += m.score;
        ratedCount += 1;
        const entry = byMember.get(m.name) || { name: m.name, sum: 0, count: 0, mvpCount: 0 };
        entry.sum += m.score;
        entry.count += 1;
        if (mvps.has(m.name)) entry.mvpCount += 1;
        byMember.set(m.name, entry);
      }
    }

    const memberList = [...byMember.values()]
      .map((e) => ({ name: e.name, avg: e.sum / e.count, count: e.count, mvpCount: e.mvpCount }))
      .sort((a, b) => b.avg - a.avg || b.mvpCount - a.mvpCount || a.name.localeCompare(b.name));

    const topTags = [...tagCounts.entries()]
      .map(([tag, count]) => ({ tag, count }))
      .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));

    return {
      sessionCount: filtered.length,
      ratedCount,
      overallAvg: ratedCount > 0 ? scoreSum / ratedCount : null,
      members: memberList,
      topTags,
    };
  }

  function buildTextSummary(sess, groupName, opts) {
    if (!sess) return '';
    const s = opts || {};
    const title = [groupName || '', sess.meta && sess.meta.song || '', outfitLabel(sess)].filter(Boolean).join(' — ') || sess.videoId || 'K-Pop Fit Rater';
    const sub = [sess.meta && sess.meta.show || '', sess.meta && sess.meta.date || ''].filter(Boolean).join(' · ');
    const ordered = (sess.order || []).map((id) => sess.members && sess.members[id]).filter(Boolean);
    const stats = computeSessionRatings(ordered);
    const lines = [`**${title}**`];
    if (sub) lines.push(sub);
    if (stats.average !== null) lines.push(`Average: ${stats.average.toFixed(2)}`);
    if (stats.mvpNames.length > 0) lines.push(`MVP: ${stats.mvpNames.join(', ')}`);
    lines.push('');
    for (const m of ordered) {
      const score = m.score !== null && typeof m.score === 'number'
        ? `${m.score.toFixed(1)} (${scoreToTier(m.score)})`
        : 'Unrated';
      const tags = Array.isArray(m.tags) && m.tags.length > 0 ? ` [${m.tags.join(', ')}]` : '';
      const note = m.note ? ` — ${m.note}` : '';
      lines.push(`- ${m.name}: ${score}${m.favorite ? ' ♥' : ''}${tags}${note}`);
    }
    const footer = [s.cardFooter ? s.cardFooter.trim() : '', s.handle ? `@${s.handle.replace(/^@/, '')}` : ''].filter(Boolean).join(' · ');
    if (footer) {
      lines.push('');
      lines.push(footer);
    }
    return lines.join('\n');
  }

  function normalizeEraBadge(val) {
    return typeof val === 'string' ? val.trim().slice(0, 24) : '';
  }

  function formatScoreDelta(prevScore, currScore) {
    if (typeof prevScore !== 'number' || !Number.isFinite(prevScore)) return null;
    if (typeof currScore !== 'number' || !Number.isFinite(currScore)) return null;
    const diff = Math.round((currScore - prevScore) * 10) / 10;
    if (diff > 0) return { text: `+${diff.toFixed(1)}`, cls: 'up' };
    if (diff < 0) return { text: diff.toFixed(1), cls: 'down' };
    return { text: '0.0', cls: 'flat' };
  }

  function csvCell(val) {
    const str = String(val === null || val === undefined ? '' : val);
    return /[",\r\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
  }

  function buildStatsCsv(stats, groupLabel) {
    const st = stats || { members: [], topTags: [] };
    const scope = groupLabel || 'All groups';
    const lines = ['Section,Name,Avg Score,Tier,Rated Fits,MVP Count,Count,Group'];
    for (const m of st.members || []) {
      const tier = scoreToTier(m.avg) || '';
      lines.push([
        'Member',
        m.name,
        typeof m.avg === 'number' ? m.avg.toFixed(2) : '',
        tier,
        m.count,
        m.mvpCount,
        '',
        scope,
      ].map(csvCell).join(','));
    }
    for (const t of st.topTags || []) {
      lines.push([
        'Tag',
        t.tag,
        '',
        '',
        '',
        '',
        t.count,
        scope,
      ].map(csvCell).join(','));
    }
    return lines.join('\r\n');
  }

  function buildRankStripText(members, limit) {
    const maxItems = typeof limit === 'number' && limit > 0 ? limit : 3;
    const scored = (Array.isArray(members) ? members : [])
      .filter((m) => m && m.name && typeof m.score === 'number' && Number.isFinite(m.score))
      .sort((a, b) => compareFits(a, b) || a.name.localeCompare(b.name));
    if (scored.length === 0) return '';
    const ordinals = ['1st', '2nd', '3rd', '4th', '5th'];
    return scored.slice(0, maxItems).map((m, idx) => {
      const rank = ordinals[idx] || `#${idx + 1}`;
      return `${rank} ${m.name} ${m.score.toFixed(1)}`;
    }).join('  ·  ');
  }

  function computeTierDistribution(sessions, groupFilter) {
    const counts = { S: 0, A: 0, B: 0, C: 0, D: 0, total: 0 };
    const filtered = (Array.isArray(sessions) ? sessions : []).filter(
      (s) => s && (!groupFilter || s.groupId === groupFilter)
    );
    for (const s of filtered) {
      const members = s.members && typeof s.members === 'object' ? Object.values(s.members) : [];
      for (const m of members) {
        if (!m || typeof m.score !== 'number' || !Number.isFinite(m.score)) continue;
        const tier = scoreToTier(m.score);
        if (tier && Object.prototype.hasOwnProperty.call(counts, tier)) {
          counts[tier] += 1;
          counts.total += 1;
        }
      }
    }
    return counts;
  }

  function summarizeComparison(selectedSessions, memberFilter) {
    const list = Array.isArray(selectedSessions) ? selectedSessions : [];
    if (list.length < 2) return null;
    const first = list[0];
    const last = list[list.length - 1];
    const firstMap = new Map(
      Object.values(first.members || {})
        .filter((m) => m && m.name && typeof m.score === 'number' && Number.isFinite(m.score))
        .map((m) => [m.name, m.score])
    );
    const diffs = [];
    for (const m of Object.values(last.members || {})) {
      if (!m || !m.name || (memberFilter && m.name !== memberFilter)) continue;
      if (typeof m.score !== 'number' || !Number.isFinite(m.score)) continue;
      if (!firstMap.has(m.name)) continue;
      const diff = Math.round((m.score - firstMap.get(m.name)) * 10) / 10;
      diffs.push({ name: m.name, diff, from: firstMap.get(m.name), to: m.score });
    }
    if (diffs.length === 0) return null;
    const avgShift = diffs.reduce((acc, d) => acc + d.diff, 0) / diffs.length;
    const sorted = [...diffs].sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff) || b.diff - a.diff);
    return {
      count: diffs.length,
      avgShift: Math.round(avgShift * 100) / 100,
      biggest: sorted[0],
    };
  }

  // One row per member and one column per session, so the same member sits side by side.
  // Rows follow the newest column. A null cell means that member isn't in that session.
  function alignCompareRows(sessions, memberFilter) {
    const columns = sessions.map((s) => {
      const seen = new Map();
      return (s.order || [])
        .map((id) => s.members && s.members[id])
        .filter((m) => m && (!memberFilter || m.name === memberFilter))
        .map((m) => {
          const name = String(m.name || '').trim().toLowerCase();
          const nth = (seen.get(name) || 0) + 1;
          seen.set(name, nth);
          return { key: `${name}#${nth}`, member: m };
        });
    });
    const lookups = columns.map((col) => new Map(col.map((x) => [x.key, x.member])));
    const shared = columns.some((col, i) => col.some((x) => lookups.some((l, j) => j !== i && l.has(x.key))));
    if (!shared) {
      // Different groups have nobody in common, so go by position
      const rows = Math.max(0, ...columns.map((col) => col.length));
      return Array.from({ length: rows }, (_, r) => columns.map((col) => (col[r] ? col[r].member : null)));
    }
    const keys = [...new Set([...columns].reverse().flatMap((col) => col.map((x) => x.key)))];
    return keys.map((key) => lookups.map((l) => l.get(key) || null));
  }

  // Score change from the column to the left. Rows matched by position can hold different members.
  function compareCellDelta(row, col) {
    const prev = col > 0 ? row[col - 1] : null;
    const m = row[col];
    const nameOf = (x) => String(x.name || '').trim().toLowerCase();
    return prev && m && nameOf(prev) === nameOf(m) ? formatScoreDelta(prev.score, m.score) : null;
  }

  function normalizeAccentFrame(val) {
    return val === 'thin' || val === 'double' || val === 'glow' ? val : 'none';
  }

  function getMemberBestFits(sessions, memberName, groupFilter, limit) {
    if (!memberName) return [];
    const maxItems = typeof limit === 'number' && limit > 0 ? limit : 3;
    const filtered = (Array.isArray(sessions) ? sessions : []).filter(
      (s) => s && (!groupFilter || s.groupId === groupFilter)
    );
    const fits = [];
    for (const s of filtered) {
      const members = s.members && typeof s.members === 'object' ? Object.values(s.members) : [];
      for (const m of members) {
        if (!m || m.name !== memberName) continue;
        if (typeof m.score !== 'number' || !Number.isFinite(m.score)) continue;
        fits.push({
          videoId: s.videoId || '',
          groupId: s.groupId || '',
          song: (s.meta && s.meta.song) || '',
          show: (s.meta && s.meta.show) || '',
          date: (s.meta && s.meta.date) || '',
          updatedAt: s.updatedAt || 0,
          score: m.score,
          tier: scoreToTier(m.score),
          tags: Array.isArray(m.tags) ? m.tags : [],
          note: m.note || '',
          favorite: Boolean(m.favorite),
          frameId: m.frameId || '',
        });
      }
    }
    return fits
      .sort((a, b) => compareFits(a, b) || (b.date || '').localeCompare(a.date || '') || b.updatedAt - a.updatedAt)
      .slice(0, maxItems);
  }

  function findLastSameGroupSession(sessions, activeSession) {
    if (!activeSession || !activeSession.groupId) return null;
    const list = (Array.isArray(sessions) ? sessions : [])
      .filter((s) => s && videoOf(s.videoId) !== videoOf(activeSession.videoId) && s.groupId === activeSession.groupId)
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    return list[0] || null;
  }

  function computeEraStats(sessions, groupFilter) {
    const filtered = (Array.isArray(sessions) ? sessions : []).filter(
      (s) => s && (!groupFilter || s.groupId === groupFilter) && s.meta && typeof s.meta.era === 'string' && s.meta.era.trim()
    );
    const byEra = new Map();
    for (const s of filtered) {
      const label = s.meta.era.trim();
      const key = label.toLowerCase();
      let entry = byEra.get(key);
      if (!entry) {
        entry = { era: label, sessionCount: 0, scoreSum: 0, ratedCount: 0, byMember: new Map() };
        byEra.set(key, entry);
      }
      entry.sessionCount += 1;
      const members = s.members && typeof s.members === 'object' ? Object.values(s.members) : [];
      for (const m of members) {
        if (!m || typeof m.score !== 'number' || !Number.isFinite(m.score)) continue;
        entry.scoreSum += m.score;
        entry.ratedCount += 1;
        if (m.name) {
          const ms = entry.byMember.get(m.name) || { sum: 0, count: 0 };
          ms.sum += m.score;
          ms.count += 1;
          entry.byMember.set(m.name, ms);
        }
      }
    }
    return [...byEra.values()]
      .map((e) => {
        const top = [...e.byMember.entries()]
          .map(([name, ms]) => ({ name, avg: ms.sum / ms.count }))
          .sort((a, b) => b.avg - a.avg || a.name.localeCompare(b.name))[0] || null;
        return {
          era: e.era,
          sessionCount: e.sessionCount,
          ratedCount: e.ratedCount,
          avg: e.ratedCount > 0 ? e.scoreSum / e.ratedCount : null,
          topMember: top ? `${top.name} (${top.avg.toFixed(1)})` : '',
        };
      })
      .sort((a, b) => (b.avg === null ? -1 : b.avg) - (a.avg === null ? -1 : a.avg) || b.ratedCount - a.ratedCount || a.era.localeCompare(b.era));
  }

  function groupMembersByTier(members) {
    const buckets = { S: [], A: [], B: [], C: [], D: [], unrated: [] };
    for (const m of Array.isArray(members) ? members : []) {
      if (!m) continue;
      if (typeof m.score !== 'number' || !Number.isFinite(m.score)) {
        buckets.unrated.push(m);
        continue;
      }
      const tier = scoreToTier(m.score);
      if (tier && Object.prototype.hasOwnProperty.call(buckets, tier)) {
        buckets[tier].push(m);
      } else {
        buckets.unrated.push(m);
      }
    }
    // Ties and unrated members keep the order they came in
    for (const key of ['S', 'A', 'B', 'C', 'D']) buckets[key].sort(compareFits);
    return buckets;
  }

  function normalizeHexColor(val, fallback) {
    if (typeof val !== 'string') return fallback;
    const t = val.trim();
    if (/^#[0-9a-fA-F]{6}$/.test(t)) return t.toLowerCase();
    if (/^#[0-9a-fA-F]{3}$/.test(t)) {
      return `#${t[1]}${t[1]}${t[2]}${t[2]}${t[3]}${t[3]}`.toLowerCase();
    }
    return fallback;
  }

  function shiftHexLightness(hex, delta) {
    const clean = normalizeHexColor(hex, '#0f0f14').slice(1);
    const r = clamp(parseInt(clean.slice(0, 2), 16) + delta, 0, 255);
    const g = clamp(parseInt(clean.slice(2, 4), 16) + delta, 0, 255);
    const b = clamp(parseInt(clean.slice(4, 6), 16) + delta, 0, 255);
    return `#${[r, g, b].map((c) => Math.round(c).toString(16).padStart(2, '0')).join('')}`;
  }

  function resolveCardTheme(settings) {
    const s = settings || {};
    if (s.cardTheme !== 'custom') {
      return CARD_THEMES[s.cardTheme] || CARD_THEMES.violet;
    }
    const bgHex = normalizeHexColor(s.customThemeBg, '#0f0f14');
    const accent = normalizeHexColor(s.customThemeAccent, '#8b5cf6');
    const r = parseInt(bgHex.slice(1, 3), 16);
    const g = parseInt(bgHex.slice(3, 5), 16);
    const b = parseInt(bgHex.slice(5, 7), 16);
    const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    const isLight = lum > 0.55;
    const midBg = shiftHexLightness(bgHex, isLight ? -12 : 14);
    const endBg = shiftHexLightness(bgHex, isLight ? -24 : -6);
    const ar = parseInt(accent.slice(1, 3), 16);
    const ag = parseInt(accent.slice(3, 5), 16);
    const ab = parseInt(accent.slice(5, 7), 16);
    return {
      bg: [bgHex, midBg, endBg],
      text: isLight ? '#18181b' : '#f8fafc',
      sub: isLight ? '#52525b' : '#b4b4c4',
      accent,
      pill: `rgba(${ar},${ag},${ab},${isLight ? '0.16' : '0.24'})`,
      mvp: isLight ? '#b45309' : '#fbbf24',
      line: isLight ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.10)',
      empty: shiftHexLightness(bgHex, isLight ? -26 : 18),
      isLight,
    };
  }

  // The same text for equal values, whatever order their keys were added in
  function stableText(value) {
    return JSON.stringify(value, (_, v) =>
      v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v
    );
  }

  function sameValue(a, b) {
    return stableText(a) === stableText(b);
  }

  function checkManifest(raw) {
    if (!raw || raw.format !== PACKAGE_FORMAT || !Array.isArray(raw.sessions) || !Array.isArray(raw.photos)) {
      throw new Error('This is not a Fit Rater package.');
    }
    if (raw.version > PACKAGE_VERSION) throw new Error('This package comes from a newer version. Reload the app to update it.');
    return raw;
  }

  // Reads the uncompressed ZIPs that buildZipHeaders() describes. Returns a Map of name to bytes.
  function readZip(bytes) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let end = bytes.length - 22;
    while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
    if (end < 0) throw new Error('This ZIP file is damaged or incomplete.');
    const dec = new TextDecoder();
    const files = new Map();
    let at = view.getUint32(end + 16, true);
    for (let n = view.getUint16(end + 10, true); n > 0; n--) {
      if (at + 46 > bytes.length || view.getUint32(at, true) !== 0x02014b50) throw new Error('This ZIP file is damaged or incomplete.');
      const nameLength = view.getUint16(at + 28, true);
      const name = dec.decode(bytes.subarray(at + 46, at + 46 + nameLength));
      if (view.getUint16(at + 10, true) !== 0) throw new Error('This ZIP was compressed again by another program. Use the original file.');
      const local = view.getUint32(at + 42, true);
      const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
      const data = bytes.subarray(start, start + view.getUint32(at + 20, true));
      if (crc32(data) !== view.getUint32(at + 16, true)) throw new Error(`"${name}" in this ZIP is damaged.`);
      files.set(name, data);
      at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
    }
    return files;
  }

  // What the script last sent for a session. Comparing with it shows what was changed in the app.
  function receivedCopy(s, photoIds) {
    const { groupId, status, pinned, meta, order, members } = s;
    return JSON.parse(JSON.stringify({ groupId, status, pinned, meta, order, members, photoIds }));
  }

  const photoPart = ({ frameId = '', originalFrameId = '', crop = null }) => ({ frameId, originalFrameId, crop });
  const PHOTO_KEYS = ['frameId', 'originalFrameId', 'crop'];

  // Brings a sent session into the app's copy. Anything changed in the app stays as it is, the rest
  // follows the script, and no picture is ever dropped: one that loses its place stays with its member.
  function mergeSession(current, incoming) {
    const theirs = migrateSession(JSON.parse(JSON.stringify(incoming)));
    const sentIds = sessionFrameIds(theirs);
    const sentBefore = theirs.received;
    delete theirs.received;
    if (!current) return { ...theirs, received: sentBefore || receivedCopy(theirs, sentIds) };

    const out = tidyPictures(JSON.parse(JSON.stringify(current)));
    const base = out.received || { meta: {}, order: [], members: {}, photoIds: [] };
    const pick = (mine, was, sent) => (sameValue(mine, was) ? sent : mine);

    for (const key of ['groupId', 'status', 'pinned']) out[key] = pick(out[key], base[key], theirs[key]);
    for (const key of Object.keys(theirs.meta)) {
      // A field that is newer than the app's copy counts as empty there
      if (key !== 'manualFields') out.meta[key] = pick(out.meta[key] || '', base.meta[key] || '', theirs.meta[key]);
    }
    out.meta.manualFields = [...new Set([...(out.meta.manualFields || []), ...theirs.meta.manualFields])];

    const replaced = [];
    // Where a picture that is new here belongs: the member it was taken for, or the place a backup gives it
    const homes = new Map(theirs.sorted.map((x) => [x.frameId, x.to]));
    for (const [id, sent] of Object.entries(theirs.members)) {
      const mine = out.members[id];
      const was = base.members[id];
      if (sent.frameId) homes.set(sent.frameId, id);
      if (!mine) {
        if (!was) out.members[id] = sent; // Otherwise it was removed in the app
        continue;
      }
      for (const key of Object.keys(sent)) {
        if (!PHOTO_KEYS.includes(key)) mine[key] = pick(mine[key], was && was[key], sent[key]);
      }
      if (was && sameValue(photoPart(mine), photoPart(was)) && !sameValue(photoPart(mine), photoPart(sent))) {
        replaced.push(mine.frameId, mine.originalFrameId);
        // Taken again: the member keeps both. Taken away: it goes back to the unsorted pictures.
        for (const old of [mine.frameId, mine.originalFrameId]) if (old && sent.frameId) homes.set(old, id);
        if (mine.crop && mine.frameId) out.crops[mine.frameId] = mine.crop;
        for (const key of PHOTO_KEYS) {
          if (sent[key] === undefined) delete mine[key];
          else mine[key] = sent[key];
        }
      }
    }
    for (const id of Object.keys(base.members)) {
      const mine = out.members[id];
      const used = mine && (mine.frameId || mine.note || typeof mine.score === 'number' || (mine.tags || []).length > 0);
      if (mine && !theirs.members[id] && !used && sameValue(mine, base.members[id])) delete out.members[id];
    }

    const order = sameValue(out.order, base.order) ? theirs.order : out.order;
    out.order = [...new Set([...order, ...out.order, ...theirs.order])].filter((id) => out.members[id]);

    const placed = new Set([...Object.values(out.members).flatMap((m) => [m.frameId, m.originalFrameId]), ...out.sorted.map((x) => x.frameId), ...Object.values(out.originals)]);
    const known = new Set([...base.photoIds, ...sessionFrameIds(out)]);
    const times = new Map([...out.staging, ...theirs.staging, ...theirs.sorted].map((x) => [x.frameId, x.time]));
    const arrivals = [...sentIds.filter((id) => !known.has(id)), ...replaced.filter(Boolean)];
    const staged = out.staging.filter((x) => !placed.has(x.frameId));
    const stagedIds = new Set(staged.map((x) => x.frameId));
    const added = [...new Set(arrivals)].filter((id) => !placed.has(id) && !stagedIds.has(id));
    const isHome = (to) => Boolean(to) && (isPile(to) || Boolean(out.members[to]));
    for (const frameId of added) {
      if (!isHome(homes.get(frameId))) continue;
      out.sorted.push({ frameId, time: times.get(frameId) || 0, to: homes.get(frameId) });
      if (theirs.crops[frameId]) out.crops[frameId] = theirs.crops[frameId];
      if (theirs.originals[frameId]) out.originals[frameId] = theirs.originals[frameId];
      if (theirs.faces && theirs.faces[frameId]) out.faces[frameId] = theirs.faces[frameId];
      if (theirs.softness && Object.prototype.hasOwnProperty.call(theirs.softness, frameId)) {
        out.softness = out.softness && typeof out.softness === 'object' ? out.softness : {};
        out.softness[frameId] = theirs.softness[frameId];
      }
    }
    out.staging = [...added.filter((id) => !isHome(homes.get(id))).map((frameId) => ({ frameId, time: times.get(frameId) || 0 })), ...staged];
    out.stars = [...new Set([...out.stars, ...theirs.stars.filter((id) => added.includes(id))])];

    out.startedByUser = out.startedByUser || theirs.startedByUser;
    out.received = receivedCopy(theirs, [...new Set([...base.photoIds, ...sentIds])]);
    return tidyPictures(out);
  }

  // The script owns groups and member names. Spellings linked in the app are kept.
  function mergeRosters(mine, sent) {
    const out = JSON.parse(JSON.stringify(mine));
    const union = (a, b) => [...new Set([...(a || []), ...(b || [])])];
    for (const group of JSON.parse(JSON.stringify(sent || []))) {
      if (!group || !group.id || !Array.isArray(group.members)) continue;
      const own = out.find((g) => g.id === group.id);
      if (!own) {
        out.push(group);
        continue;
      }
      own.name = group.name;
      own.aliases = union(own.aliases, group.aliases);
      for (const m of group.members) {
        const match = own.members.find((x) => x.id === m.id) || own.members.find((x) => nameKey(x.name) === nameKey(m.name));
        if (!match) {
          own.members.push(m);
          continue;
        }
        const renamed = nameKey(match.name) !== nameKey(m.name);
        const aliases = union(union(match.aliases, m.aliases), renamed ? [match.name] : []).filter((a) => nameKey(a) !== nameKey(m.name));
        match.name = m.name;
        if (aliases.length > 0) match.aliases = aliases;
      }
    }
    return out;
  }

  // --- Captures page ---

  function formatStageDate(date) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(date || '').trim());
    const month = m && ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m[2] - 1];
    return month ? `${Number(m[3])} ${month} ${m[1]}` : String(date || '').trim();
  }

  // Newest first. Stages without a date come last.
  function compareStageDates(a, b) {
    return b.date.localeCompare(a.date) || b.createdAt - a.createdAt;
  }

  // A saved session as the captures page shows it: what was performed, and one fit per member
  // who has a photo or a score. Pass sessions through linkSessionNames first.
  function toStage(s, groupNames) {
    const meta = s.meta || {};
    const text = (value) => String(value || '').trim();
    const group = groupNames[s.groupId] || '';
    const stage = {
      id: s.videoId,
      groupId: s.groupId || '',
      group,
      song: [text(meta.song) || (text(meta.show) ? '' : text(meta.videoTitle)), outfitLabel(s)].filter(Boolean).join(', ') || 'Untitled stage',
      show: text(meta.show),
      date: text(meta.date),
      when: formatStageDate(meta.date),
      createdAt: Number(s.createdAt) || 0,
    };
    stage.fits = activeSessionMembers(s)
      .filter((m) => m.frameId || normalizeScore(m.score) !== null)
      .map((m) => {
        const name = text(m.name) || 'No name';
        return {
          ...stage,
          key: `${stage.groupId}|${nameKey(name)}`,
          name,
          frameId: m.frameId || '',
          crop: m.crop,
          score: normalizeScore(m.score),
          favorite: Boolean(m.favorite),
          tags: m.tags || [],
          line: text(m.note) || (m.tags || []).join(', '),
        };
      });
    stage.average = computeSessionRatings(stage.fits).average;
    return stage;
  }

  // Tags in use, with Cute fit first and then the most used
  function fitTags(fits) {
    const counts = new Map();
    for (const f of fits) for (const t of new Set(f.tags)) counts.set(t, (counts.get(t) || 0) + 1);
    const first = (t) => Number(t === 'Cute fit');
    return [...counts].sort(([a, n], [b, m]) => first(b) - first(a) || m - n || a.localeCompare(b)).map(([t]) => t);
  }

  // Best first, and the newest first among equals. Equal fits share a rank.
  function rankFits(fits, { tag, groupId }) {
    const sorted = fits
      .filter((f) => f.score !== null && (!tag || f.tags.includes(tag)) && (!groupId || f.groupId === groupId))
      .sort((a, b) => compareFits(a, b) || compareStageDates(a, b));
    return sorted.map((f) => ({ ...f, rank: sorted.findIndex((x) => compareFits(x, f) === 0) + 1 }));
  }

  // The same member side by side, then members only one stage has. Stages with nobody in common
  // go best against best.
  function pairStages(a, b) {
    const left = [...a.fits].sort(compareFits);
    const right = [...b.fits].sort(compareFits);
    const pairs = [];
    const shared = left.some((x) => right.some((y) => y.key === x.key));
    for (const fit of shared ? a.fits : left) {
      const at = shared ? right.findIndex((y) => y.key === fit.key) : 0;
      pairs.push({ a: fit, b: (at >= 0 && right.splice(at, 1)[0]) || null });
    }
    pairs.push(...right.map((fit) => ({ a: null, b: fit })));
    pairs.sort((x, y) => Number(!x.a || !x.b) - Number(!y.a || !y.b));
    return pairs.map((p) => {
      const names = [...new Set([p.a, p.b].filter(Boolean).map((f) => f.name))];
      const diff = p.a && p.b && p.a.score !== null && p.b.score !== null ? p.b.score - p.a.score : null;
      return { ...p, name: names.join(' / '), diff };
    });
  }

  // Everyone with a photo, the ones with the most stages first
  function timelinePeople(fits) {
    const people = new Map();
    for (const f of fits) {
      const p = people.get(f.key) || { key: f.key, name: f.name, group: f.group, count: 0 };
      p.count += 1;
      people.set(f.key, p);
    }
    return [...people.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }

  // One member's fits, oldest first with undated ones at the end. `year` is set where it changes.
  function memberTimeline(fits, key) {
    const own = fits.filter((f) => f.key === key)
      .sort((a, b) => Number(!a.date) - Number(!b.date) || compareStageDates(b, a));
    const best = Math.max(...own.map((f) => f.score ?? -1));
    const yearOf = (f) => (f ? f.date.slice(0, 4) || 'No date' : '');
    return own.map((f, i) => ({
      ...f,
      year: yearOf(f) === yearOf(own[i - 1]) ? '' : yearOf(f),
      best: f.score !== null && f.score === best,
    }));
  }

  // Lines for a score graph from 10 down to at least 7, lower when a score needs it
  function scoreGridLines(scores) {
    const low = Math.min(7, ...scores.map((s) => Math.floor(s)));
    const step = low < 5 ? 2 : 1;
    const lines = [];
    for (let v = 10; v > low - step; v -= step) lines.push(v);
    return lines;
  }

  // =========================================================================
  // App only: every picture of a session, and where it belongs (Pure)
  // build-app.js puts this file after core.js.
  //
  // A member's main picture is still `member.frameId` with `member.crop`, and unsorted pictures are
  // still in `staging`, so older versions read these sessions as before. The rest is added beside it:
  //   sorted     [{ frameId, time, to }]  other pictures of a member, the group pile and the skipped pile
  //   stars      [frameId]                pictures chosen for the card, in order
  //   crops      { frameId: crop }        crops of pictures that aren't a member's main one
  //   faces      { frameId: [[x, y, h]] } where the faces are, see who.js
  //   originals  { frameId: frameId }     the picture an enhanced one came from, unless it is a main one
  // =========================================================================
  const GROUP_PILE = 'group';
  const SKIP_PILE = 'skip';
  const BURST_GAP = 0.8; // Seconds. Pictures closer together than this are one burst.
  const MAX_CARD_PICTURES = 5;

  function isPile(place) {
    return place === GROUP_PILE || place === SKIP_PILE;
  }

  // Makes the added parts agree with the rest, because an older version may have changed that
  function tidyPictures(s) {
    const text = (id) => typeof id === 'string' && id !== '';
    s.stars = Array.isArray(s.stars) ? [...new Set(s.stars.filter(text))] : [];
    for (const key of ['crops', 'originals', 'faces']) if (!s[key] || typeof s[key] !== 'object') s[key] = {};
    const seen = new Set(Object.values(s.members).flatMap((m) => (m ? [m.frameId, m.originalFrameId] : [])).filter(Boolean));
    const homeless = [];
    s.sorted = (Array.isArray(s.sorted) ? s.sorted : []).filter((x) => {
      if (!x || !text(x.frameId) || seen.has(x.frameId)) return false;
      seen.add(x.frameId);
      if (isPile(x.to) || s.members[x.to]) return true;
      homeless.push({ frameId: x.frameId, time: x.time });
      return false;
    });
    const waiting = new Set(homeless.map((x) => x.frameId));
    s.staging = [...homeless, ...s.staging.filter((x) => x && !seen.has(x.frameId) && !waiting.has(x.frameId))];
    for (const [id, m] of Object.entries(s.members)) {
      const next = m && !m.frameId && s.sorted.find((x) => x.to === id);
      if (next) setMainPicture(s, id, next.frameId);
    }
    return tidyCardEdits(s);
  }

  // Every picture with its place: '' for unsorted, a pile, or a member's id. In the order of the video.
  function pictureList(s, timeOf = () => null) {
    const at = (id, time) => timeOf(id) ?? (Number(time) || 0);
    const list = [
      ...s.staging.map((x) => ({ id: x.frameId, time: at(x.frameId, x.time), to: '' })),
      ...s.sorted.map((x) => ({ id: x.frameId, time: at(x.frameId, x.time), to: x.to })),
      ...s.order.filter((id) => s.members[id] && s.members[id].frameId)
        .map((id) => ({ id: s.members[id].frameId, time: at(s.members[id].frameId, 0), to: id })),
    ];
    list.sort((a, b) => a.time - b.time || (a.id < b.id ? -1 : 1));
    let burst = -1;
    return list.map((p, i) => {
      if (!i || p.time - list[i - 1].time > BURST_GAP) burst++;
      return { ...p, burst };
    });
  }

  function cropOf(s, id) {
    const m = Object.values(s.members).find((x) => x && x.frameId === id);
    return (m && m.crop) || s.crops[id] || null;
  }

  function setPictureCrop(s, id, crop) {
    const m = Object.values(s.members).find((x) => x && x.frameId === id);
    if (m) m.crop = normalizeCrop(crop);
    else s.crops[id] = normalizeCrop(crop);
  }

  // Swaps a member's main picture. The one before stays with the member, with its crop. '' leaves none.
  function setMainPicture(s, memberId, id, time = 0) {
    const m = s.members[memberId];
    if (!m || m.frameId === id) return;
    if (m.frameId) {
      s.sorted.push({ frameId: m.frameId, time, to: memberId });
      if (m.crop) s.crops[m.frameId] = m.crop;
      if (m.originalFrameId) s.originals[m.frameId] = m.originalFrameId;
    }
    delete m.originalFrameId;
    m.frameId = id;
    m.crop = normalizeCrop(s.crops[id]);
    if (!id) return;
    s.sorted = s.sorted.filter((x) => x.frameId !== id);
    if (s.originals[id]) m.originalFrameId = s.originals[id];
    delete s.crops[id];
    delete s.originals[id];
  }

  // The first chosen picture is the main one. Without one, the main picture stays unless it is blurry
  // and a sharp one came in.
  function settleMain(s, memberId, list, isBlurry) {
    const own = list.filter((p) => p.to === memberId);
    const has = (id) => own.some((p) => p.id === id);
    const now = s.members[memberId].frameId;
    let next = s.stars.find(has);
    if (!next && has(now) && !isBlurry(now)) next = now;
    if (!next) next = (own.find((p) => !isBlurry(p.id)) || own.find((p) => p.id === now) || own[0] || { id: '' }).id;
    const time = own.find((p) => p.id === now);
    setMainPicture(s, memberId, next, time ? time.time : 0);
  }

  // Moves pictures to a member, a pile, or back to unsorted ('')
  function placePictures(s, ids, to, { timeOf = () => null, isBlurry = () => false } = {}) {
    if (to && !isPile(to) && !s.members[to]) return;
    const moving = new Set(ids);
    const times = new Map(pictureList(s, timeOf).filter((p) => moving.has(p.id)).map((p) => [p.id, p.time]));
    const touched = new Set(to && !isPile(to) ? [to] : []);
    for (const id of s.order) {
      if (!s.members[id] || !moving.has(s.members[id].frameId)) continue;
      touched.add(id);
      setMainPicture(s, id, '');
    }
    s.staging = s.staging.filter((x) => !moving.has(x.frameId));
    s.sorted = s.sorted.filter((x) => !moving.has(x.frameId));
    for (const [frameId, time] of times) {
      if (to) s.sorted.push({ frameId, time, to });
      else s.staging.push({ frameId, time });
    }
    if (to === SKIP_PILE) s.stars = s.stars.filter((id) => !moving.has(id));
    const list = pictureList(s, timeOf);
    for (const id of touched) settleMain(s, id, list, isBlurry);
  }

  // Puts a picture on the card or takes it off. `main` makes it the member's first one.
  function starPicture(s, id, main, ctx = {}) {
    const has = s.stars.includes(id);
    const others = s.stars.filter((x) => x !== id);
    s.stars = main ? [id, ...others] : has ? others : [...others, id];
    const list = pictureList(s, ctx.timeOf);
    const place = (list.find((p) => p.id === id) || {}).to;
    if (place && !isPile(place)) settleMain(s, place, list, ctx.isBlurry || (() => false));
  }

  // The pictures a card uses for one member or the group pile: the main one, the chosen ones, then
  // one sharp picture from each other burst, and blurry ones only when nothing else is left
  function cardPictures(s, place, count, list, isBlurry = () => false) {
    const own = list.filter((p) => p.to === place);
    const byId = new Map(own.map((p) => [p.id, p]));
    const main = s.members[place] && s.members[place].frameId;
    const chosen = [...new Set([main, ...s.stars])].map((id) => byId.get(id)).filter(Boolean);
    const bursts = new Set(chosen.map((p) => p.burst));
    const rest = own.filter((p) => !chosen.includes(p));
    const fresh = [];
    const more = [];
    for (const p of rest.filter((x) => !isBlurry(x.id))) {
      (bursts.has(p.burst) ? more : fresh).push(p);
      bursts.add(p.burst);
    }
    return [...chosen, ...fresh, ...more, ...rest.filter((p) => isBlurry(p.id))].slice(0, count).map((p) => p.id);
  }

  // Puts a picture in one of the spots a card gives a member. A picture already there trades places.
  function swapCardPicture(s, place, shown, spot, id, ctx = {}) {
    const next = [...shown];
    const before = next.indexOf(id);
    if (before >= 0) next[before] = next[spot];
    next[spot] = id;
    const list = pictureList(s, ctx.timeOf);
    const own = new Set(list.filter((p) => p.to === place).map((p) => p.id));
    s.stars = [...s.stars.filter((x) => !own.has(x)), ...next];
    if (s.members[place]) settleMain(s, place, list, ctx.isBlurry || (() => false));
  }

  // Splits a box on a card between one member's pictures. The first one is the biggest.
  // `share` is how much of it that one gets, for 'main' and 'film'.
  function splitPictures(arrange, count, box, gap, share = arrange === 'film' ? 0.7 : 2 / 3) {
    const n = Math.max(1, count);
    const across = (list, area) => {
      const w = (area.w - gap * (list - 1)) / list;
      return Array.from({ length: list }, (_, i) => ({ x: area.x + i * (w + gap), y: area.y, w, h: area.h }));
    };
    if (n === 1 || arrange === 'one') return [{ ...box }];
    if (arrange === 'main') {
      const w = (box.w - gap) * share;
      const h = (box.h - gap * (n - 2)) / (n - 1);
      const small = Array.from({ length: n - 1 }, (_, i) => ({ x: box.x + w + gap, y: box.y + i * (h + gap), w: box.w - w - gap, h }));
      return [{ ...box, w }, ...small];
    }
    if (arrange === 'film') {
      const h = (box.h - gap) * share;
      return [{ ...box, h }, ...across(n - 1, { x: box.x, y: box.y + h + gap, w: box.w, h: box.h - h - gap })];
    }
    return across(n, box);
  }

  // How much of a member's box the biggest picture gets, so layouts can pick a shape that suits it
  function biggestPart(arrange, count, share) {
    const [first] = splitPictures(arrange, count, { x: 0, y: 0, w: 1, h: 1 }, 0, share);
    return { w: first.w, h: first.h };
  }

  // The number keys on Rate. `quick` means the last digit was typed just before this one:
  // 8 then 5 makes 8.5, and 1 then 0 makes 10. A 0 on its own is 10.
  function typedScore(score, digit, quick) {
    if (quick && digit === 0 && score === 1) return 10;
    if (quick && digit === 5 && score !== null && score < 10 && Number.isInteger(score)) return score + 0.5;
    return digit || 10;
  }

  // Compares how much fine detail a picture has with the best of its burst.
  // Returns the ids that look blurry beside the others. A picture on its own is never marked.
  function blurryPictures(list, sharpness) {
    const best = new Map();
    for (const p of list) if (sharpness[p.id] > 0) best.set(p.burst, Math.max(best.get(p.burst) || 0, sharpness[p.id]));
    return new Set(list.filter((p) => sharpness[p.id] > 0 && sharpness[p.id] < best.get(p.burst) * 0.4).map((p) => p.id));
  }

  // Same-burst blur detection using scale-free softness (0 crisp .. 1 blurry).
  // A picture on its own is never marked.
  function softnessBlurryPictures(list, softness, gap = 0.12) {
    const best = new Map();
    for (const p of list) {
      const v = softness[p.id];
      if (!Number.isFinite(v)) continue;
      best.set(p.burst, Math.min(best.has(p.burst) ? best.get(p.burst) : Infinity, v));
    }
    return new Set(list.filter((p) => Number.isFinite(softness[p.id]) && softness[p.id] > best.get(p.burst) + gap).map((p) => p.id));
  }

  // Variance of the Laplacian: high for crisp edges, low for motion blur
  function sharpnessOf(rgba, width, height) {
    const grey = new Float32Array(width * height);
    for (let i = 0; i < grey.length; i++) grey[i] = rgba[i * 4] * 0.299 + rgba[i * 4 + 1] * 0.587 + rgba[i * 4 + 2] * 0.114;
    let sum = 0;
    let squares = 0;
    let n = 0;
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const i = y * width + x;
        const v = grey[i - 1] + grey[i + 1] + grey[i - width] + grey[i + width] - 4 * grey[i];
        sum += v;
        squares += v * v;
        n++;
      }
    }
    return n ? squares / n - (sum / n) ** 2 : 0;
  }

  // A picture without its own crop follows the nearest one in its burst that has been moved,
  // because a person hardly moves between shots. Without one it starts on the face.
  function pictureCrop(s, id, list) {
    const moved = (x) => {
      const crop = cropOf(s, x);
      return crop && !sameValue(normalizeCrop(crop), normalizeCrop(null)) ? crop : null;
    };
    if (moved(id)) return moved(id);
    const at = list.findIndex((p) => p.id === id);
    if (at < 0) return null;
    const onFace = cropFromFaces((s.faces || {})[id], list[at].to === GROUP_PILE);
    const near = list
      .map((p, i) => ({ p, far: Math.abs(i - at) }))
      .filter(({ p, far }) => far && p.burst === list[at].burst && p.to === list[at].to && moved(p.id))
      .sort((a, b) => a.far - b.far)[0];
    return near ? moved(near.p.id) : onFace;
  }

  // =========================================================================
  // App only: guesses who is in a picture (Pure)
  // build-app.js puts this file after pictures.js. app/who/worker.js finds the faces.
  //
  // looks: Map of a picture's id to its faces, [{ x, y, h, d }]. x, y and h are the middle and the height
  // as shares of the picture, d describes the face in 128 numbers of length one. Only the places are saved, in
  // `session.faces`, { frameId: [[x, y, h]] }, with the member's own face first. Crops start from it.
  // =========================================================================
  // Measured on two real stages, sorting picture by picture: 9 of 10 guesses right, a guess for 4 of 10 pictures
  const FACE_LIMIT = 0.55; // A face further than this from a member's faces is never called theirs
  const FACE_LIMITS = { strict: 0.5, balanced: 0.55, more: 0.6 };
  const faceLimitFor = (mode) => FACE_LIMITS[mode] ?? FACE_LIMIT;
  const FACE_LEAD = 0.05; // How much closer the best member must be than the next one
  const GROUP_FACES = 4; // This many faces in a wide shot is a group picture. With two known members, one less.
  const GROUP_FACE_SIZE = 0.2; // In a wide shot, no face is taller than this. In closer ones, the others are often dancers.

  function faceGap(a, b) {
    let same = 0;
    for (let i = 0; i < a.length; i++) same += a[i] * b[i];
    return 1 - same;
  }

  // Mean of the two closest, so one odd example doesn't decide
  function gapToExamples(face, examples) {
    const near = examples.map((d) => faceGap(face.d, d)).sort((a, b) => a - b).slice(0, 2);
    return near.length ? near.reduce((sum, gap) => sum + gap, 0) / near.length : Infinity;
  }

  const bySize = (faces) => [...faces].sort((a, b) => b.h - a.h);

  // The biggest face and those of about the same size, so not the people behind
  function inFront(faces) {
    const sized = bySize(faces);
    return sized.filter((f) => f.h > sized[0].h * 0.6);
  }

  // Dancers stand close to a member in many shots, so three faces are only a group when two of them are members
  function looksLikeGroup(faces, examples, limit = FACE_LIMIT) {
    const tallest = Math.max(...faces.map((f) => f.h));
    const near = faces.filter((f) => f.h > tallest * 0.5);
    if (tallest > GROUP_FACE_SIZE || near.length < GROUP_FACES - 1) return false;
    if (near.length >= GROUP_FACES) return true;
    return new Set(near.map((f) => whoIs(f, examples, limit)).filter(Boolean).map((x) => x.to)).size > 1;
  }

  // Now and then one face is found twice. The bigger find stays.
  function onePerFace(faces) {
    return bySize(faces).reduce((kept, f) => (kept.some((k) => Math.hypot((k.x - f.x) * 16 / 9, k.y - f.y) < k.h * 0.5) ? kept : [...kept, f]), []);
  }

  // The member a face is closest to, or null when nobody is close enough or two are about as close
  function whoIs(face, examples, limit = FACE_LIMIT) {
    const [first, second] = examples.map(([to, known]) => ({ to, gap: gapToExamples(face, known) })).sort((a, b) => a.gap - b.gap);
    if (!first || first.gap > limit || (second && second.gap - first.gap < FACE_LEAD)) return null;
    return first;
  }

  // The faces of every member, from the pictures already sorted to them (plus any saved cross-stage bank).
  // Pictures with one face count first, and in the others it is the face closest to those.
  const MAX_SAVED_FACES = 12;
  const SAME_FACE_GAP = 0.04;

  const isFaceDescriptor = (d) => Array.isArray(d) && d.length === 128 && d.every((n) => typeof n === 'number' && Number.isFinite(n));

  function memberExamples(list, looks, bank = {}) {
    const out = new Map();
    if (bank && typeof bank === 'object') {
      for (const [to, saved] of Object.entries(bank)) {
        if (!to || isPile(to) || !Array.isArray(saved) || !saved.length) continue;
        const clean = saved.filter(isFaceDescriptor);
        if (clean.length) out.set(to, clean);
      }
    }
    const mixed = [];
    for (const p of list) {
      const faces = looks.get(p.id);
      if (!p.to || isPile(p.to) || !faces || !faces.length) continue;
      if (faces.length > 1) mixed.push(p);
      else out.set(p.to, [...(out.get(p.to) || []), faces[0].d]);
    }
    for (const p of mixed) out.set(p.to, [...(out.get(p.to) || []), ownFace(looks.get(p.id), out.get(p.to)).d]);
    return out;
  }

  // Merges single-face examples from the current stage into a per-group bank, skipping near-duplicates.
  function mergeFaceBank(bank, list, looks, max = MAX_SAVED_FACES) {
    const next = {};
    if (bank && typeof bank === 'object') {
      for (const [to, saved] of Object.entries(bank)) {
        if (!to || isPile(to) || !Array.isArray(saved)) continue;
        const clean = saved.filter(isFaceDescriptor).slice(-max);
        if (clean.length) next[to] = clean;
      }
    }
    const current = memberExamples(list, looks, {});
    for (const [to, descriptors] of current) {
      const listFor = next[to] ? [...next[to]] : [];
      for (const d of descriptors) {
        if (!isFaceDescriptor(d)) continue;
        if (listFor.some((old) => faceGap(old, d) < SAME_FACE_GAP)) continue;
        listFor.push(d);
      }
      if (listFor.length) next[to] = listFor.slice(-max);
    }
    return next;
  }

  function ownFace(faces, examples = []) {
    const sized = bySize(faces);
    if (!examples.length) return sized[0];
    return sized.map((face) => ({ face, gap: gapToExamples(face, examples) })).sort((a, b) => a.gap - b.gap)[0].face;
  }

  // Guesses a place for every unsorted picture it is sure enough about: Map of id to { to, gap }.
  // `refused` holds `picture member` pairs that were already turned down.
  // Pictures of one burst nearly always show the same person, so they help each other.
  function guessPlaces(list, looks, refused = new Set(), limit = FACE_LIMIT, bank = {}) {
    const examples = memberExamples(list, looks, bank);
    const guesses = new Map();
    const bursts = new Map();
    for (const p of list) {
      const faces = looks.get(p.id);
      if (p.to || !faces || !faces.length) continue;
      const isNot = (to) => refused.has(`${p.id} ${to}`);
      if (looksLikeGroup(faces, [...examples], limit) && !isNot(GROUP_PILE)) {
        guesses.set(p.id, { to: GROUP_PILE, gap: 0 });
        continue;
      }
      // The biggest face decides. Two members side by side is for you to decide, and so is a member beside
      // a bigger face that nobody knows yet.
      const known = [...examples].filter(([to]) => !isNot(to));
      const front = inFront(faces);
      const found = front.map((face) => ({ face, who: whoIs(face, known, limit) })).filter((x) => x.who);
      const main = found.filter((x) => x.face.h > front[0].h * 0.9);
      if (!main.length || found.some((x) => x.who.to !== main[0].who.to)) continue;
      const guess = main.map((x) => x.who).sort((a, b) => a.gap - b.gap)[0];
      guesses.set(p.id, guess);
      const best = bursts.get(p.burst);
      if (!best || guess.gap < best.gap) bursts.set(p.burst, guess);
    }
    for (const p of list) {
      const best = bursts.get(p.burst);
      const own = guesses.get(p.id);
      if (!p.to && best && !(own && own.to === GROUP_PILE) && !refused.has(`${p.id} ${best.to}`)) guesses.set(p.id, best);
    }
    return guesses;
  }

  // What is saved with the stage, so crops and cards know where people are
  function facePlaces(list, looks) {
    const examples = memberExamples(list, looks);
    const round = (n) => Math.round(n * 1000) / 1000;
    const out = {};
    for (const p of list) {
      const faces = looks.get(p.id);
      if (!faces) continue;
      const first = faces.length ? ownFace(faces, examples.get(p.to)) : null;
      out[p.id] = [first, ...bySize(faces).filter((f) => f !== first)].filter(Boolean).map((f) => [round(f.x), round(f.y), round(f.h)]);
    }
    return out;
  }

  // Where a crop starts when nobody moved it: on the member's face with room below it for the outfit,
  // or on the middle of everyone in a group picture
  function cropFromFaces(faces, isGroup) {
    if (!Array.isArray(faces) || !faces.length) return null;
    const [[x, y, tall]] = faces;
    if (!isGroup) return normalizeCrop({ fx: x, fy: y + tall * 1.2, zoom: 1 });
    const xs = faces.map((f) => f[0]);
    return normalizeCrop({ fx: (Math.min(...xs) + Math.max(...xs)) / 2, zoom: 1 });
  }

  // =========================================================================
  // App only: what was changed by hand on a stage's card (Pure)
  // build-app.js puts this file after pictures.js.
  //
  // `session.cardEdits` holds it. Places and sizes are shares of the card's width and height.
  //   words   { title, group, show, date, video, 'name:id' }  text used on the card only
  //   order   [memberId]                 this card's own order. Empty means the usual one
  //   people  { memberId: { hide, count, arrange } }
  //   fix     { frameId: { turn, flip, light, contrast, color } }
  //   extras  [{ id, text or picture, x, y, w, h, size, font, color, back, turn }]  x and y are the middle
  //   tiles   { cardKey: { memberId: { x, y, w, h, turn, z } } }      where a member's box was put
  //   parts   { cardKey: { partKey: { x, y, size, turn, color, hide } } }  how far a text was moved
  // The last two depend on the look and shape, so each has its own (see cardKeyOf).
  // =========================================================================
  const CARD_EDIT_PARTS = ['words', 'people', 'fix', 'tiles', 'parts'];
  const NO_FIX = { turn: 0, flip: false, light: 1, contrast: 1, color: 1 };

  function tidyCardEdits(s) {
    const e = s.cardEdits && typeof s.cardEdits === 'object' ? s.cardEdits : {};
    for (const key of CARD_EDIT_PARTS) if (!e[key] || typeof e[key] !== 'object') e[key] = {};
    e.order = Array.isArray(e.order) ? e.order.filter((id) => s.members[id]) : [];
    e.extras = Array.isArray(e.extras) ? e.extras.filter((x) => x && x.id && (typeof x.text === 'string' || typeof x.picture === 'string')) : [];
    // A picture that was deleted or moved to another outfit leaves the card too
    const here = new Set([...s.staging, ...(s.sorted || [])].map((x) => x.frameId).concat(Object.values(s.members).map((m) => m && m.frameId)));
    e.extras = e.extras.filter((x) => !x.picture || here.has(x.picture));
    for (const id of Object.keys(e.people)) if (!s.members[id]) delete e.people[id];
    s.cardEdits = e;
    return s;
  }

  // An enhanced picture takes over what the card knew about the one it came from
  function tradePicture(s, from, to) {
    const { fix, extras } = s.cardEdits;
    s.stars = s.stars.map((id) => (id === from ? to : id));
    if (fix[from]) fix[to] = fix[from];
    for (const x of extras) if (x.picture === from) x.picture = to;
  }

  function isEachLayout(settings) {
    return Boolean(settings.cardEach) || settings.cardLayout === 'solo';
  }

  // Cards with the same key place everything the same way
  function cardKeyOf(settings) {
    const { cardLayout } = settings;
    if (cardLayout === 'tierlist' || cardLayout === 'frames') return cardLayout;
    const shape = cardShape(settings);
    const big = LOOK_LAYOUTS.includes(cardLayout) && usesBigPhotos(cardLayout, settings.photoSize === 'big', shape);
    return [cardLayout, shape, big && 'big', isEachLayout(settings) && 'each'].filter(Boolean).join(' ');
  }

  // The session as its card shows it: own order, own words, and without the hidden members
  function stageForCard(s) {
    const { order, people, words } = s.cardEdits;
    const ids = [...new Set([...order, ...s.order])].filter((id) => s.members[id] && !(people[id] && people[id].hide));
    const members = Object.fromEntries(ids.map((id) => [id, { ...s.members[id], name: words[`name:${id}`] ?? s.members[id].name }]));
    const meta = { ...s.meta };
    for (const [word, key] of [['title', 'song'], ['show', 'show'], ['date', 'date'], ['video', 'videoTitle']]) if (word in words) meta[key] = words[word];
    return { ...s, order: ids, members, meta };
  }

  // How a member's pictures share the box: their own way, or the way everybody does
  function howFor(settings, place) {
    const own = (settings.edits && settings.edits.people[place]) || {};
    const arrange = own.arrange || settings.cardArrange;
    const count = place === GROUP_PILE || arrange === 'one' ? 1 : own.count || settings.cardPictures;
    return { arrange, count };
  }

  function tradePlaces(order, a, b) {
    return order.map((id) => (id === a ? b : id === b ? a : id));
  }

  // Applies the gap and the places chosen by hand to the boxes a layout came up with
  function placeTiles(tiles, ids, settings, width, height) {
    const gap = (settings.cardGap || 0) / 2;
    const own = (settings.edits && settings.edits.tiles[cardKeyOf(settings)]) || {};
    const edge = settings.cardLayout === 'cover' ? 0 : settings.cardEdge || 0;
    if (edge && tiles.length) {
      // Everything moves in from the sides and the bottom. The top stays under the title.
      const top = Math.min(...tiles.map((t) => t.y));
      const kx = (width - edge * 2) / width;
      const ky = (height - top - edge) / (height - top);
      tiles = tiles.map((t) => ({ ...t, x: edge + t.x * kx, y: top + (t.y - top) * ky, w: t.w * kx, h: t.h * ky }));
    }
    return tiles.map((t, i) => {
      const put = own[ids[i]];
      if (put) return { ...t, x: put.x * width, y: put.y * height, w: Math.max(8, put.w * width), h: Math.max(8, put.h * height) };
      return gap ? { ...t, x: t.x + gap, y: t.y + gap, w: Math.max(8, t.w - gap * 2), h: Math.max(8, t.h - gap * 2) } : t;
    });
  }

  // Moves a box so its nearest edge or middle lines up with one of `lines` ({ x: [], y: [] }).
  // Returns the move and the lines it met. `reach` is how near counts, per direction.
  function snapBox(box, lines, reach) {
    const nearest = (points, targets, max) => {
      let best = null;
      for (const p of points) {
        for (const t of targets) {
          const by = t - p;
          if (Math.abs(by) <= max && (!best || Math.abs(by) < Math.abs(best.by) - 1e-9)) best = { by, at: t };
        }
      }
      return best;
    };
    const x = nearest([box.x, box.x + box.w / 2, box.x + box.w], lines.x, reach.x);
    const y = nearest([box.y, box.y + box.h / 2, box.y + box.h], lines.y, reach.y);
    return { dx: x ? x.by : 0, dy: y ? y.by : 0, x: x ? x.at : null, y: y ? y.at : null };
  }

  // Drags a side or corner of a box. `side` is any of n, s, e, w together, like 'ne'.
  // With `keep`, a corner keeps the shape of the box.
  function resizeBox(box, side, dx, dy, { keep = false, min = 0.03 } = {}) {
    let { x, y, w, h } = box;
    if (side.includes('e')) w = Math.max(min, w + dx);
    if (side.includes('w')) w = Math.max(min, w - dx);
    if (side.includes('s')) h = Math.max(min, h + dy);
    if (side.includes('n')) h = Math.max(min, h - dy);
    if (keep && side.length === 2) {
      const k = Math.max(w / box.w, h / box.h);
      w = box.w * k;
      h = box.h * k;
    }
    if (side.includes('w')) x = box.x + box.w - w;
    if (side.includes('n')) y = box.y + box.h - h;
    return { x, y, w, h };
  }

  function normalizeFix(fix) {
    const f = { ...NO_FIX, ...fix };
    const num = (v, low, high, or) => (Number.isFinite(v) ? clamp(v, low, high) : or);
    return {
      turn: num(f.turn, -45, 45, 0), flip: Boolean(f.flip),
      light: num(f.light, 0.4, 1.8, 1), contrast: num(f.contrast, 0.4, 1.8, 1), color: num(f.color, 0, 2, 1),
    };
  }

  // How much a turned picture has to grow so its box stays full
  function coverTurn(turn, w, h) {
    const a = Math.abs((turn * Math.PI) / 180);
    return Math.cos(a) + Math.sin(a) * Math.max(w / h, h / w);
  }

  // =========================================================================
  // App only: card styles that work on every look, and the ready-made cards (Pure)
  // build-app.js puts this file after edits.js. cardstyle.js draws them, presets.js is where they are picked.
  // =========================================================================

  // Lettering. `file` is in app/fonts, the others are in the userscript. `k` evens out how big they look.
  const CARD_FONTS = {
    plain: { label: 'Plain', family: 'system-ui', weight: 800, k: 0.92 },
    bold: { label: 'Stage', family: 'KFR Barlow', weight: 900, style: 'italic', k: 1.05 },
    serif: { label: 'Fashion', family: 'KFR Bodoni', weight: 400, k: 1 },
    round: { label: 'Round', family: 'KFR Jua', weight: 400, k: 1 },
    pen: { label: 'Pen', family: 'KFR Pen', weight: 400, k: 1.25 },
    anton: { label: 'Poster', family: 'Anton', file: 'anton', k: 0.98 },
    bebas: { label: 'Tall', family: 'Bebas Neue', file: 'bebas-neue', k: 1.16 },
    playfair: { label: 'Magazine', family: 'Playfair Display', file: 'playfair-display', weight: 900, k: 0.94 },
    abril: { label: 'Cover', family: 'Abril Fatface', file: 'abril-fatface', k: 0.96 },
    cinzel: { label: 'Movie', family: 'Cinzel', file: 'cinzel', weight: 700, k: 0.84 },
    grotesk: { label: 'Modern', family: 'Space Grotesk', file: 'space-grotesk', weight: 700, k: 0.94 },
    syne: { label: 'Gallery', family: 'Syne', file: 'syne', weight: 800, k: 0.88 },
    unbounded: { label: 'Wide', family: 'Unbounded', file: 'unbounded', weight: 800, k: 0.72 },
    fredoka: { label: 'Bubble', family: 'Fredoka', file: 'fredoka', weight: 700, k: 1 },
    righteous: { label: 'Disco', family: 'Righteous', file: 'righteous', k: 0.95 },
    pacifico: { label: 'Script', family: 'Pacifico', file: 'pacifico', k: 0.84 },
    caveat: { label: 'Note', family: 'Caveat', file: 'caveat', weight: 700, k: 1.18 },
    monoton: { label: 'Neon', family: 'Monoton', file: 'monoton', k: 0.84 },
    vt323: { label: 'Terminal', family: 'VT323', file: 'vt323', k: 1.28 },
    pixel: { label: 'Pixel', family: 'Press Start 2P', file: 'press-start-2p', k: 0.6 },
  };

  const EXTRA_FONTS = Object.entries(CARD_FONTS).map(([id, f]) => [id, f.label]);

  // Colors as [id, name, background, second background for a fade, text, accent]
  const CARD_PALETTES = [
    ['paper', 'Paper', '#f7f3ea', '', '#1c1917', '#c2410c'],
    ['snow', 'Snow', '#ffffff', '', '#111111', '#e11d48'],
    ['pearl', 'Pearl', '#eeeae4', '#d6d0c8', '#2b2623', '#8a5a44'],
    ['stone', 'Stone', '#d9d9d6', '', '#1f2937', '#0f766e'],
    ['ink', 'Ink', '#101014', '', '#f8fafc', '#f43f5e'],
    ['coal', 'Coal and gold', '#14120e', '#292318', '#f8ecd0', '#e0b04a'],
    ['midnight', 'Midnight', '#0b1230', '#1b2a63', '#eaf0ff', '#7dd3fc'],
    ['forest', 'Forest', '#0f2a20', '#184435', '#effbf4', '#a3e635'],
    ['wine', 'Wine', '#3a0a1c', '#5f1230', '#ffeef3', '#fda4af'],
    ['plum', 'Plum', '#2a1140', '#4a1d6e', '#f7edff', '#f0abfc'],
    ['cherry', 'Cherry', '#d61f3a', '', '#fff7f2', '#ffd447'],
    ['tangerine', 'Tangerine', '#ff7a1a', '', '#1e0d02', '#ffffff'],
    ['lemon', 'Lemon', '#ffe04a', '', '#1b1a10', '#e6005c'],
    ['lime', 'Lime', '#c8f560', '', '#14210a', '#6d28d9'],
    ['cobalt', 'Cobalt', '#1a2ec4', '', '#ffffff', '#ffe14a'],
    ['hotpink', 'Hot pink', '#ff3d9a', '', '#ffffff', '#fff27a'],
    ['bubblegum', 'Bubblegum', '#ffd0e6', '#ffe9f4', '#6b1140', '#ff3d8f'],
    ['peach', 'Peach', '#ffe0cc', '#ffc7b0', '#5b2314', '#ef4c3b'],
    ['butter', 'Butter', '#fff3c4', '', '#51400d', '#e08a00'],
    ['mint', 'Mint', '#cdf3e2', '#e6fbf3', '#0f4436', '#0d9f74'],
    ['sky', 'Sky', '#cbe6ff', '#eaf5ff', '#16315f', '#3b7bff'],
    ['lilac', 'Lilac', '#e3d8ff', '#f3eeff', '#3a2373', '#8b5cf6'],
    ['sunset', 'Sunset', '#ff8a5c', '#d6379a', '#ffffff', '#ffe48a'],
    ['aurora', 'Aurora', '#0c3b4d', '#5b2a86', '#f0fdff', '#6ef3c5'],
    ['ocean', 'Ocean', '#0a5e9c', '#0bb3b0', '#ffffff', '#fff08a'],
    ['holo', 'Holo', '#ffd6f0', '#c4ecff', '#3b2a5c', '#a855f7'],
    ['cyber', 'Cyber', '#07070f', '#15082b', '#e9fbff', '#00f0ff'],
    ['matrix', 'Matrix', '#050a06', '', '#c9ffd6', '#2bff6a'],
  ].map(([id, name, back, back2, ink, mark]) => ({ id, name, values: { cardBack: back, cardBack2: back2, cardInk: ink, cardMark: mark, lookColors: 'own' } }));
  const OWN_COLORS = { cardBack: '', cardBack2: '', cardInk: '', cardMark: '', lookColors: 'own' };

  const CARD_FILTERS = {
    bw: { css: 'grayscale(1) contrast(1.12)' },
    faded: { css: 'saturate(0.7) contrast(0.86) brightness(1.1)', wash: ['#6f8cff', 'lighten', 0.16] },
    film: { css: 'saturate(0.88) contrast(1.06) sepia(0.18)', wash: ['#17324a', 'lighten', 0.55] },
    warm: { css: 'saturate(1.12) sepia(0.16) brightness(1.04)', wash: ['#ff9a3d', 'soft-light', 0.28] },
    cool: { css: 'saturate(0.96) contrast(1.04)', wash: ['#3d8bff', 'soft-light', 0.38] },
    pink: { css: 'brightness(1.06) saturate(1.05)', wash: ['#ff7ac0', 'soft-light', 0.46] },
    punch: { css: 'contrast(1.2) saturate(1.36)' },
    soft: { css: 'brightness(1.08) contrast(0.92) saturate(1.05)' },
    sepia: { css: 'sepia(0.78) contrast(1.02)' },
    duo: { css: 'grayscale(1) contrast(1.15) brightness(1.08)', wash: ['mark', 'multiply', 1] },
  };

  // Everything a ready-made card sets, beside the look. The first choice is always the look's own.
  Object.assign(SETTING_OPTIONS, {
    cardFont: [['own', 'Usual'], ...Object.entries(CARD_FONTS).map(([id, f]) => [id, f.label])],
    cardPattern: [
      ['own', 'Usual'], ['none', 'Plain'], ['photo', 'Blurred photo'], ['dots', 'Dots'], ['halftone', 'Halftone'], ['grid', 'Grid'], ['stripes', 'Stripes'],
      ['checks', 'Checks'], ['rays', 'Rays'], ['waves', 'Waves'], ['stars', 'Stars'], ['hearts', 'Hearts'], ['sparkle', 'Sparkles'], ['confetti', 'Confetti'],
    ],
    cardFilter: [['none', 'None'], ['bw', 'Black and white'], ['faded', 'Faded'], ['film', 'Film'], ['warm', 'Warm'], ['cool', 'Cool'], ['pink', 'Pink'], ['punch', 'Strong'], ['soft', 'Soft'], ['sepia', 'Old photo'], ['duo', 'Accent color']],
    cardCut: [['none', 'Straight'], ['arch', 'Arch'], ['oval', 'Oval'], ['slant', 'Slanted'], ['notch', 'Cut corners'], ['stamp', 'Stamp'], ['hexagon', 'Hexagon'], ['heart', 'Heart']],
    cardFrame: [['none', 'None'], ['line', 'Line'], ['double', 'Double'], ['thick', 'Thick'], ['corners', 'Corners'], ['dashed', 'Stitched'], ['film', 'Film strip'], ['neon', 'Neon']],
    cardFinish: [['none', 'None'], ['grain', 'Grain'], ['lines', 'Screen lines'], ['leak', 'Light leak'], ['vignette', 'Dark edges'], ['gloss', 'Gloss']],
    cardScoreStyle: [['own', 'Usual'], ['plain', 'Number'], ['circle', 'Circle'], ['pill', 'Pill'], ['star', 'Star'], ['heart', 'Heart'], ['burst', 'Sticker'], ['tag', 'Tag'], ['stamp', 'Ink stamp']],
    cardScoreSpot: [['tr', 'Top right'], ['tl', 'Top left'], ['br', 'Bottom right'], ['bl', 'Bottom left']],
  });
  const CARD_STYLE_OPTIONS = ['cardFont', 'cardPattern', 'cardFilter', 'cardCut', 'cardFrame', 'cardFinish', 'cardScoreStyle', 'cardScoreSpot'];
  Object.assign(CARD_NUMBERS, {
    cardEdge: [0, 80], // Empty room around the members
    cardTilt: [0, 10], // Degrees, one member left, the next right
    cardLine: [0, 16], // A line around each member's picture
    cardShadow: [0, 60],
    cardTextSize: [0, 140], // Percent. 0 is the usual
    cardPatternPower: [0, 200], // Percent. 0 is the usual
  });
  const CARD_STYLE_NUMBERS = ['cardEdge', 'cardTilt', 'cardLine', 'cardShadow', 'cardTextSize', 'cardPatternPower'];
  CARD_COLORS.push('cardBack2', 'cardLineColor');
  const CARD_STYLE_KEYS = [...CARD_STYLE_OPTIONS, ...CARD_STYLE_NUMBERS, 'cardBack2', 'cardLineColor', 'cardCaps', 'showNames'];
  CARD_SETUP_KEYS.push(...CARD_STYLE_KEYS);
  CARD_UNDO_KEYS.push(...CARD_STYLE_KEYS, 'cardPreset');
  SETUP_KEYS.push(...CARD_STYLE_KEYS);
  Object.assign(DEFAULT_SETTINGS, {
    ...Object.fromEntries(CARD_STYLE_OPTIONS.map((name) => [name, SETTING_OPTIONS[name][0][0]])),
    ...Object.fromEntries(CARD_STYLE_NUMBERS.map((name) => [name, 0])),
    cardBack2: '', cardLineColor: '', cardCaps: false, showNames: true,
    cardPresets: null, // Own ready-made cards: [{ id, name, values, places }]. null = take over the saved versions
    cardStars: null, // Ids of the ones kept beside the card. null = STARRED_FIRST
    cardPreset: '', // The own one that was picked last, so its changes can be saved
  });

  // --- More looks. All of them put the pictures first, so they come in one size. ---
  const MORE_LOOKS = [
    ['cover', 'Magazine cover'],
    ['clean', 'Gallery'],
    ['scrapbook', 'Scrapbook'],
    ['contact', 'Film roll'],
    ['blocks', 'Color blocks'],
    ['desktop', 'Desktop'],
    ['podium', 'Podium'],
    ['profile', 'Profiles'],
  ];
  const MORE_LOOK_COLORS = {
    cover: { bg: '#111114', ink: '#ffffff', sub: '#ffffff', accent: '#ff3355', empty: '#2a2a31' },
    clean: { bg: '#f6f4f0', ink: '#1a1a1a', sub: '#6a655e', accent: '#b4532a', empty: '#e2ded7' },
    scrapbook: { bg: '#e9dcc5', ink: '#3b2a1c', sub: '#6b5540', accent: '#d8415d', empty: '#d8ccb8' },
    contact: { bg: '#0b0b0b', ink: '#f4f1ea', sub: '#ff9d2e', accent: '#ff9d2e', empty: '#1f1f1f' },
    blocks: { bg: '#fff6e6', ink: '#15131a', sub: '#15131a', accent: '#ff4d2e', empty: '#d9d2c5' },
    desktop: { bg: '#1e8f8f', ink: '#101010', sub: '#101010', accent: '#1a2ea8', empty: '#d6d6d6' },
    podium: { bg: '#191033', ink: '#ffffff', sub: '#cfc4f2', accent: '#ffcf3f', empty: '#33265c' },
    profile: { bg: '#eef1f6', ink: '#141a26', sub: '#566074', accent: '#ff3d77', empty: '#d3d9e4' },
  };
  CARD_LAYOUTS.push(...MORE_LOOKS);
  PHOTO_LAYOUTS.push(...MORE_LOOKS.map(([id]) => id));
  RANKED_LAYOUTS.push('cover', 'podium');

  function moreLookColors(layout, hue) {
    const own = { ...MORE_LOOK_COLORS[layout] };
    if (hue === null || layout === 'contact') return own;
    if (hexLuminance(own.bg) > 0.4) return { ...own, bg: hslToHex(hue, 0.55, 0.9), accent: hslToHex(hue, 0.75, 0.42) };
    return { ...own, bg: hslToHex(hue, 0.6, layout === 'desktop' ? 0.36 : 0.14), accent: layout === 'desktop' ? hslToHex(hue, 0.7, 0.26) : own.accent };
  }

  function solveMoreLook(layout, n, width, height, part) {
    const area = (top, side, bottom) => ({ x: side, y: top, w: width - side * 2, h: height - top - bottom });
    if (layout === 'cover') {
      const rest = Math.max(0, n - 1);
      const rows = rest > 7 ? 2 : 1;
      const each = Math.ceil(rest / rows) || 1;
      const w = Math.min(340, (width - 60 - (each - 1) * 10) / each);
      const h = Math.min(w * 1.34, rows > 1 ? 210 : 330);
      const strip = height - 74 - rows * h - (rows - 1) * 10;
      const tiles = n ? [{ x: 0, y: 0, w: width, h: height }] : [];
      for (let i = 0; i < rest; i++) tiles.push({ x: 30 + (i % each) * (w + 10), y: strip + Math.floor(i / each) * (h + 10), w, h });
      return { width, height, top: 0, strip: rest ? strip : height - 74, tiles };
    }
    if (layout === 'clean') return { width, height, top: 196, caption: 66, tiles: fillRows(n, area(196, 56, 60), 26, 66, part) };
    if (layout === 'scrapbook') return { width, height, top: 188, tiles: fillRows(n, area(188, 44, 60), 30, 0, part) };
    if (layout === 'contact') return { width, height, top: 96, caption: 74, tiles: fillRows(n, area(134, 0, 0), 6, 74, part) };
    if (layout === 'blocks') return { width, height, top: 118, tiles: fillRows(n, area(118, 0, 0), 0, 0, part) };
    if (layout === 'desktop') return { width, height, top: 24, bar: 58, tiles: fillRows(n, area(24, 22, 80), 18, 0, part) };
    if (layout === 'profile') {
      const cols = n > 5 ? 2 : 1;
      const rows = Math.max(1, Math.ceil(n / cols));
      const gap = 16;
      const top = 138;
      const w = (width - 60 - gap * (cols - 1)) / cols;
      const h = (height - top - 56 - gap * (rows - 1)) / rows;
      const photo = w * (cols > 1 ? 0.56 : 0.62);
      const tiles = Array.from({ length: n }, (_, i) => ({ x: 30 + (i % cols) * (w + gap), y: top + Math.floor(i / cols) * (h + gap), w: photo, h }));
      return { width, height, top, photo, info: w - photo, tiles };
    }
    // The podium: second, first, third, and the others below
    const rest = Math.max(0, n - 3);
    const top = 184;
    const low = rest ? Math.round((height - top) * (rest > 6 ? 0.36 : 0.26)) : 20;
    const base = height - low - (rest ? 30 : 0);
    const cols = Math.min(3, n);
    const w = (width - 60 - (cols - 1) * 14) / (cols || 1);
    const steps = [150, 104, 72];
    const place = cols === 3 ? [1, 0, 2] : [0, 1, 2];
    const tiles = Array.from({ length: cols }, (_, i) => {
      const y = top + i * (base - top) * 0.09;
      return { x: 30 + place[i] * (w + 14), y, w, h: base - steps[i] - y };
    });
    // One or two alone would be stretched across the whole card
    const wide = Math.min(width - 60, rest * (low - 18) * 1.7);
    tiles.push(...fillRows(rest, { x: (width - wide) / 2, y: base + 14, w: wide, h: low - 18 }, 10, 0, part));
    return { width, height, top, steps, tiles };
  }

  // --- Ready-made cards ---
  // Picking one sets all of these, so nothing of the one before stays behind. The shape, the texts
  // and what the card shows are the person's own choice and stay as they are.
  const PRESET_BASE = {
    cardLayout: 'grid', photoSize: 'big', cardArrange: 'one', cardPictures: 3, cardTheme: 'violet', cardAccentFrame: 'none',
    cardGap: 0, cardRound: 0, cardShare: 0, ...OWN_COLORS,
    ...Object.fromEntries([...CARD_STYLE_KEYS].map((name) => [name, DEFAULT_SETTINGS[name]])),
  };
  delete PRESET_BASE.showNames;
  const PRESET_GROUPS = [['clean', 'Clean'], ['cute', 'Cute'], ['bold', 'Bold'], ['dark', 'Dark'], ['retro', 'Retro'], ['soft', 'Soft']];
  const palette = (id) => CARD_PALETTES.find((p) => p.id === id).values;
  const preset = (name, groups, layout, how, colors, more = {}) => {
    const [arrange, count] = how.split(' ');
    const values = { ...PRESET_BASE, cardLayout: layout, cardArrange: arrange, ...(count ? { cardPictures: Number(count) } : {}), ...(colors ? palette(colors) : {}), ...more };
    return { id: normalizeText(name).replace(/[^a-z0-9]+/g, '-'), name, groups: groups.split(' '), values };
  };
  const CARD_VERSIONS = [
    preset('Music show, 3 side by side', 'bold', 'musicshow', 'side 3'),
    preset('Photocards, main and small', 'cute', 'photocard', 'main 3'),
    preset('Lookbook, film strip', 'clean', 'lookbook', 'film 4'),
    preset('Photo wall, main and small', 'dark', 'wall', 'main 3'),
    preset('Photocards, one each', 'cute', 'photocard', 'one'),
    preset('Lookbook, 2 side by side', 'clean', 'lookbook', 'side 2'),
    preset('Classic grid', 'dark', 'grid', 'one'),
    preset('Tier list', 'dark', 'tierlist', 'one'),
    // Clean
    preset('Gallery', 'clean', 'clean', 'one'),
    preset('Gallery, pairs', 'clean', 'clean', 'side 2', 'snow', { cardFont: 'grotesk' }),
    preset('Museum arches', 'clean soft', 'clean', 'one', 'pearl', { cardCut: 'arch', cardFont: 'cinzel' }),
    preset('Paper lookbook', 'clean soft', 'lookbook', 'main 3', 'paper', { cardFont: 'playfair', cardGap: 14 }),
    preset('Fashion cover', 'clean bold', 'cover', 'one', '', { cardFont: 'abril' }),
    preset('Quiet profiles', 'clean', 'profile', 'side 2', 'stone', { cardFont: 'grotesk', cardRound: 10 }),
    preset('Black and white', 'clean dark', 'clean', 'side 2', 'snow', { cardFilter: 'bw', cardFont: 'bebas', cardMark: '#111111' }),
    // Cute
    preset('Scrapbook', 'cute retro', 'scrapbook', 'one'),
    preset('Pink scrapbook', 'cute', 'scrapbook', 'one', 'bubblegum', { cardPattern: 'hearts', cardFont: 'pacifico' }),
    preset('Bubblegum cards', 'cute', 'photocard', 'main 3', 'bubblegum', { cardPattern: 'hearts', cardGap: 12, cardFont: 'fredoka' }),
    preset('Lilac stars', 'cute soft', 'photocard', 'side 2', 'lilac', { cardPattern: 'stars', cardFont: 'fredoka', cardGap: 10 }),
    preset('Heart frames', 'cute', 'clean', 'one', 'peach', { cardCut: 'heart', cardFont: 'pacifico', cardPattern: 'dots' }),
    preset('Mint stickers', 'cute', 'blocks', 'one', 'mint', { cardFont: 'fredoka', cardScoreStyle: 'burst' }),
    preset('Lemon pop', 'cute bold', 'blocks', 'side 2', 'lemon', { cardFont: 'round', cardPattern: 'dots' }),
    preset('Holo photocards', 'cute soft', 'photocard', 'one', 'holo', { cardPattern: 'sparkle', cardFinish: 'gloss', cardTilt: 2, cardGap: 18 }),
    preset('Love letter', 'cute soft', 'scrapbook', 'side 2', 'peach', { cardFont: 'caveat', cardCut: 'stamp', cardFilter: 'soft' }),
    // Bold
    preset('Magazine cover', 'bold', 'cover', 'one'),
    preset('Red issue', 'bold', 'cover', 'one', 'cherry', { cardFont: 'anton', cardFilter: 'punch' }),
    preset('Color blocks', 'bold', 'blocks', 'one'),
    preset('Podium', 'bold dark', 'podium', 'one'),
    preset('Cherry podium', 'bold', 'podium', 'one', 'cherry', { cardFont: 'anton', cardPattern: 'rays' }),
    preset('Cobalt stage', 'bold', 'musicshow', 'main 3', 'cobalt', { cardPattern: 'halftone', cardGap: 10 }),
    preset('Tangerine poster', 'bold', 'wall', 'side 2', 'tangerine', { cardFont: 'anton', cardGap: 16, cardEdge: 24, cardCaps: true }),
    preset('Duotone', 'bold', 'blocks', 'one', 'hotpink', { cardFilter: 'duo', cardFont: 'unbounded', cardMark: '#ffe14a' }),
    preset('Slanted', 'bold', 'wall', 'one', 'ink', { cardCut: 'slant', cardGap: 10, cardEdge: 20, cardFont: 'bebas' }),
    preset('Comic', 'bold cute', 'wall', 'main 3', 'lemon', { cardPattern: 'halftone', cardLine: 6, cardLineColor: '#111111', cardGap: 18, cardEdge: 18, cardFont: 'anton', cardScoreStyle: 'burst' }),
    preset('Sunset show', 'bold soft', 'musicshow', 'side 2', 'sunset', { cardFont: 'righteous', cardGap: 10, cardRound: 14 }),
    // Dark
    preset('Midnight lookbook', 'dark', 'lookbook', 'main 3', 'midnight', { cardGap: 10 }),
    preset('Gold premiere', 'dark', 'clean', 'one', 'coal', { cardFont: 'cinzel', cardFrame: 'double', cardLine: 2, cardLineColor: '#e0b04a' }),
    preset('Black arches', 'dark', 'clean', 'one', 'ink', { cardCut: 'arch', cardFont: 'syne' }),
    preset('Neon night', 'dark retro', 'clean', 'one', 'cyber', { cardFont: 'monoton', cardFrame: 'neon', cardGap: 4, cardLine: 4, cardLineColor: '#ff2fd0', cardRound: 16 }),
    preset('Aurora profiles', 'dark', 'profile', 'side 2', 'aurora', { cardFont: 'syne', cardRound: 18, cardPattern: 'waves' }),
    preset('Wine podium', 'dark', 'podium', 'one', 'wine', { cardFont: 'playfair', cardCut: 'arch' }),
    preset('Backstage', 'dark', 'wall', 'main 3', 'ink', { cardPattern: 'photo', cardGap: 16, cardEdge: 26, cardRound: 14, cardShadow: 24 }),
    preset('Noir', 'dark clean', 'cover', 'one', 'ink', { cardFilter: 'bw', cardFont: 'playfair', cardFinish: 'grain' }),
    preset('Emerald', 'dark', 'lookbook', 'side 2', 'forest', { cardFont: 'abril', cardGap: 12, cardRound: 6 }),
    // Retro
    preset('Film roll', 'retro dark', 'contact', 'one'),
    preset('Film roll, three each', 'retro dark', 'contact', 'side 3', '', { cardFilter: 'film' }),
    preset('Desktop', 'retro cute', 'desktop', 'one'),
    preset('Pink desktop', 'retro cute', 'desktop', 'side 2', 'hotpink', { cardFont: 'vt323', cardInk: '#3a0a24', cardMark: '#d6127a', cardPattern: 'checks' }),
    preset('Pixel game', 'retro dark', 'desktop', 'one', 'plum', { cardFont: 'pixel', cardFinish: 'lines', cardInk: '#1c0b2b', cardMark: '#7a2fd0' }),
    preset('Terminal', 'retro dark', 'profile', 'one', 'matrix', { cardFont: 'vt323', cardFinish: 'lines', cardFrame: 'line' }),
    preset('Disco', 'retro bold', 'podium', 'one', 'plum', { cardFont: 'righteous', cardPattern: 'rays', cardCut: 'oval' }),
    preset('Old album', 'retro soft', 'scrapbook', 'one', 'pearl', { cardFilter: 'sepia', cardFont: 'pen' }),
    preset('VHS', 'retro dark', 'wall', 'side 2', 'ink', { cardFont: 'vt323', cardFinish: 'lines', cardFilter: 'cool', cardGap: 8 }),
    preset('Light leak', 'retro soft', 'lookbook', 'one', 'paper', { cardFilter: 'faded', cardFinish: 'leak', cardFont: 'grotesk', cardGap: 14, cardEdge: 14 }),
    preset('Postage', 'retro clean', 'clean', 'one', 'butter', { cardCut: 'stamp', cardFont: 'cinzel', cardScoreStyle: 'stamp' }),
    // Soft
    preset('Cloud', 'soft clean', 'clean', 'side 2', 'sky', { cardRound: 26, cardFont: 'fredoka', cardShadow: 26 }),
    preset('Peach cover', 'soft', 'cover', 'one', 'peach', { cardFilter: 'warm', cardFont: 'pacifico', cardInk: '#ffffff' }),
    preset('Ovals', 'soft clean', 'clean', 'one', 'mint', { cardCut: 'oval', cardFont: 'playfair' }),
    preset('Butter cards', 'soft cute', 'photocard', 'one', 'butter', { cardPattern: 'grid', cardFont: 'caveat', cardGap: 14 }),
    preset('Dreamy', 'soft', 'wall', 'main 3', 'holo', { cardFilter: 'pink', cardGap: 18, cardEdge: 26, cardRound: 24, cardFont: 'pacifico', cardPattern: 'sparkle' }),
    preset('Ocean grid', 'soft bold', 'wall', 'one', 'ocean', { cardGap: 20, cardEdge: 26, cardRound: 30, cardFont: 'fredoka', cardPattern: 'waves', cardScoreStyle: 'circle' }),
  ];
  const STARRED_FIRST = CARD_VERSIONS.slice(0, 8).map((v) => v.id);
  const MAX_CARD_PRESETS = 60;

  const plainObject = (x) => Boolean(x) && typeof x === 'object' && !Array.isArray(x);

  // Own ready-made cards and stars, whatever was stored. The first time, the saved versions come along.
  function tidyPresets(out) {
    const from = Array.isArray(out.cardPresets) ? out.cardPresets
      : (Array.isArray(out.setups) ? out.setups : []).filter(plainObject).map((x, i) => ({ id: `mine-${i}`, name: x.name, values: x.values }));
    const seen = new Set();
    out.cardPresets = from.filter((x) => plainObject(x) && plainObject(x.values) && typeof x.name === 'string' && x.name.trim()).map((x, i) => {
      let id = typeof x.id === 'string' && x.id ? x.id : `mine-${i}`;
      while (seen.has(id)) id += '-';
      seen.add(id);
      return { id, name: x.name.trim().slice(0, 40), values: pickSetupValues(x.values, CARD_SETUP_KEYS), ...(plainObject(x.places) ? { places: x.places } : {}) };
    }).filter((x) => Object.keys(x.values).length > 0).slice(0, MAX_CARD_PRESETS);
    // One saved before a style existed never had it
    for (const x of out.cardPresets) x.values = { ...PRESET_BASE, ...x.values };
    out.cardStars = Array.isArray(out.cardStars) ? [...new Set(out.cardStars.filter((id) => typeof id === 'string'))] : [...STARRED_FIRST];
    if (typeof out.cardPreset !== 'string') out.cardPreset = '';
  }

  // --- What was placed by hand, kept with an own card ---
  // Members differ from stage to stage, so they are kept by their number on the card.
  function takePlaces(edits, key, people) {
    const tiles = {};
    const parts = {};
    for (const [id, box] of Object.entries(edits.tiles[key] || {})) {
      const at = people.indexOf(id);
      if (at >= 0) tiles[at] = box;
    }
    for (const [name, change] of Object.entries(edits.parts[key] || {})) {
      const [word, id] = name.split(':');
      const at = people.indexOf(id);
      if (!id) parts[name] = change;
      else if (at >= 0) parts[`${word}:${at}`] = change;
    }
    const extras = edits.extras.filter((x) => typeof x.text === 'string');
    if (!Object.keys(tiles).length && !Object.keys(parts).length && !extras.length) return null;
    return JSON.parse(JSON.stringify({ key, tiles, parts, extras }));
  }

  // The other way round. Texts of an earlier ready-made card make room, the person's own stay.
  function putPlaces(edits, places, people, newId) {
    const copy = JSON.parse(JSON.stringify(places));
    const tiles = {};
    const parts = {};
    for (const [at, box] of Object.entries(copy.tiles || {})) if (people[at]) tiles[people[at]] = box;
    for (const [name, change] of Object.entries(copy.parts || {})) {
      const [word, at] = name.split(':');
      if (at === undefined) parts[name] = change;
      else if (people[at]) parts[`${word}:${people[at]}`] = change;
    }
    edits.tiles[copy.key] = tiles;
    edits.parts[copy.key] = parts;
    const extras = (Array.isArray(copy.extras) ? copy.extras : []).filter((x) => x && typeof x.text === 'string');
    edits.extras = [...edits.extras.filter((x) => !x.preset && !extras.some((n) => n.text === x.text)), ...extras.map((x) => ({ ...x, id: newId(), preset: true }))];
  }

  // --- Shuffle ---
  const SHUFFLE_LOCKS = [['look', 'Look'], ['pictures', 'Pictures'], ['colors', 'Colors'], ['letters', 'Lettering'], ['style', 'Style']];
  const LOCK_KEYS = {
    look: ['cardLayout', 'photoSize'],
    pictures: ['cardArrange', 'cardPictures', 'cardShare'],
    colors: ['cardTheme', 'customThemeBg', 'customThemeAccent', 'cardLineColor', ...Object.keys(OWN_COLORS)],
    letters: ['cardFont', 'cardCaps', 'cardTextSize'],
  };

  // A new card made at random, but never with more than a few loud things at once
  function shuffleCard(now, locked = [], random = Math.random) {
    const any = (list) => list[Math.floor(random() * list.length)];
    const chance = (p) => random() < p;
    const options = (name) => SETTING_OPTIONS[name].slice(1).map(([id]) => id);
    const next = { ...PRESET_BASE };
    next.cardLayout = any(CARD_LAYOUTS.map(([id]) => id).filter((id) => !['solo', 'tierlist', 'frames', now.cardLayout].includes(id)));
    next.cardArrange = any(['one', 'one', 'side', 'side', 'main', 'film']);
    next.cardPictures = next.cardArrange === 'side' ? any([2, 2, 3]) : any([3, 3, 4]);
    if (chance(0.88)) Object.assign(next, any(CARD_PALETTES.filter((p) => p.values.cardBack !== now.cardBack)).values);
    if (chance(0.85)) next.cardFont = any(options('cardFont').filter((id) => id !== now.cardFont));
    const open = !['photocard', 'scrapbook', 'cover', 'contact', 'blocks', 'desktop'].includes(next.cardLayout);
    if (open && chance(0.6)) Object.assign(next, { cardGap: any([10, 16, 24]), cardEdge: any([0, 18, 30]), cardRound: any([0, 0, 12, 26]) });
    const loud = [
      () => { next.cardPattern = any(options('cardPattern').slice(1)); if (open && !next.cardGap) next.cardGap = 18; },
      () => { next.cardPattern = any(['dots', 'halftone', 'stripes', 'waves', 'sparkle', 'photo']); if (open && !next.cardGap) next.cardGap = 18; },
      () => { next.cardFilter = any(options('cardFilter')); },
      () => { if (['clean', 'wall', 'podium', 'profile', 'lookbook'].includes(next.cardLayout)) { next.cardCut = any(options('cardCut').filter((id) => id !== 'heart' || next.cardLayout === 'clean')); next.cardRound = 0; if (!next.cardGap) next.cardGap = 12; } },
      () => { if (['clean', 'scrapbook', 'profile', 'podium', 'grid'].includes(next.cardLayout)) next.cardFrame = any(options('cardFrame')); },
      () => { next.cardFinish = any(options('cardFinish')); },
      () => { next.cardScoreStyle = any(options('cardScoreStyle')); },
      () => { if (open) Object.assign(next, { cardLine: any([3, 6]), cardGap: next.cardGap || 16 }); },
      () => { if (open) Object.assign(next, { cardTilt: any([1, 2, 3]), cardGap: Math.max(20, next.cardGap), cardShadow: 24 }); },
    ];
    for (let left = any([1, 2, 2, 3]); left > 0; left--) loud.splice(Math.floor(random() * loud.length), 1)[0]();
    for (const lock of locked) {
      const names = LOCK_KEYS[lock] || Object.keys(PRESET_BASE).filter((name) => !Object.values(LOCK_KEYS).flat().includes(name));
      for (const name of names) if (name in next) next[name] = now[name];
    }
    return next;
  }
  /* __KFR_CORE_END__ */

  // If loaded in a pure test runner (no document/window), export core and stop.
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return;
  }

  // =========================================================================
  // 8. Browser Runtime Utilities & Cleanup Registry
  // =========================================================================
  const HOST_ID = 'kpop-fit-rater-host';
  const prevHost = document.getElementById(HOST_ID);
  // A host without our cleanup hook belongs to a second installed copy of this script
  let otherCopyFound = Boolean(prevHost && typeof prevHost.__kfrCleanup !== 'function');
  if (prevHost) {
    if (typeof prevHost.__kfrCleanup === 'function') prevHost.__kfrCleanup();
    prevHost.remove();
  }

  const cleanupCallbacks = [];
  const activeObjectUrls = new Set();
  const pendingTimers = new Set();

  function addListener(target, type, handler, options) {
    target.addEventListener(type, handler, options);
    cleanupCallbacks.push(() => target.removeEventListener(type, handler, options));
  }

  function trackTimeout(fn, ms) {
    const entry = { id: null, isInterval: false };
    entry.id = setTimeout(() => {
      pendingTimers.delete(entry);
      fn();
    }, ms);
    pendingTimers.add(entry);
    return entry;
  }

  function trackInterval(fn, ms) {
    const entry = { id: setInterval(fn, ms), isInterval: true };
    pendingTimers.add(entry);
    return entry;
  }

  function cancelTimer(entry) {
    if (!entry) return;
    if (entry.isInterval) clearInterval(entry.id);
    else clearTimeout(entry.id);
    pendingTimers.delete(entry);
  }

  function makeObjectUrl(blob) {
    const url = URL.createObjectURL(blob);
    activeObjectUrls.add(url);
    return url;
  }

  function revokeObjectUrl(url) {
    if (url && activeObjectUrls.has(url)) {
      URL.revokeObjectURL(url);
      activeObjectUrls.delete(url);
    }
  }

  function revokeAllObjectUrls() {
    for (const url of activeObjectUrls) URL.revokeObjectURL(url);
    activeObjectUrls.clear();
  }

  function runCleanup() {
    flushPendingSave();
    for (const entry of pendingTimers) {
      if (entry.isInterval) clearInterval(entry.id);
      else clearTimeout(entry.id);
    }
    pendingTimers.clear();
    revokeAllObjectUrls();
    thumbUrlCache.clear();
    while (cleanupCallbacks.length > 0) {
      try {
        cleanupCallbacks.pop()();
      } catch (_) {
        // Ignore teardown errors
      }
    }
  }

  function genId(prefix) {
    return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  }

  function formatTime(sec) {
    if (!Number.isFinite(sec)) return '0:00';
    const total = Math.max(0, Math.floor(sec));
    const m = Math.floor(total / 60);
    const s = total % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  }

  function formatBytes(bytes) {
    if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function clearChildren(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    activeObjectUrls.add(url);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    trackTimeout(() => {
      if (activeObjectUrls.delete(url)) URL.revokeObjectURL(url);
    }, 5000);
  }

  function sanitizeFilename(name) {
    return String(name || 'kpop-fit-card')
      .replace(/[<>:"/\\|?*\u0000-\u001f]+/g, '-')
      .replace(/\s+/g, '_')
      .replace(/[. ]+$/, '')
      .slice(0, 80) || 'kpop-fit-card';
  }

  // =========================================================================
  // 9. RosterStore (GM_getValue / GM_setValue)
  // =========================================================================
  const RosterStore = {
    getSettings() {
      try {
        const raw = typeof GM_getValue === 'function' ? GM_getValue(GM_KEY_SETTINGS, null) : null;
        return migrateSettings(raw);
      } catch (_) {
        return migrateSettings(null);
      }
    },
    saveSettings(settings) {
      const clean = migrateSettings(settings);
      if (typeof GM_setValue === 'function') {
        GM_setValue(GM_KEY_SETTINGS, clean);
      }
      return clean;
    },
    getRosters() {
      let seededIds = null;
      try {
        const rawSeeded = typeof GM_getValue === 'function' ? GM_getValue(GM_KEY_SEEDED_IDS, null) : null;
        if (Array.isArray(rawSeeded)) seededIds = rawSeeded;
      } catch (_) {
        seededIds = null;
      }

      try {
        const raw = typeof GM_getValue === 'function' ? GM_getValue(GM_KEY_ROSTERS, null) : null;
        if (Array.isArray(raw)) {
          const list = raw;
          const seen = new Set(seededIds || list.map((r) => r && r.id).filter(Boolean));
          let changed = false;
          let seededChanged = !seededIds;

          for (const def of DEFAULT_ROSTERS) {
            if (seen.has(def.id)) continue;
            const exists = list.some(
              (r) => r && (r.id === def.id || (typeof r.name === 'string' && r.name.toLowerCase() === def.name.toLowerCase()))
            );
            if (!exists) {
              list.push(JSON.parse(JSON.stringify(def)));
              changed = true;
            }
            seen.add(def.id);
            seededChanged = true;
          }

          if (changed) this.saveRosters(list);
          if (seededChanged && typeof GM_setValue === 'function') {
            GM_setValue(GM_KEY_SEEDED_IDS, Array.from(seen));
          }
          return list;
        }
      } catch (_) {
        // Fallback to seed
      }

      const fresh = JSON.parse(JSON.stringify(DEFAULT_ROSTERS));
      if (typeof GM_setValue === 'function') {
        GM_setValue(GM_KEY_SEEDED_IDS, DEFAULT_ROSTERS.map((r) => r.id));
      }
      return fresh;
    },
    addMissingDefaults(list) {
      const added = [];
      let seededIds = [];
      try {
        const rawSeeded = typeof GM_getValue === 'function' ? GM_getValue(GM_KEY_SEEDED_IDS, null) : null;
        if (Array.isArray(rawSeeded)) seededIds = rawSeeded;
      } catch (_) {
        seededIds = [];
      }
      const seen = new Set(seededIds);
      for (const def of DEFAULT_ROSTERS) {
        const exists = list.some(
          (r) => r && (r.id === def.id || (typeof r.name === 'string' && r.name.toLowerCase() === def.name.toLowerCase()))
        );
        if (!exists) {
          list.push(JSON.parse(JSON.stringify(def)));
          added.push(def.name);
        }
        seen.add(def.id);
      }
      if (added.length > 0) this.saveRosters(list);
      if (typeof GM_setValue === 'function') {
        GM_setValue(GM_KEY_SEEDED_IDS, Array.from(seen));
      }
      return added;
    },
    saveRosters(rosters) {
      if (typeof GM_setValue === 'function') {
        GM_setValue(GM_KEY_ROSTERS, rosters);
      }
      return rosters;
    },
  };

  // =========================================================================
  // 10. SessionStore (IndexedDB)
  // =========================================================================
  function openDb() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_SESSIONS)) {
          db.createObjectStore(STORE_SESSIONS, { keyPath: 'videoId' });
        }
        if (!db.objectStoreNames.contains(STORE_FRAMES)) {
          db.createObjectStore(STORE_FRAMES, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_THUMBS)) {
          db.createObjectStore(STORE_THUMBS, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('IndexedDB open failed'));
    });
  }

  const SessionStore = {
    async getSession(videoId) {
      const db = await openDb();
      try {
        const raw = await new Promise((resolve, reject) => {
          const tx = db.transaction(STORE_SESSIONS, 'readonly');
          const req = tx.objectStore(STORE_SESSIONS).get(videoId);
          req.onsuccess = () => resolve(req.result || null);
          req.onerror = () => reject(req.error);
        });
        return migrateSession(raw);
      } finally {
        db.close();
      }
    },

    async listSessions() {
      const db = await openDb();
      try {
        const rows = await new Promise((resolve, reject) => {
          const tx = db.transaction(STORE_SESSIONS, 'readonly');
          const req = tx.objectStore(STORE_SESSIONS).getAll();
          req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
          req.onerror = () => reject(req.error);
        });
        return rows.map(migrateSession).filter(Boolean).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      } finally {
        db.close();
      }
    },

    async saveSessionWithRevision(session, expectedRevision, forceOverwrite) {
      const db = await openDb();
      try {
        return await new Promise((resolve, reject) => {
          const tx = db.transaction(STORE_SESSIONS, 'readwrite');
          const store = tx.objectStore(STORE_SESSIONS);
          const getReq = store.get(session.videoId);
          let conflict = false;
          let saved = null;

          getReq.onsuccess = () => {
            const existing = getReq.result;
            if (!forceOverwrite && existing && checkRevisionConflict(existing.revision, expectedRevision)) {
              conflict = true;
              return;
            }
            const nextRev = existing ? Math.max(existing.revision || 0, expectedRevision || 0) + 1 : 1;
            saved = {
              ...session,
              schemaVersion: SCHEMA_VERSION,
              revision: nextRev,
              updatedAt: Date.now(),
            };
            store.put(saved);
          };
          getReq.onerror = () => reject(getReq.error);
          tx.oncomplete = () => resolve({ conflict, session: saved });
          tx.onerror = () => reject(tx.error || new Error('Session write failed'));
          tx.onabort = () => reject(tx.error || new Error('Session write aborted'));
        });
      } finally {
        db.close();
      }
    },

    async deleteSession(videoId) {
      const db = await openDb();
      try {
        await new Promise((resolve, reject) => {
          const tx = db.transaction(STORE_SESSIONS, 'readwrite');
          tx.objectStore(STORE_SESSIONS).delete(videoId);
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error || new Error('Session delete failed'));
          tx.onabort = () => reject(tx.error || new Error('Session delete aborted'));
        });
      } finally {
        db.close();
      }
    },

    async putFrameAndThumb(frameRecord, thumbBlob) {
      const db = await openDb();
      try {
        await new Promise((resolve, reject) => {
          const tx = db.transaction([STORE_FRAMES, STORE_THUMBS], 'readwrite');
          tx.objectStore(STORE_FRAMES).put(frameRecord);
          if (thumbBlob) {
            tx.objectStore(STORE_THUMBS).put({
              id: frameRecord.id,
              schemaVersion: SCHEMA_VERSION,
              blob: thumbBlob,
              createdAt: frameRecord.createdAt,
            });
          }
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error || new Error('Frame write failed'));
          tx.onabort = () => reject(tx.error || new Error('Frame write aborted'));
        });
      } finally {
        db.close();
      }
    },

    async getFrame(id) {
      const db = await openDb();
      try {
        return await new Promise((resolve, reject) => {
          const tx = db.transaction(STORE_FRAMES, 'readonly');
          const req = tx.objectStore(STORE_FRAMES).get(id);
          req.onsuccess = () => resolve(req.result || null);
          req.onerror = () => reject(req.error);
        });
      } finally {
        db.close();
      }
    },

    // Details of every stored capture, newest first, without holding the images in memory
    async listCaptures() {
      const db = await openDb();
      try {
        const rows = await new Promise((resolve, reject) => {
          const out = [];
          const tx = db.transaction(STORE_FRAMES, 'readonly');
          const req = tx.objectStore(STORE_FRAMES).openCursor();
          req.onsuccess = () => {
            const cur = req.result;
            if (!cur) {
              resolve(out);
              return;
            }
            const { blob, ...rest } = cur.value;
            out.push({ ...rest, size: blob instanceof Blob ? blob.size : 0 });
            cur.continue();
          };
          req.onerror = () => reject(req.error);
        });
        return rows.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      } finally {
        db.close();
      }
    },

    async updateFrameInfo(id, patch) {
      const db = await openDb();
      try {
        await new Promise((resolve, reject) => {
          const tx = db.transaction(STORE_FRAMES, 'readwrite');
          const store = tx.objectStore(STORE_FRAMES);
          const req = store.get(id);
          req.onsuccess = () => {
            if (req.result) store.put({ ...req.result, info: { ...(req.result.info || {}), ...patch } });
          };
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error || new Error('Capture details write failed'));
          tx.onabort = () => reject(tx.error || new Error('Capture details write aborted'));
        });
      } finally {
        db.close();
      }
    },

    async getThumb(id) {
      const db = await openDb();
      try {
        return await new Promise((resolve, reject) => {
          const tx = db.transaction(STORE_THUMBS, 'readonly');
          const req = tx.objectStore(STORE_THUMBS).get(id);
          req.onsuccess = () => resolve(req.result || null);
          req.onerror = () => reject(req.error);
        });
      } finally {
        db.close();
      }
    },

    async listAllFrameIds() {
      const db = await openDb();
      try {
        return await new Promise((resolve, reject) => {
          const tx = db.transaction(STORE_FRAMES, 'readonly');
          const req = tx.objectStore(STORE_FRAMES).getAllKeys();
          req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
          req.onerror = () => reject(req.error);
        });
      } finally {
        db.close();
      }
    },

    async deleteFrames(ids) {
      if (!ids || ids.length === 0) return;
      const db = await openDb();
      try {
        await new Promise((resolve, reject) => {
          const tx = db.transaction([STORE_FRAMES, STORE_THUMBS], 'readwrite');
          const fStore = tx.objectStore(STORE_FRAMES);
          const tStore = tx.objectStore(STORE_THUMBS);
          for (const id of ids) {
            fStore.delete(id);
            tStore.delete(id);
          }
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error || new Error('Frame delete failed'));
          tx.onabort = () => reject(tx.error || new Error('Frame delete aborted'));
        });
      } finally {
        db.close();
      }
    },

    async pruneAndCleanOrphans(maxSessions, activeVideoId, protectedFrameIds) {
      const sessions = await this.listSessions();
      // Never one that the app doesn't have yet, unless nobody used it
      const mayGo = new Set(sessions.filter((s) => isUntouchedSession(s) || isSent(s)).map((s) => s.videoId));
      const toDelete = selectSessionsToPrune(sessions, maxSessions, activeVideoId).filter((id) => mayGo.has(id));
      for (const vid of toDelete) {
        await this.deleteSession(vid);
      }
      const remaining = toDelete.length > 0 ? await this.listSessions() : sessions;
      const allFrameIds = await this.listAllFrameIds();
      // Keep recent images: another tab may hold them in unsaved state that this tab can't see
      const now = Date.now();
      const orphans = findOrphanFrameIds(remaining, allFrameIds, protectedFrameIds).filter(
        (id) => !isRecentFrameId(id, now, settings.removedKeepHours) && !isKeptFrameId(id)
      );
      if (orphans.length > 0) {
        await this.deleteFrames(orphans);
      }
      // Sessions nobody used are cleared without a mention
      const used = sessions.filter((s) => toDelete.includes(s.videoId) && !isUntouchedSession(s)).length;
      return { prunedSessions: used, prunedFrames: orphans.length, orphanIds: orphans };
    },
  };

  // =========================================================================
  // 11. Navigation & Live Metadata Extraction
  // =========================================================================
  function getVideoIdFromUrl(href) {
    try {
      const u = new URL(href || location.href);
      if (u.pathname === '/watch') return u.searchParams.get('v') || '';
      const m = u.pathname.match(/^\/live\/([^/?#]+)/);
      return m ? m[1] : '';
    } catch (_) {
      return '';
    }
  }

  function currentPageVideoId() {
    return getVideoIdFromUrl(location.href);
  }

  function getPlayerElement() {
    return document.querySelector('#movie_player, .html5-video-player');
  }

  function getVideoElement() {
    const p = getPlayerElement();
    if (p) {
      const v = p.querySelector('video');
      if (v) return v;
    }
    return document.querySelector('video.html5-main-video, video');
  }

  function isAdShowing() {
    const p = getPlayerElement();
    return Boolean(p && p.classList.contains('ad-showing'));
  }

  function readLiveVideoMeta(expectedVideoId) {
    if (!expectedVideoId) return null;

    // 1. Try live player API via unsafeWindow (never ytInitialPlayerResponse)
    try {
      const win = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
      const player = win.document.querySelector('#movie_player');
      if (player && typeof player.getPlayerResponse === 'function') {
        const resp = player.getPlayerResponse();
        const details = resp && resp.videoDetails;
        if (details && details.videoId === expectedVideoId) {
          const micro = (resp.microformat && resp.microformat.playerMicroformatRenderer) || {};
          return {
            videoId: details.videoId,
            title: details.title || '',
            channel: details.author || '',
            uploadDate: uploadDateToIso(micro.publishDate || micro.uploadDate),
            source: 'live-player',
          };
        }
      }
    } catch (_) {
      // Fallback to DOM
    }

    // 2. Fallback to DOM only when URL matches expectedVideoId
    if (getVideoIdFromUrl(location.href) !== expectedVideoId) return null;
    const titleEl = document.querySelector(
      'ytd-watch-metadata h1 yt-formatted-string, h1.ytd-watch-metadata, h1.title yt-formatted-string'
    );
    const channelEl = document.querySelector(
      'ytd-watch-metadata ytd-channel-name a, #owner #channel-name a, #upload-info #channel-name a'
    );
    const title = titleEl ? titleEl.textContent.trim() : '';
    const channel = channelEl ? channelEl.textContent.trim() : '';
    if (!title) return null;
    return { videoId: expectedVideoId, title, channel, uploadDate: '', source: 'dom' };
  }

  // =========================================================================
  // 12. Frame Capture
  // =========================================================================
  function canvasToBlob(canvas, type, quality) {
    return new Promise((resolve, reject) => {
      try {
        canvas.toBlob(
          (blob) => (blob ? resolve(blob) : reject(new Error('toBlob returned null'))),
          type,
          quality
        );
      } catch (err) {
        reject(err);
      }
    });
  }

  // Does the same at once. toBlob waits up to a second for a quiet moment when the page is covered by
  // another window, which adds up over a whole stage.
  function canvasToBlobNow(canvas, type, quality) {
    const bytes = atob(canvas.toDataURL(type, quality).split(',')[1]);
    return new Blob([Uint8Array.from(bytes, (c) => c.charCodeAt(0))], { type });
  }

  function sampleAverageLuma(canvas) {
    const pw = 32;
    const ph = 18;
    const probe = document.createElement('canvas');
    probe.width = pw;
    probe.height = ph;
    const pctx = probe.getContext('2d', { willReadFrequently: true });
    if (!pctx) return 128;
    pctx.drawImage(canvas, 0, 0, pw, ph);
    const d = pctx.getImageData(0, 0, pw, ph).data;
    let sum = 0;
    for (let i = 0; i < d.length; i += 4) {
      sum += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
    }
    return sum / (pw * ph);
  }

  async function captureCurrentFrame(videoId, info) {
    const shot = await grabFrame(videoId, info);
    await SessionStore.putFrameAndThumb(shot.frameRecord, shot.thumbBlob);
    return shot;
  }

  // Reads the picture on screen without storing it
  async function grabFrame(videoId, info) {
    if (!videoId) throw new Error('Open a YouTube watch or live video first.');
    if (isAdShowing()) throw new Error('Ad is playing (.ad-showing); capture blocked.');
    const video = getVideoElement();
    if (!video || video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) {
      throw new Error('Video frame not ready (readyState < 2).');
    }
    const canvas = document.createElement('canvas');
    drawVideo(video, canvas);
    return packFrame(canvas, videoId, video.currentTime, info, video);
  }

  function drawVideo(video, canvas) {
    const scale = settings.captureMaxWidth ? Math.min(1, settings.captureMaxWidth / video.videoWidth) : 1;
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable.');
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  }

  // Turns a drawn picture into what is stored
  async function packFrame(canvas, videoId, time, info, video, toBlob = canvasToBlob) {
    const { width, height } = canvas;
    const { videoWidth, videoHeight } = video;
    const avgLuma = sampleAverageLuma(canvas); // Throws SecurityError if tainted
    const blob = await toBlob(
      canvas,
      settings.captureFormat === 'png' ? 'image/png' : 'image/jpeg',
      settings.captureFormat === 'jpeg-high' ? 0.98 : 0.92
    );

    const tScale = Math.min(1, MAX_THUMB_WIDTH / width);
    const tc = document.createElement('canvas');
    tc.width = Math.max(1, Math.round(width * tScale));
    tc.height = Math.max(1, Math.round(height * tScale));
    const tctx = tc.getContext('2d');
    if (!tctx) throw new Error('Thumbnail Canvas 2D context unavailable.');
    tctx.drawImage(canvas, 0, 0, tc.width, tc.height);
    const thumbBlob = await toBlob(tc, 'image/jpeg', THUMB_QUALITY);

    const warnings = [];
    if (videoWidth < 1280) warnings.push(`Low resolution source (${videoWidth}×${videoHeight}).`);
    if (avgLuma < LOW_LUMA_THRESHOLD) warnings.push('Frame looks very dark/black.');

    const frameRecord = {
      id: genId(settings.keepAllCaptures ? 'k' : 'f'),
      schemaVersion: SCHEMA_VERSION,
      videoId,
      time,
      width,
      height,
      createdAt: Date.now(),
      info,
      blob,
    };

    return { frameRecord, thumbBlob, warnings };
  }

  // =========================================================================
  // 13. Pictures and lettering
  // =========================================================================

  function loadImageFromBlob(blob) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        resolve(img);
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error('Image decode failed'));
      };
      img.src = url;
    });
  }

  // Lettering for the looks, embedded so nothing loads from the network. Latin only: Korean text
  // uses the system font. All four families are under the SIL Open Font License 1.1.
  // Jua (Woowahan Brothers), Nanum Pen Script (NHN), Bodoni Moda (indestructible type*),
  // Barlow Condensed (The Barlow Project Authors).
  const LOOK_FONTS = [
    ['KFR Jua', {}, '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'],
    ['KFR Pen', {}, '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'],
    ['KFR Bodoni', {}, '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'],
    ['KFR Bodoni Text', {}, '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'],
    ['KFR Barlow', { weight: '700' }, 'd09GMgABAAAAACSMAA4AAAAAWTwAACQzAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAGoECG5wEHIEqBmAAgyYRCAqBgBDmDAE2AiQDhWgLgnYABCAFg34HIBvJSUUHYtg4AGzoDHMUAhsHxr3B8SjK9iiT/X9J4GQMbo7nLVGRVFhabW3Yq+j4ZLiOPl1rdcYQmS7BX8tCl1Chv2LhlOjU3+oV21xFE/9bFCQUcDvG87MLYilMQXWExq7Jhf9/DvW+/zPmPh7A0MQgh3MKXsCxjheLxekFSv/wNKf/Tl7kLgnJRQ07CBAjwYsmSIqWCIFCgAT1ilEXqtS3VZTKVtG5dd3f9v+fiPP8x36sc99HO9VCt2QyneiSGKaTCZVKrKynnQ11kz3//4/5YxUCExhJBchEdvU+8Int7HiCROfCNjsThvrFPWp6rD9aV80faoHSAXqI85rdE0ZuXvhAsBhrZ8U6NTaxEKfSEE1bEkuIeSlPHfVlagI+letb1GXSKq+SXCTe5na9rokP9gLRIyY5qM0dj1j6YncwW7tQBv/1e1uWy4GsmhAVhU6/EBYhMQKh35C6GrL6DEHGsDnL7OTUV1Mrg1Aj5NaqFXKFljtl02x3Jd9YCiuEchCKjqAiKJMyLe3t6ry3tyefwHZO8ptB9pPsB93J/yPdk6wHgCoI8iMHiEvgEmH6FHWKMk1bZgL/39+Im9Md//MgbZJMr/ELgubNxzDhBUvXMl6jtRWi9cc+1xOsrd7CWwMan8GTvs68MwpzmGXW9ZpaqRUZ6NifvR9r/cOj9j7yryQYhiggA0xE/v9YBFAAADBCKBYESQghpoHQiYcwsUGkSoVwyoUoUAjhVgYxWwVEFR9EQAgiLALRrgeiTx/EgGGIEfOhDjsMddRRCAQgJ5odur3rmQN4j2fDvYAHByD+JQA9XA32AhaAAQiK4f+gWDAcq12G0MEB8hwicrlU8qoXEdFtEAqz0AqAi83YjjmGgFrYaBEcYmE/oRa2bbKfgZxNw/ieGc5t7hMCmwR80a7Wk/0QSgIH2NJAYED8p9+EQK20Cgq1wAKoSZOEyEhPqL0GWZpslq9sdyKQu3G8Wjv+B73RxvPN1NZpX3HAgbXi+Lqpp/Gjx35int83VLtIlayaq90d9kLoczH3sV9zLAQSBxdPFDEDo2gxYsWjJUiUxMmjTYd+ww26dzOEAwbZpPYGHGB59zlGdmWpZdbhnROUVml9vCpCMWGFcEExxBRL7CwBI53iOFc8CvElECWhRC7WsipGGnk66d1w7EZRtGIUq3inxROlsgktya4CWoWiIrnkVrFKVKqyyh6bZrPzmxcoPIjXowbNVaOaFPJmzVvwVqvC1SPy2mDtNnWY1Ym61K2eoV69+rL9zg3oNaghHw593O4Tkp3HbqVOq76/mdEULbT9sZpOlONq25Cm0agKXCpERXLJrWKVqFRlCqpeDZqrRjUptB9RNkWlm1jPK4wISw3T+Gasf+3obIYH5isLfqqApczNAWvTZgpimfNjmei/zL5koB97ueZzJLrz5p7TsonI0WOqqoPzNOTnZb1lYz5lO7v6OPZXKW3utroBlwEP++m26/wCMoVqrDiGNN5SALz2U7WyLSSkgBgb5kk3z4gSk2h6fO4sHuGObT6SvE1x2CfXFvVyiNwCc1nUCrih4rIXPh5DAoC1U0/eFPmpK6MtY3NpBs0TsaJHeseM0nndcpdh3T7Q84QR0ASfxzVI7dAgMqJtgzSYKrGl+5lRf2b6ogRld5pxwXBXsIwTYwaHP+ZVVR0ZNrS2vy0nCpOIBJeKBp9BLKF4DjJ58sRxKxOvTZskKBkCAUHigLh4EFGi8IiIoMTEIAmJKCoqBDU1jIYGHlnwIB5ET40hwRCJBpmMKclYkovYUtgQ7FK/kjcdOOm048IVklIqsyFtRMKMS5QGyQWWCCiSqwo6eiLAwEIEGErwgClMZHBKw5ShgjyKZ2oCs6vz+AVIBYVEaday81aMJ2xSkeCnnIu0U02gQw9Krz5C/UWWbcAQoeGszLgJAvOC94WZi63H5DYbx5RF2W+E6QLSQYewoPmovU8/qhoH/+XjKB8IL46SPrVL/zH/0fqx+GDxh0GaPutN6TlB1PnjJ5g9//Z3v4Lub/8q9qajQIBM/wEoderfF2+dUTQN9tShL66yvlgpIXH5uz6pcfYDXm/K5xjh5Z/+8PgdiiNDLsBGISYXF4JHBZKXVxS/AL6gCEq7dhq9+mgNGKI3zzzRpkyJgRLKlAuXLx+eQSfwQeSo8mIXVzEwWOBwBIKDwgimRFiwYYMKhgTscGABgy1ln6lWLUrDB4sEe0gIYODQhhE4qIGwA4EzPFhBZqDBLcCEAkrHnIoDg6hR3DbSBhajxaU4BwqcSCjwtF/tNYxA0o42SKrsVIwY8Lc1PROe5l2Aj/JWlOzVxTC5uC07nYAGLld70GT33cAD0waeFX6tDomVOTfv60DTBuHQbAwuw/tCDbZjGAS8DtkoBh1hQxEFBUUUPBgwoYgiCiqicBE+CCgYBBAuOCQQEhwSDhRcBMECTLAQESHcRRya8+u/SbcM6+DjXVsIBd5hwiqeC+JTyFVqzubqGJQKbqqUJMrjsGCNic8DnxHo5GgUysereVH73TxfhzV1BEl51rc/MwXPqboOA+y1/ACHu3+oY9bYAciMAYA3v3Tayw+Ag3RzK/+s0wBIzIeax/1YodcBJtwy+VEDBikNz9batPBhGFKkW+SgK/7ViSbdyXCyihJMmGXQRt6eCCedySCOudBBH/g8FxfB0gUQEtSv97gHyO8q6xy0yVFnnHPIVttsdMwqU1babLU1TnrMCeudhSKQuKKIiElIqahpaOkY0BKZJEmWAis5fjTdTlvsctpej8uQr0ARt1m9/HJUy8sHsDyoma6GRbTrAI/6i4Ztd94OpzBWrsYCn99/ZDYOIT4BipKMnAKPXiyjaPFiPCKOjZmFVZoEbXJkypIr2yx5CpUpVqLUHFWq1XCp06heg5C5HtWkR6cu3Qa1GIJAulQGgGcA9AxwBzR2gPYSwLcBAwAArJ+qGWx1X4pCKFwbQ5NuYw7dkXmeIRKPpCNZ+zj01ChEDdLtRrjiS7Mj8bd4GytpMhzOi38xjXDQwaj8+M9UGkf5NWiJmFnUF0EzSn8o52vg0UyxiJp74ThslYctidtOp8JcY4cSCrlE8zh2mq2kUqc9UcFXVG3NkjMa1rmGImi1ZVdLatzuEhdc7DtdjOptGlkJ3/J8HrFuMaJYwt7wPN42zbRmmk2TkASb+Pghi+P2+3EsbCfAvT9bMkNB18094bb8q49IvUZVdRGzP8mpJkQ+wsDQu7US4xcxZ5bI1+3aqwHHWPff7gIA88W00RCgQ324nXVng14J0tl7cGEWgbfgIYxOiNZDAKoqicKngMgXxDP5BpL3TmhEJ0KLtIkM7Y+RwXGmQwg4MnKCGhdbfD5AQLuuH2wFygbI7bfEMmyLiaADRF9WjCSExyTTrJ3J1zPRnZd8+kM1IX8UP92TfHDNGEBLeJzD3Cjk4FH801iBE1qKy8fzEctg0AhpN701qObRjHr64cWLlTcVCv1oSuYimYDypnYiMUS4ZplTA7pqBPhWW7ZhHYRFWCr5qAbsMR8CxCA2dvZWp5ER6MyRqsHqLSZqZLXzIKLTwDK06lEcMxoiCvp7L5P9nomPXZ7MiVVQJlqD7BrboJ5KsNUSnexxN53IioiIVZtIecFTGAKbai118B6qnm5S2zEYxpzPAbTUCbiAQT1VGPm8nJbJks7lqwFbixynoQN6ovdQdQoYLBzby7yuw/Pcr38b8SHT6NPsz78T006Ayy7qSDz4KNk9Hgiq1JIF04c3rfFuzmyC1Ga+VyWuENcQnTjhyAvV1JXsQhzCgyxz7zm0bAUZBmQ3o2GNxClOzICOUqDvdFj/VA+NjtdXYsZB3mMU324GlSWIvYVz8ADodrkF90yH4WbkayWyW6ZVgHH75MASUSOOBMQoCztuDmjUE+4XAxGxcBfDQaEAEvTFdZ4GsVum3SecQUmKDaL2TJPoiLv2AEA8Ep/EJ3vs2DZBG71OMhYkUq7qrhLFUY8Psqkp4dHFEtdBmQlXzxKT6BEehnbWYVZlUIuyQraR6GTdEpaNZCLfy9ltSmFCQXDiXekSHvFsZT23dFxKjC/XoNanuGlEa9xDWZ2EbXi9V8LOhQNUpjI5+H7BtTEe/nIMpXZySt9clMRCh9kNHH/NLYa47ZSZPSNexjf/BD7S2AWMB6TGpoFP+SvRY+HFx/zBmjrbSdE2SeUfU3NcRXAz6aescBx/Nzai+8ZuWB8UySP7fbanYztlQK3EtutlqX9L+EayiVQgbv9C3Fa8TR0Rsa6NEdyo+fCO+cRGeRtmNgONTWTToNXHI+ipjjh7bnCN631VHZ87sak6jfv0pkawC5Gbhm9rpZecth84ydL5FE/HgfuN33POJGAioxn393qK5rQiukE49K514ecbq/6CdEasghlPVlRC4I0nioSy3dITLC9/YWIXvxLK8xDLKIioMp4Padanjr2ZOq/HmxezogbqCQE9SPQ3bfOcyOleA/ZzSdWa5jY2BLLVhEvpjGIupvWQL89niqTcNJFWS6oUFawSfwHJYzONgy/DiDYQUpn/tXpAgH9bcXiLOCSTnPNh8zDKiIBJ2jjEmv44XsqkrlcakS5Rfq328xthB9lozkZq0cMTmtlazJTXQbF86zABq437K5COdi87PhzHflqmb6g9T+kaDIyvDBwAZCSQ4ForJIrAzBNqQ3YXIsszFT4DDSowLEbg6gHWTSUs/FoeAZuWMg/pzMXUT7SVVCWvqhAgPZXQlpAT+vYgbnqisPIQxOK7eTmjHmHmbI7wkaoygsjDmKaMdjB3aouFnbUSZbXkUUgu1nknK7kTYM60eF9TZ4iq7+omupo32SlTkljtQW1Ne0dMW/Y2LEFLfmvNJXv7hfm5KImIktl5/oIsttoCm+qblZsfdX5Nwtg3esfy/yHiL4BX6m/RurrnMDM4f7CKhZzSM0nl+/6xE8PAxyAlzCQB4daePlYMHwJ9lJFRVHcZogoBoG4kF3w2VxzHhCx1TsBVIgIECXyux/mJCJHt8pf1jDFDWmGn04Z+qS+bNKTZW4GyygciXByaeFFxG1lCdYWAXkt8DJijeRxiCSP3jAAIzuQiQlqtV8URUUQlJxs+5sTKkZliR45vKyc8ObEkbdPiJbZt5XRcT12RzoC4KB91Mb6fTBM6KZRecMQ0eiy8yVs417MpHfdEEu7daQrhdCHpShoBKkl2gjP/Q2VpKCxGLEbqHpgAybeMjRg6hL5VIAVwvG4eIxt6eJGWNO5e4yTRFVt30cc8PZsaSNs5q9h6ZettAvZdVYGLQiVZYWGSKk/7iFV7OIP/yLUnRxGICUdQ7LZvtL156gCVz0kIgJSwl8XbdRne3ybeZlyMn6wrbeSqdGSL16+fwHj+yMVU87UgHzm256SBK7mvUoPWgz4+WhPfOr4CeDMbrsQeXfn9Jbis9p23yP9oxfn5Xdl9/41sCUK99GSZBk4XtyGiiGjtvNIMhqGRed0o1YbEEQ9Evux46mz6B9nlXdltqahW1s0lzazeRh5gYh48FvRWSHfPs6TQoDNQOJxcZMcmrUcGoHT+3QWTtchenWY//6CbKFeDeR18Ml5k68Sp/nnhKDRH8j7CNwhuvcddmi8BIeRr05ySZNykwtXNTLvwNjGvB525dQDMEQb2ULqIqEbIWMyA8vwTnBGuaesRBbmKVGw5grHJ8W0P8TqIJ/NRHDXxwdslEfgKhAcgHIMRGIIRr8NpuJQazOfkxkfmHZgwpjmeXMB0imVHoWzv+Ah9OADbIQRSHKe6pOBGS19L4AaMwKMwAh9p7W9sbCkwWQ3lzl58KdwPYbShLo4uM0Z7nmk0mWp0SRBegNAENjK7O+sKA90ddcHujgAJI3AY55AK9Y9KxY/qgPoHhfIHtZIiBp2o61FOBzj3HcMf5ikPF3KrbE4z1zTwpVbhWkY0EHdeNVO6ldUF3IpWj6R8YBtr20vBng5/mr9+VMFLS8bh7YNKLDZWqTZBeBtErrWLqvJUCHkSSocRH4CifivMfC7GpE6E8DCEMe0gZtn3IDx3MAEHe0oi8FXdCuP28VO/6j1aTjUEdluCCcg7wmLzYnOVRbzV3rqfurqeNm9slx6v+cnpP2nmCAKCXPkWNMEAvKA/7u0xloLYGTHkc3YBhK3CCeF8CudrxtDeL5hgdkVqi/4dzK1+Xa74n/qf3cX+qu2OBNhfgL/wXGzJv8XsBUxX7DYthu6bQHAWsZCMb4OoWXBPiD7LZOCutkL42pRv1g/6rpHD6mS4g+PU7DVuDHM3MjUk3lEp4xDh9h8wGmsPgJIZzu3xeZYT9PxlaC4GFsMWMJm1YCCwidnTVZdbV4fr63u/QG8vynGJzqOTqFQMWSZDBe7fKNEXY8iCjI7VOGf4emRSNFnw1ooSXcka7AI9n8NxJE80WHrsly0vBz0clUQHnNdrU5Obchpa+qrKICRUhcf+es8xbU2JppDOBOE5CE3AkVJrT26alW1qqLI6SiFcYAswv66AZas06aHWdn7FOfe6+uutrtzwcjNee1tWi5uXz/4qLmu2ud5vzXBwtW/K5R9rK7Ufy+VvakEq7REKMYOlX8jnnLX25MacTFNgnE8hwViMIMdX5sOTECZpm+iEJm0SOMb0JaVUO9QmFsPDlmh/lsl+VGvm7Ra+nVjlqO0I+/ydHV7Zvu1Uav8vl72m1TSMv/+ZodDs72rzg5lr9pxlIYRWKwvjg60HO5jd/XM/37T5VferQvFpLe36Pp+73RAAjyo2Rq2tXsohCq9gOJZ/heAs5Jo2HVGQS8EBxUoC5jnT2hypbXJ4sGVAa90oV7XoiLDuORxw2AcG7gIqp3iVB0UDdsaBxgk6/xaKo/VsNDHGpMIxeNNZcLM9OAUiEIf/I4pkk/NJOvsbIJLpoSPDK1m/E+KODJRDhlmxb15HKezZKwaX58OM6xfY2R3BMt8M/1+TYBaKXYhkzJlV1xApCiVDKFfelQhaDSRnDHA4eHGbt5JztFyRAiGt5Cnla8SgnxnIrq8L5TbZINSrDsmoGYuCGEE5HMzdUVMeu2qVzfZvVU1rfdkqGIEPIdTKTosFK8pLlwywzxMMV2B2ub3UuBOgYCoYnfOTHXohjJWfFUsOKGKvvpIps0NIq/5WKnaLgZft8lbdrSjyF6WJBWaM75gv0fMoitsFdmRqWkztMj5j3EWJp+VnwCSzNVB+19Ma9PtbA8UUoqO0FslpsWRacUoxLRGfEXMJBA+AtLTV5wdTlQx1Oa7qXA4OiE/mJdq2fp7zquzG9/PzyOI5+ZLSAXaM+8H4mFkgTisq8lfcrXJ5CyXfpQrM2POqnNF+EOTTYnCggbWsocr4hWYMFB0vbw3UBVoD5cctiWVlCclxOiu+mRJZyigzi16GsbZurDKOHo7GmEQv4Zj9M1XPL6VmGtnIvSWRnJVvVpwVcK4ITL2n+4cbIz8oFo5baWIQwghkeOrLvYEWf8V464Kepa+efSMQB20A4yIAF4nAMlO1E8KNsQvlPlADKUATqayrK2xG8IsfVKAO1WVT0NgHEH9M9vn+T1/72Grlh+c4zdw7h54rMmE4JTXIigr8FTerCr2F2X9RFkyqWHxW/pj8rFg8LYNPi4GfXRCoqtHXvSpW90mkSzQuWz/8FzFo+zkdlGa+YDBeMxpPGg3XDdmZEfhFF/lMC7T/eEt4wTXUrogoYHFCnNu3MxJ+Yfgcv5QpahqTWgBIkrIVZbiZ8u50kuNMd2rXI0J0whF0y5wg6FlPomYUE6Lrbi3p9HSCLHZBsKaiyaXpF0lmkDS8S9Uin990LmYR2P6VlKv5WGrFoxotCF/YhX/HgHM9bwR3dY/Qh+4q1b8885siuThvZemK9O95cm77b84GcluLGMlfQFgOVAHPXefrIJ64JT8tBxMShK7g0b9KnsaQ6OQ96zZILaIS0db80qQdJZsxdDT1sMj4jDy8TrRlo3DLlgck4FZXUMd2+cvvVbmh76AspgkfB/Ea+Hawa1oinlacVkyLJVQBvOzC0AcFJ8h9jTLjHwvd4F035vg6C8MHZJ2a0ynA/iNGPD3MLEj9TlLo8lbdKy/yFzmjBWYsSrV8yvi0cYqS9TBALPPzYTk1TNw9wo860nJTK7wSPu89DtdRJ9LBAkZrZSFzynqrrcTEDySiCCXxf7ispdRVUNJYU1nT5PMR1oW3lSVaLRLPo2Rrp8/evp5c1Fo5B9yOwLe7QsOBukgYeBt/V+Q74vyZoc6uZggjsAm2Qai1paRgt2FGtixMfjUGf1YmXRP/DQ4tFUQdi8A0CL9R11aOADYPHl9SYi6KhlAfnEDP+gj2oxyAaZQpAPIPm69QgFmo/9/WZM0u9rQ/rKNE3SuRbFG7wHp6/Es82R09iUJx1EStYQnCM419TpMrwSJF1xc7oM+ZIHAkCuSW4RjJFGpG6egehGvq/ExBDkb4tyP+74F7gdAVO/AtilaZhCiLXEKkmftjYk6zpRGLma1tF5Px5uG4OLxx8eQSYHzKAes5bPPNFLjwBwabXMQhkuIxHEuMJzgLEZ5pkiEsNhV79dUQyCOwm+XY+3MMIyBZG2CS3DWHh+B+2D5YOliced1gPBkDbvF5O4ROiHFZI9pAwwzxjmn0BfNCGMKKOUTlSG2Ycur6ORpyNqhjzzg9YBzn7Bo9g9E0C3e6+GRHAYpydwp1yIJJYTwueFeGUD+FX4qV3pqkasAlmU0KtrKU/mYkShuRN/GCLEsKhcep/XmUbbuG6OoN5gTrk/szAhZzMCsnC7W9ZcjGP9WX6z+Vy9+Wm39bDrquMSfm9kgMOPSwUJJEa4nJKh24u0CIXcTAwW0Ks4uGf9D2l6TWZhqOSqUzHBpG6g9PClbV01w7J9Lhs+saiq4WeL8E25BoUw7TPbe6sqbNhxUnaDmcEQ5HaqT3iUV7nYaYlFLHamHUVzUoXnjdBnHj+HaBEJvxT88Z1fpaWa6+9QiOXsxyh8FLKS5XrYXw4C3KfvgHP4xqtnj5NppYzPBKxsYgbIAw0ES3NVALpr+X6ZMwT2ttbWWogl2eqMAWkQz50ljRWietFmc7VgljDycQo1a2oxJCr+h7ED6KWSjwqiLXU4OVgoN/GSVitDzsra1srmCV2w1IfnV7k68qEqrSZHhvp3KbQHJBFcbMAjLBNSeIedZmkkpr7IRQtDYuViyLodeJRBsSgM8nPpwsZvRCaIQRWAcjEGz3qH+QCC4/aqGJBaCiOx//OSMj+W9XMCc7O5jt/k2UJn/TVV0d979EiyO2vM6emRGwNqbbLQn/c5w4KJVGbG0CwbitRqYI5Uf4gkhhYzOlqS1qF1ATDpdcZXPOFwrXx4Nt/vYmX3W4qXrEx5ikJIdVrbY/ZsM9CbpJDjpLCvI3EIYY2cifK6lRGuuYEArXOoExFIHiTxVEhGeyf5pAFIHytO9jjFa93mqMaR9p+W6S/388AiNcU8r/FaQLBL6NQN7FkzEmk/qJb1x8+8CG9yNQZ10f+jOh0X0iV8sMfJJzqb8VWbb6Bmt2oKPTb9oYd+WZIwqpF/mlH7xX94TBeM1w29cItq17IUA1ZhG4aQsKXeeFKKPGkyjA+Z6Enf6Z6GX5rkSBBQNJGqb5QY3O4UrcjemYyQTnlCXwcUFZ4oqSk7DUVr1iULQnArMZkNsM8QRYtstiQGqScOTFqaUQr2l4Td1qDjtMhKEzm01I4PPxB0wlHysAEq/kwRGaGGHUKwUbSYxNjhD0e0eQ+gmAoTqnxZP18rLJrNctZU5iiOmOqXvqzTfr7qN8xRC4+4vApQu+smxZ3/ffnmd9Js7bfniHtubmZr5cvfI86eOcW1X5fGburMyaZDdIiQ+rDjXOy89fOPeY6rCY+gqsrAFxW7dYdV9QHZvbc1hn4yHVBRha45zM3NyM56tGz3F85PnR6pf3V5QJDFsjcC+MwBfG/bogvAyhK0rVCyBz3fnTNntD5qq9QPNFADHi0SLrAyE1O1Vg62wgZlgDB4hsH2C965UUPUsTc7imhGcVZN9hl6RgAOPL+sHZay6r0EarZwC1MLGqDzDffXBWYK8RcDHPL5mMb41CznMcsperlCUxwozKC6EODO9cHOSzYDTMfRb/nRh9pHd2cy43D2e2lKpnfbvg5g+KG/L/jEe5Shr/4UOQ2wKVeH27mHN5pS3uP+cNYFdXBN7H/kWw59medqGwCC7qAzT/tgv64GgNYGAa4jafT4AL/H6ruE/YcLSGhJjGE6kobsPh84WgbfdCM2oZoHE3uLV3tUq16gnG5jSuur77yVP3XlQeC7BjbLKHmPy2ubr629Bydg9zpLrvsUkizF4uYXAgLXAvZ4eJSYVvQmvIIIrcfPhJ6gGWZ1X7W86Pk0LsXMeKj1fQ/5RmJUk8mXdepDSDHTvy43eULihIp4GW9krGJmiimaDnTSAYm5xL0jkfozia8zFNNoD9q900XZyYSLvdCQkJroR4d2JifLGLTjCvdsZ0HXOSZUy/urJX7xiNr+gNHxqjPzQUPtB5HoMg4qRpQKNe15e8agAfglfi/9ArBgA2ri32LPfJaE5zR295QZrV+PFtsWNTkjiX1pfsW23jvHuylYkRHDeHIznD4GhvS/R0QThamJva2GTLcU0UVy5hV8WJ3Rmt9RZ7wa58lBHDEEBGQbWjvXJZSemaek0Gp6P3kccamtLeLTIs1pcKfuHzI4JWYgEF+SCdwJnEYrZ3kcFSnFIfbAv48tICYqvx/VMx1a2hGqcvyVLtyMn21+bbDn/249BYv6D0mNe8o9SYX2Uw1nRW2zcqqJsDBoszSX5GzH9jt81wMdtjtF6OV8fqgaoiAs3v7Zt/A+M/kj4AjptFlrG8ZeG/099sIJyZYXBjli81I+wkGwgmFu0Je1mlwJrtcuS0OYmlbHdemxhhEn4i7e3o6LeLCR/Yb3W5UlOr2W53u1J/77YLSx6KJQ9Fohck4hdEYKwEmewhJG927Ng/Qt/9SKWRCH7/mCW917Vzfj6D4eaSk58MmEEB0i5l0BOBX85Ov5B9PhOTX0l9XM2uiopHWFGsURSbFIUW6XXJj2QVpJLe1cSMM6WruR13XYbW43EZ+maSvpPkHkdczVZS1kvp94Rfzna/kD0xk4RycvQyZAw+NQJ+OZN+IWt8JnK/kpK4mhXljkdQbhbLvZs2EFP5vOQD55eD+YWwY8aeCtbFXAVZpiCrFewyMmGWq4MGdbBUHaxSB9Jx4EwN6ViI51kRGvmQNpVPXtMuevq6Lc4v/w0upiX/9cAAV7L5gP9o3GlltmQlxNsw7MES67hmDE5+gsHFCQA8r7MD3qwbvzy/szzlac44ruYuR0Hfgck63yskoI9h1FttD4WPXUuZ2Ns5E0najoNfZy/YADTk6SNHf7MTT1+aPg2TDI25Moxgtc25lqCndHkYRdtOjgySe1A6pem6jsUDdh4SXU/Twt0maA9wywDe/f088G/FFwFNog/6AcCt1XofVg9cw9MMTWKZifZAdG5XLFRO+AAF6Ff0l7rD1FiLWJu+M7fskQXxQJ+Gzjr2YTB4ndsaIPOZpSdE5kSm88L/0ZUF2DfiyvWMXYcA6PbJtuS+YI3K+s1iYp8B8JH+Ky7osb2P/TuOj305kgzBhAKAgP9C+f2PAsqmADH5ej1nO8AbQD+R82XWjxCVt5jyCkOR85Apf5zRZXiMva6DDwt9gjM+gE9HfpP7ePmSk59gqmh0oZirzLsMlZWA2hW9KhH2Iuxt25d9nTJvkOUDtER/RlLnifKe5n3AdbGPKDdJcyNYZ3xjbC7QAm/AO2c0g9Nhj8syb4n1Hho3yYizn4cX1/7Au/FM7oj1KoY6IsZGuOgnaIueJXGu22hoQAMrdPX7yPKihIy41awNc/cMfoUjcgUvj+je47hHUIX784d3n2Aa+P6BtYveSpvTNHlS1qzCzmWyzJDm/3i5cp5dRd+Fm0Xt+buI8gF6r6OOUJbP0NaT9JHKziUCH2FIB161E5rGdzkxcUIOy4ifyh44uj9lZFngqKpT5BhemmA5gFfY0YH2RTmBBb8EyW2Fl7FL2LSjwC8ez3GK+gdM9StoK0jpCRLgfz8QdQXMZVkh/MKU/qcUeYgYAvCsH7QD8y3w8BJwgIwIDDLCBoAbYHcEQmcrQ3XhwhGYHE8cgUvw2xGQIoYjGOKT9fzw2NOqQJ9+EwZ1aNNumI6VmYWTzpwjGA7lCw2iu/UZo1PpOvbpFNZiXXeeEcPa9Rk0RCc+xrqG9RuSIUWKNh0uckSzZC2wnjOuTv2TpmiObEHXQ1LTe7VCXMKhUKv8I9j9A1skszNLk2mOavkCMlWMV2pJDFMNmq5d5BVuEu/QE3R1Dpd6aCZIKSq8JdO42eEhyVFFeHLmWJvWpYKLB2ZyTXGJFQA='],
    ['KFR Barlow', { weight: '900', style: 'italic' }, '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'],
  ];
  const lookFontsByDoc = new WeakMap();

  // Fonts belong to a document, so the separate window needs its own set
  function loadLookFonts(win) {
    const doc = win.document;
    if (!lookFontsByDoc.has(doc)) {
      lookFontsByDoc.set(doc, Promise.all(LOOK_FONTS.map(async ([family, desc, data]) => {
        try {
          const bytes = Uint8Array.from(atob(data), (ch) => ch.charCodeAt(0));
          const face = new win.FontFace(family, bytes.buffer, desc);
          await face.load();
          doc.fonts.add(face);
        } catch (_) {
          // The system font stands in
        }
      })));
    }
    return lookFontsByDoc.get(doc);
  }

  // =========================================================================
  // 14. App State & Persistence Coordinator
  // =========================================================================
  let settings = RosterStore.getSettings();
  setTierCuts(settings.tierCuts);
  let rosters = RosterStore.getRosters();
  let session = null;
  let activeVideoId = ''; // Video of the open session, '' when none is open
  let pageVideoId = ''; // Video on the page, which can move on while a session stays open
  let pageHasSaved = false;
  let videoOutfits = []; // Session ids of the open video's outfits, in order
  let outfitNames = {}; // Their own names, by session id, for the ones that have one
  let addingOutfit = false;
  let loadToken = 0;
  let activeTab = 'session'; // The script has session, unsent, members and settings. The app adds its own.
  let drawerOpen = false;
  let selectedStagingId = '';
  let saveTimer = null;
  let dirtySave = false;
  let conflictWarning = '';
  let navRetryTimer = null;
  const undoStack = [];
  const UNDO_STEPS = IN_APP ? 200 : 25;
  const scrollByView = new Map(); // Scroll position per tab
  let sessionSplitScroll = [0, 0];
  let renderedView = '';
  const thumbUrlCache = new Map();
  let confirmActionKey = '';
  let confirmActionTimer = null;
  let editRosterId = '';

  function getRosterById(id) {
    return rosters.find((r) => r.id === id) || null;
  }

  function createEmptySession(videoId, roster, detectedMeta) {
    const members = {};
    const order = [];
    if (roster && Array.isArray(roster.members)) {
      for (const rm of roster.members.slice(0, MAX_MEMBERS)) {
        const mid = genId('m');
        order.push(mid);
        members[mid] = {
          name: rm.name,
          frameId: '',
          crop: { fx: 0.5, fy: 0.35, zoom: 1 },
          score: null,
          note: '',
          tags: [],
        };
      }
    }
    return {
      schemaVersion: SCHEMA_VERSION,
      videoId,
      revision: 1,
      status: 'draft',
      pinned: false,
      groupId: roster ? roster.id : '',
      meta: {
        show: detectedMeta ? detectedMeta.show || '' : '',
        date: detectedMeta ? detectedMeta.date || '' : '',
        song: detectedMeta ? detectedMeta.song || '' : '',
        videoTitle: detectedMeta ? detectedMeta.videoTitle || '' : '',
        manualFields: [],
      },
      order,
      members,
      staging: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
  }

  function updateUndoButton() {
    if (typeof undoBtn === 'undefined' || !undoBtn) return;
    if (undoStack.length === 0) {
      undoBtn.disabled = true;
      undoBtn.title = 'Nothing to undo';
    } else {
      const top = undoStack[undoStack.length - 1];
      undoBtn.disabled = false;
      undoBtn.title = top && top.label ? `Undo: ${top.label}` : 'Undo last change';
    }
  }

  function pushUndo(label, snapshot) {
    undoStack.push({ label, snapshot: JSON.stringify(snapshot) });
    if (undoStack.length > UNDO_STEPS) undoStack.shift();
    updateUndoButton();
  }

  // For edits that arrive in small steps (typing, dragging): one entry covers the whole run
  function pushUndoOnce(key, label) {
    const top = undoStack[undoStack.length - 1];
    if (top && top.key === key) return;
    undoStack.push({ key, label, snapshot: JSON.stringify(session) });
    if (undoStack.length > UNDO_STEPS) undoStack.shift();
    updateUndoButton();
  }

  function revokeThumbIds(ids) {
    if (!Array.isArray(ids)) return;
    for (const id of ids) {
      const url = thumbUrlCache.get(id);
      if (url) {
        revokeObjectUrl(url);
        thumbUrlCache.delete(id);
      }
    }
  }

  function clearThumbCache() {
    for (const url of thumbUrlCache.values()) {
      revokeObjectUrl(url);
    }
    thumbUrlCache.clear();
  }

  function isTypingInDrawer() {
    const active = isPopoutOpen() ? popoutWindow.document.activeElement : shadow.activeElement;
    if (!active || !active.tagName) return false;
    const tag = String(active.tagName).toUpperCase();
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
  }

  function popUndo() {
    if (stageRun) {
      stopStage();
      return true;
    }
    if (!session || undoStack.length === 0) {
      updateUndoButton();
      return false;
    }
    const currentRev = session.revision;
    const item = undoStack.pop();
    updateUndoButton();
    let parsed;
    try {
      parsed = JSON.parse(item.snapshot);
    } catch (_) {
      logStatus('Skipped corrupted Undo entry.', 'warn');
      return false;
    }
    session = migrateSession(parsed);
    session.revision = currentRev;
    scheduleSave();
    logStatus(`Undid: ${item.label}`, 'info');
    renderActiveTab();
    return true;
  }

  function scheduleSave() {
    if (!session) return;
    dirtySave = true;
    if (saveTimer !== null) cancelTimer(saveTimer);
    saveTimer = trackTimeout(() => {
      saveTimer = null;
      flushPendingSave();
    }, SAVE_DEBOUNCE_MS);
  }

  async function saveSessionNow(forceOverwrite) {
    if (!session) return { ok: false, conflict: false };
    const savingVideoId = session.videoId;
    const snapshot = JSON.parse(JSON.stringify(session));
    const expectedRev = session.revision;
    const wasDirty = dirtySave;
    dirtySave = false;
    try {
      const res = await SessionStore.saveSessionWithRevision(snapshot, expectedRev, Boolean(forceOverwrite));
      if (res.conflict) {
        dirtySave = dirtySave || wasDirty;
        if (session && session.videoId === savingVideoId) {
          conflictWarning = 'Another tab updated this session. Save blocked to prevent overwriting.';
          logStatus(conflictWarning, 'warn');
          renderStatusBanner();
        }
        return { ok: false, conflict: true };
      }
      // Only bump revision/timestamp on active session without clobbering concurrent edits
      if (session && session.videoId === savingVideoId && res.session) {
        conflictWarning = '';
        session.revision = res.session.revision;
        session.updatedAt = res.session.updatedAt;
        renderStatusBanner();
      }
      autoSendSoon();
      return { ok: true, conflict: false };
    } catch (err) {
      dirtySave = true;
      logStatus(`Storage error (${err.name || 'Error'}): ${err.message}`, 'err');
      return { ok: false, conflict: false };
    }
  }

  function flushPendingSave() {
    if (saveTimer !== null) {
      cancelTimer(saveTimer);
      saveTimer = null;
    }
    if (dirtySave && session) {
      saveSessionNow(false);
    }
  }

  async function getThumbUrl(frameId) {
    if (!frameId) return '';
    if (thumbUrlCache.has(frameId)) return thumbUrlCache.get(frameId);
    const thumbVid = activeVideoId;
    try {
      const rec = await SessionStore.getThumb(frameId);
      if (activeVideoId !== thumbVid) return '';
      if (rec && rec.blob instanceof Blob) {
        const url = makeObjectUrl(rec.blob);
        thumbUrlCache.set(frameId, url);
        return url;
      }
    } catch (_) {
      // Ignore
    }
    return '';
  }

  let detectedConfidence = {};

  async function checkStorageQuota() {
    if (!navigator.storage || typeof navigator.storage.estimate !== 'function') return null;
    try {
      const est = await navigator.storage.estimate();
      const usage = Number(est && est.usage) || 0;
      const quota = Number(est && est.quota) || 0;
      if (quota > 0) {
        const pct = (usage / quota) * 100;
        if (pct >= 80) {
          logStatus(`Storage nearing quota (${formatBytes(usage)} / ${formatBytes(quota)}, ${pct.toFixed(0)}%). Consider exporting a backup.`, 'warn');
        }
        return { usage, quota, pct };
      }
      return { usage, quota: 0, pct: 0 };
    } catch (_) {
      return null;
    }
  }

  function applyDetectedMeta(parsed, videoTitle) {
    if (!session) return false;
    let changed = false;
    const manual = new Set(session.meta.manualFields || []);
    if (!manual.has('videoTitle') && videoTitle && session.meta.videoTitle !== videoTitle) {
      session.meta.videoTitle = videoTitle;
      changed = true;
    }
    if (!manual.has('show') && parsed.show) {
      if (!session.meta.show) {
        session.meta.show = parsed.show;
        changed = true;
      }
      if (session.meta.show === parsed.show && parsed.showConfidence && parsed.showConfidence !== 'none') {
        detectedConfidence.show = parsed.showConfidence;
      }
    }
    if (!manual.has('date') && parsed.date) {
      if (!session.meta.date) {
        session.meta.date = parsed.date;
        changed = true;
      }
      if (session.meta.date === parsed.date && parsed.dateConfidence && parsed.dateConfidence !== 'none') {
        detectedConfidence.date = parsed.dateConfidence;
      }
    }
    if (!manual.has('song') && parsed.song) {
      // Songs nobody typed came from an earlier guess, so a better guess may replace them
      if (session.meta.song !== parsed.song && (!session.meta.song || session.status !== 'finalized')) {
        session.meta.song = parsed.song;
        changed = true;
      }
      if (session.meta.song === parsed.song && parsed.songConfidence && parsed.songConfidence !== 'none') {
        detectedConfidence.song = parsed.songConfidence;
      }
    }
    if (!manual.has('groupId') && parsed.groupId) {
      const r = getRosterById(parsed.groupId);
      if (r && !session.groupId) {
        session.groupId = r.id;
        changed = true;
        if (session.order.length === 0 && settings.startWithRoster) {
          for (const rm of r.members.slice(0, MAX_MEMBERS)) {
            const mid = genId('m');
            session.order.push(mid);
            session.members[mid] = {
              name: rm.name,
              frameId: '',
              crop: { fx: 0.5, fy: 0.35, zoom: 1 },
              score: null,
              note: '',
              tags: [],
            };
          }
        }
      }
      if (r && session.groupId === r.id && parsed.groupConfidence && parsed.groupConfidence !== 'none') {
        detectedConfidence.groupId = parsed.groupConfidence;
      }
    }
    return changed;
  }

  async function listOutfits(videoId) {
    const target = videoOf(videoId);
    if (!target) return [];
    return (await SessionStore.listSessions()).filter((s) => videoOf(s.videoId) === target && !isUntouchedSession(s));
  }

  // Whether the video has a session worth offering, whichever outfit it is
  async function hasSavedSession(videoId) {
    return (await listOutfits(videoId)).length > 0;
  }

  // Starts a blank session for the same members, for when they change clothes in the video
  async function addOutfit() {
    if (!session || addingOutfit) return;
    addingOutfit = true;
    const from = session;
    try {
      if (dirtySave) {
        const saved = await saveSessionNow(false);
        if (!saved || !saved.ok) return;
      }
      const numbers = [...await listOutfits(from.videoId), from].map((s) => outfitNumber(s.videoId));
      const number = Math.max(Math.max(...numbers) + 1, outfitNumber(unusedOutfitId(from.videoId)));
      if (session !== from) return;
      const next = createEmptySession(outfitId(from.videoId, number), { id: from.groupId, members: activeSessionMembers(from) }, {});
      next.meta = JSON.parse(JSON.stringify(from.meta));
      next.startedByUser = true;
      await SessionStore.saveSessionWithRevision(next, 0, false);
      if (session !== from) return;
      activeTab = 'session';
      await loadVideoSession(next.videoId);
      logStatus(`${outfitLabel(next)} started. New captures go into it.`, 'ok');
    } catch (err) {
      logStatus(`Could not add an outfit: ${err.message}`, 'err');
    } finally {
      addingOutfit = false;
    }
  }

  // With opts.latest, videoId is a video and its last changed outfit opens
  async function loadVideoSession(videoId, opts) {
    const latest = Boolean(opts && opts.latest);
    const skipFlush = Boolean(opts && opts.skipFlush);
    const create = Boolean(opts && opts.create); // Only a button press creates a session
    if (skipFlush) {
      if (saveTimer !== null) {
        cancelTimer(saveTimer);
        saveTimer = null;
      }
      dirtySave = false;
    } else {
      flushPendingSave();
    }
    if (navRetryTimer !== null) {
      cancelTimer(navRetryTimer);
      navRetryTimer = null;
    }
    conflictWarning = '';
    selectedStagingId = '';
    if (IN_APP) closeAppViews();
    detectedConfidence = {};
    undoStack.length = 0;
    updateUndoButton();
    clearThumbCache();
    scrollByView.clear();
    sessionSplitScroll = [0, 0];
    renderedView = '';
    const token = ++loadToken;
    session = null;
    activeVideoId = '';

    if (videoId) {
      let existing = null;
      let outfits = [];
      try {
        outfits = await listOutfits(videoId);
        existing = (latest && outfits[0]) || await SessionStore.getSession(videoId);
      } catch (err) {
        if (token === loadToken) logStatus(`Load session failed: ${err.message}`, 'err');
      }
      if (token !== loadToken) return; // A newer load took over
      if (existing) videoId = existing.videoId;
      else if (create) videoId = unusedOutfitId(videoId);
      videoOutfits = [...new Set([...outfits.map((s) => s.videoId), videoId])].sort((a, b) => outfitNumber(a) - outfitNumber(b));
      outfitNames = Object.fromEntries(outfits.map((s) => [s.videoId, s.meta.outfitName]));
      if (create) {
        session = existing || createEmptySession(videoId, null, {});
        session.startedByUser = true;
      } else if (existing && !isUntouchedSession(existing)) {
        session = existing;
      }
    }
    if (!session) {
      renderActiveTab();
      return;
    }
    activeVideoId = videoId;
    if (create) scheduleSave();

    // Retry live metadata detection up to 3 seconds
    if (navRetryTimer !== null) {
      cancelTimer(navRetryTimer);
      navRetryTimer = null;
    }
    let elapsed = 0;
    let shown = false;
    const tryDetect = () => {
      if (activeVideoId !== videoId) return true;
      const meta = readLiveVideoMeta(videoOf(videoId));
      if (meta && meta.title) {
        const parsed = parseVideoTitle(meta.title, meta.channel, rosters);
        Object.assign(parsed, chooseDate(parsed, meta.uploadDate, settings.dateSource));
        const changed = applyDetectedMeta(parsed, meta.title);
        if (changed) scheduleSave();
        if ((changed || !shown) && activeTab === (IN_APP ? 'stage' : 'session') && !isTypingInDrawer()) {
          renderActiveTab();
        }
        shown = true;
        // Only the player knows the upload date, so keep trying until it answers
        return meta.source === 'live-player';
      }
      return false;
    };

    if (!tryDetect()) {
      navRetryTimer = trackInterval(() => {
        elapsed += NAV_RETRY_INTERVAL_MS;
        if (tryDetect() || elapsed >= NAV_RETRY_MAX_MS) {
          cancelTimer(navRetryTimer);
          navRetryTimer = null;
        }
      }, NAV_RETRY_INTERVAL_MS);
    }

    renderActiveTab();
  }

  function collectUndoFrameIds() {
    const ids = new Set();
    for (const item of undoStack) {
      try {
        const snap = JSON.parse(item.snapshot);
        if (snap && snap.members) {
          for (const m of Object.values(snap.members)) {
            if (m && m.frameId) ids.add(m.frameId);
          }
        }
        if (snap && Array.isArray(snap.staging)) {
          for (const st of snap.staging) {
            if (st && st.frameId) ids.add(st.frameId);
          }
        }
      } catch (_) {
        // Ignore malformed undo entry
      }
    }
    return ids;
  }

  // Captures only go into a session the person opened for the video that is playing
  function readyToCapture() {
    const vid = currentPageVideoId();
    if (session && vid === videoOf(session.videoId)) return true;
    if (!vid) {
      logStatus('Open a YouTube watch or live video first.', 'warn');
      return false;
    }
    logStatus('Nothing captured. Press the session button for this video first.', 'warn');
    activeTab = 'session';
    toggleDrawer(true);
    renderActiveTab();
    return false;
  }

  function outfitTabLabel(id) {
    const name = session && id === session.videoId ? session.meta.outfitName : outfitNames[id];
    return name || `Outfit ${outfitNumber(id)}`;
  }

  // Passes a staged picture to another outfit of the same video. The other outfit is saved first,
  // so the picture is never without a place.
  async function moveStagedToOutfit(frameId, targetId) {
    const from = session;
    const item = from.staging.find((x) => x.frameId === frameId);
    if (!item) return;
    const target = await SessionStore.getSession(targetId);
    if (!target) throw new Error('that outfit no longer exists.');
    if (!target.staging.some((x) => x.frameId === frameId)) {
      target.staging.unshift({ frameId, time: item.time });
      const res = await SessionStore.saveSessionWithRevision(target, target.revision, false);
      if (res.conflict) throw new Error('that outfit was just changed in another tab. Try again.');
    }
    if (session !== from) return; // Another session was opened meanwhile, so the picture stays in both
    pushUndo('move picture to another outfit', session);
    session.staging = session.staging.filter((x) => x.frameId !== frameId);
    selectedStagingId = '';
    movedInto.add(targetId);
    scheduleSave();
    logStatus(`Moved picture to ${outfitTabLabel(targetId)}.`, 'ok');
    renderActiveTab();
  }

  function currentCaptureInfo(memberName) {
    const roster = getRosterById(session.groupId);
    const { videoTitle, song, show, date } = session.meta;
    return { group: roster ? roster.name : '', videoTitle, song, show, date, member: memberName };
  }

  // Automatic cleanup. While "Keep every capture" is on, nothing is removed.
  async function cleanUpStorage(keepVideoId, protectedFrameIds) {
    if (settings.keepAllCaptures || IN_APP) return;
    const pruneRes = await SessionStore.pruneAndCleanOrphans(
      settings.autoDeleteSessions ? settings.maxSessions : Infinity, keepVideoId, protectedFrameIds
    );
    revokeThumbIds(pruneRes.orphanIds);
    if (pruneRes.prunedSessions > 0) {
      const n = pruneRes.prunedSessions;
      logStatus(`Deleted ${n} older session${n === 1 ? '' : 's'} to stay at ${settings.maxSessions}. Change this in Settings.`, 'warn');
    }
  }

  async function handleCaptureToStaging() {
    if (!readyToCapture()) return;
    const captureVid = session.videoId;
    try {
      const { frameRecord, warnings } = await captureCurrentFrame(captureVid, currentCaptureInfo(''));
      if (!session || activeVideoId !== captureVid) return;
      pushUndo('capture to staging', session);
      session.staging.unshift({ frameId: frameRecord.id, time: frameRecord.time });
      const saveRes = await saveSessionNow(false);
      if (saveRes && saveRes.ok) {
        await cleanUpStorage(captureVid, collectUndoFrameIds());
        logStatus(`Captured frame @ ${formatTime(frameRecord.time)} to staging.`, 'ok');
        videoToast('Saved to staging');
        checkStorageQuota();
        maybeAutoDownload();
      } else {
        logStatus(`Frame captured @ ${formatTime(frameRecord.time)}, but session save did not complete. Resolve warning before reloading.`, 'warn');
      }
      for (const w of warnings) logStatus(w, 'warn');
      renderActiveTab();
    } catch (err) {
      logStatus(`Capture failed: ${err.message}`, 'err');
      videoToast(`Capture failed: ${err.message}`);
    }
  }

  async function handleCaptureToMember(memberId) {
    if (!readyToCapture() || !session.members[memberId]) return;
    if (settings.burstForMembers) {
      return handleBurst(memberId);
    }
    const captureVid = session.videoId;
    try {
      const { frameRecord, warnings } = await captureCurrentFrame(
        captureVid,
        currentCaptureInfo(session.members[memberId].name)
      );
      if (!session || activeVideoId !== captureVid || !session.members[memberId]) return;
      const memberName = session.members[memberId].name;
      pushUndo(`capture for ${memberName}`, session);
      session.members[memberId].frameId = frameRecord.id;
      const saveRes = await saveSessionNow(false);
      if (saveRes && saveRes.ok) {
        await cleanUpStorage(captureVid, collectUndoFrameIds());
        logStatus(`Captured ${memberName} @ ${formatTime(frameRecord.time)}.`, 'ok');
        videoToast(`Saved ${memberName}`);
        checkStorageQuota();
        maybeAutoDownload();
      } else {
        logStatus(`Captured ${memberName} @ ${formatTime(frameRecord.time)}, but session save did not complete. Resolve warning before reloading.`, 'warn');
      }
      for (const w of warnings) logStatus(w, 'warn');
      renderActiveTab();
    } catch (err) {
      logStatus(`Capture failed: ${err.message}`, 'err');
      videoToast(`Capture failed: ${err.message}`);
    }
  }

  let confirmActionReset = null;

  function armInlineConfirm(key, btn, label, onConfirm) {
    if (confirmActionKey === key) {
      confirmActionKey = '';
      confirmActionReset = null;
      if (confirmActionTimer !== null) {
        cancelTimer(confirmActionTimer);
        confirmActionTimer = null;
      }
      onConfirm();
      return;
    }
    if (confirmActionTimer !== null) {
      cancelTimer(confirmActionTimer);
      confirmActionTimer = null;
    }
    if (typeof confirmActionReset === 'function') {
      confirmActionReset();
      confirmActionReset = null;
    }
    confirmActionKey = key;
    const orig = btn.textContent;
    btn.textContent = label || 'Confirm?';
    const reset = () => {
      btn.textContent = orig;
    };
    confirmActionReset = reset;
    confirmActionTimer = trackTimeout(() => {
      confirmActionKey = '';
      confirmActionTimer = null;
      confirmActionReset = null;
      reset();
    }, 4000);
  }

  // --- Messages on the video, so captures are confirmed even in fullscreen ---
  let toastHost = null;
  let toastTimer = null;

  function removeToast() {
    if (toastTimer !== null) cancelTimer(toastTimer);
    toastTimer = null;
    if (toastHost) toastHost.remove();
    toastHost = null;
  }
  cleanupCallbacks.push(removeToast);

  function videoToast(message, ms = 1800) {
    if (!settings.videoMessages) return;
    removeToast();
    // Only what is inside the fullscreen element is drawn in fullscreen
    const parent = document.fullscreenElement || getPlayerElement() || document.documentElement;
    toastHost = document.createElement('div');
    toastHost.id = 'kpop-fit-rater-toast';
    const inPage = parent === document.documentElement;
    toastHost.style.cssText = `all: initial; position: ${inPage ? 'fixed' : 'absolute'}; left: 50%; bottom: 14%; transform: translateX(-50%); z-index: 2147483640; pointer-events: none;`;
    const box = el('div', '', message);
    box.style.cssText = `font: 600 15px/1.4 ${FONT_STACK}; color: #f5f3ff; background: rgba(20, 20, 25, 0.88); border: 1px solid #8b5cf6; border-radius: 999px; padding: 8px 18px; white-space: nowrap;`;
    toastHost.attachShadow({ mode: 'open' }).appendChild(box);
    parent.appendChild(toastHost);
    toastTimer = trackTimeout(removeToast, ms);
  }

  // --- Frame steps ---
  function stepFrame(direction) {
    const video = getVideoElement();
    if (!video || video.readyState < 1) return;
    video.pause();
    video.currentTime = Math.max(0, video.currentTime + direction / settings.frameStepFps);
  }

  // Browsers slow timers down to one a second in a page that is covered or in the background,
  // so there the time is spent passing messages instead
  function pause(ms) {
    if (!document.hidden || ms > 100) return new Promise((resolve) => trackTimeout(resolve, ms));
    return new Promise((resolve) => {
      const until = performance.now() + ms;
      const { port1, port2 } = new MessageChannel();
      port1.onmessage = () => {
        if (performance.now() < until) port2.postMessage(0);
        else {
          port1.close();
          port2.close();
          resolve();
        }
      };
      port2.postMessage(0);
    });
  }

  // --- Burst: several frames around the moment, then keep the best ---
  const MAX_PENDING_BURSTS = 6;
  const pendingBursts = []; // { videoId, shots: [{ frameRecord, thumbBlob, url, stored }], chosen }
  let burstRunning = false;

  function pendingBurst() {
    return (session && pendingBursts.find((b) => b.videoId === session.videoId)) || null;
  }

  function dropBurst(burst) {
    const at = pendingBursts.indexOf(burst);
    if (at !== -1) pendingBursts.splice(at, 1);
    for (const shot of burst.shots) revokeObjectUrl(shot.url);
  }

  // Resolves once the video shows the frame at `time`, or false if it never does
  function seekTo(video, time, patience = 3000) {
    return new Promise((resolve) => {
      let done = false;
      const finish = (ok) => {
        if (done) return;
        done = true;
        video.removeEventListener('seeked', onSeeked);
        cancelTimer(limit);
        resolve(ok);
      };
      const onSeeked = () => {
        // `seeked` can arrive just before the picture is painted
        pause(60).then(() => finish(true));
      };
      const limit = trackTimeout(() => finish(false), patience);
      if (Math.abs(video.currentTime - time) < 0.005) {
        finish(true);
        return;
      }
      video.addEventListener('seeked', onSeeked);
      video.currentTime = time;
    });
  }

  async function handleBurst(targetMemberId) {
    if (burstRunning || !readyToCapture()) return;
    if (pendingBursts.length >= MAX_PENDING_BURSTS) {
      logStatus('Pick or discard an earlier burst first.', 'warn');
      videoToast('Pick an earlier burst first');
      return;
    }
    const vid = session.videoId;
    const memberId = targetMemberId && session.members[targetMemberId] ? targetMemberId : '';
    const memberName = memberId ? session.members[memberId].name : '';
    const video = getVideoElement();
    if (isAdShowing() || !video || video.readyState < 2) {
      logStatus('Burst needs a playing or paused video, not an ad.', 'warn');
      videoToast('Burst failed: video not ready');
      return;
    }
    burstRunning = true;
    const start = video.currentTime;
    const wasPlaying = !video.paused;
    const shots = [];
    const warnings = new Set();
    try {
      video.pause();
      videoToast(memberName ? `Burst for ${memberName}…` : 'Burst…');
      const info = currentCaptureInfo(memberName);
      for (const time of burstTimes(start, settings.burstCount, settings.burstSpacing / 1000, video.duration)) {
        if (currentPageVideoId() !== vid || !(await seekTo(video, time))) break;
        if (currentPageVideoId() !== vid) break; // Another video loaded during the seek
        const shot = await grabFrame(vid, { ...info });
        for (const w of shot.warnings) warnings.add(w);
        // With "Keep every capture" on, every frame of a burst is kept too
        const stored = settings.keepAllCaptures;
        if (stored) await SessionStore.putFrameAndThumb(shot.frameRecord, shot.thumbBlob);
        shots.push({ frameRecord: shot.frameRecord, thumbBlob: shot.thumbBlob, url: makeObjectUrl(shot.thumbBlob), stored });
      }
    } catch (err) {
      logStatus(`Burst failed: ${err.message}`, 'err');
    } finally {
      if (currentPageVideoId() === vid) {
        video.currentTime = start;
        if (wasPlaying) Promise.resolve(video.play()).catch(() => {});
      }
      burstRunning = false;
    }
    for (const w of warnings) logStatus(w, 'warn');
    if (shots.length === 0) {
      videoToast('Burst failed');
      return;
    }
    // Score frame sharpness and flag near-duplicate consecutive shots locally
    let bestSharpIdx = -1;
    let bestSharp = -1;
    const prevSigs = [];
    for (let i = 0; i < shots.length; i++) {
      const shot = shots[i];
      try {
        const im = await loadImageFromBlob(shot.thumbBlob);
        const sw = 64;
        const sh = 36;
        const c = document.createElement('canvas');
        c.width = sw;
        c.height = sh;
        const cx = c.getContext('2d', { willReadFrequently: true });
        if (cx) {
          cx.drawImage(im, 0, 0, sw, sh);
          const data = cx.getImageData(0, 0, sw, sh).data;
          const lum = new Float32Array(sw * sh);
          for (let p = 0, q = 0; p < data.length; p += 4, q++) {
            lum[q] = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
          }
          // Simple horizontal+vertical gradient energy for sharpness
          let sharp = 0;
          for (let y = 0; y < sh - 1; y++) {
            for (let x = 0; x < sw - 1; x++) {
              const idx = y * sw + x;
              sharp += Math.abs(lum[idx] - lum[idx + 1]) + Math.abs(lum[idx] - lum[idx + sw]);
            }
          }
          shot.sharpness = sharp / ((sw - 1) * (sh - 1));
          if (shot.sharpness > bestSharp) {
            bestSharp = shot.sharpness;
            bestSharpIdx = i;
          }
          // Tiny 16x9 signature to spot near-duplicate consecutive frames
          const dc = document.createElement('canvas');
          dc.width = 16;
          dc.height = 9;
          const dx = dc.getContext('2d', { willReadFrequently: true });
          if (dx) {
            dx.drawImage(c, 0, 0, 16, 9);
            const dd = dx.getImageData(0, 0, 16, 9).data;
            const sig = new Uint8Array(16 * 9);
            for (let p = 0, q = 0; p < dd.length; p += 4, q++) {
              sig[q] = Math.round(0.299 * dd[p] + 0.587 * dd[p + 1] + 0.114 * dd[p + 2]);
            }
            if (prevSigs.length > 0) {
              const last = prevSigs[prevSigs.length - 1];
              let diff = 0;
              for (let q = 0; q < sig.length; q++) diff += Math.abs(sig[q] - last[q]);
              if (diff / sig.length < 4.5) shot.isDup = true;
            }
            prevSigs.push(sig);
          }
        }
      } catch (_) {
        // Leave shot unmarked if canvas analysis fails
      }
    }
    if (shots.length > 1 && bestSharpIdx >= 0) shots[bestSharpIdx].isSharpest = true;

    // Default to sharpest shot when analyzed, otherwise nearest the key press
    let chosen = bestSharpIdx >= 0 ? bestSharpIdx : 0;
    if (bestSharpIdx < 0) {
      shots.forEach((shot, i) => {
        if (Math.abs(shot.frameRecord.time - start) < Math.abs(shots[chosen].frameRecord.time - start)) chosen = i;
      });
    }
    pendingBursts.push({ videoId: vid, shots, chosen, targetMemberId: memberId });
    logStatus(
      memberName
        ? `Burst for ${memberName}: ${shots.length} frames. Pick one on the Session tab.`
        : `Burst: ${shots.length} frames. Pick the ones to keep on the Session tab.`,
      'ok'
    );
    if (currentPageVideoId() === videoOf(vid) && session && session.videoId === vid) {
      videoToast(memberName ? `${shots.length} frames for ${memberName}` : `${shots.length} frames ready to pick`);
      activeTab = 'session';
      if (!drawerOpen) toggleDrawer(true);
      renderActiveTab();
    }
  }

  // Saves picked burst frames into staging, or one of them straight to a member
  async function keepBurstShots(burst, shots, memberId) {
    if (!session || session.videoId !== burst.videoId || burst.busy) return;
    if (memberId && !session.members[memberId]) return;
    burst.busy = true;
    const vid = burst.videoId;
    const name = memberId ? session.members[memberId].name : '';
    try {
      for (const shot of shots) {
        shot.frameRecord.info = { ...shot.frameRecord.info, member: name };
        if (!shot.stored || name) await SessionStore.putFrameAndThumb(shot.frameRecord, shot.thumbBlob);
      }
      if (!session || session.videoId !== vid) return;
      if (memberId) {
        // Keep the burst waiting if the member changed underneath us
        if (!(await assignFrame(shots[0].frameRecord.id, memberId))) return;
      } else {
        pushUndo('keep burst frames', session);
        session.staging.unshift(...shots.map((s) => ({ frameId: s.frameRecord.id, time: s.frameRecord.time })));
      }
      dropBurst(burst);
      const saveRes = await saveSessionNow(false);
      if (saveRes && saveRes.ok) {
        await cleanUpStorage(vid, collectUndoFrameIds());
        const what = name ? `Saved ${name}` : `Kept ${shots.length === 1 ? '1 frame' : `${shots.length} frames`}`;
        logStatus(`${what}.`, 'ok');
        videoToast(what);
        checkStorageQuota();
        maybeAutoDownload();
      }
    } catch (err) {
      logStatus(`Could not save the frame: ${err.message}`, 'err');
    } finally {
      burst.busy = false;
      renderActiveTab();
    }
  }

  // --- Whole stage: steps through the video and keeps the sharpest frame of every few seconds ---
  const STAGE_LOOKS = [-0.15, 0, 0.15]; // Seconds around each moment
  const STAGE_MORE_LOOKS = [-0.7, -0.45, 0.45, 0.7]; // Tried only when all of those are blurry
  const STAGE_BATCH = 4; // Pictures sent to the app at a time
  const STAGE_AD_MS = 600000; // Some ads run for minutes until someone skips them
  const STAGING_SHOWN = 48;
  const stageLine = el('div', 'muted');
  const stageSoftness = new Map(); // By session: how soft each moment was, so going on uses the same limit for blur
  let showAllStaging = false;
  let stageRun = null; // { sessionId, stop, total, at, kept: [frameId], blurry, unsent, sentAt, ad }

  function stopStage() {
    stageRun.stop = true;
    videoToast('Stopping…');
  }

  function stageProgress() {
    const { at, total, kept, ad } = stageRun;
    if (ad) return 'Waiting for the ad. Skip it if you can';
    return total ? `Stage: ${at} of ${total}, ${kept.length} kept` : 'Getting ready';
  }

  function showStageProgress() {
    const text = stageProgress();
    stageLine.textContent = text;
    const { hotkeys } = settings;
    videoToast(hotkeys.stage.enabled ? `${text}. ${hotkeyLabel(hotkeys.stage)} stops` : text, 15000);
    tellAppProgress(false);
  }

  // Lets the app show that more pictures are on their way
  function tellAppProgress(done) {
    if (!settings.stageSend || !appIsOpen()) return;
    const { sessionId, at, total, kept, blurry } = stageRun;
    appWindow.postMessage({ type: 'kfr-progress', sessionId, at, total, kept: kept.length, blurry, done }, APP_ORIGIN);
  }

  function stageButton(className, label) {
    const { stage } = settings.hotkeys;
    const btn = el('button', className, stageRun ? 'Stop' : stage.enabled ? `${label} (${hotkeyLabel(stage)})` : label);
    btn.type = 'button';
    btn.title = 'Steps through the whole video, keeps the sharp pictures and sends them to the app';
    btn.addEventListener('click', captureStage);
    return btn;
  }

  // YouTube plays ads in the same player, and moving around in one would only skip through the ad
  async function waitOutAd(run) {
    if (!isAdShowing()) return;
    run.ad = true;
    let shownAt = 0;
    const until = Date.now() + STAGE_AD_MS;
    while (isAdShowing() && !run.stop && currentPageVideoId() === run.pageId) {
      if (Date.now() > until) throw new Error('an ad did not end.');
      if (Date.now() - shownAt > 10000) {
        shownAt = Date.now();
        showStageProgress(); // The message hides by itself after a while
      }
      const video = getVideoElement();
      if (video && video.paused) Promise.resolve(video.play()).catch(() => {});
      await pause(400);
    }
    await pause(600); // The player goes back to the video by itself first
    run.ad = false;
  }

  // Looks at the frames around one moment and leaves the sharpest one in run.canvas.
  // Returns { time, softness }, 'ad' when one started, or null when the video doesn't get there.
  async function sharpestAround(run, video, moment) {
    let best = null;
    const limit = softLimit([...run.seen.values()], settings.stageKeep);
    for (const looks of [STAGE_LOOKS, STAGE_MORE_LOOKS]) {
      if (best && best.softness <= limit) break;
      for (const offset of looks) {
        if (run.stop || currentPageVideoId() !== run.pageId) return best;
        if (isAdShowing()) return 'ad';
        const there = await seekTo(video, clamp(moment + offset, 0, video.duration), 10000);
        if (isAdShowing()) return 'ad';
        if (currentPageVideoId() !== run.pageId) return null;
        if (!there || video.readyState < 2 || !video.videoWidth) {
          if (best) break;
          return null;
        }
        const { probe } = run;
        const ctx = probe.getContext('2d', { willReadFrequently: true });
        // The middle half, where the people nearly always are
        ctx.drawImage(video, video.videoWidth / 4, 0, video.videoWidth / 2, video.videoHeight, 0, 0, probe.width, probe.height);
        const softness = softnessOf(ctx.getImageData(0, 0, probe.width, probe.height).data, probe.width, probe.height);
        if (best && softness >= best.softness) continue;
        drawVideo(video, run.canvas);
        best = { time: video.currentTime, softness };
      }
    }
    return best;
  }

  // A small grey copy of the picture, to notice a dark or a still screen
  function tinyCopy(canvas) {
    const tiny = document.createElement('canvas');
    tiny.width = 32;
    tiny.height = 18;
    const ctx = tiny.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(canvas, 0, 0, 32, 18);
    const { data } = ctx.getImageData(0, 0, 32, 18);
    return Array.from({ length: 32 * 18 }, (_, i) => (data[i * 4] + data[i * 4 + 1] + data[i * 4 + 2]) / 3);
  }

  async function captureStage() {
    if (stageRun) {
      stopStage();
      return;
    }
    if (burstRunning) return;
    const pageId = currentPageVideoId();
    if (!pageId) {
      logStatus('Open a YouTube video first.', 'warn');
      return;
    }
    // Browsers open a window only straight from a key press or a click
    if (settings.stageSend) {
      try {
        openAppWindow();
      } catch (err) {
        logStatus(`${err.message} The pictures are kept here until then.`, 'warn');
      }
    }
    const run = {
      pageId, sessionId: '', stop: false, finished: false, ad: false, total: 0, at: 0, kept: [], blurry: 0, seen: null, unsent: 0, sentAt: Date.now(),
      canvas: document.createElement('canvas'), probe: document.createElement('canvas'),
    };
    run.probe.width = 480;
    run.probe.height = 540;
    stageRun = run;
    burstRunning = true; // Other captures wait
    const samePage = () => currentPageVideoId() === pageId;
    const going = () => !run.stop && samePage() && session && session.videoId === run.sessionId;
    let video = getVideoElement();
    const wasPlaying = Boolean(video && !video.paused);
    let start = 0;
    let problem = '';
    let nothingLeft = false;
    const warnings = new Set();
    try {
      if (!session || videoOf(session.videoId) !== pageId) await loadVideoSession(pageId, { create: true, latest: true });
      if (!session) throw new Error('the session could not be opened.');
      run.sessionId = session.videoId;
      run.seen = stageSoftness.get(run.sessionId) || new Map();
      stageSoftness.set(run.sessionId, run.seen);
      await waitOutAd(run);
      video = getVideoElement();
      if (!going()) throw new Error(run.stop ? 'you stopped it.' : 'another video was opened.');
      if (!video || !Number.isFinite(video.duration)) throw new Error('this needs a finished video that has loaded, not a live one.');
      start = video.currentTime;
      const { step, times } = stageMoments(settings.stageFrom === 'here' ? start : 0, video.duration, settings.stageEvery);
      const moments = momentsLeft(times, step, session.staging.map((x) => x.time));
      nothingLeft = moments.length === 0;
      run.total = moments.length;
      let last = null;
      let missed = 0;
      renderActiveTab();
      for (let i = 0; i < moments.length && going(); i++) {
        run.at = i + 1;
        showStageProgress();
        await waitOutAd(run);
        if (!going()) break;
        video = getVideoElement();
        if (!video) throw new Error('the video stopped loading.');
        if (!video.paused) video.pause();
        const shot = await sharpestAround(run, video, moments[i]);
        if (shot === 'ad') {
          i--;
          continue;
        }
        if (!shot) {
          if (samePage() && !run.stop && ++missed >= 3) throw new Error('the video stopped loading.');
          continue;
        }
        missed = 0;
        const small = tinyCopy(run.canvas);
        const light = small.reduce((sum, v) => sum + v, 0) / small.length;
        const change = last ? small.reduce((sum, v, k) => sum + Math.abs(v - last[k]), 0) / small.length : Infinity;
        if (light < LOW_LUMA_THRESHOLD || change < 1) continue; // Black, or the same still screen again
        const limit = softLimit([...run.seen.values()], settings.stageKeep);
        run.seen.set(moments[i].toFixed(1), shot.softness);
        if (shot.softness > limit) {
          run.blurry++;
          continue;
        }
        last = small;
        if (!going()) break;
        const { frameRecord, thumbBlob, warnings: found } = await packFrame(run.canvas, run.sessionId, shot.time, currentCaptureInfo(''), video, canvasToBlobNow);
        for (const w of found) warnings.add(w);
        await SessionStore.putFrameAndThumb(frameRecord, thumbBlob);
        if (!session || session.videoId !== run.sessionId) break;
        session.staging.unshift({ frameId: frameRecord.id, time: frameRecord.time });
        run.kept.push(frameRecord.id);
        run.unsent++;
        if (!(await saveSessionNow(false)).ok) throw new Error('the session could not be saved.');
        if (run.kept.length === 1 || run.unsent >= STAGE_BATCH || Date.now() - run.sentAt > 8000) sendStageSoFar(run);
      }
      run.finished = going();
    } catch (err) {
      problem = err.message;
    } finally {
      tellAppProgress(true);
      stageRun = null;
      burstRunning = false;
      run.canvas.width = 0;
      if (samePage() && video && run.total && !isAdShowing()) {
        video.currentTime = start;
        if (wasPlaying) Promise.resolve(video.play()).catch(() => {});
      }
    }
    for (const w of warnings) logStatus(w, 'warn');
    await finishStage(run, problem, nothingLeft);
  }

  // Goes on while the next pictures are taken. A picture that misses one send goes with the next.
  function sendStageSoFar(run) {
    if (!settings.stageSend || !appIsOpen() || sending) return;
    run.unsent = 0;
    run.sentAt = Date.now();
    runSend(sendOpenSession).catch((err) => logStatus(`Not sent to the app yet: ${err.message}`, 'warn'));
  }

  async function finishStage(run, problem, nothingLeft) {
    const count = run.kept.length;
    const here = session && session.videoId === run.sessionId;
    if (count > 0 && here) {
      // One Undo takes back the whole run
      const taken = new Set(run.kept);
      pushUndo('capture the whole stage', { ...session, staging: session.staging.filter((x) => !taken.has(x.frameId)) });
      await cleanUpStorage(run.sessionId, collectUndoFrameIds());
      checkStorageQuota();
      maybeAutoDownload();
    }
    const pictures = `${count} picture${count === 1 ? '' : 's'}`;
    const left = run.blurry ? `, ${run.blurry} blurry left out` : '';
    let text = `Stage captured: ${pictures}${left}`;
    if (problem) text = `Stage capture stopped: ${problem} ${pictures} kept.`;
    else if (nothingLeft) text = 'Every moment of this stage is already captured';
    else if (!run.finished) text = `Stopped: ${pictures} kept${left}. Press again to go on`;
    logStatus(text, problem ? 'err' : 'ok');
    videoToast(text, 5000);
    renderActiveTab();
    if (!here || !settings.stageSend || !appIsOpen() || isSent(session)) return;
    try {
      while (sending) await pause(200);
      if (!session || session.videoId !== run.sessionId || stageRun) return;
      await runSend(sendOpenSession);
      logStatus(`The app has all ${session.staging.length} staged pictures.`, 'ok');
    } catch (err) {
      logStatus(`Not sent to the app: ${err.message} Press “Send to app” to try again.`, 'warn');
    }
  }

  // --- Moving pictures between staging and members ---
  async function frameTime(frameId) {
    try {
      const rec = await SessionStore.getFrame(frameId);
      return rec && Number.isFinite(rec.time) ? rec.time : 0;
    } catch (_) {
      return 0;
    }
  }

  // Gives a picture to a member. Their earlier picture swaps to where this one came from,
  // or goes back to staging, so nothing is lost.
  async function assignFrame(frameId, memberId) {
    if (!session || !frameId || !session.members[memberId]) return false;
    const vid = session.videoId;
    const previous = session.members[memberId].frameId;
    if (previous === frameId) return false;
    const previousTime = previous ? await frameTime(previous) : 0;
    if (!session || session.videoId !== vid || !session.members[memberId]) return false;
    if (session.members[memberId].frameId !== previous) return false;
    const member = session.members[memberId];
    pushUndo(`assign to ${member.name}`, session);
    const fromId = session.order.find((id) => id !== memberId && session.members[id] && session.members[id].frameId === frameId);
    session.staging = session.staging.filter((x) => x.frameId !== frameId);
    if (fromId) session.members[fromId].frameId = previous;
    else if (previous) {
      session.staging.unshift({ frameId: previous, time: previousTime });
    }
    member.frameId = frameId;
    if (selectedStagingId === frameId) selectedStagingId = '';
    const rename = (id, name) => SessionStore.updateFrameInfo(id, { member: name }).catch((err) => {
      logStatus(`Could not save capture details: ${err.message}`, 'warn');
    });
    rename(frameId, member.name);
    if (previous) rename(previous, fromId ? session.members[fromId].name : '');
    scheduleSave();
    renderActiveTab();
    return true;
  }

  async function unassignMember(memberId) {
    if (!session || !session.members[memberId]) return;
    const vid = session.videoId;
    const fid = session.members[memberId].frameId;
    if (!fid) return;
    const time = await frameTime(fid);
    if (!session || activeVideoId !== vid || !session.members[memberId] || session.members[memberId].frameId !== fid) return;
    pushUndo(`unassign ${session.members[memberId].name}`, session);
    session.staging.unshift({ frameId: fid, time });
    session.members[memberId].frameId = '';
    scheduleSave();
    renderActiveTab();
  }

  async function deleteMemberPhoto(memberId) {
    if (!session || !session.members[memberId]) return;
    const vid = session.videoId;
    const member = session.members[memberId];
    const fid = member.frameId;
    if (!fid) return;
    const name = member.name || 'member';
    member.frameId = '';
    const stillUsedInCurrent =
      activeSessionMembers(session).some((m) => m.frameId === fid) ||
      (Array.isArray(session.staging) && session.staging.some((x) => x.frameId === fid));
    scheduleSave();
    renderActiveTab();
    try {
      const allSessions = await SessionStore.listSessions();
      const stillUsedElsewhere = allSessions.some((s) =>
        s.videoId !== vid && (
          activeSessionMembers(s).some((m) => m.frameId === fid) ||
          (Array.isArray(s.staging) && s.staging.some((x) => x.frameId === fid))
        )
      );
      if (!stillUsedInCurrent && !stillUsedElsewhere) {
        await SessionStore.deleteFrames([fid]);
        showDrawerToast(`Deleted photo from ${name}.`, 'info');
        logStatus(`Deleted photo from ${name}.`, 'info');
      } else {
        showDrawerToast(`Removed photo from ${name} (still used elsewhere).`, 'info');
        logStatus(`Removed photo from ${name}; kept file because it is still referenced.`, 'info');
      }
    } catch (err) {
      logStatus(`Removed from ${name}, but could not delete file: ${err.message}`, 'warn');
    }
  }

  let draggedFrame = null; // { frameId, fromMember }

  function makeDraggable(node, frameId, fromMember) {
    node.draggable = true;
    node.addEventListener('dragstart', (e) => {
      draggedFrame = { frameId, fromMember };
      if (e.dataTransfer) {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', 'K-Pop Fit Rater picture');
      }
    });
    node.addEventListener('dragend', () => { draggedFrame = null; });
  }

  // Only pictures dragged from this panel can be dropped
  function makeDropTarget(node, accepts, onDrop) {
    const over = (e) => {
      if (!draggedFrame || !accepts(draggedFrame)) return;
      e.preventDefault();
      e.stopPropagation();
      node.classList.add('drop-over');
    };
    node.addEventListener('dragenter', over);
    node.addEventListener('dragover', over);
    node.addEventListener('dragleave', (e) => {
      if (!node.contains(e.relatedTarget)) node.classList.remove('drop-over');
    });
    node.addEventListener('drop', (e) => {
      node.classList.remove('drop-over');
      if (!draggedFrame || !accepts(draggedFrame)) return;
      e.preventDefault();
      e.stopPropagation();
      const dragged = draggedFrame;
      draggedFrame = null;
      onDrop(dragged);
    });
  }

  function renderBurstCard(burst) {
    const card = el('div', 'card burst-card');
    if (!burst || !Array.isArray(burst.shots) || burst.shots.length === 0) return card;
    burst.chosen = clamp(burst.chosen || 0, 0, burst.shots.length - 1);
    if (!(burst.selected instanceof Set)) burst.selected = new Set();
    const targetMember = burst.targetMemberId && session && session.members[burst.targetMemberId]
      ? session.members[burst.targetMemberId]
      : null;
    const hdr = el('div', 'row-between');
    const waiting = pendingBursts.filter((b) => b.videoId === burst.videoId).length - 1;
    hdr.appendChild(
      el(
        'strong',
        '',
        `Pick from burst${targetMember ? ` for ${targetMember.name}` : ''}${waiting ? ` (${waiting} more waiting)` : ''}`
      )
    );
    hdr.appendChild(
      el(
        'span',
        'muted',
        targetMember
          ? `← → choose · Enter give to ${targetMember.name} · 1–9 other · Esc discard`
          : '← → choose · Enter keep · 1–9 give to member · Esc discard'
      )
    );
    card.appendChild(hdr);
    const burstLayout = el('div', 'burst-layout');
    const big = document.createElement('img');
    big.className = 'burst-big';
    big.alt = 'Chosen frame';
    big.src = burst.shots[burst.chosen].url;
    burstLayout.appendChild(big);
    const strip = el('div', 'staging-strip');
    burst.shots.forEach((shot, i) => {
      const isChecked = burst.selected.has(i);
      const tile = el('div', `stage-item burst-item ${i === burst.chosen ? 'selected' : ''}`);
      const thumbWrap = el('div', 'stage-thumb-wrap');
      const img = document.createElement('img');
      img.alt = `Burst frame ${i + 1}`;
      img.src = shot.url;
      thumbWrap.appendChild(img);
      if (shot.isSharpest) thumbWrap.appendChild(el('span', 'badge sharp', 'Sharpest'));
      if (shot.isDup) thumbWrap.appendChild(el('span', 'badge dup', 'Dup'));
      const metaRow = el('div', 'row-between');
      metaRow.style.width = '100%';
      const tenth = Math.floor((shot.frameRecord.time % 1) * 10);
      metaRow.appendChild(el('span', 'muted', `${formatTime(shot.frameRecord.time)}.${tenth}`));
      const selCb = document.createElement('input');
      selCb.type = 'checkbox';
      selCb.checked = isChecked;
      selCb.title = 'Select frame to keep with Keep selected';
      selCb.addEventListener('click', (e) => {
        e.stopPropagation();
        if (selCb.checked) burst.selected.add(i);
        else burst.selected.delete(i);
        renderActiveTab();
      });
      metaRow.appendChild(selCb);
      tile.append(thumbWrap, metaRow);
      tile.addEventListener('click', (e) => {
        burst.chosen = i;
        if (e.shiftKey) {
          if (burst.selected.has(i)) burst.selected.delete(i);
          else burst.selected.add(i);
        }
        renderActiveTab();
      });
      strip.appendChild(tile);
    });
    burstLayout.appendChild(strip);
    card.appendChild(burstLayout);
    const actions = el('div', 'row');
    const mkBtn = (cls, label, onClick) => {
      const b = el('button', `btn sm ${cls}`, label);
      b.type = 'button';
      b.addEventListener('click', onClick);
      actions.appendChild(b);
      return b;
    };
    if (targetMember) {
      mkBtn('primary', `Use for ${targetMember.name}`, () => keepBurstShots(burst, [burst.shots[burst.chosen]], burst.targetMemberId));
      mkBtn('', 'Keep to staging', () => keepBurstShots(burst, [burst.shots[burst.chosen]]));
    } else {
      mkBtn('primary', 'Keep this one', () => keepBurstShots(burst, [burst.shots[burst.chosen]]));
    }
    const selIndices = [...burst.selected].filter((idx) => idx >= 0 && idx < burst.shots.length).sort((a, b) => a - b);
    const keepSelBtn = mkBtn(
      selIndices.length > 0 ? 'primary' : '',
      `Keep selected (${selIndices.length})`,
      () => keepBurstShots(burst, selIndices.map((idx) => burst.shots[idx]))
    );
    keepSelBtn.disabled = selIndices.length === 0;
    mkBtn('', 'Keep all', () => keepBurstShots(burst, burst.shots));
    mkBtn('danger', 'Discard', () => {
      dropBurst(burst);
      renderActiveTab();
    });
    card.appendChild(actions);
    const give = el('div', 'row');
    give.appendChild(el('span', 'muted', 'Give to:'));
    session.order.forEach((id, i) => {
      const m = session.members[id];
      if (!m) return;
      const b = el('button', 'btn sm', `${i < 9 ? `${i + 1}. ` : ''}${m.name}`);
      b.type = 'button';
      b.addEventListener('click', () => keepBurstShots(burst, [burst.shots[burst.chosen]], id));
      give.appendChild(b);
    });
    card.appendChild(give);
    return card;
  }

  // Keys that apply to what is picked in the panel: a burst, or a selected staged picture
  function handlePickKeys(event) {
    const visible = drawerOpen && activeTab === 'session' && session &&
      (isPopoutOpen() || !document.fullscreenElement);
    if (!visible || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return false;
    const burst = pendingBurst();
    const digit = /^(Digit|Numpad)[1-9]$/.test(event.code) ? Number(event.code.slice(-1)) : 0;
    let act = null;
    if (selectedStagingId) {
      const id = session.order[digit - 1];
      if (digit && session.members[id]) act = () => assignFrame(selectedStagingId, id);
      else if (event.code === 'Escape') {
        act = () => {
          selectedStagingId = '';
          renderActiveTab();
        };
      }
    } else if (burst) {
      const id = session.order[digit - 1];
      const move = (by) => () => {
        if (!burst.shots.length) return;
        burst.chosen = (burst.chosen + by + burst.shots.length) % burst.shots.length;
        renderActiveTab();
      };
      const first = typeof event.composedPath === 'function' ? event.composedPath()[0] : event.target;
      const onButton = first && String(first.tagName).toUpperCase() === 'BUTTON';
      if (digit && session.members[id]) act = () => keepBurstShots(burst, [burst.shots[burst.chosen]], id);
      else if (event.code === 'ArrowLeft') act = move(-1);
      else if (event.code === 'ArrowRight') act = move(1);
      else if (event.code === 'Enter' && !onButton) {
        const targetId = burst.targetMemberId && session.members[burst.targetMemberId] ? burst.targetMemberId : '';
        act = () => keepBurstShots(burst, [burst.shots[burst.chosen]], targetId || undefined);
      } else if (event.code === 'Escape') {
        act = () => {
          dropBurst(burst);
          renderActiveTab();
        };
      }
    }
    if (!act) return false;
    event.preventDefault();
    event.stopPropagation();
    act();
    return true;
  }

  // =========================================================================
  // 15. Shadow DOM UI
  // =========================================================================
  const host = document.createElement('div');
  host.id = HOST_ID;
  host.style.all = 'initial';
  host.style.position = 'fixed';
  host.style.top = '0';
  host.style.right = '0';
  host.style.zIndex = '2147483640';
  host.style.pointerEvents = 'none';
  host.__kfrCleanup = runCleanup;

  const shadow = host.attachShadow({ mode: 'open' });
  const styleEl = document.createElement('style');
  styleEl.textContent = `
    :host {
      all: initial;
      font-family: ${FONT_STACK};
      color: #f4f4f5;
      font-size: 12px;
      line-height: 1.4;
    }
    * { box-sizing: border-box; }
    /* The host resets inherited styles inline, so set the font on our own elements */
    .drawer { font-family: ${FONT_STACK}; font-size: 13px; line-height: 1.4; }
    button { font-family: inherit; }
    .card > .btn, .split-col > .btn { align-self: flex-start; }
    .pill {
      position: fixed;
      top: 12px;
      right: 16px;
      pointer-events: auto;
      background: rgba(15, 23, 42, 0.82);
      color: #f8fafc;
      border: 1px solid rgba(56, 189, 248, 0.45);
      border-radius: 6px;
      padding: 4px 9px;
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.3px;
      line-height: 18px;
      cursor: pointer;
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.45);
      opacity: 0.85;
      transition: opacity 0.2s ease, background 0.15s ease, border-color 0.15s ease, transform 0.15s ease;
    }
    .pill.is-idle { opacity: 0.25; }
    .pill:hover {
      opacity: 1 !important;
      background: rgba(30, 41, 59, 0.88);
      border-color: #8b5cf6;
      transform: scale(1.03);
    }
    .drawer {
      position: fixed;
      top: 0;
      right: 0;
      width: var(--kfr-width, 380px);
      max-width: calc(100vw / var(--kfr-zoom, 1));
      height: calc(100vh / var(--kfr-zoom, 1));
      zoom: var(--kfr-zoom, 1);
      pointer-events: auto;
      background: #141419;
      color: #f4f4f5;
      border-left: 1px solid #2e2e38;
      display: flex;
      flex-direction: column;
      box-shadow: -8px 0 32px rgba(0,0,0,0.55);
    }
    .drawer.hidden { display: none; }
    .drawer.in-popout {
      position: static;
      width: 100%;
      max-width: 100%;
      height: 100vh;
      zoom: 1;
      border-left: none;
      box-shadow: none;
    }
    .popout-btn {
      background: rgba(56, 189, 248, 0.16);
      border: 1px solid rgba(56, 189, 248, 0.45);
      color: #38bdf8;
      font-weight: 700;
    }
    .popout-btn:hover {
      background: #0284c7;
      border-color: #38bdf8;
      color: #fff;
    }
    button:focus-visible, input:focus-visible, select:focus-visible, textarea:focus-visible, .stage-item:focus-visible, .tab-btn:focus-visible {
      outline: 2px solid #a78bfa;
      outline-offset: 2px;
    }
    .body, .staging-strip, .status-log {
      scrollbar-width: thin;
      scrollbar-color: #3a3a4b transparent;
    }
    .body::-webkit-scrollbar, .staging-strip::-webkit-scrollbar, .status-log::-webkit-scrollbar {
      width: 8px;
      height: 8px;
    }
    .body::-webkit-scrollbar-track, .staging-strip::-webkit-scrollbar-track, .status-log::-webkit-scrollbar-track {
      background: transparent;
    }
    .body::-webkit-scrollbar-thumb, .staging-strip::-webkit-scrollbar-thumb, .status-log::-webkit-scrollbar-thumb {
      background: #3a3a4b;
      border-radius: 999px;
      border: 2px solid transparent;
      background-clip: content-box;
    }
    .body::-webkit-scrollbar-thumb:hover, .staging-strip::-webkit-scrollbar-thumb:hover, .status-log::-webkit-scrollbar-thumb:hover {
      background: #52526a;
      background-clip: content-box;
    }
    .top-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 10px 12px;
      border-bottom: 1px solid #272730;
      background: #191920;
      gap: 8px;
    }
    .unsent-row { border-top: 1px solid #2e2e3b; padding-top: 8px; }
    .version { margin-left: 6px; font-size: 11px; font-weight: 600; color: #a78bfa; white-space: nowrap; }
    .brand { font-size: 14px; font-weight: 800; color: #f8fafc; letter-spacing: -0.01em; }
    .tabs {
      display: grid;
      grid-auto-flow: column;
      grid-auto-columns: 1fr;
      border-bottom: 1px solid #272730;
      background: #18181f;
    }
    .tab-btn {
      background: transparent;
      color: #a1a1aa;
      border: none;
      border-bottom: 2px solid transparent;
      padding: 9px 4px;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      transition: color 120ms ease, border-color 120ms ease;
    }
    .tab-btn:hover { color: #f4f4f5; }
    .tab-btn.active { color: #c4b5fd; border-bottom-color: #8b5cf6; }
    .banner {
      padding: 7px 12px;
      font-size: 11px;
      background: #3f1d24;
      color: #fecaca;
      border-bottom: 1px solid #7f1d1d;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .banner.hidden { display: none; }
    .page-bar { background: #1e1b3a; color: #ddd6fe; border-bottom-color: #4c1d95; }
    .page-bar span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
    .page-bar .btn { flex: none; }
    .body {
      flex: 1;
      overflow-y: auto;
      overflow-anchor: none;
      padding: 12px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .card {
      background: #1c1c24;
      border: 1px solid #2e2e3b;
      border-radius: 10px;
      padding: 11px;
      display: flex;
      flex-direction: column;
      gap: 8px;
      box-shadow: 0 2px 12px rgba(0, 0, 0, 0.28);
    }
    .row { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
    .row-between { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
    .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
    label.field { display: flex; flex-direction: column; gap: 3px; font-size: 10.5px; font-weight: 600; letter-spacing: 0.02em; color: #a1a1aa; }
    input[type="text"], input[type="number"], select, textarea {
      width: 100%;
      background: #121217;
      color: #f4f4f5;
      border: 1px solid #32323e;
      border-radius: 6px;
      padding: 6px 8px;
      font-size: 12px;
      font-family: inherit;
    }
    textarea { resize: vertical; min-height: 44px; }
    .btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 4px;
      background: #272732;
      color: #f4f4f5;
      border: 1px solid #3a3a48;
      border-radius: 8px;
      padding: 5px 10px;
      font-size: 12px;
      font-weight: 600;
      line-height: 1.25;
      cursor: pointer;
      transition: background 120ms ease, border-color 120ms ease, color 120ms ease;
    }
    .btn:hover { background: #323240; border-color: #4b4b60; }
    .btn:disabled { opacity: 0.35; cursor: not-allowed; }
    .btn.sm { padding: 3px 7px; font-size: 11px; border-radius: 6px; }
    .btn.primary { background: #6d28d9; border-color: #7c3aed; }
    .btn.primary:hover { background: #7c3aed; }
    .btn.danger { background: #3f1d24; border-color: #7f1d1d; color: #fecaca; }
    .btn.danger:hover { background: #4f222c; border-color: #b91c1c; }
    .btn.gold { background: #78350f; border-color: #f59e0b; color: #fef3c7; }
    .btn.active { background: #5b21b6; border-color: #a78bfa; color: #f5f3ff; }
    .muted { color: #a1a1aa; font-size: 11px; }
    .staging-strip {
      display: flex;
      gap: 8px;
      overflow-x: auto;
      padding: 2px 2px 6px;
      scrollbar-width: thin;
      scrollbar-color: #3f3f52 transparent;
    }
    .stage-item {
      flex: 0 0 84px;
      background: #121218;
      border: 2px solid #2e2e3b;
      border-radius: 8px;
      padding: 3px;
      cursor: pointer;
      display: flex;
      flex-direction: column;
      align-items: stretch;
      gap: 3px;
      transition: border-color 140ms ease, transform 140ms ease, box-shadow 140ms ease, background 140ms ease;
    }
    .stage-item:hover { border-color: #6d28d9; transform: translateY(-1px); }
    .stage-thumb-wrap { position: relative; border-radius: 5px; overflow: hidden; background: #0d0d12; }
    .stage-badge {
      position: absolute;
      top: 3px;
      left: 3px;
      padding: 1px 4px;
      border-radius: 4px;
      font-size: 9px;
      font-weight: 800;
      line-height: 1.2;
      color: #f8fafc;
      background: rgba(15, 15, 22, 0.8);
      border: 1px solid rgba(255, 255, 255, 0.16);
      pointer-events: none;
    }
    .stage-foot {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 3px;
      padding: 0 1px;
    }
    .stage-foot .muted { font-size: 10px; line-height: 1.1; }
    .stage-del.btn.sm { padding: 0 5px; font-size: 11px; line-height: 1.2; min-width: 18px; }
    .stage-item.selected {
      border-color: #a78bfa;
      background: #1b162d;
      box-shadow: 0 0 0 2px rgba(167, 139, 250, 0.35);
    }
    .burst-card { border-color: #7c3aed; }
    .burst-big { width: 100%; max-height: 40vh; object-fit: contain; border-radius: 6px; background: #0f0f14; }
    .drop-over { outline: 2px dashed #a78bfa; outline-offset: -2px; }
    .stage-item img {
      width: 100%;
      height: 52px;
      object-fit: cover;
      border-radius: 4px;
      display: block;
    }
    .member-card {
      background: #171721;
      border: 1px solid #2e2e3c;
      border-left: 3px solid #475569;
      border-radius: 10px;
      padding: 10px;
      display: flex;
      flex-direction: column;
      gap: 7px;
      transition: border-color 140ms ease, background 140ms ease;
    }
    .member-card:hover { border-color: #424258; }
    .toast-banner {
      position: absolute;
      left: 50%;
      bottom: 52px;
      transform: translateX(-50%) translateY(8px);
      z-index: 50;
      padding: 7px 14px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 600;
      pointer-events: none;
      opacity: 0;
      transition: opacity 160ms ease, transform 160ms ease;
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.45);
      background: #1f1f2b;
      border: 1px solid #3f3f52;
      color: #f4f4f5;
      max-width: calc(100% - 28px);
      text-align: center;
    }
    .drawer.in-popout .toast-banner { position: fixed; bottom: 22px; }
    .toast-banner.show { opacity: 1; transform: translateX(-50%) translateY(0); }
    .toast-banner.toast-ok { border-color: rgba(34, 197, 94, 0.55); color: #bbf7d0; background: #13221a; }
    .toast-banner.toast-warn { border-color: rgba(245, 158, 11, 0.55); color: #fde68a; background: #261f12; }
    .toast-banner.toast-err { border-color: rgba(239, 68, 68, 0.6); color: #fecaca; background: #291518; }
    .thumb-box {
      width: 52px;
      height: 64px;
      background: #0f0f14;
      border: 1px solid #2e2e38;
      border-radius: 6px;
      overflow: hidden;
      flex-shrink: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 10px;
      color: #71717a;
      cursor: pointer;
    }
    .thumb-box img { width: 100%; height: 100%; object-fit: cover; display: block; }
    .status-log {
      border-top: 1px solid #272730;
      background: #101015;
      padding: 7px 10px;
      max-height: 82px;
      overflow-y: auto;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 10.5px;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .log-ok { color: #86efac; }
    .log-warn { color: #fde68a; }
    .log-err { color: #fca5a5; }
    .log-info { color: #a1a1aa; }
    .status-log:empty { display: none; }
    .split, .split-col { display: flex; flex-direction: column; gap: 10px; min-width: 0; }
    .member-list { display: flex; flex-direction: column; gap: 10px; }
    .member-name-row { align-items: center; gap: 6px; flex-wrap: nowrap; }
    .member-meta-actions { display: inline-flex; align-items: center; gap: 3px; flex-shrink: 0; }
    .member-actions {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 5px;
      padding-top: 2px;
    }
    .member-action-group { display: inline-flex; align-items: center; flex-wrap: wrap; gap: 4px; }
    .member-action-group.secondary { margin-left: auto; }
    .badge {
      display: inline-flex;
      align-items: center;
      padding: 1px 6px;
      border-radius: 999px;
      font-size: 9.5px;
      font-weight: 700;
      letter-spacing: 0.02em;
      background: rgba(16, 185, 129, 0.18);
      border: 1px solid rgba(52, 211, 153, 0.45);
      color: #6ee7b7;
      white-space: nowrap;
    }
    .badge.sharp {
      position: absolute;
      top: 3px;
      left: 3px;
      background: rgba(120, 53, 15, 0.9);
      border-color: rgba(245, 158, 11, 0.75);
      color: #fef08a;
      font-size: 8.5px;
      padding: 1px 4px;
      pointer-events: none;
    }
    .badge.dup {
      position: absolute;
      top: 3px;
      right: 3px;
      background: rgba(30, 41, 59, 0.9);
      border-color: rgba(148, 163, 184, 0.55);
      color: #cbd5e1;
      font-size: 8.5px;
      padding: 1px 4px;
      pointer-events: none;
    }
    .btn:focus-visible, input:focus-visible, select:focus-visible, summary:focus-visible {
      outline: 2px solid #8b5cf6;
      outline-offset: 1px;
    }
    .kfr-details {
      border: 1px solid #282838;
      border-radius: 8px;
      padding: 6px 8px;
      background: rgba(20, 20, 31, 0.55);
    }
    .kfr-details > summary {
      cursor: pointer;
      font-size: 11px;
      font-weight: 700;
      color: #c4b5fd;
      list-style: none;
      user-select: none;
    }
    .kfr-details > summary::before { content: '▸ '; color: #8b5cf6; }
    .kfr-details[open] > summary::before { content: '▾ '; }
    .kfr-details-body { display: flex; flex-direction: column; gap: 8px; margin-top: 8px; }
    .folder-name { font-weight: 700; color: #c4b5fd; overflow-wrap: anywhere; }

    /* Separate window: bigger controls, and two columns when there is room */
    .in-popout { font-size: 13px; }
    .in-popout .top-bar { padding: 12px 16px; }
    .in-popout .brand { font-size: 17px; }
    .in-popout .tab-btn { font-size: 14px; padding: 12px 6px; }
    .in-popout .body { padding: 14px 16px; gap: 14px; }
    .in-popout .split, .in-popout .split-col, .in-popout .member-list { gap: 14px; }
    .in-popout .card { padding: 14px; gap: 10px; }
    .in-popout .member-card { padding: 12px; gap: 10px; }
    .in-popout .member-card strong { font-size: 15px; }
    .in-popout .btn { font-size: 13px; padding: 7px 13px; }
    .in-popout .btn.sm { font-size: 12px; padding: 5px 9px; }
    .in-popout input[type="text"], .in-popout input[type="number"], .in-popout select { font-size: 13px; padding: 7px 9px; }
    .in-popout input[type="checkbox"] { width: 16px; height: 16px; }
    .in-popout label.field, .in-popout .muted { font-size: 12px; }
    .in-popout .thumb-box { width: 108px; height: 136px; }
    .in-popout .stage-item { flex-basis: 156px; }
    .in-popout .stage-item img { width: 146px; height: 84px; }
    .in-popout .status-log { max-height: 56px; padding: 8px 16px; font-size: 11.5px; }
    .popout-size-btn { display: none; }
    .in-popout .popout-size-btn { display: inline-flex; }
    .burst-layout { display: flex; flex-direction: column; gap: 10px; }
    .grid-meta-3 { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
    .grid-meta-3 > :last-child { grid-column: 1 / -1; }
    @media (min-width: 720px) {
      .in-popout .split {
        display: grid;
        grid-template-columns: minmax(0, 5fr) minmax(0, 7fr);
        align-items: start;
      }
      .in-popout .split.even { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
      .in-popout .split-col.sticky { position: sticky; top: 0; }
      .in-popout .staging-strip { flex-wrap: wrap; overflow-x: hidden; max-height: 290px; overflow-y: auto; overscroll-behavior: contain; }
      /* First tab (Session): two independent scroll panels instead of scrolling both at once */
      .in-popout .body:has(> .session-split:first-child) { overflow-y: hidden; }
      .in-popout .body:has(> .session-split:first-child) > .split.session-split { flex: 1; min-height: 0; align-items: stretch; }
      .in-popout .body:has(> .session-split:first-child) > .split.session-split > .split-col { position: static; min-height: 0; max-height: 100%; overflow-y: auto; overscroll-behavior: contain; padding-right: 4px; scrollbar-width: thin; }
      .in-popout .body:has(> .session-split:first-child) > .split.session-split .staging-strip { max-height: none; overflow-y: visible; overscroll-behavior: auto; }
      .in-popout .burst-layout {
        display: grid;
        grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr);
        gap: 12px;
        align-items: start;
      }
      .in-popout .burst-big { max-height: 56vh; }
    }
    @media (min-width: 980px) {
      .in-popout .grid-meta-3 { grid-template-columns: repeat(3, minmax(0, 1fr)); }
      .in-popout .grid-meta-3 > :last-child { grid-column: auto; }
    }
    @media (min-width: 1100px) {
      .in-popout .member-list { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); align-items: start; }
    }
    @media (min-width: 1550px) {
      .in-popout .member-list { grid-template-columns: repeat(3, minmax(0, 1fr)); }
    }

    /* ---- Looks. Classic is everything above; the others restyle it through these colors ---- */
    .look-lookbook {
      color-scheme: light;
      --k-bg: #ffffff; --k-surface: #ffffff; --k-field: #ffffff; --k-btn: #f0f0f0; --k-line: #d6d6d6; --k-edge: #8a8a8a;
      --k-ink: #111111; --k-sub: #595959; --k-accent: #1f3fd6; --k-on-accent: #ffffff; --k-strong: #111111; --k-on-strong: #ffffff;
      --k-ok: #0a6b37; --k-warn: #8a4b00; --k-err: #b3161b; --k-photo: #ececec;
      --k-radius: 0px; --k-text: ${FONT_STACK}; --k-display: "KFR Bodoni", ${FONT_STACK};
    }
    .look-lookbook.look-dark {
      color-scheme: dark;
      --k-bg: #101010; --k-surface: #101010; --k-field: #101010; --k-btn: #242424; --k-line: #3a3a3a; --k-edge: #7d7d7d;
      --k-ink: #f6f4ef; --k-sub: #b4b1ab; --k-accent: #8ea2ff; --k-on-accent: #0b0d1c; --k-strong: #f6f4ef; --k-on-strong: #111111;
      --k-ok: #86efac; --k-warn: #fde68a; --k-err: #fca5a5; --k-photo: #1e1e1e;
    }
    .look-photocard {
      color-scheme: light;
      --k-bg: #e3f1ff; --k-surface: #f5faff; --k-field: #ffffff; --k-btn: #ffffff; --k-line: #c4daf1; --k-edge: #6f86b5;
      --k-ink: #23345f; --k-sub: #4a5b88; --k-accent: #d42a68; --k-on-accent: #ffffff; --k-strong: #23345f; --k-on-strong: #ffffff;
      --k-ok: #0a6440; --k-warn: #804300; --k-err: #b0143f; --k-photo: #cfe2f5;
      --k-radius: 12px; --k-text: "KFR Jua", ${FONT_STACK}; --k-display: "KFR Pen", ${FONT_STACK};
    }
    .look-photocard.look-dark {
      color-scheme: dark;
      --k-bg: #1a2240; --k-surface: #222c50; --k-field: #151c36; --k-btn: #323e6c; --k-line: #3f4c7e; --k-edge: #7f8fc4;
      --k-ink: #eaf1ff; --k-sub: #b9c5e8; --k-accent: #ff7aa8; --k-on-accent: #2a0514; --k-strong: #eaf1ff; --k-on-strong: #1a2240;
      --k-ok: #9af0bf; --k-warn: #ffe08a; --k-err: #ffb3c4; --k-photo: #151c36;
    }
    .look-musicshow {
      color-scheme: dark;
      --k-bg: #1a2ec4; --k-surface: #1728ad; --k-field: #0e1c86; --k-btn: #2c42dd; --k-line: #3a50e6; --k-edge: #8c9bff;
      --k-ink: #ffffff; --k-sub: #d5dcff; --k-accent: #ff2f86; --k-on-accent: #1b0010; --k-strong: #ffffff; --k-on-strong: #1a2ec4;
      --k-ok: #a6f5c4; --k-warn: #ffe14a; --k-err: #ffc2d0; --k-photo: #0e1c86;
      --k-radius: 0px; --k-text: ${FONT_STACK}; --k-display: "KFR Barlow", ${FONT_STACK};
    }
    .drawer.look { background: var(--k-bg); color: var(--k-ink); border-left-color: var(--k-line); font-family: var(--k-text); }
    .drawer.look :is(.top-bar, .tabs) { background: var(--k-bg); border-bottom-color: var(--k-line); }
    .drawer.look .unsent-row { border-top-color: var(--k-line); }
    .drawer.look .top-bar { border-bottom: 0; }
    .drawer.look .brand { white-space: nowrap; }
    .drawer.look .top-bar .row { flex-wrap: nowrap; }
    .drawer.look .top-bar .btn { white-space: nowrap; }
    .drawer.look .brand { color: var(--k-ink); }
    .drawer.look :is(.muted, .version, .tab-btn, label.field, .log-info) { color: var(--k-sub); }
    .drawer.look .tab-btn:hover { color: var(--k-ink); background: transparent; }
    .drawer.look .tab-btn.active { color: var(--k-ink); border-bottom-color: var(--k-accent); }
    .drawer.look :is(.card, .stage-item, .kfr-details, .member-card) {
      background: var(--k-surface); color: var(--k-ink); border-color: var(--k-line); border-radius: var(--k-radius); box-shadow: none;
    }
    .drawer.look :is(input[type="text"], input[type="number"], select, textarea) {
      background: var(--k-field); color: var(--k-ink); border-color: var(--k-edge); border-radius: var(--k-radius);
    }
    .drawer.look ::placeholder { color: var(--k-sub); opacity: 1; }
    .drawer.look input[type="checkbox"] { accent-color: var(--k-accent); }
    .drawer.look .btn { background: var(--k-btn); color: var(--k-ink); border-color: transparent; border-radius: var(--k-radius); }
    .drawer.look :is(.btn, .stage-item):hover { border-color: var(--k-edge); }
    .drawer.look .btn.primary, .drawer.look .btn.primary:hover { background: var(--k-strong); color: var(--k-on-strong); }
    .drawer.look .btn.active {
      background: var(--k-accent); color: var(--k-on-accent); border-color: transparent; border-radius: var(--k-radius);
    }
    .drawer.look .btn.danger { color: var(--k-err); }
    .drawer.look .btn.gold { color: var(--k-warn); }
    .drawer.look :is(.kfr-details > summary, .folder-name) { color: var(--k-ink); }
    .drawer.look .kfr-details > summary::before { color: var(--k-sub); }
    .drawer.look :is(.thumb-box, .stage-thumb-wrap, .burst-big) { background: var(--k-photo); color: var(--k-sub); border-color: var(--k-line); }
    .drawer.look .thumb-box { border-radius: var(--k-radius); }
    .drawer.look .stage-item.selected { border-color: var(--k-accent); }
    .drawer.look .status-log { background: var(--k-surface); border-top-color: var(--k-line); }
    .drawer.look .log-ok { color: var(--k-ok); }
    .drawer.look .log-warn { color: var(--k-warn); }
    .drawer.look .log-err { color: var(--k-err); }
    .drawer.look .badge:not(.sharp, .dup) { background: var(--k-btn); color: var(--k-ink); border: 1px solid var(--k-edge); }
    .drawer.look .banner { background: var(--k-btn); color: var(--k-ink); border-bottom-color: var(--k-line); }
    .drawer.look .banner .btn { background: var(--k-strong); color: var(--k-on-strong); }
    .drawer.look .toast-banner { background: var(--k-strong); color: var(--k-on-strong); border-color: transparent; }
    .drawer.look :is(button, input, select, textarea, summary, .stage-item):focus-visible { outline: 2px solid var(--k-ink); outline-offset: 2px; }
    .drawer.look .drop-over { outline-color: var(--k-accent); }
    .drawer.look :is(.body, .split-col, .staging-strip, .status-log) { scrollbar-color: var(--k-edge) transparent; }
    .drawer.look :is(.member-card, .member-card:hover) { border-left-width: 1px; border-color: var(--k-line); }

    /* Lookbook: hairlines and big serif lettering instead of boxes */
    .drawer.look-lookbook .brand { font: 400 21px/1.1 "KFR Bodoni Text", ${FONT_STACK}; letter-spacing: -0.03em; }
    .drawer.look-lookbook .version { font: 500 11px ${FONT_STACK}; letter-spacing: 0; }
    .drawer.look-lookbook :is(.card, .member-card) { border-width: 1px 0 0; border-color: var(--k-ink); padding-left: 0; padding-right: 0; }

    /* Photocards: a foil edge for S, silver for A */
    .drawer.look-photocard :is(.brand, strong, .btn, .tab-btn, label.field) { font-weight: 400; }
    .drawer.look-photocard .brand { font-size: 19px; }
    .drawer.look-photocard .thumb-box { padding: 4px; border: 0; box-shadow: 0 2px 6px rgba(48, 66, 120, 0.25); border-radius: 7px; }
    .drawer.look-photocard .thumb-box img { border-radius: 4px; }

    /* Music show: condensed italics and slanted keys */
    .drawer.look-musicshow .brand { font: italic 900 23px/1.1 var(--k-display); }
    .drawer.look-musicshow .version { font: 600 11px ${FONT_STACK}; }
    .drawer.look-musicshow :is(.tab-btn, .btn) { font-family: var(--k-display); font-weight: 700; }
    .drawer.look-musicshow .tab-btn { font-size: 16px; }
    .drawer.look-musicshow .btn { font-size: 15px; }
    .drawer.look-musicshow .btn.sm { font-size: 14px; }
    .drawer.look-musicshow :is(.brand, .member-card strong) { letter-spacing: 0; }
    .drawer.look-musicshow .member-card strong { font: 700 18px/1.2 var(--k-display); }

    /* App only: Best fits, All pictures, Stats, Compare, Groups and Settings.
       build-app.js puts this file and look.css at the end of the panel's styles. */
    .library-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(100px, 1fr));
      gap: 6px;
    }
    .library-item {
      background: #121217;
      border: 1px solid #2e2e38;
      border-radius: 8px;
      padding: 4px;
      display: flex;
      flex-direction: column;
      gap: 3px;
      min-width: 0;
      transition: border-color 140ms ease, transform 140ms ease;
    }
    .library-item:hover { border-color: #6d28d9; transform: translateY(-1px); }
    .library-item img {
      width: 100%;
      aspect-ratio: 16 / 9;
      object-fit: cover;
      border-radius: 4px;
      background: #0f0f14;
      display: block;
    }
    .library-item { font-size: 12px; }
    .library-item .muted { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .tag-pill {
      padding: 2px 7px;
      border-radius: 999px;
      font-size: 10px;
      background: #23232e;
      border: 1px solid #383848;
      color: #d4d4d8;
      cursor: pointer;
    }
    .tag-pill.selected { background: #4c1d95; border-color: #8b5cf6; color: #f5f3ff; }
    input[type="text"].tag-input { width: 72px; padding: 2px 6px; font-size: 10px; }
    .cmp-chip:focus-visible, .stat-row-btn:focus-visible {
      outline: 2px solid #8b5cf6;
      outline-offset: 1px;
    }
    .empty-state { display: flex; flex-direction: column; gap: 8px; align-items: flex-start; }
    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 8px;
    }
    .kpi-card {
      background: linear-gradient(145deg, #1b1b26, #16161f);
      border: 1px solid #2d2d3d;
      border-radius: 10px;
      padding: 10px;
      text-align: center;
      transition: border-color 0.15s ease, transform 0.15s ease;
    }
    .kpi-card:hover { border-color: rgba(139, 92, 246, 0.55); transform: translateY(-1px); }
    .kpi-val { font-size: 17px; font-weight: 800; color: #f8fafc; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .kpi-lbl { font-size: 10px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; color: #a1a1aa; margin-top: 2px; }
    .stat-row { display: flex; flex-direction: column; gap: 3px; }
    .stat-head { display: flex; justify-content: space-between; align-items: center; gap: 6px; font-size: 11.5px; font-weight: 600; }
    .stat-num { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 10.5px; color: #d4d4d8; }
    .stat-bar-track { height: 7px; border-radius: 999px; background: #232330; overflow: hidden; }
    .stat-bar-fill { height: 100%; border-radius: 999px; background: #8b5cf6; transition: width 0.25s ease; }
    .stat-bar-fill.tier-s { background: linear-gradient(90deg, #f59e0b, #fde047); }
    .stat-bar-fill.tier-a { background: linear-gradient(90deg, #8b5cf6, #c4b5fd); }
    .stat-bar-fill.tier-b { background: linear-gradient(90deg, #0ea5e9, #7dd3fc); }
    .stat-bar-fill.tier-c { background: linear-gradient(90deg, #10b981, #6ee7b7); }
    .stat-bar-fill.tier-d { background: linear-gradient(90deg, #64748b, #94a3b8); }
    .stat-bar-fill.tag-fill { background: linear-gradient(90deg, #38bdf8, #8b5cf6); }
    .tier-pill {
      display: inline-block;
      padding: 1px 6px;
      border-radius: 999px;
      font-size: 9.5px;
      font-weight: 800;
      letter-spacing: 0.03em;
      background: #272735;
      color: #f4f4f5;
    }
    .tier-pill.tier-s { background: rgba(250, 204, 21, 0.22); color: #fde047; border: 1px solid rgba(250, 204, 21, 0.45); }
    .tier-pill.tier-a { background: rgba(139, 92, 246, 0.22); color: #c4b5fd; border: 1px solid rgba(139, 92, 246, 0.45); }
    .tier-pill.tier-b { background: rgba(14, 165, 233, 0.22); color: #7dd3fc; border: 1px solid rgba(14, 165, 233, 0.45); }
    .tier-pill.tier-c { background: rgba(16, 185, 129, 0.22); color: #6ee7b7; border: 1px solid rgba(16, 185, 129, 0.45); }
    .tier-pill.tier-d { background: rgba(100, 116, 139, 0.25); color: #cbd5e1; border: 1px solid rgba(100, 116, 139, 0.45); }
    .delta-pill {
      display: inline-flex;
      align-items: center;
      padding: 1px 5px;
      border-radius: 999px;
      font-size: 9px;
      font-weight: 800;
      letter-spacing: 0.02em;
      margin-left: 3px;
    }
    .delta-pill.delta-up { background: rgba(34, 197, 94, 0.2); color: #86efac; border: 1px solid rgba(34, 197, 94, 0.45); }
    .delta-pill.delta-down { background: rgba(239, 68, 68, 0.2); color: #fca5a5; border: 1px solid rgba(239, 68, 68, 0.45); }
    .delta-pill.delta-flat { background: rgba(148, 163, 184, 0.16); color: #cbd5e1; border: 1px solid rgba(148, 163, 184, 0.35); }
    .stat-row-btn {
      background: transparent;
      border: 1px solid transparent;
      border-radius: 8px;
      padding: 4px 5px;
      margin: 0 -5px;
      width: calc(100% + 10px);
      text-align: left;
      color: inherit;
      cursor: pointer;
      transition: background 120ms ease, border-color 120ms ease;
    }
    .stat-row-btn:hover { background: rgba(139, 92, 246, 0.1); border-color: rgba(139, 92, 246, 0.25); }
    .stat-row-btn.active { background: rgba(139, 92, 246, 0.16); border-color: rgba(139, 92, 246, 0.45); }
    .best-gallery { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; margin-top: 6px; }
    .best-tile {
      display: flex;
      flex-direction: column;
      gap: 3px;
      background: #14141f;
      border: 1px solid #2b2b3d;
      border-radius: 8px;
      padding: 4px;
      font-size: 10px;
    }
    .best-thumb { width: 100%; aspect-ratio: 3 / 4; object-fit: cover; border-radius: 6px; background: #1e1e2b; }
    .cmp-picker { display: flex; flex-wrap: wrap; gap: 5px; max-height: 112px; overflow-y: auto; }
    .cmp-chip {
      background: #1d1d29;
      color: #d4d4d8;
      border: 1px solid #323244;
      border-radius: 999px;
      padding: 3px 9px;
      font-size: 10.5px;
      cursor: pointer;
      transition: background 0.15s ease, border-color 0.15s ease, color 0.15s ease;
    }
    .cmp-chip:hover { border-color: #8b5cf6; color: #f8fafc; }
    .cmp-chip.active { background: rgba(139, 92, 246, 0.28); border-color: #a78bfa; color: #f5f3ff; font-weight: 700; }
    .cmp-grid { display: grid; gap: 8px; }
    .cmp-tile { min-width: 0; }
    .cmp-tile.cmp-empty { min-height: 72px; background: transparent; border-style: dashed; }
    .cmp-hdr {
      background: #191924;
      border: 1px solid #2b2b3b;
      border-radius: 8px;
      padding: 6px 8px;
      font-size: 11px;
    }
    .cmp-tile {
      background: #171720;
      border: 1px solid #292938;
      border-radius: 8px;
      overflow: hidden;
      display: flex;
      flex-direction: column;
    }
    .cmp-thumb { width: 100%; aspect-ratio: 4 / 5; object-fit: cover; display: block; background: #101016; }
    .cmp-empty { display: flex; align-items: center; justify-content: center; font-size: 10px; color: #71717a; }
    .cmp-info { padding: 6px; display: flex; flex-direction: column; gap: 2px; font-size: 10.5px; }
    .in-popout .tag-pill { font-size: 12px; padding: 4px 10px; }
    .in-popout input[type="text"].tag-input { width: 90px; font-size: 12px; padding: 4px 8px; }
    .in-popout .library-grid { grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 12px; }
    @media (min-width: 720px) {
      .in-popout .cmp-heads { position: sticky; top: 0; z-index: 2; }
      .in-popout .cmp-hdr { background: #1c1c26; }
      .in-popout .kpi-grid { grid-template-columns: repeat(4, minmax(0, 1fr)); }
    }
    @media (min-width: 980px) {
      .in-popout .stats-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; align-items: start; }
    }

    /* ---- Captures page. Each layout sets its own colors, whatever the panel's look ---- */
    .drawer .cap {
      --pad: clamp(16px, 3vw, 44px);
      --k-ink: var(--c-ink);
      flex: 1 0 auto; min-width: 0; margin: -14px -16px; padding-bottom: 32px;
      background: var(--c-bg); color: var(--c-ink); font: 400 16px/1.4 var(--c-font);
    }
    .cap :is(h1, h2, h3, p) { margin: 0; font-weight: 400; overflow-wrap: anywhere; }
    .cap button { font: inherit; color: inherit; border: 0; cursor: pointer; }
    .cap button:focus-visible, .cap select:focus-visible, .cap [tabindex]:focus-visible { outline: 3px solid var(--c-ink); outline-offset: 2px; }
    .cap [tabindex]:focus-visible { outline-offset: -3px; }
    .cap-photo { position: relative; display: block; width: 100%; padding: 0; overflow: hidden; background: var(--c-empty); }
    .cap-photo canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
    .cap-nophoto { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; padding: 8px; text-align: center; font-size: 14px; line-height: 1.2; color: var(--c-sub); }
    .cap-sub { color: var(--c-sub); }
    .cap .cap-num.is-none { font: 400 16px/1.4 var(--c-font); letter-spacing: 0; color: var(--c-sub); }
    .cap-header { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 12px 32px; padding: 20px var(--pad) 0; }
    .cap-heading { min-width: 0; max-width: 100%; }
    .cap-switches { display: flex; flex-direction: column; align-items: flex-end; gap: 6px; margin-left: auto; }
    .cap-views, .cap-layouts, .cap-chips { display: flex; flex-wrap: wrap; align-items: flex-start; }
    .cap-filters { display: flex; flex-wrap: wrap; gap: 10px 32px; padding: 20px var(--pad) 24px; }
    .cap-btn { min-height: 40px; padding: 0 16px; background: var(--c-chip); }
    .cap .cap-btn.active { background: var(--c-on); color: var(--c-on-ink); }
    .cap-layouts .cap-btn { min-height: 32px; padding: 0 12px; font-size: 14px; }
    .drawer.drawer .cap .cap-select {
      width: auto; min-height: 40px; max-width: 100%; padding: 0 12px; font: inherit; border: 0; border-radius: var(--c-round); background: var(--c-chip); color: var(--c-ink); color-scheme: inherit; text-overflow: ellipsis; cursor: pointer;
    }
    .drawer.drawer .cap .cap-select.active { background: var(--c-on); color: var(--c-on-ink); }
    .cap-more { display: flex; justify-content: center; padding: 32px var(--pad) 0; }
    .cap-empty { display: flex; flex-direction: column; align-items: flex-start; gap: 16px; max-width: 30em; padding: 32px var(--pad); font-size: 19px; }
    .cap-scroll { overflow-x: auto; scrollbar-width: thin; scrollbar-color: var(--c-ink) transparent; }
    @media (max-width: 700px) {
      .cap-switches { align-items: flex-start; margin-left: 0; }
    }

    /* Lookbook: head-to-toe photos edge to edge, and huge serif numbers */
    .cap-lookbook {
      color-scheme: light;
      --c-bg: #ffffff; --c-ink: #111111; --c-sub: #555555; --c-chip: #f0f0f0; --c-on: #111111; --c-on-ink: #ffffff; --c-accent: #1f3fd6; --c-empty: #ececec;
      --c-round: 0px; --c-font: ${FONT_STACK}; --c-big: "KFR Bodoni", serif;
    }
    .cap-lookbook.cap-dark {
      color-scheme: dark;
      --c-bg: #101010; --c-ink: #f6f4ef; --c-sub: #b4b1ab; --c-chip: #242424; --c-on: #f6f4ef; --c-on-ink: #111111; --c-accent: #8ea2ff; --c-empty: #1e1e1e;
    }
    .cap-lookbook .cap-header { align-items: flex-end; }
    .cap-lookbook .cap-title { font: 400 clamp(38px, min(14vw, calc(165vw / var(--letters))), 204px)/1.1 var(--c-big); letter-spacing: -0.04em; }
    .cap-lookbook .cap-note { padding-top: 4px; }
    .cap-lookbook :is(.cap-views, .cap-layouts) { gap: 0 22px; }
    .cap-lookbook :is(.cap-views, .cap-layouts) .cap-btn { padding: 0; background: none; color: var(--c-sub); }
    .cap-lookbook .cap-views .cap-btn { font-weight: 600; font-size: 17px; }
    .cap-lookbook :is(.cap-views, .cap-layouts) .cap-btn.active { background: none; color: var(--c-ink); box-shadow: inset 0 -2px var(--c-accent); }
    .cap-lookbook .cap-chips { gap: 4px; }
    .cap-lookbook .cap-num { font: 400 52px/1 var(--c-big); letter-spacing: -0.04em; }
    .cap-lookbook :is(h2, h3) { font-weight: 700; font-size: 18px; line-height: 1.2; }
    .cap-lookbook .is-best .cap-num, .cap-lookbook .left-wins .cap-num:nth-child(3), .cap-lookbook .right-wins .cap-num:nth-child(4) { color: var(--c-accent); }
    .cap-lookbook .cap-caption { padding: 10px 12px 0 16px; }
    .cap-lookbook .cap-caption h2 { margin-top: 4px; }
    .cap-lookbook .cap-sub { margin-top: 6px; }
    .cap-lead { display: grid; grid-template-columns: repeat(var(--n), minmax(0, 1fr)); gap: 4px; }
    .cap-lead .cap-photo { height: clamp(330px, 46vw, 680px); }
    .cap-lookbook .cap-lead .cap-num { font-size: clamp(64px, 9vw, 128px); }
    .cap-lookbook .cap-lead h2 { font-size: 22px; }
    .cap-rest { display: grid; grid-template-columns: repeat(auto-fill, minmax(160px, 1fr)); gap: 32px 4px; margin-top: 52px; }
    .cap-rest .cap-photo { aspect-ratio: 2 / 3; }
    .cap-lookbook .cap-sides { display: flex; flex-wrap: wrap; gap: 28px clamp(24px, 5vw, 80px); padding: 28px var(--pad) 36px; }
    .cap-lookbook .cap-side { flex: 1 1 320px; min-width: 0; display: flex; flex-wrap: wrap; align-items: flex-end; gap: 12px 24px; }
    .cap-lookbook .cap-side-text { flex: 1 1 260px; min-width: 0; }
    .cap-lookbook .cap-side h2 { font: 400 clamp(40px, 6vw, 88px)/1.05 var(--c-big); letter-spacing: -0.04em; }
    .drawer.drawer .cap-lookbook .cap-side .cap-select { width: 100%; margin-top: 8px; padding: 0; background: var(--c-bg); border-bottom: 1px solid var(--c-ink); }
    .cap-lookbook .cap-avg { display: flex; flex-direction: column; }
    .cap-lookbook .cap-pairs { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(300px, 100%), 1fr)); gap: 36px clamp(12px, 1.6vw, 24px); padding: 0 var(--pad); }
    .cap-lookbook .cap-pair h3 { margin-bottom: 8px; font-size: 22px; }
    .cap-lookbook .cap-two { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 3px; }
    .cap-lookbook .cap-two .cap-photo { height: clamp(300px, 36vw, 520px); }
    .cap-lookbook .cap-two .cap-num { padding-top: 6px; font-size: clamp(52px, 5.6vw, 80px); }
    .cap-lookbook .cap-verdict { margin-top: 6px; font-weight: 700; }
    .cap-film { display: flex; gap: 4px; scroll-snap-type: x proximity; }
    .cap-film article { flex: 1 0 210px; max-width: 420px; scroll-snap-align: start; }
    .cap-film .cap-year { height: 46px; padding-left: 16px; font: 400 34px/1.2 var(--c-big); }
    .cap-film .cap-photo { height: clamp(360px, 38vw, 560px); }
    .cap-lookbook .cap-film .cap-num { font-size: 88px; }
    .cap-lookbook .cap-film .cap-num.is-none, .cap-lookbook .cap-lead .cap-num.is-none, .cap-lookbook .cap-two .cap-num.is-none { font-size: 16px; }
    @media (max-width: 700px) {
      .cap-lead { grid-template-columns: repeat(2, minmax(0, 1fr)); row-gap: 28px; }
      .cap-lead article:last-child:nth-child(odd) { grid-column: 1 / -1; }
      .cap-rest { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    }

    /* Photocards: a binder of cards, and a clothesline */
    .cap-photocard {
      color-scheme: light;
      --c-bg: #bfe0ff; --c-dot: rgba(255, 255, 255, 0.6); --c-ink: #23345f; --c-sub: #4a5b88; --c-chip: #ffffff; --c-paper: #ffffff; --c-on: #23345f; --c-on-ink: #ffffff; --c-empty: #dceafa; --c-pocket: #c5d9f1;
      --c-round: 20px; --c-font: "KFR Jua", ${FONT_STACK}; --c-big: "KFR Jua", ${FONT_STACK}; --c-pen: "KFR Pen", ${FONT_STACK};
    }
    .cap-photocard.cap-dark {
      color-scheme: dark;
      --c-bg: #1a2240; --c-dot: rgba(234, 241, 255, 0.09); --c-ink: #eaf1ff; --c-sub: #b9c5e8; --c-chip: #323e6c; --c-paper: #222c50; --c-on: #eaf1ff; --c-on-ink: #1a2240; --c-empty: #151c36; --c-pocket: #3f4c7e;
    }
    .drawer .cap-photocard { background: radial-gradient(var(--c-dot) 3px, transparent 4px) 0 0 / 36px 36px var(--c-bg); }
    .cap-photocard .cap-title { font-size: clamp(34px, min(6vw + 24px, calc(150vw / var(--letters))), 80px); line-height: 1.1; }
    .cap-photocard :is(.cap-views, .cap-layouts, .cap-chips) { gap: 8px; }
    .cap-photocard .cap-btn { border-radius: 20px; }
    .cap-photocard .cap-views .cap-btn.active { background: #c92561; color: #ffffff; }
    .cap-binder { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 22px 0; margin: 0 var(--pad); padding: clamp(8px, 1.4vw, 20px) 0; border-radius: 30px; background: var(--c-paper); box-shadow: 0 16px 34px rgba(48, 66, 120, 0.22); }
    .cap-leaf { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 26px clamp(12px, 1.6vw, 24px); align-content: start; padding: clamp(14px, 1.8vw, 26px); }
    .cap-leaf:nth-child(odd) { border-right: 2px dashed var(--c-pocket); }
    .cap-leaf p { margin-top: 9px; text-align: center; font-size: 15px; line-height: 1.25; }
    .cap-pocket { border: 3px dashed var(--c-pocket); border-radius: 14px; aspect-ratio: 5 / 8; }
    .cap-card { position: relative; padding: 8px 8px 6px; border-radius: 14px; background: #ffffff; color: #23345f; box-shadow: 0 5px 12px rgba(48, 66, 120, 0.26); }
    .cap-card.foil { background: conic-gradient(from 210deg at 50% 45%, #ffd1ec, #fff6c9, #c4f5e6, #bcdcff, #e3caff, #ffd1ec, #fff6c9, #c4f5e6, #bcdcff, #ffd1ec); }
    .cap-card .cap-photo { aspect-ratio: 5 / 7; border-radius: 8px; }
    .cap-pen { font: 400 30px/1 var(--c-pen); text-align: center; overflow-wrap: anywhere; }
    .cap-card .cap-pen { padding-top: 5px; }
    .cap-heart { position: absolute; right: -9px; top: -11px; width: 62px; height: 62px; transform: rotate(9deg); color: #ffffff; pointer-events: none; }
    .cap-heart svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
    .cap-heart path { fill: #d92f6a; }
    .cap-heart div { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; padding-bottom: 7%; font-size: 22px; }
    .cap-photocard .cap-sides { display: flex; flex-wrap: wrap; gap: 16px 24px; padding: 24px var(--pad); }
    .cap-photocard .cap-side { flex: 1 1 320px; min-width: 0; display: flex; align-items: center; gap: 20px; padding: 18px 24px; border-radius: 24px; background: var(--c-paper); }
    .cap-photocard .cap-side-text { flex: 1 1 0; min-width: 0; }
    .cap-photocard .cap-side h2 { font-size: 32px; line-height: 1.1; }
    .drawer.drawer .cap-photocard .cap-side .cap-select { width: 100%; margin-top: 8px; background: var(--c-empty); }
    .cap-photocard .cap-avg { display: flex; flex-direction: column; text-align: center; }
    .cap-photocard .cap-avg .cap-num { font-size: 50px; line-height: 1; }
    .cap-photocard .cap-pairs { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(460px, 100%), 1fr)); gap: 24px; padding: 0 var(--pad); }
    .cap-photocard .cap-pair { min-width: 0; padding: 20px 22px 24px; border-radius: 28px; background: color-mix(in srgb, var(--c-paper) 75%, transparent); }
    .cap-pair-head { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 4px 16px; }
    .cap-photocard .cap-pair h3 { font-size: 32px; line-height: 1.1; }
    .cap-photocard .cap-verdict { padding: 6px 16px; border-radius: 18px; background: var(--c-on); color: var(--c-on-ink); }
    .cap-photocard .cap-two { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); align-items: center; gap: clamp(20px, 3vw, 40px); max-width: 440px; margin: 24px auto 0; }
    .cap-two .cap-card { padding-bottom: 8px; transform: rotate(-3deg); }
    .cap-two .cap-card:last-child { transform: rotate(3deg); }
    .right-wins .cap-card:first-child { transform: rotate(-3deg) scale(0.84); }
    .left-wins .cap-card:last-child { transform: rotate(3deg) scale(0.84); }
    .cap-pair > .cap-pen { margin-top: 22px; }
    .cap-clothesline { position: relative; display: flex; gap: 26px; width: max-content; min-width: calc(100% - 2 * var(--pad)); box-sizing: border-box; margin: 0 var(--pad); padding: 44px 0 24px; }
    .cap-clothesline > svg { position: absolute; left: 0; top: 44px; width: 100%; height: 34px; }
    .cap-clothesline > svg path { fill: none; stroke: var(--c-ink); stroke-width: 3; vector-effect: non-scaling-stroke; }
    .cap-clothesline article { position: relative; flex: 1 0 170px; width: 170px; max-width: 260px; text-align: center; }
    .cap-clothesline .cap-year { position: absolute; top: -44px; left: 0; font-size: 28px; line-height: 1; }
    .cap-clothesline article > p { margin-top: 20px; }
    .cap-clothesline article > .cap-pen { margin-top: 8px; font-size: 27px; }
    .cap-hang { transform: rotate(-2.5deg); transform-origin: 50% 0; }
    .cap-clothesline article:nth-of-type(even) .cap-hang { transform: rotate(2.5deg); }
    .cap-peg { position: relative; z-index: 1; width: 16px; height: 46px; margin: 0 auto -20px; border-radius: 5px; background: #ffcf4a; box-shadow: inset -5px 0 #e9ae1c; }
    @media (max-width: 900px) {
      .cap-binder { grid-template-columns: minmax(0, 1fr); }
      .cap-leaf:nth-child(odd) { border-right: 0; }
      .cap-leaf.is-blank { display: none; }
    }
    @media (max-width: 480px) {
      .cap-leaf { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .cap-pocket { display: none; }
    }

    /* Music show: a ranking with one big winner, duel bars and a score graph */
    .cap-musicshow {
      color-scheme: dark;
      --c-bg: #1a2ec4; --c-deep: #0e1c86; --c-ink: #ffffff; --c-sub: #d5dcff; --c-chip: #0e1c86; --c-on: #ff2f86; --c-on-ink: #1b0010; --c-gold: #ffe14a; --c-empty: #0e1c86;
      --c-round: 0px; --c-font: "KFR Barlow", ${FONT_STACK};
    }
    .drawer .cap-musicshow { font-weight: 700; font-size: 20px; line-height: 1.25; }
    .cap-musicshow .cap-num.is-none { font-size: 18px; }
    .cap-musicshow :is(.cap-title, h2, h3, .cap-num:not(.is-none), .cap-rank) { font-style: italic; font-weight: 900; line-height: 0.95; }
    .cap-musicshow .cap-heading { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 20px; }
    .cap-musicshow .cap-title { font-size: clamp(36px, min(6vw + 30px, calc(190vw / var(--letters))), 88px); }
    .cap-musicshow :is(.cap-views, .cap-layouts, .cap-chips) { gap: 6px; }
    .cap-musicshow .cap-btn { transform: skewX(-9deg); }
    .cap-musicshow .cap-btn span { display: block; transform: skewX(9deg); }
    .cap-musicshow .cap-layouts .cap-btn { font-size: 16px; }
    .cap-musicshow .cap-views .cap-btn.active, .cap-musicshow .cap-layouts .cap-btn.active { background: var(--c-gold); color: #10175e; }
    .cap-show { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 24px 0; }
    .cap-hero { position: sticky; top: 0; flex: 1 1 440px; min-width: 0; height: 700px; overflow: hidden; }
    .cap-hero .cap-photo { position: absolute; right: 0; top: 0; width: 74%; height: 100%; clip-path: polygon(32.4% 0, 100% 0, 100% 100%, 5.4% 100%); }
    .cap-hero-edge { position: absolute; inset: 0; background: var(--c-bg); clip-path: polygon(0 91%, 100% 81%, 100% 100%, 0 100%); pointer-events: none; }
    .cap-hero-edge::after { content: ''; position: absolute; inset: 0; background: var(--c-on); clip-path: polygon(0 91%, 100% 81%, 100% 83%, 0 93%); }
    .cap-hero-text { position: absolute; left: var(--pad); right: 16px; bottom: 12%; pointer-events: none; font-size: 25px; line-height: 1.1; text-shadow: 0 1px 10px rgba(14, 28, 134, 0.75); }
    .cap-hero-text p { max-width: 46%; }
    .cap-musicshow .cap-hero .cap-num { margin: 14px 0 8px -4px; font-size: clamp(130px, 17vw, 250px); letter-spacing: -0.03em; color: var(--c-gold); text-shadow: none; }
    .cap-first { display: flex; align-items: center; gap: 14px; margin-bottom: 10px; }
    .cap-first h2 { font-size: 56px; }
    .cap-flag { padding: 5px 14px; background: var(--c-on); color: var(--c-on-ink); font-size: 30px; font-style: italic; font-weight: 900; transform: skewX(-9deg); text-shadow: none; }
    .cap-tied { position: absolute; left: var(--pad); bottom: 12px; }
    .cap-chart { flex: 1 1 440px; min-width: 0; box-sizing: border-box; display: flex; flex-direction: column; gap: 8px; margin: 0; padding: 0 var(--pad) 0 clamp(16px, 2vw, 32px); list-style: none; }
    .cap-chart li { display: grid; grid-template-columns: 38px 88px minmax(0, 1fr); gap: 16px; align-items: center; }
    .cap-chart .cap-photo { height: 88px; transform: skewX(-9deg); }
    .cap-rank { font-size: 36px; text-align: right; }
    .cap-row-text { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; }
    .cap-row-text strong { font-size: 27px; line-height: 1; margin-right: 4px; }
    .cap-chart .cap-num { font-size: 38px; }
    .cap-bar { display: flex; height: 10px; margin-top: 3px; background: var(--c-deep); transform: skewX(-9deg); }
    .cap-bar div { background: #ffffff; }
    .cap-chart .is-best .cap-bar div { background: var(--c-on); }
    .cap-musicshow .cap-sides { display: flex; flex-wrap: wrap; margin-top: 20px; }
    .cap-musicshow .cap-side { flex: 1 1 320px; min-width: 0; box-sizing: border-box; display: flex; align-items: flex-end; justify-content: space-between; gap: 20px; padding: 24px var(--pad) 32px; }
    .cap-musicshow .cap-side.is-right { flex-direction: row-reverse; background: var(--c-on); color: var(--c-on-ink); --c-chip: #ffffff; --c-ink: #1b0010; color-scheme: light; }
    .cap-musicshow .cap-side.is-left { background: #1525a6; }
    .cap-musicshow .cap-side-text { flex: 1 1 0; min-width: 0; }
    .cap-musicshow .is-right .cap-side-text { text-align: right; }
    .cap-musicshow .cap-side h2 { font-size: clamp(38px, 5.4vw, 80px); }
    .cap-musicshow .cap-side p { margin: 6px 0 10px; font-size: 26px; line-height: 1.1; }
    .drawer.drawer .cap-musicshow .cap-side .cap-select { width: 100%; max-width: 420px; }
    .cap-musicshow .cap-avg { display: flex; flex-direction: column; align-items: center; }
    .cap-musicshow .cap-avg .cap-num { font-size: clamp(76px, 11vw, 160px); letter-spacing: -0.03em; }
    .cap-musicshow .is-left .cap-avg .cap-num { color: var(--c-gold); }
    .cap-musicshow .cap-pairs { display: flex; flex-direction: column; gap: 14px; padding: 28px var(--pad) 0; }
    .cap-musicshow .cap-pair { display: grid; grid-template-columns: 170px minmax(0, 1fr) minmax(120px, 200px) minmax(0, 1fr) 170px; grid-template-areas: "p b n c q"; gap: 24px; align-items: center; }
    .cap-musicshow .cap-pair > .cap-photo { grid-area: p; height: 200px; transform: skewX(-5deg); }
    .cap-musicshow .cap-pair > .cap-photo:last-child { grid-area: q; }
    .cap-duel-bar { grid-area: b; min-width: 0; text-align: right; }
    .cap-duel-name + .cap-duel-bar { grid-area: c; text-align: left; }
    .cap-duel-bar .cap-num { font-size: clamp(42px, 5vw, 72px); }
    .cap-duel-bar .cap-bar { height: 18px; margin-top: 8px; justify-content: flex-end; }
    .cap-duel-name + .cap-duel-bar .cap-bar { justify-content: flex-start; }
    :is(.left-wins, .is-tie) .cap-duel-bar:nth-child(2), :is(.right-wins, .is-tie) .cap-duel-bar:nth-child(4) { --c-win: var(--c-gold); }
    .cap-duel-bar .cap-num:not(.is-none) { color: var(--c-win, #ffffff); }
    .cap-duel-bar .cap-bar div { background: var(--c-win, #ffffff); }
    .cap-duel-name { grid-area: n; min-width: 0; text-align: center; }
    .cap-duel-name h3 { font-size: clamp(30px, 3.4vw, 46px); }
    .cap-duel-name p { margin-top: 6px; }
    .cap-facts { display: flex; flex-wrap: wrap; gap: 8px 48px; padding: 0 var(--pad) 20px; }
    .cap-facts > div { display: flex; align-items: baseline; gap: 12px; }
    .cap-facts .cap-num { font-size: 88px; }
    .cap-facts .is-best .cap-num, .cap-point.is-best .cap-num { color: var(--c-gold); }
    .cap-graph { position: relative; height: 640px; background: var(--c-deep); }
    .cap-graph-wrap { min-width: 100%; box-sizing: border-box; }
    .cap-grid-line { position: absolute; left: 0; right: 0; border-top: 2px solid #2c40d6; }
    .cap-grid-line span { position: absolute; left: 12px; top: 3px; font-size: 19px; }
    .cap-graph > svg { position: absolute; inset: 0; width: 100%; height: 100%; }
    .cap-graph path { fill: none; stroke: var(--c-on); stroke-width: 10; stroke-linejoin: round; vector-effect: non-scaling-stroke; }
    .cap-point { position: absolute; width: 104px; margin-left: -52px; }
    .cap-point::before { content: ''; position: absolute; left: 50%; top: -9px; width: 18px; height: 18px; margin-left: -9px; background: #ffffff; transform: skewX(-9deg); }
    .cap-point.is-unrated::before { display: none; }
    .cap-point .cap-num { position: absolute; left: -10px; right: -10px; top: -74px; font-size: 60px; text-align: center; }
    .cap-point .cap-num.is-none { top: -8px; }
    .cap-point .cap-photo { height: 176px; margin-top: 22px; border: 4px solid #ffffff; transform: skewX(-5deg); box-sizing: border-box; }
    .cap-point.is-best .cap-photo { border-color: var(--c-gold); }
    .cap-graph-names { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); padding: 16px 0 12px; }
    .cap-graph-names > div { padding: 0 10px; text-align: center; }
    .cap-graph-names h2 { font-size: 26px; }
    @media (max-width: 1000px) {
      .cap-hero { position: relative; height: 600px; }
      .cap-musicshow .cap-pair { grid-template-columns: 96px minmax(0, 1fr) minmax(0, 1fr) 96px; grid-template-areas: "p n n q" "p b c q"; gap: 4px 12px; }
      .cap-musicshow .cap-pair > .cap-photo { height: 150px; }
    }

    /* The neutral look on these pages */
    .drawer.look .kpi-val { color: var(--k-ink); }
    .drawer.look :is(.kpi-lbl, .stat-num, .cmp-empty) { color: var(--k-sub); }
    .drawer.look :is(.kpi-card, .cmp-hdr, .cmp-tile, .best-tile, .library-item) {
      background: var(--k-surface); color: var(--k-ink); border-color: var(--k-line); border-radius: var(--k-radius); box-shadow: none;
    }
    .drawer.look :is(.tag-pill, .cmp-chip) { background: var(--k-btn); color: var(--k-ink); border-color: transparent; border-radius: var(--k-radius); }
    .drawer.look :is(.tag-pill, .cmp-chip, .library-item, .kpi-card):hover { border-color: var(--k-edge); }
    .drawer.look :is(.tag-pill.selected, .cmp-chip.active) {
      background: var(--k-accent); color: var(--k-on-accent); border-color: transparent; border-radius: var(--k-radius);
    }
    .drawer.look :is(.best-thumb, .cmp-thumb, .library-item img) { background: var(--k-photo); color: var(--k-sub); border-color: var(--k-line); }
    .drawer.look .delta-pill.delta-up { color: var(--k-ok); }
    .drawer.look .delta-pill.delta-down { color: var(--k-err); }
    .drawer.look :is(.tier-pill, .delta-pill) { background: var(--k-btn); color: var(--k-ink); border: 1px solid var(--k-edge); }


    /* ---- The app's own look, and its screens. Neutral greys, so the pictures set the colors ---- */
    .drawer.fr {
      --k-bg: #161616; --k-surface: #1d1d1d; --k-field: #262626; --k-btn: #2e2e2e; --k-line: #333333; --k-edge: #777777;
      --k-ink: #f0f0f0; --k-sub: #a3a3a3; --k-accent: #f0f0f0; --k-on-accent: #161616; --k-strong: #f0f0f0; --k-on-strong: #161616;
      --k-ok: #86d9a5; --k-warn: #ecca66; --k-err: #ff9d8f; --k-photo: #0e0e0e;
      --k-radius: 7px; --k-text: Geist, system-ui, "Segoe UI", sans-serif; --k-display: Geist, system-ui, "Segoe UI", sans-serif;
      --bg: #161616; --up: #212121; --up2: #2e2e2e; --line: #333333; --ink: #f0f0f0; --sub: #a3a3a3;
      color-scheme: dark; display: flex; flex-direction: column; overflow: hidden; background: var(--bg); color: var(--ink);
      font: 500 14px/1.4 var(--k-text); font-variant-numeric: tabular-nums; zoom: 1;
    }
    .fr :is([hidden], .hidden) { display: none !important; }
    .fr :is(.fr-head, .fr-screen, .fr-keys, .fr-menu, .fr-dialog), .fr :is(.fr-head, .fr-screen, .fr-keys, .fr-menu, .fr-dialog) * { box-sizing: border-box; min-width: 0; }
    /* :where keeps these weak, so each screen can change them */
    :where(.fr :is(.fr-head, .fr-screen, .fr-keys, .fr-menu, .fr-dialog)) {
      button, input, select { font: inherit; color: inherit; }
      button { border: 0; background: var(--up); border-radius: 7px; padding: 0 12px; min-height: 34px; cursor: pointer; }
      button:hover { background: var(--up2); }
      button:disabled { opacity: 0.38; cursor: default; }
      button.go { background: var(--ink); color: #161616; font-weight: 600; }
      button.go:hover { background: #ffffff; }
      button.go kbd { background: #0000001f; color: #161616; }
      button.flat { background: none; color: var(--sub); }
      button.flat:not(:disabled):hover { color: var(--ink); background: var(--up); }
      button.danger { color: #ff9d8f; }
      button[aria-pressed="true"] { background: #3a3a3a; color: #ffffff; }
      :focus-visible { outline: 2px solid #ffffff; outline-offset: 2px; }
      kbd { font: 600 12px/1 var(--k-text); background: var(--up2); border-radius: 4px; padding: 4px 6px; display: inline-block; color: var(--ink); }
      h1, h2, h3, p { margin: 0; font-weight: 600; line-height: 1.2; }
      p { font-weight: 500; line-height: 1.4; }
      h1 { font-size: 26px; letter-spacing: -0.02em; }
      h2 { font-size: 18px; }
      h3 { font-size: 13px; color: var(--sub); font-weight: 500; }
      img { display: block; max-width: 100%; }
      .sub { color: var(--sub); font-weight: 500; }
      .row { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
      .push { margin-left: auto; }
      input[type="text"], select { min-height: 36px; background: #262626; border: 0; border-radius: 7px; padding: 0 10px; width: 100%; }
      select { width: auto; max-width: 100%; cursor: pointer; }
      ::placeholder { color: var(--sub); opacity: 1; }
      input[type="range"] { accent-color: #ffffff; width: 120px; }
      .field { display: grid; gap: 5px; color: var(--sub); font-size: 13px; }
      .field :is(input, select) { color: var(--ink); font-size: 14px; width: 100%; }
    }
    .fr img:not([src]) { visibility: hidden; }
    .fr .fr-wait { height: 100%; display: grid; place-content: center; text-align: center; color: var(--sub); padding: 20px; }

    .fr-head { display: flex; align-items: center; gap: 12px; padding: 0 10px; height: 44px; flex: none; border-bottom: 1px solid #000000; }
    .fr-head .fr-logo { font-weight: 700; background: none; padding: 0 6px; white-space: nowrap; flex: none; }
    .fr-head .fr-logo em { font: 600 12px/1 var(--k-text); background: #ecca66; color: #161616; border-radius: 4px; padding: 3px 6px; margin-left: 8px; }
    .fr-head .fr-what { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; flex: 1 1 0; background: none; text-align: left; padding: 0 8px; }
    .fr-head .fr-what:is(:hover, [aria-current]) { background: var(--up); }
    .fr-steps { display: flex; gap: 2px; }
    .fr-head .fr-steps button { background: none; color: var(--sub); min-height: 32px; white-space: nowrap; }
    .fr-head .fr-steps button:hover { color: var(--ink); }
    .fr-head .fr-steps [aria-current] { background: var(--up2); color: #ffffff; }
    .fr-steps span { margin-left: 6px; opacity: 0.75; }
    .fr-tools { flex: 1 1 0; display: flex; gap: 2px; justify-content: flex-end; white-space: nowrap; }
    .fr-coming { align-self: center; padding: 0 10px; color: #ecca66; font-variant-numeric: tabular-nums; }
    .fr-coming:empty { display: none; }
    .fr-screen { flex: 1; min-height: 0; overflow: auto; scrollbar-color: #555555 transparent; }
    .fr-keys { flex: none; height: 32px; display: flex; align-items: center; gap: 2px; padding: 0 8px; border-top: 1px solid #000000; overflow-x: auto; scrollbar-width: none; }
    .fr-keys > :is(button, span) { flex: none; background: none; min-height: 26px; padding: 0 8px; color: var(--sub); font-size: 13px; white-space: nowrap; display: flex; gap: 6px; align-items: center; }
    .fr-keys > button:hover { color: #ffffff; }
    .fr .banner { flex: none; margin: 0; border-radius: 0; font-size: 14px; }

    .shot { position: relative; overflow: hidden; min-height: 0; height: 100%; background: #0e0e0e; }
    .shot > img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; cursor: zoom-in; user-select: none; }
    .shot.zoom > img { cursor: zoom-out; transform: scale(2.2); }
    .shot .label { position: absolute; left: 12px; top: 12px; padding: 6px 11px; border-radius: 6px; color: #161616; background: var(--c); font-weight: 600; font-size: 15px; pointer-events: none; }
    .fr .shot .label.maybe { pointer-events: auto; min-height: 0; background: #161616e6; color: #ffffff; box-shadow: inset 0 0 0 2px var(--c); }
    .fr .shot .label.maybe:hover { background: var(--c); color: #161616; }
    .shot .starred { position: absolute; right: 12px; top: 12px; padding: 6px 11px; border-radius: 6px; background: #ffffff; color: #161616; font-weight: 600; pointer-events: none; }
    .shot .shots { position: absolute; left: 12px; bottom: 12px; display: flex; gap: 10px; align-items: center; background: #161616e6; border-radius: 7px; padding: 5px 10px; font-size: 13px; pointer-events: none; }

    /* Sort */
    .sort { height: 100%; display: grid; grid-template: minmax(0, 1fr) 64px / minmax(0, 1fr) 190px; }
    .dock { display: flex; flex-direction: column; gap: 4px; padding: 8px; overflow: auto; scrollbar-width: thin; scrollbar-color: #555555 transparent; }
    .dock .who { display: grid; grid-template-columns: 26px 1fr auto; gap: 9px; align-items: center; min-height: 52px; padding: 0 10px 0 8px; text-align: left; flex: none; }
    .dock.many .who { min-height: 40px; }
    .dock .who kbd { background: var(--c); color: #161616; font-size: 14px; padding: 7px 0; text-align: center; }
    .dock .who b { font-weight: 600; font-size: 15px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .dock .who span { color: var(--sub); }
    .dock .who.hit { animation: fr-hit 0.4s; }
    @keyframes fr-hit { 0% { background: var(--c); color: #161616; } }
    .dock .who.guessed { box-shadow: inset 0 0 0 2px var(--c); }
    .fr .dock .check { flex: none; min-height: 40px; }
    .dock .who.over { background: var(--c); color: #161616; }
    .dock .who.small { min-height: 40px; }
    .dock hr { border: 0; border-top: 1px solid var(--line); width: 100%; margin: 6px 0; flex: none; }
    .dock > .flat { text-align: left; flex: none; }
    .fr .tog { display: flex; justify-content: space-between; align-items: center; min-height: 36px; text-align: left; width: 100%; background: none; flex: none; }
    .tog i { width: 30px; height: 18px; border-radius: 9px; background: #555555; position: relative; flex: none; }
    .tog i::after { content: ""; position: absolute; left: 2px; top: 2px; width: 14px; height: 14px; border-radius: 50%; background: #ffffff; transition: translate 0.12s; }
    .tog[aria-checked="true"] i { background: #4b8bf5; }
    .tog[aria-checked="true"] i::after { translate: 12px; }
    .strip { grid-column: 1 / -1; position: relative; display: flex; align-items: center; overflow-x: auto; padding: 6px 8px; scrollbar-width: none; border-top: 1px solid #000000; }
    .strip button { flex: none; width: 84px; height: 48px; min-height: 0 !important; padding: 0 !important; border-radius: 3px !important; overflow: hidden; position: relative; margin-right: 2px; }
    .strip button.gap { margin-left: 9px; }
    .strip img { width: 100%; height: 100%; object-fit: cover; }
    .strip .blur img { filter: brightness(0.6); }
    .strip .done img { opacity: 0.35; }
    .strip .done::after { content: ""; position: absolute; inset: auto 0 0; height: 4px; background: var(--c); }
    .strip .in { box-shadow: 0 0 0 2px #9a9a9a; }
    .strip .in img { opacity: 1; }
    .strip [aria-current] { box-shadow: 0 0 0 3px #ffffff; z-index: 1; }
    :is(.strip, .gridv) .st { position: absolute; right: 2px; top: 2px; background: #ffffff; color: #161616; border-radius: 3px; font-size: 12px; line-height: 1; padding: 3px 5px; font-weight: 600; }
    .strip .st:empty { display: none; }
    .finish { height: 100%; display: grid; gap: 18px; place-content: center; justify-items: center; text-align: center; padding: 20px; }
    .finish h1 { font-size: 34px !important; }
    .piles { display: flex; gap: 6px; flex-wrap: wrap; justify-content: center; }
    .piles button::before { content: ""; display: inline-block; width: 10px; height: 10px; border-radius: 50%; background: var(--c); margin-right: 8px; }
    .gbox { display: grid; grid-template-rows: auto minmax(0, 1fr); height: 100%; min-height: 0; }
    .gbox .gbar { padding: 6px 8px; gap: 3px; }
    .gbox .gbar button { min-height: 30px; background: none; color: var(--sub); padding: 0 9px; }
    .gbox .gbar [aria-pressed="true"] { background: var(--up2); color: #ffffff; }
    .gridv { overflow: auto; display: grid; grid-template-columns: repeat(auto-fill, minmax(min(var(--w), 100%), 1fr)); gap: 4px; align-content: start; grid-auto-rows: max-content; padding: 3px 8px; user-select: none; scrollbar-color: #555555 transparent; }
    .fr .gridv button { padding: 0; position: relative; overflow: hidden; border-radius: 3px; aspect-ratio: 16 / 9; min-height: 0; }
    .gridv img { width: 100%; height: 100%; object-fit: cover; }
    .gridv [aria-pressed="true"] { box-shadow: 0 0 0 3px #ffffff; }
    .checking h2 { font-size: 17px !important; margin: 0 6px 0 4px; }
    .checking h2 b { color: var(--c); }
    .fr .checking .gbar { padding: 8px; gap: 10px; }
    .fr .checking .gridv { gap: 8px; }
    .fr .checking .gbar .go { background: #ffffff; color: #161616; }
    .checking .gridv [aria-pressed="true"] { box-shadow: 0 0 0 2px var(--c); }
    .checking .gridv [aria-pressed="false"] { opacity: 0.3; }
    .gridv i { position: absolute; left: 6px; top: 6px; background: var(--c); color: #161616; border-radius: 4px; padding: 1px 7px; font-style: normal; font-size: 13px; font-weight: 600; }
    .fr.is-full :is(.fr-head, .fr-keys, .dock, .strip, .rail) { display: none; }
    .fr.is-full :is(.sort, .rate) { display: block; }

    /* Rate */
    .rate { height: 100%; display: grid; grid-template: minmax(0, 1fr) 64px / minmax(0, 1fr) 300px; }
    .rate .strip { grid-column: 1; }
    .views { display: grid; height: 100%; min-height: 0; gap: 4px; grid-template-columns: repeat(var(--k), minmax(0, 1fr)); }
    .views.two .shot > img { object-fit: cover; cursor: default; }
    .views.all { overflow: auto; grid-auto-rows: min-content; scrollbar-color: #555555 transparent; }
    .views.all .shot { height: auto; aspect-ratio: 16 / 9; }
    .views.all .shot > img { cursor: pointer; }
    .acts { position: absolute; left: 12px; bottom: 12px; display: flex; gap: 5px; }
    .fr .acts button { background: #161616e6; }
    .fr .acts .on { background: #ffffff; color: #161616; }
    .fr .acts .on kbd { background: #00000022; color: #161616; }
    .rate .shot .shots { left: auto; right: 12px; }
    .rail { grid-row: 1 / 3; grid-column: 2; overflow: auto; padding: 12px; display: flex; flex-direction: column; gap: 16px; scrollbar-width: thin; scrollbar-color: #555555 transparent; }
    .rail > * { flex: none; }
    .board { display: grid; gap: 2px; }
    .fr .board button { display: grid; grid-template-columns: 52px 1fr auto; gap: 10px; align-items: center; padding: 4px 10px 4px 4px; text-align: left; background: none; min-height: 40px; }
    .fr .board :is(button:hover, [aria-current]) { background: var(--up2); }
    .board :is(img, .noimg) { width: 52px; height: 34px; object-fit: cover; border-radius: 4px; background: #0e0e0e; }
    .board b { font-weight: 600; }
    .board .s { font-size: 17px; font-weight: 600; }
    .now { display: flex; align-items: baseline; gap: 4px; }
    .now .s { margin-left: auto; font-size: 44px; font-weight: 600; letter-spacing: -0.03em; line-height: 1; white-space: nowrap; }
    .now .s small { font-size: 18px; letter-spacing: 0; color: var(--sub); margin-right: 10px; }
    .now .s .sub { font-size: 16px; letter-spacing: 0; }
    .fr .now .heart { background: none; font-size: 20px; padding: 0 8px; color: var(--sub); }
    .fr .now .heart.on { color: #ff6b7d; }
    .scale { position: relative; height: 60px; cursor: pointer; touch-action: none; margin: 0 6px; user-select: none; }
    .scale u { position: absolute; left: 0; right: 0; top: 20px; height: 10px; border-radius: 5px; background: var(--up2); overflow: hidden; }
    .scale u::after { content: ""; position: absolute; inset: 0 auto 0 0; width: var(--v); background: var(--c); }
    .scale em { position: absolute; top: 8px; translate: -50% 0; width: 4px; height: 9px; border-radius: 2px; background: var(--c); }
    .scale s { position: absolute; left: var(--v); top: 14px; width: 22px; height: 22px; translate: -50% 0; border-radius: 50%; background: #ffffff; }
    .scale small { position: absolute; top: 40px; translate: -50% 0; color: var(--sub); font-size: 13px; }
    .tags { display: grid; grid-template-columns: 1fr 1fr; gap: 4px; }
    .fr .tags :is(button, input) { min-height: 32px; text-align: left; padding: 0 8px; display: flex; justify-content: space-between; align-items: center; gap: 6px; font-size: 13px; line-height: 1.15; }
    .fr .tags [aria-pressed="true"] { background: #ffffff; color: #161616; }
    .fr .tags [aria-pressed="true"] kbd { background: #00000022; color: #161616; }
    .fr .tags kbd { padding: 3px 5px; }
    .fr .rail input.note { min-height: 38px; font-size: 16px; }
    .seg { display: flex; background: var(--up); border-radius: 7px; padding: 2px; }
    .seg.wrap { flex-wrap: wrap; }
    .fr .seg button { flex: 1 1 auto; font-size: 13px; white-space: nowrap; background: none; min-height: 30px; padding: 0 8px; color: var(--sub); }
    .fr .seg button:hover { color: var(--ink); }
    .fr .seg [aria-pressed="true"] { background: #444444; color: #ffffff; }

    /* Card */
    .cardv { height: 100%; display: grid; grid-template-columns: 158px minmax(0, 1fr) 300px; }
    .vers { overflow: auto; padding: 12px; display: grid; gap: 14px; align-content: start; grid-auto-rows: max-content; scrollbar-width: thin; scrollbar-color: #555555 transparent; }
    .fr .vers button { padding: 0; background: none; display: grid; gap: 7px; color: var(--sub); font-size: 13px; line-height: 1.25; min-height: 0; text-align: left; width: 100%; }
    .fr .vers button:hover { color: var(--ink); }
    .fr .vers [aria-pressed="true"] { color: #ffffff; }
    .mini { display: block; min-height: 60px; background: var(--up); border-radius: 2px; }
    .mini canvas { display: block; width: 100%; max-height: 320px; object-fit: contain; }
    .vers [aria-pressed="true"] .mini { box-shadow: 0 0 0 2px var(--bg), 0 0 0 4px #ffffff; }
    .vers .own { display: grid; grid-template-columns: 1fr auto; align-items: end; }
    .fr .vers .own .flat { width: auto; padding: 0 6px; min-height: 26px; }
    .fr .vers .pick-top { display: grid; gap: 6px; }
    .fr .vers .pick-top button { display: flex; align-items: center; justify-content: space-between; gap: 6px; width: 100%; min-height: 34px; padding: 0 8px 0 10px; background: var(--up); color: var(--ink); }
    .fr .vers .pick-top button:hover { background: var(--up2); }
    .fr .vers .pick-top button.go { background: var(--ink); color: #161616; }
    .fr .vers .pick-top .keep, .fr .pick-save .keep { background: #ecca66; color: #161616; padding: 7px 10px; line-height: 1.25; }
    .fr .own .star { font-size: 16px; line-height: 1; }
    .fr .own .star { background: none; }
    .fr .own .star.on { color: #ecca66; }

    /* All presets */
    .cardv.is-picking { grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr); }
    .pick { display: grid; grid-template-rows: auto auto minmax(0, 1fr) auto; gap: 10px; padding: 10px 0 10px 12px; min-height: 0; border-right: 1px solid #000000; }
    .pick-head, .pick .shuf, .pick-save { padding-right: 12px; }
    .shuf .sub { font-size: 13px; }
    .pick-save > input { flex: 1 1 200px; }
    .pick-grid { overflow: auto; display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 16px 12px; align-content: start; padding: 4px 12px 12px 4px; scrollbar-width: thin; scrollbar-color: #555555 transparent; }
    .pick-grid > p { grid-column: 1 / -1; padding: 40px 0; text-align: center; }
    .pick .own { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: end; align-content: start; }
    .fr .pick .own > button:first-child { padding: 0; background: none; display: grid; gap: 7px; color: var(--sub); font-size: 13px; line-height: 1.25; text-align: left; grid-column: 1 / -1; grid-row: 1; padding-right: 30px; }
    .fr .pick .own > button:first-child .mini { margin-right: -30px; }
    .fr .pick .own > button:first-child:hover { color: var(--ink); }
    .fr .pick .own > button:first-child:hover .mini { box-shadow: 0 0 0 2px #777777; }
    .fr .pick .own > button:first-child[aria-pressed="true"] { color: #ffffff; }
    .fr .pick .own > button:first-child[aria-pressed="true"] .mini { box-shadow: 0 0 0 2px var(--bg), 0 0 0 4px #ffffff; }
    .fr .pick .own .flat { grid-column: 2; grid-row: 1; padding: 0 6px; min-height: 24px; margin-bottom: -4px; z-index: 1; }
    .own > .mini, .own > input { grid-column: 1 / -1; }

    /* Choices shown the way they look */
    .fr .opts h3 b { color: var(--ink); font-weight: 500; margin-left: 8px; }
    .chips { display: grid; grid-template-columns: repeat(5, 1fr); gap: 6px; }
    .fr .chips button { padding: 0; min-height: 0; aspect-ratio: 1; overflow: hidden; border-radius: 6px; background: var(--up); }
    .fr .chips [aria-pressed="true"] { box-shadow: 0 0 0 2px var(--bg), 0 0 0 4px #ffffff; }
    .chips :is(canvas, img) { display: block; width: 100%; height: 100%; object-fit: cover; }
    .chips .tinted { position: relative; display: block; width: 100%; height: 100%; isolation: isolate; }
    .chips .tinted i { position: absolute; inset: 0; }
    .chips.colors { grid-template-columns: repeat(8, 1fr); margin-bottom: 6px; }
    .chips.colors i { display: grid; place-items: center; width: 100%; height: 100%; background: linear-gradient(160deg, var(--a), var(--b)); }
    .chips.colors b { width: 62%; height: 62%; border-radius: 50%; background: linear-gradient(90deg, var(--i) 50%, var(--m) 50%); }
    .fonts { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px; }
    .fr .fonts button { padding: 0 4px; min-height: 40px; overflow: hidden; white-space: nowrap; color: var(--ink); background: var(--up); line-height: 1.1; }
    .fr .fonts [aria-pressed="true"] { background: #ffffff; color: #161616; }
    .prev { container-type: size; margin: 12px; display: grid; place-items: center; }
    .sheet { position: relative; width: min(100cqw, calc(100cqh * var(--w) / var(--h))); aspect-ratio: var(--w) / var(--h); }
    .prev.is-tall { overflow: auto; place-items: start center; scrollbar-color: #555555 transparent; }
    .prev.is-tall .sheet { width: min(100cqw, 900px); }
    .sheet canvas { display: block; width: 100%; height: 100%; }
    .mid { position: relative; min-width: 0; min-height: 0; display: grid; grid-template-rows: auto minmax(0, 1fr); }
    .tools { display: flex; align-items: center; gap: 8px; padding: 10px 12px 0; min-height: 44px; }
    .tools .sub { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; }
    .tools > button, .tools > .seg { flex: none; }
    .fr .tools > button { white-space: nowrap; }
    .fr .sheet :is(.spot, .tile-box, .part-box) { position: absolute; padding: 0; min-height: 0; background: none; border-radius: 0; cursor: grab; touch-action: none; }
    .fr .sheet .spot.sel { cursor: move; }
    .fr .sheet .tile-box { cursor: move; box-shadow: inset 0 0 0 1px #ffffff66, inset 0 0 0 2px #00000044; }
    .fr .sheet .part-box { cursor: move; outline-offset: 3px; }
    .fr .sheet .part-box:hover { outline: 1px dashed #ffffff; box-shadow: 0 0 0 4px #00000044; }
    .fr .sheet .part-box.sel, .fr .sheet .tile-box.sel { outline: none; box-shadow: none; }
    .fr .sheet .tile-box:hover { box-shadow: inset 0 0 0 2px #ffffff, inset 0 0 0 3px #00000088; }
    .fr .sheet .spot.over { box-shadow: inset 0 0 0 5px #ffe14a, inset 0 0 0 7px #000000; background: #ffe14a33; }
    .handles { position: absolute; pointer-events: none; box-shadow: 0 0 0 1.5px #ffffff, 0 0 0 3px #000000aa; }
    .fr .handles .grip { position: absolute; pointer-events: auto; width: 13px; height: 13px; min-height: 0; padding: 0; margin: -6.5px; background: #ffffff; border-radius: 3px; box-shadow: 0 0 0 1.5px #000000; touch-action: none; }
    .handles .grip::after { content: ""; position: absolute; inset: -7px; }
    .fr .handles .is-nw { left: 0; top: 0; cursor: nwse-resize; }
    .fr .handles .is-ne { left: 100%; top: 0; cursor: nesw-resize; }
    .fr .handles .is-sw { left: 0; top: 100%; cursor: nesw-resize; }
    .fr .handles .is-se { left: 100%; top: 100%; cursor: nwse-resize; }
    .fr .handles .is-n { left: 50%; top: 0; cursor: ns-resize; }
    .fr .handles .is-s { left: 50%; top: 100%; cursor: ns-resize; }
    .fr .handles .is-w { left: 0; top: 50%; cursor: ew-resize; }
    .fr .handles .is-e { left: 100%; top: 50%; cursor: ew-resize; }
    .fr .handles .is-turn { left: 50%; top: -24px; border-radius: 50%; cursor: grab; }
    .guide { position: absolute; background: #ff4fa3; pointer-events: none; }
    .guide.is-x { top: 0; bottom: 0; width: 1px; }
    .guide.is-y { left: 0; right: 0; height: 1px; }
    .tier-row { position: absolute; left: 0; right: 0; pointer-events: none; }
    .tier-row.over { box-shadow: inset 0 0 0 4px #ffe14a; }
    .ghost { position: fixed; left: 0; top: 0; z-index: 30; width: 150px; margin: -42px 0 0 -75px; pointer-events: none; box-shadow: 0 6px 24px #000000aa, 0 0 0 2px #ffffff; }
    .ghost img { display: block; width: 100%; }
    .pop { position: absolute; z-index: 5; width: 272px; max-height: calc(100% - 16px); overflow: auto; padding: 12px; display: grid; gap: 9px; background: #2a2a2a; border-radius: 10px; box-shadow: 0 0 0 1px #484848, 0 12px 32px #000000aa; }
    .pop[hidden] { display: none; }
    .fr .pop textarea { min-height: 54px; resize: vertical; }
    .slide { display: grid; grid-template-columns: 84px minmax(0, 1fr) 48px; gap: 8px; align-items: center; font-size: 13px; color: var(--sub); min-height: 26px; }
    .slide input { width: 100%; margin: 0; accent-color: #ffffff; }
    .slide output { text-align: right; font-variant-numeric: tabular-nums; }
    .colr { font-size: 13px; color: var(--sub); min-height: 32px; }
    .picked { display: grid; gap: 9px; padding-bottom: 16px; border-bottom: 1px solid var(--line, #333333); }
    .fr .picked .swap { margin: 0; }
    .fr .picked .wide { width: 100%; margin-top: 6px; }
    .picked .seg + .seg { margin-top: 5px; }
    .fr .hidden-list .row { flex-wrap: wrap; }
    .fr .hidden-list button { min-height: 30px; font-size: 13px; }
    .order .off span { opacity: 0.45; text-decoration: line-through; }
    .fr .sheet .spot:hover { box-shadow: inset 0 0 0 2px #ffffff, inset 0 0 0 3px #00000088; }
    .fr .sheet .spot:active { cursor: grabbing; }
    .fr .sheet .spot.sel { box-shadow: inset 0 0 0 4px #ffffff, inset 0 0 0 6px #000000; }
    .opts { overflow: auto; padding: 12px; display: flex; flex-direction: column; gap: 18px; scrollbar-width: thin; scrollbar-color: #555555 transparent; }
    .opts > * { flex: none; }
    .fr .opts h3 { margin-bottom: 7px; }
    .opts .arr + .seg, .opts .seg + .seg { margin-top: 5px; }
    .arr { display: grid; grid-template-columns: repeat(4, 1fr); gap: 4px; }
    .fr .arr button { display: grid; gap: 7px; justify-items: center; padding: 8px 2px; font-size: 13px; line-height: 1.15; align-content: start; color: var(--sub); }
    .fr .arr [aria-pressed="true"] { color: #ffffff; }
    .arr svg { width: 30px; height: 36px; fill: currentColor; }
    .swap { display: grid; grid-template-columns: repeat(3, 1fr); grid-auto-rows: max-content; gap: 4px; max-height: 300px; overflow: auto; margin: 9px 0; padding: 2px; scrollbar-width: thin; }
    .fr .swap button { padding: 0; overflow: hidden; position: relative; min-height: 0; aspect-ratio: 4 / 3; border-radius: 4px; }
    .swap img { width: 100%; height: 100%; object-fit: cover; }
    .swap .on img { opacity: 0.35; }
    .swap .cur img { opacity: 1; }
    .swap .cur { box-shadow: 0 0 0 2px #ffffff; }
    .swap i { position: absolute; left: 3px; top: 3px; font-style: normal; font-size: 12px; background: #ffffff; color: #161616; border-radius: 3px; padding: 1px 5px; font-weight: 600; }
    .opts .toggles, .opts .fold { display: grid; gap: 4px; }
    .opts .fold { padding-top: 10px; gap: 8px; }
    .opts .fold .tog { min-height: 30px; }
    .opts summary { cursor: pointer; color: var(--sub); font-size: 14px; }
    .opts summary:hover, .opts [open] > summary { color: var(--ink); }
    .opts details + details { margin-top: -8px; }
    .opts .folder-row { display: grid; gap: 8px; }
    .order { display: flex; flex-wrap: wrap; gap: 4px; }
    .order div { background: var(--up2); border-radius: 6px; padding: 5px 10px; cursor: grab; touch-action: none; user-select: none; box-shadow: inset 0 -3px 0 var(--c); }
    .order .is-dragging { cursor: grabbing; position: relative; z-index: 2; background: #444444; }
    .finals { margin-top: auto; position: sticky; bottom: -12px; padding: 10px 0 12px; background: var(--bg); display: grid; gap: 6px; }
    .fr .finals button { min-height: 40px; }

    /* Home */
    .home { display: grid; gap: 26px; padding: 16px 20px 40px; max-width: 1500px; margin: auto; align-content: start; }
    .home .new { display: grid; grid-template-columns: minmax(0, 340px) minmax(0, 1fr) auto; gap: 22px; align-items: center; background: var(--up); border-radius: 10px; overflow: hidden; padding-right: 22px; }
    .home .open { padding: 0; border-radius: 0; background: none; min-height: 0; }
    .home .new img { width: 100%; aspect-ratio: 16 / 9; object-fit: cover; }
    .home .new > div { display: grid; gap: 7px; }
    .bar { height: 6px; border-radius: 3px; background: #444444; overflow: hidden; max-width: 360px; margin-top: 6px; }
    .bar i { display: block; height: 100%; background: #ffffff; }
    .shelf-head { display: grid; gap: 8px; }
    .fr .shelf-head .search { width: 280px; }
    .shelf { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 24px 14px; }
    .shelf article { position: relative; }
    .fr .shelf .open { display: grid; gap: 3px; width: 100%; text-align: left; align-content: start; line-height: 1.35; }
    .fr .shelf .open:hover b { text-decoration: underline; text-underline-offset: 3px; }
    .shelf b { font-weight: 600; font-size: 15px; }
    .shelf .open > span { font-size: 13px; }
    .shelf .todo { color: #ecca66; }
    .cover { display: grid; grid-template-columns: repeat(auto-fit, minmax(0, 1fr)); grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); gap: 1px; border-radius: 6px; overflow: hidden; margin-bottom: 6px; aspect-ratio: 8 / 5; background: var(--up); }
    .cover { grid-template-columns: none; }
    .cover img { width: 100%; height: 100%; min-height: 0; object-fit: cover; }
    .fr .shelf .more { position: absolute; right: 6px; top: 6px; background: #161616e6; padding: 0; width: 34px; opacity: 0; }
    .shelf article:is(:hover, :focus-within) .more { opacity: 1; }
    .shelf .pin { position: absolute; left: 6px; top: 6px; background: #ffffff; color: #161616; border-radius: 4px; padding: 2px 7px; font-size: 12px; font-weight: 600; pointer-events: none; }
    .fr .fr-screen > .card { max-width: 560px; margin: 12vh auto; padding: 24px; gap: 14px; font-size: 16px; }
    .fr .fr-screen > .card :is(.muted, .btn) { font-size: 14px; }

    /* Details of a stage */
    .details { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(420px, 100%), 1fr)); gap: 32px 44px; padding: 24px 28px 48px; max-width: 1200px; margin: auto; align-items: start; }
    .details section { display: grid; gap: 14px; }
    .details .pair { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
    .details h3 { margin-bottom: 7px !important; }
    .people { display: grid; gap: 4px; }
    .person { display: grid; grid-template-columns: 26px 38px minmax(90px, 1fr) auto auto auto auto; gap: 8px; align-items: center; }
    .person kbd { background: var(--c) !important; color: #161616 !important; padding: 7px 0 !important; text-align: center; }
    .person :is(img, .noimg) { width: 38px; height: 38px; object-fit: cover; border-radius: 5px; background: #0e0e0e; }
    .fr .person button { padding: 0 8px; }
    .person .sub { font-size: 13px; white-space: nowrap; }
    .details > section > .go { justify-self: start; }

    /* Toast, menu and dialogs */
    .drawer.fr .toast-banner { position: fixed; left: 50%; top: 56px; bottom: auto; transform: none; translate: -50% 0; background: #ffffff; color: #161616; border: 0; border-radius: 7px; padding: 8px 14px; font: 600 14px/1.35 var(--k-text); opacity: 0; pointer-events: none; transition: opacity 0.12s; max-width: min(90vw, 620px); z-index: 60; box-shadow: 0 6px 20px #00000066; }
    .drawer.fr .toast-banner.show { opacity: 1; }
    .drawer.fr .toast-banner.toast-err { background: #ffb8ad; }
    .drawer.fr .toast-banner.toast-warn { background: #f5dd92; }
    .fr-menu { position: fixed; background: #262626; border: 1px solid #444444; border-radius: 9px; padding: 5px; display: grid; min-width: 210px; box-shadow: 0 10px 30px #000000aa; z-index: 50; }
    .fr-menu p { padding: 6px 12px; }
    .fr .fr-menu button { background: none; display: flex; justify-content: space-between; align-items: center; text-align: left; gap: 20px; }
    .fr .fr-menu button:hover { background: #3a3a3a; }
    .fr .fr-menu kbd { background: var(--c, #3a3a3a); color: var(--k, #f0f0f0); }
    .fr-dialog { background: #212121; color: var(--ink); border: 1px solid #444444; border-radius: 12px; padding: 22px; width: min(900px, 92vw); max-height: 88vh; font: 500 14px/1.4 var(--k-text); }
    .fr-dialog::backdrop { background: #000000aa; }
    .fr-ask { width: min(420px, 92vw); }
    .fr-ask p { margin: 10px 0 18px !important; }
    .fr-helpgrid { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 18px 32px; margin: 18px 0; }
    .fr-dialog dl { display: grid; grid-template-columns: 118px 1fr; gap: 6px 12px; margin: 9px 0 0; }
    .fr-dialog dd { margin: 0; }
    .fr-dialog dt { color: var(--sub); }
    .fr-find { padding: 8px; margin-top: 14vh; width: min(520px, 92vw); }
    .drawer.fr .fr-find input.fr-findbox { min-height: 44px; font-size: 17px; background: none; border: 0; outline: none; }
    .fr-found { display: grid; max-height: 46vh; overflow: auto; border-top: 1px solid #444444; padding-top: 6px; scrollbar-width: thin; }
    .fr .fr-found button { background: none; display: flex; justify-content: space-between; align-items: center; text-align: left; min-height: 38px; flex: none; }
    .fr .fr-found button.on { background: #3a3a3a; }
    .fr-found p { padding: 12px; }

    /* The pages that share the script's panel */
    .drawer.fr .body.fr-page { font: 500 14px/1.45 var(--k-text); padding: 20px; gap: 16px; scrollbar-color: #555555 transparent; }
    .drawer.fr .fr-page :is(.btn, .btn.sm, .cmp-chip, .tag-pill) { min-height: 34px; padding: 0 12px; font: 500 14px/1.2 var(--k-text); display: inline-flex; align-items: center; border-radius: 7px; }
    .drawer.fr .fr-page :is(.btn.active, .cmp-chip.active) { background: #ffffff; color: #161616; }
    .drawer.fr .fr-page :is(input[type="text"], input[type="number"], select) { min-height: 36px; font: 500 14px/1.2 var(--k-text); border-color: transparent; border-radius: 7px; padding: 0 10px; }
    .drawer.fr .fr-page :is(.muted, label.field, .library-item, .stat-head, .stat-num, .cmp-info, .cmp-hdr, .best-tile, .tier-pill, .delta-pill) { font-size: 13px; font-family: var(--k-text); }
    .drawer.fr .fr-page .kpi-lbl { font-size: 13px; text-transform: none; letter-spacing: 0; font-weight: 500; }
    .drawer.fr .fr-page .kpi-val { font-size: 24px; font-weight: 600; }
    .drawer.fr .fr-page :is(.card, .kpi-card, .member-card) { border: 0; padding: 16px; gap: 12px; border-radius: 10px; }
    .drawer.fr .fr-page .card > strong { font-size: 16px; font-weight: 600; }
    .drawer.fr .cap { margin: -20px; }
    /* Messages show at the top instead */
    .drawer.fr .status-log { display: none; }
    .drawer.fr .kfr-details { padding: 12px 14px; font-size: 14px; border: 0; }
    .drawer.fr .kfr-details :is(.btn, summary, .muted, label) { font-size: 14px; }

    @media (max-width: 1100px) {
      .fr-head .fr-what { display: none; }
      .fr-tools { flex: none; }
      .fr-steps { flex: 1; justify-content: center; }
      .fr-head.is-pages .fr-steps { justify-content: flex-start; overflow-x: auto; scrollbar-width: none; }
      .sort { grid-template-columns: minmax(0, 1fr) 160px; }
      .rate { grid-template-columns: minmax(0, 1fr) 260px; }
      .cardv { grid-template-columns: 100px minmax(0, 1fr) 260px; }
      .vers { padding: 8px; }
    }
    @media (max-width: 700px) {
      .tools { overflow-x: auto; scrollbar-width: none; }
      .tools .sub { display: none; }
      .fr-head { flex-wrap: wrap; height: auto; padding: 4px 6px; gap: 2px; }
      .fr-head .fr-steps { order: 3; flex: 1 0 100%; }
      .fr-head .fr-steps button { flex: 1 0 auto; padding: 0 8px; min-height: 44px; }
      .fr-tools { flex: 1; }
      .fr-keys, .fr button:not(.who) > kbd { display: none; }
      .drawer.fr .toast-banner { top: auto; bottom: 20px; }
      .sort, .rate, .cardv { display: flex; flex-direction: column; height: auto; }
      .shot { height: auto; aspect-ratio: 16 / 9; flex: none; }
      .shot:has(.finish) { aspect-ratio: auto; min-height: 70vw; }
      .views { height: auto; }
      .dock { flex-flow: row wrap; order: 3; }
      .dock .who, .dock .who.small { flex: 1 0 45%; min-height: 52px; }
      .dock hr { display: none; }
      .strip { flex: none; width: 100%; }
      .gbox { height: 62vh; }
      .rail { order: 3; }
      .prev { height: 118vw; flex: none; margin: 8px; width: calc(100% - 16px); }
      .vers { display: flex; order: 2; overflow-x: auto; }
      .vers > * { flex: 0 0 96px !important; }
      .cardv.is-picking .pick { order: 2; border: 0; padding: 8px; display: flex; flex-direction: column; }
      .pick .seg { overflow-x: auto; max-width: 100%; }
      .pick-grid { grid-template-columns: repeat(auto-fill, minmax(104px, 1fr)); overflow: visible; }
      .chips { grid-template-columns: repeat(8, 1fr); }
      .opts { order: 3; }
      .home { padding: 12px 12px 32px; }
      .home .new { grid-template-columns: 1fr; padding: 0 0 16px; gap: 14px; }
      .home .new > :is(div, .go) { margin: 0 16px; }
      .shelf { grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); }
      .shelf .more { opacity: 1 !important; }
      .details { padding: 16px 12px 40px; }
      .person { grid-template-columns: 26px 38px minmax(80px, 1fr) auto auto; }
      .person .sub { display: none; }
      .fr.is-full .shot { height: 100vh; aspect-ratio: auto; }
    }
    @media (prefers-reduced-motion: reduce) {
      .fr * { animation: none !important; transition: none !important; }
    }
  `;
  shadow.appendChild(styleEl);

  const pillBtn = el('button', 'pill', 'Fits');
  pillBtn.type = 'button';
  pillBtn.title = 'Open K-Pop Fit Rater (Alt+Shift+F)';
  shadow.appendChild(pillBtn);

  const drawer = el('div', 'drawer hidden');
  shadow.appendChild(drawer);

  const topBar = el('div', 'top-bar');
  const brand = el('div', 'brand', 'K-Pop Fit Rater');
  brand.appendChild(el('span', 'version', `v${SCRIPT_VERSION}`));
  const topActions = el('div', 'row');
  const undoBtn = el('button', 'btn sm', 'Undo');
  undoBtn.type = 'button';
  undoBtn.disabled = true;
  undoBtn.title = 'Nothing to undo';
  const wideBtn = el('button', 'btn sm popout-size-btn', 'Wide');
  wideBtn.type = 'button';
  wideBtn.title = 'Resize pop-out window to comfortable wide view (1360×940)';
  const maxBtn = el('button', 'btn sm popout-size-btn', 'Max');
  maxBtn.type = 'button';
  maxBtn.title = 'Expand pop-out window to fill this monitor';
  const popoutBtn = el('button', 'btn sm popout-btn', '↗ Pop Out');
  popoutBtn.type = 'button';
  popoutBtn.title = 'Pop out K-Pop Fit Rater into a separate window';
  const closeBtn = el('button', 'btn sm', 'Hide');
  closeBtn.type = 'button';
  topActions.appendChild(undoBtn);
  topActions.appendChild(wideBtn);
  topActions.appendChild(maxBtn);
  topActions.appendChild(popoutBtn);
  topActions.appendChild(closeBtn);
  topBar.appendChild(brand);
  topBar.appendChild(topActions);
  drawer.appendChild(topBar);

  const tabBar = el('div', 'tabs');
  const tabDefs = [['session', 'Session'], ['unsent', 'To send'], ['members', 'Members'], ['settings', 'Settings']];
  const tabButtons = {};
  for (const [id, label] of tabDefs) {
    const b = el('button', 'tab-btn', label);
    b.type = 'button';
    b.addEventListener('click', () => {
      activeTab = id;
      renderActiveTab();
    });
    tabButtons[id] = b;
    tabBar.appendChild(b);
  }
  drawer.appendChild(tabBar);

  const banner = el('div', 'banner hidden');
  const bannerText = el('span', '');
  const bannerReloadBtn = el('button', 'btn sm', 'Reload');
  bannerReloadBtn.type = 'button';
  const bannerOverwriteBtn = el('button', 'btn sm danger', 'Force Save');
  bannerOverwriteBtn.type = 'button';
  const bannerBtns = el('div', 'row');
  bannerBtns.appendChild(bannerReloadBtn);
  bannerBtns.appendChild(bannerOverwriteBtn);
  banner.appendChild(bannerText);
  banner.appendChild(bannerBtns);
  drawer.appendChild(banner);

  const pageBar = el('div', 'banner page-bar hidden');
  const pageBarText = el('span', '');
  const pageBarBtn = el('button', 'btn sm primary', '');
  pageBarBtn.type = 'button';
  pageBar.appendChild(pageBarText);
  pageBar.appendChild(pageBarBtn);
  drawer.appendChild(pageBar);

  const bodyEl = el('div', 'body');
  drawer.appendChild(bodyEl);

  const statusLogEl = el('div', 'status-log');
  drawer.appendChild(statusLogEl);

  document.documentElement.appendChild(host);

  let drawerToastEl = null;
  let drawerToastTimer = null;
  function showDrawerToast(message, level) {
    if (!drawerOpen || !drawer) return;
    if (!drawerToastEl) {
      drawerToastEl = el('div', 'toast-banner');
      drawer.appendChild(drawerToastEl);
    }
    drawerToastEl.textContent = message;
    drawerToastEl.className = `toast-banner toast-${level || 'info'} show`;
    if (drawerToastTimer !== null) cancelTimer(drawerToastTimer);
    drawerToastTimer = trackTimeout(() => {
      if (drawerToastEl) drawerToastEl.classList.remove('show');
      drawerToastTimer = null;
    }, IN_APP && (level === 'err' || level === 'warn') ? 7000 : 2400);
  }

  function logStatus(message, level) {
    if (!IN_APP && settings.logLevel === 'problems' && level !== 'warn' && level !== 'err') return;
    const line = el('div', `log-${level || 'info'}`, `[${new Date().toLocaleTimeString()}] ${message}`);
    statusLogEl.prepend(line);
    while (statusLogEl.childElementCount > 40) statusLogEl.lastElementChild.remove();
    if (level === 'ok' || level === 'warn' || level === 'err') showDrawerToast(message, level);
  }

  function renderPageBar() {
    if (IN_APP) {
      renderArrivalBar();
      return;
    }
    const show = Boolean(session && pageVideoId && pageVideoId !== videoOf(session.videoId));
    pageBar.classList.toggle('hidden', !show);
    if (!show) return;
    const meta = readLiveVideoMeta(pageVideoId);
    pageBarText.textContent = `Now playing: ${(meta && meta.title) || 'another video'}`;
    pageBarText.title = (meta && meta.title) || '';
    pageBarBtn.textContent = pageHasSaved ? 'Open saved session' : 'Start new session';
  }

  // Rebuilding a tab empties it, so put the scroll position back afterwards. Some content
  // (photos) arrives a moment later, so hold the position until it settles or the
  // person scrolls.
  const SCROLL_HOLD_MS = 1000;
  let scrollTarget = null;
  let scrollHoldTimer = null;

  function releaseScroll() {
    scrollTarget = null;
    if (scrollHoldTimer !== null) {
      cancelTimer(scrollHoldTimer);
      scrollHoldTimer = null;
    }
  }

  function holdScroll(top) {
    releaseScroll();
    scrollTarget = top;
    bodyEl.scrollTop = top;
    scrollHoldTimer = trackTimeout(releaseScroll, SCROLL_HOLD_MS);
  }

  function rememberScroll() {
    if (renderedView) scrollByView.set(renderedView, scrollTarget === null ? bodyEl.scrollTop : scrollTarget);
    releaseScroll();
  }

  // Call before the panel is hidden or moved, because the browser resets its scroll position
  function parkScroll() {
    rememberScroll();
    renderedView = '';
  }

  const scrollObserver = new MutationObserver(() => {
    if (scrollTarget !== null) bodyEl.scrollTop = scrollTarget;
  });
  scrollObserver.observe(bodyEl, { childList: true, subtree: true });
  cleanupCallbacks.push(() => scrollObserver.disconnect());
  for (const type of ['wheel', 'pointerdown', 'touchstart', 'keydown']) {
    bodyEl.addEventListener(type, releaseScroll, { passive: true, capture: true });
  }

  function renderStatusBanner() {
    if (conflictWarning) {
      banner.classList.remove('hidden');
      bannerText.textContent = conflictWarning;
    } else {
      banner.classList.add('hidden');
    }
  }

  let pillRafId = 0;
  let observedPlayer = null;
  let playerAttrObserver = null;
  let playerHoverCleanups = [];

  function detachPlayerObservers() {
    if (playerAttrObserver) {
      playerAttrObserver.disconnect();
      playerAttrObserver = null;
    }
    while (playerHoverCleanups.length > 0) {
      const fn = playerHoverCleanups.pop();
      try { fn(); } catch (_) { /* ignore */ }
    }
    observedPlayer = null;
  }

  function attachPlayerObservers(player) {
    if (player === observedPlayer) return;
    detachPlayerObservers();
    if (!player) return;
    observedPlayer = player;
    if (typeof MutationObserver === 'function') {
      playerAttrObserver = new MutationObserver(schedulePillPosition);
      playerAttrObserver.observe(player, { attributes: true, attributeFilter: ['class'] });
    }
    const onEnter = () => schedulePillPosition();
    const onLeave = () => schedulePillPosition();
    player.addEventListener('pointerenter', onEnter, { passive: true });
    player.addEventListener('pointerleave', onLeave, { passive: true });
    playerHoverCleanups.push(() => {
      player.removeEventListener('pointerenter', onEnter);
      player.removeEventListener('pointerleave', onLeave);
    });
  }

  function updatePillPosition() {
    pillRafId = 0;
    if (drawerOpen || document.fullscreenElement) return;
    const gatkamHud = document.getElementById('gatkam-top-hud');
    const player = document.getElementById('movie_player');
    attachPlayerObservers(player);

    if (gatkamHud) {
      const gRect = gatkamHud.getBoundingClientRect();
      if (gRect.width > 0 && gRect.height > 0 && gRect.bottom > 0 && gRect.top < window.innerHeight) {
        const pillW = pillBtn.offsetWidth || 44;
        const targetLeft = Math.round(gRect.right + 8);
        const clampedLeft = Math.max(4, Math.min(targetLeft, window.innerWidth - pillW - 4));
        pillBtn.style.top = `${Math.max(4, Math.round(gRect.top))}px`;
        pillBtn.style.left = `${clampedLeft}px`;
        pillBtn.style.right = 'auto';
        pillBtn.style.bottom = 'auto';
      } else {
        pillBtn.style.top = '12px';
        pillBtn.style.right = '16px';
        pillBtn.style.left = 'auto';
        pillBtn.style.bottom = 'auto';
      }
    } else if (player) {
      const pRect = player.getBoundingClientRect();
      if (pRect.width > 0 && pRect.height > 0 && pRect.bottom > 48 && pRect.top < window.innerHeight) {
        pillBtn.style.top = `${Math.max(4, Math.round(pRect.top + 12))}px`;
        pillBtn.style.right = `${Math.max(12, Math.round(window.innerWidth - pRect.right + 12))}px`;
        pillBtn.style.left = 'auto';
        pillBtn.style.bottom = 'auto';
      } else {
        pillBtn.style.top = '12px';
        pillBtn.style.right = '16px';
        pillBtn.style.left = 'auto';
        pillBtn.style.bottom = 'auto';
      }
    } else {
      pillBtn.style.top = '12px';
      pillBtn.style.right = '16px';
      pillBtn.style.left = 'auto';
      pillBtn.style.bottom = 'auto';
    }

    const isAutohide = Boolean(player && player.classList.contains('ytp-autohide') && !player.matches(':hover'));
    pillBtn.classList.toggle('is-idle', isAutohide);
  }

  function schedulePillPosition() {
    if (pillRafId) return;
    pillRafId = requestAnimationFrame(updatePillPosition);
  }

  cleanupCallbacks.push(() => {
    if (pillRafId) {
      cancelAnimationFrame(pillRafId);
      pillRafId = 0;
    }
    detachPlayerObservers();
  });

  let popoutWindow = null;
  let popoutSyncTimer = null;
  let popoutDocking = false;

  function isPopoutOpen() {
    try {
      return Boolean(popoutWindow && !popoutWindow.closed);
    } catch (_) {
      return false;
    }
  }

  function updatePopoutBtnLabel() {
    const popped = isPopoutOpen();
    popoutBtn.textContent = popped ? '↙ Dock' : '↗ Pop Out';
    popoutBtn.title = popped
      ? 'Dock K-Pop Fit Rater back onto the YouTube page'
      : 'Pop out K-Pop Fit Rater into a separate window';
    wideBtn.style.display = popped ? '' : 'none';
    maxBtn.style.display = popped ? '' : 'none';
  }

  function resizePopoutTo(mode) {
    if (!isPopoutOpen()) return;
    try {
      const sc = popoutWindow.screen || youtubeScreen();
      const sx = sc.availLeft || 0;
      const sy = sc.availTop || 0;
      const sw = sc.availWidth || 1280;
      const sh = sc.availHeight || 800;
      const w = mode === 'max' ? sw : Math.max(360, Math.min(1360, sw - 40));
      const h = mode === 'max' ? sh : Math.max(360, Math.min(940, sh - 80));
      const x = mode === 'max' ? sx : Math.round(sx + Math.max(0, (sw - w) / 2));
      const y = mode === 'max' ? sy : Math.round(sy + Math.max(0, (sh - h) / 2));
      popoutWindow.resizeTo(w, h);
      popoutWindow.moveTo(x, y);
      trackTimeout(savePopoutPlace, 250);
    } catch (_) {
      logStatus('Could not resize pop-out window (browser blocked it).', 'warn');
    }
  }

  // Merges into the stored settings, so another tab's changes aren't undone
  function patchSettings(patch) {
    Object.assign(settings, patch);
    RosterStore.saveSettings({ ...RosterStore.getSettings(), ...patch });
  }

  // The position the window settled in after opening. Only later changes are the person's.
  let popoutBaseline = null;
  let popoutBeforeUnload = null;

  function readPopoutPlace() {
    const { screenX: x, screenY: y, innerWidth: w, innerHeight: h } = popoutWindow;
    return { x, y, w, h };
  }

  function savePopoutPlace() {
    if (!isPopoutOpen() || !popoutBaseline) return;
    try {
      const now = readPopoutPlace();
      // Windows reports a far-off position while a window is minimized
      if (popoutWindow.document.hidden || now.x < -20000 || now.w < 320 || now.h < 320) return;
      const moved = now.x !== popoutBaseline.x || now.y !== popoutBaseline.y;
      const resized = now.w !== popoutBaseline.w || now.h !== popoutBaseline.h;
      if (!moved && !resized) return;
      const old = settings.popoutPlace || {};
      patchSettings({ popoutPlace: moved ? now : { ...old, w: now.w, h: now.h } });
      popoutBaseline = now;
    } catch (_) {
      // Ignore cross-window errors during teardown
    }
  }

  function youtubeScreen() {
    const sc = window.screen;
    return { x: sc.availLeft || 0, y: sc.availTop || 0, w: sc.availWidth, h: sc.availHeight };
  }

  // Browsers may ignore the requested position, so check it and try once more
  function settlePopout(win, target) {
    const isOff = () => Math.abs(win.screenX - target.x) > 60 || Math.abs(win.screenY - target.y) > 60;
    const finish = () => {
      if (win !== popoutWindow || !isPopoutOpen()) return;
      popoutBaseline = readPopoutPlace();
      const at = win.screenX + win.outerWidth / 2;
      const want = target.x + target.w / 2;
      const sc = youtubeScreen();
      const onYoutube = (x) => x >= sc.x && x < sc.x + sc.w;
      if (isOff() && onYoutube(at) !== onYoutube(want)) {
        logStatus('Your browser put the window on a different monitor. Settings > Window can allow the right one.', 'warn');
      }
    };
    trackTimeout(() => {
      if (win !== popoutWindow || !isPopoutOpen()) return;
      if (!isOff()) {
        finish();
        return;
      }
      try { win.moveTo(target.x, target.y); } catch (_) { /* ignore */ }
      trackTimeout(finish, 400);
    }, 400);
  }

  function dockBack(opts) {
    if (popoutDocking) return;
    popoutDocking = true;
    const hideDrawer = Boolean(opts && opts.hideDrawer);
    parkScroll();
    try {
      if (popoutSyncTimer) {
        cancelTimer(popoutSyncTimer);
        popoutSyncTimer = null;
      }
      const win = popoutWindow;
      if (win && !win.closed) savePopoutPlace();
      popoutWindow = null;
      popoutBaseline = null;
      if (win) {
        try { win.removeEventListener('keydown', handleGlobalKeydown, true); } catch (_) { /* ignore */ }
        if (popoutBeforeUnload) {
          try { win.removeEventListener('beforeunload', popoutBeforeUnload); } catch (_) { /* ignore */ }
          popoutBeforeUnload = null;
        }
        try { if (!win.closed) win.close(); } catch (_) { /* ignore */ }
      }
      drawer.classList.remove('in-popout');
      try {
        document.adoptNode(drawer);
      } catch (_) { /* ignore */ }
      if (drawer.parentNode !== shadow) shadow.appendChild(drawer);
      updatePopoutBtnLabel();
      if (hideDrawer) {
        if (activeHotkeyRecord) activeHotkeyRecord();
        drawerOpen = false;
        drawer.classList.add('hidden');
        pillBtn.style.display = '';
        schedulePillPosition();
      } else {
        drawerOpen = true;
        drawer.classList.remove('hidden');
        pillBtn.style.display = 'none';
        renderActiveTab();
      }
    } finally {
      popoutDocking = false;
    }
  }

  function openPopout() {
    if (isPopoutOpen()) {
      try { popoutWindow.focus(); } catch (_) { /* ignore */ }
      return true;
    }
    const page = {
      x: typeof window.screenLeft === 'number' ? window.screenLeft : 0,
      w: window.outerWidth || 1200,
    };
    settings.popoutPlace = RosterStore.getSettings().popoutPlace; // Another tab may have moved it
    const target = popoutRect(settings.popoutPosition, settings.popoutPlace, page, youtubeScreen());

    let win = null;
    try {
      win = window.open(
        '',
        'kfr_popout_window',
        `width=${target.w},height=${target.h},left=${target.x},top=${target.y},menubar=no,toolbar=no,location=no,status=no,resizable=yes,scrollbars=yes`
      );
    } catch (_) {
      win = null;
    }
    if (!win || !win.document) {
      logStatus('Pop-out blocked by browser. Allow pop-ups for youtube.com and retry.', 'warn');
      return false;
    }
    popoutWindow = win;
    popoutBaseline = null;
    patchSettings({ poppedOut: true });
    settlePopout(win, target);
    const pDoc = win.document;
    pDoc.title = 'K-Pop Fit Rater';
    if (!pDoc.head) pDoc.documentElement.appendChild(pDoc.createElement('head'));
    if (!pDoc.body) pDoc.documentElement.appendChild(pDoc.createElement('body'));

    const existingStyle = pDoc.getElementById('kfr-popout-style');
    if (existingStyle) existingStyle.remove();
    const pStyle = pDoc.createElement('style');
    pStyle.id = 'kfr-popout-style';
    pStyle.textContent = `
      html, body {
        margin: 0;
        padding: 0;
        background: #141419;
        color: #f4f4f5;
        font-family: ${FONT_STACK};
        font-size: 12px;
        line-height: 1.4;
        height: 100vh;
        overflow: hidden;
      }
      ${styleEl.textContent}
    `;
    pDoc.head.appendChild(pStyle);

    parkScroll();
    drawer.classList.remove('hidden');
    drawer.classList.add('in-popout');
    try {
      pDoc.adoptNode(drawer);
    } catch (_) { /* ignore */ }
    pDoc.body.appendChild(drawer);
    applyLook();

    drawerOpen = true;
    pillBtn.style.display = 'none';
    updatePopoutBtnLabel();
    renderActiveTab();

    try {
      win.addEventListener('keydown', handleGlobalKeydown, true);
      popoutBeforeUnload = () => {
        savePopoutPlace();
        dockBack({ hideDrawer: true });
      };
      win.addEventListener('beforeunload', popoutBeforeUnload);
    } catch (_) { /* ignore */ }

    if (popoutSyncTimer) cancelTimer(popoutSyncTimer);
    popoutSyncTimer = trackInterval(() => {
      if (!isPopoutOpen()) dockBack({ hideDrawer: true });
      else savePopoutPlace();
    }, 1500);
    logStatus('Popped out to separate window.', 'info');
    return true;
  }

  cleanupCallbacks.push(() => {
    if (isPopoutOpen()) dockBack({ hideDrawer: true });
    else if (popoutSyncTimer) {
      cancelTimer(popoutSyncTimer);
      popoutSyncTimer = null;
    }
  });

  function toggleDrawer(force) {
    if (IN_APP) return; // The app is always open
    const next = typeof force === 'boolean' ? force : !drawerOpen;
    if (isPopoutOpen()) {
      if (next) {
        try { popoutWindow.focus(); } catch (_) { /* ignore */ }
      } else {
        dockBack({ hideDrawer: true });
      }
      return;
    }
    const asWindow = settings.openAs === 'window' || (settings.openAs === 'last' && settings.poppedOut);
    const mayOpen = !navigator.userActivation || navigator.userActivation.isActive;
    if (next && !drawerOpen && asWindow && mayOpen && openPopout()) return;
    if (!next && drawerOpen) {
      if (activeHotkeyRecord) activeHotkeyRecord();
      parkScroll();
    }
    drawerOpen = next;
    drawer.classList.toggle('hidden', !drawerOpen);
    pillBtn.style.display = drawerOpen ? 'none' : '';
    if (drawerOpen) renderActiveTab();
    else schedulePillPosition();
  }

  // 'classic', 'lookbook', 'photocard' or 'musicshow', without the dark part
  function panelLookName() {
    return String(settings.panelLook).split('-')[0];
  }

  function applyLook() {
    if (IN_APP) {
      drawer.classList.add('look');
      return;
    }
    const look = panelLookName();
    for (const name of LOOK_LAYOUTS) drawer.classList.toggle(`look-${name}`, name === look);
    drawer.classList.toggle('look', look !== 'classic');
    drawer.classList.toggle('look-dark', settings.panelLook.endsWith('-dark'));
    if (look !== 'classic') {
      loadLookFonts(window);
      if (isPopoutOpen()) loadLookFonts(popoutWindow);
    }
    drawer.style.setProperty('--kfr-width', `${settings.panelWidth}px`);
    drawer.style.setProperty('--kfr-zoom', String(settings.textSize));
  }

  // Two groups of cards: stacked in the panel, side by side in a wide separate window
  function addSplit(variant) {
    const split = el('div', `split ${variant || ''}`);
    const cols = [el('div', 'split-col'), el('div', 'split-col')];
    split.append(...cols);
    bodyEl.appendChild(split);
    return cols;
  }

  let renderToken = 0;

  // --- Tab: Session ---
  function renderSessionTab(token) {
    if (!session) {
      const c = el('div', 'card');
      if (pageVideoId) {
        const meta = readLiveVideoMeta(pageVideoId);
        c.appendChild(el('strong', '', 'No session for this video yet'));
        if (meta && meta.title) c.appendChild(el('div', 'muted', meta.title));
        const startBtn = el('button', 'btn primary', 'Start new session');
        startBtn.type = 'button';
        startBtn.addEventListener('click', () => loadVideoSession(currentPageVideoId(), { create: true, latest: true }));
        c.append(startBtn, stageButton('btn', 'Start and capture the whole stage'));
        bodyEl.appendChild(c);
        return;
      }
      c.appendChild(el('strong', '', 'No Active Video'));
      c.appendChild(el('div', 'muted', 'Navigate to a YouTube watch (/watch?v=...) or live (/live/...) page to start capturing outfits.'));
      bodyEl.appendChild(c);
      return;
    }

    const [sideCol, mainCol] = addSplit('session-split');
    sideCol.classList.add('sticky');
    if (pendingBurst()) sideCol.appendChild(renderBurstCard(pendingBurst()));

    // Session metadata card
    const metaCard = el('div', 'card');
    const metaTop = el('div', 'row-between');
    metaTop.appendChild(el('strong', '', `Session · ${videoOf(session.videoId)}`));
    metaCard.appendChild(metaTop);

    const outfitRow = el('div', 'row outfit-row');
    if (videoOutfits.length > 1) {
      for (const id of videoOutfits) {
        const active = id === session.videoId;
        const b = el('button', `btn sm ${active ? 'active' : ''}`, outfitTabLabel(id));
        b.type = 'button';
        if (active) b.setAttribute('aria-current', 'true');
        else b.addEventListener('click', () => loadVideoSession(id));
        outfitRow.appendChild(b);
      }
    }
    const renameOutfitBtn = el('button', 'btn sm', 'Rename outfit');
    renameOutfitBtn.type = 'button';
    renameOutfitBtn.title = 'Give this outfit a short label like Intro, Black fit, or Encore';
    renameOutfitBtn.addEventListener('click', () => {
      if (outfitRow.querySelector('.outfit-rename-inp')) return;
      const inp = document.createElement('input');
      inp.type = 'text';
      inp.className = 'outfit-rename-inp';
      inp.maxLength = 24;
      inp.placeholder = `Outfit ${outfitNumber(session.videoId)}`;
      inp.value = (session.meta && session.meta.outfitName) || '';
      inp.style.maxWidth = '140px';
      const saveBtn = el('button', 'btn sm primary', 'Save');
      saveBtn.type = 'button';
      const cancelBtn = el('button', 'btn sm', 'Cancel');
      cancelBtn.type = 'button';
      const commit = () => {
        pushUndo('rename outfit', session);
        session.meta.outfitName = inp.value.trim().slice(0, 24);
        scheduleSave();
        renderActiveTab();
      };
      inp.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); commit(); }
        else if (e.key === 'Escape') { e.preventDefault(); renderActiveTab(); }
      });
      saveBtn.addEventListener('click', commit);
      cancelBtn.addEventListener('click', () => renderActiveTab());
      renameOutfitBtn.style.display = 'none';
      outfitRow.append(inp, saveBtn, cancelBtn);
      inp.focus();
      inp.select();
    });
    const addOutfitBtn = el('button', 'btn sm', '+ New outfit');
    addOutfitBtn.type = 'button';
    addOutfitBtn.title = 'Capture another outfit from this video, with its own photos';
    addOutfitBtn.addEventListener('click', addOutfit);
    if (videoOutfits.length > 1 || (session.meta && session.meta.outfitName)) outfitRow.appendChild(renameOutfitBtn);
    outfitRow.appendChild(addOutfitBtn);
    metaCard.appendChild(outfitRow);

    const makeMetaLabel = (labelText, key) => {
      const lbl = el('label', 'field', '');
      const topRow = el('div', 'row-between');
      topRow.appendChild(el('span', '', labelText));
      const badge = el('span', 'muted', '');
      badge.style.fontSize = '10px';
      badge.style.opacity = '0.85';
      const setBadge = (state) => {
        if (state === 'high' || state === 'medium' || state === 'manual' || state === 'upload') {
          badge.textContent = { medium: 'med', upload: 'upload date' }[state] || state;
          badge.style.color = state === 'high' ? 'var(--k-ok, #86efac)' : state === 'medium' || state === 'upload' ? 'var(--k-warn, #fde68a)' : 'var(--k-sub, #a1a1aa)';
          badge.style.display = '';
        } else {
          badge.textContent = '';
          badge.style.display = 'none';
        }
      };
      const isManual = Array.isArray(session.meta.manualFields) && session.meta.manualFields.includes(key);
      setBadge(isManual ? 'manual' : detectedConfidence[key]);
      topRow.appendChild(badge);
      lbl.appendChild(topRow);
      lbl.__kfrSetBadge = setBadge;
      return lbl;
    };

    const groupField = makeMetaLabel('Group', 'groupId');
    const groupSelect = document.createElement('select');
    const groupPromptSlot = el('div', '');
    groupSelect.appendChild(new Option('(Unassigned)', ''));
    for (const r of rosters) {
      groupSelect.appendChild(new Option(r.name, r.id));
    }
    groupSelect.value = session.groupId || '';
    groupSelect.addEventListener('change', () => {
      const nextId = groupSelect.value;
      if (nextId === session.groupId) {
        clearChildren(groupPromptSlot);
        return;
      }
      const roster = getRosterById(nextId);
      const hasData = session.order.some((id) => session.members[id] && (session.members[id].frameId || session.members[id].score !== null));

      if (hasData) {
        clearChildren(groupPromptSlot);
        const promptRow = el('div', 'row');
        promptRow.style.paddingTop = '4px';
        promptRow.appendChild(el('span', 'muted', 'Keep the photos already here?'));
        const keepBtn = el('button', 'btn sm primary', 'Keep');
        keepBtn.type = 'button';
        const clearBtn = el('button', 'btn sm danger', 'Replace');
        clearBtn.type = 'button';
        const cancelBtn = el('button', 'btn sm', 'Cancel');
        cancelBtn.type = 'button';
        keepBtn.addEventListener('click', () => {
          pushUndo('change group', session);
          session.groupId = nextId;
          delete detectedConfidence.groupId;
          if (!session.meta.manualFields.includes('groupId')) session.meta.manualFields.push('groupId');
          scheduleSave();
          renderActiveTab();
        });
        clearBtn.addEventListener('click', () => {
          pushUndo('replace group', session);
          session.groupId = nextId;
          delete detectedConfidence.groupId;
          if (!session.meta.manualFields.includes('groupId')) session.meta.manualFields.push('groupId');
          session.order = [];
          session.members = {};
          if (roster && settings.startWithRoster) {
            for (const rm of roster.members.slice(0, MAX_MEMBERS)) {
              const mid = genId('m');
              session.order.push(mid);
              session.members[mid] = { name: rm.name, frameId: '', crop: { fx: 0.5, fy: 0.35, zoom: 1 }, score: null, note: '', tags: [] };
            }
          }
          scheduleSave();
          renderActiveTab();
        });
        cancelBtn.addEventListener('click', () => {
          groupSelect.value = session.groupId || '';
          clearChildren(groupPromptSlot);
        });
        promptRow.appendChild(keepBtn);
        promptRow.appendChild(clearBtn);
        promptRow.appendChild(cancelBtn);
        groupPromptSlot.appendChild(promptRow);
        return;
      }

      pushUndo('change group', session);
      session.groupId = nextId;
      delete detectedConfidence.groupId;
      if (!session.meta.manualFields.includes('groupId')) session.meta.manualFields.push('groupId');
      if (roster && session.order.length === 0 && settings.startWithRoster) {
        for (const rm of roster.members.slice(0, MAX_MEMBERS)) {
          const mid = genId('m');
          session.order.push(mid);
          session.members[mid] = { name: rm.name, frameId: '', crop: { fx: 0.5, fy: 0.35, zoom: 1 }, score: null, note: '', tags: [] };
        }
      }
      scheduleSave();
      renderActiveTab();
    });
    groupField.appendChild(groupSelect);
    metaCard.appendChild(groupField);
    metaCard.appendChild(groupPromptSlot);

    const gridMeta = el('div', 'grid-meta-3');
    const makeMetaInput = (label, key, placeholder) => {
      const lbl = makeMetaLabel(label, key);
      const inp = document.createElement('input');
      inp.type = 'text';
      inp.value = session.meta[key] || '';
      inp.placeholder = placeholder || '';
      if (key === 'era') inp.maxLength = 40;
      inp.addEventListener('input', () => {
        pushUndoOnce(`meta:${key}`, `edit ${label.toLowerCase()}`);
        session.meta[key] = inp.value;
        delete detectedConfidence[key];
        if (!session.meta.manualFields.includes(key)) session.meta.manualFields.push(key);
        if (typeof lbl.__kfrSetBadge === 'function') lbl.__kfrSetBadge('manual');
        scheduleSave();
      });
      lbl.appendChild(inp);
      return lbl;
    };
    gridMeta.appendChild(makeMetaInput('Song', 'song', 'e.g. Whiplash'));
    gridMeta.appendChild(makeMetaInput('Show', 'show', 'e.g. Inkigayo'));
    gridMeta.appendChild(makeMetaInput('Era', 'era', 'e.g. Whiplash, REBEL HEART'));
    metaCard.appendChild(gridMeta);

    const gridMeta2 = el('div', 'grid-2');
    gridMeta2.appendChild(makeMetaInput('Date', 'date', 'YYYY-MM-DD'));
    gridMeta2.appendChild(makeMetaInput('Video title (footer)', 'videoTitle', 'Short title'));
    metaCard.appendChild(gridMeta2);
    sideCol.appendChild(metaCard);

    // Capture & staging card
    const stageCard = el('div', 'card');
    const stageHdr = el('div', 'row-between');
    stageHdr.appendChild(el('strong', '', `Staging (${session.staging.length})`));
    const stageBtns = el('div', 'row');
    const capBtn = el('button', 'btn sm primary', 'Capture (`)');
    capBtn.type = 'button';
    capBtn.addEventListener('click', handleCaptureToStaging);
    const clrStageBtn = el('button', 'btn sm danger', 'Clear');
    clrStageBtn.type = 'button';
    clrStageBtn.addEventListener('click', () => {
      if (session.staging.length === 0) return;
      armInlineConfirm('clear-staging', clrStageBtn, 'Confirm?', () => {
        pushUndo('clear staging', session);
        session.staging = [];
        selectedStagingId = '';
        scheduleSave();
        renderActiveTab();
      });
    });
    const dlStageBtn = el('button', 'btn sm', 'Save');
    dlStageBtn.type = 'button';
    dlStageBtn.title = 'Save every staged picture to your folder';
    dlStageBtn.disabled = session.staging.length === 0;
    dlStageBtn.addEventListener('click', () => runSave(dlStageBtn, () => {
      const staged = new Set(session.staging.map((x) => x.frameId));
      const name = ['kpop-fit-staging', (session.meta && session.meta.song) || videoOf(session.videoId), today()].join('-');
      return savePictures(() => loadCaptureRows((f) => staged.has(f.id)), name);
    }));
    const burstBtn = el('button', 'btn sm', 'Burst (\\)');
    burstBtn.type = 'button';
    burstBtn.title = 'Grab several frames around this moment and pick the best';
    burstBtn.addEventListener('click', handleBurst);
    stageBtns.append(capBtn, burstBtn, stageButton('btn sm', 'Whole stage'));
    stageBtns.appendChild(dlStageBtn);
    stageBtns.appendChild(clrStageBtn);
    stageHdr.appendChild(stageBtns);
    stageCard.appendChild(stageHdr);
    if (stageRun) {
      stageLine.textContent = stageProgress();
      stageCard.appendChild(stageLine);
    }

    if (session.staging.length === 0) {
      stageCard.appendChild(el('div', 'muted', 'Press Backtick (`) or click Capture to grab a frame here. Click a thumbnail to assign it to a member.'));
    } else {
      const strip = el('div', 'staging-strip');
      const shown = showAllStaging ? session.staging.length : Math.min(STAGING_SHOWN, session.staging.length);
      for (let idx = 0; idx < shown; idx++) {
        const item = session.staging[idx];
        const tile = el('div', `stage-item ${selectedStagingId === item.frameId ? 'selected' : ''}`);
        tile.tabIndex = 0;
        const thumbWrap = el('div', 'stage-thumb-wrap');
        const imgEl = document.createElement('img');
        imgEl.alt = `Staged frame ${idx + 1}`;
        getThumbUrl(item.frameId).then((url) => {
          if (token === renderToken && url) imgEl.src = url;
        }).catch(() => {});
        thumbWrap.appendChild(imgEl);
        thumbWrap.appendChild(el('span', 'stage-badge', `#${idx + 1}`));
        tile.appendChild(thumbWrap);
        const foot = el('div', 'stage-foot');
        foot.appendChild(el('span', 'muted', formatTime(item.time)));
        const delBtn = el('button', 'btn sm danger stage-del', '×');
        delBtn.type = 'button';
        delBtn.title = 'Remove staged frame';
        delBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          pushUndo('delete staged frame', session);
          session.staging = session.staging.filter((x) => x.frameId !== item.frameId);
          if (selectedStagingId === item.frameId) selectedStagingId = '';
          scheduleSave();
          renderActiveTab();
        });
        foot.appendChild(delBtn);
        tile.appendChild(foot);
        imgEl.draggable = false;
        makeDraggable(tile, item.frameId, '');
        tile.addEventListener('click', () => {
          selectedStagingId = selectedStagingId === item.frameId ? '' : item.frameId;
          renderActiveTab();
        });
        tile.addEventListener('keydown', (e) => {
          if (e.target !== tile || (e.key !== 'Enter' && e.key !== ' ')) return;
          e.preventDefault();
          e.stopPropagation();
          selectedStagingId = selectedStagingId === item.frameId ? '' : item.frameId;
          renderActiveTab();
        });
        strip.appendChild(tile);
      }
      stageCard.appendChild(strip);
      if (session.staging.length > STAGING_SHOWN) {
        const moreBtn = el('button', 'btn sm', showAllStaging ? 'Show only the newest' : `Show all ${session.staging.length}`);
        moreBtn.type = 'button';
        moreBtn.addEventListener('click', () => {
          showAllStaging = !showAllStaging;
          renderActiveTab();
        });
        stageCard.appendChild(moreBtn);
      }
      if (selectedStagingId) {
        const hintRow = el('div', 'row-between');
        hintRow.appendChild(el('div', 'muted', 'Now press that member\'s number (1–9) or click "Assign". Esc cancels.'));
        const otherOutfits = videoOutfits.filter((id) => id !== session.videoId);
        if (otherOutfits.length > 0) {
          const moveSel = document.createElement('select');
          moveSel.style.maxWidth = '170px';
          moveSel.setAttribute('aria-label', 'Move selected picture to another outfit');
          moveSel.appendChild(new Option('Move to outfit…', ''));
          for (const id of otherOutfits) {
            moveSel.appendChild(new Option(outfitTabLabel(id), id));
          }
          moveSel.addEventListener('change', async () => {
            if (!moveSel.value) return;
            moveSel.disabled = true;
            try {
              await moveStagedToOutfit(selectedStagingId, moveSel.value);
            } catch (err) {
              logStatus(`Could not move the picture: ${err.message}`, 'warn');
              moveSel.value = '';
            } finally {
              moveSel.disabled = false;
            }
          });
          hintRow.appendChild(moveSel);
        }
        stageCard.appendChild(hintRow);
      }
    }
    // Dropping a member's picture here sends it back to staging
    makeDropTarget(stageCard, (d) => Boolean(d.fromMember), (d) => unassignMember(d.fromMember));
    sideCol.appendChild(stageCard);
    sideCol.appendChild(renderSendCard());

    // Quick controls: display mode, sort, add member
    const orderedMembers = session.order.map((id) => ({ id, ...session.members[id] })).filter((m) => m.name !== undefined);
    const toolBar = el('div', 'row-between');
    const photoCount = orderedMembers.filter((m) => m.frameId).length;
    toolBar.appendChild(el('div', 'muted', `${photoCount} of ${orderedMembers.length} have a photo`));
    const modeRow = el('div', 'row');
    const rosterSortBtn = el('button', 'btn sm', 'Roster Order');
    rosterSortBtn.type = 'button';
    rosterSortBtn.addEventListener('click', () => {
      const r = getRosterById(session.groupId);
      if (!r) return;
      pushUndo('roster order', session);
      const idxMap = new Map(r.members.map((m, i) => [m.name, i]));
      session.order.sort((a, b) => {
        const na = linkedName(session.members[a]?.name, r);
        const nb = linkedName(session.members[b]?.name, r);
        const ia = idxMap.has(na) ? idxMap.get(na) : 999;
        const ib = idxMap.has(nb) ? idxMap.get(nb) : 999;
        return ia - ib;
      });
      scheduleSave();
      renderActiveTab();
    });
    modeRow.appendChild(rosterSortBtn);
    toolBar.appendChild(modeRow);
    mainCol.appendChild(toolBar);
    const memberList = el('div', 'member-list');
    mainCol.appendChild(memberList);

    // Member cards
    for (let i = 0; i < session.order.length; i++) {
      const mid = session.order[i];
      const m = session.members[mid];
      if (!m) continue;
      const card = el('div', 'member-card');

      const top = el('div', 'row');
      top.style.flexWrap = 'nowrap';
      top.style.alignItems = 'flex-start';

      const thumbBox = el('div', 'thumb-box', m.frameId ? '' : 'No img');
      thumbBox.title = m.frameId ? 'Drag to another member, or back to staging' : 'Capture a photo first';
      if (m.frameId) {
        const im = document.createElement('img');
        im.alt = m.name;
        getThumbUrl(m.frameId).then((url) => {
          if (token === renderToken && url) im.src = url;
        }).catch(() => {});
        im.draggable = false;
        thumbBox.appendChild(im);
      }
      if (m.frameId) makeDraggable(thumbBox, m.frameId, mid);
      makeDropTarget(card, (d) => d.fromMember !== mid, (d) => assignFrame(d.frameId, mid));
      top.appendChild(thumbBox);

      const info = el('div', '');
      info.style.flex = '1';
      info.style.minWidth = '0';
      info.style.display = 'flex';
      info.style.flexDirection = 'column';
      info.style.gap = '4px';

      const nameRow = el('div', 'row-between member-name-row');
      const nameWrap = el('div', 'row');
      nameWrap.style.gap = '6px';
      nameWrap.style.minWidth = '0';
      const slotLabel = i < 9 ? `${i + 1}. ` : '';
      nameWrap.appendChild(el('strong', '', `${slotLabel}${m.name}`));
      if (m.frameId) {
        const tsChip = el('button', 'btn sm', '…');
        tsChip.type = 'button';
        tsChip.style.padding = '1px 6px';
        tsChip.style.fontSize = '11px';
        tsChip.style.display = 'none';
        tsChip.title = 'Jump YouTube video to this frame';
        SessionStore.getFrame(m.frameId).then((rec) => {
          if (token !== renderToken || !rec || !Number.isFinite(rec.time)) return;
          tsChip.textContent = formatTime(rec.time);
          tsChip.style.display = '';
          tsChip.addEventListener('click', () => {
            const video = getVideoElement();
            if (!video) return;
            video.currentTime = Math.max(0, rec.time);
            videoToast(`Jumped to ${formatTime(rec.time)}`);
          });
        }).catch(() => {});
        nameWrap.appendChild(tsChip);
      }
      nameRow.appendChild(nameWrap);

      const metaBtns = el('div', 'member-meta-actions');
      const upBtn = el('button', 'btn sm', '↑');
      upBtn.type = 'button';
      upBtn.title = 'Move member up';
      upBtn.disabled = i === 0;
      upBtn.addEventListener('click', () => {
        if (i === 0) return;
        pushUndo(`move ${m.name}`, session);
        const tmp = session.order[i - 1];
        session.order[i - 1] = mid;
        session.order[i] = tmp;
        scheduleSave();
        renderActiveTab();
      });
      metaBtns.appendChild(upBtn);

      const dnBtn = el('button', 'btn sm', '↓');
      dnBtn.type = 'button';
      dnBtn.title = 'Move member down';
      dnBtn.disabled = i === session.order.length - 1;
      dnBtn.addEventListener('click', () => {
        if (i >= session.order.length - 1) return;
        pushUndo(`move ${m.name}`, session);
        const tmp = session.order[i + 1];
        session.order[i + 1] = mid;
        session.order[i] = tmp;
        scheduleSave();
        renderActiveTab();
      });
      metaBtns.appendChild(dnBtn);

      const remMemBtn = el('button', 'btn sm danger', '×');
      remMemBtn.type = 'button';
      remMemBtn.title = 'Remove member slot';
      remMemBtn.addEventListener('click', () => {
        armInlineConfirm(`rem-mem-${mid}`, remMemBtn, '?', async () => {
          const fid = m.frameId;
          const opVid = session ? session.videoId : '';
          let origTime = 0;
          if (fid) {
            try {
              const fRec = await SessionStore.getFrame(fid);
              if (fRec && Number.isFinite(fRec.time)) origTime = fRec.time;
            } catch (_) {
              // Keep 0 fallback
            }
          }
          if (!session || activeVideoId !== opVid || !session.members[mid]) return;
          pushUndo(`remove ${m.name}`, session);
          if (fid) {
            session.staging.unshift({ frameId: fid, time: origTime });
          }
          session.order = session.order.filter((x) => x !== mid);
          delete session.members[mid];
          scheduleSave();
          renderActiveTab();
        });
      });
      metaBtns.appendChild(remMemBtn);
      nameRow.appendChild(metaBtns);

      const actionBtns = el('div', 'member-actions');
      const primaryGroup = el('div', 'member-action-group');
      if (selectedStagingId) {
        const assignBtn = el('button', 'btn sm primary', 'Assign');
        assignBtn.type = 'button';
        assignBtn.addEventListener('click', () => assignFrame(selectedStagingId, mid));
        primaryGroup.appendChild(assignBtn);
      }

      const camBtn = el('button', 'btn sm', 'Cam');
      camBtn.type = 'button';
      camBtn.title = i < 9 ? `Capture directly (Shift+${i + 1})` : 'Capture directly';
      camBtn.addEventListener('click', () => handleCaptureToMember(mid));
      primaryGroup.appendChild(camBtn);

      actionBtns.appendChild(primaryGroup);

      if (m.frameId) {
        const secondaryGroup = el('div', 'member-action-group secondary');
        const toStgBtn = el('button', 'btn sm', '→ Stage');
        toStgBtn.type = 'button';
        toStgBtn.title = 'Send photo back to staging';
        toStgBtn.addEventListener('click', () => unassignMember(mid));
        secondaryGroup.appendChild(toStgBtn);

        const delImgBtn = el('button', 'btn sm danger', 'Del img');
        delImgBtn.type = 'button';
        delImgBtn.title = 'Remove photo from this member card and delete it if unused';
        delImgBtn.addEventListener('click', () => {
          armInlineConfirm(`del-mem-img-${mid}`, delImgBtn, 'Del img', () => deleteMemberPhoto(mid));
        });
        secondaryGroup.appendChild(delImgBtn);
        actionBtns.appendChild(secondaryGroup);
      }
      info.append(nameRow, actionBtns);

      top.appendChild(info);
      card.appendChild(top);

      memberList.appendChild(card);
    }

    // One click adds a group member who isn't in the session
    const group = getRosterById(session.groupId);
    const present = new Set(session.order.map((id) => linkedName(session.members[id]?.name, group)));
    const absent = group ? group.members.filter((rm) => !present.has(rm.name)) : [];
    if (absent.length && session.order.length < MAX_MEMBERS) {
      const quickRow = el('div', 'row quick-add');
      quickRow.appendChild(el('span', 'muted', 'Add:'));
      for (const rm of absent) {
        const b = el('button', 'btn sm', `+ ${rm.name}`);
        b.type = 'button';
        b.addEventListener('click', () => {
          if (session.order.length >= MAX_MEMBERS) return;
          pushUndo(`add ${rm.name}`, session);
          const mid = genId('m');
          session.order.push(mid);
          session.members[mid] = { name: rm.name, frameId: '', crop: { fx: 0.5, fy: 0.35, zoom: 1 }, score: null, note: '', tags: [] };
          scheduleSave();
          renderActiveTab();
        });
        quickRow.appendChild(b);
      }
      mainCol.appendChild(quickRow);
    }

    // Add ad-hoc member (up to 16)
    if (session.order.length < MAX_MEMBERS) {
      const addRow = el('div', 'row');
      const addInp = document.createElement('input');
      addInp.type = 'text';
      addInp.placeholder = 'Add member slot…';
      addInp.style.flex = '1';
      const addBtn = el('button', 'btn sm primary', '+ Add');
      addBtn.type = 'button';
      const doAddMember = () => {
        const name = addInp.value.trim();
        if (!name || session.order.length >= MAX_MEMBERS) return;
        pushUndo(`add ${name}`, session);
        const mid = genId('m');
        session.order.push(mid);
        session.members[mid] = { name, frameId: '', crop: { fx: 0.5, fy: 0.35, zoom: 1 }, score: null, note: '', tags: [] };
        scheduleSave();
        renderActiveTab();
      };
      addBtn.addEventListener('click', doAddMember);
      addInp.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        doAddMember();
      });
      addRow.appendChild(addInp);
      addRow.appendChild(addBtn);
      mainCol.appendChild(addRow);
    }
  }

  // --- Tab: Members (Roster Manager) ---
  function renderMembersTab(token) {
    if (!editRosterId || !getRosterById(editRosterId)) editRosterId = rosters[0] ? rosters[0].id : '';

    const picker = el('div', 'card');
    picker.appendChild(el('strong', '', 'Group Rosters'));
    if (IN_APP) picker.appendChild(el('div', 'muted', 'Groups and names come from the script with your photos, so rename them there. Members and spellings you add here are kept.'));
    const selRow = el('div', 'row');
    const sel = document.createElement('select');
    sel.style.flex = '1';
    for (const r of rosters) {
      sel.appendChild(new Option(`${r.name} (${r.members.length})`, r.id));
    }
    sel.value = editRosterId;
    sel.addEventListener('change', () => {
      editRosterId = sel.value;
      renderActiveTab();
    });
    selRow.appendChild(sel);

    const newBtn = el('button', 'btn sm primary', '+ New');
    newBtn.type = 'button';
    newBtn.addEventListener('click', () => {
      const nr = { id: genId('g'), name: 'New Group', aliases: ['new group'], members: [{ id: genId('rm'), name: 'Member 1' }] };
      rosters.push(nr);
      editRosterId = nr.id;
      RosterStore.saveRosters(rosters);
      renderActiveTab();
    });
    selRow.appendChild(newBtn);
    picker.appendChild(selRow);

    const cur = getRosterById(editRosterId);
    if (cur) {
      const nameLbl = el('label', 'field', 'Group Name');
      const nameInp = document.createElement('input');
      nameInp.type = 'text';
      nameInp.value = cur.name;
      nameInp.addEventListener('change', () => {
        cur.name = nameInp.value.trim() || cur.name;
        RosterStore.saveRosters(rosters);
        renderActiveTab();
      });
      nameLbl.appendChild(nameInp);
      picker.appendChild(nameLbl);

      const aliasLbl = el('label', 'field', 'Aliases (comma-separated, EN / Hangul)');
      const aliasInp = document.createElement('input');
      aliasInp.type = 'text';
      aliasInp.value = (cur.aliases || []).join(', ');
      aliasInp.addEventListener('change', () => {
        cur.aliases = aliasInp.value.split(',').map((s) => s.trim()).filter(Boolean);
        RosterStore.saveRosters(rosters);
      });
      aliasLbl.appendChild(aliasInp);
      picker.appendChild(aliasLbl);

      const actRow = el('div', 'row');
      const dupBtn = el('button', 'btn sm', 'Duplicate');
      dupBtn.type = 'button';
      dupBtn.addEventListener('click', () => {
        const copy = JSON.parse(JSON.stringify(cur));
        copy.id = genId('g');
        copy.name = `${cur.name} Copy`;
        if (Array.isArray(copy.members)) copy.members = copy.members.map((m) => ({ ...m, id: genId('rm') }));
        rosters.push(copy);
        editRosterId = copy.id;
        RosterStore.saveRosters(rosters);
        renderActiveTab();
      });
      const delBtn = el('button', 'btn sm danger', 'Delete');
      delBtn.type = 'button';
      delBtn.addEventListener('click', () => {
        armInlineConfirm('del-roster', delBtn, 'Confirm?', () => {
          rosters = rosters.filter((r) => r.id !== cur.id);
          editRosterId = rosters[0] ? rosters[0].id : '';
          RosterStore.saveRosters(rosters);
          renderActiveTab();
        });
      });
      actRow.appendChild(dupBtn);
      actRow.appendChild(delBtn);
      picker.appendChild(actRow);

      // Members list inside roster
      picker.appendChild(el('div', 'muted', `Members (${cur.members.length}/${MAX_MEMBERS})`));
      for (let i = 0; i < cur.members.length; i++) {
        const rm = cur.members[i];
        const mRow = el('div', 'row');
        const mInp = document.createElement('input');
        mInp.type = 'text';
        mInp.value = rm.name;
        mInp.style.flex = '1';
        mInp.addEventListener('change', () => {
          const old = rm.name;
          rm.name = mInp.value.trim() || old;
          rm.aliases = (rm.aliases || []).filter((a) => nameKey(a) !== nameKey(rm.name));
          // Sessions saved under the old name stay with this member
          if (!/^Member \d+$/.test(old) && addAlias(cur, rm, old)) logStatus(`"${old}" now counts as ${rm.name}. Clear it under "Also spelled" if they are different people.`, 'info');
          RosterStore.saveRosters(rosters);
          renderActiveTab();
        });
        const aliasInp = document.createElement('input');
        aliasInp.type = 'text';
        aliasInp.value = (rm.aliases || []).join(', ');
        aliasInp.placeholder = 'Also spelled…';
        aliasInp.title = 'Other spellings of this name, separated by commas. They count as the same person.';
        aliasInp.setAttribute('aria-label', `Other spellings of ${rm.name}`);
        aliasInp.style.flex = '1';
        aliasInp.addEventListener('change', () => {
          rm.aliases = [];
          for (const name of aliasInp.value.split(',')) addAlias(cur, rm, name);
          RosterStore.saveRosters(rosters);
          renderActiveTab();
        });
        const up = el('button', 'btn sm', '↑');
        up.type = 'button';
        up.disabled = i === 0;
        up.addEventListener('click', () => {
          const tmp = cur.members[i - 1];
          cur.members[i - 1] = rm;
          cur.members[i] = tmp;
          RosterStore.saveRosters(rosters);
          renderActiveTab();
        });
        const dn = el('button', 'btn sm', '↓');
        dn.type = 'button';
        dn.disabled = i === cur.members.length - 1;
        dn.addEventListener('click', () => {
          const tmp = cur.members[i + 1];
          cur.members[i + 1] = rm;
          cur.members[i] = tmp;
          RosterStore.saveRosters(rosters);
          renderActiveTab();
        });
        const del = el('button', 'btn sm danger', '×');
        del.type = 'button';
        del.addEventListener('click', () => {
          cur.members.splice(i, 1);
          RosterStore.saveRosters(rosters);
          renderActiveTab();
        });
        mRow.appendChild(mInp);
        mRow.appendChild(aliasInp);
        mRow.appendChild(up);
        mRow.appendChild(dn);
        mRow.appendChild(del);
        picker.appendChild(mRow);
      }

      if (cur.members.length < MAX_MEMBERS) {
        const addBtn = el('button', 'btn sm', '+ Add Member');
        addBtn.type = 'button';
        addBtn.addEventListener('click', () => {
          cur.members.push({ id: genId('rm'), name: `Member ${cur.members.length + 1}` });
          RosterStore.saveRosters(rosters);
          renderActiveTab();
        });
        picker.appendChild(addBtn);
      }
    }
    const [pickerCol, ioCol] = addSplit('even');
    pickerCol.appendChild(picker);

    if (IN_APP) renderNamesToLink(pickerCol, cur, token);

    // JSON Import/Export
    const ioCard = el('div', 'card');
    ioCard.appendChild(el('strong', '', 'Rosters JSON'));
    const ioRow = el('div', 'row');
    const expBtn = el('button', 'btn sm', 'Export Rosters');
    expBtn.type = 'button';
    expBtn.addEventListener('click', async () => {
      try {
        const blob = new Blob([JSON.stringify(rosters, null, 2)], { type: 'application/json' });
        const where = await saveFile(await openDestination(), blob, 'kpop-fit-rater-rosters.json');
        logStatus(`Exported rosters to ${where}.`, 'ok');
      } catch (err) {
        logStatus(`Roster export failed: ${err.message}`, 'err');
      }
    });
    const impInp = document.createElement('input');
    impInp.type = 'file';
    impInp.accept = '.json,application/json';
    impInp.style.display = 'none';
    impInp.addEventListener('change', async () => {
      const file = impInp.files && impInp.files[0];
      if (!file) return;
      try {
        const parsed = JSON.parse(await file.text());
        if (!Array.isArray(parsed)) throw new Error('Expected JSON array of rosters.');
        const valid = parsed
          .filter((r) => r && typeof r.name === 'string' && r.name.trim())
          .map((r) => ({
            id: typeof r.id === 'string' && r.id.trim() ? r.id.trim() : genId('g'),
            name: r.name.trim(),
            aliases: Array.isArray(r.aliases) ? r.aliases.map((a) => String(a).trim()).filter(Boolean) : [r.name.trim()],
            members: Array.isArray(r.members)
              ? r.members
                  .filter((m) => m && typeof m.name === 'string' && m.name.trim())
                  .slice(0, MAX_MEMBERS)
                  .map((m) => ({
                    id: typeof m.id === 'string' && m.id.trim() ? m.id.trim() : genId('rm'),
                    name: m.name.trim(),
                    ...(Array.isArray(m.aliases) ? { aliases: m.aliases.map((a) => String(a).trim()).filter(Boolean) } : {}),
                  }))
              : [],
          }));
        if (valid.length === 0) throw new Error('No valid rosters found in JSON.');
        rosters = valid;
        editRosterId = rosters[0] ? rosters[0].id : '';
        RosterStore.saveRosters(rosters);
        logStatus(`Imported ${rosters.length} rosters.`, 'ok');
        renderActiveTab();
      } catch (err) {
        logStatus(`Roster import failed: ${err.message}`, 'err');
      } finally {
        impInp.value = '';
      }
    });
    const impBtn = el('button', 'btn sm', 'Import Rosters');
    impBtn.type = 'button';
    impBtn.addEventListener('click', () => impInp.click());
    const addDefaultsBtn = el('button', 'btn sm', 'Add Missing Defaults');
    addDefaultsBtn.type = 'button';
    addDefaultsBtn.title = 'Add any built-in groups not currently in your roster list without overwriting edits';
    addDefaultsBtn.addEventListener('click', () => {
      const added = RosterStore.addMissingDefaults(rosters);
      if (added.length > 0) {
        if (!editRosterId && rosters[0]) editRosterId = rosters[0].id;
        logStatus(`Added ${added.length} default group${added.length === 1 ? '' : 's'} (${added.join(', ')}).`, 'ok');
        renderActiveTab();
      } else {
        logStatus('All built-in groups are already present.', 'info');
      }
    });
    ioRow.appendChild(expBtn);
    ioRow.appendChild(impBtn);
    ioRow.appendChild(addDefaultsBtn);
    ioRow.appendChild(impInp);
    ioCard.appendChild(ioRow);
    ioCol.appendChild(ioCard);
  }

  // --- Saving pictures as files ---

  async function loadCaptureRows(wanted) {
    const [frames, sessions] = await Promise.all([SessionStore.listCaptures(), SessionStore.listSessions()]);
    const byVideo = new Map(sessions.map((s) => [s.videoId, s]));
    // The open session may have edits that aren't saved yet
    if (session) byVideo.set(session.videoId, session);
    // A capture can be used by another outfit than the one it was taken for
    const byFrame = new Map();
    for (const s of byVideo.values()) {
      for (const id of sessionFrameIds(s)) byFrame.set(id, s);
    }
    return frames
      .filter(wanted)
      .map((f) => {
        const s = byFrame.get(f.id) || byVideo.get(f.videoId) || null;
        const roster = s ? getRosterById(s.groupId) : null;
        return { size: f.size, createdAt: f.createdAt, details: describeCapture(f, s, roster ? roster.name : '') };
      });
  }

  function captureFilename(d, blob) {
    const sec = Math.floor(d.time);
    const at = `${Math.floor(sec / 60)}m${String(sec % 60).padStart(2, '0')}s`;
    const date = d.date || 'undated';
    const member = d.member || 'unassigned';
    const parts = {
      date: [date, d.group, d.song, member, at],
      member: [member, d.group, d.song, date, at],
      group: [d.group, member, d.song, date, at],
    }[settings.fileNames];
    const base = parts.filter(Boolean).join('_');
    // The id keeps names unique
    return `${sanitizeFilename(base)}_${d.id}.${blob.type === 'image/png' ? 'png' : 'jpg'}`;
  }

  function captureFolder(d) {
    const name = {
      none: '',
      video: [d.date, d.group, d.song, d.videoId].filter(Boolean).join('_'),
      group: d.group || 'No group',
      member: d.member || 'Unassigned',
    }[settings.zipFolders];
    // Windows can't open folders whose names end in a dot or space
    return name ? `images/${sanitizeFilename(name).replace(/[. ]+$/, '')}/` : 'images/';
  }

  function today() {
    return new Date().toISOString().slice(0, 10);
  }

  // --- Save folder (Chrome and Edge). The browser keeps a handle to it, not a path. ---
  const DOWNLOADS = "your browser's Downloads folder";
  let askedForFolder = false;

  // The browser only shows its prompts for the window that was just clicked
  function clickedWindow() {
    const active = isPopoutOpen() && popoutWindow.navigator.userActivation && popoutWindow.navigator.userActivation.isActive;
    return active ? popoutWindow : window;
  }

  function folderStore(win, mode, run) {
    return new Promise((resolve, reject) => {
      // Its own database, so older versions of the script can still open the main one
      const open = win.indexedDB.open('kpop-fit-rater-folder', 1);
      open.onupgradeneeded = () => open.result.createObjectStore('handles');
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result;
        const tx = db.transaction('handles', mode);
        const req = run(tx.objectStore('handles'));
        tx.oncomplete = () => {
          db.close();
          resolve(req.result);
        };
        tx.onerror = tx.onabort = () => {
          db.close();
          reject(tx.error || new Error('Could not open the saved folder'));
        };
      };
    });
  }

  function canChooseFolder() {
    return typeof window.showDirectoryPicker === 'function';
  }

  async function loadFolder(win) {
    if (!canChooseFolder()) return null;
    try {
      return (await folderStore(win || window, 'readonly', (st) => st.get('folder'))) || null;
    } catch (_) {
      return null;
    }
  }

  async function chooseFolder() {
    try {
      const win = clickedWindow();
      const folder = await win.showDirectoryPicker({ id: 'kpop-fit-rater', mode: 'readwrite', startIn: 'pictures' });
      await folderStore(win, 'readwrite', (st) => st.put(folder, 'folder'));
      logStatus(`Pictures and exports now save to "${folder.name}".`, 'ok');
    } catch (err) {
      if (err.name === 'AbortError') logStatus('Folder not changed.', 'info');
      else logStatus(`Could not use that folder: ${err.message}`, 'err');
    }
    renderActiveTab();
  }

  async function forgetFolder() {
    try {
      await folderStore(window, 'readwrite', (st) => st.delete('folder'));
      logStatus(`Pictures and exports now go to ${DOWNLOADS}.`, 'ok');
    } catch (err) {
      logStatus(`Could not change the folder: ${err.message}`, 'err');
    }
    renderActiveTab();
  }

  // Returns the chosen folder when it can be written to, or null for Downloads. Call this first
  // in a click handler: the browser only allows its permission prompt shortly after the click.
  async function openDestination(auto) {
    const win = clickedWindow();
    const folder = await loadFolder(win);
    if (!folder) return null;
    try {
      const access = { mode: 'readwrite' };
      if ((await folder.queryPermission(access)) === 'granted') return folder;
      if (!auto || !askedForFolder) {
        askedForFolder = true;
        if ((await folder.requestPermission(access)) === 'granted') return folder;
      }
    } catch (_) {
      // No recent click, so the browser can't ask
    }
    logStatus(`No permission for "${folder.name}" right now, so this goes to ${DOWNLOADS}. Settings > Files can allow it again.`, 'warn');
    return null;
  }

  async function writeToFolder(folder, path, blob, replace) {
    const dirs = path.split('/');
    const name = dirs.pop();
    let dir = folder;
    for (const d of dirs) dir = await dir.getDirectoryHandle(d, { create: true });
    let free = name;
    for (let n = 2; !replace; n++) {
      try {
        await dir.getFileHandle(free);
      } catch (err) {
        if (err.name === 'NotFoundError') break;
        throw err;
      }
      free = name.replace(/(\.[^.]+)?$/, ` (${n})$1`);
    }
    const file = await (await dir.getFileHandle(free, { create: true })).createWritable();
    await file.write(blob);
    await file.close();
  }

  // Saves to the folder, or to Downloads if there is none or it fails. Returns where it went.
  async function saveFile(folder, blob, name) {
    if (folder) {
      try {
        await writeToFolder(folder, name, blob, false);
        return `"${folder.name}"`;
      } catch (err) {
        warnFolderFailed(folder, err);
      }
    }
    downloadBlob(blob, name.split('/').pop());
    return DOWNLOADS;
  }

  function warnFolderFailed(folder, err) {
    logStatus(`Could not save to "${folder.name}" (${err.message}). Using ${DOWNLOADS} instead.`, 'warn');
  }

  function detailsFile(captures) {
    const index = { format: 'kpop-fit-rater-captures', schemaVersion: 1, exportedAt: new Date().toISOString(), captures };
    return new Blob([JSON.stringify(index, null, 2)], { type: 'application/json' });
  }

  function extFromMime(mime) {
    const m = String(mime || '').toLowerCase();
    if (m.includes('png')) return 'png';
    if (m.includes('webp')) return 'webp';
    return 'jpg';
  }

  // Shows where files go, with buttons to change it
  function renderFolderRow(token) {
    const wrap = el('div', 'split-col');
    const text = el('div', '', 'Pictures and exports save to ');
    const nameEl = el('span', 'folder-name', DOWNLOADS);
    text.appendChild(nameEl);
    wrap.appendChild(text);
    if (!canChooseFolder()) {
      wrap.appendChild(el('div', 'muted', "This browser can't save to a folder you pick. Chrome and Edge can. Brave can after you turn on brave://flags/#file-system-access-api."));
      return wrap;
    }
    const btns = el('div', 'row');
    const pick = el('button', 'btn sm primary', 'Choose folder…');
    pick.type = 'button';
    pick.addEventListener('click', chooseFolder);
    btns.appendChild(pick);
    wrap.appendChild(btns);
    loadFolder().then(async (folder) => {
      if (!folder || token !== renderToken) return;
      nameEl.textContent = folder.name;
      pick.textContent = 'Change folder…';
      const state = await folder.queryPermission({ mode: 'readwrite' });
      if (token !== renderToken) return;
      if (state !== 'granted') {
        const allow = el('button', 'btn sm gold', 'Allow this folder');
        allow.type = 'button';
        allow.addEventListener('click', async () => {
          try {
            await openDestination();
          } catch (err) {
            logStatus(`Could not access folder: ${err.message}`, 'warn');
          }
          renderActiveTab();
        });
        btns.prepend(allow);
      }
      const reset = el('button', 'btn sm', 'Use Downloads');
      reset.type = 'button';
      reset.addEventListener('click', forgetFolder);
      btns.appendChild(reset);
    }).catch(() => {
      // The Downloads default stays shown
    });
    return wrap;
  }

  // Builds one ZIP and saves it
  async function saveZip(folder, rows, zipName) {
    const files = [];
    const blobs = [];
    const captures = [];
    for (const row of rows) {
      const frame = await SessionStore.getFrame(row.details.id);
      if (!frame || !(frame.blob instanceof Blob)) continue;
      const name = captureFolder(row.details) + captureFilename(row.details, frame.blob);
      const bytes = new Uint8Array(await frame.blob.arrayBuffer());
      files.push({ name, size: bytes.length, crc: crc32(bytes), date: new Date(frame.createdAt || Date.now()) });
      blobs.push(frame.blob);
      captures.push({ file: name, ...row.details });
    }
    if (captures.length === 0) throw new Error('No saved pictures found.');
    if (settings.zipDetails) {
      const bytes = new Uint8Array(await detailsFile(captures).arrayBuffer());
      files.push({ name: 'captures.json', size: bytes.length, crc: crc32(bytes), date: new Date() });
      blobs.push(bytes);
    }
    const { locals, directory } = buildZipHeaders(files);
    const parts = [];
    for (let i = 0; i < files.length; i++) parts.push(locals[i], blobs[i]);
    parts.push(directory);
    const where = await saveFile(folder, new Blob(parts, { type: 'application/zip' }), `${sanitizeFilename(zipName)}.zip`);
    return { count: captures.length, where };
  }

  // Writes each picture into the chosen folder. Saving the same picture again replaces its file.
  async function saveSeparately(folder, rows, name) {
    const captures = [];
    for (const { details } of rows) {
      const frame = await SessionStore.getFrame(details.id);
      if (!frame || !(frame.blob instanceof Blob)) continue;
      const file = captureFolder(details).replace('images/', '') + captureFilename(details, frame.blob);
      await writeToFolder(folder, file, frame.blob, true);
      captures.push({ file, ...details });
    }
    if (captures.length === 0) throw new Error('No saved pictures found.');
    if (settings.zipDetails && captures.length > 1) {
      await writeToFolder(folder, `${sanitizeFilename(name)}.json`, detailsFile(captures), false);
    }
    return { count: captures.length, where: `"${folder.name}"` };
  }

  // Saves separate pictures into the chosen folder. In Downloads, several become one ZIP.
  async function savePictures(loadRows, name, auto) {
    let folder = await openDestination(auto);
    const rows = await loadRows();
    if (folder && (rows.length === 1 || settings.folderPictures === 'files')) {
      try {
        return await saveSeparately(folder, rows, name);
      } catch (err) {
        warnFolderFailed(folder, err);
        folder = null;
      }
    }
    if (rows.length !== 1) return saveZip(folder, rows, name);
    const { details } = rows[0];
    const frame = await SessionStore.getFrame(details.id);
    if (!frame || !(frame.blob instanceof Blob)) throw new Error('The picture is missing from storage.');
    downloadBlob(frame.blob, captureFilename(details, frame.blob));
    return { count: 1, where: DOWNLOADS };
  }

  function savedMessage({ count, where }) {
    return `${count} picture${count === 1 ? '' : 's'} to ${where}`;
  }

  // Runs a save from a button, which stays disabled until it finishes
  async function runSave(btn, save) {
    const label = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Saving…';
    try {
      logStatus(`Saved ${savedMessage(await save())}.`, 'ok');
    } catch (err) {
      logStatus(`Save failed: ${err.message}`, 'err');
    } finally {
      btn.disabled = false;
      btn.textContent = label;
    }
  }

  let autoDownloading = false;

  // The time of the newest capture already downloaded is shared by every open YouTube tab
  async function maybeAutoDownload() {
    const option = settings.autoDownload;
    if (option === 'off' || autoDownloading || typeof GM_getValue !== 'function') return;
    autoDownloading = true;
    try {
      const doneUntil = Number(GM_getValue(GM_KEY_AUTO_DOWNLOADED, 0)) || 0;
      const rows = await loadCaptureRows((f) => f.createdAt > doneUntil);
      const times = rows.map((x) => x.createdAt);
      if (!isAutoDownloadDue(option, times, Date.now())) return;
      if ((Number(GM_getValue(GM_KEY_AUTO_DOWNLOADED, 0)) || 0) !== doneUntil) return; // Another tab got there first
      GM_setValue(GM_KEY_AUTO_DOWNLOADED, Math.max(...times));
      try {
        const saved = await savePictures(async () => rows, `kpop-fit-auto-${today()}`, true);
        logStatus(`Automatically saved ${savedMessage(saved)}.`, 'ok');
      } catch (err) {
        GM_setValue(GM_KEY_AUTO_DOWNLOADED, doneUntil);
        throw err;
      }
    } catch (err) {
      logStatus(`Automatic save failed: ${err.message}`, 'err');
    } finally {
      autoDownloading = false;
    }
  }

  function setKeepAllCaptures(on) {
    settings.keepAllCaptures = on;
    RosterStore.saveSettings(settings);
    if (!on) {
      logStatus('New captures follow the normal cleanup again. Captures taken while this was on stay.', 'info');
      return;
    }
    logStatus('Keeping every capture from now on.', 'ok');
    if (!navigator.storage || !navigator.storage.persist) return;
    navigator.storage.persist().then((safe) => {
      if (!safe) logStatus('The browser may still clear storage if your disk runs very low. Export now and then.', 'warn');
    }).catch(() => {
      // Persistence is a bonus; captures are still kept
    });
  }

  // --- Tab: Settings ---
  function makeCheckbox(label, checked, onChange) {
    const lbl = el('label', 'row');
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = checked;
    cb.addEventListener('change', () => onChange(cb.checked));
    lbl.appendChild(cb);
    lbl.appendChild(el('span', '', label));
    return lbl;
  }

  function makeSelect(key, label, onChange) {
    const lbl = el('label', 'field', label);
    const sel = document.createElement('select');
    for (const [value, text] of SETTING_OPTIONS[key]) sel.appendChild(new Option(text, String(value)));
    sel.value = String(settings[key]);
    sel.addEventListener('change', () => {
      settings[key] = SETTING_OPTIONS[key][sel.selectedIndex][0];
      RosterStore.saveSettings(settings);
      if (onChange) onChange();
    });
    lbl.appendChild(sel);
    return lbl;
  }

  function makeCard(title, ...children) {
    const card = el('div', 'card');
    card.append(el('strong', '', title), ...children);
    return card;
  }

  function makeGrid(...children) {
    const grid = el('div', 'grid-2');
    grid.append(...children);
    return grid;
  }

  function renderFilesCard(token) {
    const selects = [makeSelect('zipFolders', 'Sort pictures into'), makeSelect('fileNames', 'Picture names')];
    if (canChooseFolder()) selects.push(makeSelect('folderPictures', 'Several pictures in my folder'));
    return makeCard(
      'Files',
      renderFolderRow(token),
      makeGrid(...selects),
      makeCheckbox('Add a details file (video link, song, scores) to exports', settings.zipDetails, (on) => {
        settings.zipDetails = on;
        RosterStore.saveSettings(settings);
      })
    );
  }

  function renderSaveCard(limitsGrid) {
    return makeCard(
      'Saving',
      makeCheckbox('Keep every capture until I delete it', settings.keepAllCaptures, setKeepAllCaptures),
      makeGrid(
        makeSelect('captureFormat', 'Picture quality'),
        makeSelect('captureMaxWidth', 'Picture size'),
        makeSelect('autoDownload', 'Save new pictures to my folder', () => {
          if (settings.autoDownload === 'off') return;
          // Start with the next capture, so turning this on doesn't save every older one
          if (typeof GM_setValue === 'function') GM_setValue(GM_KEY_AUTO_DOWNLOADED, Date.now());
          logStatus('New captures will be saved by themselves.', 'info');
        }),
        makeSelect('removedKeepHours', 'Keep removed pictures for')
      ),
      limitsGrid,
      el('div', 'muted', 'Captures and edits always save inside this browser right away. Saving to your folder needs an open YouTube tab.')
    );
  }

  function renderWindowCard(token) {
    const card = makeCard(
      'Window',
      makeGrid(
        makeSelect('panelLook', 'Look', applyLook),
        makeSelect('openAs', 'Open as'),
        makeSelect('popoutPosition', 'Separate window opens'),
        makeSelect('panelWidth', 'Panel width', applyLook),
        makeSelect('textSize', 'Text size', applyLook),
        makeSelect('logLevel', 'Messages at the bottom')
      )
    );
    const askRow = el('div', 'split-col');
    card.appendChild(askRow);
    if (typeof window.getScreenDetails !== 'function' || !window.screen.isExtended) return card;
    navigator.permissions.query({ name: 'window-management' }).then((perm) => {
      if (token !== renderToken || perm.state === 'granted') return;
      askRow.appendChild(el('div', 'muted', 'Your browser keeps the separate window on the YouTube monitor unless you allow other monitors.'));
      if (perm.state === 'denied') {
        askRow.appendChild(el('div', 'muted', 'You blocked this. To change it, open the site settings beside the address bar and allow "Window management".'));
        return;
      }
      const btn = el('button', 'btn sm', 'Allow other monitors');
      btn.type = 'button';
      btn.addEventListener('click', async () => {
        try {
          await clickedWindow().getScreenDetails();
          logStatus('The separate window can now open on any monitor.', 'ok');
        } catch (_) {
          logStatus('Your browser did not allow other monitors.', 'warn');
        }
        renderActiveTab();
      });
      askRow.appendChild(btn);
    }).catch(() => {
      // This browser has no such permission
    });
    return card;
  }

  function renderSetupsCard() {
    // Setups saved for a card's look belong to the app
    const setups = settings.setups.map((x) => ({ name: x.name, values: pickSetupValues(x.values) })).filter((x) => Object.keys(x.values).length > 0);
    const list = el('div', 'split-col');
    const addRow = (setup, custom) => {
      const row = el('div', 'row-between');
      const active = setupMatches(settings, setup.values);
      row.appendChild(el('span', '', `${setup.name}${active ? ' ✓' : ''}`));
      const acts = el('div', 'row');
      const use = el('button', 'btn sm', 'Use');
      use.type = 'button';
      use.setAttribute('aria-label', `Use ${setup.name}`);
      use.addEventListener('click', () => {
        patchSettings({ ...setup.values });
        logStatus(`Using the "${setup.name}" setup.`, 'ok');
        renderActiveTab();
      });
      acts.appendChild(use);
      if (custom) {
        const del = el('button', 'btn sm danger', '×');
        del.type = 'button';
        del.setAttribute('aria-label', `Delete ${setup.name}`);
        del.addEventListener('click', () => {
          armInlineConfirm(`del-setup-${setup.name}`, del, 'Confirm?', () => {
            patchSettings({ setups: settings.setups.filter((x) => x.name !== setup.name) });
            renderActiveTab();
          });
        });
        acts.appendChild(del);
      }
      row.appendChild(acts);
      list.appendChild(row);
    };
    for (const setup of BUILT_IN_SETUPS) addRow(setup, false);
    for (const setup of setups) addRow(setup, true);

    const inp = document.createElement('input');
    inp.type = 'text';
    inp.placeholder = 'Name these settings, then press Enter';
    inp.setAttribute('aria-label', 'Name a new setup');
    inp.addEventListener('keydown', (e) => {
      const name = inp.value.trim();
      if (e.key !== 'Enter' || !name) return;
      e.preventDefault();
      if (BUILT_IN_SETUPS.some((x) => x.name.toLowerCase() === name.toLowerCase())) {
        logStatus('That name is taken by a built-in setup.', 'warn');
        return;
      }
      const others = settings.setups.filter((x) => x.name.toLowerCase() !== name.toLowerCase());
      if (others.length >= MAX_SETUPS) {
        logStatus(`Delete a setup first. ${MAX_SETUPS} is the most.`, 'warn');
        return;
      }
      patchSettings({ setups: [...others, { name, values: pickSetupValues(settings) }] });
      renderActiveTab();
    });
    return makeCard(
      'Setups',
      el('div', 'muted', 'Switch picture quality and burst in one click.'),
      list,
      inp
    );
  }

  function renderSettingsTab(token) {
    const [leftCol, rightCol] = addSplit('even');
    const sCard = makeCard('Session details and hotkeys');
    sCard.appendChild(makeSelect('dateSource', 'Fill in the date from'));
    sCard.appendChild(makeCheckbox('Start new sessions with the whole group', settings.startWithRoster, (on) => patchSettings({ startWithRoster: on })));

    sCard.appendChild(makeCheckbox('Delete older sessions automatically, once the app has them', settings.autoDeleteSessions, (on) => {
      patchSettings({ autoDeleteSessions: on });
      renderActiveTab();
    }));

    const grid = el('div', 'grid-2');
    const maxSessLbl = el('label', 'field', 'Sessions to keep');
    const maxSessInp = document.createElement('input');
    maxSessInp.type = 'number';
    maxSessInp.min = '1';
    maxSessInp.max = '100';
    maxSessInp.value = String(settings.maxSessions);
    maxSessInp.disabled = !settings.autoDeleteSessions;
    maxSessInp.addEventListener('change', () => {
      settings.maxSessions = clamp(Number(maxSessInp.value) || 10, 1, 100);
      maxSessInp.value = String(settings.maxSessions);
      RosterStore.saveSettings(settings);
    });
    maxSessLbl.appendChild(maxSessInp);

    grid.appendChild(maxSessLbl);
    const captureCard = makeCard(
      'Capturing',
      makeSelect('burstCount', 'A burst takes'),
      makeSelect('burstSpacing', 'Burst spacing'),
      makeCheckbox('Use burst for member captures (Shift+1–9 / Cam)', settings.burstForMembers, (on) => patchSettings({ burstForMembers: on })),
      makeSelect('frameStepFps', 'A frame step is'),
      makeCheckbox('Show messages on the video', settings.videoMessages, (on) => patchSettings({ videoMessages: on }))
    );
    const stageCard = makeCard(
      'Capturing a whole stage',
      makeSelect('stageEvery', 'Take a picture'),
      makeSelect('stageFrom', 'Begin'),
      makeSelect('stageKeep', 'Blurry pictures'),
      makeCheckbox('Send them to the app as they come', settings.stageSend, (on) => patchSettings({ stageSend: on }))
    );
    leftCol.append(renderSetupsCard(), captureCard, stageCard, renderSaveCard(grid), renderFilesCard(token));
    rightCol.append(renderMoveCard(), renderStorageCard(token), renderWindowCard(token));

    // Hotkeys (collapsible disclosure to keep Settings compact)
    const hkDetails = document.createElement('details');
    hkDetails.className = 'kfr-details';
    hkDetails.appendChild(el('summary', '', 'Hotkeys (match event.code)'));
    const hkBody = el('div', 'kfr-details-body');
    const mkHkRow = (label, hkObj) => {
      const wrap = el('div', '');
      wrap.style.display = 'flex';
      wrap.style.flexDirection = 'column';
      wrap.style.gap = '4px';
      wrap.style.padding = '3px 0';
      const r = el('div', 'row-between');
      const cbLbl = el('label', 'row');
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = hkObj.enabled;
      cb.addEventListener('change', () => {
        hkObj.enabled = cb.checked;
        RosterStore.saveSettings(settings);
      });
      cbLbl.appendChild(cb);
      cbLbl.appendChild(el('span', '', label));
      const codeInp = document.createElement('input');
      codeInp.type = 'text';
      codeInp.value = hkObj.code;
      codeInp.style.width = '110px';
      codeInp.addEventListener('change', () => {
        hkObj.code = codeInp.value.trim() || hkObj.code;
        RosterStore.saveSettings(settings);
      });
      const recBtn = el('button', 'btn sm', 'Record');
      recBtn.type = 'button';
      recBtn.title = 'Click and press any key combo to bind';
      recBtn.addEventListener('click', () => {
        if (activeHotkeyRecord) activeHotkeyRecord();
        recBtn.textContent = 'Press key…';
        recBtn.disabled = true;
        const win = drawer.ownerDocument.defaultView || window;
        const cancel = () => {
          win.removeEventListener('keydown', onKey, true);
          if (activeHotkeyRecord === cancel) activeHotkeyRecord = null;
          if (recBtn.isConnected) {
            recBtn.textContent = 'Record';
            recBtn.disabled = false;
          }
        };
        const onKey = (ev) => {
          if (!recBtn.isConnected) {
            cancel();
            return;
          }
          if (['ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight', 'AltLeft', 'AltRight', 'MetaLeft', 'MetaRight'].includes(ev.code)) return;
          ev.preventDefault();
          ev.stopPropagation();
          cancel();
          if (ev.code === 'Escape') return;
          hkObj.code = ev.code;
          hkObj.alt = ev.altKey;
          hkObj.shift = ev.shiftKey;
          hkObj.ctrl = ev.ctrlKey;
          hkObj.enabled = true;
          RosterStore.saveSettings(settings);
          showDrawerToast(`Bound ${label} to ${ev.code}.`, 'info');
          renderActiveTab();
        };
        activeHotkeyRecord = cancel;
        win.addEventListener('keydown', onKey, true);
      });
      r.appendChild(cbLbl);
      r.appendChild(codeInp);
      r.appendChild(recBtn);
      const mods = el('div', 'row');
      for (const mod of [['alt', 'Alt'], ['shift', 'Shift'], ['ctrl', 'Ctrl']]) {
        const ml = el('label', 'row');
        ml.style.gap = '3px';
        const mc = document.createElement('input');
        mc.type = 'checkbox';
        mc.checked = Boolean(hkObj[mod[0]]);
        mc.addEventListener('change', () => {
          hkObj[mod[0]] = mc.checked;
          RosterStore.saveSettings(settings);
        });
        ml.appendChild(mc);
        ml.appendChild(el('span', 'muted', mod[1]));
        mods.appendChild(ml);
      }
      wrap.appendChild(r);
      wrap.appendChild(mods);
      return wrap;
    };
    hkBody.appendChild(mkHkRow('Toggle Drawer', settings.hotkeys.toggleDrawer));
    hkBody.appendChild(mkHkRow('Capture Staging', settings.hotkeys.captureStaging));
    hkBody.appendChild(mkHkRow('Burst', settings.hotkeys.burst));
    hkBody.appendChild(mkHkRow('Whole stage', settings.hotkeys.stage));
    hkBody.appendChild(mkHkRow('Back one frame', settings.hotkeys.stepBack));
    hkBody.appendChild(mkHkRow('Forward one frame', settings.hotkeys.stepForward));

    const slotWrap = el('div', '');
    slotWrap.style.display = 'flex';
    slotWrap.style.flexDirection = 'column';
    slotWrap.style.gap = '4px';
    slotWrap.style.padding = '3px 0';
    const slotLbl = el('label', 'row');
    const slotWarn = el('div', 'muted', 'Warning: with no modifier selected, plain 1–9 keys override YouTube seek.');
    slotWarn.style.color = 'var(--k-warn, #fde68a)';
    const updateSlotWarn = () => {
      const m = settings.hotkeys.slotModifiers || {};
      const noMod = !m.alt && !m.shift && !m.ctrl;
      slotWarn.style.display = settings.hotkeys.captureSlotsEnabled && noMod ? '' : 'none';
    };
    const slotCb = document.createElement('input');
    slotCb.type = 'checkbox';
    slotCb.checked = settings.hotkeys.captureSlotsEnabled;
    slotCb.addEventListener('change', () => {
      settings.hotkeys.captureSlotsEnabled = slotCb.checked;
      RosterStore.saveSettings(settings);
      updateSlotWarn();
    });
    slotLbl.appendChild(slotCb);
    slotLbl.appendChild(el('span', 'muted', 'Digits 1–9 capture directly to member slots'));
    slotWrap.appendChild(slotLbl);
    const slotMods = el('div', 'row');
    if (!settings.hotkeys.slotModifiers) settings.hotkeys.slotModifiers = { alt: false, shift: true, ctrl: false };
    for (const mod of [['alt', 'Alt'], ['shift', 'Shift'], ['ctrl', 'Ctrl']]) {
      const ml = el('label', 'row');
      ml.style.gap = '3px';
      const mc = document.createElement('input');
      mc.type = 'checkbox';
      mc.checked = Boolean(settings.hotkeys.slotModifiers[mod[0]]);
      mc.addEventListener('change', () => {
        settings.hotkeys.slotModifiers[mod[0]] = mc.checked;
        RosterStore.saveSettings(settings);
        updateSlotWarn();
      });
      ml.appendChild(mc);
      ml.appendChild(el('span', 'muted', mod[1]));
      slotMods.appendChild(ml);
    }
    slotWrap.appendChild(slotMods);
    slotWrap.appendChild(slotWarn);
    updateSlotWarn();
    hkBody.appendChild(slotWrap);
    hkDetails.appendChild(hkBody);
    sCard.appendChild(hkDetails);
    rightCol.appendChild(sCard);
  }

  function renderActiveTab() {
    if (activeHotkeyRecord) activeHotkeyRecord();
    const token = ++renderToken;
    setTierCuts(settings.tierCuts);
    if (!drawerOpen) return;
    if (IN_APP) applyLook();
    if (IN_APP && renderAppScreen(token)) return;
    for (const [id, btn] of Object.entries(tabButtons)) {
      btn.classList.toggle('active', id === activeTab);
    }
    applyLook();
    renderStatusBanner();
    renderPageBar();
    const view = activeTab;
    const oldStrip = bodyEl.querySelector('.staging-strip');
    const stripAt = oldStrip ? [oldStrip.scrollLeft, oldStrip.scrollTop] : [0, 0];
    const oldSplitCols = bodyEl.querySelectorAll('.session-split > .split-col');
    if (renderedView === 'session' && oldSplitCols.length > 0) {
      sessionSplitScroll = Array.from(oldSplitCols, (c) => c.scrollTop);
    }
    rememberScroll();
    renderedView = view;
    clearChildren(bodyEl);
    if (activeTab === 'session') renderSessionTab(token);
    else if (activeTab === 'members') renderMembersTab(token);
    else if (IN_APP) renderAppTab(token);
    else if (activeTab === 'unsent') renderUnsentTab(token);
    else if (activeTab === 'settings') renderSettingsTab(token);
    const strip = bodyEl.querySelector('.staging-strip');
    if (strip) [strip.scrollLeft, strip.scrollTop] = stripAt;
    if (view === 'session') {
      bodyEl.querySelectorAll('.session-split > .split-col').forEach((c, i) => {
        if (sessionSplitScroll[i] > 0) c.scrollTop = sessionSplitScroll[i];
      });
    }
    holdScroll(scrollByView.get(view) || 0);
  }

  // =========================================================================
  // 17. Packages and the Fit Rater app
  // =========================================================================
  const APP_URL = 'https://solopass.github.io/fit-rater-app/';
  const APP_ORIGIN = new URL(APP_URL).origin;
  const GM_KEY_SENT = 'kfr_sent_v1';
  const APP_ANSWER_MS = 20000; // How long the app may take to open
  const APP_SAVE_MS = 180000; // How long it may take to save one package

  // Builds one package: package.json plus the pictures, as an uncompressed ZIP
  async function buildPackage({ sessions, frameIds, groups, withSettings }) {
    const files = [];
    const blobs = [];
    const photos = [];
    const add = async (name, blob, date) => {
      const bytes = new Uint8Array(await blob.arrayBuffer());
      files.push({ name, size: bytes.length, crc: crc32(bytes), date });
      blobs.push(blob);
    };
    for (const id of frameIds) {
      const frame = await SessionStore.getFrame(id);
      if (!frame || !(frame.blob instanceof Blob)) continue;
      const { blob, ...details } = frame;
      const file = `photos/${id}.${extFromMime(blob.type)}`;
      await add(file, blob, new Date(frame.createdAt || Date.now()));
      photos.push({ ...details, file, type: blob.type });
    }
    const manifest = {
      format: PACKAGE_FORMAT,
      version: PACKAGE_VERSION,
      madeBy: `${IN_APP ? 'app' : 'script'} ${SCRIPT_VERSION}`,
      exportedAt: new Date().toISOString(),
      sessions,
      rosters: groups,
      photos,
    };
    if (withSettings) {
      manifest.settings = Object.fromEntries(Object.entries(settings).filter(([key]) => !LOCAL_SETTINGS.includes(key)));
    }
    await add('package.json', new Blob([JSON.stringify(manifest)], { type: 'application/json' }), new Date());
    const { locals, directory } = buildZipHeaders(files);
    return new Blob([...blobs.flatMap((blob, i) => [locals[i], blob]), directory], { type: 'application/zip' });
  }

  function groupsOf(sessions) {
    const ids = new Set(sessions.map((s) => s.groupId));
    return rosters.filter((r) => ids.has(r.id));
  }

  // The open session as it is on screen, saved first so nothing recent is left out
  async function savedOpenSession() {
    if (!session) throw new Error('No session is open.');
    if (dirtySave && !(await saveSessionNow(false)).ok) throw new Error('The session could not be saved first.');
    return JSON.parse(JSON.stringify(session));
  }

  async function savedSessions() {
    if (dirtySave && session) await saveSessionNow(false);
    return (await SessionStore.listSessions()).filter((s) => !isUntouchedSession(s));
  }

  // Saves packages as files, for opening in the app by hand
  async function savePackages(sessions, captures, name, everything) {
    const folder = await openDestination();
    const plans = planPackages(sessions, captures, PACKAGE_MAX_BYTES);
    let where = DOWNLOADS;
    for (const [i, plan] of plans.entries()) {
      const zip = await buildPackage({
        ...plan,
        groups: everything ? rosters : groupsOf(plan.sessions),
        withSettings: Boolean(everything) && i === 0,
      });
      const part = plans.length > 1 ? `_part-${i + 1}-of-${plans.length}` : '';
      where = await saveFile(folder, zip, `${sanitizeFilename(name)}${part}.zip`);
    }
    return { files: plans.length, where };
  }

  async function saveOpenSessionPackage() {
    const s = await savedOpenSession();
    const roster = getRosterById(s.groupId);
    const captures = await capturesOf([s]);
    const name = ['fit-rater', roster && roster.name, s.meta.song, outfitLabel(s), s.meta.date || today()].filter(Boolean).join('_');
    const { where } = await savePackages([s], captures, name, false);
    logStatus(`Package saved to ${where}. Open it in the Fit Rater app.`, 'ok');
  }

  async function saveEverythingAsPackages(name) {
    const { files, where } = await savePackages(await savedSessions(), await SessionStore.listCaptures(), `${name}-${today()}`, true);
    logStatus(`Saved ${files} file${files === 1 ? '' : 's'} to ${where}.`, 'ok');
  }

  // --- Talking to the app's window ---
  let appWindow = null;
  let sending = false;
  let sendAgain = false;
  const movedInto = new Set(); // Other outfits that got a picture, to send along with the open one
  let autoSendTimer = null;

  function appIsOpen() {
    return Boolean(appWindow && !appWindow.closed);
  }

  // Call straight from a click, or the browser blocks the window
  function openAppWindow() {
    if (appIsOpen()) return;
    const win = clickedWindow();
    appWindow = win.open(APP_URL, 'fit-rater-app', 'popup,width=1360,height=940');
    if (!appWindow) throw new Error('Your browser blocked the app window. Allow pop-ups for YouTube and try again.');
  }

  function askApp(type, payload, ms, transfer) {
    return new Promise((resolve, reject) => {
      const id = genId('q');
      const message = { ...payload, type: `kfr-${type}`, id };
      let repeat = null;
      const finish = (fn, value) => {
        cancelTimer(limit);
        cancelTimer(repeat);
        window.removeEventListener('message', onMessage);
        fn(value);
      };
      const onMessage = ({ origin, data }) => {
        if (origin !== APP_ORIGIN || !data || data.type !== 'kfr-answer' || data.id !== id) return;
        if (data.error) finish(reject, new Error(data.error));
        else finish(resolve, data);
      };
      const limit = trackTimeout(() => finish(reject, new Error('The app did not answer.')), ms);
      window.addEventListener('message', onMessage);
      const post = () => appWindow.postMessage(message, APP_ORIGIN, transfer || []);
      // The app can't hear anything until it has loaded, so a greeting repeats
      if (type === 'hello') repeat = trackInterval(post, 250);
      post();
    });
  }

  // Sends what the app doesn't have yet. Returns what it says it holds afterwards.
  async function sendSessions(sessions, captures, { everything, onProgress }) {
    await askApp('hello', {}, APP_ANSWER_MS);
    const { missing } = await askApp('have', { photoIds: captures.map((f) => f.id) }, APP_ANSWER_MS);
    const wanted = new Set(missing);
    const plans = planPackages(sessions, captures.filter((f) => wanted.has(f.id)), PACKAGE_MAX_BYTES);
    for (const [i, plan] of plans.entries()) {
      if (onProgress) onProgress(i + 1, plans.length);
      const zip = await buildPackage({
        ...plan,
        groups: everything ? rosters : groupsOf(plan.sessions),
        withSettings: Boolean(everything) && i === 0,
      });
      const bytes = await zip.arrayBuffer();
      await askApp('package', { bytes }, APP_SAVE_MS, [bytes]);
    }
    const held = await askApp('check', { sessionIds: sessions.map((s) => s.videoId), photoIds: captures.map((f) => f.id) }, APP_ANSWER_MS);
    appWindow.postMessage({ type: 'kfr-done' }, APP_ORIGIN);
    return { photosSent: wanted.size, missingSessions: held.missingSessions.length, missingPhotos: held.missingPhotos.length };
  }

  function readSent() {
    return (typeof GM_getValue === 'function' && GM_getValue(GM_KEY_SENT, null)) || {};
  }

  // Up to 2.12.0 a record was only the revision
  function isSent(s) {
    const was = readSent()[s.videoId];
    if (typeof was === 'number') return was === s.revision;
    return Boolean(was) && was.revision === s.revision && was.startedAt === s.createdAt;
  }

  function rememberSent(sessions, captures) {
    if (typeof GM_setValue !== 'function') return;
    const sent = readSent();
    for (const { videoId, revision, createdAt } of sessions) {
      const times = captures.filter((f) => f.videoId === videoId).map((f) => f.createdAt || 0);
      sent[videoId] = { revision, startedAt: createdAt, photosUntil: Math.max(0, ...times) };
    }
    GM_setValue(GM_KEY_SENT, sent);
  }

  // The app adds to the session it has, so a session that starts over for the same video gets
  // the next outfit number instead of mixing with the one sent before
  function unusedOutfitId(videoId) {
    const numbers = Object.keys(readSent()).filter((id) => videoOf(id) === videoOf(videoId)).map(outfitNumber);
    return numbers.length > 0 ? outfitId(videoId, Math.max(...numbers) + 1) : videoId;
  }

  // The photos to send with these sessions. Kept captures that no session uses go along once.
  async function capturesOf(sessions) {
    const sent = readSent();
    const ids = new Set(sessions.flatMap(sessionFrameIds));
    const until = new Map(sessions.map((s) => [s.videoId, (sent[s.videoId] && sent[s.videoId].photosUntil) || 0]));
    return (await SessionStore.listCaptures()).filter((f) =>
      ids.has(f.id) || (isKeptFrameId(f.id) && until.has(f.videoId) && f.createdAt > until.get(f.videoId)));
  }

  async function sendAndRemember(sessions, opts) {
    const captures = await capturesOf(sessions);
    const res = await sendSessions(sessions, captures, opts);
    if (res.missingSessions + res.missingPhotos > 0) throw new Error(`The app is missing ${res.missingPhotos} photos. Try again.`);
    rememberSent(sessions, captures);
    return res;
  }

  async function sendOpenSession() {
    const s = await savedOpenSession();
    const others = [...movedInto].filter((id) => id !== s.videoId);
    const sessions = [s, ...(await SessionStore.listSessions()).filter((x) => others.includes(x.videoId))];
    const res = await sendAndRemember(sessions, {});
    others.forEach((id) => movedInto.delete(id));
    return res;
  }

  // Runs one send at a time. A change made meanwhile is sent right after.
  async function runSend(send) {
    if (sending) {
      sendAgain = true;
      return;
    }
    sending = true;
    try {
      await send();
    } finally {
      sending = false;
      if (sendAgain) {
        sendAgain = false;
        autoSendSoon();
      }
      if (drawerOpen && (activeTab === 'session' || activeTab === 'unsent') && !isTypingInDrawer()) renderActiveTab();
    }
  }

  // After a save, passes the session on by itself while the app is open
  function autoSendSoon() {
    if (IN_APP || stageRun || !settings.autoSend || !session || !appIsOpen()) return;
    if (autoSendTimer !== null) cancelTimer(autoSendTimer);
    autoSendTimer = trackTimeout(() => {
      autoSendTimer = null;
      if (!session || !appIsOpen() || isSent(session)) return;
      runSend(sendOpenSession).catch((err) => logStatus(`Not sent to the app: ${err.message}`, 'warn'));
    }, 1000);
  }

  async function withButton(btn, busyLabel, run) {
    const label = btn.textContent;
    btn.disabled = true;
    btn.textContent = busyLabel;
    try {
      await run();
    } catch (err) {
      logStatus(err.message, 'err');
    } finally {
      btn.disabled = false;
      btn.textContent = label;
    }
  }

  function renderSendCard() {
    const current = isSent(session) && !dirtySave;
    const sendBtn = el('button', 'btn sm primary', 'Send to app');
    sendBtn.type = 'button';
    sendBtn.disabled = sending;
    sendBtn.addEventListener('click', () => withButton(sendBtn, 'Sending…', async () => {
      openAppWindow();
      await runSend(async () => {
        const { photosSent } = await sendOpenSession();
        logStatus(`The app has this session (${photosSent} new photo${photosSent === 1 ? '' : 's'}).`, 'ok');
      });
    }));
    const saveBtn = el('button', 'btn sm', 'Save package');
    saveBtn.type = 'button';
    saveBtn.title = 'Save this session and its photos as one file, to open in the app by hand';
    saveBtn.addEventListener('click', () => withButton(saveBtn, 'Saving…', saveOpenSessionPackage));
    const row = el('div', 'row');
    row.append(sendBtn, saveBtn);
    return makeCard(
      'Fit Rater app',
      row,
      el('div', 'muted', current ? 'The app has everything in this session.' : 'Some changes here haven’t been sent to the app.'),
      makeCheckbox('Send changes while the app is open', settings.autoSend, (on) => {
        patchSettings({ autoSend: on });
        autoSendSoon();
      })
    );
  }

  function renderMoveCard() {
    const moveBtn = el('button', 'btn sm primary', 'Move everything to the app');
    moveBtn.type = 'button';
    moveBtn.addEventListener('click', () => withButton(moveBtn, 'Moving…', async () => {
      if (sending) throw new Error('A send is still running. Try again in a moment.');
      openAppWindow();
      await runSend(async () => {
        const sessions = await savedSessions();
        const captures = await SessionStore.listCaptures();
        const res = await sendSessions(sessions, captures, {
          everything: true,
          onProgress: (n, of) => { moveBtn.textContent = `Moving ${n} of ${of}…`; },
        });
        if (res.missingSessions + res.missingPhotos > 0) {
          throw new Error(`The app is missing ${res.missingSessions} sessions and ${res.missingPhotos} photos. Try again.`);
        }
        rememberSent(sessions, captures);
        logStatus(`The app has all ${sessions.length} sessions and ${captures.length} photos.`, 'ok');
      });
    }));
    const saveBtn = el('button', 'btn sm', 'Save everything as packages');
    saveBtn.type = 'button';
    saveBtn.addEventListener('click', () => withButton(saveBtn, 'Saving…', () => saveEverythingAsPackages('fit-rater-everything')));
    const row = el('div', 'row');
    row.append(moveBtn, saveBtn);
    return makeCard(
      'Fit Rater app',
      el('div', 'muted', 'Copies every session, photo, rating, group and card setting. Everything here stays as it is.'),
      row
    );
  }

  // --- Tab: To send (sessions the app doesn't have yet, or only in an older version) ---
  function sessionName(s) {
    const roster = getRosterById(s.groupId);
    return [roster && roster.name, s.meta.song, outfitLabel(s)].filter(Boolean).join(' – ') || s.meta.videoTitle || videoOf(s.videoId);
  }

  function renderUnsentTab(token) {
    const card = makeCard('To send');
    const note = el('div', 'muted', 'Loading…');
    card.appendChild(note);
    bodyEl.appendChild(card);
    savedSessions().then((all) => {
      if (token !== renderToken) return;
      const unsent = all.filter((s) => !isSent(s));
      if (unsent.length === 0) {
        note.textContent = all.length > 0
          ? 'The app has every session from here.'
          : 'Nothing captured yet. Sessions show up here until the app has them.';
        return;
      }
      note.textContent = `The app doesn't have the latest version of ${unsent.length === 1 ? 'this session' : `these ${unsent.length} sessions`}.`;
      const sendBtn = el('button', 'btn sm primary', unsent.length === 1 ? 'Send to app' : 'Send all to app');
      sendBtn.type = 'button';
      sendBtn.disabled = sending;
      sendBtn.addEventListener('click', () => withButton(sendBtn, 'Sending…', async () => {
        openAppWindow();
        await runSend(async () => {
          const { photosSent } = await sendAndRemember(unsent, {
            onProgress: (n, of) => { sendBtn.textContent = `Sending ${n} of ${of}…`; },
          });
          logStatus(`The app has ${unsent.length === 1 ? 'the session' : `all ${unsent.length} sessions`} (${photosSent} new photo${photosSent === 1 ? '' : 's'}).`, 'ok');
        });
      }));
      card.appendChild(sendBtn);
      for (const s of unsent) card.appendChild(renderUnsentRow(s));
    }).catch((err) => {
      if (token === renderToken) note.textContent = `Could not read the sessions: ${err.message}`;
    });
  }

  function renderUnsentRow(s) {
    const row = el('div', 'row-between unsent-row');
    const photos = sessionFrameIds(s).length;
    const text = el('div', '');
    text.appendChild(el('strong', '', sessionName(s)));
    text.appendChild(el('div', 'muted', [s.meta.show, s.meta.date, `${photos} photo${photos === 1 ? '' : 's'}`].filter(Boolean).join(' · ')));
    const buttons = el('div', 'row');
    const openBtn = el('button', 'btn sm', 'Open');
    openBtn.type = 'button';
    openBtn.addEventListener('click', () => {
      activeTab = 'session';
      if (session && session.videoId === s.videoId) renderActiveTab();
      else loadVideoSession(s.videoId);
    });
    const delBtn = el('button', 'btn sm danger', 'Delete');
    delBtn.type = 'button';
    delBtn.addEventListener('click', () => armInlineConfirm(`del-unsent-${s.videoId}`, delBtn, 'Delete for good?', () => withButton(delBtn, 'Deleting…', async () => {
      const ids = sessionFrameIds(s);
      await removeSessions([s.videoId], (id) => ids.includes(id));
      logStatus(`Deleted ${sessionName(s)}.`, 'info');
      renderActiveTab();
    })));
    buttons.append(openBtn, delBtn);
    row.append(text, buttons);
    return row;
  }

  // Deletes sessions, and the photos `mayGo` allows that no other session or undo step uses
  async function removeSessions(videoIds, mayGo) {
    if (session && videoIds.includes(session.videoId)) {
      if (dirtySave) await saveSessionNow(false);
      await loadVideoSession('', { skipFlush: true }); // Close it, so nothing saves it again
      activeTab = 'unsent';
    }
    for (const id of videoIds) await SessionStore.deleteSession(id);
    const used = new Set([...(await SessionStore.listSessions()).flatMap(sessionFrameIds), ...sessionFrameIds(session), ...collectUndoFrameIds()]);
    for (const burst of pendingBursts) for (const shot of burst.shots) used.add(shot.frameRecord.id);
    const ids = (await SessionStore.listAllFrameIds()).filter((id) => mayGo(id) && !used.has(id));
    await SessionStore.deleteFrames(ids);
    revokeThumbIds(ids);
    return ids.length;
  }

  // Asks the app what it really holds, and deletes only that. The open session stays.
  async function deleteWhatAppHas() {
    const sessions = (await savedSessions()).filter((s) => isSent(s) && !(session && session.videoId === s.videoId));
    const photoIds = await SessionStore.listAllFrameIds();
    await askApp('hello', {}, APP_ANSWER_MS);
    const held = await askApp('check', { sessionIds: sessions.map((s) => s.videoId), photoIds }, APP_ANSWER_MS);
    appWindow.postMessage({ type: 'kfr-done' }, APP_ORIGIN);
    const missing = new Set([...held.missingSessions, ...held.missingPhotos]);
    const done = sessions.filter((s) => !missing.has(s.videoId) && !sessionFrameIds(s).some((id) => missing.has(id)));
    const photos = await removeSessions(done.map((s) => s.videoId), (id) => !missing.has(id));
    logStatus(`Deleted ${done.length} session${done.length === 1 ? '' : 's'} and ${photos} photo${photos === 1 ? '' : 's'} from YouTube. The app still has them.`, 'ok');
  }

  function renderStorageCard(token) {
    const usage = el('div', 'muted', '');
    checkStorageQuota().then((est) => {
      if (token === renderToken && est) usage.textContent = `Storage used on YouTube: ${formatBytes(est.usage)}.`;
    }).catch(() => {});
    const clearBtn = el('button', 'btn sm danger', 'Delete what the app has');
    clearBtn.type = 'button';
    clearBtn.addEventListener('click', () => armInlineConfirm('delete-sent', clearBtn, 'Delete them from YouTube?', () => withButton(clearBtn, 'Deleting…', async () => {
      if (sending) throw new Error('A send is still running. Try again in a moment.');
      openAppWindow();
      await runSend(deleteWhatAppHas);
      renderActiveTab();
    })));
    const picsBtn = el('button', 'btn sm', 'Export all pictures');
    picsBtn.type = 'button';
    picsBtn.title = 'Every picture saved here, as full-size image files';
    picsBtn.addEventListener('click', () => runSave(picsBtn, () =>
      savePictures(() => loadCaptureRows(() => true), `kpop-fit-captures-${today()}`)));
    const row = el('div', 'row');
    row.append(clearBtn, picsBtn);
    return makeCard(
      'Storage',
      usage,
      row,
      el('div', 'muted', 'Your captures stay here after they are sent. Deleting them removes only the copies the app says it has, never the open session.')
    );
  }

  // =========================================================================
  // App only: the frame around every screen. Pictures, steps, keys, Find, menus and Undo.
  // =========================================================================

  // Builds an element. `props` can hold text, className, on (events), data, style and plain attributes.
  function h(tag, props = {}, ...children) {
    const { text, on = {}, data = {}, style = {}, ...rest } = props;
    const node = el(tag, rest.className, text);
    delete rest.className;
    for (const [name, run] of Object.entries(on)) node.addEventListener(name, run);
    Object.assign(node.dataset, data);
    for (const [name, value] of Object.entries(style)) node.style.setProperty(name, value);
    for (const [name, value] of Object.entries(rest)) {
      if (value === null || value === undefined || value === false) continue;
      node.setAttribute(name, value === true ? '' : String(value));
    }
    if (tag === 'button' && !rest.type) node.type = 'button';
    node.append(...children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false && c !== ''));
    return node;
  }

  const key = (text) => h('kbd', { text });

  function pressable(label, pressed, run, props = {}) {
    return h('button', { ...props, 'aria-pressed': String(Boolean(pressed)), on: { click: run } }, label);
  }

  function toggleRow(label, on, run, props = {}) {
    return h('button', { className: 'tog', role: 'switch', 'aria-checked': String(Boolean(on)), ...props, on: { click: run } }, label, h('i'));
  }

  // --- What the screens remember. None of this is saved with the session. ---
  const view = {};
  function resetView() {
    Object.assign(view, {
      at: '', done: false, burst: true, grid: false, filter: 'all', picked: new Set(), lastPicked: '',
      checking: '', checkIds: [], full: false, zoom: false, zoomAt: '50% 50%', who: '', shot: '', look: 'one', spot: null, free: false, typeNow: false, page: 0,
      startedAt: 0, presses: 0, seconds: 0, addingTag: false, gallery: false, renaming: '',
    });
  }
  resetView();
  const gridSize = { value: 230 };

  const STEPS = [['sort', 'Sort'], ['rate', 'Rate'], ['card', 'Card']];
  const PAGES = [['home', 'Stages'], ['captures', 'Best fits'], ['library', 'All pictures'], ['stats', 'Stats'], ['compare', 'Compare'], ['members', 'Groups'], ['settings', 'Settings']];
  const isStageScreen = (tab) => tab === 'stage' || STEPS.some(([id]) => id === tab);

  // --- The open stage's pictures ---
  const stagePictures = new Map(); // id to { time, url, thumb, missing }
  const sharpness = {};
  let blurry = new Set();
  let loadingPictures = null;
  let measuring = false;

  const pictureTime = (id) => (stagePictures.has(id) ? stagePictures.get(id).time : null);
  const isBlurryPicture = (id) => blurry.has(id);
  const pictureContext = { timeOf: pictureTime, isBlurry: isBlurryPicture };
  const allPictures = () => pictureList(session, pictureTime);
  const thumbOf = (id) => (stagePictures.get(id) || {}).thumb || '';
  const urlOf = (id) => (stagePictures.get(id) || {}).url || '';

  function forgetPictures() {
    for (const p of stagePictures.values()) {
      revokeObjectUrl(p.url);
      if (p.thumb !== p.url) revokeObjectUrl(p.thumb);
    }
    stagePictures.clear();
    for (const id of Object.keys(sharpness)) delete sharpness[id];
    blurry = new Set();
    forgetFaces();
    decoded.clear();
    stripButtons.clear();
    dropCardImages();
  }

  // Reads pictures and thumbnails together, which is much quicker than one at a time
  async function readPictures(ids) {
    const db = await openDb();
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction([STORE_FRAMES, STORE_THUMBS], 'readonly');
        const rows = ids.map((id) => {
          const row = { id, frame: null, thumb: null };
          tx.objectStore(STORE_FRAMES).get(id).onsuccess = (e) => { row.frame = e.target.result || null; };
          tx.objectStore(STORE_THUMBS).get(id).onsuccess = (e) => { row.thumb = e.target.result || null; };
          return row;
        });
        tx.oncomplete = () => resolve(rows);
        tx.onerror = () => reject(tx.error || new Error('Pictures could not be read'));
        tx.onabort = () => reject(tx.error || new Error('Pictures could not be read'));
      });
    } finally {
      db.close();
    }
  }

  function unreadPictures() {
    return session ? sessionFrameIds(session).filter((id) => !stagePictures.has(id)) : [];
  }

  // Returns true when everything the stage needs is ready
  function picturesReady() {
    const ids = unreadPictures();
    if (!ids.length) return true;
    if (!loadingPictures) {
      const forStage = session.videoId;
      loadingPictures = readPictures(ids).then((rows) => {
        if (!session || session.videoId !== forStage) return;
        for (const { id, frame, thumb } of rows) {
          if (stagePictures.has(id)) continue;
          const url = frame && frame.blob instanceof Blob ? makeObjectUrl(frame.blob) : '';
          stagePictures.set(id, {
            time: frame && Number.isFinite(frame.time) ? frame.time : null,
            url,
            thumb: thumb && thumb.blob instanceof Blob ? makeObjectUrl(thumb.blob) : url,
            blob: url ? frame.blob : null,
            missing: !url,
          });
        }
        measureSharpness().then(findFaces);
      }).catch((err) => {
        for (const id of ids) if (!stagePictures.has(id)) stagePictures.set(id, { time: null, url: '', thumb: '', blob: null, missing: true });
        logStatus(`Could not load the pictures: ${err.message}`, 'err');
      }).finally(() => {
        loadingPictures = null;
        renderActiveTab();
      });
    }
    return false;
  }

  // Measures how sharp each picture is, a few at a time so nothing else waits for it.
  // Looks at the middle half, where the person nearly always is.
  async function measureSharpness() {
    if (measuring || !session) return;
    measuring = true;
    const forStage = session.videoId;
    const known = session.sharpness || {};
    const knownSoft = session.softness || {};
    const softness = { ...knownSoft };
    const queue = allPictures().map((p) => p.id);
    const canvas = document.createElement('canvas');
    canvas.width = 240;
    canvas.height = 270;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    try {
      for (const id of queue) {
        if (Number.isFinite(known[id]) && !(id in sharpness)) sharpness[id] = known[id];
        if ((id in sharpness) && (Number.isFinite(softness[id]) || softness[id] === null || typeof softnessOf !== 'function')) continue;
        const picture = stagePictures.get(id);
        if (!picture || !picture.blob) continue;
        const image = await createImageBitmap(picture.blob).catch(() => null);
        if (!session || session.videoId !== forStage) return;
        if (!(id in sharpness)) sharpness[id] = 0;
        if (typeof softnessOf === 'function' && !(id in softness)) softness[id] = null;
        if (!image) continue;
        ctx.drawImage(image, image.width / 4, 0, image.width / 2, image.height, 0, 0, canvas.width, canvas.height);
        image.close();
        const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        sharpness[id] = Math.round(sharpnessOf(pixels, canvas.width, canvas.height));
        if (typeof softnessOf === 'function') {
          const sVal = softnessOf(pixels, canvas.width, canvas.height);
          softness[id] = Number.isFinite(sVal) ? Math.round(sVal * 1000) / 1000 : null;
        }
      }
    } finally {
      measuring = false;
    }
    if (!session || session.videoId !== forStage) return;
    session.sharpness = { ...sharpness }; // Goes along with the next save
    if (Object.keys(softness).length) session.softness = { ...softness };
    const before = [...blurry].sort().join();
    const list = allPictures();
    const softBlurry = softnessBlurryPictures(list, softness);
    const sharpBlurry = blurryPictures(list, sharpness);
    const softCountByBurst = new Map();
    for (const p of list) if (Number.isFinite(softness[p.id])) softCountByBurst.set(p.burst, (softCountByBurst.get(p.burst) || 0) + 1);
    blurry = new Set(list.filter((p) => ((softCountByBurst.get(p.burst) || 0) >= 2 ? softBlurry : sharpBlurry).has(p.id)).map((p) => p.id));
    if ([...blurry].sort().join() !== before && isStageScreen(activeTab) && !isTypingInDrawer() && !dragging) renderActiveTab();
    if (session && allPictures().some((p) => (!(p.id in sharpness) || (typeof softnessOf === 'function' && !(p.id in softness))) && (stagePictures.get(p.id) || {}).blob)) measureSharpness();
  }

  // Decoded pictures are kept a while, so the next one shows without a blank moment
  const decoded = new Map();
  const DECODED_KEPT = 14;

  function bigPicture(id) {
    if (!urlOf(id)) return h('img', { alt: '' });
    let img = decoded.get(id);
    decoded.delete(id);
    if (!img) {
      img = h('img', { alt: '', draggable: 'false' });
      img.src = urlOf(id);
      img.decode().catch(() => {});
    }
    decoded.set(id, img);
    for (const old of [...decoded.keys()].slice(0, Math.max(0, decoded.size - DECODED_KEPT))) decoded.delete(old);
    return img;
  }

  // Shows a thumbnail cut the way the card will cut it. The box must have a fixed shape.
  function cropStyle(crop, boxShape, imageShape = 16 / 9) {
    const { fx, fy, zoom } = normalizeCrop(crop);
    const share = Math.min(1, boxShape / imageShape) / zoom;
    const tall = Math.min(1, imageShape / boxShape) / zoom;
    const x = share < 1 ? clamp((fx - share / 2) / (1 - share), 0, 1) : 0.5;
    const y = tall < 1 ? clamp((fy - tall / 2) / (1 - tall), 0, 1) : 0.5;
    return { 'object-position': `${x * 100}% ${y * 100}%` };
  }

  // --- Members and piles ---
  const PLACE_COLORS = ['#86aef8', '#f29683', '#ecca66', '#82cfa5', '#c9a0f0', '#6fcfd8', '#f0a0c4', '#b8d06a', '#e5b088', '#9fb4c8', '#d98be0', '#74c98a', '#f2b84f', '#7f9cf0', '#e58a9a', '#8fd0c0'];
  // Members after the ninth use letters that Sort has no other job for
  const MEMBER_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'Q', 'W', 'E', 'R', 'T', 'Y', 'U'];
  const memberIds = () => session.order.filter((id) => session.members[id]);

  function placeName(to) {
    if (to === GROUP_PILE) return 'Group';
    if (to === SKIP_PILE) return 'Skipped';
    return session.members[to] ? session.members[to].name || 'No name' : 'Unsorted';
  }

  function placeColor(to) {
    if (!to) return 'transparent';
    if (to === GROUP_PILE) return '#d0d0d0';
    if (to === SKIP_PILE) return '#7a7a7a';
    return PLACE_COLORS[session.order.indexOf(to) % PLACE_COLORS.length];
  }

  const scoreText = (m) => (m && normalizeScore(m.score) !== null ? formatRatingDisplay(m.score, 'score') : '');

  // --- Changes, Undo and Redo ---
  const redoStack = [];

  const cardOptions = () => Object.fromEntries(CARD_UNDO_KEYS.map((name) => [name, settings[name]]));

  // Every change goes through here. `once` groups the small steps of one drag or one text field.
  function edit(label, change, once) {
    const before = undoStack.length;
    const top = undoStack[before - 1];
    if (once) pushUndoOnce(once, label);
    else pushUndo(label, session);
    if (undoStack[undoStack.length - 1] !== top) Object.assign(undoStack[undoStack.length - 1], { at: view.at, tab: activeTab, who: view.who, look: cardOptions() });
    redoStack.length = 0;
    change(session);
    scheduleSave();
  }

  function timeTravel(back) {
    const [from, to] = back ? [undoStack, redoStack] : [redoStack, undoStack];
    if (!session) return;
    const step = from.pop();
    if (!step) {
      showDrawerToast(back ? 'Nothing to undo' : 'Nothing to redo', 'info');
      return;
    }
    to.push({ label: step.label, snapshot: JSON.stringify(session), at: view.at, tab: activeTab, who: view.who, look: cardOptions() });
    if (step.look && !sameValue(step.look, cardOptions())) patchSettings(step.look);
    const { revision } = session;
    session = migrateSession(JSON.parse(step.snapshot));
    session.revision = revision;
    if (back) {
      if (step.at) view.at = step.at;
      if (step.who) view.who = step.who;
      // Show the screen where the change was made, so an undo is never invisible
      if (step.tab && isStageScreen(activeTab)) activeTab = step.tab;
    }
    view.picked.clear();
    view.checking = '';
    view.spot = null;
    view.done = !allPictures().some((p) => !p.to);
    scheduleSave();
    showDrawerToast(`${back ? 'Undid' : 'Redid'}: ${step.label}`, 'info');
    renderActiveTab();
  }

  // --- Frame ---
  const headEl = h('header', { className: 'fr-head' });
  const comingEl = h('span', { className: 'fr-coming', role: 'status' });
  const screenEl = h('main', { className: 'fr-screen' });
  const keysEl = h('footer', { className: 'fr-keys' });
  const menuEl = h('div', { className: 'fr-menu', role: 'menu', hidden: true });
  const helpEl = h('dialog', { className: 'fr-dialog', 'aria-label': 'All keys' });
  const findEl = h('dialog', { className: 'fr-dialog fr-find', 'aria-label': 'Find' });
  let dragging = false; // A drag redraws only its own part until it ends

  function buildFrame() {
    topBar.remove();
    tabBar.remove();
    drawer.classList.add('fr');
    drawer.prepend(headEl);
    bodyEl.before(screenEl);
    bodyEl.classList.add('fr-page');
    drawer.append(keysEl, menuEl, helpEl, findEl);
    for (const dialog of [helpEl, findEl]) dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
    wireFind();
    wireMouse();
    addListener(document, 'fullscreenchange', () => {
      if (document.fullscreenElement || !view.full) return;
      view.full = false;
      renderActiveTab();
    });
  }

  function goTo(tab) {
    if (isStageScreen(tab) && !session) tab = 'home';
    if ((tab === 'rate' || tab === 'card') && !ratePeople().length) {
      showDrawerToast('Give someone a picture first', 'info');
      tab = 'sort';
    }
    view.zoom = false;
    view.spot = null;
    if (tab === 'sort') view.done = !allPictures().some((p) => !p.to);
    if (tab === 'card' && view.full) setFullScreen(false);
    activeTab = tab;
    renderActiveTab();
  }

  const nextStep = () => stepOf(session);

  function stageTitle(s) {
    const roster = getRosterById(s.groupId);
    const meta = s.meta || {};
    return {
      song: [meta.song || meta.videoTitle || 'Untitled stage', outfitLabel(s)].filter(Boolean).join(', '),
      where: [roster && roster.name, meta.show, formatStageDate(meta.date)].filter(Boolean).join(', '),
    };
  }

  function drawHead() {
    const inStage = isStageScreen(activeTab) && session;
    const brandBtn = h('button', { className: 'fr-logo', on: { click: () => goTo('home') }, 'aria-label': 'Fit Rater, all stages' }, 'Fit Rater', IS_TEST_COPY && h('em', { text: 'Test' }));
    const tools = h('div', { className: 'fr-tools' }, comingEl);
    if (inStage) {
      const undo = undoStack[undoStack.length - 1];
      const redo = redoStack[redoStack.length - 1];
      tools.append(
        h('button', { className: 'flat', text: 'Undo', disabled: !undo, title: undo ? `Undo ${undo.label} (Z)` : '', on: { click: () => timeTravel(true) } }),
        h('button', { className: 'flat', text: 'Redo', disabled: !redo, title: redo ? `Redo ${redo.label} (Shift+Z)` : '', on: { click: () => timeTravel(false) } })
      );
    } else {
      tools.append(h('button', { className: 'flat', text: 'Open files', on: { click: pickFiles } }));
    }
    tools.append(h('button', { className: 'flat', on: { click: openFind } }, 'Find ', key('/')));
    if (!inStage) {
      const nav = h('nav', { className: 'fr-steps', 'aria-label': 'Pages' }, PAGES.map(([id, label]) =>
        h('button', { text: label, 'aria-current': activeTab === id ? 'page' : null, on: { click: () => goTo(id) } })));
      headEl.className = 'fr-head is-pages';
      headEl.replaceChildren(brandBtn, nav, tools);
      return;
    }
    const { song, where } = stageTitle(session);
    const list = allPictures();
    const left = list.filter((p) => !p.to).length;
    const people = ratePeople();
    const rated = people.filter((id) => normalizeScore(session.members[id].score) !== null).length;
    const count = { sort: left ? `${left} left` : 'done', rate: `${rated} of ${people.length}`, card: '' };
    const steps = h('nav', { className: 'fr-steps', 'aria-label': 'Steps' }, STEPS.map(([id, label]) =>
      h('button', { 'aria-current': activeTab === id ? 'page' : null, on: { click: () => goTo(id) } }, label, count[id] && h('span', { text: count[id] }))));
    const title = h('button', { className: 'fr-what', title: 'Edit the song, show, date and members', 'aria-current': activeTab === 'stage' ? 'page' : null, on: { click: () => goTo('stage') } }, song, ' ', h('span', { className: 'sub', text: where }));
    headEl.className = 'fr-head';
    headEl.replaceChildren(brandBtn, title, steps, tools);
  }

  function drawKeys() {
    const list = { sort: sortKeys, rate: rateKeys, card: cardKeys, home: homeKeys }[activeTab];
    const hints = list ? list() : [['/', 'Find anything', openFind]];
    keysEl.replaceChildren(
      ...hints.map(([k, label, run]) => (run
        ? h('button', { on: { click: run } }, key(k), label)
        : h('span', {}, key(k), label))),
      h('button', { className: 'push', on: { click: openHelp } }, key('?'), 'All keys')
    );
  }

  // Draws the app's own screens. Returns false for a page that still uses the shared panel body.
  function renderAppScreen(token) {
    if (isStageScreen(activeTab) && !session) activeTab = 'home';
    const draw = { home: drawHome, sort: drawSort, rate: drawRate, card: drawCard, stage: drawStage }[activeTab];
    drawer.dataset.screen = activeTab;
    drawer.classList.toggle('is-full', view.full && (activeTab === 'sort' || activeTab === 'rate'));
    if (isStageScreen(activeTab)) refreshGuesses();
    drawHead();
    drawKeys();
    renderStatusBanner();
    renderPageBar();
    closeMenu();
    screenEl.classList.toggle('hidden', !draw);
    bodyEl.classList.toggle('hidden', Boolean(draw));
    if (!draw) return false;
    if (isStageScreen(activeTab) && !picturesReady() && !stagePictures.size) {
      screenEl.replaceChildren(h('p', { className: 'fr-wait', text: 'Loading the pictures…' }));
      return true;
    }
    const scrolls = [...screenEl.querySelectorAll('[data-scroll]')].map((n) => [n.dataset.scroll, n.scrollLeft, n.scrollTop]);
    const focused = shadow.activeElement && shadow.activeElement.dataset.focus;
    draw(token);
    for (const [name, x, y] of scrolls) {
      const node = screenEl.querySelector(`[data-scroll="${name}"]`);
      if (node) [node.scrollLeft, node.scrollTop] = [x, y];
    }
    const again = focused && screenEl.querySelector(`[data-focus="${focused}"]`);
    if (again) again.focus({ preventScroll: true });
    return true;
  }

  function setFullScreen(on) {
    view.full = on;
    if (on && document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {});
    else if (!on && document.fullscreenElement) document.exitFullscreen().catch(() => {});
    renderActiveTab();
  }

  // --- Film strip: buttons are reused, because a stage can have a hundred of them ---
  const stripButtons = new Map();

  function filmStrip(list, { current, scope = [], badge, onPick, draggable, faded }) {
    const inScope = new Set(scope);
    const strip = h('div', { className: 'strip', 'data-scroll': 'strip' }, list.map((p, i) => {
      let b = stripButtons.get(p.id);
      if (!b) {
        b = h('button', { tabindex: '-1' }, h('img', { alt: '', draggable: 'false' }), h('span', { className: 'st' }));
        stripButtons.set(p.id, b);
      }
      // A picture that just came in may still be loading
      if (thumbOf(p.id) && b.firstChild.src !== thumbOf(p.id)) b.firstChild.src = thumbOf(p.id);
      const words = [i && list[i - 1].burst !== p.burst && 'gap', faded && p.to && 'done', inScope.has(p.id) && 'in', blurry.has(p.id) && 'blur'];
      b.className = words.filter(Boolean).join(' ');
      b.style.setProperty('--c', placeColor(p.to));
      b.draggable = Boolean(draggable);
      b.dataset.picture = p.id;
      b.onclick = () => onPick(p.id);
      if (p.id === current) b.setAttribute('aria-current', 'true');
      else b.removeAttribute('aria-current');
      b.setAttribute('aria-label', `Picture ${i + 1}${p.to ? `, ${placeName(p.to)}` : ''}`);
      b.lastChild.textContent = badge(p);
      return b;
    }));
    queueMicrotask(() => {
      const now = strip.querySelector('[aria-current]');
      if (now) strip.scrollLeft = now.offsetLeft - strip.clientWidth / 2 + now.offsetWidth / 2;
    });
    return strip;
  }

  // The big picture, with click to zoom and move to look around
  function stageBox(id, { extras = [], canZoom = true } = {}) {
    const box = h('div', { className: `shot ${view.zoom && canZoom ? 'zoom' : ''}` });
    const picture = stagePictures.get(id);
    if (!picture || picture.missing) box.append(h('p', { className: 'fr-wait', text: 'This picture is not stored in this browser.' }));
    else {
      const img = bigPicture(id);
      img.alt = 'The picture you are looking at';
      img.style.transformOrigin = view.zoomAt;
      box.append(img);
      if (canZoom) {
        const lookAt = (e) => {
          const r = box.getBoundingClientRect();
          view.zoomAt = `${((e.clientX - r.left) / r.width) * 100}% ${((e.clientY - r.top) / r.height) * 100}%`;
          img.style.transformOrigin = view.zoomAt;
        };
        img.onclick = (e) => {
          view.zoom = !view.zoom;
          lookAt(e);
          box.classList.toggle('zoom', view.zoom);
        };
        box.addEventListener('pointermove', (e) => { if (view.zoom) lookAt(e); });
      }
    }
    box.append(...extras.filter(Boolean));
    return box;
  }

  // --- Menu at the pointer ---
  function openMenu(e, title, items) {
    e.preventDefault();
    menuEl.replaceChildren(
      title ? h('p', { className: 'sub', text: title }) : '',
      ...items.filter(Boolean).map(([label, run, hint, color]) =>
        h('button', { role: 'menuitem', style: color ? { '--c': color, '--k': '#161616' } : {}, on: { click: () => { closeMenu(); run(); } } }, label, hint && key(hint)))
    );
    menuEl.hidden = false;
    menuEl.style.left = `${Math.max(4, Math.min(e.clientX, window.innerWidth - menuEl.offsetWidth - 8))}px`;
    menuEl.style.top = `${Math.max(4, Math.min(e.clientY, window.innerHeight - menuEl.offsetHeight - 8))}px`;
  }

  function closeMenu() {
    menuEl.hidden = true;
  }

  // --- All keys ---
  function openHelp() {
    const table = (title, rows) => h('section', {}, h('h3', { text: title }), h('dl', {}, rows.map(([k, text]) => [h('dt', {}, k.split(' or ').map((x, i) => [i ? ' or ' : '', key(x)])), h('dd', { text })])));
    helpEl.replaceChildren(
      h('div', { className: 'row' }, h('h2', { text: 'All keys' }), h('button', { className: 'push', text: 'Close', on: { click: () => helpEl.close() } })),
      h('div', { className: 'fr-helpgrid' },
        table('Sort', [['Enter', 'Yes to the guess'], ['C', 'Check all guesses, one member at a time'], ['1 to 9', 'Give the outlined pictures to a member'], ['Shift + number', 'Only this shot, or the whole burst when bursts are off'], ['0', 'Group picture'], ['X', 'Skip. Skipped pictures are kept'], ['← or →', 'Shot by shot'], ['↑ or ↓', 'Burst by burst'], ['Space', 'Put it on the card'], ['B', 'Whole bursts on or off'], ['G', 'Grid, to select many at once'], ['Backspace', 'Back to unsorted']]),
        table('Rate', [['1 to 0', 'Score. 0 is 10'], ['8 then 5', 'Makes 8.5'], ['↑ or ↓', 'Half a point'], ['← or →', 'Pictures of this member'], ['Space', 'Put it on the card'], ['M', 'Make it the main picture'], ['C', 'Compare two pictures'], ['V', 'See all pictures'], ['Q to K', 'Tags'], ['L', 'Favorite'], ['N', 'Note'], ['Backspace', 'Clear the score']]),
        table('Card', [['P', 'All presets'], ['R', 'Shuffle'], ['← or →', 'Other presets, or other pictures for the one you clicked'], ['1 to 5', 'Pictures of each member'], ['M', 'Trade places or move freely'], ['A', 'Add text'], ['Del', 'Hide or take off what you clicked'], ['Arrows', 'Move it a little. Shift moves it more'], ['+ or -', 'Bigger or smaller'], ['[ or ]', 'To the back or front'], ['T', 'Group picture on top'], ['O', 'One card per member'], ['Enter', 'Copy the picture'], ['S', 'Save the PNG']]),
        table('Everywhere', [['Enter', 'The next step'], ['Z', 'Undo'], ['Shift + Z', 'Redo'], ['F', 'Full screen'], ['/ or Ctrl + K', 'Find anything'], ['Esc', 'Back out of what is open']])),
      h('p', { className: 'sub', text: 'Click a picture to zoom in. Right-click it for a menu. Drag pictures from the strip or the grid onto a member. On the card, drag to trade places and click anything to change it.' })
    );
    helpEl.showModal();
  }

  // --- Find ---
  const findBox = h('input', { type: 'text', className: 'fr-findbox', placeholder: 'Type a member, a stage or an action', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Find' });
  const foundEl = h('div', { className: 'fr-found' });
  let findStages = [];
  let found = [];
  let foundAt = 0;

  function findActions() {
    const list = [];
    const add = (label, run, hint = '') => list.push({ label, run, hint });
    if (session) {
      const inStep = (tab, run) => () => { goTo(tab); if (activeTab === tab) run(); };
      for (const id of ratePeople()) add(`Rate ${placeName(id)}`, inStep('rate', () => showPerson(id)));
      memberIds().forEach((id, i) => add(`Send to ${placeName(id)}`, () => { if (activeTab !== 'sort') goTo('sort'); else sortTo(id); }, MEMBER_KEYS[i]));
      const blurryLeft = allPictures().filter((p) => !p.to && blurry.has(p.id)).length;
      if (blurryLeft) add(`Skip ${blurryLeft} blurry pictures`, inStep('sort', skipBlurry));
      add('Go to Sort', () => goTo('sort'));
      add('Go to Rate', () => goTo('rate'));
      add('Go to Card', () => goTo('card'));
      add('Edit song, show, date and members', () => goTo('stage'));
      add('Grid of all pictures', inStep('sort', () => showGrid(true)), 'G');
      add('All card presets', inStep('card', () => openGallery()), 'P');
      add('Shuffle the card', inStep('card', shuffle), 'R');
      for (const v of everyVersion()) add(`Card: ${v.name}`, inStep('card', () => useVersion(v)));
      add('One card per member', inStep('card', () => setCard({ cardEach: !settings.cardEach })), 'O');
      add('Move things freely on the card', inStep('card', () => setFree(true)), 'M');
      add('Add text to the card', inStep('card', addText), 'A');
      add('Add a picture to the card', inStep('card', () => { view.spot = { kind: 'add' }; renderActiveTab(); }));
      add('Copy the card', inStep('card', copyCard), 'Enter');
      add('Save the card as PNG', inStep('card', saveCard), 'S');
      add('Full screen', () => setFullScreen(!view.full), 'F');
      add('Undo', () => timeTravel(true), 'Z');
      add('Redo', () => timeTravel(false), 'Shift + Z');
    }
    for (const [id, label] of PAGES) add(`Open ${label}`, () => goTo(id));
    add('Open files', pickFiles);
    add('Back up everything', () => goTo('settings'));
    add('All keys', openHelp, '?');
    for (const s of findStages) {
      const { song, where } = stageTitle(s);
      add(`Stage: ${[song, where].filter(Boolean).join(', ')}`, () => openSavedSession(s.videoId));
    }
    return list;
  }

  function drawFound() {
    const words = normalizeText(findBox.value).split(' ').filter(Boolean);
    found = findActions().filter(({ label }) => words.every((w) => normalizeText(label).includes(w))).slice(0, 60);
    foundAt = clamp(foundAt, 0, Math.max(0, found.length - 1));
    foundEl.replaceChildren(...(found.length
      ? found.map((f, i) => h('button', { className: i === foundAt ? 'on' : '', tabindex: '-1', on: { click: () => runFound(i) } }, h('span', { text: f.label }), f.hint && key(f.hint)))
      : [h('p', { className: 'sub', text: 'Nothing matches.' })]));
    const on = foundEl.querySelector('.on');
    if (on) on.scrollIntoView({ block: 'nearest' });
  }

  function runFound(i) {
    findEl.close();
    if (found[i]) found[i].run();
  }

  function openFind() {
    findBox.value = '';
    foundAt = 0;
    drawFound();
    findEl.showModal();
    findBox.focus();
    SessionStore.listSessions().then((all) => {
      findStages = all.filter((s) => !isUntouchedSession(s));
      if (findEl.open) drawFound();
    }).catch(() => {});
  }

  function wireFind() {
    findEl.append(findBox, foundEl);
    findBox.addEventListener('input', () => { foundAt = 0; drawFound(); });
    findBox.addEventListener('keydown', (e) => {
      const by = { ArrowDown: 1, ArrowUp: -1 }[e.code];
      if (by && found.length) {
        foundAt = (foundAt + by + found.length) % found.length;
        drawFound();
      } else if (e.code === 'Enter' || e.code === 'NumpadEnter') runFound(foundAt);
      else return;
      e.preventDefault();
    });
  }

  // --- Mouse: dragging pictures onto a member, and closing menus ---
  let draggedPictures = null;

  function wireMouse() {
    const memberAt = (e) => draggedPictures && e.target.closest && e.target.closest('[data-place]');
    const unmark = (but) => {
      for (const n of screenEl.querySelectorAll('.over')) if (n !== but) n.classList.remove('over');
    };
    drawer.addEventListener('click', (e) => {
      if (!e.composedPath().includes(menuEl)) closeMenu();
      // A clicked button would otherwise answer Space and Enter instead of the screen
      const button = e.detail > 0 && e.target.closest && e.target.closest('button, summary');
      if (button && [headEl, screenEl, keysEl].some((part) => part.contains(button))) button.blur();
    });
    screenEl.addEventListener('dragstart', (e) => {
      const from = e.target.closest && e.target.closest('[data-picture]');
      draggedPictures = from && activeTab === 'sort' ? picturesToDrag(from.dataset.picture) : null;
      if (!draggedPictures) {
        e.preventDefault();
        return;
      }
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', plural(draggedPictures.length, 'picture'));
    });
    screenEl.addEventListener('dragover', (e) => {
      const to = memberAt(e);
      unmark(to);
      if (!to) return;
      e.preventDefault();
      to.classList.add('over');
    });
    screenEl.addEventListener('drop', (e) => {
      const to = memberAt(e);
      if (to) {
        e.preventDefault();
        putPictures(to.dataset.place, draggedPictures);
      }
      draggedPictures = null;
      unmark();
    });
    screenEl.addEventListener('dragend', () => {
      draggedPictures = null;
      unmark();
    });
  }

  // --- Keys ---
  function handleAppKeys(event) {
    if (helpEl.open || findEl.open) return;
    const target = event.composedPath()[0];
    const typing = target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) && !/^(range|checkbox|radio|color|button)$/.test(target.type);
    const { code } = event;
    const done = (run) => {
      event.preventDefault();
      event.stopPropagation();
      run();
    };
    if ((event.ctrlKey || event.metaKey) && code === 'KeyK') return done(openFind);
    if (typing) {
      if (code === 'Escape' && target.dataset.focus === 'preset-search' && target.value) return; // It clears itself first
      const word = activeTab === 'card' && /^word-/.test(target.dataset.focus || '');
      if (word && (code === 'Escape' || (code === 'Enter' && target.tagName === 'INPUT'))) done(dropPick);
      else if (code === 'Escape' || (code === 'Enter' && target.dataset.focus === 'note')) done(() => target.blur());
      return;
    }
    if (event.ctrlKey || event.metaKey) {
      if (code === 'KeyZ' && session) done(() => timeTravel(!event.shiftKey));
      else if (code === 'KeyY' && session) done(() => timeTravel(false));
      else if (code === 'KeyA' && activeTab === 'sort' && view.grid) done(pickAll);
      return;
    }
    if (event.altKey) return;
    if (event.key === '?') return done(openHelp);
    if (event.key === '/') return done(openFind);
    if (code === 'Escape') {
      const back = !menuEl.hidden ? closeMenu : escapeFrom();
      if (back) done(back);
      return;
    }
    if (target && target.type === 'range' && /^Arrow/.test(code)) return;
    const onButton = target && /^(BUTTON|A|SUMMARY)$/.test(target.tagName);
    if (onButton && (code === 'Enter' || code === 'Space')) return;
    if (activeTab === 'home') {
      if (code === 'Enter' && homeNext) done(homeNext);
      return;
    }
    if (!isStageScreen(activeTab)) return;
    if (code === 'KeyZ') return done(() => timeTravel(!event.shiftKey));
    const run = { sort: sortKey, rate: rateKey, card: cardKey, stage: stageKey }[activeTab](event, code);
    if (run && (!event.repeat || /^Arrow/.test(code))) done(run);
    else if (run) event.preventDefault();
  }

  // What Escape does here, or null
  function escapeFrom() {
    if (view.spot) return () => { view.spot = null; renderActiveTab(); };
    if (activeTab === 'card' && view.gallery) return () => openGallery(false);
    if (view.zoom) return () => { view.zoom = false; renderActiveTab(); };
    if (view.full) return () => setFullScreen(false);
    if (activeTab === 'sort' && view.checking) return stopChecking;
    if (activeTab === 'sort' && view.grid) return view.picked.size ? () => { view.picked.clear(); renderActiveTab(); } : () => showGrid(false);
    if (activeTab === 'rate' && view.look !== 'one') return () => { view.look = 'one'; renderActiveTab(); };
    if (activeTab === 'stage') return () => goTo(nextStep() === 'stage' ? 'home' : nextStep());
    return null;
  }

  const digitOf = (code) => {
    const m = /^(?:Digit|Numpad)([0-9])$/.exec(code);
    return m ? Number(m[1]) : null;
  };

  // The userscript calls these when a stage opens or closes
  function closeAppViews() {
    resetView();
    redoStack.length = 0;
    enhancePendingPreview = null;
    forgetPictures();
  }

  // =========================================================================
  // App only: runs the face finder beside the app, and shows its guesses on Sort.
  // The descriptions of faces stay in memory and are gone when the stage is closed.
  // =========================================================================
  const looks = new Map(); // Picture id to its faces, see who.js
  let guesses = new Map();
  let guessedFor = '';
  let faceWorker = null;
  let findingFaces = false;
  let facesFailed = false;
  let refused = new Set(); // `picture member` pairs you said no to
  let stageFaceBank = {}; // Normalized member name -> saved 128-d face descriptors for the current group
  let stageFaceBankFor = '';
  let loadingFaceBankFor = '';
  let bankEpoch = 0;
  let bankSaveTimer = null;
  let forgottenHere = new Set(); // `group member` or `group` whose faces you erased, so the open stage doesn't save them again

  // Separate local-only IndexedDB database so cross-stage face memory never bumps the main DB schema
  const FACE_DB_NAME = 'kpop-fit-rater-faces';
  const FACE_STORE = 'groups';
  const FaceBank = {
    open() {
      return new Promise((resolve, reject) => {
        const req = indexedDB.open(FACE_DB_NAME, 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(FACE_STORE)) db.createObjectStore(FACE_STORE, { keyPath: 'groupId' });
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error || new Error('Could not open face memory'));
      });
    },
    async load(groupId) {
      if (!groupId || typeof indexedDB === 'undefined') return {};
      const db = await this.open();
      try {
        return await new Promise((resolve) => {
          const req = db.transaction(FACE_STORE, 'readonly').objectStore(FACE_STORE).get(groupId);
          req.onsuccess = () => resolve((req.result && req.result.members) || {});
          req.onerror = () => resolve({});
        });
      } finally {
        db.close();
      }
    },
    async save(groupId, members) {
      if (!groupId || typeof indexedDB === 'undefined') return;
      const db = await this.open();
      try {
        await new Promise((resolve, reject) => {
          const tx = db.transaction(FACE_STORE, 'readwrite');
          tx.objectStore(FACE_STORE).put({ groupId, members, updatedAt: Date.now() });
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error || new Error('Could not save face memory'));
        });
      } finally {
        db.close();
      }
    },
    async listAll() {
      if (typeof indexedDB === 'undefined') return [];
      const db = await this.open();
      try {
        return await new Promise((resolve) => {
          const req = db.transaction(FACE_STORE, 'readonly').objectStore(FACE_STORE).getAll();
          req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
          req.onerror = () => resolve([]);
        });
      } finally {
        db.close();
      }
    },
    async remove(groupId) {
      if (!groupId || typeof indexedDB === 'undefined') return;
      const db = await this.open();
      try {
        await new Promise((resolve, reject) => {
          const tx = db.transaction(FACE_STORE, 'readwrite');
          tx.objectStore(FACE_STORE).delete(groupId);
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error || new Error('Could not remove saved faces'));
        });
      } finally {
        db.close();
      }
    },
    async clear() {
      if (typeof indexedDB === 'undefined') return;
      const db = await this.open();
      try {
        await new Promise((resolve, reject) => {
          const tx = db.transaction(FACE_STORE, 'readwrite');
          tx.objectStore(FACE_STORE).clear();
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error || new Error('Could not clear face memory'));
        });
      } finally {
        db.close();
      }
    },
  };

  let faceScanProgress = null; // { done, total } while findFaces is actively scanning
  const faceScanStatus = () => (findingFaces && faceScanProgress && faceScanProgress.total > 0 ? faceScanProgress : null);

  function sessionBankForGuessing() {
    if (!settings.rememberFaces || !session || !stageFaceBankFor || stageFaceBankFor !== session.groupId) return {};
    const group = Array.isArray(rosters) ? rosters.find((r) => r.id === session.groupId) : null;
    const out = {};
    for (const id of memberIds()) {
      const name = placeName(id);
      const keys = [nameKey(name)];
      const member = keys[0] && group && Array.isArray(group.members)
        ? group.members.find((m) => nameKey(m.name) === keys[0] || (Array.isArray(m.aliases) && m.aliases.some((a) => nameKey(a) === keys[0])))
        : null;
      if (member) {
        keys.push(nameKey(member.name));
        if (Array.isArray(member.aliases)) for (const a of member.aliases) keys.push(nameKey(a));
      }
      const seen = new Set();
      const combined = [];
      for (const k of keys) {
        if (!k || seen.has(k) || !Array.isArray(stageFaceBank[k])) continue;
        seen.add(k);
        for (const d of stageFaceBank[k]) combined.push(d);
      }
      if (combined.length) out[id] = combined.slice(-MAX_SAVED_FACES);
    }
    return out;
  }

  function scheduleSaveFaceBank(list) {
    if (!settings.rememberFaces || !session || !session.groupId || !looks.size) return;
    const groupId = session.groupId;
    if (stageFaceBankFor !== groupId) {
      ensureFaceBank().then(() => {
        if (session && session.groupId === groupId && stageFaceBankFor === groupId) showGuesses();
      });
      return;
    }
    if (forgottenHere.has('*') || forgottenHere.has(groupId)) return;
    const byName = {};
    const idToName = {};
    for (const id of memberIds()) {
      const k = nameKey(placeName(id));
      if (k && !forgottenHere.has(`${groupId} ${k}`)) idToName[id] = k;
    }
    const mergedById = mergeFaceBank(sessionBankForGuessing(), list, looks);
    let hasAny = false;
    for (const [id, desc] of Object.entries(mergedById)) {
      const k = idToName[id];
      if (!k || !desc.length) continue;
      byName[k] = desc;
      hasAny = true;
    }
    if (!hasAny) return;
    stageFaceBank = { ...stageFaceBank, ...byName };
    const snapshot = { ...stageFaceBank };
    if (bankSaveTimer !== null) cancelTimer(bankSaveTimer);
    bankSaveTimer = trackTimeout(() => {
      bankSaveTimer = null;
      FaceBank.save(groupId, snapshot).catch(() => {});
    }, 600);
  }

  async function ensureFaceBank() {
    if (!settings.rememberFaces || !session || !session.groupId) return;
    const groupId = session.groupId;
    if (stageFaceBankFor === groupId || loadingFaceBankFor === groupId) return;
    const epoch = bankEpoch;
    loadingFaceBankFor = groupId;
    try {
      const loaded = await FaceBank.load(groupId).catch(() => ({}));
      if (epoch === bankEpoch && session && session.groupId === groupId) {
        stageFaceBank = loaded || {};
        stageFaceBankFor = groupId;
        guessedFor = '';
      }
    } finally {
      if (loadingFaceBankFor === groupId) loadingFaceBankFor = '';
    }
  }

  async function forgetGroupFaces(groupId) {
    if (!groupId) return;
    bankEpoch++;
    forgottenHere.add(groupId);
    if (stageFaceBankFor === groupId) {
      if (bankSaveTimer !== null) {
        cancelTimer(bankSaveTimer);
        bankSaveTimer = null;
      }
      stageFaceBank = {};
      stageFaceBankFor = '';
      guessedFor = '';
    }
    await FaceBank.remove(groupId);
  }

  async function forgetMemberFaces(groupId, memberKey) {
    if (!groupId || !memberKey) return;
    bankEpoch++;
    forgottenHere.add(`${groupId} ${memberKey}`);
    if (stageFaceBankFor === groupId && bankSaveTimer !== null) {
      cancelTimer(bankSaveTimer);
      bankSaveTimer = null;
    }
    const existing = await FaceBank.load(groupId).catch(() => ({}));
    const next = { ...existing };
    delete next[memberKey];
    const remaining = Object.values(next).reduce((sum, list) => sum + (Array.isArray(list) ? list.length : 0), 0);
    if (remaining > 0) await FaceBank.save(groupId, next);
    else await FaceBank.remove(groupId);
    if (stageFaceBankFor === groupId) {
      stageFaceBank = remaining > 0 ? next : {};
      if (remaining === 0) stageFaceBankFor = '';
      guessedFor = '';
    }
  }

  async function mergeMemberFaces(groupId, fromKey, toKey) {
    if (!groupId || !fromKey || !toKey || fromKey === toKey) return 0;
    bankEpoch++;
    forgottenHere.add(`${groupId} ${fromKey}`);
    if (stageFaceBankFor === groupId && bankSaveTimer !== null) {
      cancelTimer(bankSaveTimer);
      bankSaveTimer = null;
    }
    const existing = await FaceBank.load(groupId).catch(() => ({}));
    const fromList = Array.isArray(existing[fromKey]) ? existing[fromKey] : [];
    if (!fromList.length) return 0;
    const isDescriptor = (d) => Array.isArray(d) && d.length === 128 && d.every((n) => typeof n === 'number' && Number.isFinite(n));
    const current = Array.isArray(existing[toKey]) ? existing[toKey].filter(isDescriptor) : [];
    let added = 0;
    for (const d of fromList.filter(isDescriptor)) {
      if (current.some((old) => faceGap(old, d) < SAME_FACE_GAP)) continue;
      current.push(d);
      added++;
    }
    const next = { ...existing };
    delete next[fromKey];
    if (current.length) next[toKey] = current.slice(-MAX_SAVED_FACES);
    await FaceBank.save(groupId, next);
    if (stageFaceBankFor === groupId) {
      stageFaceBank = next;
      guessedFor = '';
    }
    return added;
  }

  async function exportFaceBank() {
    const rows = await FaceBank.listAll();
    const groups = {};
    for (const row of rows) {
      if (!row || !row.groupId || !plainObject(row.members)) continue;
      const count = Object.values(row.members).reduce((sum, list) => sum + (Array.isArray(list) ? list.length : 0), 0);
      if (count > 0) groups[row.groupId] = row.members;
    }
    if (!Object.keys(groups).length) {
      logStatus('No saved faces to export yet.', 'info');
      return;
    }
    const blob = new Blob([JSON.stringify({ version: 1, groups }, null, 2)], { type: 'application/json' });
    const url = makeObjectUrl(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'fit-rater-faces.json';
    a.click();
    trackTimeout(() => revokeObjectUrl(url), 1000);
    logStatus(`Exported saved faces for ${plural(Object.keys(groups).length, 'group')}.`, 'ok');
  }

  async function importFaceBank(file) {
    const parsed = JSON.parse(await file.text());
    const groups = plainObject(parsed && parsed.groups) ? parsed.groups : null;
    if (!groups) throw new Error('Expected a saved faces JSON file.');
    const isDescriptor = (d) => Array.isArray(d) && d.length === 128 && d.every((n) => typeof n === 'number' && Number.isFinite(n));
    let importedGroups = 0;
    for (const [groupId, members] of Object.entries(groups)) {
      if (!groupId || !plainObject(members)) continue;
      const existing = await FaceBank.load(groupId).catch(() => ({}));
      const merged = { ...existing };
      let changed = false;
      for (const [memberKey, list] of Object.entries(members)) {
        if (!memberKey || !Array.isArray(list)) continue;
        const clean = list.filter(isDescriptor);
        if (!clean.length) continue;
        const current = Array.isArray(merged[memberKey]) ? [...merged[memberKey]] : [];
        let addedHere = 0;
        for (const d of clean) {
          if (current.some((old) => faceGap(old, d) < SAME_FACE_GAP)) continue;
          current.push(d);
          addedHere++;
        }
        if (addedHere > 0) {
          merged[memberKey] = current.slice(-MAX_SAVED_FACES);
          changed = true;
        }
      }
      if (changed) {
        bankEpoch++;
        if (stageFaceBankFor === groupId && bankSaveTimer !== null) {
          cancelTimer(bankSaveTimer);
          bankSaveTimer = null;
        }
        await FaceBank.save(groupId, merged);
        if (stageFaceBankFor === groupId) {
          stageFaceBank = merged;
          guessedFor = '';
        }
        importedGroups++;
      }
    }
    return importedGroups;
  }

  async function clearSavedFaces() {
    bankEpoch++;
    forgottenHere.add('*');
    if (bankSaveTimer !== null) {
      cancelTimer(bankSaveTimer);
      bankSaveTimer = null;
    }
    stageFaceBank = {};
    stageFaceBankFor = '';
    guessedFor = '';
    await FaceBank.clear();
  }

  // Looking for faces keeps the graphics card busy, so away from Sort it waits until your hands are still
  const FACE_PAUSE = 2500;
  let lastTouch = 0;
  for (const type of ['keydown', 'pointerdown', 'pointermove', 'wheel']) window.addEventListener(type, () => { lastTouch = Date.now(); }, { capture: true, passive: true });

  async function waitForStillHands() {
    while (activeTab !== 'sort' && Date.now() - lastTouch < FACE_PAUSE) await new Promise((resolve) => setTimeout(resolve, 400));
  }

  function forgetFaces() {
    looks.clear();
    guesses = new Map();
    guessedFor = '';
    refused = new Set();
    forgottenHere = new Set();
    stageFaceBank = {};
    stageFaceBankFor = '';
    if (bankSaveTimer !== null) {
      cancelTimer(bankSaveTimer);
      bankSaveTimer = null;
    }
  }

  function askFaceWorker(id, image) {
    if (!faceWorker) faceWorker = new Worker('who/worker.js');
    return new Promise((resolve, reject) => {
      faceWorker.onmessage = ({ data }) => { if (data.id === id) (data.error ? reject(new Error(data.error)) : resolve(data.faces)); };
      faceWorker.onerror = (e) => reject(new Error(e.message || 'it could not start'));
      faceWorker.postMessage({ id, image }, [image]);
    });
  }

  function stopFaceWorker() {
    if (faceWorker) faceWorker.terminate();
    faceWorker = null;
  }

  // Descriptions are only needed while there is something to guess. Otherwise the saved places are enough.
  function picturesToLookAt() {
    if (!session) return [];
    const list = allPictures();
    const guessing = list.some((p) => !p.to);
    const saved = session.faces || {};
    const at = Math.max(0, list.findIndex((p) => p.id === view.at));
    return [...list.slice(at), ...list.slice(0, at)]
      .filter((p) => !looks.has(p.id) && (guessing || !saved[p.id]) && (stagePictures.get(p.id) || {}).blob)
      .map((p) => p.id);
  }

  async function findFaces() {
    if (findingFaces || facesFailed || !settings.guessWho || !session) return;
    const forStage = session.videoId;
    const isSame = () => session && session.videoId === forStage && settings.guessWho;
    findingFaces = true;
    faceScanProgress = null;
    let drawnAt = Date.now();
    try {
      await ensureFaceBank();
      if (!isSame()) return;
      let done = 0;
      let total = picturesToLookAt().length;
      if (total > 0) faceScanProgress = { done, total };
      for (let next = picturesToLookAt(); next.length; next = isSame() ? picturesToLookAt() : []) {
        total = Math.max(total, done + next.length);
        faceScanProgress = { done, total };
        const [id] = next;
        await waitForStillHands();
        if (!isSame()) break;
        const entry = stagePictures.get(id);
        const image = entry && entry.blob ? await createImageBitmap(entry.blob).catch(() => null) : null;
        const faces = image ? await askFaceWorker(id, image) : [];
        if (!isSame()) break;
        looks.set(id, onePerFace(faces));
        done++;
        faceScanProgress = { done, total };
        // A quick look at the one on screen, the rest a few at a time
        if (id === view.at || Date.now() - drawnAt > 1500) {
          drawnAt = Date.now();
          showGuesses(true);
        }
      }
    } catch (err) {
      facesFailed = true;
      logStatus(`Guessing members doesn't work here: ${err.message}. Sorting works as before.`, 'warn');
    } finally {
      faceScanProgress = null;
      findingFaces = false;
      if (facesFailed) stopFaceWorker();
    }
    if (session && session.videoId !== forStage) findFaces();
    else {
      stopFaceWorker(); // It holds a lot of memory
      if (session) showGuesses(true);
    }
  }

  function showGuesses(forceSort = false) {
    const changed = refreshGuesses();
    if ((!changed && !(forceSort && activeTab === 'sort')) || !isStageScreen(activeTab) || isTypingInDrawer() || dragging) return;
    // A redraw while someone picks pictures or edits the card would get in the way
    if (activeTab === 'sort' ? !view.zoom && !(view.grid && view.picked.size) : activeTab === 'card' && !view.spot) renderActiveTab();
  }

  // Works the guesses out again when pictures were sorted or looked at. Returns whether anything changed.
  function refreshGuesses() {
    if (!session || !settings.guessWho || (!looks.size && !guesses.size)) return false;
    const list = allPictures();
    const bank = sessionBankForGuessing();
    const bankCount = Object.values(bank).reduce((sum, items) => sum + items.length, 0);
    const now = `${session.videoId} ${settings.guessLimit} ${Boolean(settings.rememberFaces)} ${bankCount} ${looks.size} ${refused.size} ${list.map((p) => `${p.id}:${p.to}`).join()}`;
    if (now === guessedFor) return false;
    guessedFor = now;
    guesses = guessPlaces(list, looks, refused, faceLimitFor(settings.guessLimit), bank);
    session.faces = { ...session.faces, ...facePlaces(list, looks) }; // Goes along with the next save
    scheduleSaveFaceBank(list);
    return true;
  }

  const guessFor = (id) => (settings.guessWho && guesses.get(id) ? guesses.get(id).to : '');

  function guessHint(id) {
    if (!settings.guessWho || !id) return '';
    const pic = allPictures().find((p) => p.id === id);
    if (pic && pic.to) return '';
    const g = guesses.get(id);
    if (g) {
      if (g.to === GROUP_PILE) return 'Guess: Group (wide shot)';
      const how = g.gap < 0.42 ? 'strong match' : 'possible match';
      return `Guess: ${placeName(g.to)} (${how})`;
    }
    if (!looks.has(id)) return '';
    const faces = looks.get(id) || [];
    if (!faces.length) return 'No face found';
    return faces.length > 1 ? `${faces.length} faces · no clear match` : 'No clear match';
  }

  function acceptGuess() {
    const to = guessFor(view.at);
    const now = allPictures().find((p) => p.id === view.at);
    if (to && now && !now.to) sortTo(to);
  }

  // --- Checking all guesses for one member at a time ---
  function guessGroups() {
    const open = allPictures().filter((p) => !p.to && guessFor(p.id));
    return [...memberIds(), GROUP_PILE].map((to) => [to, open.filter((p) => guessFor(p.id) === to).map((p) => p.id)]).filter(([, ids]) => ids.length);
  }

  function checkGuesses(to = (guessGroups()[0] || [])[0]) {
    const [, ids] = guessGroups().find(([id]) => id === to) || [];
    if (!ids) {
      view.checking = '';
      showGrid(false);
      if (!view.done) landAfter([]);
      renderActiveTab();
      return;
    }
    view.grid = true;
    view.checking = to;
    view.zoom = false;
    view.checkIds = ids;
    view.picked = new Set(ids);
    renderActiveTab();
  }

  function acceptChecked() {
    const to = view.checking;
    const yes = view.checkIds.filter((id) => view.picked.has(id));
    for (const id of view.checkIds) if (!view.picked.has(id)) refused.add(`${id} ${to}`);
    if (yes.length) putPictures(to, yes);
    refreshGuesses();
    checkGuesses();
  }

  function stopChecking() {
    view.checking = '';
    showGrid(false);
  }

  // =========================================================================
  // App only: draws the export and comparison cards
  // =========================================================================
  function roundRectPath(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }

  function truncateText(ctx, text, maxWidth) {
    if (maxWidth <= 0) return '';
    const s = String(text || '');
    if (ctx.measureText(s).width <= maxWidth) return s;
    const chars = Array.from(s); // Preserve surrogate pairs / emoji
    const ellipsis = '…';
    let lo = 0;
    let hi = chars.length;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      if (ctx.measureText(chars.slice(0, mid).join('') + ellipsis).width <= maxWidth) lo = mid;
      else hi = mid - 1;
    }
    return chars.slice(0, lo).join('') + ellipsis;
  }

  async function renderCard(session, settings, rosterName, { scale = 1, small = false } = {}) {
    await loadCardFont(settings.cardFont);
    if (document.fonts && document.fonts.ready) {
      await document.fonts.ready;
    }

    const orderedMembers = session.order
      .map((id) => {
        const m = session.members[id];
        return m ? { id, ...m } : null;
      })
      .filter(Boolean);

    const visibleMembers = settings.includeMissing
      ? orderedMembers
      : orderedMembers.filter((m) => Boolean(m.frameId));

    setTierCuts(settings.tierCuts);
    const theme = gridTheme(settings);
    const layout = solveGrid(visibleMembers.length, cardShape(settings), settings.cardColumns);
    const { preset } = layout;
    const tiles = placeTiles(layout.tiles, visibleMembers.map((m) => m.id), settings, preset.width, preset.height);

    const canvas = document.createElement('canvas');
    canvas.width = preset.width * scale;
    canvas.height = preset.height * scale;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Card Canvas 2D context unavailable.');
    ctx.scale(scale, scale);
    ctx.imageSmoothingQuality = 'high';
    wireCanvas(ctx, settings);

    // Background gradient
    const bgGrad = ctx.createLinearGradient(0, 0, preset.width, preset.height);
    theme.bg.forEach((color, i) => bgGrad.addColorStop(i / 2, color));
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, preset.width, preset.height);
    const pictures = await loadCardPictures(session, visibleMembers.map((m) => m.id), settings, small);
    drawPattern(ctx, settings.cardPattern, preset.width, preset.height, { ink: theme.text, accent: theme.accent }, (settings.cardPatternPower || 100) / 100, firstPicture(pictures));

    // Optional card accent frame
    const accentFrame = normalizeAccentFrame(settings.cardAccentFrame);
    if (accentFrame === 'glow') {
      const glow = ctx.createRadialGradient(
        preset.width * 0.5, preset.height * 0.1, 40,
        preset.width * 0.5, preset.height * 0.5, preset.height * 0.72
      );
      glow.addColorStop(0, theme.isLight ? 'rgba(255, 255, 255, 0.25)' : 'rgba(255, 255, 255, 0.08)');
      glow.addColorStop(1, theme.isLight ? 'rgba(0, 0, 0, 0.06)' : 'rgba(0, 0, 0, 0.28)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, preset.width, preset.height);
      ctx.save();
      roundRectPath(ctx, 14, 14, preset.width - 28, preset.height - 28, 22);
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = theme.accent;
      ctx.globalAlpha = 0.65;
      ctx.stroke();
      ctx.restore();
    } else if (accentFrame === 'thin') {
      ctx.save();
      roundRectPath(ctx, 14, 14, preset.width - 28, preset.height - 28, 20);
      ctx.lineWidth = 2;
      ctx.strokeStyle = theme.line;
      ctx.stroke();
      ctx.restore();
    } else if (accentFrame === 'double') {
      ctx.save();
      roundRectPath(ctx, 12, 12, preset.width - 24, preset.height - 24, 22);
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = theme.accent;
      ctx.globalAlpha = 0.55;
      ctx.stroke();
      roundRectPath(ctx, 20, 20, preset.width - 40, preset.height - 40, 16);
      ctx.lineWidth = 1;
      ctx.strokeStyle = theme.line;
      ctx.globalAlpha = 0.9;
      ctx.stroke();
      ctx.restore();
    }

    const stats = computeSessionRatings(orderedMembers);
    const avgText = stats.average !== null ? `AVG ${stats.average.toFixed(1)}` : 'UNRATED';

    // Header
    const padX = preset.margin + 4;
    const groupTitle = rosterName || session.groupId || 'K-Pop Fit Rater';
    const songTitle = (session.meta && session.meta.song) || '';
    const isSquare = cardShape(settings) === '1:1';

    ctx.textBaseline = 'top';
    ctx.fillStyle = theme.text;
    ctx.font = `800 ${isSquare ? 40 : 48}px ${FONT_STACK}`;
    const showAverage = settings.showAverage && settings.showScores;
    const avgMeasure = showAverage ? 190 : 0;
    const headerMain = songTitle ? `${groupTitle} · ${songTitle}` : groupTitle;
    ctx.part('title', ['group', 'title'], () => ctx.fillText(truncateText(ctx, headerMain, preset.width - padX * 2 - avgMeasure), padX, preset.margin + 14));

    // Subheader (show + date + optional era badge)
    const subParts = [];
    if (session.meta && session.meta.show) subParts.push(session.meta.show);
    if (session.meta && session.meta.date) subParts.push(session.meta.date);
    const subText = subParts.join(' · ') || 'Outfit Ratings';
    const subY = preset.margin + (isSquare ? 68 : 82);
    const eraBadge = normalizeEraBadge(settings.cardEraBadge);
    let eraW = 0;
    const subFontSize = isSquare ? 22 : 26;
    ctx.font = `500 ${subFontSize}px ${FONT_STACK}`;
    if (eraBadge) {
      const badgeFontSize = isSquare ? 15 : 17;
      ctx.save();
      ctx.font = `700 ${badgeFontSize}px ${FONT_STACK}`;
      eraW = Math.min(220, Math.ceil(ctx.measureText(eraBadge).width) + 24);
      ctx.restore();
    }
    const maxSubW = preset.width - padX * 2 - avgMeasure - (eraW > 0 ? eraW + 14 : 0);
    const truncatedSub = truncateText(ctx, subText, maxSubW);
    ctx.fillStyle = theme.sub;
    ctx.font = `500 ${subFontSize}px ${FONT_STACK}`;
    ctx.part('details', ['show', 'date'], () => ctx.fillText(truncatedSub, padX, subY));
    if (eraBadge && eraW > 0) {
      const bx = padX + ctx.measureText(truncatedSub).width + 12;
      const bh = isSquare ? 26 : 30;
      const by = subY - 1;
      ctx.part('era', ['era'], () => {
        roundRectPath(ctx, bx, by, eraW, bh, 999);
        ctx.fillStyle = theme.pill;
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = theme.accent;
        ctx.stroke();
        ctx.fillStyle = theme.text;
        ctx.font = `700 ${isSquare ? 15 : 17}px ${FONT_STACK}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(truncateText(ctx, eraBadge, eraW - 18), bx + eraW / 2, by + bh / 2 + 1);
      }, { x: bx, y: by, w: eraW, h: bh });
    }

    // Average pill
    if (showAverage) {
      const pillW = 166;
      const pillH = isSquare ? 44 : 52;
      const pillX = preset.width - padX - pillW;
      const pillY = preset.margin + (isSquare ? 24 : 36);
      ctx.part('average', ['average'], () => {
        roundRectPath(ctx, pillX, pillY, pillW, pillH, 999);
        ctx.fillStyle = theme.pill;
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = theme.accent;
        ctx.stroke();

        ctx.fillStyle = theme.text;
        ctx.font = `700 ${isSquare ? 20 : 24}px ${FONT_STACK}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(avgText, pillX + pillW / 2, pillY + pillH / 2 + 1);
      }, { x: pillX, y: pillY, w: pillW, h: pillH });
    }

    // Draw member tiles
    eachTile(ctx, settings, tiles, visibleMembers.map((m) => m.id), (tile, i) => {
      const member = visibleMembers[i];
      const round = settings.cardRound || 20;
      const tier = scoreToTier(member.score);
      // Tier colors would give the scores away when they are hidden
      const outline = (inset) => {
        const b = { x: tile.x + inset, y: tile.y + inset, w: tile.w - inset * 2, h: tile.h - inset * 2 };
        if (settings.cardCut === 'none') roundRectPath(ctx, b.x, b.y, b.w, b.h, round);
        else cutPath(ctx, settings.cardCut, b);
      };
      const borderColor = !settings.showScores || !tier ? tierBorderColor(null) : tier === 'A' ? theme.accent : tierBorderColor(tier);

      if (settings.cardShadow) drawCut(ctx, { ...settings, cardLine: 0, cardRound: round }, tile, '', () => {});
      ctx.save();
      outline(0);
      ctx.clip();

      if (!drawPictures(ctx, pictures.get(member.id), tile, settings, member.id)) {
        ctx.fillStyle = theme.empty;
        ctx.fillRect(tile.x, tile.y, tile.w, tile.h);
        ctx.fillStyle = '#52525b';
        ctx.font = `600 20px ${FONT_STACK}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('No Photo', tile.x + tile.w / 2, tile.y + tile.h / 2 - 12);
        ctx.textAlign = 'left';
      }

      // Dark bottom gradient overlay
      const gradH = Math.min(150, tile.h * 0.45);
      const grad = ctx.createLinearGradient(0, tile.y + tile.h - gradH, 0, tile.y + tile.h);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(0.55, 'rgba(0,0,0,0.62)');
      grad.addColorStop(1, 'rgba(0,0,0,0.9)');
      ctx.fillStyle = grad;
      ctx.fillRect(tile.x, tile.y + tile.h - gradH, tile.w, gradH);

      // Rating badge (top-right inside tile)
      if (settings.showScores && settings.cardScoreStyle === 'own') {
        const badgeText = formatRatingDisplay(member.score, settings.ratingMode);
        const badgeSize = clamp(Math.round(tile.w * 0.16), 36, 56);
        const bx = tile.x + tile.w - badgeSize - 12;
        const by = tile.y + 12;
        ctx.part(`score:${member.id}`, ['score'], () => {
          roundRectPath(ctx, bx, by, badgeSize, Math.round(badgeSize * 0.72), 12);
          ctx.fillStyle = tier === 'S' ? 'rgba(245, 158, 11, 0.94)' : tier === 'A' ? theme.accent : 'rgba(30, 41, 59, 0.88)';
          ctx.fill();
          ctx.fillStyle = tier === 'S' ? '#18181b' : '#f8fafc';
          ctx.font = `800 ${Math.round(badgeSize * 0.4)}px ${FONT_STACK}`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(badgeText, bx + badgeSize / 2, by + (badgeSize * 0.72) / 2 + 1);
        }, { x: bx, y: by, w: badgeSize, h: Math.round(badgeSize * 0.72) });
      }

      // Name + optional note
      const innerPad = 14;
      const nameSize = clamp(Math.round(tile.w * 0.095), 18, 30);
      const noteText = settings.showNotesOnCard
        ? [member.note, Array.isArray(member.tags) ? member.tags.join(' · ') : ''].filter(Boolean).join(' · ')
        : '';
      ctx.textBaseline = 'bottom';
      if (noteText) {
        ctx.fillStyle = '#d4d4d8';
        ctx.font = `500 ${clamp(Math.round(nameSize * 0.56), 12, 16)}px ${FONT_STACK}`;
        ctx.part(`note:${member.id}`, ['note'], () => ctx.fillText(truncateText(ctx, noteText, tile.w - innerPad * 2), tile.x + innerPad, tile.y + tile.h - 12));
        ctx.fillStyle = '#ffffff';
        ctx.font = `700 ${nameSize}px ${FONT_STACK}`;
        ctx.part(`name:${member.id}`, ['name'], () => ctx.fillText(truncateText(ctx, member.name, tile.w - innerPad * 2), tile.x + innerPad, tile.y + tile.h - 16 - clamp(Math.round(nameSize * 0.62), 14, 19)));
      } else {
        ctx.fillStyle = '#ffffff';
        ctx.font = `700 ${nameSize}px ${FONT_STACK}`;
        ctx.part(`name:${member.id}`, ['name'], () => ctx.fillText(truncateText(ctx, member.name, tile.w - innerPad * 2), tile.x + innerPad, tile.y + tile.h - 14));
      }

      ctx.restore();

      // Tile border
      const line = settings.cardLine || 3;
      outline(line / 2);
      ctx.lineWidth = line;
      ctx.strokeStyle = settings.cardLineColor || borderColor;
      ctx.stroke();
      if (settings.showScores && tier) drawScoreOn(ctx, member.id, formatRatingDisplay(member.score, settings.ratingMode), settings, tile, theme.accent);
    });

    // Footer
    const fy = preset.height - preset.footerH;
    ctx.strokeStyle = theme.line;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padX, fy);
    ctx.lineTo(preset.width - padX, fy);
    ctx.stroke();

    const rankStrip = settings.showRankStrip && settings.showScores
      ? buildRankStripText(orderedMembers, 3)
      : '';
    if (rankStrip) {
      ctx.fillStyle = theme.accent;
      ctx.font = `700 15px ${FONT_STACK}`;
      ctx.textBaseline = 'top';
      ctx.textAlign = 'center';
      ctx.part('top3', ['top3'], () => ctx.fillText(truncateText(ctx, rankStrip, preset.width - padX * 2), preset.width / 2, fy + 8));
      ctx.textAlign = 'left';
    }

    const fCenterY = rankStrip ? fy + preset.footerH * 0.64 : fy + preset.footerH / 2 + 2;
    ctx.textBaseline = 'middle';
    const leftLabel = [
      settings.cardFooter ? settings.cardFooter.trim() : '',
      settings.handle ? `@${settings.handle.replace(/^@/, '')}` : '',
      settings.showVideoUrlOnCard && session.videoId ? `https://youtu.be/${videoOf(session.videoId)}` : '',
      (session.meta && session.meta.videoTitle) || '',
    ].filter(Boolean).join(' · ');
    const mvpLabel = stats.mvpNames.length > 0 ? `MVP: ${stats.mvpNames.join(', ')}` : 'MVP: —';
    const showMvp = settings.showMvp && settings.showScores;
    const mvpMaxW = showMvp ? 380 : 0;

    ctx.fillStyle = theme.sub;
    ctx.font = `500 18px ${FONT_STACK}`;
    ctx.part('credit', ['caption', 'handle', 'video'], () => ctx.fillText(truncateText(ctx, leftLabel, preset.width - padX * 2 - mvpMaxW - 20), padX, fCenterY));

    if (showMvp) {
      ctx.fillStyle = theme.mvp;
      ctx.font = `700 18px ${FONT_STACK}`;
      ctx.textAlign = 'right';
      ctx.part('mvp', ['mvp'], () => ctx.fillText(truncateText(ctx, mvpLabel, mvpMaxW), preset.width - padX, fCenterY));
      ctx.textAlign = 'left';
    }

    // Optional subtle @handle watermark above footer divider
    if (settings.cardWatermark && settings.handle) {
      const wmText = `@${settings.handle.replace(/^@/, '')}`;
      ctx.save();
      ctx.globalAlpha = 0.34;
      ctx.fillStyle = theme.text;
      ctx.font = `700 16px ${FONT_STACK}`;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'bottom';
      ctx.fillText(truncateText(ctx, wmText, 260), preset.width - padX, fy - 10);
      ctx.restore();
    }

    await drawExtras(ctx, session, settings, preset.width, preset.height, theme.text, small, theme.accent);
    return canvas;
  }

  // --- Pictures on a card ---
  // Decoded pictures stay ready while a card is open, so it can be redrawn as you drag
  const cardImages = new Map(); // id, or id with ' small', to a promise of an ImageBitmap
  const CARD_IMAGES_KEPT = 48;

  function cardImage(id, small) {
    const key = small ? `${id} small` : id;
    let image = cardImages.get(key);
    cardImages.delete(key);
    if (!image) {
      image = (async () => {
        const rec = (small && await SessionStore.getThumb(id)) || await SessionStore.getFrame(id);
        return rec && rec.blob instanceof Blob ? createImageBitmap(rec.blob) : null;
      })().catch(() => null);
    }
    cardImages.set(key, image); // Last again, so the ones not used for longest go first
    const big = [...cardImages.keys()].filter((k) => !k.endsWith(' small'));
    for (const old of big.slice(0, Math.max(0, big.length - CARD_IMAGES_KEPT))) {
      cardImages.delete(old);
    }
    return image;
  }

  function dropCardImages() {
    cardImages.clear();
  }

  // Loads what a card shows of each member: Map of member id (or the group pile) to pictures
  async function loadCardPictures(session, places, settings, small) {
    const list = pictureList(session, pictureTime);
    const out = new Map();
    await Promise.all(places.map(async (place) => {
      const ids = cardPictures(session, place, howFor(settings, place).count, list, isBlurryPicture);
      const pictures = await Promise.all(ids.map(async (id) => ({ id, image: await cardImage(id, small), crop: pictureCrop(session, id, list) })));
      out.set(place, pictures.filter((p) => p.image));
    }));
    return out;
  }

  // --- What can be clicked and changed on a card ---
  // A box in the drawing's own units, as shares of the finished picture and with its turn in degrees
  function boxOnCard(ctx, b) {
    const at = ctx.getTransform();
    const k = Math.hypot(at.a, at.b);
    const cx = b.x + b.w / 2;
    const cy = b.y + b.h / 2;
    const w = (b.w * k) / ctx.canvas.width;
    const h = (b.h * k) / ctx.canvas.height;
    return {
      x: (at.a * cx + at.c * cy + at.e) / ctx.canvas.width - w / 2,
      y: (at.b * cx + at.d * cy + at.f) / ctx.canvas.height - h / 2,
      w, h, turn: (Math.atan2(at.b, at.a) * 180) / Math.PI,
    };
  }

  // Adds ctx.part(key, fields, draw, box) for everything that isn't a picture. It draws the part where
  // it was moved to, and notes on the canvas where it ended up. `fields` are the words in it. `box` is
  // for parts with a background. Without one, the letters themselves are the box.
  function wireCanvas(ctx, settings) {
    const { canvas } = ctx;
    ctx.stopLettering = wireLettering(ctx, settings);
    Object.assign(canvas, { spots: [], tiles: [], parts: [], extras: [], rows: [] });
    const own = (settings.edits && settings.edits.parts[cardKeyOf(settings)]) || {};
    const paint = ctx.fillText.bind(ctx);
    let marks = null;
    let color = '';
    let ink = '';
    const waiting = [];
    ctx.fillText = (text, x, y) => {
      if (!marks || !text) {
        paint(text, x, y);
        return;
      }
      const m = ctx.measureText(text);
      marks.push({ x: x - m.actualBoundingBoxLeft, y: y - m.actualBoundingBoxAscent, w: m.actualBoundingBoxLeft + m.actualBoundingBoxRight, h: m.actualBoundingBoxAscent + m.actualBoundingBoxDescent });
      if (color) ctx.fillStyle = color;
      ink = ctx.fillStyle;
      paint(text, x, y);
    };
    const run = (draw, box) => {
      marks = [];
      ctx.save();
      draw();
      ctx.restore();
      const all = box ? [box] : marks;
      marks = null;
      if (!all.length) return null;
      const x = Math.min(...all.map((b) => b.x));
      const y = Math.min(...all.map((b) => b.y));
      return { x, y, w: Math.max(...all.map((b) => b.x + b.w)) - x, h: Math.max(...all.map((b) => b.y + b.h)) - y };
    };
    ctx.part = (key, fields, draw, box) => {
      const e = own[key] || {};
      if (e.hide || (!settings.showNames && fields.join() === 'name')) return;
      if (e.x || e.y) {
        // Something moved goes on top of everything, or it could end up behind a picture
        const state = Object.fromEntries(['font', 'fillStyle', 'textAlign', 'textBaseline', 'letterSpacing', 'globalAlpha'].map((name) => [name, ctx[name]]));
        const at = ctx.getTransform();
        waiting.push(() => {
          ctx.save();
          ctx.setTransform(at);
          Object.assign(ctx, state);
          put(key, e, fields, draw, box);
          ctx.restore();
        });
      } else put(key, e, fields, draw, box);
    };
    ctx.finishParts = () => waiting.splice(0).forEach((later) => later());
    const put = (key, e, fields, draw, box) => {
      ctx.save();
      if (e.x || e.y || e.turn || (e.size && e.size !== 1)) {
        // Draw it unseen once to learn its middle
        ctx.save();
        ctx.globalAlpha = 0;
        const b = run(draw, box);
        ctx.restore();
        if (b) {
          // The move is in shares of the card, whatever the part itself is turned by
          const at = ctx.getTransform();
          at.e += (e.x || 0) * canvas.width;
          at.f += (e.y || 0) * canvas.height;
          ctx.setTransform(at);
          ctx.translate(b.x + b.w / 2, b.y + b.h / 2);
          ctx.rotate(((e.turn || 0) * Math.PI) / 180);
          ctx.scale(e.size || 1, e.size || 1);
          ctx.translate(-b.x - b.w / 2, -b.y - b.h / 2);
        }
      }
      color = e.color || '';
      const b = run(draw, box);
      color = '';
      if (b) canvas.parts.push({ key, fields, ink: String(ink), ...boxOnCard(ctx, b) });
      ctx.restore();
    };
  }

  const TILTS = [-1, 0.8, -0.6, 1, -0.85];

  // Draws the members' boxes from back to front, each turned the way it was put
  function eachTile(ctx, settings, tiles, ids, draw, first = 0) {
    const own = (settings.edits && settings.edits.tiles[cardKeyOf(settings)]) || {};
    const z = (i) => (own[ids[i]] && own[ids[i]].z) || 0;
    const order = tiles.map((_, i) => i).filter((i) => i >= first && ids[i]).sort((a, b) => z(a) - z(b) || a - b);
    for (const i of order) {
      const t = tiles[i];
      ctx.save();
      // The members lean one after the other, but a box that was moved keeps the turn it got then
      const lean = settings.cardTilt && !(settings.cardLayout === 'cover' && i === 0) ? settings.cardTilt * TILTS[i % TILTS.length] * Math.min(1, 460 / t.w) : 0;
      const turn = own[ids[i]] ? own[ids[i]].turn || 0 : lean;
      if (turn) {
        ctx.translate(t.x + t.w / 2, t.y + t.h / 2);
        ctx.rotate((turn * Math.PI) / 180);
        ctx.translate(-t.x - t.w / 2, -t.y - t.h / 2);
      }
      ctx.canvas.tiles.push({ place: ids[i], ...boxOnCard(ctx, t) });
      draw(t, i);
      ctx.restore();
    }
  }

  // Draws a picture into a box: cropped, then turned, mirrored and colored the way it was set
  function paintPicture(ctx, image, crop, fix, b, settings) {
    const round = settings.cardRound || 0;
    const filter = CARD_FILTERS[settings.cardFilter];
    const sr = sourceRect(image.width, image.height, b.w / b.h, crop);
    const f = normalizeFix(fix);
    const plain = sameValue(f, NO_FIX);
    if (plain && !round && !filter) {
      ctx.drawImage(image, sr.sx, sr.sy, sr.sw, sr.sh, b.x, b.y, b.w, b.h);
      return;
    }
    ctx.save();
    roundRectPath(ctx, b.x, b.y, b.w, b.h, round);
    ctx.clip();
    const effects = [(f.light !== 1 || f.contrast !== 1 || f.color !== 1) && `brightness(${f.light}) contrast(${f.contrast}) saturate(${f.color})`, filter && filter.css].filter(Boolean);
    if (effects.length) ctx.filter = effects.join(' ');
    ctx.translate(b.x + b.w / 2, b.y + b.h / 2);
    ctx.rotate((f.turn * Math.PI) / 180);
    const k = coverTurn(f.turn, b.w, b.h);
    ctx.scale(f.flip ? -k : k, k);
    ctx.drawImage(image, sr.sx, sr.sy, sr.sw, sr.sh, -b.w / 2, -b.h / 2, b.w, b.h);
    if (filter && filter.wash) {
      const [color, mode, alpha] = filter.wash;
      ctx.filter = 'none';
      ctx.globalCompositeOperation = mode;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = color === 'mark' ? settings.cardMark || '#ff5c93' : color;
      ctx.fillRect(-b.w / 2, -b.h / 2, b.w, b.h);
    }
    ctx.restore();
  }

  // Draws one member's pictures into their box. Returns false when there are none.
  // Where each one landed is noted on the canvas, so the app can tell what was clicked.
  function drawPictures(ctx, pictures, box, settings, place) {
    if (!pictures || !pictures.length || !(box.w > 0 && box.h > 0)) return false;
    const gap = Math.max(clamp(box.w * 0.008, 2, 5), (settings.cardGap || 0) / 2);
    const boxes = splitPictures(howFor(settings, place).arrange, pictures.length, box, gap, settings.cardShare / 100 || undefined);
    pictures.slice(0, boxes.length).forEach(({ id, image, crop }, i) => {
      const b = boxes[i];
      paintPicture(ctx, image, crop, settings.edits && settings.edits.fix[id], b, settings);
      if (ctx.canvas.spots) ctx.canvas.spots.push({ place, i, id, ...boxOnCard(ctx, b), shape: b.w / b.h });
    });
    return true;
  }

  // --- Text and pictures added by hand ---
  const extraFont = (font, px) => ({
    bold: boldFont(px),
    serif: `400 ${px}px "KFR Bodoni", ${FONT_STACK}`,
    pen: `400 ${px}px "KFR Pen", ${FONT_STACK}`,
  }[font] || (font && font !== 'plain' && CARD_FONTS[font] ? cardFontAt(font, px) : `700 ${px}px ${FONT_STACK}`));

  // For the blurred background: the first picture on the card
  const firstPicture = (pictures) => ([...pictures.values()].flat()[0] || {}).image || null;

  async function drawExtras(ctx, session, settings, width, height, ink, small, accent) {
    drawFinish(ctx, settings.cardFinish, width, height);
    drawFrame(ctx, settings.cardFrame, width, height, accent);
    ctx.finishParts();
    ctx.stopLettering();
    const extras = settings.edits ? settings.edits.extras : [];
    if (!extras.length) return;
    await Promise.all([loadLookFonts(window), ...extras.map((x) => loadCardFont(x.font))]);
    for (const x of extras) {
      const image = x.picture ? await cardImage(x.picture, small) : null;
      if (x.picture && !image) continue;
      ctx.save();
      ctx.translate(x.x * width, x.y * height);
      ctx.rotate(((x.turn || 0) * Math.PI) / 180);
      let w = (x.w || 0.3) * width;
      let h = (x.h || 0.2) * height;
      if (image) {
        if (x.back) {
          const edge = Math.min(w, h) * 0.035;
          ctx.fillStyle = x.color || '#ffffff';
          ctx.fillRect(-w / 2 - edge, -h / 2 - edge, w + edge * 2, h + edge * 2);
        }
        paintPicture(ctx, image, cropOf(session, x.picture), settings.edits.fix[x.picture], { x: -w / 2, y: -h / 2, w, h }, settings);
      } else {
        const px = (x.size || 0.06) * width;
        const lines = (x.text || ' ').split('\n');
        ctx.font = extraFont(x.font, px);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        w = Math.max(px, ...lines.map((l) => ctx.measureText(l).width));
        h = lines.length * px * 1.15;
        const color = x.color || (x.back ? '#ffffff' : ink);
        if (x.back) {
          ctx.fillStyle = hexLuminance(normalizeHexColor(color, '#ffffff')) > 0.35 ? '#0c0c0f' : '#ffffff';
          w += px * 0.7;
          h += px * 0.35;
          roundRectPath(ctx, -w / 2, -h / 2, w, h, px * 0.18);
          ctx.fill();
        }
        ctx.fillStyle = color;
        lines.forEach((l, i) => ctx.fillText(l, 0, (i - (lines.length - 1) / 2) * px * 1.15 + px * 0.04));
      }
      ctx.canvas.extras.push({ id: x.id, ...boxOnCard(ctx, { x: -w / 2, y: -h / 2, w, h }) });
      ctx.restore();
    }
  }

  // The size that fits one line into maxW
  function fitSize(ctx, text, maxW, size, font, minSize) {
    ctx.font = font(size);
    const w = ctx.measureText(text).width;
    return w > maxW ? Math.max(minSize || size * 0.45, Math.floor((size * maxW) / w)) : size;
  }

  // Writes one line, shrinking it to fit before cutting it. Returns the size used.
  function fitText(ctx, text, x, y, maxW, size, font, minSize) {
    const px = fitSize(ctx, text, maxW, size, font, minSize);
    ctx.font = font(px);
    ctx.fillText(truncateText(ctx, text, maxW), x, y);
    return px;
  }

  function wrapText(ctx, text, maxW, maxLines) {
    const lines = [];
    let line = '';
    for (const word of String(text).split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (line && ctx.measureText(next).width > maxW) {
        lines.push(line);
        line = word;
      } else line = next;
    }
    if (line) lines.push(line);
    if (lines.length > maxLines) lines.splice(maxLines - 1, lines.length, lines.slice(maxLines - 1).join(' '));
    return lines.map((l) => truncateText(ctx, l, maxW));
  }

  // scale 2 draws the same card with twice the pixels each way. soloId picks the member for 'solo'.
  async function renderLookCard(session, settings, rosterName, { scale = 1, soloId = '', small = false } = {}) {
    await Promise.all([loadLookFonts(window), loadCardFont(settings.cardFont)]);
    setTierCuts(settings.tierCuts);
    const layoutKey = settings.cardLayout;
    const all = session.order.map((id) => (session.members[id] ? { id, ...session.members[id] } : null)).filter(Boolean);
    const members = settings.includeMissing ? all : all.filter((m) => m.frameId);
    const big = usesBigPhotos(layoutKey, settings.photoSize === 'big', cardShape(settings));
    let ranked = lookOrder(settings, members);
    if (soloId || layoutKey === 'solo') ranked = [ranked.find(({ member }) => member.id === soloId) || ranked[0]].filter(Boolean);
    const wantsGroup = settings.cardGroup && !soloId && hasGroupBand(layoutKey, big, cardShape(settings));
    const places = ranked.map(({ member }) => member.id);
    const pictures = await loadCardPictures(session, wantsGroup ? [...places, GROUP_PILE] : places, settings, small);
    const groupPicture = wantsGroup && pictures.get(GROUP_PILE).length > 0;
    const layout = solveLook(layoutKey, ranked.length, cardShape(settings), big, {
      part: biggestPart(settings.cardArrange, howFor(settings, '').count, settings.cardShare / 100 || undefined),
      band: groupPicture ? { '1:1': 230, '9:16': 420 }[cardShape(settings)] || 300 : 0,
    });
    const before = layout.tiles;
    layout.tiles = placeTiles(before, places, settings, layout.width, layout.height);
    if (layout.groupBox) [layout.groupBox] = placeTiles([layout.groupBox], [GROUP_PILE], { ...settings, cardGap: 0 }, layout.width, layout.height);
    // A row of text goes along with the photo it belongs to
    if (layout.rows && layout.rows.map) layout.rows = layout.rows.map((r, i) => ({ ...r, x: r.x + layout.tiles[i + 1].x - before[i + 1].x, y: r.y + layout.tiles[i + 1].y - before[i + 1].y }));
    const canvas = document.createElement('canvas');
    canvas.width = layout.width * scale;
    canvas.height = layout.height * scale;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Card Canvas 2D context unavailable.');
    ctx.scale(scale, scale);
    ctx.imageSmoothingQuality = 'high';
    wireCanvas(ctx, settings);

    const stats = computeSessionRatings(all);
    let hue = null;
    if (settings.lookColors === 'photo') {
      const best = rankMembers(members, true).map(({ member }) => (pictures.get(member.id) || [])[0]).find(Boolean);
      if (best) {
        const tiny = document.createElement('canvas');
        tiny.width = 40;
        tiny.height = 40;
        const tctx = tiny.getContext('2d', { willReadFrequently: true });
        if (tctx) {
          const sr = sourceRect(best.image.width, best.image.height, 1, best.crop);
          tctx.drawImage(best.image, sr.sx, sr.sy, sr.sw, sr.sh, 0, 0, 40, 40);
          hue = dominantHue(tctx.getImageData(0, 0, 40, 40).data);
        }
      }
    }
    const pal = lookPalette(layoutKey, hue);
    ownColors(pal, settings);
    drawBack(ctx, layout.width, layout.height, pal, settings, firstPicture(pictures));
    ctx.textBaseline = 'alphabetic';
    if (groupPicture) eachTile(ctx, settings, [layout.groupBox], [GROUP_PILE], (t) => drawPictures(ctx, pictures.get(GROUP_PILE), t, settings, GROUP_PILE));

    const meta = session.meta || {};
    const group = rosterName || session.groupId || '';
    const title = meta.song || group || 'Outfit ratings';
    const handle = settings.handle ? `@${settings.handle.replace(/^@/, '')}` : '';
    const card = {
      // Draws every member's box, or those from `first` on
      tiles: (draw, first = 0) => eachTile(ctx, settings, layout.tiles, places, (t, i) => {
        draw(ranked[i], i, t);
        if (i || layoutKey !== 'cover') card.mark(ranked[i].member, t);
      }, first),
      mark: (m, t) => drawScoreOn(ctx, m.id, card.anyScore(m), settings, t, pal.accent),
      ctx, layout, ranked, pal, stats, settings, title, first: firstPicture(pictures),
      group: meta.song ? group : '',
      show: meta.show || '',
      date: longDate(meta.date),
      era: normalizeEraBadge(settings.cardEraBadge),
      credit: [settings.cardFooter ? settings.cardFooter.trim() : '', handle, settings.showVideoUrlOnCard && session.videoId ? `youtu.be/${videoOf(session.videoId)}` : ''].filter(Boolean).join(' · '),
      average: settings.showAverage && settings.showScores && stats.average !== null ? `Average ${stats.average.toFixed(1)}` : '',
      mvp: settings.showMvp && settings.showScores && stats.mvpNames.length ? `MVP ${stats.mvpNames.join(', ')}` : '',
      anyScore: (m) => (settings.showScores && normalizeScore(m.score) !== null ? formatRatingDisplay(m.score, settings.ratingMode) : ''),
      // Empty when a score mark takes its place
      scoreOf: (m) => (settings.cardScoreStyle === 'own' ? card.anyScore(m) : ''),
      noteOf: (m) => (settings.showNotesOnCard ? m.note || (Array.isArray(m.tags) ? m.tags.join(', ') : '') : ''),
      // The whole picture, never cropped
      frame: (m, box) => {
        const list = pictures.get(m.id) || [];
        if (list.length !== 1) {
          card.photo(m, box);
          return;
        }
        const { image } = list[0];
        const k = Math.min(box.w / image.width, box.h / image.height);
        const w = image.width * k;
        const h = image.height * k;
        const at = { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h };
        drawCut(ctx, settings, at, pal.ink, () => drawPictures(ctx, [{ ...list[0], crop: null }], at, settings, m.id));
      },
      photo: (m, box) => drawCut(ctx, settings, box, pal.ink, () => {
        if (drawPictures(ctx, pictures.get(m.id), box, settings, m.id)) return;
        ctx.fillStyle = pal.empty;
        ctx.fillRect(box.x, box.y, box.w, box.h);
        if (box.w < 70) return;
        ctx.fillStyle = pal.ink;
        ctx.textAlign = 'center';
        fitText(ctx, 'No photo', box.x + box.w / 2, box.y + box.h / 2, box.w - 16, 24, (px) => `600 ${px}px ${FONT_STACK}`, 10);
        ctx.textAlign = 'left';
      }),
    };
    const draw = {
      ...MORE_LOOK_DRAWERS,
      lookbook: big ? drawLookbookBig : drawLookbook,
      photocard: big ? drawPhotocardsBig : drawPhotocards,
      musicshow: big ? drawMusicShowBig : drawMusicShow,
      wall: drawPhotoWall,
      solo: drawSolo,
      frames: drawFullFrames,
    }[layoutKey];
    draw(card);
    await drawExtras(ctx, session, settings, layout.width, layout.height, pal.ink, small, pal.accent);
    return canvas;
  }

  function drawLookbook(card) {
    const { ctx, layout, ranked, pal, stats } = card;
    const display = (px) => `400 ${px}px "KFR Bodoni", ${FONT_STACK}`;
    const text = (weight) => (px) => `${weight} ${px}px ${FONT_STACK}`;
    const { width, height, top } = layout;

    // Details on the right, title across the rest
    const details = ['group', 'show', 'date', 'era'].map((word) => [card[word], word]).filter(([line]) => line);
    let detailW = 0;
    details.forEach(([line], i) => {
      ctx.font = text(i === 0 ? 700 : 500)(24);
      detailW = Math.max(detailW, Math.min(300, ctx.measureText(line).width));
    });
    ctx.fillStyle = pal.ink;
    ctx.textAlign = 'right';
    details.forEach(([line, word], i) => {
      ctx.font = text(i === 0 ? 700 : 500)(24);
      ctx.part(word, [word], () => ctx.fillText(truncateText(ctx, line, 300), width - 36, 62 + i * 33));
    });
    ctx.textAlign = 'left';
    ctx.letterSpacing = '-4px';
    ctx.part('title', ['title'], () => fitText(ctx, card.title, 32, top - 66, width - 32 - 36 - detailW - 40, (top - 80) * 1.3, display, 60));
    ctx.letterSpacing = '0px';

    card.tiles(({ member }, i, t) => {
      card.photo(member, t);
      const pad = t.x === 0 ? Math.min(36, layout.numeral * 0.28) : 16;
      const x = t.x + pad;
      const w = t.w - pad - 10;
      const score = card.scoreOf(member);
      let y = t.y + t.h + layout.numeral * 0.86;
      if (score) {
        ctx.fillStyle = stats.mvpIds.includes(member.id) ? pal.accent : pal.ink;
        ctx.letterSpacing = `${-layout.numeral * 0.03}px`;
        ctx.part(`score:${member.id}`, ['score'], () => fitText(ctx, score, x, y, w, layout.numeral, display));
        ctx.letterSpacing = '0px';
      } else y = t.y + t.h + 6;
      y += layout.name * 1.35;
      ctx.fillStyle = pal.ink;
      ctx.part(`name:${member.id}`, ['name'], () => fitText(ctx, member.name, x, y, w, layout.name, text(700), 13));
      const note = card.noteOf(member);
      if (!note) return;
      const small = clamp(layout.name * 0.72, 14, 19);
      ctx.fillStyle = pal.sub;
      ctx.font = text(400)(small);
      ctx.part(`note:${member.id}`, ['note'], () => wrapText(ctx, note, w, layout.rows > 2 ? 1 : 2).forEach((line, n) => ctx.fillText(line, x, y + small * (1.4 + n * 1.2))));
    });

    ctx.fillStyle = pal.ink;
    ctx.font = text(600)(20);
    const right = [card.average, card.mvp].filter(Boolean).join('   ');
    const rightText = truncateText(ctx, right, width * 0.55);
    ctx.textAlign = 'right';
    ctx.part('average', ['average', 'mvp'], () => ctx.fillText(rightText, width - 36, height - 26));
    ctx.textAlign = 'left';
    ctx.font = text(500)(20);
    ctx.fillStyle = pal.sub;
    ctx.part('credit', ['caption', 'handle'], () => ctx.fillText(truncateText(ctx, card.credit, width - 100 - ctx.measureText(rightText).width), 36, height - 26));
  }

  // Holographic for S, silver for A, white for the rest
  function foilFill(ctx, tier, w, h) {
    if (tier === 'S' && typeof ctx.createConicGradient === 'function') {
      const g = ctx.createConicGradient(2.1, w * 0.5, h * 0.45);
      ['#ffd1ec', '#fff6c9', '#c4f5e6', '#bcdcff', '#e3caff', '#ffd1ec', '#fff6c9', '#c4f5e6', '#bcdcff', '#ffd1ec'].forEach((c, i) => g.addColorStop(i / 9, c));
      return g;
    }
    if (tier !== 'S' && tier !== 'A') return '#ffffff';
    const g = ctx.createLinearGradient(0, 0, w, h);
    const stops = tier === 'S'
      ? ['#ffd1ec', '#fff6c9', '#c4f5e6', '#bcdcff', '#e3caff']
      : ['#f7f9fc', '#c3ccd8', '#ffffff', '#b9c3d1', '#eef2f7'];
    stops.forEach((c, i) => g.addColorStop(i / 4, c));
    return g;
  }

  // A heart with the score in it, by the top right corner of a card
  function drawHeart(ctx, key, score, right, top, z, color, font) {
    ctx.part(key, ['score'], () => paintHeart(ctx, score, right, top, z, color, font), { x: right - z * 0.86, y: top - z * 0.06, w: z * 0.94, h: z * 0.9 });
  }

  function paintHeart(ctx, score, right, top, z, color, font) {
    ctx.save();
    ctx.translate(right - z * 0.84, top - z * 0.14);
    ctx.rotate(0.157);
    ctx.scale(z / 100, z / 100);
    ctx.beginPath();
    ctx.moveTo(50, 90);
    ctx.bezierCurveTo(16, 66, 5, 50, 5, 32);
    ctx.bezierCurveTo(5, 17, 16, 8, 28, 8);
    ctx.bezierCurveTo(38, 8, 46, 13, 50, 22);
    ctx.bezierCurveTo(54, 13, 62, 8, 72, 8);
    ctx.bezierCurveTo(84, 8, 95, 17, 95, 32);
    ctx.bezierCurveTo(95, 50, 84, 66, 50, 90);
    ctx.closePath();
    ctx.lineJoin = 'round';
    ctx.lineWidth = 7;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.fillStyle = hexLuminance(normalizeHexColor(color, '#000000')) > 0.5 ? '#23345f' : '#ffffff';
    ctx.font = font(score.length > 3 ? 29 : 35);
    ctx.fillText(score, 50, 55);
    ctx.restore();
  }

  function drawPhotocards(card) {
    const { ctx, layout, ranked, pal, settings } = card;
    const round = (px) => `400 ${px}px "KFR Jua", ${FONT_STACK}`;
    const pen = (px) => `400 ${px}px "KFR Pen", ${FONT_STACK}`;
    const { width, height, tiles } = layout;

    ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
    for (let y = 27; settings.cardPattern === 'own' && y < height; y += 54) {
      for (let x = 27; x < width; x += 54) {
        ctx.beginPath();
        ctx.arc(x, y, 5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    const titleW = tiles.length > 1 && tiles.length <= 4 ? tiles[1].x - 58 - 30 : width - 116;
    const line = layout.top - (height > 1200 ? 120 : 98);
    ctx.fillStyle = pal.ink;
    ctx.part('title', ['title'], () => fitText(ctx, card.title, 56, line, titleW, height > 1200 ? 104 : 84, round, 44));
    ctx.part('details', ['group', 'show', 'date', 'era'], () => fitText(ctx, [card.group, card.show, card.date, card.era].filter(Boolean).join(', '), 58, line + 52, titleW, 31, round, 18));

    const angles = [-2, 2.2, -1.8, 1.5, -1.2];
    card.tiles(({ member }, i, t) => {
      const { w, h } = t;
      const b = w * 0.04;
      const nameH = w * 0.206;
      const small = tiles.length > 4;
      ctx.save();
      ctx.translate(t.x + w / 2, t.y + h / 2);
      ctx.rotate((angles[i % angles.length] * (small ? 0.6 : 1) * Math.PI) / 180);
      ctx.translate(-w / 2, -h / 2);
      ctx.save();
      ctx.shadowColor = 'rgba(48, 66, 120, 0.3)';
      ctx.shadowBlur = w * 0.08;
      ctx.shadowOffsetY = w * 0.035;
      roundRectPath(ctx, 0, 0, w, h, b * 1.6);
      ctx.fillStyle = foilFill(ctx, settings.showScores ? scoreToTier(member.score) : null, w, h);
      ctx.fill();
      ctx.restore();
      ctx.save();
      const box = { x: b, y: b, w: w - b * 2, h: h - b - nameH };
      roundRectPath(ctx, box.x, box.y, box.w, box.h, b);
      ctx.clip();
      card.photo(member, box);
      ctx.restore();
      ctx.fillStyle = '#23345f';
      ctx.textAlign = 'center';
      ctx.part(`name:${member.id}`, ['name'], () => fitText(ctx, member.name, w / 2, h - nameH * 0.3, w - b * 4, nameH * 0.95, pen, 12));

      const score = card.scoreOf(member);
      if (score) {
        drawHeart(ctx, `score:${member.id}`, score, w, 0, clamp(w * (i === 0 ? 0.29 : 0.35), 52, 170), pal.accent, round);
      }
      ctx.restore();
    });

    // Average, the top member's note, and the credit line
    let x = 58;
    const base = height - 74;
    if (card.average) {
      ctx.font = round(34);
      const w = ctx.measureText(card.average).width + 48;
      const left = x;
      ctx.part('average', ['average'], () => {
        roundRectPath(ctx, left, base - 42, w, 62, 18);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.fillStyle = '#23345f';
        ctx.fillText(card.average, left + 24, base);
      }, { x: left, y: base - 42, w, h: 62 });
      x += w + 24;
    }
    const lead = [card.mvp, ranked.length ? card.noteOf(ranked[0].member) : ''].filter(Boolean);
    const limit = tiles.length > 1 && tiles.length <= 4 ? tiles[tiles.length - 1].x - 24 : width - 58;
    ctx.fillStyle = pal.ink;
    lead.forEach((l, i) => ctx.part(l === card.mvp ? 'mvp' : `note:${ranked[0].member.id}`, [l === card.mvp ? 'mvp' : 'note'], () => fitText(ctx, l, x, base - (lead.length > 1 ? 18 : 0) + i * 36, limit - x, 38, pen, 26)));
    ctx.fillStyle = pal.sub;
    ctx.part('credit', ['caption', 'handle'], () => fitText(ctx, card.credit, 58, height - 20, limit - 58, 19, round, 13));
  }

  function drawMusicShow(card) {
    const { ctx, layout, ranked, pal, settings } = card;
    const { width, height, hero, slant, footer, rowH, rows, tiles } = layout;
    const strong = (px) => `italic 900 ${px}px "KFR Barlow", ${FONT_STACK}`;
    const plain = (px) => `700 ${px}px "KFR Barlow", ${FONT_STACK}`;
    const poly = (points, fill) => {
      ctx.beginPath();
      points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
    };
    if (ranked.length) eachTile(ctx, settings, tiles.slice(0, 1), [ranked[0].member.id], (t) => card.photo(ranked[0].member, t));
    const k = hero / 830;
    // The panels are cut out of the background, so a fade or a pattern runs through them
    const plate = (points) => {
      if (!settings.cardBack2 && settings.cardPattern === 'own') {
        poly(points, pal.bg);
        return;
      }
      ctx.save();
      ctx.beginPath();
      points.forEach(([x, y]) => ctx.lineTo(x, y));
      ctx.closePath();
      ctx.clip();
      drawBack(ctx, width, height, pal, settings, card.first);
      ctx.restore();
    };
    plate([[0, 0], [560, 0], [330 - 20 * k, hero], [0, hero]]);
    plate([[0, hero], [width, hero - slant], [width, height], [0, height]]);
    poly([[0, hero - 14], [width, hero - slant - 14], [width, hero - slant + 4], [0, hero + 4]], pal.accent);

    ctx.fillStyle = pal.ink;
    ctx.part('show', ['show', 'era'], () => fitText(ctx, [card.show, card.era].filter(Boolean).join(', '), 52, 76, 420, 36, plain, 22));
    ctx.part('date', ['date'], () => fitText(ctx, card.date, 52, 116, 410, 36, plain, 22));
    let y = 226;
    if (card.group) {
      ctx.part('group', ['group'], () => fitText(ctx, card.group, 48, 226, 420, 112 * clamp(k, 0.8, 1), strong, 46));
      y += 104 * clamp(k, 0.8, 1);
    }
    ctx.part('title', ['title'], () => fitText(ctx, card.title, 48, y, 400, 112 * clamp(k, 0.8, 1), strong, 46));

    const top = ranked[0];
    if (top) card.mark(top.member, tiles[0]);
    if (top) {
      const base = hero - 92;
      const place = top.place === 1 ? '1st' : ''; // Ties show in the ranking below
      let x = 52;
      if (place) {
        ctx.font = strong(42);
        const w = ctx.measureText(place).width + 36;
        poly([[x + 8, base - 42], [x + w + 8, base - 42], [x + w, base + 14], [x, base + 14]], pal.accent);
        ctx.fillStyle = '#1b0010';
        ctx.fillText(place, x + 20, base);
        x += w + 20;
      }
      ctx.fillStyle = pal.ink;
      ctx.part(`name:${top.member.id}`, ['name'], () => fitText(ctx, top.member.name, x, base, 335 - x, 72, strong, 30));
      const score = card.scoreOf(top.member);
      if (score) {
        ctx.fillStyle = pal.score;
        const room = base - 66 - y;
        ctx.letterSpacing = '-6px';
        ctx.part(`score:${top.member.id}`, ['score'], () => fitText(ctx, score, 44, base - 70, 372, Math.min(320, room * 1.16), strong, 60));
        ctx.letterSpacing = '0px';
      }
    }

    card.tiles(({ member, place }, i, t) => {
      const r = rows[i - 1];
      const score = card.scoreOf(member);
      ctx.fillStyle = pal.ink;
      ctx.textAlign = 'right';
      if (settings.showScores) fitText(ctx, place ? String(place) : '–', r.x + rowH * 0.52, r.y + rowH * 0.7, rowH * 0.55, rowH * 0.56, strong, 12);
      ctx.textAlign = 'left';
      ctx.save();
      ctx.beginPath();
      const lean = rowH * 0.16;
      ctx.moveTo(t.x + lean, t.y);
      ctx.lineTo(t.x + t.w, t.y);
      ctx.lineTo(t.x + t.w - lean, t.y + t.h);
      ctx.lineTo(t.x, t.y + t.h);
      ctx.closePath();
      ctx.clip();
      card.photo(member, t);
      ctx.restore();
      const tx = t.x + t.w + 16;
      const right = r.x + r.w;
      const big = clamp(rowH * 0.5, 22, 60);
      let scoreW = 0;
      if (score) {
        ctx.font = strong(big);
        scoreW = ctx.measureText(score).width + 14;
        ctx.textAlign = 'right';
        ctx.fillStyle = pal.ink;
        ctx.part(`score:${member.id}`, ['score'], () => ctx.fillText(score, right, r.y + rowH * 0.56));
        ctx.textAlign = 'left';
      }
      ctx.fillStyle = pal.ink;
      ctx.part(`name:${member.id}`, ['name'], () => fitText(ctx, member.name, tx, r.y + rowH * 0.56, right - tx - scoreW, big * 0.78, plain, 14));
      if (score) {
        const bh = clamp(rowH * 0.15, 6, 18);
        const by = r.y + rowH * 0.7;
        const full = right - tx;
        ctx.fillStyle = pal.deep;
        ctx.fillRect(tx, by, full, bh);
        ctx.fillStyle = place <= 2 ? pal.accent : pal.ink;
        ctx.fillRect(tx, by, full * (normalizeScore(member.score) / 10), bh);
      } else {
        const note = card.noteOf(member);
        if (note) ctx.part(`note:${member.id}`, ['note'], () => fitText(ctx, note, tx, r.y + rowH * 0.86, right - tx, clamp(rowH * 0.2, 12, 22), plain, 11));
      }
    }, 1);

    ctx.fillStyle = pal.ink;
    ctx.font = plain(27);
    const left = truncateText(ctx, [card.average, card.credit].filter(Boolean).join('   '), width * 0.55);
    ctx.part('credit', ['average', 'caption', 'handle'], () => ctx.fillText(left, 52, height - 26));
    const used = ctx.measureText(left).width;
    const note = top ? card.noteOf(top.member) : '';
    ctx.textAlign = 'right';
    if (note) ctx.part(`note:${top.member.id}`, ['note'], () => ctx.fillText(truncateText(ctx, note, width - 104 - used - 40), width - 52, height - 26));
    ctx.textAlign = 'left';
  }

  const boldFont = (px) => `italic 900 ${px}px "KFR Barlow", ${FONT_STACK}`;
  const plainFont = (px) => `700 ${px}px "KFR Barlow", ${FONT_STACK}`;

  // A small label in the bottom left corner of a photo
  function drawPhotoLabel(card, member, t, size) {
    const { ctx, pal } = card;
    const score = card.scoreOf(member);
    const pad = size * 0.4;
    ctx.font = boldFont(size * 1.25);
    const scoreW = score ? ctx.measureText(score).width + pad * 0.8 : 0;
    ctx.font = plainFont(size);
    const name = card.settings.showNames ? member.name : '';
    if (!name && !score) return;
    const nameW = Math.max(0, Math.min(ctx.measureText(name).width, t.w - scoreW - pad * 2));
    const h = size * 1.55;
    const box = { x: t.x, y: t.y + t.h - h, w: scoreW + nameW + pad * 2, h };
    ctx.part(`name:${member.id}`, ['name', 'score'], () => {
      ctx.fillStyle = pal.label;
      ctx.fillRect(box.x, box.y, box.w, h);
      const base = t.y + t.h - h * 0.27;
      if (score) {
        ctx.font = boldFont(size * 1.25);
        ctx.fillStyle = pal.score;
        ctx.fillText(score, t.x + pad, base);
      }
      ctx.fillStyle = pal.labelInk;
      fitText(ctx, name, t.x + pad + scoreW, base, nameW + 1, size, plainFont, 11);
    }, box);
  }

  function drawPhotoWall(card) {
    const { ctx, layout, ranked, pal } = card;
    card.tiles(({ member }, i, t) => {
      card.photo(member, t);
      drawPhotoLabel(card, member, t, clamp(t.w * 0.085, 20, 40));
    });
    // A slim title strip, so no text lands on a face
    ctx.fillStyle = pal.ink;
    ctx.font = plainFont(22);
    ctx.textAlign = 'right';
    const right = truncateText(ctx, [[card.show, card.date].filter(Boolean).join(', '), card.credit].filter(Boolean).join('   '), 520);
    const rightW = ctx.measureText(right).width;
    ctx.part('details', ['show', 'date', 'caption', 'handle'], () => ctx.fillText(right, layout.width - 16, 34));
    ctx.textAlign = 'left';
    ctx.part('title', ['group', 'title'], () => fitText(ctx, [card.group, card.title === card.group ? '' : card.title].filter(Boolean).join(' '), 16, 36, layout.width - 60 - rightW, 34, boldFont, 20));
  }

  function drawSolo(card) {
    const { ctx, layout, ranked, pal } = card;
    const { width, height } = layout;
    if (!ranked.length) return;
    const { member } = ranked[0];
    card.tiles((_, i, t) => card.photo(member, t));
    const shade = ctx.createLinearGradient(0, height - 330, 0, height);
    shade.addColorStop(0, 'rgba(0, 0, 0, 0)');
    shade.addColorStop(1, 'rgba(0, 0, 0, 0.72)');
    ctx.fillStyle = shade;
    ctx.fillRect(0, height - 330, width, 330);
    ctx.fillStyle = '#ffffff';
    const meta = [card.group, card.title === card.group ? '' : card.title, card.show, card.date, card.credit].filter(Boolean).join('  ·  ');
    ctx.part('details', ['group', 'title', 'show', 'date', 'caption', 'handle'], () => fitText(ctx, meta, 40, height - 36, width - 80, 26, plainFont, 16));
    const note = card.noteOf(member);
    if (note) ctx.part(`note:${member.id}`, ['note'], () => fitText(ctx, note, 40, height - 74, width - 80, 30, plainFont, 18));
    const base = height - (note ? 122 : 88);
    const score = card.scoreOf(member);
    let scoreW = 0;
    if (score) {
      ctx.font = boldFont(150);
      scoreW = ctx.measureText(score).width + 30;
      ctx.textAlign = 'right';
      ctx.fillStyle = pal.score;
      ctx.part(`score:${member.id}`, ['score'], () => ctx.fillText(score, width - 40, base));
      ctx.textAlign = 'left';
    }
    ctx.fillStyle = '#ffffff';
    ctx.part(`name:${member.id}`, ['name'], () => fitText(ctx, member.name, 38, base, width - 78 - scoreW, 104, boldFont, 40));
  }

  function drawFullFrames(card) {
    const { ctx, layout, ranked, pal } = card;
    const { width } = layout;
    const right = [[card.show, card.date].filter(Boolean).join(', '), [card.average, card.credit].filter(Boolean).join('   ')].filter(Boolean);
    ctx.fillStyle = pal.ink;
    ctx.font = plainFont(24);
    let rightW = 0;
    ctx.textAlign = 'right';
    right.forEach((line, i) => {
      const text = truncateText(ctx, line, 420);
      rightW = Math.max(rightW, ctx.measureText(text).width);
      ctx.part(`line${i}`, i ? ['average', 'caption', 'handle'] : ['show', 'date', 'average', 'caption', 'handle'], () => ctx.fillText(text, width - 26, 48 + i * 32));
    });
    ctx.textAlign = 'left';
    ctx.part('title', ['group', 'title'], () => fitText(ctx, [card.group, card.title === card.group ? '' : card.title].filter(Boolean).join(' '), 24, 78, width - 80 - rightW, 72, boldFont, 32));
    card.tiles(({ member }, i, t) => {
      card.frame(member, t);
      const size = t.w > 700 ? 40 : 26;
      drawPhotoLabel(card, member, t, size);
      const note = card.noteOf(member);
      if (!note) return;
      ctx.font = plainFont(size * 0.62);
      const text = truncateText(ctx, note, t.w * 0.45);
      const w = ctx.measureText(text).width + 20;
      ctx.part(`note:${member.id}`, ['note'], () => {
        ctx.fillStyle = pal.label;
        ctx.fillRect(t.x + t.w - w, t.y + t.h - size, w, size);
        ctx.fillStyle = pal.labelInk;
        ctx.fillText(text, t.x + t.w - w + 10, t.y + t.h - size * 0.3);
      }, { x: t.x + t.w - w, y: t.y + t.h - size, w, h: size });
    });
  }

  function drawLookbookBig(card) {
    const { ctx, layout, ranked, pal, stats } = card;
    const { width, top, caption } = layout;
    const display = (px) => `400 ${px}px "KFR Bodoni", ${FONT_STACK}`;
    const text = (weight) => (px) => `${weight} ${px}px ${FONT_STACK}`;
    const lines = [[card.title === card.group ? '' : card.group, card.show, card.date].filter(Boolean).join(', '), [card.average, card.mvp, card.credit].filter(Boolean).join('   ')].filter(Boolean);
    ctx.fillStyle = pal.ink;
    ctx.textAlign = 'right';
    let rightW = 0;
    lines.forEach((line, i) => {
      ctx.font = text(i ? 400 : 700)(20);
      const t = truncateText(ctx, line, 470);
      rightW = Math.max(rightW, ctx.measureText(t).width);
      ctx.part(`line${i}`, i ? ['average', 'mvp', 'caption', 'handle'] : ['group', 'show', 'date', 'average', 'mvp', 'caption', 'handle'], () => ctx.fillText(t, width - 24, 50 + i * 30));
    });
    ctx.textAlign = 'left';
    ctx.part('title', ['title'], () => fitText(ctx, card.title, 20, top - 28, width - 70 - rightW, 94, display, 44));
    card.tiles(({ member }, i, t) => {
      card.photo(member, t);
      const score = card.scoreOf(member);
      const x = t.x + 14;
      const base = t.y + t.h + caption - 15;
      let used = 0;
      if (score) {
        ctx.fillStyle = stats.mvpIds.includes(member.id) ? pal.accent : pal.ink;
        const px = fitSize(ctx, score, t.w * 0.45, 48, display, 24);
        ctx.font = display(px);
        ctx.part(`score:${member.id}`, ['score'], () => ctx.fillText(truncateText(ctx, score, t.w * 0.45), x, base));
        used = ctx.measureText(score).width + 12;
      }
      ctx.fillStyle = pal.ink;
      ctx.part(`name:${member.id}`, ['name'], () => fitText(ctx, member.name, x + used, base, t.w - used - 22, 24, text(700), 12));
    });
  }

  function drawPhotocardsBig(card) {
    const { ctx, layout, ranked, pal, settings } = card;
    const { width } = layout;
    const round = (px) => `400 ${px}px "KFR Jua", ${FONT_STACK}`;
    const pen = (px) => `400 ${px}px "KFR Pen", ${FONT_STACK}`;
    const b = BIG_CARD_BORDER;
    ctx.font = round(24);
    ctx.fillStyle = pal.ink;
    ctx.textAlign = 'right';
    const side = truncateText(ctx, [card.title === card.group ? '' : card.group, card.show, card.date].filter(Boolean).join(', '), 480);
    const low = truncateText(ctx, [card.average, card.mvp, card.credit].filter(Boolean).join('   '), 480);
    const sideW = Math.max(ctx.measureText(side).width, ctx.measureText(low).width);
    ctx.part('details', ['group', 'show', 'date'], () => ctx.fillText(side, width - 26, low ? 42 : 58));
    ctx.part('credit', ['average', 'mvp', 'caption', 'handle'], () => ctx.fillText(low, width - 26, 74));
    ctx.textAlign = 'left';
    ctx.part('title', ['title'], () => fitText(ctx, card.title, 26, 70, width - 80 - sideW, 64, round, 32));
    card.tiles(({ member }, i, t) => {
      ctx.save();
      ctx.translate(t.x, t.y);
      roundRectPath(ctx, 0, 0, t.w, t.h, 18);
      ctx.fillStyle = foilFill(ctx, settings.showScores ? scoreToTier(member.score) : null, t.w, t.h);
      ctx.fill();
      ctx.save();
      const box = { x: b, y: b, w: t.w - b * 2, h: t.h - b - BIG_CARD_NAME };
      roundRectPath(ctx, box.x, box.y, box.w, box.h, 11);
      ctx.clip();
      card.photo(member, box);
      ctx.restore();
      ctx.fillStyle = '#23345f';
      ctx.textAlign = 'center';
      ctx.part(`name:${member.id}`, ['name'], () => fitText(ctx, member.name, t.w / 2, t.h - 13, t.w - 30, 44, pen, 16));
      const score = card.scoreOf(member);
      if (score) drawHeart(ctx, `score:${member.id}`, score, t.w - 4, 6, clamp(t.w * 0.24, 62, 120), pal.accent, round);
      ctx.restore();
    });
    ctx.textAlign = 'left';
  }

  function drawMusicShowBig(card) {
    const { ctx, layout, ranked, pal } = card;
    const { width, caption, heroCaption } = layout;
    ctx.fillStyle = pal.ink;
    ctx.font = plainFont(26);
    ctx.textAlign = 'right';
    const lines = [[card.show, card.date].filter(Boolean).join(', '), [card.average, card.credit].filter(Boolean).join('   ')].filter(Boolean);
    let rightW = 0;
    lines.forEach((line, i) => {
      const t = truncateText(ctx, line, 420);
      rightW = Math.max(rightW, ctx.measureText(t).width);
      ctx.part(`line${i}`, i ? ['average', 'caption', 'handle'] : ['show', 'date', 'average', 'caption', 'handle'], () => ctx.fillText(t, width - 28, 48 + i * 34));
    });
    ctx.textAlign = 'left';
    ctx.part('title', ['group', 'title'], () => fitText(ctx, [card.group, card.title === card.group ? '' : card.title].filter(Boolean).join(' '), 26, 80, width - 90 - rightW, 78, boldFont, 34));
    card.tiles(({ member, place }, i, t) => {
      card.photo(member, t);
      const score = card.scoreOf(member);
      if (i === 0) {
        const y = t.y + t.h;
        ctx.fillStyle = pal.accent;
        ctx.fillRect(t.x, y, t.w, 10);
        const base = y + heroCaption - 30;
        let scoreW = 0;
        if (score) {
          ctx.font = boldFont(122);
          scoreW = ctx.measureText(score).width + 26;
          ctx.textAlign = 'right';
          ctx.fillStyle = pal.score;
          ctx.part(`score:${member.id}`, ['score'], () => ctx.fillText(score, t.x + t.w - 18, base + 8));
          ctx.textAlign = 'left';
        }
        ctx.fillStyle = pal.ink;
        ctx.part(`name:${member.id}`, ['name'], () => fitText(ctx, member.name, t.x + 26, base, t.w - scoreW - 50, 86, boldFont, 32));
        return;
      }
      const base = t.y + t.h + caption - 12;
      const size = clamp(t.w * 0.14, 17, 34);
      let x = t.x + 8;
      if (place) {
        ctx.fillStyle = pal.score;
        ctx.font = boldFont(size);
        ctx.fillText(String(place), x, base);
        x += ctx.measureText(String(place)).width + 9;
      }
      let scoreW = 0;
      ctx.fillStyle = pal.ink;
      if (score) {
        ctx.font = boldFont(size);
        scoreW = ctx.measureText(score).width + 10;
        ctx.textAlign = 'right';
        ctx.part(`score:${member.id}`, ['score'], () => ctx.fillText(score, t.x + t.w - 8, base));
        ctx.textAlign = 'left';
      }
      ctx.part(`name:${member.id}`, ['name'], () => fitText(ctx, member.name, x, base, t.x + t.w - 8 - scoreW - x, size * 0.9, plainFont, 11));
    });
  }

  async function renderCompareCard(selectedSessions, groupNames, memberFilter, settings) {
    if (document.fonts && document.fonts.ready) {
      await document.fonts.ready;
    }
    const list = (Array.isArray(selectedSessions) ? selectedSessions : []).slice(0, 3);
    if (list.length < 2) throw new Error('Select at least 2 sessions to export a comparison card.');

    setTierCuts(settings.tierCuts);
    const theme = resolveCardTheme(settings);
    const cols = list.length;
    const width = 1200;
    const margin = 36;
    const gap = 20;
    const headerH = 104;
    const footerH = 56;
    const colHdrH = 68;
    const rowH = 112;
    const rowGap = 12;

    const rows = alignCompareRows(list, memberFilter);
    const maxRows = Math.max(1, rows.length);
    const height = headerH + colHdrH + maxRows * (rowH + rowGap) + footerH + margin;

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Comparison Canvas 2D context unavailable.');

    const bgGrad = ctx.createLinearGradient(0, 0, width, height);
    theme.bg.forEach((color, i) => bgGrad.addColorStop(i / 2, color));
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, width, height);

    // Header
    ctx.textBaseline = 'top';
    ctx.fillStyle = theme.text;
    ctx.font = `800 34px ${FONT_STACK}`;
    const heading = memberFilter ? `${memberFilter} · Fit Comparison` : 'Outfit Comparison';
    ctx.fillText(truncateText(ctx, heading, width - margin * 2), margin, 28);

    const cmpSummary = summarizeComparison(list, memberFilter);
    let subLine = `${cols} stages compared`;
    if (cmpSummary) {
      const jd = cmpSummary.biggest.diff;
      const jt = jd > 0 ? `+${jd.toFixed(1)}` : jd.toFixed(1);
      const at = cmpSummary.avgShift > 0 ? `+${cmpSummary.avgShift.toFixed(2)}` : cmpSummary.avgShift.toFixed(2);
      subLine += `  ·  Biggest shift: ${cmpSummary.biggest.name} ${jt}  ·  Avg shift: ${at}`;
    }
    ctx.fillStyle = theme.sub;
    ctx.font = `500 18px ${FONT_STACK}`;
    ctx.fillText(truncateText(ctx, subLine, width - margin * 2), margin, 72);

    // Load thumbnails in parallel
    const imgMap = new Map();
    const frameIds = [...new Set(rows.flat().map((m) => m && m.frameId).filter(Boolean))];
    await Promise.all(
      frameIds.map(async (fid) => {
        try {
          const rec = await SessionStore.getFrame(fid);
          if (rec && rec.blob instanceof Blob) {
            imgMap.set(fid, await loadImageFromBlob(rec.blob));
          }
        } catch (_) {
          // Leave missing -> placeholder
        }
      })
    );

    const colW = (width - margin * 2 - gap * (cols - 1)) / cols;
    for (let c = 0; c < cols; c++) {
      const s = list[c];
      const cx = margin + c * (colW + gap);
      const cy = headerH;

      // Column header card
      roundRectPath(ctx, cx, cy, colW, colHdrH - 10, 14);
      ctx.fillStyle = theme.pill;
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = theme.line;
      ctx.stroke();

      ctx.fillStyle = theme.text;
      ctx.font = `700 20px ${FONT_STACK}`;
      ctx.textBaseline = 'top';
      const cTitle = [(s.meta && s.meta.song) || groupNames[s.groupId] || videoOf(s.videoId), outfitLabel(s)].filter(Boolean).join(' · ');
      ctx.fillText(truncateText(ctx, cTitle, colW - 24), cx + 12, cy + 10);
      ctx.fillStyle = theme.sub;
      ctx.font = `500 14px ${FONT_STACK}`;
      const cSub = [s.meta && s.meta.show, s.meta && s.meta.date].filter(Boolean).join(' · ') || '—';
      ctx.fillText(truncateText(ctx, cSub, colW - 24), cx + 12, cy + 35);

      for (let r = 0; r < rows.length; r++) {
        const m = rows[r][c];
        if (!m) continue;
        const ry = cy + colHdrH + r * (rowH + rowGap);
        roundRectPath(ctx, cx, ry, colW, rowH, 14);
        ctx.fillStyle = theme.isLight ? 'rgba(255, 255, 255, 0.78)' : 'rgba(15, 23, 42, 0.52)';
        ctx.fill();
        ctx.lineWidth = 1.5;
        const tier = scoreToTier(m.score);
        ctx.strokeStyle = tier ? (tier === 'A' ? theme.accent : tierBorderColor(tier)) : theme.line;
        ctx.stroke();

        // Thumbnail
        const tx = cx + 10;
        const ty = ry + 10;
        const tw = 74;
        const th = rowH - 20;
        ctx.save();
        roundRectPath(ctx, tx, ty, tw, th, 10);
        ctx.clip();
        const im = m.frameId ? imgMap.get(m.frameId) : null;
        if (im) {
          const sr = sourceRect(im.naturalWidth || im.width, im.naturalHeight || im.height, tw / th, m.crop);
          ctx.drawImage(im, sr.sx, sr.sy, sr.sw, sr.sh, tx, ty, tw, th);
        } else {
          ctx.fillStyle = theme.empty;
          ctx.fillRect(tx, ty, tw, th);
        }
        ctx.restore();

        // Text info
        const ix = tx + tw + 12;
        const iw = colW - (ix - cx) - 12;
        ctx.fillStyle = theme.text;
        ctx.font = `700 18px ${FONT_STACK}`;
        ctx.textBaseline = 'top';
        ctx.fillText(truncateText(ctx, m.name, iw), ix, ry + 14);

        if (typeof m.score === 'number' && Number.isFinite(m.score)) {
          let scoreLine = `${m.score.toFixed(1)} (${tier})`;
          const d = compareCellDelta(rows[r], c);
          if (d) scoreLine += `  ${d.text}`;
          ctx.fillStyle = tier === 'S' ? (theme.isLight ? theme.mvp : '#fde047') : theme.accent;
          ctx.font = `700 15px ${FONT_STACK}`;
          ctx.fillText(truncateText(ctx, scoreLine, iw), ix, ry + 42);
        } else {
          ctx.fillStyle = theme.sub;
          ctx.font = `500 14px ${FONT_STACK}`;
          ctx.fillText('Unrated', ix, ry + 42);
        }

        const extra = [Array.isArray(m.tags) ? m.tags.join(' · ') : '', m.note || ''].filter(Boolean).join(' — ');
        if (extra) {
          ctx.fillStyle = theme.sub;
          ctx.font = `500 13px ${FONT_STACK}`;
          ctx.fillText(truncateText(ctx, extra, iw), ix, ry + 70);
        }
      }
    }

    // Footer
    const fy = height - footerH;
    ctx.strokeStyle = theme.line;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(margin, fy);
    ctx.lineTo(width - margin, fy);
    ctx.stroke();

    const fLeft = [
      settings.cardFooter ? settings.cardFooter.trim() : '',
      settings.handle ? `@${settings.handle.replace(/^@/, '')}` : '',
      'K-Pop Fit Rater',
    ].filter(Boolean).join(' · ');
    ctx.fillStyle = theme.sub;
    ctx.font = `500 16px ${FONT_STACK}`;
    ctx.textBaseline = 'middle';
    ctx.fillText(truncateText(ctx, fLeft, width - margin * 2), margin, fy + footerH / 2);

    return canvas;
  }

  async function renderTierListCard(session, settings, rosterName, { scale = 1, small = false } = {}) {
    await loadCardFont(settings.cardFont);
    if (document.fonts && document.fonts.ready) {
      await document.fonts.ready;
    }
    setTierCuts(settings.tierCuts);
    const theme = gridTheme(settings);

    const orderedMembers = (session.order || [])
      .map((id) => {
        const m = session.members && session.members[id];
        return m ? { id, ...m } : null;
      })
      .filter(Boolean);
    const visibleMembers = settings.includeMissing
      ? orderedMembers
      : orderedMembers.filter((m) => Boolean(m.frameId));
    const buckets = groupMembersByTier(visibleMembers);
    const tierOrder = ['S', 'A', 'B', 'C', 'D'];
    if (buckets.unrated.length > 0) tierOrder.push('unrated');

    const tierColors = {
      S: { bg: '#f59e0b', fg: '#18181b', label: 'S' },
      A: { bg: theme.accent || '#8b5cf6', fg: '#ffffff', label: 'A' },
      B: { bg: '#0ea5e9', fg: '#0f172a', label: 'B' },
      C: { bg: '#10b981', fg: '#0f172a', label: 'C' },
      D: { bg: '#64748b', fg: '#f8fafc', label: 'D' },
      unrated: { bg: '#27273a', fg: '#cbd5e1', label: '—' },
    };

    const width = 1440;
    const margin = 24;
    const headerH = 88;
    const footerH = 46;
    const labelW = 54;
    const gap = 10;
    const { w: tileW, h: tileH } = TIER_TILE;
    const rowPad = 6;
    const rowGap = 8;
    const maxPerRow = Math.max(1, Math.floor((width - margin * 2 - labelW - gap - rowPad * 2) / (tileW + gap)));

    const rowHeights = tierOrder.map((key) => {
      const count = buckets[key].length;
      if (count === 0) return 52;
      const lines = Math.ceil(count / maxPerRow);
      return lines * tileH + (lines - 1) * gap + rowPad * 2;
    });
    const rowsTotalH = rowHeights.reduce((a, b) => a + b, 0) + Math.max(0, tierOrder.length - 1) * rowGap;
    const height = margin + headerH + rowsTotalH + 14 + footerH;

    const canvas = document.createElement('canvas');
    canvas.width = width * scale;
    canvas.height = height * scale;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Tier List Canvas 2D context unavailable.');
    ctx.scale(scale, scale);
    wireCanvas(ctx, settings);

    const bgGrad = ctx.createLinearGradient(0, 0, width, height);
    theme.bg.forEach((color, i) => bgGrad.addColorStop(i / 2, color));
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, width, height);

    const pictures = await loadCardPictures(session, visibleMembers.map((m) => m.id), settings, small);
    drawPattern(ctx, settings.cardPattern, width, height, { ink: theme.text, accent: theme.accent }, (settings.cardPatternPower || 100) / 100, firstPicture(pictures));
    const accentFrame = normalizeAccentFrame(settings.cardAccentFrame);
    if (accentFrame === 'glow') {
      const glow = ctx.createRadialGradient(width * 0.5, height * 0.08, 40, width * 0.5, height * 0.5, height * 0.72);
      glow.addColorStop(0, theme.isLight ? 'rgba(255, 255, 255, 0.25)' : 'rgba(255, 255, 255, 0.08)');
      glow.addColorStop(1, theme.isLight ? 'rgba(0, 0, 0, 0.06)' : 'rgba(0, 0, 0, 0.28)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, width, height);
      ctx.save();
      roundRectPath(ctx, 14, 14, width - 28, height - 28, 22);
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = theme.accent;
      ctx.globalAlpha = 0.65;
      ctx.stroke();
      ctx.restore();
    } else if (accentFrame === 'thin') {
      ctx.save();
      roundRectPath(ctx, 14, 14, width - 28, height - 28, 20);
      ctx.lineWidth = 2;
      ctx.strokeStyle = theme.line;
      ctx.stroke();
      ctx.restore();
    } else if (accentFrame === 'double') {
      ctx.save();
      roundRectPath(ctx, 12, 12, width - 24, height - 24, 22);
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = theme.accent;
      ctx.globalAlpha = 0.55;
      ctx.stroke();
      roundRectPath(ctx, 20, 20, width - 40, height - 40, 16);
      ctx.lineWidth = 1;
      ctx.strokeStyle = theme.line;
      ctx.globalAlpha = 0.9;
      ctx.stroke();
      ctx.restore();
    }

    const stats = computeSessionRatings(orderedMembers);
    const padX = margin + 4;
    const showAverage = settings.showAverage && settings.showScores;
    const avgMeasure = showAverage ? 190 : 0;
    const groupTitle = rosterName || session.groupId || 'K-Pop Fit Rater';
    const songTitle = (session.meta && session.meta.song) || '';
    const headerMain = songTitle ? `${groupTitle} · ${songTitle}` : groupTitle;

    ctx.textBaseline = 'top';
    ctx.fillStyle = theme.text;
    ctx.font = `800 36px ${FONT_STACK}`;
    ctx.part('title', ['group', 'title'], () => ctx.fillText(truncateText(ctx, headerMain, width - padX * 2 - avgMeasure), padX, margin + 4));

    const subParts = [];
    if (session.meta && session.meta.show) subParts.push(session.meta.show);
    if (session.meta && session.meta.date) subParts.push(session.meta.date);
    subParts.push('Tier List');
    const subText = subParts.join(' · ');
    const eraBadge = normalizeEraBadge(settings.cardEraBadge);
    let eraW = 0;
    if (eraBadge) {
      ctx.save();
      ctx.font = `700 14px ${FONT_STACK}`;
      eraW = Math.min(200, Math.ceil(ctx.measureText(eraBadge).width) + 22);
      ctx.restore();
    }
    const maxSubW = width - padX * 2 - avgMeasure - (eraW > 0 ? eraW + 12 : 0);
    ctx.font = `500 19px ${FONT_STACK}`;
    const truncSub = truncateText(ctx, subText, maxSubW);
    ctx.fillStyle = theme.sub;
    ctx.part('details', ['show', 'date'], () => ctx.fillText(truncSub, padX, margin + 48));
    if (eraBadge && eraW > 0) {
      const bx = padX + ctx.measureText(truncSub).width + 10;
      const by = margin + 45;
      ctx.part('era', ['era'], () => {
        roundRectPath(ctx, bx, by, eraW, 24, 999);
        ctx.fillStyle = theme.pill;
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = theme.accent;
        ctx.stroke();
        ctx.fillStyle = theme.text;
        ctx.font = `700 14px ${FONT_STACK}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(truncateText(ctx, eraBadge, eraW - 16), bx + eraW / 2, by + 13);
      }, { x: bx, y: by, w: eraW, h: 24 });
    }

    if (showAverage) {
      const avgText = stats.average !== null ? `AVG ${stats.average.toFixed(1)}` : 'UNRATED';
      const pillW = 158;
      const pillH = 42;
      const pillX = width - padX - pillW;
      const pillY = margin + 16;
      ctx.part('average', ['average'], () => {
        roundRectPath(ctx, pillX, pillY, pillW, pillH, 999);
        ctx.fillStyle = theme.pill;
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = theme.accent;
        ctx.stroke();
        ctx.fillStyle = theme.text;
        ctx.font = `700 20px ${FONT_STACK}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(avgText, pillX + pillW / 2, pillY + pillH / 2 + 1);
      }, { x: pillX, y: pillY, w: pillW, h: pillH });
    }

    // Draw tier rows
    let curY = margin + headerH;
    for (let ti = 0; ti < tierOrder.length; ti++) {
      const key = tierOrder[ti];
      const rh = rowHeights[ti];
      const tc = tierColors[key];
      const items = buckets[key];
      ctx.canvas.rows.push({ tier: key, y: curY / height, h: rh / height });

      // Row container
      roundRectPath(ctx, margin, curY, width - margin * 2, rh, 14);
      ctx.fillStyle = theme.isLight ? 'rgba(255, 255, 255, 0.72)' : 'rgba(15, 23, 42, 0.56)';
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = theme.line;
      ctx.stroke();

      // Left tier badge block
      roundRectPath(ctx, margin, curY, labelW, rh, 12);
      ctx.fillStyle = tc.bg;
      ctx.fill();
      ctx.fillStyle = tc.fg;
      ctx.font = `800 ${key === 'unrated' ? 24 : 30}px ${FONT_STACK}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(tc.label, margin + labelW / 2, curY + rh / 2 + 1);
      ctx.textAlign = 'left';

      const startX = margin + labelW + rowPad + 4;
      if (items.length === 0) {
        ctx.fillStyle = theme.isLight ? 'rgba(100, 116, 139, 0.45)' : 'rgba(148, 163, 184, 0.4)';
        ctx.font = `500 18px ${FONT_STACK}`;
        ctx.textBaseline = 'middle';
        ctx.fillText('—', startX + 10, curY + rh / 2);
      } else {
        for (let i = 0; i < items.length; i++) {
          const m = items[i];
          const col = i % maxPerRow;
          const line = Math.floor(i / maxPerRow);
          const tx = startX + col * (tileW + gap);
          const ty = curY + rowPad + line * (tileH + gap);

          ctx.save();
          const tile = { x: tx, y: ty, w: tileW, h: tileH };
          cutPath(ctx, settings.cardCut, tile, 12);
          ctx.clip();
          if (!drawPictures(ctx, pictures.get(m.id), { x: tx, y: ty, w: tileW, h: tileH }, settings, m.id)) {
            ctx.fillStyle = theme.empty;
            ctx.fillRect(tx, ty, tileW, tileH);
            ctx.fillStyle = '#52525b';
            ctx.font = `600 16px ${FONT_STACK}`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('No Photo', tx + tileW / 2, ty + tileH / 2 - 10);
            ctx.textAlign = 'left';
          }

          const g = ctx.createLinearGradient(0, ty + tileH - 70, 0, ty + tileH);
          g.addColorStop(0, 'rgba(0,0,0,0)');
          g.addColorStop(1, 'rgba(0,0,0,0.88)');
          ctx.fillStyle = g;
          ctx.fillRect(tx, ty + tileH - 70, tileW, 70);

          if (settings.showScores && settings.cardScoreStyle === 'own' && typeof m.score === 'number' && Number.isFinite(m.score)) {
            ctx.part(`score:${m.id}`, ['score'], () => {
              roundRectPath(ctx, tx + tileW - 58, ty + 8, 50, 30, 8);
              ctx.fillStyle = key === 'S' ? 'rgba(245, 158, 11, 0.94)' : 'rgba(15, 23, 42, 0.85)';
              ctx.fill();
              ctx.fillStyle = key === 'S' ? '#18181b' : '#f8fafc';
              ctx.font = `800 16px ${FONT_STACK}`;
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillText(m.score.toFixed(1), tx + tileW - 33, ty + 24);
            }, { x: tx + tileW - 58, y: ty + 8, w: 50, h: 30 });
          }

          ctx.fillStyle = '#ffffff';
          ctx.font = `700 20px ${FONT_STACK}`;
          ctx.textBaseline = 'bottom';
          ctx.part(`name:${m.id}`, ['name'], () => ctx.fillText(truncateText(ctx, m.name || '', tileW - 18), tx + 9, ty + tileH - 9));
          ctx.restore();

          if (settings.cardCut === 'none') roundRectPath(ctx, tx + 1, ty + 1, tileW - 2, tileH - 2, 12);
          else cutPath(ctx, settings.cardCut, tile);
          ctx.lineWidth = settings.cardLine || 2;
          ctx.strokeStyle = settings.cardLineColor || (key === 'unrated' ? theme.line : tc.bg);
          ctx.stroke();
          if (settings.showScores && key !== 'unrated') drawScoreOn(ctx, m.id, formatRatingDisplay(m.score, settings.ratingMode), settings, tile, theme.accent);
        }
      }

      curY += rh + rowGap;
    }

    // Footer
    const fy = height - footerH;
    ctx.strokeStyle = theme.line;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padX, fy);
    ctx.lineTo(width - padX, fy);
    ctx.stroke();

    const fCenterY = fy + footerH / 2 + 2;
    ctx.textBaseline = 'middle';
    const leftLabel = [
      settings.cardFooter ? settings.cardFooter.trim() : '',
      settings.handle ? `@${settings.handle.replace(/^@/, '')}` : '',
      settings.showVideoUrlOnCard && session.videoId ? `https://youtu.be/${videoOf(session.videoId)}` : '',
      (session.meta && session.meta.videoTitle) || '',
    ].filter(Boolean).join(' · ');
    const mvpLabel = stats.mvpNames.length > 0 ? `MVP: ${stats.mvpNames.join(', ')}` : 'MVP: —';
    const showMvp = settings.showMvp && settings.showScores;
    const mvpMaxW = showMvp ? 380 : 0;

    ctx.fillStyle = theme.sub;
    ctx.font = `500 18px ${FONT_STACK}`;
    ctx.part('credit', ['caption', 'handle', 'video'], () => ctx.fillText(truncateText(ctx, leftLabel, width - padX * 2 - mvpMaxW - 20), padX, fCenterY));

    if (showMvp) {
      ctx.fillStyle = theme.mvp;
      ctx.font = `700 18px ${FONT_STACK}`;
      ctx.textAlign = 'right';
      ctx.part('mvp', ['mvp'], () => ctx.fillText(truncateText(ctx, mvpLabel, mvpMaxW), width - padX, fCenterY));
      ctx.textAlign = 'left';
    }

    if (settings.cardWatermark && settings.handle) {
      const wmText = `@${settings.handle.replace(/^@/, '')}`;
      ctx.save();
      ctx.globalAlpha = 0.34;
      ctx.fillStyle = theme.text;
      ctx.font = `700 16px ${FONT_STACK}`;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'bottom';
      ctx.fillText(truncateText(ctx, wmText, 260), width - padX, fy - 10);
      ctx.restore();
    }

    await drawExtras(ctx, session, settings, width, height, theme.text, small, theme.accent);
    return canvas;
  }

  // =========================================================================
  // App only: draws the card styles of looks.js (lettering, backgrounds, photo shapes, frames, scores)
  // and the looks that came with them.
  // =========================================================================

  // --- Lettering ---
  const cardFontFiles = new Map(); // font id to a promise

  // Resolves when a lettering can be drawn. If its file can't load, the system font stands in.
  function loadCardFont(id) {
    const font = CARD_FONTS[id];
    if (!font || !font.file) return font ? loadLookFonts(window) : Promise.resolve();
    if (!cardFontFiles.has(id)) {
      cardFontFiles.set(id, new FontFace(font.family, `url(fonts/${font.file}.woff2)`, { weight: String(font.weight || 400) }).load()
        .then((face) => { document.fonts.add(face); })
        .catch(() => { cardFontFiles.delete(id); }));
    }
    return cardFontFiles.get(id);
  }

  function cardFontAt(id, px) {
    const f = CARD_FONTS[id] || CARD_FONTS.plain;
    return `${f.style ? `${f.style} ` : ''}${f.weight || 400} ${(px * f.k).toFixed(2)}px ${f.family === 'system-ui' ? '' : `"${f.family}", `}${FONT_STACK}`;
  }

  const fontSetter = Object.getOwnPropertyDescriptor(CanvasRenderingContext2D.prototype, 'font');

  // Every look asks for its own fonts. This hands it the chosen lettering instead wherever it asks
  // for a display font or bold text, so no look has to know about it. Returns a way to stop.
  function wireLettering(ctx, settings) {
    const id = settings.cardFont === 'own' ? '' : settings.cardFont;
    const size = (settings.cardTextSize || 100) / 100;
    if (!id && size === 1 && !settings.cardCaps) return () => {};
    Object.defineProperty(ctx, 'font', {
      configurable: true,
      get: () => fontSetter.get.call(ctx),
      set(value) {
        const match = /([\d.]+)px/.exec(value);
        if (!match) {
          fontSetter.set.call(ctx, value);
          return;
        }
        const px = Number(match[1]) * size;
        const strong = /KFR|\b[6789]00\b/.test(value);
        fontSetter.set.call(ctx, id && strong ? cardFontAt(id, px) : value.replace(/[\d.]+px/, `${px}px`));
      },
    });
    if (settings.cardCaps) {
      const paint = ctx.fillText;
      const measure = ctx.measureText;
      ctx.fillText = (text, ...at) => paint.call(ctx, String(text).toUpperCase(), ...at);
      ctx.measureText = (text) => measure.call(ctx, String(text).toUpperCase());
      return () => { delete ctx.font; ctx.fillText = paint; ctx.measureText = measure; };
    }
    return () => { delete ctx.font; };
  }

  // --- Shapes ---
  function starPath(ctx, x, y, r, points, inner) {
    ctx.beginPath();
    for (let i = 0; i < points * 2; i++) {
      const a = (i * Math.PI) / points - Math.PI / 2;
      const d = i % 2 ? r * inner : r;
      ctx.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
    }
    ctx.closePath();
  }

  function heartPath(ctx, x, y, w, h) {
    const p = (px, py) => [x + (px / 100) * w, y + (py / 100) * h];
    ctx.beginPath();
    ctx.moveTo(...p(50, 100));
    ctx.bezierCurveTo(...p(14, 72), ...p(0, 52), ...p(0, 30));
    ctx.bezierCurveTo(...p(0, 11), ...p(13, 0), ...p(27, 0));
    ctx.bezierCurveTo(...p(38, 0), ...p(46, 6), ...p(50, 15));
    ctx.bezierCurveTo(...p(54, 6), ...p(62, 0), ...p(73, 0));
    ctx.bezierCurveTo(...p(87, 0), ...p(100, 11), ...p(100, 30));
    ctx.bezierCurveTo(...p(100, 52), ...p(86, 72), ...p(50, 100));
    ctx.closePath();
  }

  // The outline a picture is cut to
  function cutPath(ctx, cut, { x, y, w, h }, round = 0) {
    const lines = (...points) => {
      ctx.beginPath();
      points.forEach(([px, py]) => ctx.lineTo(px, py));
      ctx.closePath();
    };
    const small = Math.min(w, h);
    if (cut === 'arch') {
      const r = Math.min(w / 2, h * 0.6);
      ctx.beginPath();
      ctx.moveTo(x, y + h);
      ctx.lineTo(x, y + r);
      ctx.ellipse(x + w / 2, y + r, w / 2, r, 0, Math.PI, Math.PI * 2);
      ctx.lineTo(x + w, y + h);
      ctx.closePath();
    } else if (cut === 'oval') {
      ctx.beginPath();
      ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
      ctx.closePath();
    } else if (cut === 'slant') {
      const s = w * 0.12;
      lines([x + s, y], [x + w, y], [x + w - s, y + h], [x, y + h]);
    } else if (cut === 'notch') {
      const s = small * 0.13;
      lines([x + s, y], [x + w - s, y], [x + w, y + s], [x + w, y + h - s], [x + w - s, y + h], [x + s, y + h], [x, y + h - s], [x, y + s]);
    } else if (cut === 'hexagon') {
      const s = Math.min(h * 0.24, w * 0.4);
      lines([x + w / 2, y], [x + w, y + s], [x + w, y + h - s], [x + w / 2, y + h], [x, y + h - s], [x, y + s]);
    } else if (cut === 'heart') {
      const hh = Math.min(h, w * 1.25);
      heartPath(ctx, x, y + (h - hh) / 2, w, hh);
    } else if (cut === 'stamp') {
      // Half circles bitten out of every side
      const nx = Math.max(4, Math.round(w / (small * 0.09)));
      const ny = Math.max(4, Math.round(h / (small * 0.09)));
      const bite = (from, to, n) => {
        const [dx, dy] = [(to[0] - from[0]) / n, (to[1] - from[1]) / n];
        const step = Math.hypot(dx, dy);
        const a = Math.atan2(dy, dx);
        for (let i = 0; i < n; i++) {
          ctx.arc(from[0] + dx * (i + 0.5), from[1] + dy * (i + 0.5), step * 0.3, a + Math.PI, a, true);
          ctx.lineTo(from[0] + dx * (i + 1), from[1] + dy * (i + 1));
        }
      };
      ctx.beginPath();
      ctx.moveTo(x, y);
      bite([x, y], [x + w, y], nx);
      bite([x + w, y], [x + w, y + h], ny);
      bite([x + w, y + h], [x, y + h], nx);
      bite([x, y + h], [x, y], ny);
      ctx.closePath();
    } else if (round) roundRectPath(ctx, x, y, w, h, Math.min(round, small / 2));
    else {
      ctx.beginPath();
      ctx.rect(x, y, w, h);
    }
  }

  const hasPhotoStyle = (s) => (s.cardCut && s.cardCut !== 'none') || s.cardLine > 0 || s.cardShadow > 0;

  // Draws what is in a picture's box with the chosen outline, shadow and line around it
  function drawCut(ctx, settings, box, line, draw) {
    if (!hasPhotoStyle(settings) || !(box.w > 0 && box.h > 0)) return draw();
    const path = () => cutPath(ctx, settings.cardCut, box, settings.cardRound);
    if (settings.cardShadow) {
      const at = ctx.getTransform();
      const k = Math.hypot(at.a, at.b); // Shadows don't follow the scale by themselves
      ctx.save();
      ctx.shadowColor = `rgba(0, 0, 0, ${0.2 + settings.cardShadow / 150})`;
      ctx.shadowBlur = settings.cardShadow * k;
      ctx.shadowOffsetY = settings.cardShadow * 0.35 * k;
      ctx.fillStyle = '#000000';
      path();
      ctx.fill();
      ctx.restore();
    }
    ctx.save();
    path();
    ctx.clip();
    const out = draw();
    ctx.restore();
    if (settings.cardLine) {
      ctx.save();
      path();
      ctx.lineJoin = 'round';
      ctx.lineWidth = settings.cardLine;
      ctx.strokeStyle = settings.cardLineColor || line;
      ctx.stroke();
      ctx.restore();
    }
    return out;
  }

  // --- Backgrounds ---
  function mixHex(a, b, share) {
    const part = (hex, i) => parseInt(hex.slice(i, i + 2), 16);
    return `#${[1, 3, 5].map((i) => Math.round(part(a, i) + (part(b, i) - part(a, i)) * share).toString(16).padStart(2, '0')).join('')}`;
  }

  // The same numbers every time, so a card looks the same whenever it is drawn
  function steadyRandom(seed) {
    let a = seed;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function drawPattern(ctx, kind, w, h, pal, power = 1, photo = null) {
    const { ink, accent } = pal;
    const soft = (share) => { ctx.globalAlpha = Math.min(1, share * power); };
    const every = (step, run) => {
      for (let y = step / 2, row = 0; y < h + step; y += step, row++) for (let x = step / 2; x < w + step; x += step) run(x + (row % 2 ? step / 2 : 0), y, row);
    };
    const random = steadyRandom(7);
    ctx.save();
    ctx.fillStyle = ink;
    ctx.strokeStyle = ink;
    if (kind === 'photo' && photo) {
      const tiny = document.createElement('canvas');
      tiny.width = 27;
      tiny.height = Math.max(8, Math.round((27 * h) / w));
      const t = tiny.getContext('2d');
      const sr = sourceRect(photo.width, photo.height, w / h, null);
      t.filter = 'saturate(1.3)';
      t.drawImage(photo, sr.sx, sr.sy, sr.sw, sr.sh, 0, 0, tiny.width, tiny.height);
      soft(0.55);
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(tiny, 0, 0, w, h);
    } else if (kind === 'dots') {
      soft(0.13);
      every(44, (x, y) => { ctx.beginPath(); ctx.arc(x, y, 6, 0, Math.PI * 2); ctx.fill(); });
    } else if (kind === 'halftone') {
      soft(0.24);
      ctx.fillStyle = accent;
      every(26, (x, y) => {
        const r = 12 * Math.max(0, (x / w + y / h) / 2 - 0.28) * 1.4;
        if (r < 0.6) return;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      });
    } else if (kind === 'grid') {
      soft(0.13);
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let x = 0; x <= w; x += 45) { ctx.moveTo(x, 0); ctx.lineTo(x, h); }
      for (let y = 0; y <= h; y += 45) { ctx.moveTo(0, y); ctx.lineTo(w, y); }
      ctx.stroke();
    } else if (kind === 'stripes') {
      soft(0.1);
      ctx.lineWidth = 26;
      ctx.beginPath();
      for (let x = -h; x < w + h; x += 74) { ctx.moveTo(x, h + 20); ctx.lineTo(x + h + 20, -20); }
      ctx.stroke();
    } else if (kind === 'checks') {
      soft(0.1);
      for (let y = 0; y < h; y += 60) for (let x = (y / 60) % 2 ? 60 : 0; x < w; x += 120) ctx.fillRect(x, y, 60, 60);
    } else if (kind === 'rays') {
      soft(0.12);
      const far = Math.hypot(w, h);
      for (let i = 0; i < 18; i++) {
        const a = (i * Math.PI) / 9;
        ctx.beginPath();
        ctx.moveTo(w / 2, h * 0.42);
        ctx.lineTo(w / 2 + Math.cos(a) * far, h * 0.42 + Math.sin(a) * far);
        ctx.lineTo(w / 2 + Math.cos(a + Math.PI / 18) * far, h * 0.42 + Math.sin(a + Math.PI / 18) * far);
        ctx.fill();
      }
    } else if (kind === 'waves') {
      soft(0.13);
      ctx.lineWidth = 7;
      for (let y = -20; y < h + 60; y += 54) {
        ctx.beginPath();
        for (let x = -20; x <= w + 20; x += 12) ctx.lineTo(x, y + Math.sin(x / 52) * 15);
        ctx.stroke();
      }
    } else if (kind === 'stars' || kind === 'hearts') {
      soft(0.32);
      ctx.fillStyle = accent;
      every(108, (x, y, row) => {
        const z = row % 2 ? 15 : 24;
        if (kind === 'stars') starPath(ctx, x, y, z, 5, 0.46);
        else heartPath(ctx, x - z, y - z * 0.9, z * 2, z * 1.8);
        ctx.fill();
      });
    } else if (kind === 'sparkle') {
      for (let i = 0; i < 90; i++) {
        soft(0.2 + random() * 0.5);
        ctx.fillStyle = random() < 0.4 ? accent : '#ffffff';
        starPath(ctx, random() * w, random() * h, 5 + random() ** 3 * 34, 4, 0.16);
        ctx.fill();
      }
    } else if (kind === 'confetti') {
      const colors = [accent, ink, '#ffcf3f', '#4cc9f0', '#ff6fb5'];
      for (let i = 0; i < 150; i++) {
        soft(0.5);
        ctx.save();
        ctx.translate(random() * w, random() * h);
        ctx.rotate(random() * 6);
        ctx.fillStyle = colors[Math.floor(random() * colors.length)];
        ctx.fillRect(-9, -4, 18, 8);
        ctx.restore();
      }
    }
    ctx.restore();
  }

  // The empty card: color, or a fade between two, and the pattern on it
  function drawBack(ctx, w, h, pal, settings, photo) {
    if (settings.cardBack2) {
      const fade = ctx.createLinearGradient(0, 0, w * 0.35, h);
      fade.addColorStop(0, pal.bg);
      fade.addColorStop(1, settings.cardBack2);
      ctx.fillStyle = fade;
    } else ctx.fillStyle = pal.bg;
    ctx.fillRect(0, 0, w, h);
    drawPattern(ctx, settings.cardPattern, w, h, pal, (settings.cardPatternPower || 100) / 100, photo);
  }

  // Colors chosen by hand win over the look's own, and the rest follows them
  function ownColors(pal, settings) {
    const { cardBack, cardInk, cardMark } = settings;
    if (cardBack) {
      const isLight = hexLuminance(cardBack) > 0.4;
      Object.assign(pal, { bg: cardBack, label: cardBack, empty: mixHex(cardBack, isLight ? '#000000' : '#ffffff', 0.12), deep: mixHex(cardBack, '#000000', 0.45) });
    }
    if (cardInk) pal.ink = pal.sub = pal.labelInk = cardInk;
    if (cardMark) pal.accent = cardMark;
    if (pal.score && (cardBack || cardMark)) {
      const readable = [cardMark, pal.score, pal.ink].filter(Boolean).find((c) => contrastRatio(c, pal.bg) >= 2.6);
      pal.score = readable || pal.ink;
    }
    return pal;
  }

  // The classic grid and the tier list keep their colors in another form
  function gridTheme(settings) {
    const { cardBack, cardBack2, cardInk, cardMark } = settings;
    if (!cardBack && !cardInk && !cardMark) return resolveCardTheme(settings);
    const from = cardBack || cardMark ? { cardTheme: 'custom', customThemeBg: cardBack || resolveCardTheme(settings).bg[0], customThemeAccent: cardMark || resolveCardTheme(settings).accent } : settings;
    const theme = { ...resolveCardTheme(from) };
    if (cardBack2) {
      const bg0 = cardBack || theme.bg[0];
      theme.bg = [bg0, mixHex(bg0, cardBack2, 0.5), cardBack2];
    }
    if (cardInk) theme.text = theme.sub = theme.mvp = cardInk;
    return theme;
  }

  // --- On top of the card ---
  let grainTile = null;

  function drawFinish(ctx, kind, w, h) {
    ctx.save();
    if (kind === 'grain') {
      if (!grainTile) {
        grainTile = document.createElement('canvas');
        grainTile.width = grainTile.height = 256;
        const g = grainTile.getContext('2d');
        const data = g.createImageData(256, 256);
        const random = steadyRandom(3);
        for (let i = 0; i < data.data.length; i += 4) {
          data.data[i] = data.data[i + 1] = data.data[i + 2] = random() * 255;
          data.data[i + 3] = 255;
        }
        g.putImageData(data, 0, 0);
      }
      ctx.globalCompositeOperation = 'overlay';
      ctx.globalAlpha = 0.24;
      ctx.fillStyle = ctx.createPattern(grainTile, 'repeat');
      ctx.fillRect(0, 0, w, h);
    } else if (kind === 'lines') {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.2)';
      for (let y = 0; y < h; y += 6) ctx.fillRect(0, y, w, 2.5);
    } else if (kind === 'leak') {
      ctx.globalCompositeOperation = 'screen';
      for (const [x, y, r, color] of [[0, h * 0.25, w * 0.75, '255, 120, 40'], [w, h * 0.8, w * 0.6, '255, 60, 110']]) {
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, `rgba(${color}, 0.62)`);
        g.addColorStop(1, `rgba(${color}, 0)`);
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      }
    } else if (kind === 'vignette') {
      const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.38, w / 2, h / 2, Math.hypot(w, h) * 0.56);
      g.addColorStop(0, 'rgba(0, 0, 0, 0)');
      g.addColorStop(1, 'rgba(0, 0, 0, 0.62)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    } else if (kind === 'gloss') {
      const g = ctx.createLinearGradient(0, h * 0.1, w, h * 0.9);
      [[0, 0], [0.3, 0], [0.38, 0.3], [0.46, 0.05], [0.52, 0.2], [0.6, 0], [1, 0]].forEach(([at, a]) => g.addColorStop(at, `rgba(255, 255, 255, ${a})`));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }
    ctx.restore();
  }

  function drawFrame(ctx, kind, w, h, color) {
    if (!kind || kind === 'none') return;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    const box = (inset, line) => {
      ctx.lineWidth = line;
      ctx.strokeRect(inset, inset, w - inset * 2, h - inset * 2);
    };
    if (kind === 'line') box(10, 4);
    else if (kind === 'double') {
      box(7, 5);
      box(17, 2);
    } else if (kind === 'thick') box(11, 22);
    else if (kind === 'dashed') {
      ctx.setLineDash([20, 13]);
      ctx.lineCap = 'round';
      box(11, 5);
    } else if (kind === 'corners') {
      ctx.lineWidth = 9;
      const s = Math.min(w, h) * 0.1;
      for (const [x, y, dx, dy] of [[11, 11, 1, 1], [w - 11, 11, -1, 1], [w - 11, h - 11, -1, -1], [11, h - 11, 1, -1]]) {
        ctx.beginPath();
        ctx.moveTo(x + dx * s, y);
        ctx.lineTo(x, y);
        ctx.lineTo(x, y + dy * s);
        ctx.stroke();
      }
    } else if (kind === 'film') {
      ctx.fillStyle = '#0b0b0b';
      ctx.fillRect(0, 0, 38, h);
      ctx.fillRect(w - 38, 0, 38, h);
      ctx.fillStyle = '#f2efe8';
      for (let y = 12; y < h; y += 40) {
        for (const x of [10, w - 28]) {
          roundRectPath(ctx, x, y, 18, 22, 4);
          ctx.fill();
        }
      }
    } else if (kind === 'neon') {
      const k = ctx.getTransform().a;
      ctx.shadowColor = color;
      ctx.shadowBlur = 26 * k;
      roundRectPath(ctx, 15, 15, w - 30, h - 30, 24);
      ctx.lineWidth = 7;
      ctx.stroke();
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
    }
    ctx.restore();
  }

  // --- Scores ---
  // A score of size `z` around the middle x, y
  function drawScoreMark(ctx, style, score, x, y, z, color) {
    const on = hexLuminance(normalizeHexColor(color, '#ffffff')) > 0.36 ? '#141414' : '#ffffff';
    let ink = on;
    let size = z * (score.length > 3 ? 0.33 : 0.41);
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = color;
    ctx.lineJoin = 'round';
    const outlined = (width = z * 0.07) => {
      ctx.lineWidth = width;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
      ctx.fill();
    };
    if (style === 'plain') {
      ctx.font = boldFont(z * 0.8);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = z * 0.14;
      ctx.strokeStyle = on === '#ffffff' ? '#ffffff' : '#141414';
      ctx.strokeText(score, 0, 0);
      ctx.fillText(score, 0, 0);
      ctx.restore();
      return;
    }
    if (style === 'circle') {
      ctx.beginPath();
      ctx.arc(0, 0, z * 0.45, 0, Math.PI * 2);
      outlined();
    } else if (style === 'pill') {
      roundRectPath(ctx, -z * 0.5, -z * 0.27, z, z * 0.54, z * 0.27);
      ctx.fill();
    } else if (style === 'star') {
      starPath(ctx, 0, z * 0.03, z * 0.56, 5, 0.6);
      outlined();
      size *= 0.8;
    } else if (style === 'heart') {
      ctx.rotate(0.14);
      heartPath(ctx, -z * 0.5, -z * 0.44, z, z * 0.92);
      outlined();
      size *= 0.95;
    } else if (style === 'burst') {
      ctx.rotate(-0.14);
      starPath(ctx, 0, 0, z * 0.54, 14, 0.84);
      ctx.fill();
    } else if (style === 'tag') {
      ctx.beginPath();
      for (const [px, py] of [[-0.5, -0.27], [0.34, -0.27], [0.54, 0], [0.34, 0.27], [-0.5, 0.27]]) ctx.lineTo(px * z, py * z);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = on;
      ctx.beginPath();
      ctx.arc(z * 0.38, 0, z * 0.04, 0, Math.PI * 2);
      ctx.fill();
      ctx.translate(-z * 0.08, 0);
      size *= 0.95;
    } else if (style === 'stamp') {
      ctx.rotate(-0.22);
      ctx.globalAlpha = 0.92;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
      ctx.beginPath();
      ctx.arc(0, 0, z * 0.48, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = z * 0.05;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, z * 0.39, 0, Math.PI * 2);
      ctx.lineWidth = z * 0.02;
      ctx.stroke();
      ink = color;
    }
    ctx.fillStyle = ink;
    ctx.font = boldFont(size);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(score, 0, size * 0.05);
    ctx.restore();
  }

  // The chosen score mark in a corner of a member's box
  function drawScoreOn(ctx, id, score, settings, t, color) {
    const { cardScoreStyle: style, cardScoreSpot: spot } = settings;
    if (style === 'own' || !score) return;
    const z = clamp(Math.min(t.w, t.h) * 0.3, 44, 150);
    const x = spot[1] === 'r' ? t.x + t.w - z * 0.6 : t.x + z * 0.6;
    const y = spot[0] === 't' ? t.y + z * 0.6 : t.y + t.h - z * 0.6;
    ctx.part(`score:${id}`, ['score'], () => drawScoreMark(ctx, style, score, x, y, z, color), { x: x - z / 2, y: y - z / 2, w: z, h: z });
  }

  // =========================================================================
  // The looks of looks.js
  // =========================================================================
  const softFont = (weight) => (px) => `${weight} ${px}px ${FONT_STACK}`;

  // A title with a line of details, and the average and credit on the right
  function drawHeading(card, { x, y, w, size, font, small = 22, gap = 1.5, align = 'left' }) {
    const { ctx, pal } = card;
    const low = [card.average, card.mvp, card.credit].filter(Boolean).join('   ');
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = align;
    const at = align === 'center' ? x + w / 2 : x;
    ctx.fillStyle = pal.ink;
    // The details stay clear of letters that reach below the line
    const under = Math.max(small * gap, fitSize(ctx, card.title, w, size, font, 24) * 0.27 + small);
    ctx.part('title', ['title'], () => fitText(ctx, card.title, at, y, w, size, font, 24));
    ctx.fillStyle = pal.sub;
    ctx.font = softFont(500)(small);
    const details = [card.title === card.group ? '' : card.group, card.show, card.date, card.era].filter(Boolean).join(', ');
    ctx.part('details', ['group', 'show', 'date', 'era'], () => ctx.fillText(truncateText(ctx, details, align === 'center' ? w : w * 0.52), at, y + under));
    if (!low) return;
    ctx.textAlign = align === 'center' ? 'center' : 'right';
    ctx.part('credit', ['average', 'mvp', 'caption', 'handle'], () => ctx.fillText(truncateText(ctx, low, align === 'center' ? w : w * 0.46), align === 'center' ? at : x + w, y + under + (align === 'center' ? small * 1.35 : 0)));
    ctx.textAlign = 'left';
  }

  function drawNote(card, member, x, y, w, size, color) {
    const note = card.noteOf(member);
    if (!note || w < 60) return;
    const { ctx } = card;
    ctx.fillStyle = color;
    ctx.font = softFont(500)(size);
    ctx.part(`note:${member.id}`, ['note'], () => ctx.fillText(truncateText(ctx, note, w), x, y));
  }

  function drawCover(card) {
    const { ctx, layout, ranked, pal, settings } = card;
    const { width, height, strip } = layout;
    const abril = (px) => `400 ${px}px "KFR Bodoni", ${FONT_STACK}`;
    if (!ranked.length) return;
    card.tiles(({ member }, i, t) => {
      if (i) return;
      card.photo(member, t);
      const tint = normalizeHexColor(settings.cardBack, '#000000');
      // Dark letters need much more of the light color behind them than the other way round
      const strong = hexLuminance(normalizeHexColor(pal.ink, '#ffffff')) < 0.3;
      const fade = (y0, y1, stops) => {
        const g = ctx.createLinearGradient(0, y0, 0, y1);
        stops.forEach(([at, alpha]) => g.addColorStop(at, `${tint}${alpha}`));
        ctx.fillStyle = g;
        ctx.fillRect(t.x, y0, t.w, y1 - y0);
      };
      fade(t.y, t.y + (strong ? 420 : 330), strong ? [[0, 'f0'], [0.6, 'd0'], [1, '00']] : [[0, 'b0'], [1, '00']]);
      if (strong) fade(strip - 330, t.y + t.h, [[0, '00'], [0.3, 'd0'], [1, 'f4']]);
      else fade(t.y + t.h * 0.5, t.y + t.h, [[0, '00'], [1, 'e6']]);
    });
    ctx.fillStyle = pal.ink;
    ctx.textAlign = 'center';
    const titleSize = fitSize(ctx, card.title, width - 60, 210, abril, 60);
    ctx.part('title', ['title'], () => fitText(ctx, card.title, width / 2, 34 + titleSize * 0.72, width - 60, 210, abril, 60));
    const under = 34 + titleSize * 1.02 + 24;
    ctx.font = softFont(700)(23);
    const line = [card.title === card.group ? '' : card.group, card.show, card.date, card.era].filter(Boolean).join('   ');
    ctx.part('details', ['group', 'show', 'date', 'era'], () => ctx.fillText(truncateText(ctx, line, width - 60), width / 2, under));
    ctx.textAlign = 'left';

    const { member } = ranked[0];
    const score = card.anyScore(member); // Always here, where a score mark would cover the title
    const base = strip - 34;
    let used = 0;
    if (score) {
      ctx.fillStyle = pal.accent;
      ctx.font = abril(170);
      used = ctx.measureText(score).width + 34;
      ctx.part(`score:${member.id}`, ['score'], () => ctx.fillText(score, 30, base));
    }
    ctx.fillStyle = pal.ink;
    const note = card.noteOf(member);
    ctx.part(`name:${member.id}`, ['name'], () => fitText(ctx, member.name, 32 + used, base - (note ? 34 : 0), width - 64 - used, 96, abril, 34));
    drawNote(card, member, 34 + used, base, width - 70 - used, 25, pal.ink);

    card.tiles(({ member: m }, i, t) => {
      card.photo(m, t);
      ctx.save();
      if (!hasPhotoStyle(settings)) {
        ctx.strokeStyle = pal.ink;
        ctx.lineWidth = 3;
        ctx.strokeRect(t.x, t.y, t.w, t.h);
      }
      const size = clamp(t.w * 0.15, 17, 32);
      const s = card.scoreOf(m);
      ctx.shadowColor = 'rgba(0, 0, 0, 0.75)';
      ctx.shadowBlur = 14 * ctx.getTransform().a;
      ctx.fillStyle = '#ffffff';
      ctx.part(`name:${m.id}`, ['name'], () => fitText(ctx, m.name, t.x + 10, t.y + t.h - 12, t.w - 20 - (s ? size * 2.1 : 0), size, softFont(800), 11));
      if (s) {
        ctx.textAlign = 'right';
        ctx.font = abril(size * 1.35);
        ctx.part(`score:${m.id}`, ['score'], () => ctx.fillText(s, t.x + t.w - 10, t.y + t.h - 12));
      }
      ctx.restore();
    }, 1);
    ctx.fillStyle = pal.ink;
    ctx.font = softFont(600)(21);
    ctx.part('average', ['average', 'mvp'], () => ctx.fillText([card.average, card.mvp].filter(Boolean).join('   '), 32, height - 28));
    ctx.textAlign = 'right';
    ctx.part('credit', ['caption', 'handle'], () => ctx.fillText(truncateText(ctx, card.credit, width * 0.5), width - 32, height - 28));
    ctx.textAlign = 'left';
  }

  function drawClean(card) {
    const { ctx, layout, pal } = card;
    drawHeading(card, { x: 56, y: 118, w: layout.width - 112, size: 88, small: 23, font: (px) => `400 ${px}px "KFR Bodoni", ${FONT_STACK}` });
    card.tiles(({ member }, i, t) => {
      card.photo(member, t);
      const base = t.y + t.h + 34;
      const size = clamp(t.w * 0.11, 18, 32);
      const score = card.scoreOf(member);
      let used = 0;
      if (score) {
        ctx.fillStyle = pal.accent;
        ctx.font = softFont(700)(size);
        used = ctx.measureText(score).width + 12;
        ctx.textAlign = 'right';
        ctx.part(`score:${member.id}`, ['score'], () => ctx.fillText(score, t.x + t.w, base));
        ctx.textAlign = 'left';
      }
      ctx.fillStyle = pal.ink;
      ctx.part(`name:${member.id}`, ['name'], () => fitText(ctx, member.name, t.x, base, t.w - used, size, softFont(700), 12));
      drawNote(card, member, t.x, base + 23, t.w, 16, pal.sub);
    });
  }

  function drawScrapbook(card) {
    const { ctx, layout, pal } = card;
    const pen = (px) => `400 ${px}px "KFR Pen", ${FONT_STACK}`;
    drawHeading(card, { x: 48, y: 104, w: layout.width - 96, size: 104, small: 25, gap: 1.6, font: pen });
    const angles = [-2.2, 1.6, -1.2, 2.4, -1.7, 1.1];
    const tapes = [pal.accent, '#8fc7b5', '#f2c14e', '#a7b8e8'];
    card.tiles(({ member }, i, t) => {
      const low = clamp(t.h * 0.15, 40, 74);
      const edge = clamp(t.w * 0.035, 8, 16);
      ctx.save();
      ctx.translate(t.x + t.w / 2, t.y + t.h / 2);
      ctx.rotate((angles[i % angles.length] * Math.min(1, 480 / t.w) * Math.PI) / 180);
      ctx.translate(-t.w / 2, -t.h / 2);
      ctx.save();
      const k = Math.hypot(ctx.getTransform().a, ctx.getTransform().b);
      ctx.shadowColor = 'rgba(60, 35, 10, 0.38)';
      ctx.shadowBlur = 22 * k;
      ctx.shadowOffsetY = 8 * k;
      ctx.fillStyle = '#fffdf8';
      ctx.fillRect(0, 0, t.w, t.h);
      ctx.restore();
      card.photo(member, { x: edge, y: edge, w: t.w - edge * 2, h: t.h - edge - low });
      const score = card.scoreOf(member);
      const size = low * 0.82;
      const base = t.h - low * 0.27;
      let used = 0;
      ctx.fillStyle = pal.accent;
      if (score) {
        ctx.font = pen(size);
        used = ctx.measureText(score).width + 14;
        ctx.textAlign = 'right';
        ctx.part(`score:${member.id}`, ['score'], () => ctx.fillText(score, t.w - edge - 4, base));
        ctx.textAlign = 'left';
      }
      ctx.fillStyle = '#33261b';
      ctx.part(`name:${member.id}`, ['name'], () => fitText(ctx, member.name, edge + 4, base, t.w - edge * 2 - 8 - used, size, pen, 15));
      // Tape across the top
      ctx.save();
      ctx.translate(t.w * (i % 2 ? 0.7 : 0.3), 2);
      ctx.rotate(i % 2 ? 0.12 : -0.14);
      ctx.globalAlpha = 0.72;
      ctx.fillStyle = tapes[i % tapes.length];
      const tw = clamp(t.w * 0.32, 60, 150);
      ctx.fillRect(-tw / 2, -17, tw, 34);
      ctx.globalAlpha = 0.25;
      ctx.fillStyle = '#ffffff';
      for (let x = -tw / 2 + 6; x < tw / 2; x += 16) ctx.fillRect(x, -17, 6, 34);
      ctx.restore();
      ctx.restore();
    });
  }

  function drawContact(card) {
    const { ctx, layout, pal } = card;
    const { width } = layout;
    const mono = (px) => `700 ${px}px "KFR Barlow", ${FONT_STACK}`;
    drawHeading(card, { x: 26, y: 58, w: width - 52, size: 62, small: 21, gap: 1.35, font: boldFont });
    card.tiles(({ member }, i, t) => {
      // The holes belong to the roll, so they go along with the picture
      ctx.fillStyle = pal.ink;
      const n = Math.max(3, Math.round(t.w / 36));
      for (let j = 0; j < n; j++) {
        const x = t.x + ((j + 0.5) * t.w) / n - 9;
        for (const y of [t.y - 24, t.y + t.h + 10]) {
          roundRectPath(ctx, x, y, 18, 13, 4);
          ctx.fill();
        }
      }
      card.photo(member, t);
      const base = t.y + t.h + 46;
      const size = clamp(t.w * 0.09, 17, 24);
      const score = card.scoreOf(member);
      ctx.fillStyle = pal.accent;
      let used = 0;
      if (score) {
        ctx.font = mono(size * 1.1);
        used = ctx.measureText(score).width + 14;
        ctx.textAlign = 'right';
        ctx.part(`score:${member.id}`, ['score'], () => ctx.fillText(score, t.x + t.w - 10, base));
        ctx.textAlign = 'left';
      }
      ctx.part(`name:${member.id}`, ['name'], () => fitText(ctx, `${i + 1}${'\u25B8'} ${member.name}`, t.x + 10, base, t.w - 20 - used, size, mono, 11));
    });
  }

  function drawBlocks(card) {
    const { ctx, layout, pal, settings } = card;
    const { width } = layout;
    drawHeading(card, { x: 28, y: 68, w: width - 56, size: 72, small: 22, gap: 1.45, font: boldFont });
    // The look's own blocks are a pop palette. With chosen colors they are steps between those.
    const own = settings.cardBack || settings.cardMark || settings.lookColors === 'photo';
    const colors = own
      ? [pal.accent, mixHex(pal.bg, pal.accent, 0.35), mixHex(pal.bg, pal.ink, 0.82), mixHex(pal.bg, pal.accent, 0.68), mixHex(pal.bg, pal.ink, 0.16)]
      : ['#ff4d2e', '#ffc72e', '#2f6bff', '#19b37d', '#ff7ab8', '#7a4dff'];
    card.tiles(({ member }, i, t) => {
      const color = colors[i % colors.length];
      const ink = hexLuminance(color) > 0.3 ? '#15131a' : '#ffffff';
      ctx.fillStyle = color;
      ctx.fillRect(t.x, t.y, t.w, t.h);
      const pad = clamp(t.w * 0.05, 10, 26);
      const low = clamp(t.h * 0.17, 46, 104);
      card.photo(member, { x: t.x + pad, y: t.y + pad, w: t.w - pad * 2, h: t.h - pad - low });
      const score = card.scoreOf(member);
      const size = low * 0.78;
      const base = t.y + t.h - low * 0.24;
      ctx.fillStyle = ink;
      let used = 0;
      if (score) {
        ctx.font = boldFont(fitSize(ctx, score, t.w * 0.4, size, boldFont, 16));
        used = ctx.measureText(score).width + 14;
        ctx.textAlign = 'right';
        ctx.part(`score:${member.id}`, ['score'], () => ctx.fillText(score, t.x + t.w - pad, base));
        ctx.textAlign = 'left';
      }
      ctx.part(`name:${member.id}`, ['name'], () => fitText(ctx, member.name, t.x + pad, base, t.w - pad * 2 - used, size, boldFont, 14));
    });
  }

  function drawDesktop(card) {
    const { ctx, layout, pal } = card;
    const { width, height, bar } = layout;
    // Edges that catch the light, the way old windows had them
    const raised = (x, y, w, h, fill, down = false) => {
      ctx.fillStyle = fill;
      ctx.fillRect(x, y, w, h);
      ctx.lineWidth = 3;
      for (const [color, points] of [[down ? '#7d7d7d' : '#ffffff', [[x + 1.5, y + h - 1.5], [x + 1.5, y + 1.5], [x + w - 1.5, y + 1.5]]], [down ? '#ffffff' : '#6e6e6e', [[x + w - 1.5, y + 1.5], [x + w - 1.5, y + h - 1.5], [x + 1.5, y + h - 1.5]]]]) {
        ctx.strokeStyle = color;
        ctx.beginPath();
        points.forEach(([px, py]) => ctx.lineTo(px, py));
        ctx.stroke();
      }
    };
    const light = hexLuminance(pal.bg) > 0.55 ? mixHex(pal.bg, '#ffffff', 0.6) : '#d8d5cf';
    const strong = softFont(700);
    card.tiles(({ member }, i, t) => {
      const head = clamp(t.w * 0.1, 32, 44);
      raised(t.x, t.y, t.w, t.h, light);
      const g = ctx.createLinearGradient(t.x, 0, t.x + t.w, 0);
      g.addColorStop(0, pal.accent);
      g.addColorStop(1, mixHex(pal.accent, '#ffffff', 0.45));
      ctx.fillStyle = g;
      ctx.fillRect(t.x + 6, t.y + 6, t.w - 12, head);
      const b = head - 10;
      for (let j = 0; j < 3; j++) {
        const x = t.x + t.w - 11 - (3 - j) * (b + 3);
        raised(x, t.y + 11, b, b, light);
        ctx.strokeStyle = '#101010';
        ctx.beginPath();
        if (j === 0) { ctx.moveTo(x + b * 0.28, t.y + 11 + b * 0.7); ctx.lineTo(x + b * 0.7, t.y + 11 + b * 0.7); }
        if (j === 1) ctx.rect(x + b * 0.28, t.y + 11 + b * 0.28, b * 0.44, b * 0.44);
        if (j === 2) { ctx.moveTo(x + b * 0.3, t.y + 11 + b * 0.3); ctx.lineTo(x + b * 0.7, t.y + 11 + b * 0.7); ctx.moveTo(x + b * 0.7, t.y + 11 + b * 0.3); ctx.lineTo(x + b * 0.3, t.y + 11 + b * 0.7); }
        ctx.stroke();
      }
      const size = head * 0.6;
      ctx.fillStyle = hexLuminance(pal.accent) > 0.5 ? '#101010' : '#ffffff';
      ctx.part(`name:${member.id}`, ['name'], () => fitText(ctx, member.name, t.x + 16, t.y + 6 + head * 0.7, t.w - 40 - b * 3, size, strong, 12));
      const score = card.scoreOf(member);
      const low = 40;
      const box = { x: t.x + 9, y: t.y + head + 11, w: t.w - 18, h: t.h - head - 20 - low };
      raised(box.x - 3, box.y - 3, box.w + 6, box.h + 6, light, true);
      card.photo(member, box);
      const y = t.y + t.h - 14;
      let used = 0;
      ctx.fillStyle = '#101010';
      if (score) {
        // A loading bar as long as the score is high
        ctx.font = strong(23);
        used = ctx.measureText(score).width + 14;
        ctx.part(`score:${member.id}`, ['score'], () => ctx.fillText(score, t.x + 14, y));
        const full = t.w - used - 30;
        raised(t.x + 14 + used, y - 20, full, 24, '#ffffff', true);
        ctx.fillStyle = pal.accent;
        const cells = Math.floor((full - 8) / 13);
        for (let j = 0; j < Math.round((cells * normalizeScore(member.score)) / 10); j++) ctx.fillRect(t.x + 19 + used + j * 13, y - 15, 10, 14);
      } else drawNote(card, member, t.x + 14, y, t.w - 28, 18, '#101010');
    });
    raised(0, height - bar, width, bar, light);
    raised(10, height - bar + 9, 118, bar - 18, light);
    ctx.fillStyle = '#101010';
    ctx.font = strong(24);
    ctx.textAlign = 'center';
    ctx.fillText('Start', 69, height - bar / 2 + 8);
    ctx.textAlign = 'right';
    ctx.font = softFont(500)(20);
    const right = truncateText(ctx, [card.show, card.date, card.average, card.credit].filter(Boolean).join('   '), width * 0.5);
    const rightW = ctx.measureText(right).width;
    raised(width - rightW - 40, height - bar + 9, rightW + 30, bar - 18, light, true);
    ctx.fillStyle = '#101010';
    ctx.part('details', ['show', 'date', 'average', 'caption', 'handle'], () => ctx.fillText(right, width - 25, height - bar / 2 + 7));
    ctx.textAlign = 'left';
    const w = Math.max(0, Math.min(420, width - rightW - 200));
    raised(140, height - bar + 9, w, bar - 18, mixHex(light, '#ffffff', 0.35), true);
    ctx.fillStyle = '#101010';
    ctx.part('title', ['group', 'title'], () => fitText(ctx, [card.group, card.title === card.group ? '' : card.title].filter(Boolean).join(' '), 154, height - bar / 2 + 8, w - 28, 23, strong, 12));
  }

  function drawPodium(card) {
    const { ctx, layout, pal, settings } = card;
    const { width, steps } = layout;
    drawHeading(card, { x: 30, y: 82, w: width - 60, size: 86, small: 23, gap: 1.55, font: boldFont, align: 'center' });
    const metal = settings.cardMark ? [pal.accent, mixHex(pal.accent, pal.bg, 0.35), mixHex(pal.accent, pal.bg, 0.6)] : ['#ffcf3f', '#cfd6e4', '#e29a62'];
    card.tiles(({ member, place }, i, t) => {
      const score = card.scoreOf(member);
      if (i > 2) {
        card.photo(member, t);
        const size = clamp(t.w * 0.12, 17, 28);
        ctx.save();
        const dark = hexLuminance(pal.bg) > 0.4 || hexLuminance(normalizeHexColor(pal.ink, '#ffffff')) < 0.4;
        ctx.fillStyle = dark ? '#17121f' : mixHex(pal.bg, '#000000', 0.25);
        ctx.part(`name:${member.id}`, ['name', 'score'], () => {
          ctx.fillRect(t.x, t.y + t.h - size * 1.6, t.w, size * 1.6);
          ctx.fillStyle = dark ? '#ffffff' : pal.ink;
          fitText(ctx, [place || '', member.name, score].filter(Boolean).join('  '), t.x + 10, t.y + t.h - size * 0.48, t.w - 20, size, plainFont, 11);
        }, { x: t.x, y: t.y + t.h - size * 1.6, w: t.w, h: size * 1.6 });
        ctx.restore();
        return;
      }
      const color = metal[i];
      const ink = hexLuminance(color) > 0.3 ? '#17121f' : '#ffffff';
      const step = steps[i];
      card.photo(member, t);
      const g = ctx.createLinearGradient(0, t.y + t.h, 0, t.y + t.h + step);
      g.addColorStop(0, color);
      g.addColorStop(1, mixHex(color, '#000000', 0.28));
      ctx.fillStyle = g;
      ctx.fillRect(t.x - 5, t.y + t.h, t.w + 10, step);
      ctx.fillStyle = ink;
      const size = Math.min(step * 0.62, 78);
      let used = 0;
      if (score) {
        ctx.font = boldFont(fitSize(ctx, score, t.w * 0.42, size * 1.15, boldFont, 20));
        used = ctx.measureText(score).width + 12;
        ctx.textAlign = 'right';
        ctx.part(`score:${member.id}`, ['score'], () => ctx.fillText(score, t.x + t.w - 12, t.y + t.h + step * 0.5 + size * 0.4));
        ctx.textAlign = 'left';
      }
      ctx.part(`name:${member.id}`, ['name'], () => fitText(ctx, member.name, t.x + 14, t.y + t.h + step * 0.5 + size * 0.36, t.w - 30 - used, size * 0.8, boldFont, 18));
    });
  }

  function drawProfile(card) {
    const { ctx, layout, pal } = card;
    const { width } = layout;
    drawHeading(card, { x: 32, y: 78, w: width - 64, size: 76, small: 22, gap: 1.55, font: softFont(800) });
    const panel = hexLuminance(pal.bg) > 0.4 ? mixHex(pal.bg, '#ffffff', 0.72) : mixHex(pal.bg, '#ffffff', 0.1);
    card.tiles(({ member }, i, t) => {
      const w = layout.info * (t.w / layout.photo);
      const round = card.settings.cardRound || 0;
      ctx.fillStyle = panel;
      roundRectPath(ctx, t.x, t.y, t.w + w, t.h, round);
      ctx.fill();
      ctx.save();
      roundRectPath(ctx, t.x, t.y, t.w + w, t.h, round);
      ctx.clip();
      card.photo(member, t);
      ctx.restore();
      const x = t.x + t.w + clamp(w * 0.07, 12, 30);
      const room = t.x + t.w + w - x - 14;
      const size = clamp(Math.min(t.h * 0.2, w * 0.17), 20, 62);
      const score = card.scoreOf(member);
      let y = t.y + t.h * 0.5 - (score ? size * 0.55 : 0);
      ctx.fillStyle = pal.ink;
      ctx.part(`name:${member.id}`, ['name'], () => fitText(ctx, member.name, x, y, room, size, softFont(800), 14));
      if (score) {
        y += size * 1.45;
        ctx.fillStyle = pal.accent;
        ctx.part(`score:${member.id}`, ['score'], () => fitText(ctx, score, x, y, room, size * 1.35, softFont(800), 18));
        const at = y + size * 0.32;
        ctx.fillStyle = mixHex(panel, pal.ink, 0.16);
        roundRectPath(ctx, x, at, room, size * 0.17, size * 0.085);
        ctx.fill();
        ctx.fillStyle = pal.accent;
        roundRectPath(ctx, x, at, Math.max(size * 0.17, room * (normalizeScore(member.score) / 10)), size * 0.17, size * 0.085);
        ctx.fill();
        y = at + size * 0.17;
      }
      drawNote(card, member, x, y + size * 0.72, room, clamp(size * 0.42, 14, 24), pal.sub);
    });
  }

  const MORE_LOOK_DRAWERS = { cover: drawCover, clean: drawClean, scrapbook: drawScrapbook, contact: drawContact, blocks: drawBlocks, desktop: drawDesktop, podium: drawPodium, profile: drawProfile };

  // =========================================================================
  // App only: Sort. One big picture, and a key for each member.
  // =========================================================================

  // What a member key applies to: the grid selection, the burst, or one shot
  function sortScope(flip) {
    if (view.grid) return allPictures().filter((p) => view.picked.has(p.id)).map((p) => p.id);
    const list = allPictures();
    const now = list.find((p) => p.id === view.at);
    if (!now || view.done) return [];
    if (view.burst === Boolean(flip)) return [now.id];
    return list.filter((p) => p.burst === now.burst && p.to === now.to).map((p) => p.id);
  }

  function picturesToDrag(id) {
    if (view.grid) return view.picked.has(id) ? sortScope() : [id];
    const list = allPictures();
    const from = list.find((p) => p.id === id);
    return view.burst ? list.filter((p) => p.burst === from.burst && p.to === from.to).map((p) => p.id) : [id];
  }

  // Goes to the next picture that needs sorting, on a sharp shot of its burst
  function landAfter(ids) {
    const list = allPictures();
    const left = list.filter((p) => !p.to);
    if (!left.length) {
      view.done = true;
      view.grid = false;
      if (view.startedAt && !view.seconds) view.seconds = Math.round((Date.now() - view.startedAt) / 1000);
      return;
    }
    const last = Math.max(-1, ...ids.map((id) => list.findIndex((p) => p.id === id)));
    const next = list.slice(last + 1).find((p) => !p.to) || left[0];
    view.at = ((view.burst && left.find((p) => p.burst === next.burst && !blurry.has(p.id))) || next).id;
  }

  function putPictures(to, ids, label) {
    if (!ids.length) {
      showDrawerToast(view.grid ? 'Select some pictures first' : 'Nothing to sort here', 'info');
      return;
    }
    if (!view.startedAt) view.startedAt = Date.now();
    view.presses++;
    const name = to ? placeName(to) : 'unsorted';
    const what = label || `${plural(ids.length, 'picture')} to ${name}`;
    edit(what, (s) => placePictures(s, ids, to, pictureContext));
    view.zoom = false;
    if (view.grid) {
      view.picked.clear();
      if (!allPictures().some((p) => !p.to)) landAfter([]);
    } else if (to) landAfter(ids);
    else view.done = false;
    if (view.checking) return; // It goes on to the next member's guesses itself
    renderActiveTab();
    showDrawerToast(`${label || `${name}, ${plural(ids.length, 'picture')}`}`, 'info');
    const button = screenEl.querySelector(`[data-place="${to}"]`);
    if (button) button.classList.add('hit');
  }

  function sortTo(to, flip) {
    if (!view.done || view.grid) putPictures(to, sortScope(flip));
  }

  function skipBlurry() {
    const ids = allPictures().filter((p) => !p.to && blurry.has(p.id)).map((p) => p.id);
    if (!ids.length) return;
    const was = view.at;
    putPictures(SKIP_PILE, ids, `Skipped ${plural(ids.length, 'blurry picture')}. They are kept`);
    if (!view.done && !ids.includes(was) && allPictures().some((p) => p.id === was && !p.to)) {
      view.at = was;
      renderActiveTab();
    }
  }

  function stepShot(by) {
    const list = allPictures();
    const at = Math.max(0, list.findIndex((p) => p.id === view.at));
    view.done = false;
    view.at = list[clamp(at + by, 0, list.length - 1)].id;
    renderActiveTab();
  }

  function stepBurst(by) {
    const list = allPictures();
    const now = list.find((p) => p.id === view.at) || list[0];
    const burst = clamp(now.burst + by, 0, list[list.length - 1].burst);
    const shots = list.filter((p) => p.burst === burst);
    view.done = false;
    view.at = (shots.find((p) => !blurry.has(p.id)) || shots[0]).id;
    renderActiveTab();
  }

  function star(id, main) {
    const on = session.stars.includes(id);
    const place = allPictures().find((p) => p.id === id).to;
    edit(main ? 'main picture' : 'picture on the card', (s) => starPicture(s, id, main, pictureContext));
    if (!place || place === SKIP_PILE) showDrawerToast(on ? 'Not on the card' : 'On the card once it is sorted', 'info');
    renderActiveTab();
  }

  function showGrid(on) {
    view.checking = '';
    view.grid = on;
    view.picked.clear();
    view.zoom = false;
    if (!on) view.done = !allPictures().some((p) => !p.to);
    renderActiveTab();
  }

  const GRID_FILTERS = () => [['all', 'All'], ['', 'Unsorted'], ...memberIds().map((id) => [id, placeName(id)]), [GROUP_PILE, 'Group'], [SKIP_PILE, 'Skipped']];

  function gridPictures() {
    return allPictures().filter((p) => view.filter === 'all' || p.to === view.filter);
  }

  function pickAll() {
    const ids = gridPictures().map((p) => p.id);
    view.picked = new Set(view.picked.size === ids.length ? [] : ids);
    renderActiveTab();
  }

  function pickInGrid(id, run) {
    const ids = gridPictures().map((p) => p.id);
    if (run && ids.includes(view.lastPicked)) {
      const [a, z] = [ids.indexOf(id), ids.indexOf(view.lastPicked)].sort((x, y) => x - y);
      for (const x of ids.slice(a, z + 1)) view.picked.add(x);
    } else if (view.picked.has(id)) view.picked.delete(id);
    else view.picked.add(id);
    view.lastPicked = id;
    renderActiveTab();
  }

  function sortMenu(e, id) {
    if (id && view.grid && !view.picked.has(id)) {
      view.picked = new Set([id]);
      renderActiveTab();
    } else if (id && !view.grid) {
      view.at = id;
      view.done = false;
      renderActiveTab();
    }
    const ids = sortScope();
    if (!ids.length) return;
    openMenu(e, plural(ids.length, 'picture'), [
      ...memberIds().map((m, i) => [placeName(m), () => sortTo(m), MEMBER_KEYS[i], placeColor(m)]),
      ['Group', () => sortTo(GROUP_PILE), '0', placeColor(GROUP_PILE)],
      ['Skip', () => sortTo(SKIP_PILE), 'X', placeColor(SKIP_PILE)],
      ['Back to unsorted', () => sortTo(''), '⌫'],
      !view.grid && ['On the card', () => star(view.at), 'Space'],
      ['Save as files', () => savePictureFiles(ids)],
      !view.grid && ['Open the video here', () => window.open(`${watchUrl(session.videoId)}&t=${Math.floor(pictureTime(view.at) || 0)}s`, '_blank', 'noopener')],
      ...videoOutfits.filter((x) => x !== session.videoId).map((x) => [`Move to ${outfitTabLabel(x)}`, () => moveToOutfit(ids, x)]),
    ]);
  }

  // Puts pictures in another outfit of the same video, unsorted
  async function moveToOutfit(ids, targetId) {
    const from = session;
    try {
      const target = await SessionStore.getSession(targetId);
      if (!target) throw new Error('that outfit no longer exists.');
      const held = new Set(sessionFrameIds(target));
      target.staging.push(...ids.filter((id) => !held.has(id)).map((id) => ({ frameId: id, time: pictureTime(id) || 0 })));
      const res = await SessionStore.saveSessionWithRevision(target, target.revision, false);
      if (res.conflict) throw new Error('that outfit was just changed in another window. Try again.');
      if (session !== from) return;
      const moved = new Set(ids);
      edit(`moving ${plural(ids.length, 'picture')} to another outfit`, (s) => {
        placePictures(s, ids, '', pictureContext);
        s.staging = s.staging.filter((x) => !moved.has(x.frameId));
        s.stars = s.stars.filter((id) => !moved.has(id));
      });
      view.picked.clear();
      landAfter([]);
      renderActiveTab();
      logStatus(`Moved ${plural(ids.length, 'picture')} to ${outfitTabLabel(targetId)}.`, 'ok');
    } catch (err) {
      logStatus(`Could not move them: ${err.message}`, 'err');
    }
  }

  function savePictureFiles(ids) {
    const wanted = new Set(ids);
    savePictures(() => loadCaptureRows((f) => wanted.has(f.id)), ['fit-rater', session.meta.song || videoOf(session.videoId), today()].join('-'))
      .then((res) => logStatus(`Saved ${savedMessage(res)}.`, 'ok'))
      .catch((err) => logStatus(`Save failed: ${err.message}`, 'err'));
  }

  // Pictures taken for this video that no stage uses, for example because staging was full
  let looseFor = '';
  let loosePictures = [];

  function checkLoosePictures() {
    const forStage = session.videoId;
    if (looseFor === forStage) return;
    looseFor = forStage;
    loosePictures = [];
    loadCaptureRows((f) => videoOf(f.videoId) === videoOf(forStage)).then((rows) => {
      if (looseFor !== forStage) return;
      loosePictures = rows.filter((r) => r.details.place === 'library').map((r) => r.details);
      if (loosePictures.length && session && session.videoId === forStage && activeTab === 'sort') renderActiveTab();
    }).catch(() => {});
  }

  function addLoosePictures() {
    const add = loosePictures;
    loosePictures = [];
    const byName = new Map(memberIds().map((id) => [nameKey(session.members[id].name), id]));
    edit(`adding ${plural(add.length, 'picture')}`, (s) => {
      s.staging.push(...add.map((d) => ({ frameId: d.id, time: d.time })));
      // The ones taken for a member go straight to them
      for (const [name, id] of byName) {
        const own = add.filter((d) => d.member && nameKey(d.member) === name).map((d) => d.id);
        if (own.length) placePictures(s, own, id, { ...pictureContext, timeOf: (x) => (add.find((d) => d.id === x) || {}).time ?? pictureTime(x) });
      }
    });
    view.done = !allPictures().some((p) => !p.to);
    renderActiveTab();
  }

  function placeButton(to, k, label) {
    const count = allPictures().filter((p) => p.to === to).length;
    const guessed = !view.grid && !view.done && guessFor(view.at) === to;
    return h('button', {
      className: `who ${isPile(to) ? 'small' : ''} ${guessed ? 'guessed' : ''}`,
      style: { '--c': placeColor(to) },
      data: { place: to },
      title: isPile(to) ? '' : `${label}. Press ${k}, or drag pictures here`,
      on: { click: (e) => sortTo(to, e.shiftKey) },
    }, key(k), h('b', { text: label }), h('span', { text: count || '' }));
  }

  function drawDock(list) {
    const blurryLeft = list.filter((p) => !p.to && blurry.has(p.id)).length;
    const people = memberIds();
    const toCheck = guessGroups().reduce((sum, [, ids]) => sum + ids.length, 0);
    const scan = settings.guessWho ? faceScanStatus() : null;
    const hint = settings.guessWho && !view.grid && !view.done && !scan ? guessHint(view.at) : '';
    return h('div', { className: `dock ${people.length > 7 ? 'many' : ''}`, 'data-scroll': 'dock' },
      people.map((id, i) => placeButton(id, MEMBER_KEYS[i], placeName(id))),
      h('button', { className: 'flat add', text: people.length ? '+ Member' : 'Add members', on: { click: () => goTo('stage') } }),
      h('hr'),
      placeButton(GROUP_PILE, '0', 'Group'),
      placeButton(SKIP_PILE, 'X', 'Skip'),
      h('hr'),
      toCheck > 1 && !view.checking && h('button', { className: 'go check', title: 'See all guesses together, one member at a time', on: { click: () => checkGuesses() } }, `Check ${toCheck} guesses `, key('C')),
      scan && h('div', { className: 'sub', text: `Checking faces: ${scan.done}/${scan.total}` }),
      hint && h('div', { className: 'sub', text: hint }),
      toggleRow('Guess members', settings.guessWho, () => { patchSettings({ guessWho: !settings.guessWho }); renderActiveTab(); findFaces(); }, { title: 'After you sort a few pictures, the app suggests a member for the rest. Your pictures stay on this computer. The first time it downloads about 40 MB.' }),
      toggleRow('Whole bursts', view.burst, () => { view.burst = !view.burst; renderActiveTab(); }, { title: 'A key sorts every shot of the burst (B)' }),
      blurryLeft > 0 && h('button', { className: 'flat', text: `Skip ${blurryLeft} blurry`, title: 'Skips the shots that are much softer than the best one of their burst. They are kept.', on: { click: skipBlurry } }),
      loosePictures.length > 0 && h('button', { className: 'flat', text: `Add ${loosePictures.length} more`, title: 'Pictures you took of this video that are not in this stage', on: { click: addLoosePictures } })
    );
  }

  function drawGrid(list) {
    const count = (id) => (id === 'all' ? list.length : list.filter((p) => p.to === id).length);
    const shown = gridPictures();
    const size = h('input', { type: 'range', min: '150', max: '700', value: String(gridSize.value), 'aria-label': 'Picture size' });
    const grid = h('div', { className: 'gridv', 'data-scroll': 'grid', style: { '--w': `${gridSize.value}px` } }, shown.map((p, i) => h('button', {
      draggable: 'true',
      'aria-pressed': String(view.picked.has(p.id)),
      'aria-label': `Picture ${i + 1}${p.to ? `, ${placeName(p.to)}` : ''}`,
      data: { picture: p.id },
      style: { '--c': placeColor(p.to) },
      on: {
        click: (e) => pickInGrid(p.id, e.shiftKey),
        dblclick: () => { view.at = p.id; view.grid = false; view.done = false; view.picked.clear(); renderActiveTab(); },
        contextmenu: (e) => sortMenu(e, p.id),
      },
    },
    h('img', { alt: '', loading: 'lazy', draggable: 'false', src: gridSize.value > 300 ? urlOf(p.id) : thumbOf(p.id) }),
    p.to && view.filter === 'all' && h('i', { text: placeName(p.to) }),
    session.stars.includes(p.id) && h('span', { className: 'st', text: '★' }))));
    size.addEventListener('input', () => {
      const sharper = gridSize.value > 300;
      gridSize.value = Number(size.value);
      grid.style.setProperty('--w', `${gridSize.value}px`);
      if (sharper !== gridSize.value > 300) for (const b of grid.children) b.firstChild.src = gridSize.value > 300 ? urlOf(b.dataset.picture) : thumbOf(b.dataset.picture);
    });
    return h('div', { className: 'gbox' },
      h('div', { className: 'row gbar' },
        GRID_FILTERS().filter(([id]) => id === 'all' || id === '' || count(id)).map(([id, label]) =>
          pressable(`${label} ${count(id)}`, view.filter === id, () => { view.filter = id; view.picked.clear(); renderActiveTab(); })),
        h('span', { className: 'push', text: view.picked.size ? `${view.picked.size} selected` : '' }),
        h('label', { className: 'row sub' }, 'Size ', size)),
      shown.length ? grid : h('p', { className: 'fr-wait', text: 'No pictures here.' }));
  }

  function drawChecking(list) {
    const to = view.checking;
    const shown = list.filter((p) => view.checkIds.includes(p.id));
    const no = shown.length - shown.filter((p) => view.picked.has(p.id)).length;
    return h('div', { className: 'gbox checking', style: { '--c': placeColor(to) } },
      h('div', { className: 'row gbar' },
        h('h2', {}, to === GROUP_PILE ? 'Are these group pictures?' : 'Is this ', to !== GROUP_PILE && h('b', { text: placeName(to) }), to !== GROUP_PILE && '?'),
        h('span', { className: 'sub', text: no ? `${no} left out` : 'Click the ones that are wrong' }),
        h('button', { className: 'go push', on: { click: acceptChecked } }, `Yes to ${shown.length - no} `, key('Enter')),
        h('button', { className: 'flat', on: { click: stopChecking } }, 'Stop ', key('Esc'))),
      h('div', { className: 'gridv', 'data-scroll': `check-${to}`, style: { '--w': `${Math.max(shown.length > 6 ? 260 : 420, gridSize.value)}px` } }, shown.map((p, i) => h('button', {
        'aria-pressed': String(view.picked.has(p.id)),
        'aria-label': `Picture ${i + 1}`,
        on: { click: () => { if (!view.picked.delete(p.id)) view.picked.add(p.id); renderActiveTab(); } },
      }, h('img', { alt: '', draggable: 'false', src: urlOf(p.id) })))));
  }

  function drawSorted(list) {
    const piles = GRID_FILTERS().slice(2).map(([id, label]) => [id, label, list.filter((p) => p.to === id).length]).filter(([, , n]) => n);
    return h('div', { className: 'shot' }, h('div', { className: 'finish' },
      h('h1', { text: `All ${list.length} sorted` }),
      coming && coming.sessionId === session.videoId && h('p', { className: 'sub', text: 'More are on their way from YouTube.' }),
      view.seconds > 0 && view.presses > 3 && h('p', { className: 'sub', text: `${view.seconds < 90 ? plural(view.seconds, 'second') : `${Math.round(view.seconds / 60)} minutes`} and ${view.presses} presses` }),
      h('div', { className: 'piles' }, piles.map(([id, label, n]) => h('button', {
        style: { '--c': placeColor(id) },
        on: { click: () => { showGrid(true); view.filter = id; renderActiveTab(); } },
      }, `${label} ${n}`))),
      h('button', { className: 'go', on: { click: () => goTo('rate') } }, 'Rate ', key('Enter'))));
  }

  function drawSort() {
    checkLoosePictures();
    const list = allPictures();
    if (!list.length) {
      screenEl.replaceChildren(h('section', { className: 'sort' },
        h('div', { className: 'shot' }, h('div', { className: 'finish' },
          h('h1', { text: 'No pictures yet' }),
          h('p', { className: 'sub', text: 'Capture some in YouTube and press “Send to app” there. They show up here.' }),
          loosePictures.length > 0 && h('button', { className: 'go', text: `Add ${plural(loosePictures.length, 'picture')} from this video`, on: { click: addLoosePictures } }))),
        drawDock(list)));
      return;
    }
    if (!list.some((p) => p.id === view.at)) view.at = (list.find((p) => !p.to && !blurry.has(p.id)) || list.find((p) => !p.to) || list[0]).id;
    if (view.done && list.some((p) => !p.to)) {
      // More came in after everything was sorted
      view.done = false;
      view.at = list.find((p) => !p.to).id;
    }
    const now = list.find((p) => p.id === view.at);
    let middle;
    if (view.checking) middle = drawChecking(list);
    else if (view.grid) middle = drawGrid(list);
    else if (view.done) middle = drawSorted(list);
    else {
      const burst = list.filter((p) => p.burst === now.burst);
      middle = stageBox(now.id, {
        extras: [
          !now.to && guessFor(now.id) && h('button', { className: 'label maybe', style: { '--c': placeColor(guessFor(now.id)) }, title: 'The app\'s guess. Press a number if it is someone else', on: { click: acceptGuess } }, `${placeName(guessFor(now.id))}? `, key('Enter')),
          now.to && h('span', { className: 'label', text: placeName(now.to), style: { '--c': placeColor(now.to) } }),
          session.stars.includes(now.id) && h('span', { className: 'starred', text: 'On the card' }),
          h('span', { className: 'shots' },
            `Shot ${burst.indexOf(now) + 1} of ${burst.length}${blurry.has(now.id) ? ', blurry' : ''}`,
            h('span', { className: 'sub', text: `Picture ${list.indexOf(now) + 1} of ${list.length}, ${formatTime(now.time)}` })),
        ],
      });
      middle.addEventListener('contextmenu', (e) => sortMenu(e));
    }
    const strip = filmStrip(list, {
      current: view.done || view.grid ? '' : view.at,
      scope: view.done || view.grid ? [...view.picked] : sortScope(),
      badge: (p) => (session.stars.includes(p.id) ? '★' : ''),
      faded: true,
      draggable: true,
      onPick: (id) => { view.at = id; view.done = false; view.grid = false; view.zoom = false; renderActiveTab(); },
    });
    strip.addEventListener('contextmenu', (e) => {
      const b = e.target.closest('[data-picture]');
      if (b) sortMenu(e, b.dataset.picture);
    });
    screenEl.replaceChildren(h('section', { className: 'sort' }, middle, drawDock(list), strip));

    // Have the next pictures decoded before they are asked for
    const ahead = list.slice(list.indexOf(now) + 1);
    const bursts = ahead.filter((p, i) => !p.to && !blurry.has(p.id) && (i === 0 || ahead[i - 1].burst !== p.burst || ahead[i - 1].to));
    for (const p of [ahead[0], ...bursts.slice(0, 3)]) if (p) bigPicture(p.id);
  }

  function sortKeys() {
    const people = memberIds().length;
    const range = people > 1 ? `1 to ${Math.min(9, people)}` : '1';
    const undo = ['Z', 'Undo', () => timeTravel(true)];
    if (view.checking) return [['Enter', `Yes, ${placeName(view.checking)}`, acceptChecked], ['Click', 'Leave one out'], undo, ['Esc', 'Stop checking', stopChecking]];
    if (view.grid) return [[range, 'Sort selection'], ['Ctrl + A', 'Select all', pickAll], ['Shift + click', 'Select a run'], ['Double click', 'Open'], ['X', 'Skip', () => sortTo(SKIP_PILE)], undo, ['G', 'Back to one', () => showGrid(false)]];
    if (view.done) return [['Enter', 'Rate', () => goTo('rate')], undo, ['G', 'Grid', () => showGrid(true)]];
    const guess = guessFor(view.at) && !(allPictures().find((p) => p.id === view.at) || {}).to;
    return [
      guess && ['Enter', `Yes, ${placeName(guessFor(view.at))}`, acceptGuess],
      [range, view.burst ? 'Sort burst' : 'Sort shot'],
      ['Shift', view.burst ? 'One shot only' : 'Whole burst'],
      ['← →', 'Shots'], ['↑ ↓', 'Bursts'],
      ['Space', 'On the card', () => star(view.at)],
      ['X', 'Skip', () => sortTo(SKIP_PILE)], undo,
      ['G', 'Grid', () => showGrid(true)], ['F', 'Full screen', () => setFullScreen(true)],
    ].filter(Boolean);
  }

  // Returns what a key does on this screen, or nothing
  function sortKey(event, code) {
    if (!allPictures().length) return null;
    if (view.checking) return { Enter: acceptChecked, NumpadEnter: acceptChecked }[code];
    const letter = (/^Key([A-Z])$/.exec(code) || [])[1];
    const digit = digitOf(code);
    const member = memberIds()[MEMBER_KEYS.indexOf(digit === null ? letter : String(digit))];
    if (digit === 0) return () => sortTo(GROUP_PILE, event.shiftKey);
    if (member) return () => sortTo(member, event.shiftKey);
    const arrows = view.grid ? {} : { ArrowLeft: () => stepShot(-1), ArrowRight: () => stepShot(1), ArrowUp: () => stepBurst(-1), ArrowDown: () => stepBurst(1), Space: () => !view.done && star(view.at) };
    return arrows[code] || {
      KeyX: () => sortTo(SKIP_PILE, event.shiftKey),
      Backspace: () => sortTo('', event.shiftKey),
      KeyG: () => showGrid(!view.grid),
      KeyB: () => { view.burst = !view.burst; renderActiveTab(); },
      KeyF: () => setFullScreen(!view.full),
      KeyC: () => { if (guessGroups().length) checkGuesses(); },
      Enter: () => { if (view.done) goTo('rate'); else acceptGuess(); },
      NumpadEnter: () => { if (view.done) goTo('rate'); else acceptGuess(); },
    }[code];
  }

  // =========================================================================
  // App only: Rate. Every picture of one member, with score, tags and note beside it.
  // =========================================================================

  // Members with a picture or a score, in the stage's order
  function ratePeople() {
    if (!session) return [];
    return memberIds().filter((id) => session.members[id].frameId || normalizeScore(session.members[id].score) !== null);
  }

  const ownPictures = (id) => allPictures().filter((p) => p.to === id);

  function showPerson(id) {
    view.who = id;
    view.shot = session.members[id].frameId;
    view.zoom = false;
    view.addingTag = false;
    typedAt = 0;
    renderActiveTab();
  }

  function stepPerson(by) {
    const people = ratePeople();
    const at = people.indexOf(view.who) + by;
    if (at >= people.length) goTo('card');
    else showPerson(people[Math.max(0, at)]);
  }

  function stepOwnPicture(by) {
    const own = ownPictures(view.who);
    if (!own.length) return;
    const at = own.findIndex((p) => p.id === view.shot);
    view.shot = own[(at + by + own.length) % own.length].id;
    renderActiveTab();
  }

  // --- Score, tags and note ---
  let typedAt = 0;

  function setScore(value, once) {
    const m = session.members[view.who];
    const next = normalizeScore(value);
    if (next === normalizeScore(m.score)) return;
    edit(`score for ${m.name}`, () => { m.score = next; }, once);
    renderActiveTab();
  }

  function typeDigit(digit) {
    const now = Date.now();
    const score = normalizeScore(session.members[view.who].score);
    const next = typedScore(score, digit, now - typedAt < 700);
    const finished = now - typedAt < 700 && next !== digit;
    typedAt = finished ? 0 : now;
    setScore(next);
  }

  function nudgeScore(by) {
    const score = normalizeScore(session.members[view.who].score);
    setScore(clamp((score === null ? 7 - by : score) + by, 1, 10));
  }

  function toggleTag(tag) {
    const m = session.members[view.who];
    const tags = m.tags || [];
    edit(`tag for ${m.name}`, () => { m.tags = tags.includes(tag) ? tags.filter((t) => t !== tag) : [...tags, tag]; });
    renderActiveTab();
  }

  function toggleFavorite() {
    const m = session.members[view.who];
    edit(`favorite ${m.name}`, () => { m.favorite = !m.favorite; });
    renderActiveTab();
  }

  function rateTags() {
    const preset = settings.tags || DEFAULT_TAGS;
    const own = (session.members[view.who].tags || []).filter((t) => !preset.includes(t));
    return [...preset, ...own];
  }

  function setRateLook(look) {
    view.look = view.look === look ? 'one' : look;
    view.zoom = false;
    renderActiveTab();
  }

  function scoreScale(m) {
    const percent = (v) => `${((v - 1) / 9) * 100}%`;
    const score = normalizeScore(m.score);
    const scale = h('div', {
      className: 'scale', role: 'slider', tabindex: '0', 'data-focus': 'scale',
      'aria-label': `Score for ${m.name}`, 'aria-valuemin': '1', 'aria-valuemax': '10', 'aria-valuenow': score === null ? '1' : String(score),
      'aria-valuetext': score === null ? 'Not rated' : String(score),
      style: { '--v': score === null ? '0%' : percent(score) },
    }, h('u'),
    ratePeople().filter((id) => id !== view.who && normalizeScore(session.members[id].score) !== null).map((id) =>
      h('em', { title: `${placeName(id)} ${scoreText(session.members[id])}`, style: { left: percent(session.members[id].score), '--c': placeColor(id) } })),
    score !== null && h('s'),
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((v) => h('small', { text: v, style: { left: percent(v) } })));
    scale.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      const once = `scale:${Date.now()}`;
      const box = scale.getBoundingClientRect();
      const slide = (x) => setScore(Math.round((1 + ((x - box.left) / box.width) * 9) * 2) / 2 || 1, once);
      const move = (x) => slide(clamp(x.clientX, box.left, box.right));
      // The scale is redrawn while you drag, so listen on the window
      const stop = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', stop);
        window.removeEventListener('pointercancel', stop);
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', stop);
      window.addEventListener('pointercancel', stop);
      e.preventDefault();
      move(e);
    });
    return scale;
  }

  function rateRail(m) {
    const people = ratePeople();
    const list = allPictures();
    const score = normalizeScore(m.score);
    const board = h('div', { className: 'board' }, people.map((id) => {
      const x = session.members[id];
      return h('button', { 'aria-current': id === view.who ? 'true' : null, on: { click: () => showPerson(id) } },
        x.frameId ? h('img', { alt: '', src: thumbOf(x.frameId), style: cropStyle(pictureCrop(session, x.frameId, list), 52 / 34) }) : h('span', { className: 'noimg' }),
        h('span', {}, h('b', { text: x.name }), ' ', h('span', { className: 'sub', text: `${list.filter((p) => p.to === id).length}${x.favorite ? ' ♥' : ''}` })),
        h('span', { className: 's', text: scoreText(x), style: { color: placeColor(id) } }));
    }));
    const note = h('input', { type: 'text', className: 'note', 'data-focus': 'note', placeholder: 'Outfit note', 'aria-label': `Outfit note for ${m.name}` });
    note.value = m.note || '';
    note.addEventListener('input', () => {
      edit(`note for ${m.name}`, () => { m.note = note.value; }, `note:${view.who}`);
    });
    const tags = rateTags().map((t, i) => pressable([t, RATE_TAG_KEYS[i] && key(RATE_TAG_KEYS[i])], (m.tags || []).includes(t), () => toggleTag(t)));
    let addTag = h('button', { className: 'flat', text: '+ Tag', on: { click: () => { view.addingTag = true; renderActiveTab(); screenEl.querySelector('[data-focus="tag"]').focus(); } } });
    if (view.addingTag) {
      addTag = h('input', { type: 'text', 'data-focus': 'tag', maxlength: MAX_TAG_LENGTH, placeholder: 'New tag, then Enter', 'aria-label': 'New tag' });
      addTag.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' && e.key !== 'Escape') return;
        e.preventDefault();
        e.stopPropagation();
        const typed = addTag.value.trim();
        view.addingTag = false;
        const known = rateTags().find((t) => t.toLowerCase() === typed.toLowerCase()) || typed;
        if (e.key === 'Enter' && typed && !(m.tags || []).includes(known)) toggleTag(known);
        else renderActiveTab();
      });
    }
    const last = people[people.length - 1] === view.who;
    return h('aside', { className: 'rail', 'data-scroll': 'rail' },
      board,
      h('div', {},
        h('div', { className: 'now' },
          h('h1', { text: m.name }),
          h('button', { className: `heart ${m.favorite ? 'on' : ''}`, text: m.favorite ? '♥' : '♡', title: 'Favorite, wins ties (L)', 'aria-label': 'Favorite', 'aria-pressed': String(Boolean(m.favorite)), on: { click: toggleFavorite } }),
          h('span', { className: 's' }, score === null ? h('span', { className: 'sub', text: 'Not rated' }) : [h('small', { text: scoreToTier(score) }), scoreText(m)])),
        scoreScale(m)),
      h('div', { className: 'tags' }, tags, addTag),
      note,
      h('div', { className: 'seg', role: 'group', 'aria-label': 'Show' },
        [['one', 'One'], ['two', 'Compare'], ['all', 'All']].map(([id, label]) => pressable(label, view.look === id, () => { view.look = id; view.zoom = false; renderActiveTab(); }))),
      h('button', { className: 'go', on: { click: () => stepPerson(1) } }, last ? 'Make the card ' : 'Next member ', key('Enter')));
  }

  function drawRate() {
    const people = ratePeople();
    if (!people.length) {
      goTo('sort');
      return;
    }
    if (!people.includes(view.who)) {
      view.who = people.find((id) => normalizeScore(session.members[id].score) === null) || people[0];
      view.shot = '';
    }
    const m = session.members[view.who];
    const own = ownPictures(view.who);
    if (!own.some((p) => p.id === view.shot)) view.shot = m.frameId || (own[0] || {}).id || '';
    const chosen = own.filter((p) => session.stars.includes(p.id));
    const order = [m.frameId, ...session.stars.filter((id) => chosen.some((p) => p.id === id) && id !== m.frameId)];

    const shotOf = (id) => {
      const at = order.indexOf(id);
      const on = session.stars.includes(id);
      const single = view.look === 'one';
      const label = at === 0 ? 'Main picture ' : on ? `On the card, ${at + 1} ` : 'Put on card ';
      const acts = h('div', { className: 'acts' },
        h('button', { className: at === 0 || on ? 'on' : '', on: { click: (e) => { e.stopPropagation(); star(id); } } }, label, single && key('Space')),
        at !== 0 && view.look !== 'all' && h('button', { on: { click: () => star(id, true) } }, 'Make main ', single && key('M')));
      if (single) return stageBox(id, { extras: [acts, blurry.has(id) && h('span', { className: 'shots', text: 'Blurry' })] });
      if (view.look === 'two') {
        return h('div', { className: 'shot' }, h('img', { alt: `Picture of ${m.name}`, src: urlOf(id), style: cropStyle(pictureCrop(session, id, own), 0.9) }), acts);
      }
      return h('div', { className: 'shot', on: { click: () => { view.shot = id; view.look = 'one'; renderActiveTab(); } } }, h('img', { alt: `Picture of ${m.name}`, src: urlOf(id) }), acts);
    };
    let shown = own.length ? [view.shot] : [];
    if (view.look === 'all') shown = own.map((p) => p.id);
    if (view.look === 'two' && own.length > 1) {
      const next = own[(own.findIndex((p) => p.id === view.shot) + 1) % own.length].id;
      shown = view.shot === m.frameId ? [view.shot, next] : [m.frameId, view.shot];
    }
    const columns = view.look === 'all' ? (own.length > 6 ? 3 : own.length > 1 ? 2 : 1) : Math.max(1, shown.length);
    screenEl.replaceChildren(h('section', { className: 'rate', style: { '--c': placeColor(view.who) } },
      h('div', { className: `views ${view.look}`, 'data-scroll': `views-${view.who}`, style: { '--k': columns } },
        shown.length ? shown.map(shotOf) : h('div', { className: 'shot' }, h('p', { className: 'fr-wait', text: `${m.name} has no pictures. You can still give a score.` }))),
      rateRail(m),
      filmStrip(own, {
        current: view.shot,
        badge: (p) => (p.id === m.frameId ? 'Main' : session.stars.includes(p.id) ? String(order.indexOf(p.id) + 1) : ''),
        onPick: (id) => { view.shot = id; if (view.look === 'all') view.look = 'one'; renderActiveTab(); },
      })));
    const at = own.findIndex((p) => p.id === view.shot);
    for (const p of [own[at + 1], own[at - 1]]) if (p) bigPicture(p.id);
    const nextPerson = session.members[people[people.indexOf(view.who) + 1]];
    if (nextPerson && nextPerson.frameId) bigPicture(nextPerson.frameId);
  }

  function rateKeys() {
    return [
      ['1 to 0', 'Score'], ['8 then 5', 'Makes 8.5'], ['↑ ↓', 'Half point'], ['← →', 'Pictures'],
      ['Space', 'On the card', () => star(view.shot)], ['M', 'Make main', () => star(view.shot, true)],
      ['C', 'Compare', () => setRateLook('two')], ['V', 'See all', () => setRateLook('all')],
      ['N', 'Note', focusNote], ['Z', 'Undo', () => timeTravel(true)], ['Enter', 'Next', () => stepPerson(1)],
    ];
  }

  function focusNote() {
    const note = screenEl.querySelector('[data-focus="note"]');
    if (note) note.focus();
  }

  function rateKey(event, code) {
    const digit = digitOf(code);
    if (digit !== null) return () => typeDigit(digit);
    const letter = (/^Key([A-Z])$/.exec(code) || [])[1];
    const tag = letter && RATE_TAG_KEYS.includes(letter) && rateTags()[RATE_TAG_KEYS.indexOf(letter)];
    if (tag) return () => toggleTag(tag);
    const m = session.members[view.who];
    const shot = (run) => () => { if (view.shot) run(); };
    const half = () => setScore(toggleHalf(normalizeScore(m.score)));
    return {
      ArrowUp: () => nudgeScore(0.5), ArrowDown: () => nudgeScore(-0.5),
      ArrowLeft: () => stepOwnPicture(-1), ArrowRight: () => stepOwnPicture(1),
      Space: shot(() => star(view.shot)), KeyM: shot(() => star(view.shot, true)),
      KeyC: () => setRateLook('two'), KeyV: () => setRateLook('all'), KeyL: toggleFavorite, KeyN: focusNote,
      KeyF: () => setFullScreen(!view.full), Period: half, NumpadDecimal: half,
      Backspace: () => setScore(null), Delete: () => setScore(null),
      Enter: () => stepPerson(event.shiftKey ? -1 : 1), NumpadEnter: () => stepPerson(1),
    }[code];
  }

  // =========================================================================
  // App only: Card. The preview is the picture itself, so what you see is what gets saved.
  // =========================================================================
  const ARRANGE_ICONS = {
    side: [[0, 0, 11.5, 46], [13.2, 0, 11.5, 46], [26.5, 0, 11.5, 46]],
    main: [[0, 0, 24, 46], [26, 0, 12, 22], [26, 24, 12, 22]],
    film: [[0, 0, 38, 31], [0, 33, 11.5, 13], [13.2, 33, 11.5, 13], [26.5, 33, 11.5, 13]],
    one: [[0, 0, 38, 46]],
  };


  function setCardCount(n) {
    view.spot = null;
    if (n === 1) setCard({ cardArrange: 'one' });
    else setCard({ cardPictures: n, ...(settings.cardArrange === 'one' ? { cardArrange: 'side' } : {}) });
  }

  // --- Drawing ---
  const groupNameOf = (s) => (getRosterById(s.groupId) || {}).name || '';
  const isEachCard = () => isEachLayout(settings);
  const withEdits = (values) => ({ ...values, edits: session.cardEdits });

  // The members a card shows, in its order
  function cardPeople() {
    return peopleOn(settings);
  }

  function cardMember() {
    const people = cardPeople();
    return isEachCard() && people.length ? people[((view.page % people.length) + people.length) % people.length] : '';
  }

  // `soloId` draws a card about one member. `places` are the ones kept with an own preset.
  function paintCard(values, { scale = 1, small = false, soloId = '', places = null } = {}) {
    const shown = stageForCard(session);
    if (soloId) shown.order = [soloId];
    const name = session.cardEdits.words.group ?? groupNameOf(session);
    const how = withEdits(values);
    if (places) {
      how.edits = JSON.parse(JSON.stringify(session.cardEdits));
      putPlaces(how.edits, places, peopleOn(values), () => 'x');
    }
    if (isLookLayout(values.cardLayout)) return renderLookCard(shown, how, name, { scale, small, soloId });
    return (values.cardLayout === 'tierlist' ? renderTierListCard : renderCard)(shown, how, name, { scale, small });
  }

  // Small cards twice as sharp as the social networks show them, unless that would be huge
  function savedScale() {
    const people = isEachCard() ? 1 : cardPeople().length;
    return settings.cardLayout === 'frames' && people > 8 ? 1.5 : settings.cardLayout === 'tierlist' ? 1 : 2;
  }

  const finishedCard = (soloId = cardMember()) => paintCard(settings, { scale: savedScale(), soloId });

  function cardFileName(soloId = cardMember()) {
    const parts = [groupNameOf(session) || 'kpop', session.meta.song, outfitLabel(session), session.meta.date, settings.cardLayout,
      soloId && placeName(soloId), isLookLayout(settings.cardLayout) || settings.cardLayout === 'grid' ? cardShape(settings).replace(':', 'x') : ''];
    return `${sanitizeFilename(parts.filter(Boolean).join('_'))}.png`;
  }

  let savingCard = false;
  async function whileSaving(run) {
    if (savingCard) return;
    savingCard = true;
    try {
      await run();
    } catch (err) {
      logStatus(`That didn't work: ${err.message}`, 'err');
    } finally {
      savingCard = false;
    }
  }

  function saveCard() {
    return whileSaving(async () => {
      const folder = await openDestination();
      const name = cardFileName();
      const blob = await canvasToBlob(await finishedCard(), 'image/png', 1);
      logStatus(`Saved the card to ${await saveFile(folder, blob, name)}.`, 'ok');
    });
  }

  function saveEveryCard() {
    return whileSaving(async () => {
      const folder = await openDestination();
      const people = cardPeople();
      let where = '';
      for (const [i, id] of people.entries()) {
        showDrawerToast(`Saving ${i + 1} of ${people.length}`, 'info');
        where = await saveFile(folder, await canvasToBlob(await finishedCard(id), 'image/png', 1), cardFileName(id));
      }
      logStatus(`Saved ${plural(people.length, 'card')} to ${where}.`, 'ok');
    });
  }

  function copyCard() {
    return whileSaving(async () => {
      const name = cardFileName();
      // The browser wants the promise right away, while the key press still counts
      const picture = finishedCard().then((canvas) => canvasToBlob(canvas, 'image/png', 1));
      try {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': picture })]);
        logStatus('Copied. Paste it anywhere.', 'ok');
      } catch (err) {
        downloadBlob(await picture, name);
        logStatus(`The browser didn't allow copying, so the card was downloaded instead (${err.message}).`, 'warn');
      }
    });
  }

  function copyCardText() {
    navigator.clipboard.writeText(buildTextSummary(session, groupNameOf(session), settings))
      .then(() => logStatus('Copied the text.', 'ok'))
      .catch((err) => logStatus(`Copy failed: ${err.message}`, 'err'));
  }

  // --- Preview: a canvas with a clickable frame over every picture ---
  let cardTurn = 0;
  let previewCanvas = null;

  async function refreshPreview(wait) {
    const turn = ++cardTurn;
    const forStage = session.videoId;
    // While dragging, draw at most once per frame
    if (wait) await new Promise(requestAnimationFrame);
    if (turn !== cardTurn || !session) return;
    try {
      const canvas = await paintCard(settings, { scale: 1, soloId: cardMember() });
      const box = screenEl.querySelector('.prev');
      if (turn !== cardTurn || !box || !session || session.videoId !== forStage) return;
      previewCanvas = canvas;
      canvas.setAttribute('role', 'img');
      canvas.setAttribute('aria-label', 'The card');
      const frame = h('div', { className: `sheet ${isFree() ? 'is-free' : ''}`, style: { '--w': canvas.width, '--h': canvas.height } }, canvas, cardOverlay(canvas));
      if (dragging && box.firstChild) box.querySelector('canvas').replaceWith(canvas);
      else {
        box.replaceChildren(frame);
        placePop();
      }
      const label = screenEl.querySelector('.size-note');
      const scale = savedScale();
      if (label) label.textContent = `${Math.round(canvas.width * scale)} × ${Math.round(canvas.height * scale)} pixels`;
    } catch (err) {
      logStatus(`The card could not be drawn: ${err.message}`, 'err');
    }
  }

  function zoomPicture(id, by) {
    const crop = normalizeCrop(pictureCrop(session, id, allPictures()));
    edit('zoom', (s) => setPictureCrop(s, id, { ...crop, zoom: Math.round(crop.zoom * by * 1000) / 1000 }), `zoom:${id}`);
    refreshPreview(true);
  }

  // The pictures now on the card for one member or the group
  function picturesOnCard(place) {
    return cardPictures(session, place, howFor(withEdits(settings), place).count, allPictures(), isBlurryPicture);
  }

  function useOnCard(id) {
    const { place, i } = view.spot;
    const shown = picturesOnCard(place);
    if (shown[i] === id) return;
    edit(`picture on ${placeName(place)}'s card`, (s) => swapCardPicture(s, place, shown, i, id, pictureContext));
    renderActiveTab();
  }

  function tryPicture(by) {
    const { place, i } = view.spot;
    const shown = picturesOnCard(place);
    const free = ownPictures(place).map((p) => p.id).filter((id) => id === shown[i] || !shown.includes(id));
    useOnCard(free[(free.indexOf(shown[i]) + by + free.length) % free.length]);
  }

  function resetPicture() {
    const { place, i } = view.spot;
    const id = picturesOnCard(place)[i];
    edit('picture position', (s) => {
      setPictureCrop(s, id, null);
      delete s.cardEdits.fix[id];
    });
    renderActiveTab();
  }

  function faceCropsToReset() {
    if (!session || !session.faces) return [];
    const moved = (crop) => crop && !sameValue(normalizeCrop(crop), normalizeCrop(null));
    const ids = new Set();
    if (session.crops) {
      for (const [id, crop] of Object.entries(session.crops)) {
        if (moved(crop) && session.faces[id] && session.faces[id].length) ids.add(id);
      }
    }
    if (session.members) {
      for (const m of Object.values(session.members)) {
        if (m && m.frameId && moved(m.crop) && session.faces[m.frameId] && session.faces[m.frameId].length) ids.add(m.frameId);
      }
    }
    return [...ids];
  }

  function centerAllFaces() {
    const ids = faceCropsToReset();
    if (!ids.length) return;
    edit('center all faces', (s) => {
      for (const id of ids) setPictureCrop(s, id, null);
    });
    showDrawerToast(`Centered ${plural(ids.length, 'face crop')}`, 'info');
    renderActiveTab();
  }

  const cardFolds = new Set(['colors']); // Open sections of the side panel

  // `make` builds what is inside, only when it is open
  function fold(id, title, make) {
    const inside = h('div', { className: 'fold' }, cardFolds.has(id) && make());
    const box = h('details', { open: cardFolds.has(id) }, h('summary', { text: title }), inside);
    box.addEventListener('toggle', () => {
      if (box.open) cardFolds.add(id);
      else cardFolds.delete(id);
      if (box.open && !inside.firstChild) inside.append(...[make()].flat(Infinity).filter(Boolean));
    });
    return box;
  }

  function textField(settingKey, label, max, placeholder) {
    const input = h('input', { type: 'text', maxlength: max, placeholder, 'data-focus': `card-${settingKey}` });
    input.value = settings[settingKey] || '';
    let timer = null;
    input.addEventListener('input', () => {
      const value = settingKey === 'cardEraBadge' ? normalizeEraBadge(input.value) : input.value.slice(0, max);
      edit(label.toLowerCase(), () => patchSettings({ [settingKey]: value }), `text:${settingKey}`);
      if (timer !== null) cancelTimer(timer);
      timer = trackTimeout(() => { if (session && activeTab === 'card') refreshPreview(); }, 200);
    });
    return h('label', { className: 'field' }, label, input);
  }

  function drawCard(token) {
    const layout = settings.cardLayout;
    const isLook = isLookLayout(layout);
    const hasSizes = LOOK_LAYOUTS.includes(layout);
    const shape = cardShape(settings);
    const each = isEachCard();
    const people = cardPeople();
    const count = settings.cardArrange === 'one' ? 1 : settings.cardPictures;
    const hasGroup = allPictures().some((p) => p.to === GROUP_PILE);
    const canGroup = hasGroup && !each && hasGroupBand(layout, settings.photoSize === 'big', shape);
    const toggle = (name, label, props) => toggleRow(label, settings[name], () => setCard({ [name]: !settings[name] }), props);
    const select = (name, label) => {
      const pick = h('select', { 'aria-label': label }, SETTING_OPTIONS[name].map(([v, text]) => new Option(text, String(v))));
      pick.value = String(settings[name]);
      pick.addEventListener('change', () => setCard({ [name]: SETTING_OPTIONS[name][pick.selectedIndex][0] }));
      return h('label', { className: 'field' }, label, pick);
    };
    const number = (name, label, step, opts) => slider(label, settings[name], [...CARD_NUMBERS[name], step], (v) => edit('spacing', () => patchSettings({ [name]: v }), `number:${name}`), { reset: 0, ...opts });
    const own = (name, label, fallback) => colorField(label, settings[name], fallback, (v, once) => edit('colors', () => patchSettings({ [name]: v }), once), `color:${name}`);

    const arrange = h('div', { className: 'arr' }, SETTING_OPTIONS.cardArrange.map(([id, label]) => {
      const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      icon.setAttribute('viewBox', '0 0 38 46');
      icon.setAttribute('aria-hidden', 'true');
      for (const [x, y, w, hh] of ARRANGE_ICONS[id]) {
        const r = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        for (const [k, value] of Object.entries({ x, y, width: w, height: hh, rx: 2 })) r.setAttribute(k, value);
        icon.append(r);
      }
      return pressable([icon, label], settings.cardArrange === id, () => { view.spot = null; setCard({ cardArrange: id, ...(id !== 'one' && settings.cardPictures < 2 ? { cardPictures: 3 } : {}) }); });
    }));

    const details = () => [
      toggle('showAverage', 'Average'), toggle('showMvp', 'Best member'), toggle('showNotesOnCard', 'Notes and tags'),
      toggle('includeMissing', 'Members without pictures'), !isLook && toggle('showRankStrip', 'Top 3 line'), toggle('showVideoUrlOnCard', 'Video link'),
      textField('cardFooter', 'Caption', 80, 'Best stage of the era'), textField('cardEraBadge', 'Badge', 24, 'Comeback, Encore, Tour'), textField('handle', 'Your handle', 40, '@name'),
    ];
    const pal = nowColors();
    const cap = (v) => v || 'Usual';
    const colors = () => [
      colorChips(),
      own('cardBack', 'Background', pal.bg),
      settings.cardBack && own('cardBack2', 'Fade to', settings.cardBack),
      own('cardInk', 'Text', pal.ink),
      own('cardMark', 'Accent', pal.accent),
      !isLook && !settings.cardBack && select('cardTheme', 'Classic colors'),
      !isLook && !settings.cardBack && settings.cardTheme === 'custom' && h('div', { className: 'row' }, [['customThemeBg', 'Background'], ['customThemeAccent', 'Accent']].map(([k, label]) => {
        const input = h('input', { type: 'color', value: settings[k], 'aria-label': label });
        input.addEventListener('input', () => { edit('colors', () => patchSettings({ [k]: input.value }), `color:${k}`); refreshPreview(true); });
        input.addEventListener('change', () => renderActiveTab());
        return h('label', { className: 'row' }, input, label);
      })),
    ].filter(Boolean);
    const percentOf = (name, label, low, high, step) => slider(label, settings[name] || 100, [low, high, step], (v) => edit('sizes', () => patchSettings({ [name]: v === 100 ? 0 : v }), `number:${name}`), { show: (v) => `${v}%`, reset: 100 });
    const letters = () => [fontChips(), percentOf('cardTextSize', 'Size', 70, 140, 5), toggle('cardCaps', 'Capital letters')];
    const back = () => [patternChips(), !['own', 'none'].includes(settings.cardPattern) && percentOf('cardPatternPower', 'Strength', 20, 200, 10)].filter(Boolean);
    const isWall = layout !== 'tierlist';
    const photos = () => [
      filterChips(), cutChips(),
      number('cardLine', 'Line', 1, { show: cap }),
      settings.cardLine > 0 && own('cardLineColor', 'Line color', pal.ink),
      isWall && number('cardShadow', 'Shadow', 2, { show: (v) => v || 'None' }),
      isWall && number('cardTilt', 'Tilt', 0.5, { show: (v) => (v ? `${v}°` : 'None') }),
    ].filter(Boolean);
    const scores = () => [
      scoreChips(),
      settings.cardScoreStyle !== 'own' && h('div', { className: 'seg wrap', role: 'group', 'aria-label': 'Where the score sits' }, SETTING_OPTIONS.cardScoreSpot.map(([id, label]) => pressable(label, settings.cardScoreSpot === id, () => setCard({ cardScoreSpot: id })))),
      toggle('showScores', 'Scores'), toggle('showNames', 'Names'),
      h('div', { className: 'seg', role: 'group', 'aria-label': 'Scores as' }, [['score', 'Numbers'], ['tier', 'Letters']].map(([id, label]) => pressable(label, settings.ratingMode === id, () => setCard({ ratingMode: id })))),
    ].filter(Boolean);
    const frames = () => [
      frameChips(),
      !isLook && settings.cardFrame === 'none' && h('label', { className: 'field' }, 'Classic frame', (() => {
        const pick = h('select', { 'aria-label': 'Classic frame' }, [['none', 'None'], ['thin', 'Thin line'], ['double', 'Double line'], ['glow', 'Soft glow']].map(([v, t]) => new Option(t, v)));
        pick.value = settings.cardAccentFrame;
        pick.addEventListener('change', () => setCard({ cardAccentFrame: pick.value }));
        return pick;
      })()),
      finishChips(),
      !isLook && settings.handle && toggle('cardWatermark', 'Faint handle across the card'),
    ].filter(Boolean);
    const spacing = () => [
      isWall && number('cardGap', 'Space', 1, { show: cap }),
      isWall && layout !== 'cover' && number('cardEdge', 'Edges', 1, { show: cap }),
      number('cardRound', 'Corners', 1, { show: cap }),
      count > 1 && ['main', 'film'].includes(settings.cardArrange) && slider('Main picture', settings.cardShare || (settings.cardArrange === 'film' ? 70 : 67), [40, 85, 1], (v) => edit('spacing', () => patchSettings({ cardShare: v }), 'number:cardShare'), { show: (v) => `${v}%`, reset: 0 }),
      layout === 'grid' && select('cardColumns', 'Columns'),
    ].filter(Boolean);

    const byScore = RANKED_LAYOUTS.includes(layout);
    const ordered = session.cardEdits.order.length
      ? h('button', { text: byScore ? 'Back to the order of the scores' : 'Back to the usual order', on: { click: () => { editCard('usual order', (e) => { e.order = []; }); renderActiveTab(); } } })
      : h('p', { className: 'sub', text: layout === 'tierlist' ? 'The rows go by score. Your order counts inside a row.' : byScore ? 'This card goes by score until you change the order.' : 'Drag the names, or drag pictures on the card.' });
    const panel = view.spot && spotPanel();
    if (view.spot && !panel && !['part', 'extra'].includes(view.spot.kind)) view.spot = null;
    const side = h('aside', { className: 'opts', 'data-scroll': 'options' },
      panel, hiddenList(),
      h('div', {}, h('h3', { text: 'Pictures of each member' }), arrange,
        h('div', { className: 'seg', role: 'group', 'aria-label': 'How many' }, [1, 2, 3, 4, 5].map((n) => pressable(String(n), count === n, () => setCardCount(n))))),
      h('div', {}, h('h3', { text: 'Look' }),
        h('div', { className: 'seg wrap' }, CARD_LAYOUTS.filter(([id]) => id !== 'solo').map(([id, label]) => pressable(label, layout === id, () => { view.spot = null; setCard({ cardLayout: id }); }))),
        hasSizes && shape !== '9:16' && h('div', { className: 'seg' }, SETTING_OPTIONS.photoSize.slice().reverse().map(([id, label]) => pressable(label, settings.photoSize === id, () => setCard({ photoSize: id }))))),
      layout !== 'tierlist' && layout !== 'frames' && h('div', {}, h('h3', { text: 'Shape' }),
        h('div', { className: 'seg' }, [['4:5', '4:5'], ['1:1', 'Square'], ['9:16', 'Story']].map(([id, label]) =>
          pressable(label, shape === id, () => setCard(id === '9:16' ? { cardStory: true } : { cardStory: false, cardAspect: id }))))),
      h('div', { className: 'toggles' },
        toggle('cardGroup', 'Group picture on top', { disabled: !canGroup, title: canGroup ? '' : hasGroup ? 'Works with big photos, on one card for everyone' : 'Give a picture to Group (0) while sorting' }),
        toggleRow('One card per member', each, () => { view.spot = null; setCard(layout === 'solo' ? { cardEach: false, cardLayout: 'wall' } : { cardEach: !each }); })),
      each && people.length > 0 && h('div', { className: 'row' },
        h('button', { text: '‹', 'aria-label': 'Previous member', on: { click: () => { view.page--; renderActiveTab(); } } }),
        h('span', { text: placeName(cardMember()) }),
        h('button', { text: '›', 'aria-label': 'Next member', on: { click: () => { view.page++; renderActiveTab(); } } }),
        h('button', { className: 'push', text: `Save all ${people.length}`, on: { click: saveEveryCard } })),
      fold('colors', 'Colors', colors),
      fold('letters', 'Lettering', letters),
      fold('back', 'Background', back),
      fold('photos', 'Photos', photos),
      fold('scores', 'Scores and names', scores),
      fold('frames', 'Frame and finish', frames),
      fold('details', 'Text on the card', details),
      fold('spacing', 'Spacing and corners', spacing),
      fold('order', 'Order of members', () => [orderList(), ordered]),
      fold('more', 'More', () => [h('button', { text: 'Copy as text', on: { click: copyCardText } }), h('button', { text: 'Save scores and links (JSON)', on: { click: saveStageData } }), renderFolderRow(token)]),
      h('div', { className: 'finals' },
        h('span', { className: 'sub size-note' }),
        faceCropsToReset().length > 0 && h('button', { className: 'flat', text: 'Center faces', title: 'Reset manual crops to detected face centers for this stage', on: { click: centerAllFaces } }),
        h('button', { className: 'go', on: { click: copyCard } }, 'Copy picture ', key('Enter')),
        h('button', { on: { click: saveCard } }, 'Save PNG ', key('S'))));

    const mid = h('div', { className: 'mid' }, cardTools());
    const box = h('div', { className: `prev ${layout === 'frames' ? 'is-tall' : ''}` });
    // Keep the old picture until the new one is ready, so nothing flashes
    const before = screenEl.querySelector('.prev .sheet');
    if (before) box.append(before);
    mid.append(box);
    noteStage();
    screenEl.replaceChildren(view.gallery ? h('section', { className: 'cardv is-picking' }, gallery(), mid) : h('section', { className: 'cardv' }, versionList(), mid, side));
    refreshPreview();
    drawMinis();
  }

  function orderList() {
    const { people, order } = session.cardEdits;
    const ids = [...new Set([...order.length ? order : cardPeople(), ...memberIds()])];
    const list = h('div', { className: 'order' }, ids.map((id) => {
      const off = Boolean(people[id] && people[id].hide);
      return h('div', { className: off ? 'off' : '', data: { id }, style: { '--c': placeColor(id) } }, h('span', { text: placeName(id) }),
        h('button', { className: 'flat', text: off ? 'Show' : 'Hide', 'aria-label': `${off ? 'Show' : 'Hide'} ${placeName(id)}`, on: { click: () => hideMember(id, !off) } }));
    }));
    makeSortable(list, (next) => {
      editCard('order of members', (e) => { e.order = next; });
      renderActiveTab();
    });
    return list;
  }

  function cardKeys() {
    const undo = ['Z', 'Undo', () => timeTravel(true)];
    const copy = ['Enter', 'Copy picture', copyCard];
    const done = ['Esc', 'Done', escapeFrom()];
    if (view.gallery) return [['← →', 'Presets'], ['R', 'Shuffle', shuffle], ['Esc', 'Done', escapeFrom()], undo, copy];
    if (picked('picture')) return [['← →', 'Try other pictures'], ['Drag', 'Move in its frame'], ['Scroll', 'Zoom'], ['Del', 'Take it off'], done, undo];
    if (picked('add')) return [['Click', 'Add a picture'], done];
    if (view.spot) return [['← → ↑ ↓', 'Move a little'], ['+ −', 'Size'], ['Shift', 'Keep the shape or line'], ['Alt', 'No guides'], ['Del', picked('extra') ? 'Delete' : 'Hide'], done, undo];
    return [['← →', isEachCard() ? 'Members' : 'Presets'], ['P', 'All presets', () => openGallery()], ['R', 'Shuffle', shuffle], ['1 to 5', 'Pictures each'], ['M', isFree() ? 'Trade places' : 'Move freely', () => setFree(!isFree())], ['A', 'Add text', addText], undo, copy, ['S', 'Save PNG', saveCard]];
  }

  function cardKey(event, code) {
    const own = view.spot && pickedKey(event, code);
    if (own) return own;
    const digit = digitOf(code);
    if (digit >= 1 && digit <= MAX_CARD_PICTURES) return () => setCardCount(digit);
    const step = (by) => () => {
      if (picked('picture')) tryPicture(by);
      else if (isEachCard() && !view.gallery) { view.page += by; renderActiveTab(); } else stepVersion(by);
    };
    return {
      ArrowLeft: step(-1), ArrowRight: step(1), ArrowUp: () => stepVersion(-1), ArrowDown: () => stepVersion(1),
      KeyT: () => setCard({ cardGroup: !settings.cardGroup }), KeyO: () => setCard(settings.cardLayout === 'solo' ? { cardLayout: 'wall' } : { cardEach: !settings.cardEach }),
      KeyP: () => openGallery(!view.gallery), KeyR: shuffle,
      KeyM: () => setFree(!isFree()), KeyA: addText,
      KeyS: saveCard, Enter: copyCard, NumpadEnter: copyCard,
    }[code];
  }

  // Lets the children of a list be dragged into a new order. onDrop gets the ids in that order.
  function makeSortable(list, onDrop) {
    const items = () => Array.from(list.children);
    const ids = () => items().map((node) => node.dataset.id);
    let drag = null; // { node, id, startX, startY, grabX, grabY, before, moved }

    // Moves the others around the dragged one, since moving that one would end its pointer capture
    const place = (target, after) => {
      const { node } = drag;
      const rest = items().filter((n) => n !== node);
      const at = rest.indexOf(target) + (after ? 1 : 0);
      if (items().indexOf(node) === at) return;
      rest.slice(0, at).forEach((n) => list.insertBefore(n, node));
      rest.slice(at).forEach((n) => list.appendChild(n));
    };
    const follow = (e) => {
      const { node } = drag;
      node.style.transform = '';
      const box = node.getBoundingClientRect();
      node.style.transform = `translate(${e.clientX - drag.grabX - box.left}px, ${e.clientY - drag.grabY - box.top}px)`;
    };
    const finish = (keep) => {
      if (!drag) return;
      const { node, moved, before } = drag;
      drag = null;
      node.classList.remove('is-dragging');
      node.style.transform = '';
      if (!moved) return;
      const after = ids();
      if (keep && list.isConnected && after.join() !== before.join()) {
        onDrop(after, node.dataset.id);
        return;
      }
      before.forEach((id) => {
        const match = items().find((n) => n.dataset.id === id);
        if (match) list.appendChild(match);
      });
    };

    list.addEventListener('pointerdown', (e) => {
      const node = items().find((n) => n.contains(e.target));
      if (drag || !node || e.button !== 0 || (e.target && e.target.closest && e.target.closest('button'))) return;
      const box = node.getBoundingClientRect();
      drag = { node, pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, grabX: e.clientX - box.left, grabY: e.clientY - box.top, before: ids(), moved: false };
      try { node.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
    });
    list.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.pointerId) return;
      if (!drag.moved) {
        if (Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) < 4) return;
        drag.moved = true;
        drag.node.classList.add('is-dragging');
      }
      const over = items().find((n) => {
        if (n === drag.node) return false;
        const b = n.getBoundingClientRect();
        return e.clientX >= b.left && e.clientX <= b.right && e.clientY >= b.top && e.clientY <= b.bottom;
      });
      if (over) {
        const b = over.getBoundingClientRect();
        place(over, e.clientX > b.left + b.width / 2);
      }
      follow(e);
    });
    list.addEventListener('pointerup', (e) => { if (drag && e.pointerId === drag.pointerId) finish(true); });
    list.addEventListener('pointercancel', () => finish(false));
    list.addEventListener('lostpointercapture', () => finish(false));
  }

  // =========================================================================
  // App only: picking, mixing and saving ready-made cards, and the choices of the Card page's side panel
  // =========================================================================
  const locks = new Set(); // What Shuffle leaves alone
  let presetGroup = 'all';
  let presetQuery = '';
  tidyPresets(settings); // In a new browser there are no stored settings to tidy yet

  const ownVersions = () => settings.cardPresets.map((x) => ({ ...x, own: true }));
  const everyVersion = () => [...ownVersions(), ...CARD_VERSIONS];
  const isStarred = (v) => settings.cardStars.includes(v.id);
  // The ones beside the card: the person's own, then the starred
  const nearVersions = () => [...ownVersions(), ...CARD_VERSIONS.filter(isStarred)];

  function versionInUse(v) {
    if (v.own && v.places && settings.cardPreset !== v.id) return false;
    return Object.entries(v.values).every(([k, value]) => sameValue(settings[k], value));
  }

  // Everyone on the card in the order these card options put them in
  function peopleOn(values) {
    const shown = stageForCard(session);
    const members = shown.order.map((id) => ({ ...shown.members[id], id })).filter((m) => values.includeMissing || m.frameId);
    return lookOrder(withEdits(values), members).map((x) => x.member.id);
  }

  // Card options belong to the settings, but Undo covers them too
  function setCard(patch) {
    edit('card options', () => patchSettings(patch));
    renderActiveTab();
  }

  function useVersion(v) {
    view.spot = null;
    edit(v.name, (s) => {
      patchSettings({ ...v.values, cardPreset: v.own ? v.id : '' });
      if (v.places) putPlaces(s.cardEdits, v.places, peopleOn(settings), () => genId('x'));
    });
    renderActiveTab();
  }

  function stepVersion(by) {
    const all = view.gallery ? shownVersions() : nearVersions();
    if (!all.length) return;
    const at = all.findIndex(versionInUse);
    useVersion(all[(at + by + all.length + (at < 0 && by < 0 ? 1 : 0)) % all.length]);
    const now = screenEl.querySelector('.pick [aria-pressed="true"]');
    if (now) now.scrollIntoView({ block: 'nearest' });
  }

  function shuffle() {
    view.spot = null;
    edit('shuffle', () => patchSettings({ ...shuffleCard(settings, [...locks]), cardPreset: '' }));
    renderActiveTab();
  }

  // --- Own ready-made cards ---
  function setPresets(cardPresets, more = {}) {
    patchSettings({ cardPresets, ...more });
    renderActiveTab();
  }

  function cardNow() {
    const places = takePlaces(session.cardEdits, cardKeyOf(settings), peopleOn(settings));
    return { values: pickSetupValues(settings, CARD_SETUP_KEYS), ...(places ? { places } : {}) };
  }

  function savePreset(name) {
    const list = settings.cardPresets;
    const same = list.find((x) => x.name.toLowerCase() === name.toLowerCase());
    if (same) {
      updatePreset(same.id);
      return;
    }
    if (list.length >= MAX_CARD_PRESETS) {
      showDrawerToast(`Delete one of yours first. ${MAX_CARD_PRESETS} is the most.`, 'warn');
      return;
    }
    const now = { id: genId('p'), name, ...cardNow() };
    setPresets([now, ...list], { cardPreset: now.id });
    showDrawerToast(now.places ? `Saved “${name}”, with the places and texts you set` : `Saved “${name}”`, 'info');
  }

  function updatePreset(id) {
    const old = settings.cardPresets.find((x) => x.id === id);
    if (!old) return;
    const now = cardNow();
    setPresets(settings.cardPresets.map((x) => (x.id === id ? { id, name: x.name, ...now } : x)), { cardPreset: id });
    showDrawerToast(`“${old.name}” now looks like this card`, 'info');
  }

  // The own one that was picked last, when the card has changed since
  function changedPreset() {
    const v = settings.cardPresets.find((x) => x.id === settings.cardPreset);
    return v && !versionInUse({ ...v, own: true }) ? v : null;
  }

  function presetMenu(event, v) {
    const list = settings.cardPresets;
    const at = list.findIndex((x) => x.id === v.id);
    const moveTo = (to) => { const next = list.filter((x) => x.id !== v.id); next.splice(to, 0, list[at]); setPresets(next); };
    openMenu(event, v.name, [
      ['Make it look like this card', () => updatePreset(v.id)],
      ['Rename', () => { view.renaming = v.id; renderActiveTab(); }],
      ['Copy preset', () => copyPreset(v)],
      list.length < MAX_CARD_PRESETS && ['Make a copy', () => { const next = [...list]; next.splice(at + 1, 0, { ...list[at], id: genId('p'), name: `${v.name.slice(0, 35)} copy` }); setPresets(next); }],
      at > 0 && ['Move to the top', () => moveTo(0)],
      at > 0 && ['Move up', () => moveTo(at - 1)],
      at < list.length - 1 && ['Move down', () => moveTo(at + 1)],
      v.places && ['Forget the places and texts in it', () => setPresets(list.map(({ places, ...x }) => (x.id === v.id ? x : { ...x, ...(places ? { places } : {}) })))],
      ['Delete…', () => openMenu(event, `Delete “${v.name}”?`, [
        ['Delete it', () => setPresets(list.filter((x) => x.id !== v.id))],
        ['Keep it', () => {}],
      ])],
    ]);
  }

  function toggleStar(v) {
    const { cardStars } = settings;
    patchSettings({ cardStars: isStarred(v) ? cardStars.filter((id) => id !== v.id) : [...cardStars, v.id] });
    renderActiveTab();
  }

  // --- Drawn small, from the thumbnails ---
  const smallCards = new Map(); // id to { key, canvas }
  let miniQueue = [];
  let miniTurn = 0;
  let stageNow = ''; // Everything of the stage that shows on a card, as text

  function versionButton(v) {
    const slot = h('span', { className: 'mini' });
    const old = smallCards.get(v.id);
    const values = { ...settings, ...v.values };
    const what = stageNow + stableText([v.values, v.places]);
    if (old) slot.append(old.canvas);
    if (!old || old.key !== what) miniQueue.push({ slot, v, values, what });
    if (v.own && view.renaming === v.id) {
      const done = (keep) => {
        const name = input.value.trim().slice(0, 40);
        if (view.renaming !== v.id) return;
        view.renaming = '';
        setPresets(settings.cardPresets.map((x) => (x.id === v.id && keep && name ? { ...x, name } : x)));
      };
      const input = h('input', {
        type: 'text', maxlength: 40, 'aria-label': 'New name',
        on: { blur: () => done(true), keydown: (e) => { if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(e.key === 'Enter'); } } },
      });
      input.value = v.name;
      queueMicrotask(() => { input.focus(); input.select(); });
      return h('div', { className: 'own' }, slot, input);
    }
    const button = pressable([slot, h('span', { text: v.name })], versionInUse(v), () => useVersion(v), { title: v.name });
    if (v.own) button.addEventListener('contextmenu', (e) => presetMenu(e, v));
    const extra = v.own
      ? h('button', { className: 'flat', text: '⋯', title: 'Rename, copy, move or delete', 'aria-label': `Options for ${v.name}`, on: { click: (e) => { e.stopPropagation(); presetMenu(e, v); } } })
      : h('button', { className: `flat star ${isStarred(v) ? 'on' : ''}`, text: isStarred(v) ? '★' : '☆', title: isStarred(v) ? 'Take it away from beside the card' : 'Keep it beside the card', 'aria-pressed': String(isStarred(v)), 'aria-label': `Star ${v.name}`, on: { click: () => toggleStar(v) } });
    return h('div', { className: 'own' }, button, extra);
  }

  function noteStage() {
    const { cardLayout, cardPreset, cardPresets, cardStars, ...rest } = settings;
    stageNow = stableText([session.videoId, rest, session.members, session.stars, session.crops, session.faces, session.sorted.length, session.meta, session.order, session.cardEdits, cardMember()]);
  }

  async function drawMinis() {
    const turn = ++miniTurn;
    const queue = miniQueue;
    miniQueue = [];
    // Let the big card go first
    await new Promise((resolve) => trackTimeout(resolve, 60));
    for (const { slot, v, values, what } of queue) {
      if (turn !== miniTurn || !session || activeTab !== 'card') return;
      try {
        const wide = values.cardLayout === 'tierlist' ? 1440 : 1080;
        const canvas = await paintCard(values, { scale: 340 / wide, small: true, places: v.places, soloId: values.cardEach || values.cardLayout === 'solo' ? cardMember() : '' });
        if (turn !== miniTurn) return;
        smallCards.set(v.id, { key: what, canvas });
        slot.replaceChildren(canvas);
      } catch (_) {
        // The big preview reports what is wrong
      }
      await new Promise((resolve) => trackTimeout(resolve, 0));
    }
  }

  // --- All of them at once ---
  function groupVersions() {
    if (presetGroup === 'mine') return ownVersions();
    if (presetGroup === 'star') return CARD_VERSIONS.filter(isStarred);
    if (presetGroup === 'all') return everyVersion();
    return CARD_VERSIONS.filter((v) => v.groups.includes(presetGroup));
  }

  function shownVersions() {
    const list = groupVersions();
    const q = presetQuery.trim().toLowerCase();
    return q ? list.filter((v) => v.name.toLowerCase().includes(q)) : list;
  }

  function exportOwnPresets() {
    if (!settings.cardPresets.length) {
      showDrawerToast('Save a preset first before exporting.', 'info');
      return;
    }
    const blob = new Blob([JSON.stringify({ version: 1, cardPresets: settings.cardPresets }, null, 2)], { type: 'application/json' });
    const url = makeObjectUrl(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'fit-rater-presets.json';
    a.click();
    trackTimeout(() => revokeObjectUrl(url), 1000);
    showDrawerToast(`Exported ${plural(settings.cardPresets.length, 'preset')}`, 'info');
  }

  async function copyPreset(v) {
    const clean = settings.cardPresets.find((x) => x.id === v.id) || v;
    const text = JSON.stringify({ version: 1, cardPresets: [clean] }, null, 2);
    try {
      await navigator.clipboard.writeText(text);
      showDrawerToast(`Copied preset “${v.name}”`, 'info');
    } catch (_) {
      showDrawerToast('Clipboard blocked — use Export yours instead.', 'warn');
    }
  }

  function importPresetText(text) {
    const parsed = JSON.parse(text);
    const raw = Array.isArray(parsed) ? parsed : parsed && Array.isArray(parsed.cardPresets) ? parsed.cardPresets : null;
    if (!raw) throw new Error('Expected a preset JSON file.');
    const tmp = { cardPresets: raw };
    tidyPresets(tmp);
    if (!tmp.cardPresets.length) throw new Error('No valid presets found in that text.');
    const existing = [...settings.cardPresets];
    const names = new Set(existing.map((p) => p.name.toLowerCase()));
    let added = 0;
    let skipped = 0;
    let full = false;
    for (const p of tmp.cardPresets) {
      if (names.has(p.name.toLowerCase())) {
        skipped++;
        continue;
      }
      if (existing.length >= MAX_CARD_PRESETS) {
        full = true;
        break;
      }
      let id = p.id;
      while (existing.some((x) => x.id === id)) id = genId('p');
      existing.push({ ...p, id });
      names.add(p.name.toLowerCase());
      added++;
    }
    setPresets(existing);
    const notes = [];
    if (skipped) notes.push(`${plural(skipped, 'duplicate')} skipped`);
    if (full) notes.push(`${MAX_CARD_PRESETS} limit reached`);
    const msg = added
      ? `Imported ${plural(added, 'preset')}${notes.length ? ` (${notes.join(', ')})` : ''}`
      : full ? `No room left (${MAX_CARD_PRESETS} is the most). Delete one first.` : `All ${plural(skipped, 'preset')} in that file are already saved.`;
    showDrawerToast(msg, full && !added ? 'warn' : 'info');
  }

  function importOwnPresets() {
    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = '.json,application/json';
    fileInput.addEventListener('change', async () => {
      const file = fileInput.files && fileInput.files[0];
      if (!file) return;
      try {
        importPresetText(await file.text());
      } catch (err) {
        showDrawerToast(`Could not import presets: ${err.message}`, 'warn');
      }
    });
    fileInput.click();
  }

  async function pasteOwnPreset() {
    try {
      const text = await navigator.clipboard.readText();
      if (!text || !text.trim()) throw new Error('Clipboard is empty.');
      importPresetText(text);
    } catch (err) {
      showDrawerToast(`Could not paste preset: ${err.message}`, 'warn');
    }
  }

  function openGallery(open = true) {
    view.gallery = open;
    view.spot = null;
    renderActiveTab();
  }

  function shuffleBar() {
    return h('div', { className: 'row shuf' },
      h('button', { on: { click: shuffle }, title: 'A new card at random. Press again for another one, or Z to go back.' }, 'Shuffle ', key('R')),
      h('span', { className: 'sub', text: 'but keep' }),
      h('div', { className: 'seg', role: 'group', 'aria-label': 'What Shuffle keeps' }, SHUFFLE_LOCKS.map(([id, label]) =>
        pressable(label, locks.has(id), () => { if (!locks.delete(id)) locks.add(id); renderActiveTab(); }))));
  }

  function saveField() {
    const changed = changedPreset();
    return [
      changed && h('button', { className: 'keep', text: `Save changes to “${changed.name}”`, on: { click: () => updatePreset(changed.id) } }),
      h('input', {
        type: 'text', maxlength: 40, placeholder: 'Save as…', 'aria-label': 'Save this card as your own preset', title: 'Type a name and press Enter. It also keeps where you put things and the texts you added.', 'data-focus': 'save-preset',
        on: { keydown: (e) => { if (e.key === 'Enter' && e.target.value.trim()) { e.preventDefault(); const name = e.target.value.trim(); e.target.value = ''; e.target.blur(); savePreset(name); } } },
      }),
    ];
  }

  function versionList() {
    return h('div', { className: 'vers', 'data-scroll': 'versions', role: 'group', 'aria-label': 'Presets' },
      h('div', { className: 'pick-top' },
        h('button', { className: 'go', on: { click: () => openGallery() }, title: `${CARD_VERSIONS.length} ready-made cards and your own` }, 'All presets ', key('P')),
        h('button', { on: { click: shuffle }, title: 'A new card at random' }, 'Shuffle ', key('R')),
        saveField()),
      nearVersions().map(versionButton));
  }

  function gallery() {
    const groups = [['all', 'All'], ['mine', 'Yours'], ['star', 'Starred'], ...PRESET_GROUPS];
    const grid = h('div', { className: 'pick-grid', 'data-scroll': `presets-${presetGroup}` });
    const matchCount = h('span', { className: 'sub', style: { 'white-space': 'nowrap' } });
    const fillGrid = (paint = true) => {
      const total = groupVersions().length;
      const list = shownVersions();
      matchCount.textContent = presetQuery.trim() ? `Showing ${list.length} of ${total}` : `${total}`;
      if (list.length) grid.replaceChildren(...list.map(versionButton));
      else if (presetQuery.trim()) grid.replaceChildren(h('p', { className: 'sub', text: `No presets match “${presetQuery.trim()}”.` }));
      else grid.replaceChildren(h('p', { className: 'sub', text: presetGroup === 'mine' ? 'Nothing here yet. Change the card the way you like it, then save it here or beside the card.' : 'Star a preset and it stays here and beside the card.' }));
      if (paint) drawMinis();
    };
    const clearSearch = h('button', {
      className: 'flat', text: '×', title: 'Clear search', 'aria-label': 'Clear search',
      style: { display: presetQuery ? '' : 'none', padding: '0 6px' },
      on: {
        click: () => {
          presetQuery = '';
          search.value = '';
          clearSearch.style.display = 'none';
          fillGrid(true);
          search.focus();
        },
      },
    });
    const search = h('input', {
      type: 'text', maxlength: 40, placeholder: 'Search presets…', 'aria-label': 'Search presets', 'data-focus': 'preset-search',
      style: { width: '170px', flex: '0 0 auto' },
      on: {
        input: (e) => {
          presetQuery = e.target.value;
          clearSearch.style.display = presetQuery ? '' : 'none';
          fillGrid(true);
        },
        keydown: (e) => {
          if (e.key === 'Escape' && presetQuery) {
            e.preventDefault();
            e.stopPropagation();
            presetQuery = '';
            e.target.value = '';
            clearSearch.style.display = 'none';
            fillGrid(true);
          }
        },
      },
    });
    search.value = presetQuery;
    fillGrid(false);
    return h('div', { className: 'pick' },
      h('div', { className: 'row pick-head' },
        h('div', { className: 'seg', role: 'group', 'aria-label': 'Kind' }, groups.map(([id, label]) => pressable(label, presetGroup === id, () => { presetGroup = id; renderActiveTab(); }))),
        search,
        clearSearch,
        matchCount,
        h('button', { className: 'go push', on: { click: () => openGallery(false) } }, 'Done ', key('Esc'))),
      shuffleBar(),
      grid,
      h('div', { className: 'row pick-save' },
        saveField(),
        h('button', { className: 'flat push', text: 'Export yours', disabled: !settings.cardPresets.length, on: { click: exportOwnPresets } }),
        h('button', { className: 'flat', text: 'Paste', title: 'Paste a preset JSON from the clipboard', on: { click: pasteOwnPreset } }),
        h('button', { className: 'flat', text: 'Import…', on: { click: importOwnPresets } })));
  }

  // --- The choices in the side panel, each shown the way it looks ---
  function chips(name, heading, paint, { patch = (id) => ({ [name]: id }), values = SETTING_OPTIONS[name], now = settings[name] } = {}) {
    const label = (values.find(([id]) => id === now) || [])[1];
    return h('div', {}, h('h3', {}, heading, label && h('b', { text: label })),
      h('div', { className: 'chips', role: 'group', 'aria-label': heading }, values.map(([id, text]) =>
        pressable(paint(id, text), now === id, () => { view.spot = null; setCard(patch(id)); }, { title: text, 'aria-label': text }))));
  }

  // A small picture drawn by the same code as the card, on a sheet of w by h
  function chipCanvas(w, h2, draw) {
    const canvas = document.createElement('canvas');
    canvas.width = 104;
    canvas.height = 104;
    const ctx = canvas.getContext('2d');
    ctx.scale(104 / w, 104 / h2);
    draw(ctx);
    return canvas;
  }

  function nowColors() {
    if (!isLookLayout(settings.cardLayout)) {
      const theme = gridTheme(settings);
      return { bg: theme.bg[0], ink: theme.text, accent: theme.accent };
    }
    return ownColors({ ...lookPalette(settings.cardLayout, null) }, settings);
  }

  function colorChips() {
    const own = CARD_COLORS.some((name) => name !== 'cardLineColor' && settings[name]);
    const colorsOf = (values) => stableText(Object.keys(OWN_COLORS).map((name) => values[name]));
    const now = colorsOf(settings);
    const usual = lookPalette(settings.cardLayout, null);
    const swatch = (name, values, colors) => pressable(h('i', { style: { '--a': colors.cardBack, '--b': colors.cardBack2 || colors.cardBack, '--i': colors.cardInk, '--m': colors.cardMark } }, h('b')), colorsOf({ ...OWN_COLORS, ...values }) === now,
      () => { view.spot = null; setCard({ ...OWN_COLORS, ...values }); }, { title: name, 'aria-label': name });
    const theme = isLookLayout(settings.cardLayout) ? usual : { bg: resolveCardTheme(settings).bg[0], ink: resolveCardTheme(settings).text, accent: resolveCardTheme(settings).accent };
    const chosen = CARD_PALETTES.find((p) => colorsOf(p.values) === now);
    return h('div', {}, h('h3', {}, 'Theme', h('b', { text: chosen ? chosen.name : own ? 'Your own' : settings.lookColors === 'photo' ? 'From the top photo' : 'Usual' })),
      h('div', { className: 'chips colors', role: 'group', 'aria-label': 'Theme' },
        swatch('Usual', {}, { cardBack: theme.bg, cardInk: theme.ink, cardMark: theme.accent }),
        CARD_PALETTES.map((p) => swatch(p.name, p.values, p.values))),
      isLookLayout(settings.cardLayout) && !own && toggleRow('Take the colors from the top photo', settings.lookColors === 'photo', () => setCard({ lookColors: settings.lookColors === 'photo' ? 'own' : 'photo' })));
  }

  function fontChips() {
    for (const id of Object.keys(CARD_FONTS)) loadCardFont(id);
    return h('div', { className: 'fonts', role: 'group', 'aria-label': 'Lettering' }, SETTING_OPTIONS.cardFont.map(([id, label]) => {
      const f = CARD_FONTS[id];
      const style = f ? { 'font-family': f.family === 'system-ui' ? FONT_STACK : `"${f.family}", ${FONT_STACK}`, 'font-weight': f.weight || 400, 'font-style': f.style || 'normal', 'font-size': `${Math.round(19 * f.k)}px` } : {};
      return pressable(h('span', { text: label, style }), settings.cardFont === id, () => { view.spot = null; setCard({ cardFont: id }); }, { title: label });
    }));
  }

  const patternChips = () => {
    const pal = nowColors();
    const top = allPictures().find((p) => p.to);
    return chips('cardPattern', 'Pattern', (id) => {
      if (id === 'photo' && top) return h('img', { alt: '', src: thumbOf(top.id), style: { filter: 'blur(4px)' } });
      return chipCanvas(270, 270, (ctx) => {
        drawBack(ctx, 270, 270, pal, { cardBack2: settings.cardBack2, cardPattern: id, cardPatternPower: 160 }, null);
        if (id !== 'own') return;
        ctx.fillStyle = pal.ink;
        ctx.font = `600 62px ${FONT_STACK}`;
        ctx.textAlign = 'center';
        ctx.fillText('Usual', 135, 155);
      });
    });
  };

  const filterChips = () => {
    const top = allPictures().find((p) => p.to);
    return chips('cardFilter', 'Color of the photos', (id) => h('span', { className: 'tinted' },
      h('img', { alt: '', src: top ? thumbOf(top.id) : null, style: { filter: CARD_FILTERS[id] ? CARD_FILTERS[id].css : 'none' } }),
      CARD_FILTERS[id] && CARD_FILTERS[id].wash && h('i', { style: { background: CARD_FILTERS[id].wash[0] === 'mark' ? nowColors().accent : CARD_FILTERS[id].wash[0], 'mix-blend-mode': CARD_FILTERS[id].wash[1], opacity: CARD_FILTERS[id].wash[2] } })));
  };

  const cutChips = () => chips('cardCut', 'Shape of the photos', (id) => chipCanvas(100, 100, (ctx) => {
    ctx.fillStyle = '#d9d9d9';
    cutPath(ctx, id, { x: 20, y: 12, w: 60, h: 76 });
    ctx.fill();
  }));

  const onCard = (draw) => {
    const pal = nowColors();
    return (id) => chipCanvas(540, 540, (ctx) => {
      ctx.fillStyle = pal.bg;
      ctx.fillRect(0, 0, 540, 540);
      draw(ctx, id, pal);
    });
  };
  const frameChips = () => chips('cardFrame', 'Frame around the card', onCard((ctx, id, pal) => { ctx.scale(2, 2); drawFrame(ctx, id, 270, 270, pal.accent); }), { patch: (id) => ({ cardFrame: id, cardAccentFrame: 'none' }) });
  const finishChips = () => chips('cardFinish', 'Finish', (id) => chipCanvas(270, 270, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 270, 270);
    g.addColorStop(0, '#7d6b8f');
    g.addColorStop(1, '#c98f7a');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 270, 270);
    drawFinish(ctx, id, 270, 270);
  }));
  const scoreChips = () => chips('cardScoreStyle', 'Score as', onCard((ctx, id, pal) => {
    ctx.fillStyle = mixHex(pal.bg, pal.ink, 0.3);
    ctx.fillRect(0, 0, 540, 540);
    if (id === 'own') {
      ctx.fillStyle = pal.ink;
      ctx.font = `600 124px ${FONT_STACK}`;
      ctx.textAlign = 'center';
      ctx.fillText('Usual', 270, 310);
    } else drawScoreMark(ctx, id, '9.0', 270, 270, 400, pal.accent);
  }));

  // =========================================================================
  // App only: editing right on the card. Everything on it can be clicked, dragged and changed.
  // `view.spot` is what is picked now, one of:
  //   { kind: 'picture', place, i }  one picture of a member. Dragging moves it inside its frame.
  //   { kind: 'tile', place }        a member's whole box, while moving freely
  //   { kind: 'part', key }          a text the look draws
  //   { kind: 'extra', id }          a text or picture added by hand
  //   { kind: 'add' }                choosing a picture to add
  // =========================================================================
  const isTierList = () => settings.cardLayout === 'tierlist';
  const isFree = () => Boolean(view.free) && !isTierList();
  const picked = (kind) => Boolean(view.spot && view.spot.kind === kind);

  function editCard(label, change, once) {
    edit(label, (s) => change(s.cardEdits, s), once);
  }

  // This card's own places, made when they are first needed
  function placesOf(edits, group) {
    const id = cardKeyOf(settings);
    if (!edits[group][id]) edits[group][id] = {};
    return edits[group][id];
  }

  function patchPlace(edits, group, id, patch) {
    const all = placesOf(edits, group);
    all[id] = { ...all[id], ...patch };
  }

  const extraById = (id, edits = session.cardEdits) => edits.extras.find((x) => x.id === id);
  const partEdit = (key) => (session.cardEdits.parts[cardKeyOf(settings)] || {})[key] || {};
  const isSame = (a, b) => Boolean(a && b) && sameValue(a, b);

  function pickSpot(spot, { type = false } = {}) {
    view.spot = isSame(view.spot, spot) ? null : spot;
    view.typeNow = type && Boolean(view.spot);
    renderActiveTab();
  }

  function dropPick() {
    view.spot = null;
    renderActiveTab();
  }

  const PART_NAMES = { title: 'Title', details: 'Details', group: 'Group', show: 'Show', date: 'Date', era: 'Badge', average: 'Average', mvp: 'Best member', top3: 'Top 3 line', credit: 'Bottom line', line0: 'Details', line1: 'Details' };

  function partName(key) {
    const [what, id] = key.split(':');
    return id ? `${placeName(id)}'s ${what}` : PART_NAMES[what] || 'Text';
  }

  // --- Dragging ---
  // Tells a drag from a click. `begin` returns { move, end } for the drag, or nothing for no drag.
  function draggable(node, { begin, tap }) {
    node.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      e.preventDefault();
      e.stopPropagation();
      closeMenu();
      const typing = shadow.activeElement;
      if (typing && typing !== node) typing.blur();
      node.setPointerCapture(e.pointerId);
      const start = { x: e.clientX, y: e.clientY };
      let drag = null;
      const move = (ev) => {
        const dx = ev.clientX - start.x;
        const dy = ev.clientY - start.y;
        if (!drag) {
          if (Math.hypot(dx, dy) < 4) return;
          drag = begin(e);
          if (!drag) return;
          dragging = true;
          if (screenEl.querySelector('.pop')) screenEl.querySelector('.pop').hidden = true;
        }
        drag.move(dx, dy, ev);
      };
      const stop = (ev) => {
        node.removeEventListener('pointermove', move);
        node.removeEventListener('pointerup', stop);
        node.removeEventListener('pointercancel', stop);
        if (!drag) {
          if (ev.type === 'pointerup' && tap) tap(ev);
          return;
        }
        dragging = false;
        if (drag.end) drag.end(ev);
        renderActiveTab();
      };
      node.addEventListener('pointermove', move);
      node.addEventListener('pointerup', stop);
      node.addEventListener('pointercancel', stop);
    });
    node.addEventListener('click', (e) => { if (e.detail === 0 && tap) tap(e); }); // From the keyboard
    return node;
  }

  const sheetEl = () => screenEl.querySelector('.sheet');
  let dragCount = 0; // Every drag is one step for Undo

  function setBox(node, box) {
    node.style.left = `${box.x * 100}%`;
    node.style.top = `${box.y * 100}%`;
    node.style.width = `${box.w * 100}%`;
    node.style.height = `${box.h * 100}%`;
    node.style.rotate = box.turn ? `${box.turn}deg` : '';
  }

  // Edges and middles to line up with: the card's, and those of everything else on it
  function snapLines(except) {
    const lines = { x: [0, 0.5, 1], y: [0, 0.5, 1] };
    const { tiles, parts, extras } = previewCanvas;
    for (const b of [...tiles, ...parts, ...extras]) {
      if (b === except || Math.abs(b.turn) > 0.5) continue;
      lines.x.push(b.x, b.x + b.w / 2, b.x + b.w);
      lines.y.push(b.y, b.y + b.h / 2, b.y + b.h);
    }
    return lines;
  }

  function showGuides(met) {
    const sheet = sheetEl();
    if (!sheet) return;
    for (const axis of ['x', 'y']) {
      let line = sheet.querySelector(`.guide.is-${axis}`);
      if (!line) {
        line = h('i', { className: `guide is-${axis}` });
        sheet.append(line);
      }
      line.hidden = !met || met[axis] === null;
      if (!line.hidden) line.style[axis === 'x' ? 'left' : 'top'] = `${met[axis] * 100}%`;
    }
  }

  // Changes the place, size or turn of a tile, a text or something added. `box` is its new place.
  function putBox(spot, before, box, once) {
    const own = { x: box.x, y: box.y, w: box.w, h: box.h };
    if (spot.kind === 'tile') {
      editCard(`moving ${placeName(spot.place)}`, (e) => {
        // A box moved for the first time comes to the front, so it never slips behind another one
        const all = placesOf(e, 'tiles');
        const z = all[spot.place] ? all[spot.place].z || 0 : Math.max(0, ...Object.values(all).map((t) => t.z || 0)) + 1;
        patchPlace(e, 'tiles', spot.place, { ...own, turn: box.turn, z });
      }, once);
    } else if (spot.kind === 'part') {
      const was = before.edit;
      editCard(`moving a text`, (e) => patchPlace(e, 'parts', spot.key, {
        x: (was.x || 0) + box.x + box.w / 2 - before.x - before.w / 2,
        y: (was.y || 0) + box.y + box.h / 2 - before.y - before.h / 2,
        size: clamp((was.size || 1) * (box.w / before.w), 0.2, 8),
        turn: (was.turn || 0) + box.turn - before.turn,
      }), once);
    } else {
      editCard('moving something you added', (e) => {
        const x = extraById(spot.id, e);
        const was = before.edit;
        Object.assign(x, { x: box.x + box.w / 2, y: box.y + box.h / 2, turn: box.turn });
        if (x.picture) Object.assign(x, { w: was.w * (box.w / before.w), h: was.h * (box.h / before.h) });
        else x.size = clamp(was.size * (box.w / before.w), 0.012, 0.6);
      }, once);
    }
  }

  // The box of what is picked, as it is on the card now
  function pickedBox(spot = view.spot) {
    if (!spot || !previewCanvas) return null;
    const { tiles, parts, extras } = previewCanvas;
    if (spot.kind === 'tile') return tiles.find((t) => t.place === spot.place) || null;
    if (spot.kind === 'part') return parts.find((p) => p.key === spot.key) || null;
    if (spot.kind === 'extra') return extras.find((x) => x.id === spot.id) || null;
    return null;
  }

  function remember(spot, box) {
    const own = spot.kind === 'part' ? partEdit(spot.key) : spot.kind === 'extra' ? extraById(spot.id) : {};
    return { ...box, edit: { ...own } };
  }

  function startMove(spot, item) {
    const sheet = sheetEl().getBoundingClientRect();
    const before = remember(spot, item);
    const lines = snapLines(item);
    const once = `drag:${++dragCount}`;
    return {
      move(dx, dy, ev) {
        let x = before.x + dx / sheet.width;
        let y = before.y + dy / sheet.height;
        if (ev.shiftKey) {
          if (Math.abs(dx) > Math.abs(dy)) y = before.y;
          else x = before.x;
        }
        const met = ev.altKey ? { dx: 0, dy: 0, x: null, y: null } : snapBox({ ...before, x, y }, lines, { x: 6 / sheet.width, y: 6 / sheet.height });
        const box = { ...before, x: x + met.dx, y: y + met.dy };
        showGuides(met);
        putBox(spot, before, box, once);
        followBox(spot, box);
        refreshPreview(true);
      },
    };
  }

  // Moves the outline and handles along during a drag
  function followBox(spot, box) {
    const sheet = sheetEl();
    if (!sheet) return;
    for (const node of sheet.querySelectorAll('[data-spot]')) if (node.dataset.spot === stableText(spot)) setBox(node, box);
  }

  const turned = (x, y, degrees) => {
    const a = (degrees * Math.PI) / 180;
    return { x: x * Math.cos(a) - y * Math.sin(a), y: x * Math.sin(a) + y * Math.cos(a) };
  };

  function startResize(spot, side, down) {
    const sheet = sheetEl().getBoundingClientRect();
    const item = pickedBox(spot);
    if (!item) return null;
    const before = remember(spot, item);
    const lines = snapLines(item);
    const once = `drag:${++dragCount}`;
    const middle = { x: sheet.left + (item.x + item.w / 2) * sheet.width, y: sheet.top + (item.y + item.h / 2) * sheet.height };
    const px = { x: item.x * sheet.width, y: item.y * sheet.height, w: item.w * sheet.width, h: item.h * sheet.height };
    const isText = spot.kind === 'part' || (spot.kind === 'extra' && !extraById(spot.id).picture);
    const far = Math.max(4, Math.hypot(down.clientX - middle.x, down.clientY - middle.y));
    return {
      move(dx, dy, ev) {
        let box;
        if (side === 'turn') {
          let turn = (Math.atan2(ev.clientY - middle.y, ev.clientX - middle.x) * 180) / Math.PI + 90;
          turn = ((turn + 540) % 360) - 180;
          if (ev.shiftKey) turn = Math.round(turn / 15) * 15;
          else if (Math.abs(turn) < 2.5) turn = 0;
          box = { ...before, turn: Math.round(turn * 10) / 10 };
        } else if (isText) {
          // Text keeps its shape and grows from the middle
          const k = Math.max(0.1, Math.hypot(ev.clientX - middle.x, ev.clientY - middle.y) / far);
          box = { ...before, x: before.x + (before.w * (1 - k)) / 2, y: before.y + (before.h * (1 - k)) / 2, w: before.w * k, h: before.h * k };
        } else {
          const by = turned(dx, dy, -item.turn);
          if (!item.turn && !ev.altKey) {
            const corner = { x: (side.includes('w') ? px.x : px.x + px.w) + by.x, y: (side.includes('n') ? px.y : px.y + px.h) + by.y, w: 0, h: 0 };
            const met = snapBox(corner, { x: lines.x.map((v) => v * sheet.width), y: lines.y.map((v) => v * sheet.height) }, { x: 6, y: 6 });
            const across = /[ew]/.test(side);
            const down2 = /[ns]/.test(side);
            if (across) by.x += met.dx;
            if (down2) by.y += met.dy;
            showGuides({ x: across && met.x !== null ? met.x / sheet.width : null, y: down2 && met.y !== null ? met.y / sheet.height : null });
          }
          const r = resizeBox(px, side, by.x, by.y, { keep: ev.shiftKey, min: 20 });
          // A turned box keeps its other side where it was
          const shift = turned(r.x + r.w / 2 - px.x - px.w / 2, r.y + r.h / 2 - px.y - px.h / 2, item.turn);
          const cx = px.x + px.w / 2 + shift.x;
          const cy = px.y + px.h / 2 + shift.y;
          box = { ...before, x: (cx - r.w / 2) / sheet.width, y: (cy - r.h / 2) / sheet.height, w: r.w / sheet.width, h: r.h / sheet.height };
        }
        putBox(spot, before, box, once);
        followBox(spot, box);
        refreshPreview(true);
      },
    };
  }

  // --- Trading places: drag a picture onto another one ---
  function startTrade(from) {
    const thumb = h('div', { className: 'ghost' }, h('img', { alt: '', src: thumbOf(from.id) }));
    drawer.append(thumb);
    let over = null;
    let row = null;
    const clear = () => {
      for (const n of screenEl.querySelectorAll('.spot.over, .tier-row.over')) n.classList.remove('over');
    };
    return {
      move(dx, dy, ev) {
        thumb.style.translate = `${ev.clientX}px ${ev.clientY}px`;
        const hit = shadow.elementFromPoint(ev.clientX, ev.clientY);
        const node = hit && hit.closest && hit.closest('.spot');
        clear();
        over = null;
        row = null;
        if (node && !(node.dataset.place === from.place && Number(node.dataset.i) === from.i)) {
          over = { place: node.dataset.place, i: Number(node.dataset.i) };
        }
        const sheet = sheetEl().getBoundingClientRect();
        const y = (ev.clientY - sheet.top) / sheet.height;
        if (isTierList() && ev.clientX >= sheet.left && ev.clientX <= sheet.right) {
          const at = previewCanvas.rows.findIndex((r) => y >= r.y && y <= r.y + r.h);
          const mine = scoreToTier(session.members[from.place].score) || 'unrated';
          if (at >= 0 && previewCanvas.rows[at].tier !== mine) {
            row = previewCanvas.rows[at];
            over = null;
            screenEl.querySelectorAll('.tier-row')[at].classList.add('over');
          }
        }
        if (over && canTrade(from, over)) node.classList.add('over');
        else over = null;
      },
      end() {
        clear();
        thumb.remove();
        if (row) moveToTier(from.place, row.tier);
        else if (over) trade(from, over);
      },
    };
  }

  const canTrade = (a, b) => a.place === b.place || (a.place !== GROUP_PILE && b.place !== GROUP_PILE);

  function trade(a, b) {
    if (a.place === b.place) {
      const shown = picturesOnCard(a.place);
      edit(`order of ${placeName(a.place)}'s pictures`, (s) => swapCardPicture(s, a.place, shown, b.i, shown[a.i], pictureContext));
      return;
    }
    const wasByScore = RANKED_LAYOUTS.includes(settings.cardLayout) && !session.cardEdits.order.length;
    editCard(`${placeName(a.place)} and ${placeName(b.place)} trading places`, (e, s) => {
      e.order = tradePlaces([...new Set([...cardPeople(), ...s.order])], a.place, b.place);
      // Boxes placed by hand trade too, so the members really do change places
      const own = e.tiles[cardKeyOf(settings)];
      if (own && (own[a.place] || own[b.place])) [own[a.place], own[b.place]] = [own[b.place], own[a.place]];
      if (own) for (const id of [a.place, b.place]) if (!own[id]) delete own[id];
    });
    showDrawerToast(wasByScore ? 'This card now uses your order instead of the scores' : `${placeName(a.place)} and ${placeName(b.place)} traded places`, 'info');
  }

  function moveToTier(id, tier) {
    const score = tier === 'unrated' ? null : tierToDefaultScore(tier);
    edit(`${placeName(id)}'s score`, (s) => { s.members[id].score = score; });
    showDrawerToast(score === null ? `${placeName(id)} has no score now` : `${placeName(id)} is now ${tier}, ${score.toFixed(1)}`, 'info');
  }

  // --- What lies over the card ---
  function spotNode(spot, className, item, label) {
    const node = h('button', { className: `${className} ${isSame(view.spot, spot) ? 'sel' : ''}`, 'aria-label': label, data: { spot: stableText(spot) } });
    setBox(node, item);
    return node;
  }

  function pictureNode(item) {
    const spot = { kind: 'picture', place: item.place, i: item.i };
    const on = isSame(view.spot, spot);
    const node = spotNode(spot, 'spot', item, `${placeName(item.place)}, picture ${item.i + 1}. Click to change it, drag to trade places`);
    Object.assign(node.dataset, { place: item.place, i: item.i });
    node.title = on ? 'Drag to move the picture in its frame, scroll to zoom' : '';
    draggable(node, { tap: () => pickSpot(spot), begin: () => (on ? startPan(item) : startTrade(item)) });
    node.addEventListener('wheel', (e) => {
      e.preventDefault();
      zoomPicture(item.id, e.deltaY < 0 ? 1.08 : 1 / 1.08);
    }, { passive: false });
    node.addEventListener('contextmenu', (e) => openMenu(e, placeName(item.place), pictureMenu(item)));
    return node;
  }

  // Moves a picture inside its frame, exactly along with the pointer
  function startPan(item) {
    const sheet = sheetEl().getBoundingClientRect();
    const crop = normalizeCrop(pictureCrop(session, item.id, allPictures()));
    const fix = normalizeFix(session.cardEdits.fix[item.id]);
    const sr = sourceRect(16, 9, item.shape, crop);
    const cx = sr.sx / 16 + sr.sw / 32;
    const cy = sr.sy / 9 + sr.sh / 18;
    const w = item.w * sheet.width;
    const hh = item.h * sheet.height;
    const k = coverTurn(fix.turn, w, hh);
    const once = `drag:${++dragCount}`;
    return {
      move(dx, dy) {
        const by = turned(dx, dy, -(item.turn + fix.turn));
        const fx = clamp(cx - ((fix.flip ? -by.x : by.x) / w / k) * (sr.sw / 16), 0, 1);
        const fy = clamp(cy - (by.y / hh / k) * (sr.sh / 9), 0, 1);
        edit(`moving a picture of ${placeName(item.place)}`, (s) => setPictureCrop(s, item.id, { ...crop, fx, fy }), once);
        refreshPreview(true);
      },
    };
  }

  function movableNode(spot, className, item, label, menu) {
    const node = spotNode(spot, className, item, label);
    const isText = spot.kind === 'part' || (spot.kind === 'extra' && !extraById(spot.id).picture);
    draggable(node, { tap: () => pickSpot(spot, { type: isText }), begin: () => startMove(spot, item) });
    node.addEventListener('contextmenu', (e) => openMenu(e, label, menu));
    return node;
  }

  function tileNode(item) {
    const spot = { kind: 'tile', place: item.place };
    const node = spotNode(spot, 'tile-box', item, placeName(item.place));
    draggable(node, {
      begin: () => startMove(spot, item),
      tap: (e) => {
        // The first click redraws the outlines, so the browser's own double click never comes
        const again = lastTap.place === item.place && e.timeStamp - lastTap.at < 400;
        lastTap = { place: again ? '' : item.place, at: e.timeStamp };
        if (again) pickPictureAt(e, item.place);
        else pickSpot(spot);
      },
    });
    node.addEventListener('contextmenu', (e) => openMenu(e, placeName(item.place), tileMenu(item.place)));
    return node;
  }

  let lastTap = { place: '', at: 0 };

  function pickPictureAt(e, place) {
    const sheet = sheetEl().getBoundingClientRect();
    const x = (e.clientX - sheet.left) / sheet.width;
    const y = (e.clientY - sheet.top) / sheet.height;
    const own = previewCanvas.spots.filter((s) => s.place === place);
    const hit = own.find((s) => x >= s.x && x <= s.x + s.w && y >= s.y && y <= s.y + s.h) || own[0];
    if (!hit) return;
    view.spot = { kind: 'picture', place, i: hit.i };
    renderActiveTab();
  }

  function handleNodes(spot, item) {
    const isText = spot.kind === 'part' || (spot.kind === 'extra' && !extraById(spot.id).picture);
    const frame = h('div', { className: 'handles', data: { spot: stableText(spot) } }, ['turn', 'nw', 'ne', 'sw', 'se', ...(isText ? [] : ['n', 's', 'w', 'e'])].map((side) => {
      const grip = h('button', { className: `grip is-${side}`, tabindex: '-1', 'aria-label': side === 'turn' ? 'Turn' : 'Change the size' });
      return draggable(grip, { begin: (e) => startResize(spot, side, e) });
    }));
    setBox(frame, item);
    return frame;
  }

  // The outlines for everything on the card, in the order they lie on it
  function cardOverlay(canvas) {
    const free = isFree();
    const nodes = [];
    if (isTierList()) nodes.push(...canvas.rows.map((r) => h('i', { className: 'tier-row', style: { top: `${r.y * 100}%`, height: `${r.h * 100}%` } })));
    if (free) nodes.push(...canvas.tiles.map(tileNode));
    nodes.push(...canvas.spots.filter((s) => !free || isSame(view.spot, { kind: 'picture', place: s.place, i: s.i })).map(pictureNode));
    nodes.push(...canvas.parts.map((p) => movableNode({ kind: 'part', key: p.key }, 'part-box', p, partName(p.key), partMenu(p.key))));
    nodes.push(...canvas.extras.map((x) => movableNode({ kind: 'extra', id: x.id }, 'part-box', x, extraById(x.id) && extraById(x.id).picture ? 'Added picture' : 'Added text', extraMenu(x.id))));
    const item = pickedBox();
    if (item) nodes.push(handleNodes(view.spot, item));
    return nodes;
  }

  // --- Actions ---
  function setFree(on) {
    if (on && isTierList()) {
      showDrawerToast('The tier list keeps its rows. Drag a member to another row to change the tier.', 'info');
      return;
    }
    view.free = on;
    view.spot = null;
    renderActiveTab();
  }

  function addText() {
    const id = genId('x');
    editCard('new text', (e) => e.extras.push({ id, text: 'Your text', x: 0.5, y: 0.5, size: 0.07, font: 'bold', color: '#ffffff', back: true, turn: 0 }));
    view.spot = { kind: 'extra', id };
    view.typeNow = true;
    renderActiveTab();
  }

  function addPicture(pictureId) {
    const id = genId('x');
    const { width, height } = previewCanvas || { width: 4, height: 5 };
    editCard('new picture', (e) => e.extras.push({ id, picture: pictureId, x: 0.5, y: 0.5, w: 0.3, h: 0.3 * (width / height) * 1.25, back: true, turn: 0 }));
    view.spot = { kind: 'extra', id };
    renderActiveTab();
  }

  function dropExtra(id) {
    editCard('removing something you added', (e) => { e.extras = e.extras.filter((x) => x.id !== id); });
    dropPick();
  }

  function copyExtra(id) {
    const next = genId('x');
    editCard('copy', (e) => { const x = extraById(id, e); e.extras.push({ ...x, id: next, x: Math.min(1, x.x + 0.03), y: Math.min(1, x.y + 0.03) }); });
    view.spot = { kind: 'extra', id: next };
    renderActiveTab();
  }

  function hidePart(key) {
    editCard(`hiding ${partName(key)}`, (e) => patchPlace(e, 'parts', key, { hide: true }));
    dropPick();
  }

  function hideMember(id, hide = true) {
    if (hide && cardPeople().length < 2) {
      showDrawerToast('A card needs at least one member', 'info');
      return;
    }
    editCard(`${hide ? 'hiding' : 'showing'} ${placeName(id)}`, (e) => { e.people[id] = { ...e.people[id], hide }; });
    dropPick();
  }

  function setPerson(id, patch) {
    editCard(`${placeName(id)}'s pictures`, (e) => { e.people[id] = { ...e.people[id], ...patch }; });
    renderActiveTab();
  }

  // Takes one picture off the card. The member shows one less from then on.
  function dropPicture(place, i) {
    const shown = picturesOnCard(place);
    if (place === GROUP_PILE) {
      view.spot = null;
      setCard({ cardGroup: false });
      return;
    }
    if (shown.length < 2) {
      hideMember(place);
      return;
    }
    const left = shown.filter((_, n) => n !== i);
    editCard(`taking a picture of ${placeName(place)} off`, (e, s) => {
      // The spot goes last, and then there is one less
      const list = [...left, shown[i]];
      const own = new Set(ownPictures(place).map((p) => p.id));
      s.stars = [...s.stars.filter((id) => !own.has(id)), ...list.slice(0, -1)];
      settleMain(s, place, pictureList(s, pictureTime), isBlurryPicture);
      e.people[place] = { ...e.people[place], count: left.length };
    });
    dropPick();
  }

  // 1 brings something to the front, -1 sends it to the back
  function restack(spot, by) {
    editCard(by > 0 ? 'bringing to the front' : 'sending to the back', (e) => {
      if (spot.kind === 'extra') {
        const x = extraById(spot.id, e);
        const rest = e.extras.filter((o) => o !== x);
        e.extras = by > 0 ? [...rest, x] : [x, ...rest];
        return;
      }
      const own = placesOf(e, 'tiles');
      const all = Object.values(own).map((t) => t.z || 0);
      const item = previewCanvas.tiles.find((t) => t.place === spot.place);
      if (!own[spot.place] && item) own[spot.place] = { x: item.x, y: item.y, w: item.w, h: item.h, turn: item.turn };
      own[spot.place].z = by > 0 ? Math.max(0, ...all) + 1 : Math.min(0, ...all) - 1;
    });
    renderActiveTab();
  }

  function setFix(id, patch, once) {
    editCard('look of a picture', (e) => {
      const next = normalizeFix({ ...e.fix[id], ...patch });
      if (sameValue(next, NO_FIX)) delete e.fix[id];
      else e.fix[id] = next;
    }, once);
  }

  function cardChanged() {
    const e = session.cardEdits;
    return e.order.length > 0 || e.extras.length > 0 || CARD_EDIT_PARTS.some((k) => Object.values(e[k]).some((v) => typeof v !== 'object' || Object.keys(v).length > 0));
  }

  function resetCard() {
    edit('starting the card over', (s) => { delete s.cardEdits; tidyCardEdits(s); });
    dropPick();
    showDrawerToast('The card is back to how the app made it. Undo (Z) brings your changes back.', 'info');
  }

  // --- Right click ---
  function pictureMenu({ place, i, id }) {
    const isMember = place !== GROUP_PILE;
    return [
      ['Change this picture', () => { view.spot = { kind: 'picture', place, i }; renderActiveTab(); }],
      isMember && i > 0 && ['Make it the main picture', () => { trade({ place, i }, { place, i: 0 }); renderActiveTab(); }],
      ['Mirror', () => { setFix(id, { flip: !normalizeFix(session.cardEdits.fix[id]).flip }); renderActiveTab(); }],
      ['Take it off the card', () => dropPicture(place, i), 'Del'],
      isMember && [`Hide ${placeName(place)}`, () => hideMember(place)],
      ['Wrong member? Show it in Sort', () => { view.at = id; view.spot = null; view.done = false; activeTab = 'sort'; renderActiveTab(); }],
    ];
  }

  function tileMenu(place) {
    const spot = { kind: 'tile', place };
    const pick = (run) => () => { view.spot = spot; run(); };
    return [
      ['Bring to the front', pick(() => restack(spot, 1)), ']'],
      ['Send to the back', pick(() => restack(spot, -1)), '['],
      ['Back to its usual place', () => { editCard('usual place', (e) => { delete placesOf(e, 'tiles')[place]; }); renderActiveTab(); }],
      place !== GROUP_PILE && [`Hide ${placeName(place)}`, () => hideMember(place)],
    ];
  }

  function partMenu(key) {
    return [
      ['Change', () => { view.spot = { kind: 'part', key }; view.typeNow = true; renderActiveTab(); }],
      ['Back to its usual place', () => { editCard('usual place', (e) => { delete placesOf(e, 'parts')[key]; }); renderActiveTab(); }],
      ['Hide', () => hidePart(key), 'Del'],
    ];
  }

  function extraMenu(id) {
    const spot = { kind: 'extra', id };
    return [
      ['Copy', () => copyExtra(id)],
      ['Bring to the front', () => restack(spot, 1), ']'],
      ['Send to the back', () => restack(spot, -1), '['],
      ['Delete', () => dropExtra(id), 'Del'],
    ];
  }

  // --- Keys for what is picked ---
  function pickedKey(event, code) {
    const { spot } = view;
    const item = pickedBox();
    if (code === 'Delete' || code === 'Backspace') {
      if (spot.kind === 'picture') return () => dropPicture(spot.place, spot.i);
      if (spot.kind === 'tile') return () => (spot.place === GROUP_PILE ? dropPicture(GROUP_PILE, 0) : hideMember(spot.place));
      if (spot.kind === 'part') return () => hidePart(spot.key);
      if (spot.kind === 'extra') return () => dropExtra(spot.id);
    }
    const bigger = { Equal: 1.06, NumpadAdd: 1.06, Minus: 1 / 1.06, NumpadSubtract: 1 / 1.06 }[code];
    if (bigger && spot.kind === 'picture') return () => zoomPicture(picturesOnCard(spot.place)[spot.i], bigger);
    if (!item) return null;
    const put = (box) => () => {
      putBox(spot, remember(spot, item), { ...item, ...box }, `keys:${stableText(spot)}`);
      renderActiveTab();
    };
    if (bigger) return put({ x: item.x + (item.w * (1 - bigger)) / 2, y: item.y + (item.h * (1 - bigger)) / 2, w: item.w * bigger, h: item.h * bigger });
    if ((code === 'BracketLeft' || code === 'BracketRight') && spot.kind !== 'part') return () => restack(spot, code === 'BracketRight' ? 1 : -1);
    const way = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[code];
    if (!way) return null;
    const far = event.shiftKey ? 10 : 1;
    return put({ x: item.x + (way[0] * far) / previewCanvas.width, y: item.y + (way[1] * far) / previewCanvas.height });
  }

  // --- Controls ---
  function slider(label, value, [min, max, step], onInput, { show = (v) => v, reset = null } = {}) {
    const out = h('output', { text: show(value) });
    const input = h('input', { type: 'range', min, max, step, 'aria-label': label });
    input.value = value;
    input.addEventListener('input', () => {
      out.textContent = show(Number(input.value));
      onInput(Number(input.value));
      refreshPreview(true);
    });
    input.addEventListener('change', () => renderActiveTab());
    if (reset !== null) input.addEventListener('dblclick', () => { onInput(reset); renderActiveTab(); });
    return h('label', { className: 'slide', title: reset !== null ? 'Double click to reset' : null }, h('span', { text: label }), input, out);
  }

  function colorField(label, value, fallback, onPick, once) {
    const input = h('input', { type: 'color', 'aria-label': label });
    input.value = normalizeHexColor(value, normalizeHexColor(fallback, '#ffffff'));
    input.addEventListener('input', () => { onPick(input.value, once); refreshPreview(true); });
    input.addEventListener('change', () => renderActiveTab());
    return h('div', { className: 'row colr' }, h('label', { className: 'row' }, input, label), value && h('button', { className: 'flat push', text: 'Reset', on: { click: () => { onPick(''); renderActiveTab(); } } }));
  }

  const percent = (v) => `${Math.round(v * 100)}%`;

  function panelHead(title) {
    return h('div', { className: 'row' }, h('h2', { text: title }), h('button', { className: 'push', text: 'Done', on: { click: dropPick } }));
  }

  // How one member differs from the others
  function memberControls(id) {
    if (!session.members[id]) return null;
    const own = session.cardEdits.people[id] || {};
    const { count, arrange } = howFor(withEdits(settings), id);
    const max = Math.min(MAX_CARD_PICTURES, ownPictures(id).length);
    const isOwn = own.count || own.arrange;
    return h('div', {},
      h('div', { className: 'row' }, h('h3', { text: `Only ${placeName(id)}` }), isOwn && h('button', { className: 'flat push', text: 'Same as the others', on: { click: () => setPerson(id, { count: 0, arrange: '' }) } })),
      h('div', { className: 'seg', role: 'group', 'aria-label': 'Pictures' }, [1, 2, 3, 4, 5].map((n) => pressable(String(n), Math.min(count, Math.max(1, max)) === n, () => setPerson(id, { count: n, arrange: n > 1 && arrange === 'one' ? 'side' : own.arrange || '' }), { disabled: n > max }))),
      count > 1 && h('div', { className: 'seg' }, SETTING_OPTIONS.cardArrange.filter(([x]) => x !== 'one').map(([x, label]) => pressable(label, arrange === x, () => setPerson(id, { arrange: x })))),
      h('button', { className: 'flat wide', text: `Hide ${placeName(id)} on this card`, on: { click: () => hideMember(id) } }));
  }

  function fixControls(id) {
    const f = normalizeFix(session.cardEdits.fix[id]);
    const set = (key) => (v) => setFix(id, { [key]: v }, `fix:${key}:${id}`);
    const colored = f.light !== 1 || f.contrast !== 1 || f.color !== 1;
    return [
      slider('Turn', f.turn, [-20, 20, 0.5], set('turn'), { show: (v) => `${v}°`, reset: 0 }),
      slider('Light', f.light, [0.5, 1.6, 0.01], set('light'), { show: percent, reset: 1 }),
      slider('Contrast', f.contrast, [0.5, 1.6, 0.01], set('contrast'), { show: percent, reset: 1 }),
      slider('Color', f.color, [0, 2, 0.01], set('color'), { show: percent, reset: 1 }),
      h('div', { className: 'row' },
        pressable('Mirror', f.flip, () => { setFix(id, { flip: !f.flip }); renderActiveTab(); }),
        colored && h('button', { text: 'Same light on all', title: 'Use this light, contrast and color for every picture on the card', on: { click: () => sameLight(f) } })),
    ];
  }

  function sameLight({ light, contrast, color }) {
    const ids = [...new Set(previewCanvas.spots.map((s) => s.id))];
    editCard('light on every picture', (e) => {
      for (const id of ids) e.fix[id] = normalizeFix({ ...e.fix[id], light, contrast, color });
    });
    renderActiveTab();
  }

  function pictureGrid(list, { isOn = () => 0, isNow = () => false, onPick, place }) {
    return h('div', { className: 'swap', 'data-scroll': `swap-${place}` }, list.map((p) => {
      const at = isOn(p.id);
      const b = h('button', { className: `${at ? 'on' : ''} ${isNow(p.id) ? 'cur' : ''}`, 'aria-label': at ? `Picture ${at} on the card. Trade places` : 'Use this picture' },
        h('img', { alt: '', draggable: 'false', src: thumbOf(p.id), style: cropStyle(pictureCrop(session, p.id, list), 4 / 3) }), at > 0 && h('i', { text: at }));
      return draggable(b, {
        tap: () => onPick(p.id),
        begin: () => (place in session.members || place === GROUP_PILE ? startReplace(p.id, place) : null),
      });
    }));
  }

  // Drags a picture from the list onto one of its member's spots
  function startReplace(id, place) {
    const thumb = h('div', { className: 'ghost' }, h('img', { alt: '', src: thumbOf(id) }));
    drawer.append(thumb);
    let to = null;
    const clear = () => { for (const n of screenEl.querySelectorAll('.spot.over')) n.classList.remove('over'); };
    return {
      move(dx, dy, ev) {
        thumb.style.translate = `${ev.clientX}px ${ev.clientY}px`;
        const hit = shadow.elementFromPoint(ev.clientX, ev.clientY);
        const node = hit && hit.closest && hit.closest('.spot');
        clear();
        to = node && node.dataset.place === place ? Number(node.dataset.i) : null;
        if (to !== null) node.classList.add('over');
      },
      end() {
        clear();
        thumb.remove();
        if (to === null) return;
        view.spot = { kind: 'picture', place, i: to };
        useOnCard(id);
      },
    };
  }

  // The panel beside the card for what is picked
  function spotPanel() {
    const { spot } = view;
    if (spot.kind === 'picture') return picturePanel(spot);
    if (spot.kind === 'tile') {
      if (spot.place !== GROUP_PILE && !cardPeople().includes(spot.place)) return null;
      return h('div', { className: 'picked' },
        panelHead(placeName(spot.place)),
        h('p', { className: 'sub', text: 'Drag to move, pull a corner to resize, turn with the round handle. Double click to change a picture.' }),
        h('div', { className: 'row' },
          h('button', { text: 'To the front', on: { click: () => restack(spot, 1) } }),
          h('button', { text: 'To the back', on: { click: () => restack(spot, -1) } })),
        memberControls(spot.place));
    }
    if (spot.kind === 'add') {
      return h('div', { className: 'picked' }, panelHead('Add a picture'), h('p', { className: 'sub', text: 'It goes on top of the card. You can move, resize and turn it.' }),
        pictureGrid(allPictures().filter((p) => p.to !== SKIP_PILE), { onPick: addPicture, place: 'add' }));
    }
    const extra = spot.kind === 'extra' && extraById(spot.id);
    if (extra && extra.picture) {
      return h('div', { className: 'picked' }, panelHead('Added picture'),
        h('div', { className: 'row' },
          h('button', { text: 'To the front', on: { click: () => restack(spot, 1) } }),
          h('button', { text: 'To the back', on: { click: () => restack(spot, -1) } }),
          h('button', { className: 'flat', text: 'Delete', on: { click: () => dropExtra(spot.id) } })),
        toggleRow('Border', extra.back, () => { editCard('border', (e) => { extraById(spot.id, e).back = !extra.back; }); renderActiveTab(); }),
        extra.back && colorField('Border color', extra.color, '#ffffff', (v, once) => editCard('border color', (e) => { extraById(spot.id, e).color = v; }, once), `edge:${spot.id}`),
        slider('Zoom', normalizeCrop(cropOf(session, extra.picture)).zoom, [1, 4, 0.01], (v) => setZoom(extra.picture, v), { show: percent, reset: 1 }),
        fixControls(extra.picture));
    }
    return null;
  }

  function setZoom(id, zoom) {
    const crop = normalizeCrop(pictureCrop(session, id, allPictures()));
    edit('zoom', (s) => setPictureCrop(s, id, { ...crop, zoom }), `zoom:${id}`);
  }

  function picturePanel({ place, i }) {
    const shown = picturesOnCard(place);
    const own = ownPictures(place);
    const id = shown[i];
    if (!id) return null;
    const crop = normalizeCrop(pictureCrop(session, id, allPictures()));
    const moved = !sameValue(crop, normalizeCrop(null)) || session.cardEdits.fix[id];
    return h('div', { className: 'picked' },
      panelHead(`${placeName(place)}, picture ${i + 1}`),
      h('p', { className: 'sub', text: 'Drag it on the card to move it in its frame, scroll to zoom.' }),
      pictureGrid(own, { isOn: (x) => shown.indexOf(x) + 1, isNow: (x) => x === id, onPick: useOnCard, place }),
      slider('Zoom', crop.zoom, [1, 4, 0.01], (v) => setZoom(id, v), { show: percent, reset: 1 }),
      fixControls(id),
      h('div', { className: 'row' },
        moved && h('button', { text: 'Reset picture', on: { click: resetPicture } }),
        h('button', { className: 'flat', text: 'Take it off', on: { click: () => dropPicture(place, i) } })),
      memberControls(place));
  }

  // --- The box beside a text, to change it where it is ---
  function wordField(name, id, props = {}) {
    const max = { era: 24, handle: 40, caption: 80, note: 200 }[name] || 120;
    const { words } = session.cardEdits;
    const m = id && session.members[id];
    const setting = { era: 'cardEraBadge', handle: 'handle', caption: 'cardFooter' }[name];
    const word = name === 'name' ? `name:${id}` : name;
    const usual = { title: session.meta.song, group: groupNameOf(session), show: session.meta.show, date: session.meta.date, video: session.meta.videoTitle, name: m && m.name }[name] || '';
    const label = { title: 'Title', group: 'Group', show: 'Show', date: 'Date', video: 'Video title', name: 'Name', note: 'Note', era: 'Badge', handle: 'Your handle', caption: 'Caption' }[name];
    const input = h('input', { type: 'text', maxlength: max, placeholder: usual, 'data-focus': `word-${name}`, ...props });
    input.value = setting ? settings[setting] : name === 'note' ? m.note || '' : words[word] ?? usual;
    input.addEventListener('input', () => {
      const v = input.value;
      const once = `word:${word}`;
      if (setting) edit(label.toLowerCase(), () => patchSettings({ [setting]: name === 'era' ? normalizeEraBadge(v) : v.slice(0, max) }), once);
      else if (name === 'note') edit('note', (s) => { s.members[id].note = v; }, once);
      else editCard(label.toLowerCase(), (e) => { if (v === usual) delete e.words[word]; else e.words[word] = v; }, once);
      refreshPreview(true);
    });
    return h('label', { className: 'field' }, label, input);
  }

  function partControls(item) {
    const id = item.key.split(':')[1];
    const m = id && session.members[id];
    const flags = { average: ['showAverage', 'Average'], mvp: ['showMvp', 'Best member'], top3: ['showRankStrip', 'Top 3 line'] };
    const score = m ? normalizeScore(m.score) : null;
    const setScore = (v) => { edit(`${placeName(id)}'s score`, (s) => { s.members[id].score = v; }); renderActiveTab(); };
    return item.fields.map((f) => {
      if (flags[f]) return toggleRow(flags[f][1], settings[flags[f][0]], () => setCard({ [flags[f][0]]: !settings[flags[f][0]] }));
      if (f === 'score') {
        return h('div', { className: 'row' }, h('span', { className: 'sub', text: 'Score' }),
          h('button', { className: 'push', text: '−', 'aria-label': 'Half a point less', disabled: score === null || score <= 1, on: { click: () => setScore(score - 0.5) } }),
          h('b', { text: score === null ? 'None' : score.toFixed(1) }),
          h('button', { text: '+', 'aria-label': 'Half a point more', disabled: score !== null && score >= 10, on: { click: () => setScore(score === null ? 7 : score + 0.5) } }));
      }
      return wordField(f, id);
    });
  }

  function textPop() {
    const { spot } = view;
    if (!spot || !previewCanvas) return null;
    const extra = spot.kind === 'extra' && extraById(spot.id);
    if (spot.kind === 'extra' && (!extra || extra.picture)) return null;
    if (spot.kind !== 'part' && !extra) return null;
    const pop = h('div', { className: 'pop', role: 'dialog', 'aria-label': extra ? 'Added text' : partName(spot.key) });
    if (extra) {
      const change = (patch, once) => editCard('added text', (e) => Object.assign(extraById(spot.id, e), patch), once);
      const area = h('textarea', { rows: 2, maxlength: 200, 'data-focus': 'word-extra', 'aria-label': 'Text' });
      area.value = extra.text;
      area.addEventListener('input', () => { change({ text: area.value }, `extra:${spot.id}`); refreshPreview(true); });
      pop.append(area,
        h('div', { className: 'seg wrap' }, EXTRA_FONTS.map(([f, label]) => pressable(label, (extra.font || 'plain') === f, () => { change({ font: f }); renderActiveTab(); }))),
        slider('Size', extra.size, [0.015, 0.3, 0.001], (v) => change({ size: v }, `size:${spot.id}`), { show: (v) => Math.round(v * 1080) }),
        colorField('Color', extra.color, '#ffffff', (v, once) => change({ color: v }, once), `ink:${spot.id}`),
        toggleRow('Background', extra.back, () => { change({ back: !extra.back }); renderActiveTab(); }),
        h('div', { className: 'row' }, h('button', { text: 'Copy', on: { click: () => copyExtra(spot.id) } }), h('button', { className: 'flat', text: 'Delete', on: { click: () => dropExtra(spot.id) } }), h('button', { className: 'push', text: 'Done', on: { click: dropPick } })));
      return pop;
    }
    const item = previewCanvas.parts.find((p) => p.key === spot.key);
    if (!item) return null;
    const own = partEdit(spot.key);
    const change = (patch, once) => editCard(partName(spot.key), (e) => patchPlace(e, 'parts', spot.key, patch), once);
    pop.append(...partControls(item),
      slider('Size', own.size || 1, [0.4, 3, 0.01], (v) => change({ size: v }, `size:${spot.key}`), { show: percent, reset: 1 }),
      colorField('Color', own.color, item.ink, (v, once) => change({ color: v }, once), `ink:${spot.key}`),
      h('div', { className: 'row' },
        h('button', { text: 'Hide', on: { click: () => hidePart(spot.key) } }),
        Object.keys(own).length > 0 && h('button', { className: 'flat', text: 'Usual place', on: { click: () => { editCard('usual place', (e) => { delete placesOf(e, 'parts')[spot.key]; }); renderActiveTab(); } } }),
        h('button', { className: 'push', text: 'Done', on: { click: dropPick } })));
    return pop;
  }

  // Puts that box under its text, or above it when there is no room
  function placePop() {
    const mid = screenEl.querySelector('.mid');
    if (!mid || dragging) return;
    let pop = mid.querySelector('.pop');
    if (!pop) {
      pop = textPop();
      if (!pop) return;
      mid.append(pop);
    }
    const item = pickedBox();
    const sheet = sheetEl();
    if (!item || !sheet) {
      pop.remove();
      return;
    }
    pop.hidden = false;
    const s = sheet.getBoundingClientRect();
    const m = mid.getBoundingClientRect();
    const left = s.left - m.left + (item.x + item.w / 2) * s.width - pop.offsetWidth / 2;
    const under = s.top - m.top + (item.y + item.h) * s.height + 16;
    const above = s.top - m.top + item.y * s.height - pop.offsetHeight - 44;
    pop.style.left = `${clamp(left, 8, Math.max(8, m.width - pop.offsetWidth - 8))}px`;
    pop.style.top = `${clamp(under + pop.offsetHeight > m.height - 8 && above > 0 ? above : under, 8, Math.max(8, m.height - pop.offsetHeight - 8))}px`;
    if (view.typeNow) {
      view.typeNow = false;
      const input = pop.querySelector('input[type="text"], textarea');
      if (input) {
        input.focus({ preventScroll: true });
        input.select();
      }
    }
  }

  // --- The row above the card ---
  function cardTools() {
    const free = isFree();
    const hint = view.spot ? '' : free
      ? 'Drag anything. Double click a picture to change it.'
      : isTierList() ? 'Drag a member to another row to change the tier.' : 'Drag a picture onto another to trade places. Click anything to change it.';
    return h('div', { className: 'tools' },
      h('div', { className: 'seg', role: 'group', 'aria-label': 'What dragging does' },
        pressable('Trade places', !free, () => setFree(false), { title: 'Dragging swaps pictures and members (M)' }),
        pressable('Move freely', free, () => setFree(true), { title: 'Dragging moves members anywhere, with handles to resize and turn (M)' })),
      h('button', { text: '+ Text', title: 'Add your own text (A)', on: { click: addText } }),
      h('button', { text: '+ Picture', title: 'Put another picture on top of the card', on: { click: () => { view.spot = { kind: 'add' }; renderActiveTab(); } } }),
      h('span', { className: 'sub', text: hint }),
      cardChanged() && h('button', { className: 'flat push', text: 'Start over', title: 'Undo everything you changed on this card', on: { click: resetCard } }));
  }

  // What was hidden, to bring it back
  function hiddenList() {
    const { people, parts } = session.cardEdits;
    const members = memberIds().filter((id) => people[id] && people[id].hide);
    const own = parts[cardKeyOf(settings)] || {};
    const texts = Object.keys(own).filter((key) => own[key].hide && (!key.includes(':') || session.members[key.split(':')[1]]));
    if (!members.length && !texts.length) return null;
    return h('div', { className: 'hidden-list' }, h('h3', { text: 'Hidden' }), h('div', { className: 'row' },
      members.map((id) => h('button', { text: `+ ${placeName(id)}`, on: { click: () => hideMember(id, false) } })),
      texts.map((key) => h('button', { text: `+ ${partName(key)}`, on: { click: () => { editCard(`showing ${partName(key)}`, (e) => patchPlace(e, 'parts', key, { hide: false })); renderActiveTab(); } } }))));
  }

  // =========================================================================
  // App only: Home. Every stage, with the one to go on with first.
  // =========================================================================
  const SHELF_PAGE = 40;
  const sessionQuery = { text: '', group: '', member: '', tag: '', minScore: '', favorite: '' };
  let shelfLimit = SHELF_PAGE;
  let filtersOpen = false;
  let homeNext = null; // What Enter does on Home

  // The step a stage waits for: 'stage' (nobody to sort to), 'sort', 'rate' or 'card'
  function stepOf(s) {
    const members = activeSessionMembers(s);
    if (!members.length) return 'stage';
    if (s.staging.length) return 'sort';
    const shown = members.filter((m) => m.frameId || normalizeScore(m.score) !== null);
    if (!shown.length) return 'stage';
    return shown.every((m) => normalizeScore(m.score) !== null) ? 'card' : 'rate';
  }

  async function openSavedSession(videoId, step) {
    if (!session || session.videoId !== videoId) await loadVideoSession(videoId);
    if (!session) {
      logStatus('That stage is no longer here.', 'warn');
      activeTab = 'home';
      renderActiveTab();
      return;
    }
    goTo(step || stepOf(session));
  }

  // An image that fills in once its thumbnail has been read
  function lazyThumb(frameId, props = {}) {
    const img = h('img', { alt: '', draggable: 'false', ...props });
    if (frameId) getThumbUrl(frameId).then((url) => { if (url) img.src = url; }).catch(() => {});
    return img;
  }

  // The four best members, best first
  function coverOf(s, members) {
    const shown = members.filter((m) => m.frameId).sort(compareFits).slice(0, 4);
    if (!shown.length) {
      const [first] = pictureList(s).map((p) => p.id);
      return h('div', { className: 'cover is-one' }, lazyThumb(first));
    }
    return h('div', { className: 'cover' }, shown.map((m) => lazyThumb(m.frameId, { alt: m.name, style: cropStyle(m.crop, 0.4) })));
  }

  function stageNote(s) {
    const members = activeSessionMembers(s);
    const { average, mvpNames } = computeSessionRatings(members);
    const step = stepOf(s);
    if (step === 'sort') return `${plural(s.staging.length, 'picture')} to sort`;
    if (step === 'rate') return `${members.filter((m) => normalizeScore(m.score) !== null).length} of ${members.filter((m) => m.frameId).length} rated`;
    return average === null ? 'No pictures sorted yet' : `${average.toFixed(1)} average, ${mvpNames.join(' and ')} best`;
  }

  function stageMenu(e, s) {
    const open = (step) => () => openSavedSession(s.videoId, step);
    openMenu(e, stageTitle(s).song, [
      ['Sort', open('sort')], ['Rate', open('rate')], ['Card', open('card')], ['Edit song, show and members', open('stage')],
      ['Open the video', () => window.open(watchUrl(s.videoId), '_blank', 'noopener')],
      [s.pinned ? 'Unpin' : 'Pin to the top', () => togglePinned(s.videoId)],
      ['Delete this stage…', () => askToDelete(s)],
    ]);
  }

  function askToDelete(s) {
    const dialog = h('dialog', { className: 'fr-dialog fr-ask' },
      h('h2', { text: `Delete ${stageTitle(s).song}?` }),
      h('p', { className: 'sub', text: settings.keepAllCaptures ? 'Its scores and cards go. The pictures stay in All pictures.' : 'Its scores and its pictures are deleted. This can’t be undone.' }),
      h('div', { className: 'row' },
        h('button', { text: 'Keep it', on: { click: () => dialog.close() } }),
        h('button', { className: 'danger', text: 'Delete the stage', on: { click: () => {
          dialog.close();
          if (session && session.videoId === s.videoId) activeTab = 'home';
          deleteSavedSession(s).catch((err) => logStatus(`Delete failed: ${err.message}`, 'err'));
        } } })));
    dialog.addEventListener('close', () => dialog.remove());
    drawer.append(dialog);
    dialog.showModal();
  }

  function shelfItem({ session: s, matched }) {
    const { song, where } = stageTitle(s);
    const members = activeSessionMembers(s);
    const found = matched.slice(0, 3).map((m) => [m.name, scoreText(m), m.favorite ? '♥' : ''].filter(Boolean).join(' ')).join(', ');
    return h('article', { on: { contextmenu: (e) => stageMenu(e, s) } },
      h('button', { className: 'open', on: { click: () => openSavedSession(s.videoId) } },
        coverOf(s, members),
        h('b', { text: song }),
        h('span', { className: 'sub', text: where || formatStageDate(new Date(s.createdAt || Date.now()).toISOString().slice(0, 10)) }),
        h('span', { className: stepOf(s) === 'card' ? 'sub' : 'todo', text: found || stageNote(s) })),
      s.pinned && h('span', { className: 'pin', text: 'Pinned' }),
      h('button', { className: 'more', text: '⋯', 'aria-label': `More for ${song}`, on: { click: (e) => { e.stopPropagation(); stageMenu(e, s); } } }));
  }

  // The stage to go on with, large and with its progress
  function nextUp(s) {
    const { song, where } = stageTitle(s);
    const list = pictureList(s);
    const members = activeSessionMembers(s).filter((m) => m.frameId);
    const step = stepOf(s);
    const sorted = list.filter((p) => p.to).length;
    const rated = members.filter((m) => normalizeScore(m.score) !== null).length;
    const share = step === 'sort' ? sorted / list.length : step === 'rate' ? rated / members.length : 0;
    const say = {
      sort: sorted ? `${sorted} of ${list.length} pictures sorted` : `${plural(list.length, 'picture')} to sort`,
      rate: `All sorted. ${rated} of ${plural(members.length, 'member')} rated`,
      stage: 'Add the members to start sorting',
    }[step];
    homeNext = () => openSavedSession(s.videoId);
    return h('section', { className: 'new', on: { contextmenu: (e) => stageMenu(e, s) } },
      h('button', { className: 'open', tabindex: '-1', 'aria-hidden': 'true', on: { click: homeNext } }, lazyThumb((members[0] || {}).frameId || (list[0] || {}).id)),
      h('div', {}, h('h1', { text: song }), h('p', { className: 'sub', text: where }), h('p', { text: say }), share > 0 && h('div', { className: 'bar' }, h('i', { style: { width: `${share * 100}%` } }))),
      h('button', { className: 'go', on: { click: homeNext } }, { sort: 'Sort ', rate: 'Rate ', stage: 'Add members ' }[step], key('Enter')));
  }

  function drawHome(token) {
    homeNext = null;
    const page = h('div', { className: 'home' }, h('p', { className: 'fr-wait', text: 'Loading…' }));
    // Keep what is there until the stages are read, so the page doesn't blink
    if (!screenEl.querySelector('.home')) screenEl.replaceChildren(page);
    SessionStore.listSessions().then((all) => {
      if (token !== renderToken) return;
      // The open stage may have changes that are not saved yet
      const current = all.map((s) => (session && session.videoId === s.videoId ? session : s));
      const rows = linkSessionNames(current.filter((s) => !isUntouchedSession(s)), rosters);
      if (!rows.length) {
        screenEl.replaceChildren(renderWelcome());
        return;
      }
      const waiting = [...rows].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)).find((s) => stepOf(s) !== 'card' && s.status !== 'finalized');
      const next = waiting && nextUp(waiting);
      const shelf = homeShelf(rows, waiting);
      page.replaceChildren(...[next, ...shelf].filter(Boolean));
      const top = screenEl.scrollTop;
      const focused = shadow.activeElement && shadow.activeElement.dataset.focus;
      screenEl.replaceChildren(page);
      screenEl.scrollTop = top;
      if (focused) page.querySelector(`[data-focus="${focused}"]`)?.focus();
      drawKeys();
    }).catch((err) => {
      if (token === renderToken) screenEl.replaceChildren(h('p', { className: 'fr-wait', text: `Could not read the stages: ${err.message}` }));
    });
  }

  function homeShelf(rows, waiting) {
    const groupNames = Object.fromEntries(rosters.map((r) => [r.id, r.name]));
    const shelf = h('div', { className: 'shelf' });
    const summary = h('span', { className: 'sub' });
    const search = h('input', { type: 'text', className: 'search', 'data-focus': 'search', placeholder: 'Song, show, date or member', 'aria-label': 'Search stages' });
    search.value = sessionQuery.text;

    const fill = () => {
      const active = Object.values(sessionQuery).some(Boolean);
      const found = searchSessions(rows, sessionQuery, groupNames)
        .filter(({ session: s }) => active || s !== waiting)
        .sort((a, b) => Number(Boolean(b.session.pinned)) - Number(Boolean(a.session.pinned)));
      const limit = settings.keepAllCaptures || !settings.autoDeleteSessions ? '' : `. Only the last ${settings.maxSessions} are kept, plus pinned and finished ones`;
      summary.textContent = `${active ? `${found.length} of ${rows.length}` : plural(rows.length, 'stage')}${limit}`;
      shelf.replaceChildren(...found.slice(0, shelfLimit).map(shelfItem));
      if (!found.length && active) shelf.append(h('p', { className: 'sub', text: 'No stage matches.' }));
      if (found.length > shelfLimit) shelf.append(h('button', { text: `Show ${Math.min(SHELF_PAGE, found.length - shelfLimit)} more`, on: { click: () => { shelfLimit += SHELF_PAGE; fill(); } } }));
    };
    search.addEventListener('input', () => { sessionQuery.text = search.value; shelfLimit = SHELF_PAGE; fill(); });

    const pick = (name, label, options) => {
      const select = h('select', { 'aria-label': label }, new Option(label, ''), options.map(([value, text]) => new Option(text, value)));
      if (!options.some(([value]) => value === sessionQuery[name])) sessionQuery[name] = '';
      select.value = sessionQuery[name];
      select.addEventListener('change', () => { sessionQuery[name] = select.value; shelfLimit = SHELF_PAGE; fill(); });
      return select;
    };
    const members = rows.flatMap((s) => Object.values(s.members));
    const sorted = (values) => [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b));
    const same = (values) => sorted(values).map((v) => [v, v]);
    const filters = h('div', { className: 'row', hidden: !(filtersOpen || Object.entries(sessionQuery).some(([k, v]) => k !== 'text' && v)) },
      pick('group', 'Any group', sorted(rows.map((s) => s.groupId)).map((id) => [id, groupNames[id] || id])),
      pick('member', 'Any member', same(members.map((m) => m.name))),
      pick('tag', 'Any tag', same(members.flatMap((m) => m.tags || []))),
      pick('minScore', 'Any score', [9.5, 9, 8.5, 8, 7, 6].map((n) => [String(n), `${n} or more`])),
      pick('favorite', 'Favorites or not', [['yes', 'Only favorites']]));
    const more = pressable('Filters', !filters.hidden, () => {
      filtersOpen = filters.hidden;
      filters.hidden = !filtersOpen;
      more.setAttribute('aria-pressed', String(filtersOpen));
    });
    fill();
    return [h('div', { className: 'shelf-head' }, h('div', { className: 'row' }, h('h2', { text: 'Stages' }), summary, h('div', { className: 'push row' }, search, more)), filters), shelf];
  }

  function homeKeys() {
    return [homeNext && ['Enter', 'Go on with the top one', homeNext], ['/', 'Find anything', openFind], ['Right click', 'More for a stage']].filter(Boolean);
  }

  // =========================================================================
  // App only: Details of a stage. Song, show, date, members and everything done rarely.
  // =========================================================================
  function newMember(name) {
    return { name, frameId: '', crop: normalizeCrop(null), score: null, note: '', tags: [] };
  }

  function addMembers(names) {
    const room = MAX_MEMBERS - session.order.length;
    const add = names.map((n) => n.trim()).filter(Boolean).slice(0, room);
    if (!add.length) {
      if (room <= 0) showDrawerToast(`${MAX_MEMBERS} members is the most`, 'warn');
      return;
    }
    edit(`adding ${add.join(', ')}`, (s) => {
      for (const name of add) {
        const id = genId('m');
        s.order.push(id);
        s.members[id] = newMember(name);
      }
    });
    renderActiveTab();
  }

  function removeMember(id) {
    const own = ownPictures(id).map((p) => p.id);
    edit(`removing ${placeName(id)}`, (s) => {
      placePictures(s, own, '', pictureContext);
      s.order = s.order.filter((x) => x !== id);
      delete s.members[id];
    });
    if (own.length) showDrawerToast(`${plural(own.length, 'picture')} went back to unsorted`, 'info');
    renderActiveTab();
  }

  function setMeta(name, value, label) {
    edit(`editing the ${label}`, (s) => {
      if (name === 'groupId') s.groupId = value;
      else s.meta[name] = value;
      if (!s.meta.manualFields.includes(name)) s.meta.manualFields.push(name);
    }, `meta:${name}`);
  }

  function groupMembers() {
    const group = getRosterById(session.groupId);
    const present = new Set(memberIds().map((id) => linkedName(session.members[id].name, group)));
    return group ? group.members.map((m) => m.name).filter((n) => !present.has(n)) : [];
  }

  function orderMembers(by) {
    const group = getRosterById(session.groupId);
    const place = (id) => {
      const at = group ? group.members.findIndex((m) => m.name === linkedName(session.members[id].name, group)) : -1;
      return at < 0 ? 999 : at;
    };
    edit('order of members', (s) => {
      s.order.sort((a, b) => (by === 'score' ? compareFits(s.members[a], s.members[b]) : place(a) - place(b)));
    });
    renderActiveTab();
  }

  function moveMember(id, by) {
    const at = session.order.indexOf(id);
    const to = at + by;
    if (to < 0 || to >= session.order.length) return;
    edit(`moving ${placeName(id)}`, (s) => { [s.order[at], s.order[to]] = [s.order[to], s.order[at]]; });
    renderActiveTab();
  }

  async function saveStageData() {
    try {
      const folder = await openDestination();
      const { blob, filename } = await buildStageData(session);
      logStatus(`Saved the scores and links to ${await saveFile(folder, blob, filename)}.`, 'ok');
    } catch (err) {
      logStatus(`Save failed: ${err.message}`, 'err');
    }
  }

  // Scores, notes and links of one stage, without the pictures
  async function buildStageData(s) {
    const groupName = groupNameOf(s);
    const link = (t) => (s.videoId ? `${watchUrl(s.videoId)}&t=${Math.floor(t)}s` : '');
    const moment = (frameId, t) => ({ frameId, time: t, timestamp: t === null ? '' : formatTime(t), videoUrlAtTime: t === null ? '' : link(t) });
    const list = pictureList(s, pictureTime);
    const timeFor = (id) => (list.find((p) => p.id === id) || { time: null }).time;
    const members = s.order.filter((id) => s.members[id]).map((id) => {
      const m = s.members[id];
      return {
        name: m.name || '',
        score: normalizeScore(m.score),
        tier: scoreToTier(m.score) || '',
        note: m.note || '',
        tags: m.tags || [],
        favorite: Boolean(m.favorite),
        crop: m.crop || null,
        ...(m.frameId ? moment(m.frameId, timeFor(m.frameId)) : { frameId: '', time: null, timestamp: '', videoUrlAtTime: '' }),
        pictures: list.filter((p) => p.to === id).map((p) => ({ ...moment(p.id, p.time), onCard: s.stars.includes(p.id) })),
      };
    });
    const payload = {
      schema: 'kfr-export/1',
      exportedAt: new Date().toISOString(),
      videoId: videoOf(s.videoId),
      outfit: outfitNumber(s.videoId),
      videoUrl: s.videoId ? watchUrl(s.videoId) : '',
      group: groupName,
      meta: s.meta || {},
      members,
      staging: list.filter((p) => !p.to).map((p) => moment(p.id, p.time)),
    };
    const name = [groupName || 'kpop', s.meta.song, outfitLabel(s), s.meta.date, 'data'].filter(Boolean).join('_');
    return { blob: new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }), filename: `${sanitizeFilename(name)}.json` };
  }

  // Skipped pictures are kept until someone asks for the space back
  async function deleteSkipped() {
    const ids = new Set(allPictures().filter((p) => p.to === SKIP_PILE).map((p) => p.id));
    session.sorted = session.sorted.filter((x) => !ids.has(x.frameId));
    // Undo can't bring deleted pictures back
    undoStack.length = 0;
    redoStack.length = 0;
    const saved = await saveSessionNow(false);
    if (!saved.ok) return;
    const used = new Set((await SessionStore.listSessions()).flatMap(sessionFrameIds));
    await SessionStore.deleteFrames([...ids].filter((id) => !used.has(id)));
    logStatus(`Deleted ${plural(ids.size, 'skipped picture')}.`, 'ok');
    renderActiveTab();
  }

  function drawStage() {
    const field = (name, label, placeholder, props = {}) => {
      const input = h('input', { type: 'text', placeholder, 'data-focus': `meta-${name}`, ...props });
      input.value = session.meta[name] || '';
      input.addEventListener('input', () => setMeta(name, input.value, label.toLowerCase()));
      input.addEventListener('change', drawHead);
      return h('label', { className: 'field' }, label, input);
    };
    const group = h('select', { 'data-focus': 'group' }, new Option('No group', ''), rosters.map((r) => new Option(r.name, r.id)));
    group.value = session.groupId || '';
    group.addEventListener('change', () => {
      setMeta('groupId', group.value, 'group');
      const names = groupMembers();
      if (!memberIds().length && names.length) addMembers(names);
      else renderActiveTab();
    });

    const count = (id) => allPictures().filter((p) => p.to === id).length;
    const rows = memberIds().map((id, i) => {
      const m = session.members[id];
      const name = h('input', { type: 'text', 'data-focus': `name-${id}`, 'aria-label': `Name of member ${i + 1}` });
      name.value = m.name;
      name.addEventListener('input', () => edit(`renaming ${m.name}`, () => { m.name = name.value; }, `name:${id}`));
      return h('div', { className: 'person', style: { '--c': placeColor(id) } },
        key(MEMBER_KEYS[i] || ''),
        m.frameId ? h('img', { alt: '', src: thumbOf(m.frameId), style: cropStyle(m.crop, 1) }) : h('span', { className: 'noimg' }),
        name,
        h('span', { className: 'sub', text: `${plural(count(id), 'picture')}${scoreText(m) ? `, ${scoreText(m)}` : ''}` }),
        h('button', { className: 'flat', text: '↑', 'aria-label': `Move ${m.name} up`, disabled: i === 0, on: { click: () => moveMember(id, -1) } }),
        h('button', { className: 'flat', text: '↓', 'aria-label': `Move ${m.name} down`, disabled: i === memberIds().length - 1, on: { click: () => moveMember(id, 1) } }),
        h('button', { className: 'flat', text: 'Remove', 'aria-label': `Remove ${m.name}`, on: { click: () => removeMember(id) } }));
    });
    const add = h('input', { type: 'text', 'data-focus': 'add-member', placeholder: 'Add a name, or several with commas', 'aria-label': 'Add members' });
    add.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || !add.value.trim()) return;
      e.preventDefault();
      const names = add.value.split(/[,、\n]/);
      add.value = '';
      addMembers(names);
    });
    const missing = groupMembers();
    const skipped = count(SKIP_PILE);
    const next = nextStep();

    screenEl.replaceChildren(h('div', { className: 'details' },
      h('section', {},
        h('h2', { text: 'Stage' }),
        h('div', { className: 'pair' }, field('song', 'Song', 'Whiplash'), h('label', { className: 'field' }, 'Group', group)),
        h('div', { className: 'pair' }, field('show', 'Show', 'Inkigayo'), field('date', 'Date', 'YYYY-MM-DD')),
        h('div', { className: 'pair' }, field('era', 'Era', 'Whiplash', { maxlength: 40 }), field('outfitName', 'Outfit name', `Outfit ${outfitNumber(session.videoId)}`, { maxlength: 24 })),
        field('videoTitle', 'Video title', 'Short title for the bottom of the card'),
        videoOutfits.length > 1 && h('div', {}, h('h3', { text: 'Outfits in this video' }), h('div', { className: 'seg wrap' }, videoOutfits.map((id) =>
          pressable(outfitTabLabel(id), id === session.videoId, () => { if (id !== session.videoId) loadVideoSession(id); })))),
        h('div', { className: 'row' },
          h('button', { text: 'Open the video', on: { click: () => window.open(watchUrl(session.videoId), '_blank', 'noopener') } }),
          pressable(session.pinned ? 'Pinned' : 'Pin', session.pinned, () => togglePinned(session.videoId)),
          pressable(session.status === 'finalized' ? 'Finished' : 'Mark as finished', session.status === 'finalized', () => {
            edit('marking as finished', (s) => { s.status = s.status === 'finalized' ? 'draft' : 'finalized'; });
            renderActiveTab();
          }))),
      h('section', {},
        h('div', { className: 'row' }, h('h2', { text: 'Members' }),
          rows.length > 1 && h('div', { className: 'push row' },
            h('button', { className: 'flat', text: 'Best first', on: { click: () => orderMembers('score') } }),
            getRosterById(session.groupId) && h('button', { className: 'flat', text: 'Group order', on: { click: () => orderMembers('group') } }))),
        h('div', { className: 'people' }, rows),
        rows.length < MAX_MEMBERS && add,
        missing.length > 0 && rows.length < MAX_MEMBERS && h('div', { className: 'row' },
          missing.length > 1 && h('button', { text: `Add all ${missing.length}`, on: { click: () => addMembers(missing) } }),
          missing.map((name) => h('button', { className: 'flat', text: `+ ${name}`, on: { click: () => addMembers([name]) } }))),
        next !== 'stage' && h('button', { className: 'go', on: { click: () => goTo(next) } }, `${{ sort: 'Sort', rate: 'Rate', card: 'Card' }[next]} `, key('Enter'))),
      h('section', {},
        h('h2', { text: 'Files' }),
        h('div', { className: 'row' },
          h('button', { text: 'Save all pictures', on: { click: (e) => runSave(e.currentTarget, () => {
            const ids = new Set(sessionFrameIds(session));
            return savePictures(() => loadCaptureRows((f) => ids.has(f.id)), ['fit-rater', session.meta.song || videoOf(session.videoId), today()].join('-'));
          }) } }),
          h('button', { text: 'Save scores and links', on: { click: saveStageData } }),
          h('button', { text: 'Copy as text', on: { click: copyCardText } })),
        renderEnhanceCard(),
        h('div', { className: 'row' },
          skipped > 0 && h('button', { className: 'danger', text: `Delete ${plural(skipped, 'skipped picture')}`, on: { click: (e) => armInlineConfirm('delete-skipped', e.currentTarget, 'Delete them for good?', () => {
            deleteSkipped().catch((err) => logStatus(`Delete failed: ${err.message}`, 'err'));
          }) } }),
          h('button', { className: 'danger', text: 'Delete this stage…', on: { click: () => askToDelete(session) } })))));
  }

  function stageKey(event, code) {
    if (code !== 'Enter' && code !== 'NumpadEnter') return null;
    const next = nextStep();
    return next === 'stage' ? null : () => goTo(next);
  }

  // =========================================================================
  // App only: the pages outside a stage, and what the app adds to Groups and Settings
  // =========================================================================
  function renderAppTab(token) {
    if (activeTab === 'captures') renderCapturesTab(token);
    else if (activeTab === 'library') renderLibraryTab(token);
    else if (activeTab === 'stats') renderFromSessions(token, renderHistoryStats);
    else if (activeTab === 'compare') renderFromSessions(token, renderHistoryCompare);
    else if (activeTab === 'settings') renderAppSettingsTab(token);
  }

  // Draws a page that needs every saved stage
  function renderFromSessions(token, draw) {
    const wait = el('div', 'muted', 'Loading…');
    bodyEl.appendChild(wait);
    SessionStore.listSessions().then((all) => {
      if (token !== renderToken) return;
      wait.remove();
      const groupNames = Object.fromEntries(rosters.map((r) => [r.id, r.name]));
      draw(linkSessionNames(all.filter((s) => !isUntouchedSession(s)), rosters), groupNames, token);
    }).catch((err) => {
      if (token === renderToken) wait.textContent = `Error: ${err.message}`;
    });
  }

  // Spellings in saved sessions that match nobody in the group
  function renderNamesToLink(pickerCol, cur, token) {
    if (!cur || !cur.members.length) return;
    const linkCard = el('div', 'card');
    SessionStore.listSessions().then((all) => {
      const names = token === renderToken ? unlinkedNames(all.filter((s) => !isUntouchedSession(s)), cur) : [];
      if (!names.length) return;
      linkCard.appendChild(el('strong', '', 'Names to link'));
      linkCard.appendChild(el('div', 'muted', `Your ${cur.name} stages use these names, but nobody in the group has them. Pick who each one is, and Stats counts them as one person.`));
      for (const name of names) {
        const row = el('label', 'field', name);
        const pick = document.createElement('select');
        pick.appendChild(new Option('Not linked', ''));
        cur.members.forEach((m, i) => pick.appendChild(new Option(m.name, String(i))));
        pick.addEventListener('change', () => {
          const member = pick.value !== '' && cur.members[Number(pick.value)];
          if (!member || !addAlias(cur, member, name)) return;
          RosterStore.saveRosters(rosters);
          logStatus(`Linked "${name}" to ${member.name}.`, 'ok');
          renderActiveTab();
        });
        row.appendChild(pick);
        linkCard.appendChild(row);
      }
      pickerCol.appendChild(linkCard);
    }).catch((err) => logStatus(`Could not check names: ${err.message}`, 'warn'));
  }

  function renderAppSettingsTab(token) {
    const [leftCol, rightCol] = addSplit('even');
    leftCol.append(renderTagsCard(), renderRatingCard(), renderGuessCard(token));
    rightCol.append(renderAppBackupCard(token), renderFilesCard(token));
  }

  function renderTagsCard() {
    const tags = settings.tags || DEFAULT_TAGS;
    const save = (next) => {
      settings.tags = next;
      settings = RosterStore.saveSettings(settings);
      renderActiveTab();
    };
    const row = el('div', 'row');
    for (const tag of tags) {
      const pill = el('button', 'tag-pill', `${tag} ×`);
      pill.type = 'button';
      pill.title = 'Remove from the list. Members who have it keep it.';
      pill.addEventListener('click', () => save(tags.filter((t) => t !== tag)));
      row.appendChild(pill);
    }
    const inp = document.createElement('input');
    inp.type = 'text';
    inp.className = 'tag-input';
    inp.placeholder = '+ tag';
    inp.addEventListener('keydown', (e) => {
      const nextTag = inp.value.trim();
      if (e.key !== 'Enter' || !nextTag) return;
      e.preventDefault();
      if (tags.some((t) => t.toLowerCase() === nextTag.toLowerCase())) {
        logStatus('That tag is already in the list.', 'info');
        return;
      }
      save([...tags, nextTag]);
    });
    row.appendChild(inp);
    const card = makeCard('Tags', el('div', 'muted', 'The tags offered on Rate, in the order of their keys. Click one to remove it.'), row);
    if (settings.tags) {
      const reset = el('button', 'btn sm', 'Reset to the built-in tags');
      reset.type = 'button';
      reset.addEventListener('click', () => save(null));
      card.appendChild(reset);
    }
    return card;
  }

  function renderRatingCard() {
    const cuts = settings.tierCuts || DEFAULT_TIER_CUTS;
    const grid = el('div', 'grid-2');
    for (const t of ['S', 'A', 'B', 'C']) {
      const lbl = el('label', 'field', `${t} starts at`);
      const inp = document.createElement('input');
      inp.type = 'number';
      inp.min = '1.5';
      inp.max = '10';
      inp.step = '0.5';
      inp.value = String(cuts[t]);
      inp.addEventListener('change', () => {
        patchSettings({ tierCuts: normalizeTierCuts({ ...cuts, [t]: inp.value }) });
        renderActiveTab();
      });
      lbl.appendChild(inp);
      grid.appendChild(lbl);
    }
    const card = makeCard(
      'Rating',
      grid,
      el('div', 'muted', 'Each starts below the one before it. Saved scores stay the same, and their tier letters follow these cutoffs.'),
      makeCheckbox('Start new stages with the whole group', settings.startWithRoster, (on) => patchSettings({ startWithRoster: on }))
    );
    if (settings.tierCuts) {
      const reset = el('button', 'btn sm', 'Reset the cutoffs');
      reset.type = 'button';
      reset.addEventListener('click', () => {
        patchSettings({ tierCuts: null });
        renderActiveTab();
      });
      card.appendChild(reset);
    }
    return card;
  }

  function renderGuessCard(token) {
    const lbl = el('label', 'field', 'Guess sensitivity');
    const pick = document.createElement('select');
    for (const [value, text] of [['strict', 'Stricter (fewer wrong guesses)'], ['balanced', 'Balanced'], ['more', 'More guesses']]) {
      pick.appendChild(new Option(text, value));
    }
    pick.value = settings.guessLimit || 'balanced';
    pick.addEventListener('change', () => {
      patchSettings({ guessLimit: pick.value });
      if (session) showGuesses();
    });
    lbl.appendChild(pick);
    const summaryEl = el('div', 'muted', 'Checking saved faces…');
    const groupsEl = el('div', 'row');
    const btnRow = el('div', 'row');
    const exportBtn = el('button', 'btn sm', 'Export faces');
    exportBtn.type = 'button';
    exportBtn.disabled = true;
    exportBtn.addEventListener('click', () => exportFaceBank().catch((err) => logStatus(`Could not export faces: ${err.message}`, 'err')));

    const importBtn = el('button', 'btn sm', 'Import faces…');
    importBtn.type = 'button';
    importBtn.addEventListener('click', () => {
      const fileInput = document.createElement('input');
      fileInput.type = 'file';
      fileInput.accept = '.json,application/json';
      fileInput.addEventListener('change', async () => {
        const file = fileInput.files && fileInput.files[0];
        if (!file) return;
        try {
          const count = await importFaceBank(file);
          logStatus(count ? `Imported faces for ${plural(count, 'group')}.` : 'No new faces found in that file.', 'ok');
          refreshSummary();
          if (session) showGuesses();
        } catch (err) {
          logStatus(`Could not import faces: ${err.message}`, 'err');
        }
      });
      fileInput.click();
    });

    const clearBtn = el('button', 'btn sm', 'Clear saved faces');
    clearBtn.type = 'button';
    clearBtn.disabled = true;
    clearBtn.addEventListener('click', () => {
      clearSavedFaces()
        .then(() => {
          logStatus('Cleared saved cross-stage face memory.', 'ok');
          refreshSummary();
          if (session) showGuesses();
        })
        .catch((err) => logStatus(`Could not clear saved faces: ${err.message}`, 'err'));
    });
    btnRow.append(exportBtn, importBtn, clearBtn);

    const memberListEl = el('div', 'row');
    let expandedGroupId = '';
    const refreshSummary = () => {
      FaceBank.listAll().then((rows) => {
        if (token !== renderToken) return;
        let totalFaces = 0;
        const activeRows = [];
        for (const row of rows) {
          if (!row || !row.groupId || !row.members || typeof row.members !== 'object') continue;
          const members = Object.entries(row.members)
            .filter(([k, list]) => k && Array.isArray(list) && list.length > 0)
            .map(([k, list]) => ({ key: k, count: list.length }))
            .sort((a, b) => a.key.localeCompare(b.key));
          const count = members.reduce((sum, m) => sum + m.count, 0);
          if (count > 0) {
            totalFaces += count;
            activeRows.push({ groupId: row.groupId, count, members });
          }
        }
        if (expandedGroupId && !activeRows.some((r) => r.groupId === expandedGroupId)) expandedGroupId = '';
        const hasFaces = activeRows.length > 0;
        exportBtn.disabled = !hasFaces;
        clearBtn.disabled = !hasFaces;
        summaryEl.textContent = hasFaces
          ? `${totalFaces} saved ${totalFaces === 1 ? 'face' : 'faces'} across ${activeRows.length} ${activeRows.length === 1 ? 'group' : 'groups'}. Click a group to see members.`
          : 'No saved cross-stage faces yet.';
        groupsEl.replaceChildren();
        memberListEl.replaceChildren();
        for (const { groupId, count, members } of activeRows) {
          const group = rosters.find((r) => r.id === groupId);
          const groupLabel = group ? group.name : groupId;
          const btn = el('button', 'tag-pill', `${groupLabel} (${count})${expandedGroupId === groupId ? ' ▾' : ''}`);
          btn.type = 'button';
          btn.title = `Show or hide saved member faces for ${groupLabel}`;
          btn.addEventListener('click', () => {
            expandedGroupId = expandedGroupId === groupId ? '' : groupId;
            refreshSummary();
          });
          groupsEl.appendChild(btn);
          if (expandedGroupId === groupId) {
            const forgetAll = el('button', 'btn sm', `Forget all ${groupLabel}`);
            forgetAll.type = 'button';
            forgetAll.addEventListener('click', () => {
              forgetGroupFaces(groupId)
                .then(() => {
                  logStatus(`Forgot saved faces for ${groupLabel}.`, 'ok');
                  refreshSummary();
                  if (session) showGuesses();
                })
                .catch((err) => logStatus(`Could not forget group faces: ${err.message}`, 'err'));
            });
            for (const { key: memberKey, count: mCount } of members) {
              const matchedMember = group && group.members.find((m) => nameKey(m.name) === memberKey);
              const memberLabel = matchedMember ? matchedMember.name : memberKey;
              const pill = el('button', 'tag-pill', `${memberLabel} (${mCount}) ×`);
              pill.type = 'button';
              pill.title = `Forget saved faces for ${memberLabel}`;
              pill.addEventListener('click', () => {
                forgetMemberFaces(groupId, memberKey)
                  .then(() => {
                    logStatus(`Forgot saved faces for ${memberLabel} (${groupLabel}).`, 'ok');
                    refreshSummary();
                    if (session) showGuesses();
                  })
                  .catch((err) => logStatus(`Could not forget member faces: ${err.message}`, 'err'));
              });
              memberListEl.appendChild(pill);
            }
            memberListEl.appendChild(forgetAll);
            if (members.length >= 2) {
              const mergeRow = el('div', 'row');
              const fromPick = document.createElement('select');
              const toPick = document.createElement('select');
              for (const { key: memberKey } of members) {
                const matchedMember = group && group.members.find((m) => nameKey(m.name) === memberKey);
                const label = matchedMember ? matchedMember.name : memberKey;
                fromPick.appendChild(new Option(label, memberKey));
                toPick.appendChild(new Option(label, memberKey));
              }
              toPick.selectedIndex = 1;
              const mergeBtn = el('button', 'btn sm', 'Merge');
              mergeBtn.type = 'button';
              mergeBtn.addEventListener('click', () => {
                if (fromPick.value === toPick.value) {
                  logStatus('Pick two different members to merge.', 'info');
                  return;
                }
                const fromLabel = fromPick.options[fromPick.selectedIndex].text;
                const toLabel = toPick.options[toPick.selectedIndex].text;
                mergeMemberFaces(groupId, fromPick.value, toPick.value)
                  .then(() => {
                    logStatus(`Merged ${fromLabel} into ${toLabel} (${groupLabel}).`, 'ok');
                    refreshSummary();
                    if (session) showGuesses();
                  })
                  .catch((err) => logStatus(`Could not merge saved faces: ${err.message}`, 'err'));
              });
              mergeRow.append(el('span', 'muted', 'Merge '), fromPick, el('span', 'muted', ' into '), toPick, mergeBtn);
              memberListEl.appendChild(mergeRow);
            }
          }
        }
      }).catch(() => { summaryEl.textContent = 'Saved face memory could not be read.'; });
    };
    refreshSummary();

    return makeCard(
      'Face guessing',
      makeCheckbox('Guess who is in each picture on Sort', settings.guessWho, (on) => {
        patchSettings({ guessWho: on });
        if (on && session) findFaces();
      }),
      makeCheckbox('Remember faces across stages for each group', settings.rememberFaces, (on) => {
        patchSettings({ rememberFaces: on });
        if (on) forgottenHere.clear();
        if (on && session) ensureFaceBank().then(() => { showGuesses(); findFaces(); });
        else if (session) showGuesses();
      }),
      lbl,
      summaryEl,
      groupsEl,
      memberListEl,
      btnRow,
      el('div', 'muted', 'Saved face memory stays in a separate local database in this browser and never leaves your computer.')
    );
  }

  // =========================================================================
  // App only: every stored photo
  // =========================================================================
  const LIBRARY_PAGE = 60;
  let libraryScope = 'all'; // 'all' | 'video'
  let libraryStatusFilter = 'all'; // 'all' | 'library' | 'member' | 'staging'
  let libraryLimit = LIBRARY_PAGE;
  const libraryQuery = { text: '', group: '', favorite: false };

  function filterLibraryRows(rows, statusFilter, query) {
    const words = normalizeText((query && query.text) || '').split(' ').filter(Boolean);
    const group = (query && query.group) || '';
    const favOnly = Boolean(query && query.favorite);
    return rows.filter(({ details: d }) => {
      if (statusFilter !== 'all' && d.place !== statusFilter) return false;
      if (group && d.group !== group) return false;
      if (favOnly && !d.favorite) return false;
      if (words.length) {
        const hay = normalizeText([
          d.member, d.group, d.song, d.videoTitle, d.note,
          Array.isArray(d.tags) ? d.tags.join(' ') : '',
          d.videoId, d.outfitName,
        ].join(' '));
        if (!words.every((w) => hay.includes(w))) return false;
      }
      return true;
    });
  }

  function inLibraryScope(f) {
    return libraryScope === 'all' || videoOf(f.videoId) === videoOf(pageVideoId || activeVideoId);
  }

  async function blobToThumbAndDims(blob) {
    if (typeof createImageBitmap === 'function') {
      const bmp = await createImageBitmap(blob);
      try {
        const width = bmp.width;
        const height = bmp.height;
        const scale = Math.min(1, MAX_THUMB_WIDTH / Math.max(1, width));
        const tc = document.createElement('canvas');
        tc.width = Math.max(1, Math.round(width * scale));
        tc.height = Math.max(1, Math.round(height * scale));
        tc.getContext('2d').drawImage(bmp, 0, 0, tc.width, tc.height);
        const thumbBlob = await canvasToBlob(tc, 'image/jpeg', THUMB_QUALITY);
        return { width, height, thumbBlob };
      } finally {
        bmp.close();
      }
    }
    const url = makeObjectUrl(blob);
    try {
      const img = await new Promise((resolve, reject) => {
        const i = new Image();
        i.onload = () => resolve(i);
        i.onerror = () => reject(new Error('Could not decode image'));
        i.src = url;
      });
      const width = img.naturalWidth || img.width;
      const height = img.naturalHeight || img.height;
      const scale = Math.min(1, MAX_THUMB_WIDTH / Math.max(1, width));
      const tc = document.createElement('canvas');
      tc.width = Math.max(1, Math.round(width * scale));
      tc.height = Math.max(1, Math.round(height * scale));
      tc.getContext('2d').drawImage(img, 0, 0, tc.width, tc.height);
      const thumbBlob = await canvasToBlob(tc, 'image/jpeg', THUMB_QUALITY);
      return { width, height, thumbBlob };
    } finally {
      revokeObjectUrl(url);
    }
  }

  function renderLibraryTab(token) {
    const optCard = el('div', 'card');
    const keepLbl = el('label', 'row');
    const keepCb = document.createElement('input');
    keepCb.type = 'checkbox';
    keepCb.checked = settings.keepAllCaptures;
    keepCb.addEventListener('change', () => setKeepAllCaptures(keepCb.checked));
    keepLbl.appendChild(keepCb);
    keepLbl.appendChild(el('strong', '', 'Keep every capture'));
    optCard.appendChild(keepLbl);
    optCard.appendChild(
      el('div', 'muted', 'New captures stay here until you delete them, even after they leave staging or you replace them. ' +
        `Clearing ${IN_APP ? 'this site’s' : 'YouTube site'} data still removes them.`)
    );
    bodyEl.appendChild(optCard);

    const libCard = el('div', 'card');
    const head = el('div', 'row-between');
    const countEl = el('strong', '', 'Captures');
    head.appendChild(countEl);
    const scopeBtns = el('div', 'row');
    for (const [id, label] of [['all', 'All videos'], ['video', 'This video']]) {
      const b = el('button', `btn sm ${libraryScope === id ? 'active' : ''}`, label);
      b.type = 'button';
      b.disabled = id === 'video' && !pageVideoId && !activeVideoId;
      b.addEventListener('click', () => {
        libraryScope = id;
        libraryLimit = LIBRARY_PAGE;
        renderActiveTab();
      });
      scopeBtns.appendChild(b);
    }
    head.appendChild(scopeBtns);
    libCard.appendChild(head);

    const statusBar = el('div', 'row');
    for (const [id, label] of [['all', 'All'], ['library', 'Unused'], ['member', 'On a stage'], ['staging', 'Unsorted']]) {
      const sb = el('button', `btn sm ${libraryStatusFilter === id ? 'active' : ''}`, label);
      sb.type = 'button';
      sb.addEventListener('click', () => {
        libraryStatusFilter = id;
        libraryLimit = LIBRARY_PAGE;
        renderActiveTab();
      });
      statusBar.appendChild(sb);
    }
    libCard.appendChild(statusBar);

    const filterRow = el('div', 'row');
    const searchInp = document.createElement('input');
    searchInp.type = 'text';
    searchInp.placeholder = 'Search member, group, song, tag…';
    searchInp.value = libraryQuery.text;
    searchInp.style.flex = '1 1 160px';
    searchInp.style.minWidth = '130px';
    const groupSel = document.createElement('select');
    groupSel.style.maxWidth = '150px';
    groupSel.style.display = 'none';
    groupSel.setAttribute('aria-label', 'Filter captures by group');
    const favBtn = el('button', `btn sm fav-btn ${libraryQuery.favorite ? 'is-fav active' : ''}`, libraryQuery.favorite ? '♥ Favorites' : '♡ Favorites');
    favBtn.type = 'button';
    favBtn.setAttribute('aria-pressed', String(Boolean(libraryQuery.favorite)));
    const clearBtn = el('button', 'btn sm', 'Clear');
    clearBtn.type = 'button';
    clearBtn.style.display = 'none';
    filterRow.append(searchInp, groupSel, favBtn, clearBtn);
    libCard.appendChild(filterRow);

    const actRow = el('div', 'row');
    const zipBtn = el('button', 'btn sm primary', 'Export images');
    zipBtn.type = 'button';
    zipBtn.disabled = true;
    zipBtn.title = 'Full-size images, sorted the way you chose in Settings';
    const delVideoSel = document.createElement('select');
    delVideoSel.style.maxWidth = '220px';
    delVideoSel.style.display = 'none';
    delVideoSel.setAttribute('aria-label', 'Choose video to delete unused pictures from');
    const bulkDelBtn = el('button', 'btn sm danger', 'Delete unused');
    bulkDelBtn.type = 'button';
    bulkDelBtn.disabled = true;
    bulkDelBtn.title = 'Delete the pictures no stage uses';
    actRow.append(zipBtn, delVideoSel, bulkDelBtn);
    libCard.appendChild(renderFolderRow(token));
    libCard.appendChild(actRow);
    const infoSlot = el('div', '');
    const grid = el('div', 'library-grid');
    const moreSlot = el('div', '');
    libCard.append(infoSlot, grid, moreSlot);
    bodyEl.appendChild(libCard);

    loadCaptureRows(inLibraryScope).then((rows) => {
      if (token !== renderToken) return;
      const totalBytes = rows.reduce((n, x) => n + x.size, 0);
      const unlinked = rows.filter((x) => x.details.place === 'library');
      const groups = [...new Set(rows.map((x) => x.details.group).filter(Boolean))].sort((a, b) => a.localeCompare(b));
      if (groups.length > 1) {
        if (libraryQuery.group && !groups.includes(libraryQuery.group)) libraryQuery.group = '';
        groupSel.style.display = '';
        groupSel.appendChild(new Option('All groups', ''));
        for (const g of groups) groupSel.appendChild(new Option(g, g));
        groupSel.value = libraryQuery.group;
      }

      const renderFiltered = () => {
        const hasFilters = Boolean(libraryStatusFilter !== 'all' || libraryQuery.text.trim() || libraryQuery.group || libraryQuery.favorite);
        const filteredRows = filterLibraryRows(rows, libraryStatusFilter, libraryQuery);
        clearBtn.style.display = hasFilters ? '' : 'none';
        const shownLabel = hasFilters
          ? `${filteredRows.length} shown · ${rows.length} total (${formatBytes(totalBytes)})`
          : `${rows.length} capture${rows.length === 1 ? '' : 's'} (${formatBytes(totalBytes)})`;
        countEl.textContent = shownLabel;
        zipBtn.disabled = filteredRows.length === 0;
        zipBtn.textContent = hasFilters ? `Export filtered (${filteredRows.length})` : 'Export images';

        clearChildren(infoSlot);
        clearChildren(grid);
        clearChildren(moreSlot);

        if (rows.length === 0) {
          infoSlot.appendChild(el('div', 'muted', 'No captures here yet.'));
          return;
        }
        if (unlinked.length === 0) {
          infoSlot.appendChild(el('div', 'muted', `All ${rows.length} capture${rows.length === 1 ? ' is' : 's are'} still used by a stage. Delete the stage to unlock deleting them here.`));
        }
        if (filteredRows.length === 0) {
          infoSlot.appendChild(el('div', 'muted', 'No captures match this filter.'));
          return;
        }
        for (const { details: d } of filteredRows.slice(0, libraryLimit)) grid.appendChild(renderLibraryItem(d, token));
        if (filteredRows.length > libraryLimit) {
          const more = el('button', 'btn sm', `Show more (${filteredRows.length - libraryLimit} left)`);
          more.type = 'button';
          more.addEventListener('click', () => {
            libraryLimit += LIBRARY_PAGE;
            renderFiltered();
          });
          moreSlot.appendChild(more);
        }
      };

      zipBtn.addEventListener('click', () => runSave(zipBtn, () => {
        const scope = libraryScope === 'video' ? `-${pageVideoId || activeVideoId}` : '';
        return savePictures(
          async () => filterLibraryRows(await loadCaptureRows(inLibraryScope), libraryStatusFilter, libraryQuery),
          `kpop-fit-captures${scope}-${today()}`
        );
      }));

      searchInp.addEventListener('input', () => {
        libraryQuery.text = searchInp.value;
        libraryLimit = LIBRARY_PAGE;
        renderFiltered();
      });
      groupSel.addEventListener('change', () => {
        libraryQuery.group = groupSel.value;
        libraryLimit = LIBRARY_PAGE;
        renderFiltered();
      });
      favBtn.addEventListener('click', () => {
        libraryQuery.favorite = !libraryQuery.favorite;
        favBtn.textContent = libraryQuery.favorite ? '♥ Favorites' : '♡ Favorites';
        favBtn.classList.toggle('is-fav', libraryQuery.favorite);
        favBtn.classList.toggle('active', libraryQuery.favorite);
        favBtn.setAttribute('aria-pressed', String(libraryQuery.favorite));
        libraryLimit = LIBRARY_PAGE;
        renderFiltered();
      });
      clearBtn.addEventListener('click', () => {
        libraryQuery.text = '';
        libraryQuery.group = '';
        libraryQuery.favorite = false;
        libraryStatusFilter = 'all';
        libraryLimit = LIBRARY_PAGE;
        renderActiveTab();
      });

      // Group unlinked captures by video so you can delete a whole video in one click
      const byVideo = new Map();
      for (const r of unlinked) {
        const vid = r.details.videoId || '';
        if (!vid) continue;
        if (!byVideo.has(vid)) {
          byVideo.set(vid, {
            videoId: vid,
            label: r.details.song || r.details.videoTitle || r.details.group || vid,
            ids: [],
          });
        }
        byVideo.get(vid).ids.push(r.details.id);
      }

      const updateBulkBtn = () => {
        const selectedVid = libraryScope === 'video' ? videoOf(pageVideoId || activeVideoId) : delVideoSel.value;
        const targetIds = libraryScope === 'video'
          ? unlinked.map((x) => x.details.id)
          : (selectedVid && byVideo.has(selectedVid) ? byVideo.get(selectedVid).ids : unlinked.map((x) => x.details.id));
        const usedCount = selectedVid
          ? rows.filter((x) => x.details.place !== 'library' && x.details.videoId === selectedVid).length
          : (rows.length - unlinked.length);
        const label = libraryScope === 'video'
          ? `Delete from video (${targetIds.length})`
          : (selectedVid ? `Delete video (${targetIds.length})` : `Delete all unused (${targetIds.length})`);
        bulkDelBtn.textContent = label;
        bulkDelBtn.disabled = targetIds.length === 0;
        bulkDelBtn.title = usedCount > 0
          ? `Deletes ${targetIds.length} unlinked picture${targetIds.length === 1 ? '' : 's'} (${usedCount} still used by stages)`
          : `Deletes ${targetIds.length} unlinked picture${targetIds.length === 1 ? '' : 's'}`;
      };

      if (libraryScope === 'all' && byVideo.size > 0) {
        const labelCounts = new Map();
        for (const info of byVideo.values()) labelCounts.set(info.label, (labelCounts.get(info.label) || 0) + 1);
        delVideoSel.style.display = '';
        delVideoSel.appendChild(new Option(`All videos (${unlinked.length})`, ''));
        for (const info of byVideo.values()) {
          const text = labelCounts.get(info.label) > 1 ? `${info.label} · ${info.videoId.slice(0, 6)}` : info.label;
          delVideoSel.appendChild(new Option(`${text} (${info.ids.length})`, info.videoId));
        }
        delVideoSel.addEventListener('change', () => {
          if (confirmActionKey && confirmActionKey.startsWith('bulk-del-lib-')) {
            confirmActionKey = '';
            confirmActionReset = null;
            if (confirmActionTimer !== null) {
              cancelTimer(confirmActionTimer);
              confirmActionTimer = null;
            }
          }
          updateBulkBtn();
        });
      } else {
        delVideoSel.style.display = 'none';
      }
      updateBulkBtn();

      bulkDelBtn.addEventListener('click', () => {
        const selectedVid = libraryScope === 'video' ? videoOf(pageVideoId || activeVideoId) : delVideoSel.value;
        const targetIds = libraryScope === 'video'
          ? unlinked.map((x) => x.details.id)
          : (selectedVid && byVideo.has(selectedVid) ? byVideo.get(selectedVid).ids : unlinked.map((x) => x.details.id));
        if (targetIds.length === 0) return;
        const confirmKey = `bulk-del-lib-${selectedVid || 'all'}`;
        armInlineConfirm(confirmKey, bulkDelBtn, `Confirm ${targetIds.length}?`, async () => {
          try {
            await SessionStore.deleteFrames(targetIds);
            revokeThumbIds(targetIds);
            logStatus(`Deleted ${targetIds.length} picture${targetIds.length === 1 ? '' : 's'} from Library.`, 'ok');
          } catch (err) {
            logStatus(`Bulk delete failed: ${err.message}`, 'err');
          }
          renderActiveTab();
        });
      });

      renderFiltered();
    }).catch((err) => {
      if (token !== renderToken) return;
      infoSlot.appendChild(el('div', 'muted', `Could not load captures: ${err.message}`));
    });
  }

  function renderLibraryItem(d, token) {
    const item = el('div', 'library-item');
    const img = document.createElement('img');
    img.alt = d.member || 'Capture';
    getThumbUrl(d.id).then((url) => {
      if (token === renderToken && url) img.src = url;
    }).catch(() => {});
    item.appendChild(img);
    const titleText = (d.member || (d.place === 'staging' ? 'In staging' : 'Unassigned')) + (d.favorite ? ' ♥' : '');
    const title = el('div', '', titleText);
    item.appendChild(title);
    const placeLabel = { member: 'On a stage', group: 'Group picture', skip: 'Skipped', staging: 'Unsorted' }[d.place] || 'Unused';
    const sub = el('div', 'muted', [d.group, d.song, outfitLabel({ videoId: d.sessionId, meta: d }), formatTime(d.time), placeLabel].filter(Boolean).join(' · '));
    sub.title = d.videoTitle || d.videoId;
    item.appendChild(sub);

    const acts = el('div', 'row');
    if (d.place === 'library' && session && d.videoId === videoOf(session.videoId)) {
      const useBtn = el('button', 'btn sm', '+ Staging');
      useBtn.type = 'button';
      useBtn.title = 'Put this capture back in the staging strip';
      useBtn.addEventListener('click', () => {
        if (!session || videoOf(session.videoId) !== d.videoId) return;
        if (session.staging.some((x) => x.frameId === d.id)) return;
        pushUndo('restore from Library', session);
        session.staging.unshift({ frameId: d.id, time: d.time });
        scheduleSave();
        renderActiveTab();
      });
      acts.appendChild(useBtn);
    } else if (d.place !== 'library' && d.videoId) {
      const openSessBtn = el('button', 'btn sm', 'Open');
      openSessBtn.type = 'button';
      openSessBtn.title = 'Open the stage with this picture';
      openSessBtn.addEventListener('click', () => openSavedSession(d.sessionId));
      acts.appendChild(openSessBtn);
    }
    const del = el('button', 'btn sm danger', '×');
    del.type = 'button';
    del.disabled = d.place !== 'library';
    del.title = del.disabled ? 'Used by a stage' : 'Delete this capture for good';
    del.addEventListener('click', () => {
      armInlineConfirm(`del-cap-${d.id}`, del, 'Delete?', async () => {
        try {
          await SessionStore.deleteFrames([d.id]);
          revokeThumbIds([d.id]);
        } catch (err) {
          logStatus(`Delete failed: ${err.message}`, 'err');
        }
        renderActiveTab();
      });
    });
    acts.appendChild(del);
    item.appendChild(acts);
    return item;
  }

  // =========================================================================
  // App only: photos to an external enhancer and back
  // =========================================================================
  let enhancePendingPreview = null; // { matched: [{ memberId, memberName, file, oldFrameId }], unmatched: [string] }
  let enhanceIncludeStaging = false;

  function fileStem(name) {
    return String(name || '').replace(/\.[^.]+$/, '').toLowerCase().trim();
  }

  function buildEnhanceFolderName(sess, groupName) {
    const g = groupName || 'kpop';
    const d = (sess && sess.meta && sess.meta.date) || new Date().toISOString().slice(0, 10);
    return sanitizeFilename([`kfr-enhance-${g}_${d}`, outfitLabel(sess)].filter(Boolean).join('_'));
  }

  function buildEnhanceManifest(sess, groupName, items) {
    const meta = (sess && sess.meta) || {};
    return {
      schema: 'kfr-enhance/1',
      videoId: (sess && sess.videoId) || '',
      group: groupName || '',
      song: meta.song || '',
      date: meta.date || '',
      outputSubdir: 'enhanced',
      exportedAt: new Date().toISOString(),
      items,
    };
  }

  function matchEnhancedFiles(files, sess, manifest) {
    const matched = [];
    const unmatched = [];
    if (!sess) return { matched, unmatched };
    const members = sess.order
      .map((id, idx) => ({ id, idx, m: sess.members[id] }))
      .filter((x) => x.m && x.m.name !== undefined);

    const byStem = new Map();
    const byName = new Map();
    members.forEach(({ id, idx, m }) => {
      const idxStr = String(idx + 1).padStart(2, '0');
      const safeName = sanitizeFilename(m.name).toLowerCase();
      byStem.set(`${idxStr}_${safeName}`, { memberId: id, memberName: m.name, oldFrameId: m.frameId || '' });
      if (!byName.has(safeName)) {
        byName.set(safeName, { memberId: id, memberName: m.name, oldFrameId: m.frameId || '' });
      }
    });

    const manifestByStem = new Map();
    if (manifest && Array.isArray(manifest.items)) {
      for (const item of manifest.items) {
        if (!item || !item.memberId || !sess.members[item.memberId]) continue;
        if (item.file) {
          manifestByStem.set(fileStem(item.file), {
            memberId: item.memberId,
            memberName: sess.members[item.memberId].name,
            oldFrameId: sess.members[item.memberId].frameId || '',
          });
        }
      }
    }

    const usedMembers = new Set();
    for (const file of files) {
      if (!file || !file.name) continue;
      if (file.name.toLowerCase().endsWith('.json')) continue;
      const isImg = (file.type && file.type.startsWith('image/')) || /\.(png|jpe?g|webp)$/i.test(file.name);
      if (!isImg) continue;
      const stem = fileStem(file.name);
      const hit = manifestByStem.get(stem) || byStem.get(stem) || byName.get(stem) || null;
      if (hit && !usedMembers.has(hit.memberId)) {
        usedMembers.add(hit.memberId);
        matched.push({ ...hit, file });
      } else {
        unmatched.push(file.name);
      }
    }
    return { matched, unmatched };
  }

  async function exportEnhanceBundle(includeStaging) {
    const sess = session;
    if (!sess) return;
    const r = getRosterById(sess.groupId);
    const groupName = r ? r.name : 'kpop';
    const folderName = buildEnhanceFolderName(sess, groupName);
    const items = [];
    const blobs = [];

    for (let idx = 0; idx < sess.order.length; idx++) {
      const mid = sess.order[idx];
      const m = sess.members[mid];
      if (!m || !m.frameId) continue;
      const rec = await SessionStore.getFrame(m.frameId);
      if (!rec || !(rec.blob instanceof Blob)) continue;
      const ext = extFromMime(rec.blob.type);
      const file = `${String(idx + 1).padStart(2, '0')}_${sanitizeFilename(m.name)}.${ext}`;
      const t = Number.isFinite(rec.time) ? Number(rec.time.toFixed(3)) : 0;
      const videoUrlAtTime = sess.videoId
        ? `${watchUrl(sess.videoId)}&t=${Math.floor(t)}s`
        : '';
      items.push({
        role: 'member',
        frameId: m.frameId,
        memberId: mid,
        memberName: m.name,
        file,
        time: t,
        timestamp: formatTime(t),
        videoUrlAtTime,
        crop: m.crop || null,
        width: rec.width || 0,
        height: rec.height || 0,
      });
      blobs.push({ name: file, blob: rec.blob });
    }

    if (includeStaging && Array.isArray(sess.staging)) {
      for (let i = 0; i < sess.staging.length; i++) {
        const st = sess.staging[i];
        if (!st || !st.frameId) continue;
        const rec = await SessionStore.getFrame(st.frameId);
        if (!rec || !(rec.blob instanceof Blob)) continue;
        const ext = extFromMime(rec.blob.type);
        const file = `staging_${String(i + 1).padStart(2, '0')}.${ext}`;
        const rawT = Number.isFinite(rec.time) ? rec.time : (Number.isFinite(st.time) ? st.time : 0);
        const t = Number(rawT.toFixed(3));
        const videoUrlAtTime = sess.videoId
          ? `${watchUrl(sess.videoId)}&t=${Math.floor(t)}s`
          : '';
        items.push({
          role: 'staging',
          frameId: st.frameId,
          memberId: '',
          memberName: '',
          file,
          time: t,
          timestamp: formatTime(t),
          videoUrlAtTime,
          width: rec.width || 0,
          height: rec.height || 0,
        });
        blobs.push({ name: file, blob: rec.blob });
      }
    }

    if (blobs.length === 0) {
      showDrawerToast('No photos found to export for enhancement.', 'warn');
      logStatus('No photos found to export for enhancement.', 'warn');
      return;
    }

    const manifest = buildEnhanceManifest(sess, groupName, items);
    const manifestBlob = new Blob([JSON.stringify(manifest, null, 2)], { type: 'application/json' });
    const folder = await openDestination();

    if (folder) {
      try {
        for (const entry of blobs) {
          await writeToFolder(folder, `${folderName}/${entry.name}`, entry.blob, true);
        }
        // Write manifest.json LAST so a watcher knows all images are finished writing
        await writeToFolder(folder, `${folderName}/manifest.json`, manifestBlob, true);
        showDrawerToast(`Exported ${blobs.length} photos to "${folder.name}/${folderName}".`, 'info');
        logStatus(`Enhance export saved ${blobs.length} photos to "${folder.name}/${folderName}" (write outputs to enhanced/).`, 'ok');
        return;
      } catch (err) {
        warnFolderFailed(folder, err);
      }
    }

    // Fallback: single ZIP download
    const allEntries = [...blobs, { name: 'manifest.json', blob: manifestBlob }];
    const now = new Date();
    const meta = [];
    const parts = [];
    for (const entry of allEntries) {
      const bytes = new Uint8Array(await entry.blob.arrayBuffer());
      meta.push({ name: `${folderName}/${entry.name}`, size: bytes.length, crc: crc32(bytes), date: now });
      parts.push(bytes);
    }
    const { locals, directory } = buildZipHeaders(meta);
    const zipParts = [];
    for (let i = 0; i < parts.length; i++) {
      zipParts.push(locals[i], parts[i]);
    }
    zipParts.push(directory);
    downloadBlob(new Blob(zipParts, { type: 'application/zip' }), `${folderName}.zip`);
    showDrawerToast(`Downloaded ${folderName}.zip (${blobs.length} photos).`, 'info');
    logStatus(`Enhance export downloaded ${folderName}.zip (${blobs.length} photos).`, 'ok');
  }

  async function applyEnhancedMatches(matches) {
    if (!session || !Array.isArray(matches) || matches.length === 0) return;
    const vid = session.videoId;
    pushUndo('apply enhanced photos', session);
    let applied = 0;
    for (const item of matches) {
      const member = session.members[item.memberId];
      if (!member) continue;
      try {
        const { width, height, thumbBlob } = await blobToThumbAndDims(item.file);
        const existingId = member.originalFrameId || member.frameId;
        const prevRec = existingId ? await SessionStore.getFrame(existingId) : null;
        const preservedTime = prevRec && Number.isFinite(prevRec.time) ? prevRec.time : 0;
        const newFrameId = genId('f');
        const info = currentCaptureInfo(member.name);
        info.enhanced = true;
        const frameRecord = {
          id: newFrameId,
          videoId: vid,
          time: preservedTime,
          width,
          height,
          blob: item.file,
          createdAt: Date.now(),
          info,
        };
        await SessionStore.putFrameAndThumb(frameRecord, thumbBlob);
        if (!session || session.videoId !== vid || !session.members[item.memberId]) continue;
        const cur = session.members[item.memberId];
        if (!cur.originalFrameId && cur.frameId) {
          cur.originalFrameId = cur.frameId;
        }
        tradePicture(session, cur.frameId, newFrameId);
        cur.frameId = newFrameId;
        applied++;
      } catch (err) {
        logStatus(`Could not import ${item.file.name} for ${item.memberName}: ${err.message}`, 'warn');
      }
    }
    enhancePendingPreview = null;
    if (applied > 0) {
      await saveSessionNow(false);
      showDrawerToast(`Applied ${applied} enhanced photo${applied === 1 ? '' : 's'}.`, 'info');
      logStatus(`Applied ${applied} enhanced photo${applied === 1 ? '' : 's'}. Originals kept for Revert.`, 'ok');
    }
    renderActiveTab();
  }

  function revertEnhancedOriginals() {
    if (!session) return;
    const revertible = session.order
      .map((id) => session.members[id])
      .filter((m) => m && m.originalFrameId);
    if (revertible.length === 0) return;
    pushUndo('revert enhanced photos', session);
    for (const m of revertible) {
      tradePicture(session, m.frameId, m.originalFrameId);
      m.frameId = m.originalFrameId;
      delete m.originalFrameId;
    }
    scheduleSave();
    showDrawerToast(`Reverted ${revertible.length} photo${revertible.length === 1 ? '' : 's'} to original.`, 'info');
    logStatus(`Reverted ${revertible.length} photo${revertible.length === 1 ? '' : 's'} to original captures.`, 'ok');
    renderActiveTab();
  }

  function renderEnhanceCard() {
    const details = document.createElement('details');
    details.className = 'kfr-details card';
    const revertCount = session
      ? session.order.map((id) => session.members[id]).filter((m) => m && m.originalFrameId).length
      : 0;
    if (enhancePendingPreview || revertCount > 0) details.open = true;
    details.appendChild(el('summary', '', 'Enhance in another app'));
    const body = el('div', 'kfr-details-body');
    body.appendChild(
      el(
        'div',
        'muted',
        'Exports kfr-enhance-<group>_<date>/ (manifest.json written last). Have your enhancer write outputs into its enhanced/ subfolder with matching filenames.'
      )
    );
    body.appendChild(
      makeCheckbox('Include staging photos in export', enhanceIncludeStaging, (on) => {
        enhanceIncludeStaging = on;
      })
    );

    const row = el('div', 'row');
    const expBtn = el('button', 'btn sm primary', 'Export for Enhance');
    expBtn.type = 'button';
    expBtn.addEventListener('click', () => {
      expBtn.disabled = true;
      exportEnhanceBundle(enhanceIncludeStaging)
        .catch((err) => logStatus(`Enhance export failed: ${err.message}`, 'err'))
        .finally(() => {
          if (expBtn.isConnected) expBtn.disabled = false;
        });
    });
    row.appendChild(expBtn);

    const handlePickedFiles = async (rawFiles) => {
      const files = Array.isArray(rawFiles) ? rawFiles : Array.from(rawFiles || []);
      if (files.length === 0) return;
      let manifest = null;
      const manifestFile = files.find((f) => f.name.toLowerCase() === 'manifest.json');
      if (manifestFile) {
        try {
          manifest = JSON.parse(await manifestFile.text());
        } catch (_) { /* ignore bad manifest */ }
      }
      // If the user picked the parent kfr-enhance-* folder instead of enhanced/, prefer files inside enhanced/
      const inEnhanced = files.filter((f) => {
        const rel = String(f.webkitRelativePath || '').replace(/\\/g, '/').toLowerCase();
        return rel.includes('/enhanced/');
      });
      const imgCandidates = inEnhanced.length > 0 ? inEnhanced : files;
      enhancePendingPreview = matchEnhancedFiles(imgCandidates, session, manifest);
      renderActiveTab();
    };

    const folderInp = document.createElement('input');
    folderInp.type = 'file';
    folderInp.multiple = true;
    folderInp.setAttribute('webkitdirectory', '');
    folderInp.style.display = 'none';
    folderInp.addEventListener('change', () => {
      const picked = Array.from(folderInp.files || []);
      folderInp.value = '';
      handlePickedFiles(picked);
    });

    const filesInp = document.createElement('input');
    filesInp.type = 'file';
    filesInp.multiple = true;
    filesInp.accept = 'image/*,application/json';
    filesInp.style.display = 'none';
    filesInp.addEventListener('change', () => {
      const picked = Array.from(filesInp.files || []);
      filesInp.value = '';
      handlePickedFiles(picked);
    });

    if (canChooseFolder()) {
      const checkBtn = el('button', 'btn sm', 'Check enhanced/');
      checkBtn.type = 'button';
      checkBtn.title = 'Read enhanced/ directly from your saved export folder (Chrome/Edge)';
      checkBtn.addEventListener('click', async () => {
        const sess = session;
        if (!sess) return;
        checkBtn.disabled = true;
        try {
          const folder = await loadFolder();
          if (!folder) {
            showDrawerToast('Choose a folder first, or use Import enhanced/.', 'warn');
            return;
          }
          const perm = await folder.requestPermission({ mode: 'read' });
          if (perm !== 'granted') {
            showDrawerToast('Folder read permission denied.', 'warn');
            return;
          }
          if (!session || session.videoId !== sess.videoId) return;
          const r = getRosterById(sess.groupId);
          const groupName = r ? r.name : 'kpop';
          const folderName = buildEnhanceFolderName(sess, groupName);
          let expDir;
          try {
            expDir = await folder.getDirectoryHandle(folderName);
          } catch (_) {
            showDrawerToast(`No "${folderName}" folder found in "${folder.name}".`, 'warn');
            return;
          }
          let manifest = null;
          try {
            const mh = await expDir.getFileHandle('manifest.json');
            manifest = JSON.parse(await (await mh.getFile()).text());
          } catch (_) { /* optional */ }
          let enhDir;
          try {
            enhDir = await expDir.getDirectoryHandle('enhanced');
          } catch (_) {
            showDrawerToast(`No enhanced/ subfolder inside "${folderName}" yet.`, 'warn');
            return;
          }
          const picked = [];
          for await (const [, handle] of enhDir.entries()) {
            if (handle.kind === 'file') picked.push(await handle.getFile());
          }
          if (!session || session.videoId !== sess.videoId) return;
          enhancePendingPreview = matchEnhancedFiles(picked, sess, manifest);
          renderActiveTab();
        } catch (err) {
          logStatus(`Check enhanced/ failed: ${err.message}`, 'err');
        } finally {
          if (checkBtn.isConnected) checkBtn.disabled = false;
        }
      });
      row.appendChild(checkBtn);
    }

    const impFolderBtn = el('button', 'btn sm', 'Import enhanced/');
    impFolderBtn.type = 'button';
    impFolderBtn.title = 'Pick the enhanced/ folder produced by your enhancer app';
    impFolderBtn.addEventListener('click', () => folderInp.click());
    row.appendChild(impFolderBtn);

    const impFilesBtn = el('button', 'btn sm', 'Pick images…');
    impFilesBtn.type = 'button';
    impFilesBtn.title = 'Pick enhanced image files (and optional manifest.json)';
    impFilesBtn.addEventListener('click', () => filesInp.click());
    row.appendChild(impFilesBtn);

    if (revertCount > 0) {
      const revBtn = el('button', 'btn sm danger', `Revert originals (${revertCount})`);
      revBtn.type = 'button';
      revBtn.addEventListener('click', () => {
        armInlineConfirm('revert-enhanced-all', revBtn, `Revert originals (${revertCount})`, revertEnhancedOriginals);
      });
      row.appendChild(revBtn);
    }

    body.append(row, folderInp, filesInp);

    if (enhancePendingPreview) {
      const prev = el('div', 'card');
      prev.style.padding = '8px';
      const { matched, unmatched } = enhancePendingPreview;
      prev.appendChild(el('strong', '', `Ready to apply: ${matched.length} matched${unmatched.length ? ` · ${unmatched.length} unmatched` : ''}`));
      for (const m of matched) {
        prev.appendChild(el('div', 'muted', `${m.memberName} ← ${m.file.name}`));
      }
      if (unmatched.length > 0) {
        prev.appendChild(el('div', 'muted', `Skipped (unmatched): ${unmatched.join(', ')}`));
      }
      const pRow = el('div', 'row');
      pRow.style.marginTop = '6px';
      const applyBtn = el('button', 'btn sm primary', `Apply ${matched.length} Enhanced`);
      applyBtn.type = 'button';
      applyBtn.disabled = matched.length === 0;
      applyBtn.addEventListener('click', () => {
        applyBtn.disabled = true;
        applyEnhancedMatches(matched).catch((err) => logStatus(`Import failed: ${err.message}`, 'err'));
      });
      const clrBtn = el('button', 'btn sm', 'Clear');
      clrBtn.type = 'button';
      clrBtn.addEventListener('click', () => {
        enhancePendingPreview = null;
        renderActiveTab();
      });
      pRow.append(applyBtn, clrBtn);
      prev.appendChild(pRow);
      body.appendChild(prev);
    }

    details.appendChild(body);
    return details;
  }

  // =========================================================================
  // App only: changing saved stages, stats and comparisons
  // =========================================================================
  async function togglePinned(videoId) {
    if (session && session.videoId === videoId) {
      pushUndo(session.pinned ? 'unpin' : 'pin', session);
      session.pinned = !session.pinned;
      scheduleSave();
      renderActiveTab();
      return;
    }
    try {
      const stored = await SessionStore.getSession(videoId);
      if (!stored) return;
      const res = await SessionStore.saveSessionWithRevision({ ...stored, pinned: !stored.pinned }, stored.revision, false);
      if (res && res.conflict) logStatus('Another window changed that stage. Try again.', 'warn');
    } catch (err) {
      logStatus(`Could not update pin: ${err.message}`, 'err');
    }
    renderActiveTab();
  }

  async function deleteSavedSession(s) {
    const stored = (await SessionStore.getSession(s.videoId)) || s;
    const allIds = await SessionStore.listAllFrameIds();
    const unrelated = new Set(findOrphanFrameIds([stored], allIds));
    const ownIds = allIds.filter((id) => !unrelated.has(id));
    const keptIds = ownIds.filter((id) => settings.keepAllCaptures || isKeptFrameId(id));
    const removeIds = ownIds.filter((id) => !keptIds.includes(id));
    // Kept images stay in All pictures, so copy the session's details onto them first
    const roster = getRosterById(stored.groupId);
    for (const id of keptIds) {
      const frame = await SessionStore.getFrame(id);
      if (!frame) continue;
      const { group, song, show, date, videoTitle, member, score, tags, note, favorite, crop } =
        describeCapture(frame, stored, roster ? roster.name : '');
      await SessionStore.updateFrameInfo(id, { group, song, show, date, videoTitle, member, score, tags, note, favorite, crop });
    }
    await SessionStore.deleteSession(s.videoId);
    await SessionStore.deleteFrames(removeIds);
    revokeThumbIds(removeIds);
    if (keptIds.length > 0) logStatus(`Stage deleted. ${plural(keptIds.length, 'picture')} kept in All pictures.`, 'info');
    const isActive = s.videoId === activeVideoId;
    await cleanUpStorage(isActive ? '' : activeVideoId, isActive ? undefined : collectUndoFrameIds());
    if (isActive) await loadVideoSession(pageVideoId, { skipFlush: true, latest: true });
    else {
      videoOutfits = videoOutfits.filter((id) => id !== s.videoId);
      renderActiveTab();
    }
  }

  let statsGroupFilter = '';
  let statsEraFilter = '';
  let statsSelectedMember = '';
  let compareIds = [];
  let compareMemberFilter = '';

  function makeEmptyState(message, btnLabel, onClick) {
    const card = el('div', 'card empty-state');
    card.appendChild(el('div', 'muted', message));
    if (btnLabel && typeof onClick === 'function') {
      const b = el('button', 'btn sm', btnLabel);
      b.type = 'button';
      b.addEventListener('click', onClick);
      card.appendChild(b);
    }
    return card;
  }

  function renderHistoryStats(rows, groupNames, token) {
    if (rows.length === 0) {
      bodyEl.appendChild(makeEmptyState('Rate a few outfits first. Averages and rankings show up here.', 'Go to Stages', () => {
        activeTab = 'home';
        renderActiveTab();
      }));
      return;
    }
    const groups = [...new Set(rows.map((s) => s.groupId).filter(Boolean))].sort((a, b) =>
      (groupNames[a] || a).localeCompare(groupNames[b] || b)
    );
    if (statsGroupFilter && !groups.includes(statsGroupFilter)) statsGroupFilter = '';

    const eraStats = computeEraStats(rows, statsGroupFilter);
    const eraNames = eraStats.map((e) => e.era);
    if (statsEraFilter && !eraNames.some((n) => n.toLowerCase() === statsEraFilter.toLowerCase())) {
      statsEraFilter = '';
    }
    const filteredRows = statsEraFilter
      ? rows.filter((s) => s.meta && typeof s.meta.era === 'string' && s.meta.era.trim().toLowerCase() === statsEraFilter.toLowerCase())
      : rows;

    const filterCard = el('div', 'card');
    const stats = computeHistoryStats(filteredRows, statsGroupFilter);
    const groupLabel = [
      statsGroupFilter ? (groupNames[statsGroupFilter] || statsGroupFilter) : 'All groups',
      statsEraFilter || '',
    ].filter(Boolean).join(' · ');
    const filterRow = el('div', 'row');
    const lbl = el('label', 'field', 'Filter by group');
    lbl.style.flex = '1';
    const sel = document.createElement('select');
    sel.appendChild(new Option('All groups', ''));
    for (const gid of groups) sel.appendChild(new Option(groupNames[gid] || gid, gid));
    sel.value = statsGroupFilter;
    sel.addEventListener('change', () => {
      statsGroupFilter = sel.value;
      renderActiveTab();
    });
    lbl.appendChild(sel);
    filterRow.appendChild(lbl);

    if (eraNames.length > 0) {
      const eLbl = el('label', 'field', 'Filter by era');
      eLbl.style.flex = '1';
      const eSel = document.createElement('select');
      eSel.appendChild(new Option('All eras', ''));
      for (const name of eraNames) eSel.appendChild(new Option(name, name));
      eSel.value = statsEraFilter;
      eSel.addEventListener('change', () => {
        statsEraFilter = eSel.value;
        renderActiveTab();
      });
      eLbl.appendChild(eSel);
      filterRow.appendChild(eLbl);
    }

    const fileSuffix = `${statsGroupFilter || 'all'}${statsEraFilter ? `_${statsEraFilter}` : ''}`;
    const exportCsvBtn = el('button', 'btn sm', 'Export CSV');
    exportCsvBtn.type = 'button';
    exportCsvBtn.addEventListener('click', () => {
      const csv = buildStatsCsv(stats, groupLabel);
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
      const fname = `${sanitizeFilename(`kpop_fit_stats_${fileSuffix}`)}.csv`;
      downloadBlob(blob, fname);
      logStatus(`Exported stats CSV (${fname}).`, 'ok');
    });
    const exportJsonBtn = el('button', 'btn sm', 'Export JSON');
    exportJsonBtn.type = 'button';
    exportJsonBtn.addEventListener('click', () => {
      const payload = JSON.stringify({
        exportedAt: new Date().toISOString(),
        groupFilter: statsGroupFilter || null,
        eraFilter: statsEraFilter || null,
        groupLabel,
        ...stats,
      }, null, 2);
      const blob = new Blob([payload], { type: 'application/json;charset=utf-8' });
      const fname = `${sanitizeFilename(`kpop_fit_stats_${fileSuffix}`)}.json`;
      downloadBlob(blob, fname);
      logStatus(`Exported stats JSON (${fname}).`, 'ok');
    });
    const btnWrap = el('div', 'row');
    btnWrap.style.alignSelf = 'flex-end';
    btnWrap.append(exportCsvBtn, exportJsonBtn);
    filterRow.appendChild(btnWrap);
    filterCard.appendChild(filterRow);
    bodyEl.appendChild(filterCard);
    const kpiGrid = el('div', 'kpi-grid');
    const kpis = [
      [String(stats.sessionCount), 'Stages'],
      [String(stats.ratedCount), 'Rated Fits'],
      [stats.overallAvg !== null ? stats.overallAvg.toFixed(1) : '—', 'Overall Avg'],
      [stats.topTags[0] ? stats.topTags[0].tag : '—', 'Top Tag'],
    ];
    for (const [val, label] of kpis) {
      const k = el('div', 'kpi-card');
      k.append(el('div', 'kpi-val', val), el('div', 'kpi-lbl', label));
      kpiGrid.appendChild(k);
    }
    bodyEl.appendChild(kpiGrid);

    const statsGrid = el('div', 'stats-grid');
    const dist = computeTierDistribution(filteredRows, statsGroupFilter);
    if (dist.total > 0) {
      const distCard = el('div', 'card');
      distCard.appendChild(el('strong', '', 'Tier Distribution'));
      for (const tier of ['S', 'A', 'B', 'C', 'D']) {
        const count = dist[tier];
        const pct = Math.round((count / dist.total) * 100);
        const row = el('div', 'stat-row');
        const head = el('div', 'stat-head');
        head.append(
          el('span', `tier-pill tier-${tier.toLowerCase()}`, tier),
          el('span', 'muted', `${count} (${pct}%)`)
        );
        const track = el('div', 'stat-bar-track');
        const fill = el('div', `stat-bar-fill tier-${tier.toLowerCase()}`);
        fill.style.width = `${count > 0 ? Math.max(4, pct) : 0}%`;
        track.appendChild(fill);
        row.append(head, track);
        distCard.appendChild(row);
      }
      statsGrid.appendChild(distCard);
    }

    if (stats.topTags.length > 0) {
      const tagCard = el('div', 'card');
      tagCard.appendChild(el('strong', '', 'Most-Used Tags'));
      const maxC = stats.topTags[0].count;
      for (const t of stats.topTags.slice(0, 10)) {
        const row = el('div', 'stat-row');
        const head = el('div', 'stat-head');
        head.append(el('span', '', t.tag), el('span', 'muted', `${t.count}`));
        const track = el('div', 'stat-bar-track');
        const fill = el('div', 'stat-bar-fill tag-fill');
        fill.style.width = `${Math.max(8, Math.round((t.count / maxC) * 100))}%`;
        track.appendChild(fill);
        row.append(head, track);
        tagCard.appendChild(row);
      }
      statsGrid.appendChild(tagCard);
    }
    if (statsGrid.children.length > 0) bodyEl.appendChild(statsGrid);

    if (eraStats.length > 0) {
      const eraCard = el('div', 'card');
      eraCard.appendChild(el('strong', '', 'Best Eras (click to filter)'));
      for (const e of eraStats.slice(0, 12)) {
        const active = statsEraFilter.toLowerCase() === e.era.toLowerCase();
        const eBtn = el('button', `stat-row-btn ${active ? 'active' : ''}`);
        eBtn.type = 'button';
        eBtn.addEventListener('click', () => {
          statsEraFilter = active ? '' : e.era;
          renderActiveTab();
        });
        const row = el('div', 'stat-row');
        const head = el('div', 'stat-head');
        const left = el('span', '', `${e.era} (${e.sessionCount} ${e.sessionCount === 1 ? 'stage' : 'stages'})`);
        const tier = e.avg !== null ? scoreToTier(e.avg) : 'D';
        const right = el('span', 'row');
        if (e.avg !== null) {
          right.append(
            el('span', `tier-pill tier-${tier.toLowerCase()}`, tier),
            el('span', 'stat-num', e.avg.toFixed(2))
          );
        } else {
          right.appendChild(el('span', 'muted', 'Unrated'));
        }
        head.append(left, right);
        const track = el('div', 'stat-bar-track');
        const fill = el('div', `stat-bar-fill tier-${tier.toLowerCase()}`);
        fill.style.width = `${e.avg !== null ? clamp(e.avg * 10, 6, 100) : 0}%`;
        track.appendChild(fill);
        row.append(head, track);
        if (e.topMember) row.appendChild(el('div', 'muted', `Top: ${e.topMember}`));
        eBtn.appendChild(row);
        eraCard.appendChild(eBtn);
      }
      bodyEl.appendChild(eraCard);
    }

    const lbCard = el('div', 'card');
    lbCard.appendChild(el('strong', '', 'Member Leaderboard (click for Top 3 fits)'));
    if (statsSelectedMember && !stats.members.some((m) => m.name === statsSelectedMember)) {
      statsSelectedMember = '';
    }
    if (stats.members.length === 0) {
      lbCard.appendChild(el('div', 'muted', 'No scored outfits yet for this filter.'));
    } else {
      for (const m of stats.members.slice(0, 20)) {
        const isSelected = statsSelectedMember === m.name;
        const rowBtn = el('button', `stat-row-btn ${isSelected ? 'active' : ''}`);
        rowBtn.type = 'button';
        rowBtn.addEventListener('click', () => {
          statsSelectedMember = isSelected ? '' : m.name;
          renderActiveTab();
        });
        const row = el('div', 'stat-row');
        const head = el('div', 'stat-head');
        const left = el('span', '', `${isSelected ? '▾ ' : '▸ '}${m.name}${m.mvpCount > 0 ? `  👑${m.mvpCount}` : ''}`);
        const tier = scoreToTier(m.avg);
        const right = el('span', 'row');
        const pill = el('span', `tier-pill tier-${tier.toLowerCase()}`, tier);
        right.append(pill, el('span', 'stat-num', `${m.avg.toFixed(2)} (${m.count})`));
        head.append(left, right);
        const track = el('div', 'stat-bar-track');
        const fill = el('div', `stat-bar-fill tier-${tier.toLowerCase()}`);
        fill.style.width = `${clamp(m.avg * 10, 6, 100)}%`;
        track.appendChild(fill);
        row.append(head, track);
        rowBtn.appendChild(row);
        lbCard.appendChild(rowBtn);

        if (isSelected) {
          const best = getMemberBestFits(filteredRows, m.name, statsGroupFilter, 3);
          if (best.length > 0) {
            const gallery = el('div', 'best-gallery');
            for (const fit of best) {
              const tile = el('div', 'best-tile');
              if (fit.frameId) {
                const im = document.createElement('img');
                im.className = 'best-thumb';
                im.alt = `${m.name} ${fit.song || ''}`;
                getThumbUrl(fit.frameId).then((url) => {
                  if (token === renderToken && url) im.src = url;
                }).catch(() => {});
                tile.appendChild(im);
              } else {
                tile.appendChild(el('div', 'best-thumb cmp-empty', 'No photo'));
              }
              const sHead = el('div', 'stat-head');
              sHead.append(
                el('span', `tier-pill tier-${(fit.tier || 'd').toLowerCase()}`, `${fit.score.toFixed(1)} ${fit.tier || ''}`),
                el('span', 'muted', fit.date || '')
              );
              tile.appendChild(sHead);
              tile.appendChild(el('div', 'muted', [fit.song || fit.show || videoOf(fit.videoId), outfitLabel(fit), fit.favorite ? '♥' : ''].filter(Boolean).join(' · ')));
              const openFit = el('button', 'btn sm', 'Open');
              openFit.type = 'button';
              openFit.addEventListener('click', (e) => {
                e.stopPropagation();
                openSavedSession(fit.videoId);
              });
              tile.appendChild(openFit);
              gallery.appendChild(tile);
            }
            lbCard.appendChild(gallery);
          }
        }
      }
    }
    bodyEl.appendChild(lbCard);
  }

  // Swaps a thumbnail for the full picture once that has loaded
  async function sharpen(img, frameId) {
    const frame = await SessionStore.getFrame(frameId);
    if (!frame || !(frame.blob instanceof Blob) || !img.isConnected) return;
    const url = makeObjectUrl(frame.blob);
    const full = new Image();
    full.src = url;
    await full.decode().catch(() => {});
    img.addEventListener('load', () => revokeObjectUrl(url), { once: true });
    img.src = url;
  }

  function renderHistoryCompare(rows, groupNames, token) {
    if (rows.length < 2) {
      bodyEl.appendChild(makeEmptyState('With two stages or more, you can compare the outfits side by side here.', 'Go to Stages', () => {
        activeTab = 'home';
        renderActiveTab();
      }));
      return;
    }
    const validSet = new Set(rows.map((s) => s.videoId));
    compareIds = compareIds.filter((id) => validSet.has(id)).slice(0, 3);
    if (compareIds.length < 2) {
      const sorted = [...rows].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      // Reverse to oldest -> newest so score deltas and Biggest shift point forward in time
      compareIds = sorted.slice(0, 2).reverse().map((s) => s.videoId);
    }

    const pickCard = el('div', 'card');
    pickCard.appendChild(el('strong', '', 'Pick 2 or 3 stages to compare'));
    const picker = el('div', 'cmp-picker');
    const byId = new Map(rows.map((s) => [s.videoId, s]));
    for (const s of rows) {
      const label = [(s.meta && s.meta.song) || groupNames[s.groupId] || videoOf(s.videoId), outfitLabel(s), s.meta && s.meta.date].filter(Boolean).join(' · ');
      const active = compareIds.includes(s.videoId);
      const chip = el('button', `cmp-chip ${active ? 'active' : ''}`, label);
      chip.type = 'button';
      chip.addEventListener('click', () => {
        if (compareIds.includes(s.videoId)) {
          if (compareIds.length <= 1) return;
          compareIds = compareIds.filter((id) => id !== s.videoId);
        } else {
          if (compareIds.length >= 3) compareIds.shift();
          compareIds.push(s.videoId);
        }
        renderActiveTab();
      });
      picker.appendChild(chip);
    }
    pickCard.appendChild(picker);

    const selected = compareIds.map((id) => byId.get(id)).filter(Boolean);
    const memberNames = [...new Set(selected.flatMap((s) => Object.values(s.members).map((m) => m.name)).filter(Boolean))].sort((a, b) =>
      a.localeCompare(b)
    );
    if (compareMemberFilter && !memberNames.includes(compareMemberFilter)) compareMemberFilter = '';

    const ctrlRow = el('div', 'row');
    const mSel = document.createElement('select');
    mSel.style.flex = '1 1 160px';
    mSel.style.width = 'auto';
    mSel.setAttribute('aria-label', 'Member to compare');
    mSel.appendChild(new Option('All members', ''));
    for (const n of memberNames) mSel.appendChild(new Option(n, n));
    mSel.value = compareMemberFilter;
    mSel.addEventListener('change', () => {
      compareMemberFilter = mSel.value;
      renderActiveTab();
    });
    const copyCmp = el('button', 'btn sm', 'Copy Summary');
    copyCmp.type = 'button';
    copyCmp.addEventListener('click', () => {
      const lines = selected.map((s) => {
        const title = [groupNames[s.groupId] || '', (s.meta && s.meta.song) || videoOf(s.videoId), outfitLabel(s), s.meta && s.meta.show, s.meta && s.meta.date].filter(Boolean).join(' · ');
        const ms = (s.order || []).map((id) => s.members[id]).filter(Boolean)
          .filter((m) => !compareMemberFilter || m.name === compareMemberFilter);
        const body = ms.map((m) => `  - ${m.name}: ${m.score !== null && typeof m.score === 'number' ? `${m.score.toFixed(1)} (${scoreToTier(m.score)})` : '—'}${(m.tags || []).length ? ` [${m.tags.join(', ')}]` : ''}`).join('\n');
        return `### ${title}\n${body}`;
      }).join('\n\n');
      const win = isPopoutOpen() ? popoutWindow : window;
      if (win.navigator.clipboard && typeof win.navigator.clipboard.writeText === 'function') {
        win.navigator.clipboard.writeText(lines)
          .then(() => logStatus('Copied comparison summary to clipboard.', 'ok'))
          .catch((err) => logStatus(`Copy failed: ${err.message}`, 'err'));
      } else {
        logStatus('Clipboard text API unavailable in this browser.', 'warn');
      }
    });
    const latestTwoBtn = el('button', 'btn sm', 'Latest 2');
    latestTwoBtn.type = 'button';
    latestTwoBtn.title = 'Compare the 2 most recently changed stages';
    latestTwoBtn.addEventListener('click', () => {
      const sorted = [...rows].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      // Reverse to oldest -> newest so score deltas and Biggest shift point forward in time
      compareIds = sorted.slice(0, 2).reverse().map((s) => s.videoId);
      renderActiveTab();
    });
    const exportCmpPng = el('button', 'btn sm primary', 'Export PNG');
    exportCmpPng.type = 'button';
    exportCmpPng.disabled = selected.length < 2;
    exportCmpPng.title = 'Save side-by-side comparison as a shareable PNG';
    exportCmpPng.addEventListener('click', async () => {
      try {
        const canvas = await renderCompareCard(selected, groupNames, compareMemberFilter, settings);
        const blob = await canvasToBlob(canvas, 'image/png', 1);
        const namePart = compareMemberFilter || selected.map((s) => [(s.meta && s.meta.song) || videoOf(s.videoId), outfitLabel(s)].filter(Boolean).join(' ')).join('_vs_');
        const fname = `${sanitizeFilename(`compare_${namePart}`)}.png`;
        try {
          const folder = await openDestination();
          logStatus(`Saved comparison PNG to ${await saveFile(folder, blob, fname)}.`, 'ok');
        } catch (_) {
          downloadBlob(blob, fname);
          logStatus(`Downloaded comparison PNG (${fname}).`, 'ok');
        }
      } catch (err) {
        logStatus(`Compare PNG failed: ${err.message}`, 'err');
      }
    });

    ctrlRow.append(mSel, latestTwoBtn);
    const lastSame = session ? findLastSameGroupSession(rows, session) : null;
    if (lastSame && rows.some((r) => r.videoId === session.videoId)) {
      const vsLastBtn = el('button', 'btn sm', 'vs Last');
      vsLastBtn.type = 'button';
      vsLastBtn.title = 'Compare the open stage with the previous saved stage of this group';
      vsLastBtn.addEventListener('click', () => {
        compareIds = [lastSame.videoId, session.videoId];
        renderActiveTab();
      });
      ctrlRow.appendChild(vsLastBtn);
    }
    ctrlRow.append(copyCmp, exportCmpPng);
    pickCard.appendChild(ctrlRow);
    bodyEl.appendChild(pickCard);

    const cmpSummary = summarizeComparison(selected, compareMemberFilter);
    if (cmpSummary) {
      const sumCard = el('div', 'card row');
      sumCard.style.justifyContent = 'space-between';
      const jumpDiff = cmpSummary.biggest.diff;
      const jumpCls = jumpDiff > 0 ? 'up' : jumpDiff < 0 ? 'down' : 'flat';
      const jumpTxt = jumpDiff > 0 ? `+${jumpDiff.toFixed(1)}` : jumpDiff.toFixed(1);
      const left = el('span', 'row');
      left.style.gap = '6px';
      left.append(
        el('span', 'muted', 'Biggest shift:'),
        el('strong', '', cmpSummary.biggest.name),
        el('span', `delta-pill delta-${jumpCls}`, jumpTxt)
      );
      const avgShiftTxt = cmpSummary.avgShift > 0 ? `+${cmpSummary.avgShift.toFixed(2)}` : cmpSummary.avgShift.toFixed(2);
      const avgShiftCls = cmpSummary.avgShift > 0 ? 'up' : cmpSummary.avgShift < 0 ? 'down' : 'flat';
      const right = el('span', 'row');
      right.style.gap = '6px';
      right.append(
        el('span', 'muted', 'Avg shift:'),
        el('span', `delta-pill delta-${avgShiftCls}`, avgShiftTxt)
      );
      sumCard.append(left, right);
      bodyEl.appendChild(sumCard);
    }

    const columns = `repeat(${selected.length}, minmax(0, 1fr))`;
    const headRow = el('div', 'cmp-grid cmp-heads');
    headRow.style.gridTemplateColumns = columns;
    for (const s of selected) {
      const hdr = el('div', 'cmp-hdr');
      hdr.appendChild(el('strong', '', [(s.meta && s.meta.song) || groupNames[s.groupId] || videoOf(s.videoId), outfitLabel(s)].filter(Boolean).join(' · ')));
      hdr.appendChild(el('div', 'muted', [s.meta && s.meta.show, s.meta && s.meta.date].filter(Boolean).join(' · ') || '—'));
      headRow.appendChild(hdr);
    }
    bodyEl.appendChild(headRow);

    const grid = el('div', 'cmp-grid');
    grid.style.gridTemplateColumns = columns;
    for (const row of alignCompareRows(selected, compareMemberFilter)) {
      row.forEach((m, colIdx) => {
        if (!m) {
          grid.appendChild(el('div', 'cmp-tile cmp-empty', 'Not in this stage'));
          return;
        }
        const tile = el('div', 'cmp-tile');
        if (m.frameId) {
          const img = document.createElement('img');
          img.className = 'cmp-thumb';
          img.alt = m.name;
          getThumbUrl(m.frameId).then((url) => {
            if (token !== renderToken || !url) return;
            img.src = url;
            sharpen(img, m.frameId);
          }).catch(() => {});
          tile.appendChild(img);
        } else {
          tile.appendChild(el('div', 'cmp-thumb cmp-empty', 'No photo'));
        }
        const info = el('div', 'cmp-info');
        const top = el('div', 'stat-head');
        top.appendChild(el('span', '', m.name));
        if (m.score !== null && typeof m.score === 'number') {
          const t = scoreToTier(m.score);
          const badges = el('span', 'row');
          badges.style.gap = '2px';
          badges.appendChild(el('span', `tier-pill tier-${t.toLowerCase()}`, `${m.score.toFixed(1)} ${t}`));
          const delta = compareCellDelta(row, colIdx);
          if (delta) badges.appendChild(el('span', `delta-pill delta-${delta.cls}`, delta.text));
          top.appendChild(badges);
        }
        info.appendChild(top);
        if (Array.isArray(m.tags) && m.tags.length > 0) {
          info.appendChild(el('div', 'muted', m.tags.join(' · ')));
        }
        if (m.note) info.appendChild(el('div', 'muted', m.note));
        tile.appendChild(info);
        grid.appendChild(tile);
      });
    }
    bodyEl.appendChild(grid);
  }

  // =========================================================================
  // App only: the Captures page (top fits, side by side, timelines), in three layouts
  // =========================================================================
  const CAPTURE_VIEWS = [['top', 'Top fits'], ['sides', 'Side by side'], ['time', 'Timelines']];
  const CAPTURE_PAGE = 60; // Fits shown before "Show more". Fills whole pages of the photocard binder.
  const captureState = { view: 'top', tag: null, groupId: '', limit: CAPTURE_PAGE, left: '', right: '', person: '' };

  // Like el(), with children. Empty ones are left out.
  function elWith(tag, className, ...children) {
    const node = el(tag, className);
    node.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== ''));
    return node;
  }

  function capturesLayoutName() {
    if (settings.capturesLayout !== 'auto') return settings.capturesLayout;
    return panelLookName() === 'classic' ? 'lookbook' : panelLookName();
  }

  // --- Photos: drawn from the full picture, at the size they are shown, once they are near the screen ---
  let capturePhotos = null; // The page's observers, replaced on every visit

  function startCapturePhotos() {
    if (capturePhotos) capturePhotos.stop();
    const fits = new Map(); // canvas -> fit
    const waiting = [];
    let busy = 0;

    const paint = async (canvas) => {
      const frame = await SessionStore.getFrame(fits.get(canvas).frameId);
      if (!frame || !(frame.blob instanceof Blob)) throw new Error('missing');
      const picture = await createImageBitmap(frame.blob);
      const w = canvas.clientWidth;
      const height = canvas.clientHeight;
      if (w && height) {
        const scale = window.devicePixelRatio || 1;
        const r = sourceRect(picture.width, picture.height, w / height, fits.get(canvas).crop);
        canvas.width = Math.round(w * scale);
        canvas.height = Math.round(height * scale);
        const ctx = canvas.getContext('2d');
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(picture, r.sx, r.sy, r.sw, r.sh, 0, 0, canvas.width, canvas.height);
        canvas.dataset.drawn = `${w}x${height}`;
      }
      picture.close();
    };
    const next = () => {
      while (busy < 3 && waiting.length) {
        const canvas = waiting.shift();
        if (!canvas.isConnected) continue;
        busy++;
        paint(canvas)
          .catch(() => canvas.replaceWith(el('span', 'cap-nophoto', 'Photo can’t be shown')))
          .finally(() => {
            busy--;
            next();
          });
      }
    };
    const near = new IntersectionObserver((entries) => {
      for (const { target, isIntersecting } of entries) {
        if (!isIntersecting) continue;
        near.unobserve(target);
        waiting.push(target);
      }
      next();
    }, { root: bodyEl, rootMargin: '600px' });
    // A window that changes size needs its photos cut again
    let resizeTimer = null;
    const resized = new ResizeObserver(() => {
      if (resizeTimer !== null) cancelTimer(resizeTimer);
      resizeTimer = trackTimeout(() => {
        for (const canvas of fits.keys()) {
          const { drawn } = canvas.dataset;
          if (drawn && drawn !== `${canvas.clientWidth}x${canvas.clientHeight}`) near.observe(canvas);
        }
      }, 200);
    });
    resized.observe(bodyEl);

    capturePhotos = {
      add(canvas, fit) {
        fits.set(canvas, fit);
        near.observe(canvas);
      },
      clear() {
        near.disconnect();
        fits.clear();
        waiting.length = 0;
      },
      stop() {
        this.clear();
        resized.disconnect();
      },
    };
  }

  // A photo that opens its session
  function capPhoto(fit, className) {
    if (!fit || !fit.frameId) return elWith('div', `cap-photo ${className}`, el('span', 'cap-nophoto', fit ? 'No photo' : 'Not on this stage'));
    const canvas = document.createElement('canvas');
    const btn = elWith('button', `cap-photo ${className}`, canvas);
    btn.type = 'button';
    btn.title = 'Open this stage';
    btn.setAttribute('aria-label', `${[fit.name, fit.song, fit.show].filter(Boolean).join(', ')}. Open this stage`);
    btn.addEventListener('click', () => openSavedSession(fit.id));
    capturePhotos.add(canvas, fit);
    return btn;
  }

  function capScore(fit, className) {
    if (!fit) return el('div', `${className} is-none`, '');
    if (fit.score === null) return el('div', `${className} is-none`, 'Not rated');
    return el('div', className, formatRatingDisplay(fit.score, settings.ratingMode));
  }

  function capAverage(average) {
    return average === null ? '–' : formatRatingDisplay(average, settings.ratingMode);
  }

  const joinText = (...parts) => parts.filter(Boolean).join(', ');

  // --- Shared controls ---
  function capButton(key, label, active, onClick) {
    const b = el('button', `cap-btn ${active ? 'active' : ''}`);
    b.type = 'button';
    b.dataset.key = key;
    b.setAttribute('aria-pressed', String(active));
    b.appendChild(el('span', '', label));
    b.addEventListener('click', onClick);
    return b;
  }

  function capSelect(key, label, options, value, onPick) {
    const select = el('select', 'cap-select');
    select.dataset.key = key;
    select.setAttribute('aria-label', label);
    for (const [v, text] of options) select.appendChild(new Option(text, v));
    select.value = value;
    select.addEventListener('change', () => onPick(select.value));
    return select;
  }

  // Buttons for a few choices, a menu for many
  function capChoices(key, label, options, value, most, onPick) {
    if (options.length > most) return elWith('div', 'cap-chips', capSelect(key, label, options, value, onPick));
    const row = elWith('div', 'cap-chips', options.map(([v, text]) => capButton(`${key}:${v}`, text, v === value, () => onPick(v))));
    row.setAttribute('role', 'group');
    row.setAttribute('aria-label', label);
    return row;
  }

  // Big lettering shrinks for long names. Korean letters are about twice as wide.
  function capTitle(text) {
    const title = el('h1', 'cap-title', text);
    const width = [...text].reduce((n, ch) => n + (ch.charCodeAt(0) > 0x2e7f ? 2 : 1), 0);
    title.style.setProperty('--letters', String(Math.max(6, width)));
    return title;
  }

  function capHeader(title, note, redraw) {
    const views = elWith('nav', 'cap-views', CAPTURE_VIEWS.map(([id, label]) => {
      const active = captureState.view === id;
      const b = capButton(`view:${id}`, label, active, () => {
        captureState.view = id;
        redraw();
      });
      b.removeAttribute('aria-pressed');
      if (active) b.setAttribute('aria-current', 'page');
      return b;
    }));
    views.setAttribute('aria-label', 'Views');
    const layouts = elWith('div', 'cap-layouts', SETTING_OPTIONS.capturesLayout.slice(1).map(([id, label]) =>
      capButton(`layout:${id}`, label, capturesLayoutName() === id, () => {
        patchSettings({ capturesLayout: id });
        redraw();
      })));
    layouts.setAttribute('role', 'group');
    layouts.setAttribute('aria-label', 'Layout');
    return elWith('header', 'cap-header', elWith('div', 'cap-heading', capTitle(title), note && el('p', 'cap-note', note)), elWith('div', 'cap-switches', views, layouts));
  }

  function capEmpty(text) {
    const b = el('button', 'cap-btn active');
    b.type = 'button';
    b.appendChild(el('span', '', 'Go to Stages'));
    b.addEventListener('click', () => {
      activeTab = 'home';
      renderActiveTab();
    });
    return elWith('div', 'cap-empty', el('p', '', text), b);
  }

  function heartShape() {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 100 100');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', 'M50 90C16 66 5 50 5 32C5 17 16 8 28 8C38 8 46 13 50 22C54 13 62 8 72 8C84 8 95 17 95 32C95 50 84 66 50 90Z');
    path.setAttribute('fill', '#e83e79');
    path.setAttribute('stroke', '#ffffff');
    path.setAttribute('stroke-width', '7');
    path.setAttribute('stroke-linejoin', 'round');
    path.setAttribute('paint-order', 'stroke');
    svg.appendChild(path);
    return svg;
  }

  // A card with a white or foil edge and the score in a heart
  function photocard(fit, caption) {
    const foil = fit && fit.score !== null && scoreToTier(fit.score) === 'S';
    const card = elWith('div', `cap-card ${foil ? 'foil' : ''}`, capPhoto(fit, ''), caption && el('div', 'cap-pen', caption));
    if (fit && fit.score !== null) card.appendChild(elWith('div', 'cap-heart', heartShape(), capScore(fit, '')));
    return card;
  }

  // --- Top fits ---
  // Buttons for the most used tags, and a menu for the rest
  function tagPicker(tags, tag, onPick) {
    const first = tags.length > 8 ? tags.slice(0, 6) : tags;
    const row = capChoices('tag', 'Tag', [...first.map((t) => [t, t]), ['', 'All']], tag, 9, onPick);
    const rest = tags.slice(first.length).sort((a, b) => a.localeCompare(b));
    if (rest.length) {
      const select = capSelect('more-tags', 'More tags', [['', 'More tags'], ...rest.map((t) => [t, t])], rest.includes(tag) ? tag : '', (t) => t && onPick(t));
      select.classList.toggle('active', rest.includes(tag));
      row.appendChild(select);
    }
    return row;
  }

  function drawTopFits(stages, redraw) {
    const fits = stages.flatMap((s) => s.fits).filter((f) => f.frameId && f.score !== null);
    if (!fits.length) return [capHeader('Top fits', '', redraw), capEmpty('Your best outfits show up here once a photo has a score.')];

    const tags = fitTags(fits);
    if (captureState.tag === null || !['', ...tags].includes(captureState.tag)) captureState.tag = tags[0] === 'Cute fit' ? 'Cute fit' : '';
    const groups = new Map(fits.map((f) => [f.groupId, f.group || 'No group']));
    if (!groups.has(captureState.groupId)) captureState.groupId = '';
    const { tag, groupId } = captureState;
    const pick = (key) => (value) => {
      captureState[key] = value;
      captureState.limit = CAPTURE_PAGE;
      redraw();
    };

    const ranked = rankFits(fits, { tag, groupId });
    const shown = ranked.slice(0, captureState.limit);
    const title = !tag ? 'All fits' : / fit$/i.test(tag) ? `${tag}s` : tag;
    const filters = elWith('div', 'cap-filters',
      tags.length ? tagPicker(tags, tag, pick('tag')) : null,
      groups.size > 1 ? capChoices('group', 'Group', [['', 'All groups'], ...[...groups].sort((a, b) => a[1].localeCompare(b[1]))], groupId, 5, pick('groupId')) : null);
    const out = [capHeader(title, `${plural(ranked.length, 'outfit')}, highest score first`, redraw), filters];
    if (!ranked.length) return [...out, elWith('div', 'cap-empty', el('p', '', 'No outfit from this group has this tag.'))];
    out.push({ lookbook: topLookbook, photocard: topPhotocards, musicshow: topMusicShow }[capturesLayoutName()](shown));
    if (ranked.length > shown.length) {
      out.push(elWith('div', 'cap-more', capButton('more', `Show more (${ranked.length - shown.length} left)`, false, () => {
        captureState.limit += CAPTURE_PAGE;
        redraw();
      })));
    }
    return out;
  }

  function topLookbook(fits) {
    const tile = (f, big) => elWith('article', `cap-strip ${f.rank === 1 ? 'is-best' : ''}`,
      capPhoto(f, ''),
      elWith('div', 'cap-caption',
        capScore(f, 'cap-num'),
        el('h2', '', f.name),
        el('p', '', big ? joinText(f.group, f.song, f.show) : joinText(f.song, f.show)),
        big && f.line ? el('p', 'cap-sub', f.line) : null));
    const lead = fits.slice(0, 4);
    const strips = elWith('div', 'cap-lead', lead.map((f) => tile(f, true)));
    strips.style.setProperty('--n', String(lead.length));
    return elWith('div', '', strips, fits.length > 4 ? elWith('div', 'cap-rest', fits.slice(4).map((f) => tile(f, false))) : null);
  }

  // An open binder: two pages of six pockets each
  function topPhotocards(fits) {
    const pages = Array.from({ length: Math.ceil(fits.length / 12) * 2 }, (_, i) => fits.slice(i * 6, i * 6 + 6));
    return elWith('div', 'cap-binder', pages.map((cards) => elWith('div', `cap-leaf ${cards.length ? '' : 'is-blank'}`,
      cards.map((f) => elWith('article', '', photocard(f, f.name), elWith('p', '', f.song, f.show ? [el('br'), f.show] : []))),
      Array.from({ length: 6 - cards.length }, () => el('div', 'cap-pocket')))));
  }

  function topMusicShow(fits) {
    const [top, ...rest] = fits;
    const tied = rest.filter((f) => f.rank === 1).length;
    const hero = elWith('section', 'cap-hero',
      capPhoto(top, ''),
      elWith('div', 'cap-hero-edge'),
      elWith('div', 'cap-hero-text',
        elWith('p', '', top.show, top.show && top.when ? el('br') : null, top.when),
        capScore(top, 'cap-num'),
        elWith('div', 'cap-first', elWith('span', 'cap-flag', el('span', '', '1st')), el('h2', '', top.name)),
        elWith('p', '', top.group, top.group ? el('br') : null, top.song)),
      tied ? el('p', 'cap-tied', `Tied with ${plural(tied, 'other')}, newest first`) : null);
    const chart = elWith('ol', 'cap-chart', rest.map((f) => {
      const bar = el('div', '');
      bar.style.width = `${f.score * 10}%`;
      return elWith('li', f.rank === 1 ? 'is-best' : '',
        el('span', 'cap-rank', String(f.rank)),
        capPhoto(f, ''),
        elWith('div', 'cap-row',
          elWith('div', 'cap-row-text', elWith('span', '', el('strong', '', f.name), ` ${joinText(f.song, f.show)}`), capScore(f, 'cap-num')),
          elWith('div', 'cap-bar', bar)));
    }));
    return elWith('div', 'cap-show', hero, rest.length ? chart : null);
  }

  // --- Side by side ---
  function drawSideBySide(stages, redraw) {
    const usable = stages.filter((s) => s.fits.length);
    if (usable.length < 2) {
      return [capHeader('Side by side', '', redraw), capEmpty(usable.length
        ? 'You have one stage so far. With a second one you can compare them member by member here.'
        : 'Once two stages have photos, you can compare them member by member here.')];
    }
    const byId = (id) => usable.find((s) => s.id === id);
    if (!byId(captureState.right)) captureState.right = usable[0].id;
    if (!byId(captureState.left) || captureState.left === captureState.right) {
      const others = usable.filter((s) => s.id !== captureState.right);
      captureState.left = (others.find((s) => s.groupId === byId(captureState.right).groupId) || others[0]).id;
    }
    const a = byId(captureState.left);
    const b = byId(captureState.right);
    const options = usable.map((s) => [s.id, joinText(s.group, s.song, s.show, s.when)]);
    const side = (key, label, stage) => elWith('div', `cap-side is-${key}`,
      elWith('div', 'cap-side-text',
        el('h2', '', stage.show || stage.song),
        stage.show ? el('p', '', stage.song) : null,
        capSelect(key, label, options, stage.id, (id) => {
          // Picking the other side's stage swaps the two
          const other = key === 'left' ? 'right' : 'left';
          if (captureState[other] === id) captureState[other] = captureState[key];
          captureState[key] = id;
          redraw();
        })),
      elWith('div', 'cap-avg', el('span', 'cap-num', capAverage(stage.average)), el('span', '', 'Average')));

    // What sets the two stages apart, for "+1.5 on Inkigayo"
    const label = ['show', 'song', 'when'].find((k) => a[k] && b[k] && a[k] !== b[k]);
    const verdictOf = ({ diff }) => {
      if (diff === null) return '';
      if (diff === 0) return 'Same score';
      const where = label ? `on ${(diff > 0 ? b : a)[label]}` : `on the ${diff > 0 ? 'right' : 'left'}`;
      return settings.ratingMode === 'tier' ? `Better ${where}` : `+${Math.abs(diff).toFixed(1)} ${where}`;
    };
    const layout = capturesLayoutName();
    const pairs = pairStages(a, b).map((p) => {
      const verdict = verdictOf(p);
      const line = p.diff > 0 ? p.b.line : (p.a || p.b).line;
      const cls = p.diff === null ? '' : p.diff > 0 ? 'right-wins' : p.diff < 0 ? 'left-wins' : 'is-tie';
      if (layout === 'photocard') {
        return elWith('article', `cap-pair ${cls}`,
          elWith('div', 'cap-pair-head', el('h3', '', p.name), verdict && el('span', 'cap-verdict', verdict)),
          elWith('div', 'cap-two', photocard(p.a), photocard(p.b)),
          line && el('p', 'cap-pen', line));
      }
      if (layout === 'musicshow') {
        const bar = (fit) => {
          const fill = el('div', '');
          fill.style.width = `${(fit && fit.score ? fit.score : 0) * 10}%`;
          return elWith('div', 'cap-duel-bar', capScore(fit, 'cap-num'), elWith('div', 'cap-bar', fill));
        };
        return elWith('article', `cap-pair ${cls}`,
          capPhoto(p.a, ''), bar(p.a),
          elWith('div', 'cap-duel-name', el('h3', '', p.name), verdict && el('p', '', verdict)),
          bar(p.b), capPhoto(p.b, ''));
      }
      return elWith('article', `cap-pair ${cls}`,
        el('h3', '', p.name),
        elWith('div', 'cap-two', capPhoto(p.a, ''), capPhoto(p.b, ''), capScore(p.a, 'cap-num'), capScore(p.b, 'cap-num')),
        verdict && el('p', 'cap-verdict', verdict),
        line && el('p', 'cap-sub', line));
    });
    return [
      capHeader('Side by side', '', redraw),
      elWith('div', 'cap-sides', side('left', 'Left stage', a), side('right', 'Right stage', b)),
      elWith('div', 'cap-pairs', pairs),
    ];
  }

  // --- Timelines ---
  function drawTimelines(stages, redraw) {
    const fits = stages.flatMap((s) => s.fits).filter((f) => f.frameId);
    if (!fits.length) return [capHeader('Timelines', '', redraw), capEmpty('Once a member has photos, their outfits line up here by date.')];

    const people = timelinePeople(fits);
    const person = people.find((p) => p.key === captureState.person) || people[0];
    captureState.person = person.key;
    // Two groups can each have a member with the same name
    const labelOf = (p) => (people.some((x) => x !== p && x.name === p.name) ? `${p.name} (${p.group || 'No group'})` : p.name);
    const items = memberTimeline(fits, person.key);
    const { average, maxScore } = computeSessionRatings(items);
    const picker = people.length > 1
      ? elWith('div', 'cap-filters', capChoices('person', 'Member', people.map((p) => [p.key, labelOf(p)]), person.key, 12, (key) => {
        captureState.person = key;
        redraw();
      }))
      : null;
    const note = joinText(person.group, plural(items.length, 'stage'), average === null ? '' : `average ${capAverage(average)}`);
    const draw = { lookbook: timeLookbook, photocard: timePhotocards, musicshow: timeMusicShow }[capturesLayoutName()];
    const line = draw(items, average, maxScore);
    const scroller = line.querySelector('.cap-scroll') || line;
    scroller.tabIndex = 0;
    scroller.setAttribute('role', 'region');
    scroller.setAttribute('aria-label', 'Outfits in date order');
    return [capHeader(person.name, note, redraw), picker, line].filter(Boolean);
  }

  function timeLookbook(items) {
    return elWith('div', 'cap-scroll cap-film', items.map((f) => elWith('article', `cap-strip ${f.best ? 'is-best' : ''}`,
      el('div', 'cap-year', f.year),
      capPhoto(f, ''),
      elWith('div', 'cap-caption',
        capScore(f, 'cap-num'),
        el('h2', '', f.song),
        el('p', '', joinText(f.show, f.when)),
        f.line ? el('p', 'cap-sub', f.line) : null))));
  }

  // Cards pegged to a clothesline that sags in the middle
  function timePhotocards(items) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 100 20');
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', 'M0 2Q50 22 100 2');
    svg.appendChild(path);
    return elWith('div', 'cap-scroll', elWith('div', 'cap-clothesline', svg, items.map((f, i) => {
      const x = (i + 0.5) / items.length;
      const item = elWith('article', '',
        el('div', 'cap-year', f.year),
        elWith('div', 'cap-hang', el('div', 'cap-peg'), photocard(f, f.song)),
        elWith('p', '', f.show, f.show && f.when ? el('br') : null, f.when),
        f.line ? el('p', 'cap-pen', f.line) : null);
      item.style.paddingTop = `${Math.round(68 * x * (1 - x))}px`;
      return item;
    })));
  }

  // Scores as a line, with the photo under each point
  function timeMusicShow(items, average, maxScore) {
    const lines = scoreGridLines(items.map((f) => f.score).filter((s) => s !== null));
    const low = lines[lines.length - 1];
    const yOf = (score) => 16 + ((10 - score) / (10 - low)) * 40;
    const xOf = (i) => ((i + 0.5) / items.length) * 100;
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 100 100');
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    const points = items.map((f, i) => (f.score === null ? '' : `${xOf(i)} ${yOf(f.score)}`)).filter(Boolean);
    path.setAttribute('d', points.length ? `M${points.join('L')}` : '');
    svg.appendChild(path);
    const graph = elWith('div', 'cap-graph',
      lines.map((v) => {
        const row = elWith('div', 'cap-grid-line', settings.ratingMode === 'tier' ? null : el('span', '', String(v)));
        row.style.top = `${yOf(v)}%`;
        return row;
      }),
      svg,
      items.map((f, i) => {
        const point = elWith('div', `cap-point ${f.best ? 'is-best' : ''} ${f.score === null ? 'is-unrated' : ''}`, capScore(f, 'cap-num'), capPhoto(f, ''));
        point.style.left = `${xOf(i)}%`;
        point.style.top = `${yOf(f.score === null ? low : f.score)}%`;
        return point;
      }));
    const names = elWith('div', 'cap-graph-names', items.map((f) => elWith('div', '', el('h2', '', f.song), f.show && el('div', '', f.show), f.when && el('div', '', f.when))));
    const inner = elWith('div', 'cap-graph-wrap', graph, names);
    inner.style.minWidth = `max(100%, ${items.length * 144}px)`;
    const facts = average === null ? null : elWith('div', 'cap-facts',
      elWith('div', 'is-best', el('span', 'cap-num', formatRatingDisplay(maxScore, settings.ratingMode)), 'Best score'),
      elWith('div', '', el('span', 'cap-num', capAverage(average)), 'Average'));
    return elWith('div', '', facts, elWith('div', 'cap-scroll', inner));
  }

  // --- The tab ---
  function renderCapturesTab(token) {
    startCapturePhotos();
    const root = el('div', 'cap');
    root.appendChild(el('p', 'cap-empty', 'Loading…'));
    bodyEl.appendChild(root);
    loadLookFonts(window);

    SessionStore.listSessions().then((all) => {
      if (token !== renderToken) return;
      const saved = all.filter((s) => !isUntouchedSession(s));
      if (!saved.length) {
        root.replaceWith(renderWelcome());
        return;
      }
      const groupNames = Object.fromEntries(rosters.map((r) => [r.id, r.name]));
      const stages = linkSessionNames(saved, rosters).map((s) => toStage(s, groupNames)).sort(compareStageDates);
      const redraw = () => {
        const focused = shadow.activeElement && shadow.activeElement.dataset.key;
        capturePhotos.clear();
        root.className = `cap cap-${capturesLayoutName()} view-${captureState.view} ${settings.panelLook.endsWith('-dark') ? 'cap-dark' : ''}`;
        root.replaceChildren(...{ top: drawTopFits, sides: drawSideBySide, time: drawTimelines }[captureState.view](stages, redraw));
        const again = focused && [...root.querySelectorAll('[data-key]')].find((x) => x.dataset.key === focused);
        if (again) again.focus({ preventScroll: true });
      };
      redraw();
    }).catch((err) => {
      if (token === renderToken) root.replaceChildren(el('p', 'cap-empty', `Error: ${err.message}`));
    });
  }

  // =========================================================================
  // The Fit Rater app: receives packages, stores them and backs them up.
  // build-app.js puts this file into kpop-fit-rater.user.js, so it shares that file's functions.
  // =========================================================================
  const SENDER_ORIGIN = 'https://www.youtube.com';
  const GM_KEY_SETTINGS_ARRIVED = 'kfr_settings_arrived_v1';
  // A test copy lives beside the app and shares its storage, so it only listens to what the app got
  const IS_TEST_COPY = location.pathname.includes('/next/');
  const appChannel = new BroadcastChannel(IS_TEST_COPY ? 'fit-rater-app-test' : 'fit-rater-app');
  const appWindowId = genId('w');
  let arrival = null; // A session that came in while another one was open: { id, title }
  let relaying = false; // True when another app window was open first, and this one only passes messages on
  let installPrompt = null;

  function renderArrivalBar() {
    const show = Boolean(arrival && (!session || session.videoId !== arrival.id));
    pageBar.classList.toggle('hidden', !show);
    if (!show) return;
    pageBarText.textContent = `New photos: ${arrival.title}`;
    pageBarBtn.textContent = 'Open';
  }

  // Puts merged values into the open session without replacing its objects, because inputs on
  // screen still write to them
  function adoptSession(merged) {
    const fill = (target, source) => {
      for (const key of Object.keys(target)) if (!(key in source)) delete target[key];
      Object.assign(target, source);
    };
    const members = session.members;
    for (const [id, m] of Object.entries(merged.members)) {
      if (!members[id]) continue;
      fill(members[id], m);
      merged.members[id] = members[id];
    }
    fill(members, merged.members);
    const meta = session.meta;
    fill(meta, merged.meta);
    fill(session, { ...merged, members, meta });
  }

  async function storeSession(incoming) {
    if (session && session.videoId === incoming.videoId) {
      adoptSession(mergeSession(session, incoming));
      // Undo steps get the new photos too, so undoing doesn't take them away
      for (const step of [...undoStack, ...redoStack]) step.snapshot = JSON.stringify(mergeSession(JSON.parse(step.snapshot), incoming));
      dirtySave = true;
      const res = await saveSessionNow(false);
      if (!res.ok) throw new Error('The open stage could not be saved.');
      return;
    }
    const stored = await SessionStore.getSession(incoming.videoId);
    const merged = mergeSession(stored, incoming);
    const res = await SessionStore.saveSessionWithRevision(merged, stored ? stored.revision : 0, false);
    if (res.conflict) throw new Error('A stage changed while it was being saved. Try again.');
  }

  function acceptSettings(incoming) {
    if (!incoming || GM_getValue(GM_KEY_SETTINGS_ARRIVED, false)) return;
    const travelling = Object.fromEntries(Object.entries(incoming).filter(([key]) => !LOCAL_SETTINGS.includes(key)));
    settings = RosterStore.saveSettings({ ...settings, ...travelling });
    setTierCuts(settings.tierCuts);
    GM_setValue(GM_KEY_SETTINGS_ARRIVED, true);
  }

  // Saves photos first and sessions last, so a session never points at a photo that failed to save.
  // `photos` are frame records without a blob, and `blobOf` returns the blob for one.
  async function storeEverything({ sessions, photos, rosters: groups, settings: newSettings }, blobOf) {
    for (const photo of photos) {
      const { file, type, dataUrl, thumbUrl, ...details } = photo;
      const blob = blobOf(photo);
      const thumb = await blobToThumbAndDims(blob).catch(() => null);
      if (!thumb) logStatus(`A photo at ${formatTime(details.time)} can't be displayed, but it was kept.`, 'warn');
      await SessionStore.putFrameAndThumb({ ...details, schemaVersion: SCHEMA_VERSION, blob }, thumb && thumb.thumbBlob);
      revokeThumbIds([photo.id]);
    }
    if (Array.isArray(groups)) {
      rosters = mergeRosters(rosters, groups);
      RosterStore.saveRosters(rosters);
    }
    acceptSettings(newSettings);
    const usable = sessions.filter((s) => s && s.videoId);
    for (const s of usable) await storeSession(s);
    appChannel.postMessage({ type: 'changed', from: appWindowId });
    return { sessions: usable, photoCount: photos.length };
  }

  async function storePackage(bytes) {
    const files = readZip(bytes);
    if (!files.has('package.json')) throw new Error('This is not a Fit Rater package.');
    const manifest = checkManifest(JSON.parse(new TextDecoder().decode(files.get('package.json'))));
    const lost = manifest.photos.find((p) => !files.has(p.file));
    if (lost) throw new Error(`The package is missing "${lost.file}".`);
    return storeEverything(manifest, (p) => new Blob([files.get(p.file)], { type: p.type }));
  }

  async function storeOldBackup(text) {
    const backup = JSON.parse(text);
    if (backup.format !== 'kpop-fit-rater-backup') throw new Error('This is not a Fit Rater package or backup.');
    const photos = (backup.frames || []).filter((f) => f && f.id && f.dataUrl);
    return storeEverything({ ...backup, sessions: backup.sessions || [], photos }, (p) => dataUrlToBlobSync(p.dataUrl));
  }

  // Shows what arrived without interrupting typing or dragging
  function showArrivals(sessions) {
    if (sessions.length === 1 && !session && activeTab === 'home') {
      openSavedSession(sessions[0].videoId);
      return;
    }
    if (sessions.length === 1 && (!session || session.videoId !== sessions[0].videoId)) {
      arrival = { id: sessions[0].videoId, title: sessionName(sessions[0]) };
    }
    refreshView();
  }

  function refreshView() {
    if (isTypingInDrawer() || dragging || findEl.open || helpEl.open) renderPageBar();
    else renderActiveTab();
  }

  // One package at a time, whichever way it comes in
  let storing = Promise.resolve();
  function inTurn(run) {
    const result = storing.then(run);
    storing = result.catch(() => {});
    return result;
  }

  function plural(n, word) {
    return `${n} ${word}${n === 1 ? '' : 's'}`;
  }

  async function openFiles(fileList) {
    const files = [...fileList];
    let done = 0;
    for (const file of files) {
      logStatus(`Opening ${file.name}…`, 'info');
      try {
        const res = await inTurn(async () => (/\.json$/i.test(file.name)
          ? storeOldBackup(await file.text())
          : storePackage(new Uint8Array(await file.arrayBuffer()))));
        logStatus(`Added ${plural(res.sessions.length, 'stage')} and ${plural(res.photoCount, 'picture')} from ${file.name}.`, 'ok');
        showArrivals(res.sessions);
        done++;
      } catch (err) {
        logStatus(`Could not open ${file.name}: ${err.message}`, 'err');
      }
    }
    if (done > 0) askToKeepStorage();
  }

  // --- Messages from the YouTube tab ---
  // While the script captures a whole stage, the top bar shows how far it is
  let coming = null; // { sessionId, at, total }
  let comingTimer = null;

  function showComing({ sessionId, at, total, kept, blurry, done }) {
    if (comingTimer !== null) cancelTimer(comingTimer);
    const ended = done || !(total > 0);
    // Without news for a while, the YouTube tab was closed. While it waits for an ad, news keeps coming.
    comingTimer = ended ? null : trackTimeout(() => showComing({ done: true }), 60000);
    const was = coming;
    coming = ended ? null : { sessionId, at, total };
    if (coming) {
      const parts = [`Capturing ${at} of ${total}`];
      if (Number.isFinite(kept)) parts.push(`${kept} kept`);
      if (blurry > 0) parts.push(`${blurry} blurry`);
      comingEl.textContent = parts.join(' · ');
    } else comingEl.textContent = '';
    // The sorted screen says whether more is on its way
    if (Boolean(was) !== Boolean(coming)) refreshView();
  }

  const answers = {
    'kfr-hello': async () => ({ version: SCRIPT_VERSION }),
    'kfr-have': async ({ photoIds }) => {
      const held = new Set(await SessionStore.listAllFrameIds());
      return { missing: photoIds.filter((id) => !held.has(id)) };
    },
    'kfr-package': async ({ bytes }) => {
      const res = await storePackage(new Uint8Array(bytes));
      showArrivals(res.sessions);
      return { sessions: res.sessions.length, photos: res.photoCount };
    },
    'kfr-check': async ({ sessionIds, photoIds }) => {
      const frames = new Set(await SessionStore.listAllFrameIds());
      const sessions = new Set((await SessionStore.listSessions()).map((s) => s.videoId));
      return {
        missingSessions: sessionIds.filter((id) => !sessions.has(id)),
        missingPhotos: photoIds.filter((id) => !frames.has(id)),
      };
    },
  };

  async function answer(message) {
    try {
      return { type: 'kfr-answer', id: message.id, ...await inTurn(() => answers[message.type](message)) };
    } catch (err) {
      return { type: 'kfr-answer', id: message.id, error: err.message };
    }
  }

  // --- More than one app window ---
  // A YouTube tab can't always find the app window another tab opened, and opens a second one.
  // The second passes everything on to the first and closes.
  const relayed = new Map();

  function passOn(message) {
    return new Promise((resolve) => {
      relayed.set(message.id, resolve);
      appChannel.postMessage({ type: 'relay', message });
    });
  }

  appChannel.addEventListener('message', async ({ data }) => {
    if (data.type === 'anyone-open' && !relaying) appChannel.postMessage({ type: 'already-open', to: data.from });
    if (data.type === 'already-open' && data.to === appWindowId) relaying = true;
    if (data.type === 'relay' && !relaying) appChannel.postMessage({ type: 'relay-answer', reply: await answer(data.message) });
    if (data.type === 'relay-answer' && relayed.has(data.reply.id)) {
      relayed.get(data.reply.id)(data.reply);
      relayed.delete(data.reply.id);
    }
    if (data.type === 'progress' && !relaying) showComing(data.progress);
    if (data.type === 'changed') somethingArrived();
  });

  function somethingArrived() {
    rosters = RosterStore.getRosters();
    refreshView();
  }

  if (IS_TEST_COPY) {
    const liveChannel = new BroadcastChannel('fit-rater-app');
    liveChannel.addEventListener('message', async ({ data }) => {
      if (data.type !== 'changed') return;
      const stored = session && !dirtySave && await SessionStore.getSession(session.videoId);
      if (stored && session && stored.videoId === session.videoId && stored.revision > session.revision) await loadVideoSession(session.videoId, { skipFlush: true });
      somethingArrived();
    });
  }

  // --- Files, storage and backup ---
  function askToKeepStorage() {
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  }

  function pickFiles() {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.accept = '.zip,.json';
    input.addEventListener('change', () => openFiles(input.files));
    input.click();
  }

  function renderWelcome() {
    const card = makeCard(
      'Bring in your pictures',
      el('div', '', 'In YouTube, open the rater and press “Send to app”. Your pictures show up here, ready to sort.'),
      el('div', 'muted', 'You can also open a saved package or an older backup file here, or drop it anywhere on this page.')
    );
    const btn = el('button', 'btn sm primary', 'Open files');
    btn.type = 'button';
    btn.addEventListener('click', pickFiles);
    card.appendChild(btn);
    return card;
  }

  // One JSON file in the format of version 2.10.0 and earlier
  async function buildOldBackup() {
    const sessions = await SessionStore.listSessions();
    const frameIds = await SessionStore.listAllFrameIds();
    const frames = [];
    for (const id of frameIds) {
      const f = await SessionStore.getFrame(id);
      const t = await SessionStore.getThumb(id);
      if (!f || !(f.blob instanceof Blob)) continue;
      const dataUrl = await blobToBase64(f.blob);
      const thumbUrl = t && t.blob instanceof Blob ? await blobToBase64(t.blob) : '';
      frames.push({
        id: f.id,
        schemaVersion: f.schemaVersion || SCHEMA_VERSION,
        videoId: f.videoId,
        time: f.time,
        width: f.width,
        height: f.height,
        createdAt: f.createdAt,
        info: f.info || null,
        dataUrl,
        thumbUrl,
      });
    }
    return {
      format: 'kpop-fit-rater-backup',
      schemaVersion: SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      settings,
      rosters,
      sessions,
      frames,
    };
  }

  function renderAppBackupCard(token) {
    const usage = el('div', 'muted', '');
    checkStorageQuota().then(async (est) => {
      const kept = Boolean(navigator.storage.persisted && await navigator.storage.persisted());
      if (token !== renderToken || !est) return;
      usage.textContent = `Storage used: ${formatBytes(est.usage)}. ${kept
        ? 'The browser has agreed not to clear it on its own.'
        : 'The browser may clear it if your disk runs very low, so back up now and then.'}`;
    }).catch(() => {});

    const row = el('div', 'row');
    const add = (label, className, onClick) => {
      const btn = el('button', `btn sm ${className}`, label);
      btn.type = 'button';
      btn.addEventListener('click', () => onClick(btn));
      row.appendChild(btn);
      return btn;
    };
    add('Back up everything', 'primary', (btn) => withButton(btn, 'Saving…', () => saveEverythingAsPackages('fit-rater-backup')));
    add('Open files', '', pickFiles);
    add('Backup for the old rater', '', (btn) => withButton(btn, 'Saving…', async () => {
      await savedSessions();
      const folder = await openDestination();
      const data = await buildOldBackup();
      const where = await saveFile(folder, new Blob([JSON.stringify(data)], { type: 'application/json' }), `kpop-fit-rater-backup-${today()}.json`);
      logStatus(`Saved to ${where}. Version 2.10.0 can import it.`, 'ok');
    })).title = 'One file that version 2.10.0 can import, in case you want to go back';
    if (installPrompt) {
      add('Install as an app', '', async () => {
        const prompt = installPrompt;
        installPrompt = null;
        await prompt.prompt();
        askToKeepStorage();
        renderActiveTab();
      });
    }
    const faceRow = el('div', 'muted', '');
    if (typeof FaceBank !== 'undefined') {
      FaceBank.listAll().then((rows) => {
        if (token !== renderToken) return;
        let totalFaces = 0;
        let groupCount = 0;
        for (const r of rows) {
          if (!r || !r.groupId || !plainObject(r.members)) continue;
          const count = Object.values(r.members).reduce((sum, list) => sum + (Array.isArray(list) ? list.length : 0), 0);
          if (count > 0) {
            totalFaces += count;
            groupCount++;
          }
        }
        if (!totalFaces) return;
        faceRow.textContent = `Saved face memory (${totalFaces} ${totalFaces === 1 ? 'face' : 'faces'} across ${groupCount} ${groupCount === 1 ? 'group' : 'groups'}) is stored separately. `;
        const exp = el('button', 'btn sm', 'Export faces');
        exp.type = 'button';
        exp.addEventListener('click', () => exportFaceBank().catch((err) => logStatus(`Could not export faces: ${err.message}`, 'err')));
        faceRow.appendChild(exp);
      }).catch(() => {});
    }
    return makeCard(
      'Backup',
      usage,
      row,
      faceRow,
      el('div', 'muted', 'Everything is stored only in this browser. In Brave, keep “Forget me when I close this site” off for this page, or your photos are erased.')
    );
  }

  function startApp() {
    // Photos removed from a session stay in the Library until they're deleted there
    if (GM_getValue(GM_KEY_SETTINGS, null) === null) patchSettings({ keepAllCaptures: true });

    document.title = IS_TEST_COPY ? 'Fit Rater (test)' : 'Fit Rater';
    host.style.inset = '0';
    pillBtn.remove();
    for (const btn of [wideBtn, maxBtn, popoutBtn, closeBtn]) btn.remove();
    buildFrame();
    drawer.classList.remove('hidden');
    drawer.classList.add('in-popout');
    drawerOpen = true;
    activeTab = 'home';
    renderActiveTab();

    addListener(pageBarBtn, 'click', () => {
      const { id } = arrival;
      arrival = null;
      openSavedSession(id);
    });
    addListener(window, 'dragover', (e) => {
      if (e.dataTransfer && e.dataTransfer.types.includes('Files')) e.preventDefault();
    });
    addListener(window, 'drop', (e) => {
      if (!e.dataTransfer || e.dataTransfer.files.length === 0) return;
      e.preventDefault();
      openFiles(e.dataTransfer.files);
    });
    addListener(window, 'beforeinstallprompt', (e) => {
      e.preventDefault();
      installPrompt = e;
    });

    // Another window has 300 ms to say it was open first
    appChannel.postMessage({ type: 'anyone-open', from: appWindowId });
    const settled = new Promise((resolve) => trackTimeout(resolve, 300));
    addListener(window, 'message', async ({ origin, source, data }) => {
      if (origin !== SENDER_ORIGIN || !source || !data) return;
      if (data.type === 'kfr-done' && relaying) window.close();
      if (data.type === 'kfr-progress') {
        if (relaying) appChannel.postMessage({ type: 'progress', progress: data });
        else showComing(data);
      }
      if (!Object.hasOwn(answers, data.type)) return;
      await settled;
      source.postMessage(relaying ? await passOn(data) : await answer(data), origin);
    });

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('sw.js').catch((err) => logStatus(`The app won't work offline: ${err.message}`, 'warn'));
    }
  }

  function blobToBase64(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(reader.error || new Error('FileReader failed'));
      reader.readAsDataURL(blob);
    });
  }

  function dataUrlToBlobSync(dataUrl) {
    const parts = String(dataUrl || '').split(',');
    if (parts.length !== 2) throw new Error('Invalid data URL');
    const mimeMatch = parts[0].match(/:(.*?);/);
    const mime = mimeMatch ? mimeMatch[1] : 'image/jpeg';
    const bin = atob(parts[1]);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], { type: mime });
  }

  // --- Wire UI Events ---
  addListener(pillBtn, 'click', () => toggleDrawer(true));
  if (!IN_APP) addListener(pageBarBtn, 'click', () => loadVideoSession(currentPageVideoId(), { create: !pageHasSaved, latest: true }));
  addListener(wideBtn, 'click', () => resizePopoutTo('wide'));
  addListener(maxBtn, 'click', () => resizePopoutTo('max'));
  addListener(popoutBtn, 'click', () => {
    if (isPopoutOpen()) {
      patchSettings({ poppedOut: false });
      dockBack();
    } else {
      openPopout();
    }
  });
  addListener(closeBtn, 'click', () => toggleDrawer(false));
  addListener(undoBtn, 'click', () => {
    if (!popUndo()) logStatus('Nothing to undo.', 'info');
  });
  addListener(bannerReloadBtn, 'click', () => loadVideoSession(activeVideoId, { skipFlush: true }));
  addListener(bannerOverwriteBtn, 'click', () => saveSessionNow(true));

  if (typeof GM_registerMenuCommand === 'function') {
    try {
      GM_registerMenuCommand('Toggle K-Pop Fit Rater', () => toggleDrawer());
    } catch (_) {
      // Ignore if unsupported
    }
  }

  // --- Fullscreen Handling ---
  function onFullscreenChange() {
    if (IN_APP) return;
    host.style.display = document.fullscreenElement ? 'none' : '';
    if (!document.fullscreenElement) schedulePillPosition();
  }
  addListener(document, 'fullscreenchange', onFullscreenChange);

  // --- Hotkeys (capture phase, event.code, ignore typing targets via composedPath) ---
  let activeHotkeyRecord = null;

  function isTypingTarget(event) {
    const path = typeof event.composedPath === 'function' ? event.composedPath() : [event.target];
    for (const node of path) {
      if (!node || !node.tagName) continue;
      const tag = String(node.tagName).toUpperCase();
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
      if (node.isContentEditable) return true;
      if (node.getAttribute && node.getAttribute('role') === 'textbox') return true;
    }
    return false;
  }

  function matchesHotkey(event, hk) {
    return Boolean(hk && hk.enabled && event.code === hk.code &&
      event.altKey === Boolean(hk.alt) &&
      event.shiftKey === Boolean(hk.shift) &&
      event.ctrlKey === Boolean(hk.ctrl) &&
      !event.metaKey);
  }

  function handleGlobalKeydown(event) {
    if (IN_APP) {
      handleAppKeys(event);
      return;
    }
    if (activeHotkeyRecord || isTypingTarget(event)) return;
    // Frame steps repeat while the key is held; nothing else does
    for (const [name, direction] of [['stepBack', -1], ['stepForward', 1]]) {
      if (!matchesHotkey(event, settings.hotkeys[name]) || !currentPageVideoId()) continue;
      event.preventDefault();
      event.stopPropagation();
      if (!burstRunning) stepFrame(direction);
      return;
    }
    if (event.repeat) return;
    if (handlePickKeys(event)) return;
    if (event.code === 'Escape' && drawerOpen) {
      // Yield Escape to higher-z-index modals (e.g. GatKam Control Center)
      if (!isPopoutOpen() && document.querySelector('#gatkam-menu.gatkam-menu-open')) return;
      event.preventDefault();
      event.stopPropagation();
      toggleDrawer(false);
      return;
    }

    if (matchesHotkey(event, settings.hotkeys.toggleDrawer)) {
      event.preventDefault();
      event.stopPropagation();
      toggleDrawer();
      return;
    }

    if (matchesHotkey(event, settings.hotkeys.stage)) {
      if (!currentPageVideoId()) return;
      event.preventDefault();
      event.stopPropagation();
      captureStage();
      return;
    }

    if (matchesHotkey(event, settings.hotkeys.burst)) {
      if (!currentPageVideoId()) return;
      event.preventDefault();
      event.stopPropagation();
      handleBurst();
      return;
    }

    if (matchesHotkey(event, settings.hotkeys.captureStaging)) {
      if (!currentPageVideoId()) return;
      event.preventDefault();
      event.stopPropagation();
      if (!burstRunning) handleCaptureToStaging();
      return;
    }

    const sm = settings.hotkeys.slotModifiers || { alt: false, shift: true, ctrl: false };
    const slotMatch = /^(?:Digit|Numpad)([1-9])$/.exec(event.code);
    if (
      settings.hotkeys.captureSlotsEnabled &&
      event.altKey === Boolean(sm.alt) &&
      event.shiftKey === Boolean(sm.shift) &&
      event.ctrlKey === Boolean(sm.ctrl) &&
      !event.metaKey &&
      slotMatch
    ) {
      const slotIndex = Number(slotMatch[1]) - 1;
      const vid = currentPageVideoId();
      if (!vid) return;
      const ready = session && videoOf(session.videoId) === vid;
      if (ready && (!session.order[slotIndex] || !session.members[session.order[slotIndex]])) return;
      event.preventDefault();
      event.stopPropagation();
      if (burstRunning) return;
      if (ready) handleCaptureToMember(session.order[slotIndex]);
      else readyToCapture();
    }
  }

  addListener(window, 'keydown', handleGlobalKeydown, true);

  // --- Navigation & Lifecycle Flushing ---
  function schedulePillRetries() {
    schedulePillPosition();
    trackTimeout(schedulePillPosition, 600);
    trackTimeout(schedulePillPosition, 1800);
  }

  // A new video never replaces the open session. The bar offers to switch instead.
  async function openPageVideo(vid) {
    if (vid === pageVideoId) return;
    pageVideoId = vid;
    pageHasSaved = false;
    if (!session) {
      loadVideoSession(vid, { latest: true });
      // The title can arrive after the page does
      for (const ms of [600, 1800]) {
        trackTimeout(() => {
          if (pageVideoId === vid && !session && activeTab === 'session') renderActiveTab();
        }, ms);
      }
      return;
    }
    flushPendingSave();
    renderPageBar();
    if (!vid || vid === videoOf(session.videoId)) return;
    try {
      const saved = await hasSavedSession(vid);
      if (pageVideoId === vid) pageHasSaved = saved;
    } catch (_) {
      // Starting a session reports storage problems
    }
    renderPageBar();
    for (const ms of [600, 1800]) trackTimeout(renderPageBar, ms);
  }

  function onNavigate() {
    openPageVideo(currentPageVideoId());
    schedulePillRetries();
  }
  addListener(window, 'scroll', schedulePillPosition, { passive: true });
  addListener(window, 'resize', schedulePillPosition, { passive: true });
  addListener(window, 'yt-navigate-finish', onNavigate);
  addListener(window, 'yt-page-data-updated', onNavigate);
  addListener(document, 'visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushPendingSave();
  });
  addListener(window, 'pagehide', () => {
    flushPendingSave();
    if (isPopoutOpen()) dockBack({ hideDrawer: true }); // It can't work without this page
  });
  addListener(window, 'beforeunload', flushPendingSave);

  // Init
  onFullscreenChange();
  openPageVideo(currentPageVideoId());
  schedulePillRetries();
  if (IN_APP) startApp();
  else trackInterval(maybeAutoDownload, 60 * 1000);
  logStatus(`K-Pop Fit Rater v${SCRIPT_VERSION} ready.`, 'info');

  function warnOtherCopy() {
    logStatus('Another copy of this script is also installed. Delete the older one in your userscript manager.', 'warn');
  }
  if (otherCopyFound) warnOtherCopy();
  trackTimeout(() => {
    // A copy that starts after this one removes our panel, so put it back
    if (host.isConnected) return;
    const other = document.getElementById(HOST_ID);
    if (other) other.remove();
    document.documentElement.appendChild(host);
    if (!otherCopyFound) warnOtherCopy();
    otherCopyFound = true;
  }, 3000);
})();
