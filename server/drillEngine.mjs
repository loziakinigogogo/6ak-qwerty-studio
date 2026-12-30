export const LANGUAGE_ALPHABETS = {
  en: 'abcdefghijklmnopqrstuvwxyz',
  pinyin: 'abcdefghijklmnopqrstuwxyz', // 25 letters (excludes v)
  romaji: 'abcdefghijkmnoprstuwyz', // 22 standard Hepburn/Kunrei letters (excludes l, q, v, x)
};

export function getAlphabetForLanguage(language) {
  const lang = typeof language === 'string' ? language.trim().toLowerCase() : 'all';
  const chars = LANGUAGE_ALPHABETS[lang] || LANGUAGE_ALPHABETS.en;
  return new Set(chars.split(''));
}

export const DEFAULT_CURATED_CHUNKS = {
  en: [
    // Classic suffixes, prefixes, roots & high-frequency blends
    'tion', 'sion', 'ment', 'ness', 'able', 'ible', 'ance', 'ence', 'ing', 'est',
    'pre', 'pro', 'con', 'com', 'sub', 'str', 'thr', 'ght', 'whi', 'whe',
    'who', 'wor', 'wit', 'way', 'now', 'new', 'own', 'low', 'how', 'view',
    'show', 'know', 'grow', 'flow', 'work', 'word', 'week', 'wait', 'walk', 'warm',
    'warn', 'wave', 'weak', 'wear', 'well', 'west', 'wide', 'wild', 'will', 'wind',
    'wire', 'wise', 'wish', 'with', 'wrap',
    // Q-rich
    'que', 'qui', 'qua', 'quo', 'req', 'seq', 'quit', 'quiz', 'quad', 'equa',
    'freq', 'uniq', 'aqua', 'quip',
    // J-rich
    'just', 'join', 'jump', 'ject', 'judg', 'jour', 'maj', 'obj', 'adj', 'proj',
    'subj', 'inj', 'conj', 'enjoy', 'jail', 'jest', 'jolt', 'joke', 'java', 'json',
    'jaws', 'jazz', 'judo', 'jury',
    // Z-rich
    'zero', 'zone', 'size', 'maze', 'gaze', 'lazy', 'zoom', 'zeal', 'fuzz', 'buzz',
    'doze', 'haze', 'whiz', 'sizz', 'cozy', 'zest', 'zinc', 'zany',
    // X-rich
    'ext', 'exp', 'exc', 'exa', 'exe', 'fix', 'mix', 'box', 'fox', 'tax',
    'max', 'next', 'text', 'flex', 'flux', 'apex', 'axis', 'exit', 'exam', 'exec',
    'pix', 'six', 'wax', 'unix', 'ajax', 'crux', 'onyx', 'hex', 'axle',
    // V-rich
    'very', 'vast', 'verb', 'vert', 'void', 'vote', 'over', 'ever', 'even', 'have',
    'give', 'live', 'love', 'move', 'save', 'five', 'dive', 'vibe', 'vain',
    'vary', 'vein', 'vent', 'vest', 'vow',
    // K-rich
    'keep', 'kind', 'king', 'key', 'kick', 'knit', 'back', 'pack', 'pick', 'lock',
    'look', 'book', 'dark', 'mark', 'park', 'fork', 'link', 'pink', 'sink', 'task',
    'risk', 'desk', 'disk', 'mask', 'make', 'take', 'wake', 'like', 'bike', 'poke',
    // F-rich
    'from', 'form', 'fast', 'fact', 'face', 'fade', 'fail', 'fair', 'fall', 'find',
    'fine', 'fire', 'firm', 'fish', 'flat', 'flip', 'fold', 'font', 'food', 'foot',
    'free', 'full', 'fund', 'soft', 'left', 'lift', 'gift', 'self', 'half', 'life',
    'safe', 'diff', 'off',
    // General high-frequency English roots & chunks
    'that', 'this', 'them', 'then', 'they', 'than', 'part', 'past', 'path', 'pass',
    'page', 'pair', 'plan', 'play', 'plus', 'port', 'post', 'host', 'cost', 'most',
    'lost', 'last', 'list', 'line', 'load', 'loop', 'long', 'good', 'goal', 'gold',
    'grid', 'grip', 'gray', 'grab', 'glad', 'glow', 'blue', 'bold', 'bond', 'boot',
    'born', 'both', 'band', 'bank', 'base', 'beat', 'been', 'bell', 'belt', 'bend',
    'best', 'beta', 'bias', 'bind', 'bird', 'bite', 'body', 'card', 'care', 'case',
    'cash', 'cast', 'cell', 'chat', 'chip', 'cite', 'city', 'clip', 'club', 'clue',
    'cold', 'come', 'cool', 'copy', 'core', 'cord', 'crop', 'crew', 'cyan', 'deep',
    'deal', 'dear', 'debt', 'deck', 'demo', 'deny', 'dial', 'dice', 'done', 'door',
    'down', 'drag', 'draw', 'drop', 'dual', 'dusk', 'dust', 'duty', 'each', 'earn',
    'ease', 'east', 'easy', 'edge', 'edit', 'else', 'emit', 'epic', 'hall', 'halt',
    'hand', 'hang', 'hard', 'harm', 'hash', 'head', 'heal', 'heap', 'hear', 'heat',
    'held', 'help', 'here', 'hero', 'hide', 'high', 'hill', 'hint', 'hire', 'hold',
    'hole', 'home', 'hook', 'hope', 'horn', 'hour', 'huge', 'hunt', 'hurt', 'icon',
    'idea', 'idle', 'inch', 'info', 'init', 'iron', 'item', 'mail', 'main', 'many',
    'mass', 'mate', 'math', 'meal', 'mean', 'meet', 'melt', 'memo', 'mend', 'menu',
    'mere', 'mesh', 'meta', 'mild', 'mile', 'milk', 'mind', 'mine', 'mint', 'miss',
    'mist', 'mock', 'mode', 'moon', 'more', 'much', 'mute', 'myth', 'nail', 'name',
    'navy', 'near', 'neat', 'neck', 'need', 'nest', 'news', 'nice', 'nine', 'node',
    'norm', 'nose', 'note', 'noun', 'null', 'numb', 'oath', 'obey', 'omit', 'once',
    'only', 'open', 'oral', 'pace', 'pact', 'paid', 'pain', 'palm', 'pane', 'peak',
    'peek', 'peel', 'peer', 'pend', 'perk', 'perm', 'pile', 'pine', 'ping', 'pipe',
    'pity', 'plot', 'plug', 'plum', 'poem', 'poet', 'pole', 'poll', 'pond', 'pool',
    'poor', 'pore', 'pose', 'pour', 'pray', 'prep', 'prod', 'prop', 'pull', 'pump',
    'pure', 'push', 'rate', 'rare', 'read', 'real', 'rest', 'rich', 'ride', 'ring',
    'rise', 'road', 'rock', 'role', 'roll', 'roof', 'room', 'root', 'rope', 'rose',
    'rule', 'rush', 'same', 'sand', 'scan', 'seal', 'seat', 'seed', 'seek', 'seem',
    'seen', 'sell', 'send', 'sent', 'ship', 'shop', 'shot', 'shut', 'side', 'sign',
    'silk', 'sing', 'site', 'skin', 'skip', 'slip', 'slow', 'snap', 'snow', 'soil',
    'sold', 'sole', 'some', 'song', 'soon', 'sort', 'soul', 'span', 'spin', 'spot',
    'star', 'stay', 'stem', 'step', 'stop', 'such', 'suit', 'sure', 'swim', 'sync',
    'into', 'onto', 'auto', 'data', 'date', 'code', 'byte', 'type', 'typo', 'undo',
    'unit', 'unto', 'upon', 'urge', 'used', 'user', 'yard', 'yarn', 'year', 'yell',
    'yoga', 'your', 'duct', 'spec', 'dict', 'rupt', 'sect', 'serv', 'sist', 'solv',
    'stat', 'tact', 'tain', 'tend', 'tens', 'term', 'terr', 'test', 'trib', 'turb',
  ],
  pinyin: [
    'ang', 'eng', 'ing', 'ong', 'ian', 'iao', 'uan', 'uai', 'uang', 'iong', 'iang',
    'zhang', 'zheng', 'zhong', 'zhuan', 'zhun', 'zhuo',
    'chang', 'cheng', 'chong', 'chuan', 'chun',
    'shang', 'sheng', 'shuan', 'shun', 'shuo',
    'bang', 'beng', 'bian', 'biao', 'bing', 'ben', 'bai', 'ban', 'bao', 'bin',
    'pang', 'peng', 'pian', 'piao', 'ping', 'pao', 'pai', 'pan', 'pin', 'pei',
    'mang', 'meng', 'mian', 'miao', 'ming', 'mai', 'man', 'mao', 'mou', 'min',
    'fang', 'feng', 'fei', 'fen', 'fou', 'fan',
    'dang', 'deng', 'dian', 'diao', 'ding', 'dong', 'duan', 'dai', 'dan', 'dao', 'dou', 'duo',
    'tang', 'teng', 'tian', 'tiao', 'ting', 'tong', 'tuan', 'tai', 'tan', 'tao', 'tou', 'tuo',
    'nang', 'neng', 'nian', 'niao', 'ning', 'nong', 'nuan', 'nai', 'nan', 'nao', 'nou', 'nuo', 'nin',
    'lang', 'leng', 'lian', 'liao', 'ling', 'long', 'luan', 'lai', 'lan', 'lao', 'lou', 'luo', 'lin',
    'gang', 'geng', 'gong', 'guan', 'guai', 'guang', 'gai', 'gan', 'gao', 'gou', 'guo',
    'kang', 'keng', 'kong', 'kuan', 'kuai', 'kuang', 'kai', 'kan', 'kao', 'kou', 'kuo',
    'hang', 'heng', 'hong', 'huan', 'huai', 'huang', 'hai', 'han', 'hao', 'hou', 'huo',
    'jian', 'jiao', 'jing', 'jiong', 'juan', 'jiang', 'jue', 'jun', 'jin',
    'qian', 'qiao', 'qing', 'qiong', 'quan', 'qiang', 'que', 'qun', 'qin',
    'xian', 'xiao', 'xing', 'xiong', 'xuan', 'xiang', 'xue', 'xun', 'xin',
    'rang', 'reng', 'rong', 'ruan', 'ren', 'ran', 'rao', 'rou', 'ruo',
    'zang', 'zeng', 'zong', 'zuan', 'zai', 'zan', 'zao', 'zou', 'zuo',
    'cang', 'ceng', 'cong', 'cuan', 'cai', 'can', 'cao', 'cou', 'cuo',
    'sang', 'seng', 'song', 'suan', 'sai', 'san', 'sao', 'sou', 'suo',
    'wang', 'weng', 'wei', 'wen', 'wai', 'wan',
    'yang', 'ying', 'yong', 'yuan', 'yue', 'yin', 'yan', 'yao', 'you',
    'shen', 'shan', 'shao', 'shou',
    'chen', 'chan', 'chao', 'chou',
    'zhen', 'zhan', 'zhao', 'zhou',
  ],
  romaji: [
    'shite', 'mash', 'desu', 'masu', 'kara', 'koto', 'mono', 'nara', 'tame', 'made',
    'dake', 'kedo', 'nado', 'yori', 'hodo', 'tsuz', 'tsuk', 'tsut', 'chot', 'chig',
    'kaku', 'kiku', 'koko', 'kono', 'kuru', 'kure', 'kaze', 'kawa', 'kane', 'kami',
    'kagi', 'kabe', 'fuyu', 'furu', 'fune', 'fuku', 'futa', 'fumi', 'fuan', 'futo',
    'waka', 'waza', 'wara', 'wata', 'waku', 'wasu', 'waru', 'wani',
    'jikan', 'jibun', 'jiki', 'jiko', 'jimu', 'jyun', 'jyou', 'jido',
    'puro', 'peji', 'pata', 'pika', 'pita', 'posu', 'ppoi', 'pan', 'pinto',
    'zutto', 'zenbu', 'zaru', 'zoku', 'zure', 'zawa', 'zass',
    'betsu', 'bunka', 'basho', 'baku', 'bango', 'benri', 'boku', 'boshu',
    'gaku', 'gengo', 'gogo', 'goza', 'gurai', 'genki', 'gyou', 'giji',
    'dais', 'doko', 'dono', 'dore', 'dous', 'demo', 'deki', 'denwa',
    'hana', 'haru', 'hito', 'hoka', 'hont', 'heya', 'hashi', 'fufu',
    'machi', 'mado', 'mata', 'mizu', 'michi', 'mina', 'miru', 'motsu', 'moto', 'muri',
    'yaku', 'yama', 'yasu', 'yaru', 'yoku', 'yomu', 'yoru', 'yume', 'yuri',
    'naka', 'nani', 'naru', 'naze', 'neko', 'neru', 'niku', 'nishi', 'nobu', 'nomu', 'noru',
    'raku', 'rensh', 'riyu', 'roku', 'ryou',
    'saki', 'saku', 'sama', 'sara', 'seka', 'shig', 'shika', 'shin', 'shir',
    'soko', 'sono', 'sora', 'sore', 'sugu', 'suki', 'sumu', 'suru',
    'tabe', 'tabi', 'tada', 'taka', 'tano', 'tate', 'tato', 'tegi', 'teki', 'tenki',
    'tobi', 'toki', 'toko', 'tome', 'tomo', 'tori', 'toshi', 'tsug', 'tsui', 'tsum',
    'uchi', 'ugok', 'uker', 'umai', 'unten', 'ures', 'usui', 'utau',
    'chizu', 'chika', 'kuchi', 'bachi',
    'aida', 'atar', 'atsum', 'ikur', 'imas', 'iroi', 'isog', 'itad', 'itsum',
    'oish', 'okur', 'omoi', 'onaj', 'osoi', 'owar',
    'fume', 'furo',
  ],
};

// Deduplicate and verify 3-5 lowercase ASCII constraints once at module load
for (const lang of Object.keys(DEFAULT_CURATED_CHUNKS)) {
  const seen = new Set();
  const clean = [];
  for (const raw of DEFAULT_CURATED_CHUNKS[lang]) {
    const c = raw.toLowerCase().trim();
    if (!/^[a-z]{3,5}$/.test(c)) continue;
    if (seen.has(c)) continue;
    seen.add(c);
    clean.push(c);
  }
  DEFAULT_CURATED_CHUNKS[lang] = clean;
}

// Backward-compatible alias
export const CURATED_CHUNKS = DEFAULT_CURATED_CHUNKS;

// Standard Mandarin Pinyin syllable set (~410 syllables) for boundary-aware segmentation
const VALID_PINYIN_SYLLABLES = new Set([
  'a', 'ai', 'an', 'ang', 'ao',
  'ba', 'bai', 'ban', 'bang', 'bao', 'bei', 'ben', 'beng', 'bi', 'bian', 'biao', 'bie', 'bin', 'bing', 'bo', 'bu',
  'ca', 'cai', 'can', 'cang', 'cao', 'ce', 'cen', 'ceng', 'cha', 'chai', 'chan', 'chang', 'chao', 'che', 'chen', 'cheng', 'chi', 'chong', 'chou', 'chu', 'chua', 'chuai', 'chuan', 'chuang', 'chui', 'chun', 'chuo', 'ci', 'cong', 'cou', 'cu', 'cuan', 'cui', 'cun', 'cuo',
  'da', 'dai', 'dan', 'dang', 'dao', 'de', 'dei', 'den', 'deng', 'di', 'dia', 'dian', 'diao', 'die', 'ding', 'diu', 'dong', 'dou', 'du', 'duan', 'dui', 'dun', 'duo',
  'e', 'ei', 'en', 'eng', 'er',
  'fa', 'fan', 'fang', 'fei', 'fen', 'feng', 'fo', 'fou', 'fu',
  'ga', 'gai', 'gan', 'gang', 'gao', 'ge', 'gei', 'gen', 'geng', 'gong', 'gou', 'gu', 'gua', 'guai', 'guan', 'guang', 'gui', 'gun', 'guo',
  'ha', 'hai', 'han', 'hang', 'hao', 'he', 'hei', 'hen', 'heng', 'hong', 'hou', 'hu', 'hua', 'huai', 'huan', 'huang', 'hui', 'hun', 'huo',
  'ji', 'jia', 'jian', 'jiang', 'jiao', 'jie', 'jin', 'jing', 'jiong', 'jiu', 'ju', 'juan', 'jue', 'jun',
  'ka', 'kai', 'kan', 'kang', 'kao', 'ke', 'kei', 'ken', 'keng', 'kong', 'kou', 'ku', 'kua', 'kuai', 'kuan', 'kuang', 'kui', 'kun', 'kuo',
  'la', 'lai', 'lan', 'lang', 'lao', 'le', 'lei', 'leng', 'li', 'lia', 'lian', 'liang', 'liao', 'lie', 'lin', 'ling', 'liu', 'lo', 'long', 'lou', 'lu', 'luan', 'lue', 'lun', 'luo', 'lv',
  'ma', 'mai', 'man', 'mang', 'mao', 'me', 'mei', 'men', 'meng', 'mi', 'mian', 'miao', 'mie', 'min', 'ming', 'miu', 'mo', 'mou', 'mu',
  'na', 'nai', 'nan', 'nang', 'nao', 'ne', 'nei', 'nen', 'neng', 'ni', 'nian', 'niang', 'niao', 'nie', 'nin', 'ning', 'niu', 'nong', 'nou', 'nu', 'nuan', 'nue', 'nuo', 'nv',
  'o', 'ou',
  'pa', 'pai', 'pan', 'pang', 'pao', 'pei', 'pen', 'peng', 'pi', 'pian', 'piao', 'pie', 'pin', 'ping', 'po', 'pou', 'pu',
  'qi', 'qia', 'qian', 'qiang', 'qiao', 'qie', 'qin', 'qing', 'qiong', 'qiu', 'qu', 'quan', 'que', 'qun',
  'ran', 'rang', 'rao', 're', 'ren', 'reng', 'ri', 'rong', 'rou', 'ru', 'rua', 'ruan', 'rui', 'run', 'ruo',
  'sa', 'sai', 'san', 'sang', 'sao', 'se', 'sen', 'seng', 'sha', 'shai', 'shan', 'shang', 'shao', 'she', 'shei', 'shen', 'sheng', 'shi', 'shou', 'shu', 'shua', 'shuai', 'shuan', 'shuang', 'shui', 'shun', 'shuo', 'si', 'song', 'sou', 'su', 'suan', 'sui', 'sun', 'suo',
  'ta', 'tai', 'tan', 'tang', 'tao', 'te', 'teng', 'ti', 'tian', 'tiao', 'tie', 'ting', 'tong', 'tou', 'tu', 'tuan', 'tui', 'tun', 'tuo',
  'wa', 'wai', 'wan', 'wang', 'wei', 'wen', 'weng', 'wo', 'wu',
  'xi', 'xia', 'xian', 'xiang', 'xiao', 'xie', 'xin', 'xing', 'xiong', 'xiu', 'xu', 'xuan', 'xue', 'xun',
  'ya', 'yan', 'yang', 'yao', 'ye', 'yi', 'yin', 'ying', 'yo', 'yong', 'you', 'yu', 'yuan', 'yue', 'yun',
  'za', 'zai', 'zan', 'zang', 'zao', 'ze', 'zei', 'zen', 'zeng', 'zha', 'zhai', 'zhan', 'zhang', 'zhao', 'zhe', 'zhei', 'zhen', 'zheng', 'zhi', 'zhong', 'zhou', 'zhu', 'zhua', 'zhuai', 'zhuan', 'zhuang', 'zhui', 'zhun', 'zhuo', 'zi', 'zong', 'zou', 'zu', 'zuan', 'zui', 'zun', 'zuo',
]);

// Known English roots/affixes/blends for clean morpheme extraction
const EN_MORPHEMES = [
  'tion', 'sion', 'ment', 'ness', 'able', 'ible', 'ance', 'ence', 'ight', 'ough',
  'inter', 'trans', 'under', 'over', 'auto', 'pre', 'pro', 'con', 'com', 'sub',
  'dis', 'mis', 'out', 'ject', 'vert', 'duct', 'spect', 'press', 'tract', 'graph',
  'phon', 'dict', 'form', 'port', 'flex', 'flux', 'sync', 'quad', 'equa', 'freq',
  'uniq', 'work', 'word', 'ward', 'ship', 'less', 'full', 'ing', 'ers', 'est',
  'ize', 'ise', 'ify', 'ate', 'ous', 'ive', 'ary', 'ory', 'ist', 'ism',
  'str', 'thr', 'scr', 'spr', 'whi', 'whe', 'wor', 'que', 'qui', 'qua',
];

const VALID_TRIPLE_CONSONANTS = /^(str|scr|spr|spl|thr|shr|chr|squ|sch|nch|nth|rth|ght|cts|sts|nds|ngs|nts|mps|lpt)/;
const ROMAJI_MORA_RE = /(?:([kgztdpbscfj])\1)?(?:sh[auoie]|ch[auoie]|ts[u]|[kgztdnhbpmyrwj]y[auo]|f[aeiou]|[kgsztdnhbpmyrwj][aeiou]|[aeiou]|n(?![aeiouy]))/g;

function round10(n, min, max) {
  return Math.max(min, Math.min(max, Math.round(n / 10) * 10));
}

export function computePacePresets(avgWpm) {
  const effectiveWpm = avgWpm && avgWpm > 0 ? Math.max(20, Math.min(120, Number(avgWpm))) : 35;
  const baseIki = 12000 / effectiveWpm;
  return {
    relaxed: round10(baseIki * 1.35, 260, 620),
    recommended: round10(baseIki * 1.03, 180, 480),
    advanced: round10(baseIki * 0.78, 140, 380),
    sprint: round10(baseIki * 0.6, 110, 300),
  };
}

/**
 * Segment a lowercase ASCII pinyin word into valid Mandarin syllables using DP
 * (prefers fewest syllables / longest valid matches, O(L^2)).
 */
export function segmentPinyinSyllables(word) {
  const s = String(word || '').toLowerCase();
  const n = s.length;
  if (n === 0) return [];

  // dp[i] = { count, prev, syl } for prefix s[0..i)
  const dp = new Array(n + 1).fill(null);
  dp[0] = { count: 0, prev: -1, syl: '' };

  for (let i = 1; i <= n; i += 1) {
    const start = Math.max(0, i - 6);
    for (let j = start; j < i; j += 1) {
      if (!dp[j]) continue;
      const sub = s.slice(j, i);
      if (!VALID_PINYIN_SYLLABLES.has(sub)) continue;
      const candCount = dp[j].count + 1;
      // Prefer fewer syllables (longer valid matches like zhong vs zho+ng)
      if (!dp[i] || candCount < dp[i].count) {
        dp[i] = { count: candCount, prev: j, syl: sub };
      }
    }
  }

  if (!dp[n]) return [];
  const syllables = [];
  let cur = n;
  while (cur > 0 && dp[cur]) {
    syllables.push(dp[cur].syl);
    cur = dp[cur].prev;
  }
  return syllables.reverse();
}

/**
 * Segment a lowercase ASCII romaji word into Hepburn/Kunrei morae.
 */
export function segmentRomajiMorae(word) {
  const s = String(word || '').toLowerCase();
  if (!s) return [];
  const morae = [];
  let covered = 0;
  ROMAJI_MORA_RE.lastIndex = 0;
  let match;
  while ((match = ROMAJI_MORA_RE.exec(s)) !== null) {
    if (match.index !== covered) {
      // Unaligned character gap; bail cleanly so we never emit corrupt fragments
      return [];
    }
    morae.push(match[0]);
    covered += match[0].length;
  }
  return covered === s.length ? morae : [];
}

function isPronounceableEnglishStem(stem) {
  if (!/^[a-z]{3,4}$/.test(stem)) return false;
  if (!/[aeiouy]/.test(stem)) return false;
  // Reject bare endings impossible in English stems
  if (/[qj]$/.test(stem)) return false;
  // Reject awkward 3+ consonant runs unless matching known valid clusters
  const runs = stem.match(/[^aeiouy]{3,}/g) || [];
  for (const run of runs) {
    if (!VALID_TRIPLE_CONSONANTS.test(run)) return false;
  }
  return true;
}

function hasAnyTarget(text, targetSet) {
  for (const ch of text) {
    if (targetSet.has(ch)) return true;
  }
  return false;
}

/**
 * Language-boundary-aware chunk extraction from corpus words.
 */
export function extractCorpusChunks(corpusWords = [], language = 'en', targetSet = new Set()) {
  const freqMap = new Map();
  if (!Array.isArray(corpusWords)) return freqMap;

  const normLang =
    language === 'pinyin' || language === 'romaji' || language === 'en' ? language : 'en';

  const recordChunk = (chunk) => {
    if (chunk.length < 3 || chunk.length > 5) return;
    if (!/^[a-z]+$/.test(chunk)) return;
    if (targetSet.size > 0 && !hasAnyTarget(chunk, targetSet)) return;
    freqMap.set(chunk, (freqMap.get(chunk) || 0) + 1);
  };

  for (const raw of corpusWords) {
    const text = String(raw || '').toLowerCase();
    const tokens = text.match(/[a-z]+/g) || [];

    for (const token of tokens) {
      if (token.length < 3) continue;

      if (normLang === 'pinyin') {
        const syllables = segmentPinyinSyllables(token);
        if (syllables.length === 0) continue;
        // Emit single syllables (3-5 chars)
        for (const syl of syllables) {
          if (syl.length >= 3 && syl.length <= 5) {
            recordChunk(syl);
          }
        }
        // Emit adjacent 2-syllable pairs with total length 4-5 (e.g. ciku, mulu, sudu, jilu)
        for (let i = 0; i < syllables.length - 1; i += 1) {
          const pair = syllables[i] + syllables[i + 1];
          if (pair.length >= 4 && pair.length <= 5) {
            recordChunk(pair);
          }
        }
      } else if (normLang === 'romaji') {
        const morae = segmentRomajiMorae(token);
        if (morae.length === 0) continue;
        for (let i = 0; i < morae.length; i += 1) {
          let buf = '';
          for (let j = i; j < morae.length && j < i + 3; j += 1) {
            buf += morae[j];
            if (buf.length > 5) break;
            if (buf.length >= 3) {
              recordChunk(buf);
            }
          }
        }
      } else {
        // English: whole short words, known morphemes, or pronounceable stems
        if (token.length >= 3 && token.length <= 5) {
          recordChunk(token);
          continue;
        }
        let matchedMorpheme = false;
        for (const morph of EN_MORPHEMES) {
          if (morph.length >= 3 && morph.length <= 5 && token.includes(morph)) {
            recordChunk(morph);
            matchedMorpheme = true;
          }
        }
        if (!matchedMorpheme) {
          const head4 = token.slice(0, 4);
          if (isPronounceableEnglishStem(head4)) {
            recordChunk(head4);
          } else {
            const head3 = token.slice(0, 3);
            if (isPronounceableEnglishStem(head3)) recordChunk(head3);
          }
          const tail4 = token.slice(-4);
          if (isPronounceableEnglishStem(tail4)) {
            recordChunk(tail4);
          }
        }
      }
    }
  }

  return freqMap;
}

// Backward-compatible alias for any external caller
export function extractCorpusNgrams(corpusWords = [], targetSet = new Set()) {
  return extractCorpusChunks(corpusWords, 'en', targetSet);
}

export function shuffleWithSpacing(items) {
  if (items.length <= 2) return items.slice();
  const pool = items.slice();
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  // Gently avoid identical leading target keys consecutively
  for (let i = 1; i < pool.length - 1; i += 1) {
    const prevKey = pool[i - 1]?.targetHits?.[0];
    if (prevKey && pool[i]?.targetHits?.[0] === prevKey) {
      const swapIdx = pool.findIndex((item, idx) => idx > i && item?.targetHits?.[0] !== prevKey);
      if (swapIdx !== -1) {
        [pool[i], pool[swapIdx]] = [pool[swapIdx], pool[i]];
      }
    }
  }
  return pool;
}

export function generateDrillChunks({
  targetKeys = [],
  language = 'en',
  corpusWords = [],
  confusionPairs = [],
  curatedChunks = null,
  excludeTexts = null,
  cooldownTexts = null,
  count = 12,
} = {}) {
  const normLang =
    language === 'pinyin' || language === 'romaji' || language === 'en' ? language : 'en';

  const normalizedTargets = [];
  const targetSet = new Set();
  for (const raw of Array.isArray(targetKeys) ? targetKeys : []) {
    const ch = String(raw || '').toLowerCase().trim();
    if (/^[a-z]$/.test(ch) && !targetSet.has(ch)) {
      targetSet.add(ch);
      normalizedTargets.push(ch);
    }
  }
  if (normalizedTargets.length === 0) {
    for (const ch of ['t', 'n', 'i', 'a']) {
      targetSet.add(ch);
      normalizedTargets.push(ch);
    }
  }

  const desiredCount = Math.max(0, Math.min(30, Number(count) ?? 12));
  if (desiredCount === 0) {
    return { chunks: [], matchedConfusionPairs: [] };
  }
  const excludedSet = excludeTexts instanceof Set ? excludeTexts : new Set(Array.isArray(excludeTexts) ? excludeTexts : []);
  const cooldownSet = cooldownTexts instanceof Set ? cooldownTexts : new Set(Array.isArray(cooldownTexts) ? cooldownTexts : []);

  // Build relevant confusion pairs map
  const relevantPairs = [];
  const seenPair = new Set();
  for (const cp of Array.isArray(confusionPairs) ? confusionPairs : []) {
    const expected = String(cp.expected || '').toLowerCase().trim();
    const actual = String(cp.actual || '').toLowerCase().trim();
    const cpCount = Number(cp.count) || 0;
    if (!/^[a-z]$/.test(expected) || !/^[a-z]$/.test(actual) || expected === actual) continue;
    if (!targetSet.has(expected) && !targetSet.has(actual)) continue;
    const key = `${expected}->${actual}`;
    if (seenPair.has(key)) continue;
    seenPair.add(key);
    relevantPairs.push({
      pair: `${expected.toUpperCase()}→${actual.toUpperCase()}`,
      expected,
      actual,
      count: cpCount,
    });
  }

  const curatedList =
    Array.isArray(curatedChunks) && curatedChunks.length > 0
      ? curatedChunks
          .map((s) => String(s || '').toLowerCase().trim())
          .filter((s) => /^[a-z]{3,5}$/.test(s))
      : DEFAULT_CURATED_CHUNKS[normLang] || DEFAULT_CURATED_CHUNKS.en;
  const curatedSet = new Set(curatedList);
  const chunkFreq = extractCorpusChunks(corpusWords, normLang, targetSet);

  const candidates = new Map();

  // Add curated / custom roots
  for (const text of curatedList) {
    candidates.set(text, {
      text,
      source: 'root',
      freq: chunkFreq.get(text) || 0,
    });
  }

  // Fallback to English curated chunks for any requested key outside the language alphabet
  const langAlphabet = getAlphabetForLanguage(normLang);
  const outOfAlphabetTargets = normalizedTargets.filter((k) => !langAlphabet.has(k));
  if (outOfAlphabetTargets.length > 0 && normLang !== 'en') {
    for (const text of DEFAULT_CURATED_CHUNKS.en) {
      if (candidates.has(text)) continue;
      if (outOfAlphabetTargets.some((k) => text.includes(k))) {
        candidates.set(text, {
          text,
          source: 'root',
          freq: 0,
        });
      }
    }
  }

  // Per-key quota for corpus chunks (eliminates cold-key starvation from global Top-N slicing)
  const sortedCorpus = Array.from(chunkFreq.entries())
    .filter(([sub]) => !curatedSet.has(sub))
    .sort((a, b) => b[1] - a[1] || a[0].length - b[0].length);

  for (const key of normalizedTargets) {
    const matchingForKey = sortedCorpus.filter(([sub]) => sub.includes(key));
    const frequentForKey = matchingForKey.filter(([, freq]) => freq >= 2);
    const usePool = frequentForKey.length >= 12 ? frequentForKey : matchingForKey;

    let added = 0;
    for (const [text, freq] of usePool) {
      if (added >= 40) break;
      if (!candidates.has(text)) {
        candidates.set(text, { text, source: 'corpus', freq });
      }
      added += 1;
    }
  }

  // Score candidates (rebalanced curated bonus +1.2 so corpus chunks surface naturally)
  const scored = [];
  for (const item of candidates.values()) {
    const { text, source, freq } = item;
    if (excludedSet.has(text)) continue;
    const hitKeys = [];
    let totalOccurrences = 0;
    for (const k of normalizedTargets) {
      if (text.includes(k)) {
        hitKeys.push(k);
        for (const ch of text) {
          if (ch === k) totalOccurrences += 1;
        }
      }
    }
    if (hitKeys.length === 0) continue;

    let bestPair = null;
    for (const cp of relevantPairs) {
      if (text.includes(cp.expected) && text.includes(cp.actual)) {
        if (!bestPair || cp.count > bestPair.count) {
          bestPair = cp;
        }
      }
    }

    const cooldownPenalty = cooldownSet.has(text) ? -4.0 : 0;
    const score =
      hitKeys.length * 3.0 +
      totalOccurrences * 1.2 +
      (bestPair ? 4.5 : 0) +
      (source === 'root' ? 1.2 : 0) +
      Math.min(2.5, Math.log2(freq + 1)) +
      cooldownPenalty +
      Math.random() * 1.4;

    scored.push({
      text,
      source,
      targetHits: hitKeys,
      confusionPair: bestPair ? bestPair.pair : null,
      matchedPairKey: bestPair ? `${bestPair.expected}->${bestPair.actual}` : null,
      score,
    });
  }

  scored.sort((a, b) => b.score - a.score);

  const selected = [];
  const usedTexts = new Set();

  // Balanced round-robin selection across target keys first
  const byKey = new Map();
  for (const k of normalizedTargets) {
    byKey.set(
      k,
      scored.filter((c) => c.targetHits.includes(k))
    );
  }

  let progressed = true;
  let round = 0;
  while (selected.length < desiredCount && progressed && round < 4) {
    progressed = false;
    for (const k of normalizedTargets) {
      if (selected.length >= desiredCount) break;
      const list = byKey.get(k) || [];
      const pick = list.find((c) => !usedTexts.has(c.text));
      if (pick) {
        usedTexts.add(pick.text);
        selected.push(pick);
        progressed = true;
      }
    }
    round += 1;
  }

  // Fill remaining slots by top score
  for (const c of scored) {
    if (selected.length >= desiredCount) break;
    if (!usedTexts.has(c.text)) {
      usedTexts.add(c.text);
      selected.push(c);
    }
  }

  const ordered = shuffleWithSpacing(selected);
  const matchedPairSet = new Set();
  const chunks = ordered.map((c, idx) => {
    if (c.confusionPair) matchedPairSet.add(c.confusionPair);
    return {
      id: `drill-${normLang}-${c.text}-${idx}`,
      text: c.text,
      targetHits: c.targetHits,
      confusionPair: c.confusionPair,
      source: c.source,
    };
  });

  return {
    chunks,
    matchedConfusionPairs: Array.from(matchedPairSet),
  };
}
