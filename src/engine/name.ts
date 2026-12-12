import {
  CHARS,
  GENDER_FEMALE,
  GENDER_MALE,
  GLOSS,
  HOMO_FULL,
  HOMO_INIT,
  isDataReady,
  LINE_GLOSS,
  POOL,
  REAL_ITEMS,
  RADICAL,
  RISK_HIGH,
  SINGLES,
} from './data';
import type {
  Book,
  CorpusBook,
  Delta,
  GenderSide,
  GenderTag,
  Named,
  Opts,
  PoolItem,
  RealItem,
  Result,
  SortKey,
} from './types';
import { toSimplified } from './simplified';
import { bookOrdinal, cleanSurname } from './types';

const BILABIAL = new Set(['b', 'p', 'm']);

// 姓氏清洗规则住在 types.ts（界面、存储、导入、链接四条路径共用），这里转出供界面沿用
export { cleanSurname };

export function readings(ch: string) {
  // 0.28.0：语料懒填充——init 完成前 CHARS 未就位。这里查不到就读「无读音」，
  // 与字不在表里的行为一致（空表），不替界面兜「加载完再查」的事（界面按 dataReady 门控结果区）
  if (!isDataReady()) return [];
  const info = CHARS[ch];
  if (!info) return [];
  return info.py.map((syl, i) => ({ syl, mark: info.pm[i] ?? syl, tone: info.t[i] ?? 0 }));
}

// 姓是多音字时界面列出可选项（默认读音常是错的）。姓已清洗过，取不到首字
// 只剩「姓为空」这一种情况，此时没有可选项。
export function surnameReadingOptions(sur: string, readCount: number) {
  const first = sur[0];
  return first !== undefined && readCount > 1 ? readings(first) : [];
}

// 姓可指定读音序号（多音姓如 曾/单/解，默认读音常是错的）；名的风险判定遍历所有读音组合
// 姓在查读音之前先过一遍繁简表：输入繁体姓（蘇、陳）也要拿得到音，否则音韵那条链会静默空转。
function surnameReadings(surname: string, pick: number) {
  return [...toSimplified(surname)].map((ch, i) => {
    const r = readings(ch);
    if (!r.length) return null;
    return i === 0 && r.length > pick ? r[pick] : r[0];
  });
}

// 读音选择器的可选条数按姓的首字算（引擎只把 pick 用在第 0 字上），复姓同样要能选
export const surnameReads = (surname: string) => readings([...toSimplified(surname)][0] ?? '').length;

// phonetics 依赖每个姓字都查得到读音：查不到就整条音韵链静默空转（谐音、声调、生僻全不判，分数白涨）。
// 引擎不替界面兜这个错，但必须把「查不到」这件事露出来。
export const isKnownSurname = (surname: string) =>
  [...surname].length > 0 && surnameReadings(toSimplified(surname), 0).every(Boolean);

const MAX_COMBOS = 4096;

// 字序反转提示：候选池里「AB / BA 都在」的对子（如 东可/可东）读音不同但似曾相识。
// 建一张双名池名字集合，phonetics 里查名字的反转是否也在池，命中就挂一条中性质提示（不扣分）。
// 0.28.0：语料由 data.init() 懒填充，模块级 const 会抓到空池——改成调用时才算（惰性记忆）。
let _POOL_TWOSET: Set<string> | null = null;
const poolTwoSet = (): Set<string> => {
  if (!isDataReady()) return new Set();
  return _POOL_TWOSET ?? (_POOL_TWOSET = new Set(POOL.filter((p) => [...p.name].length === 2).map((p) => p.name)));
};

function allCombos(charsArr: string[]) {
  let acc: { syl: string; tone: number }[][] = [[]];
  for (const ch of charsArr) {
    const rs = readings(ch);
    if (!rs.length) return [];
    const next: typeof acc = [];
    for (const p of acc)
      for (const r of rs) {
        if (next.length < MAX_COMBOS) next.push([...p, { syl: r.syl, tone: r.tone }]);
      }
    acc = next;
  }
  return acc;
}

function finalOf(syl: string) {
  // j/q/x/y 后的 u 实际是 ü（「 qu 」写 u 是拼写规则不是韵母差异），不归一就会漏判叠韵
  const m = syl.match(/^(ch|zh|sh|[bpmfdtnlgkhjqxrzcsyw])?(.*)$/);
  const ini = m?.[1] ?? '';
  const fin = m?.[2] ?? syl;
  return /^[jqxy]$/.test(ini) && fin.startsWith('u') ? `ü${fin.slice(1)}` : fin;
}

// 静态分只读构建期写进条目的事实，运行时不再判。famous（名句层）：语料相邻词频 90 分位 T（本轮 4），
// a ≥ T 的条目带 famous:true（旧口径「每书复现 ≥ 2」命中 58/1660 条且明月、君子都不在，已弃）。
// 阈值与逐条判定由 verify 4g 从 data/raw 独立重算，跑偏判红（build-data.mjs 同注释）。
function staticDeltas(item: Named & { famous?: boolean; tier?: string }): Delta[] {
  const d: Delta[] = [];
  const gap = item.gap ?? 1;
  if (item.tier !== 'C')
    d.push({ rule: `${[...item.name].length === 1 ? '单字在' : '两字同在'}名用字表 L0`, delta: 20 });
  if (item.redup) d.push({ rule: '典籍叠字（依依 燕燕 昭昭）', delta: 3 });
  if (gap === 2) d.push({ rule: '跨一字取词（不成固定词）', delta: -4 });
  else if (gap >= 3) d.push({ rule: '跨两字取词（取自同句读相隔位置）', delta: -8 });
  if (item.famous) d.push({ rule: '原句属名句层：这个词在典籍正文里反复出现', delta: 8 });
  if (item.book === 'chuci' || item.book === 'shijing') d.push({ rule: '出处为楚辞/诗经', delta: 3 });
  return d;
}

function phonetics(surname: string, name: string, surReading: number) {
  const deltas: Delta[] = [];
  const flags: string[] = [];
  const sur = surnameReadings(surname, surReading).filter(Boolean) as { syl: string; tone: number; mark: string }[];
  const nm = [...name].map((ch) => readings(ch)[0]).filter(Boolean) as { syl: string; tone: number; mark: string }[];
  if (sur.length !== [...surname].length || !nm.length) return { deltas, flags, readings: [], total: 0 };

  const seq = [...sur, ...nm];
  const tones = seq.map((x) => x.tone);
  if (seq.length >= 3 && tones.every((t) => t === tones[0])) deltas.push({ rule: '三字同声调，读起来平', delta: -8 });
  else if (new Set(tones).size > 1) deltas.push({ rule: '声调有起伏', delta: 6 });

  const nameInitials = nm.map((x) => x.syl.charAt(0));
  const [m0, m1] = nm;
  // nm 是逐字读音，双名的条数就是 2；取不到只可能是数据缺读音，此时不评双声叠韵
  if (nm.length === 2 && m0 && m1 && name[0] !== name[1]) {
    if (nameInitials[0] === nameInitials[1]) deltas.push({ rule: '名字双声（声母相同）', delta: -4 });
    else if (finalOf(m0.syl) === finalOf(m1.syl)) deltas.push({ rule: '名字叠韵', delta: -4 });
    else deltas.push({ rule: '声母韵母错开，连读顺口', delta: 6 });
  }
  const adj = [...sur.map((x) => x.syl.charAt(0)), ...nameInitials];
  for (let i = 1; i < adj.length; i++) {
    const prev = adj[i - 1];
    const cur = adj[i];
    if (!prev || !cur) continue;
    if (BILABIAL.has(prev) && BILABIAL.has(cur)) {
      deltas.push({ rule: `双唇音相邻（${prev}·${cur}）拗口`, delta: -6 });
      flags.push('拗口');
      break;
    }
  }

  const combos = allCombos([...surname, ...name]);
  const fullSet = new Set(combos.map((c) => c.map((x) => x.syl).join('')));
  const initSet = new Set(combos.map((c) => c.map((x) => x.syl.charAt(0)).join('')));
  const hitFull = HOMO_FULL.find((h) => fullSet.has(h.py));
  if (hitFull) {
    deltas.push({ rule: `连读谐音「${hitFull.w}」`, delta: -20 });
    flags.push(`谐音：${hitFull.w}`);
  } else {
    const hitInit = HOMO_INIT.find((h) => initSet.has(h.py));
    if (hitInit) {
      deltas.push({ rule: `简拼谐音「${hitInit.w}」`, delta: -12 });
      flags.push(`简拼似：${hitInit.w}`);
    }
  }

  // 名字本身（不含姓）的谐音：连读检查只看 姓+名 整串（3+ 音节），而 HOMO_FULL 里大量是 2 音节词
  // （meizi→妹子、yifu→义父…）。有姓时整串是 3 音节，永远撞不上 2 音节词；空姓时整串恰好 2 音节但
  // 界面又常不跑 plan。所以这里单独把「名字两字连读」拿去撞一遍全拼黑名单，有姓无姓都判得到。
  if (nm.length === 2) {
    const nmCombos = allCombos([...name]);
    const nmFull = new Set(nmCombos.map((c) => c.map((x) => x.syl).join('')));
    const nmHit = HOMO_FULL.find((h) => nmFull.has(h.py));
    if (nmHit && !hitFull) {
      deltas.push({ rule: `名字连读谐音「${nmHit.w}」`, delta: -20 });
      flags.push(`谐音：${nmHit.w}`);
    }
  }

  // 字序反转：名字两字倒过来也是候选池里的一条（读音不同，用户「似曾相识」）。中性质提示，不扣分。
  if ([...name].length === 2) {
    const rev = [...name].reverse().join('');
    if (rev !== name && poolTwoSet().has(rev)) flags.push(`字序反转「${rev}」也在候选池`);
  }

  if (name.length === 2 && RISK_HIGH.has(name)) deltas.push({ rule: `与高频现代词同形：${name}`, delta: -40 });
  else if (name.length === 2 && RISK_HIGH.has(surname + name))
    deltas.push({ rule: `连读与高频词同形：${surname}${name}`, delta: -40 });

  for (const ch of name) {
    const info = CHARS[ch];
    if (info && info.cf < 50) {
      deltas.push({ rule: `单字现代频度低（${ch}）`, delta: -10 });
      flags.push('较生僻');
      break;
    }
  }
  return {
    deltas,
    flags,
    readings: seq.map((x) => x.mark),
    total: 0,
  };
}

// 部首提示：只标康熙字典里落在 木/火/水/金/土 五部的字，其余留白。
// 这是「该字的部首是什么」的可核对事实，不是「该字五行属什么」的命理判断，故不参与筛选与打分。
export const radicalTags = (name: string) =>
  [...new Set([...name])]
    .map((ch) => ({ ch, el: RADICAL[ch] }))
    .filter((x): x is { ch: string; el: NonNullable<(typeof RADICAL)[string]> } => !!x.el);

// 字义：名用字逐字短释义（本义优先），查不到返回 null。只用于展示，不参与打分
export const glossOf = (ch: string): string | null => GLOSS[ch] ?? null;

// 多音字：名字里有多个读音的字（如 乐 lè/yuè、华 huá/huà）。名字读法不止一种，提示看原句与姓氏连读
export const polyphoneTags = (name: string) =>
  [...new Set([...name])].map((ch) => ({ ch, reads: CHARS[ch]?.pm ?? [] })).filter((x) => x.reads.length > 1);

// 字形/结构：逐字给出笔画与八类结构，并对「整名同结构」这条可核对的单调性给一句提示。
// 这是字形事实（该字是左右/上下…），不是吉凶判断，不参与筛选与打分。
export function shapeTags(name: string) {
  const uniq = [...new Set([...name])];
  const chars = uniq.map((ch) => ({ ch, st: CHARS[ch]?.st, sx: CHARS[ch]?.sx }));
  const strokes = [...name].reduce((a, ch) => a + (CHARS[ch]?.st ?? 0), 0);
  // 数据缺项时不装成 0：strokesTotal 为 null，界面据此说「笔画未收录」而不是「共 0 画」
  const strokesTotal = chars.every((c) => c.st != null) ? strokes : null;
  const sxs = uniq.map((ch) => CHARS[ch]?.sx).filter(Boolean) as string[];
  // 叠字（依依）天然同结构，不算单调；只对两个以上不同字判
  const sameStructure = uniq.length > 1 && sxs.length === uniq.length && new Set(sxs).size === 1;
  const note = sameStructure ? `${sxs[0]}结构连用，字形偏单调` : null;
  return { chars, strokes, strokesTotal, sameStructure, note };
}

// 小名/乳名：把名字里的字叠用（沐→沐沐），并给末字加「小」前缀（小沐）
export function nicknames(name: string) {
  const chars = [...new Set([...name])];
  const out = chars.map((c) => c + c);
  if (chars.length) out.push('小' + chars[chars.length - 1]);
  return [...new Set(out)];
}

// 用字流行度（估算）：依据 114 万真实姓名的用字频次（去姓后统计），分五档。
// 这是「这个字在真实名字里有多常用」的估算证据，不是户籍重名率
const POP_BANDS: { min: number; label: string }[] = [
  { min: 8000, label: '很常见' },
  { min: 2000, label: '常见' },
  { min: 500, label: '一般' },
  { min: 100, label: '少见' },
  { min: 0, label: '冷僻' },
];
export const popBand = (gn: number) => POP_BANDS.find((b) => gn >= b.min)!.label;
export const popScore = (name: string) => Math.max(0, ...[...name].map((ch) => CHARS[ch]?.gn ?? 0));
export function popularity(name: string) {
  const chars = [...new Set([...name])].map((ch) => {
    const gn = CHARS[ch]?.gn ?? 0;
    return { ch, gn, band: popBand(gn) };
  });
  // 初值给 null 而不是 chars[0]：名字为空时 chars 就是空数组，reduce 直接返回初值
  const lead = chars.reduce<{ ch: string; gn: number; band: ReturnType<typeof popBand> } | null>(
    (a, c) => (!a || c.gn > a.gn ? c : a),
    null,
  );
  return { chars, band: lead ? lead.band : '冷僻', lead };
}

// 逐字用字频次的最小值：筛「不含冷僻字」要用最小值；展示流行度用的是最大值（lead）
export const minGnOf = (name: string) => Math.min(...[...name].map((ch) => CHARS[ch]?.gn ?? 0));

// 独特度分（0-100，越高越独特）：gn 反算稀有度。rarityBase 看最高频字 maxGn（最常见的那个字仍罕见，整名才算不常见），
// rarityBonus 再看最低频字 minGn（两字都罕见比只有一个字罕见更独特）。缺数据的字按 gn=0 计，与 popScore 缺字归 0 的口径一致。
export function uniqueness(name: string): number {
  const gns = [...name].map((ch) => CHARS[ch]?.gn ?? 0);
  if (gns.length === 0) return 0;
  const maxGn = Math.max(0, ...gns);
  const minGn = Math.min(0, ...gns);
  const rarityBase = Math.max(0, (8000 - maxGn) / 8000);
  const rarityBonus = Math.max(0, (2000 - minGn) / 2000) * 0.3;
  return Math.round(Math.min(100, (rarityBase + rarityBonus) * 100));
}

// 字形/用字筛选：整名笔画上限、避开两字同结构、逐字用字频次下限。
// 全部是可核对的事实（笔画/结构/真实用字频次），不掺五行命理；缺数据的字不过度判罚（结构未知时不算单调）
function passesShape(name: string, opts: Opts) {
  if (opts.strokeMax > 0 && strokesOf(name) > opts.strokeMax) return false;
  if (opts.popFloor > 0 && minGnOf(name) < opts.popFloor) return false;
  if ((opts.popCeil ?? 0) > 0 && popScore(name) >= (opts.popCeil ?? 0)) return false;
  if (opts.noMonotone && name.length > 1 && shapeTags(name).sameStructure) return false;
  return true;
}

// 检索：命中名字、名字拼音（无声调）、出处篇名/作者，方便按音找字或按篇找名
export const namePinyin = (name: string) => [...name].map((ch) => readings(ch)[0]?.syl ?? '').join('');
export const searchText = (it: Named) => `${it.name}|${namePinyin(it.name)}|${it.title}|${it.author}`.toLowerCase();

// 旧实现「一个字命中就定性」，于是 尧圣/雪松/清洁 全被判偏女（183 条里 113 条只靠一票）。
// 现在：两侧都命中或都不命中＝中性；单侧命中时，只有每个字都指向同侧才算强命中，其余字在两表之外的标「疑似」。
export function genderOf(name: string, real?: { n?: number; side?: 'm' | 'f' | 'n' }): GenderTag {
  const chars = [...new Set([...name])];
  const fem = chars.filter((c) => GENDER_FEMALE.has(c));
  const male = chars.filter((c) => GENDER_MALE.has(c));
  const none = chars.filter((c) => !GENDER_FEMALE.has(c) && !GENDER_MALE.has(c));
  const label: Record<Exclude<GenderSide, 'n'>, string> = { f: '偏女', m: '偏男' };
  if (fem.length && male.length) {
    return {
      side: 'n',
      strong: false,
      basis: 'both-tables',
      why: `两表都有字（女：${fem.join('')}／男：${male.join('')}），不定性`,
    };
  }
  const side: GenderSide = fem.length ? 'f' : male.length ? 'm' : 'n';
  // 字表完全没有信号时，让真实姓名语料的标注顶上：这比「两个字都不在表里就一律中性」有依据得多
  if (side === 'n') {
    if (real?.side === 'm' || real?.side === 'f')
      return {
        side: real.side,
        strong: false,
        basis: 'corpus-side',
        why: `用字不在性别风格字表内，按真实姓名语料归入${real.side === 'f' ? '偏女' : '偏男'}（${real.n ?? 0} 人用过）`,
      };
    if (real?.side === 'n')
      return {
        side: 'n',
        strong: false,
        basis: 'corpus-neutral',
        why: `真实语料里男女都用（${real.n ?? 0} 人用过），用字也不在性别字表内`,
      };
    return { side: 'n', strong: false, basis: 'no-signal', why: '用字不在性别风格字表内' };
  }
  const hit = side === 'f' ? fem : male;
  const strong = none.length === 0;
  const basisText = `${label[side]}：${hit.join('')}（${side === 'f' ? '女' : '男'}表字）`;
  const conflict =
    (real?.side === 'm' || real?.side === 'f') && real.side !== side
      ? `性别风格字表判${label[side]}，真实姓名语料里 ${real.n ?? 0} 人却把它标成${label[real.side]}`
      : undefined;
  return {
    side,
    strong,
    basis: 'unilateral',
    why: strong ? basisText : `${basisText} · 其余 ${none.join('')} 无性别信号`,
    ...(conflict ? { conflict } : {}),
  };
}

// 0.28.0：同 POOL_TWOSET，语料懒填充后模块级 const 会抓空——改惰性（调用时才算）。
let _SINGLE_ITEMS: (Named & { famous?: boolean; tier?: string })[] | null = null;
const singleItems = (): (Named & { famous?: boolean; tier?: string })[] => {
  if (!isDataReady()) return [];
  return (
    _SINGLE_ITEMS ??
    (_SINGLE_ITEMS = SINGLES.map(
      (s) => ({ ...s, name: s.char, chars: [s.char] }) as unknown as Named & { famous?: boolean; tier?: string },
    ))
  );
};
// 收藏按 id 回查、自选页交叉核对都走这一份，所以真实人名档也得在里面（否则存进收藏的真实人名
// 重新打开就变成「查不到出处」）。
let _ALL_ITEMS: (Named & { famous?: boolean; tier?: string })[] | null = null;
const allItems = (): (Named & { famous?: boolean; tier?: string })[] => {
  if (!isDataReady()) return [];
  return _ALL_ITEMS ?? (_ALL_ITEMS = [...POOL, ...singleItems(), ...REAL_ITEMS]);
};

export function scoreItem(
  surname: string,
  it: Named & { famous?: boolean; tier?: string },
  opts: Opts,
  surReading: number,
): Result {
  const st = staticDeltas(it);
  const ph = phonetics(surname, it.name, surReading);
  const gender = genderOf(it.name, { n: it.rn, side: it.rs });
  // 加分口径与三档一致：偏男/偏女 命中看强弱（每字同侧 +4，靠一个字 +2）；
  // 中性命中时，「两表都有字」是中性档的正证给 +3，「无性别信号」只是没有证据，不加分。
  // 判定读 basis（结构化证据），不解析 why 文案——改文案不会悄悄改分数。
  const bonus = gender.side === 'n' ? (gender.basis === 'both-tables' ? 3 : 0) : gender.strong ? 4 : 2;
  const label = gender.side === 'n' ? '中性匹配' : gender.strong ? '性别风格强匹配' : '性别风格疑似匹配';
  const genderDelta: Delta[] =
    opts.gender !== 'any' && gender.side === opts.gender ? [{ rule: `${label} · ${gender.why}`, delta: bonus }] : [];
  const itemRisk = (it as unknown as { risk?: { word: string; freq: number } | null }).risk;
  const riskDelta: Delta[] =
    itemRisk && itemRisk.freq < 5000
      ? [{ rule: `与现代词同形：${itemRisk.word}（freq ${itemRisk.freq}）`, delta: -12 }]
      : [];
  if (itemRisk && itemRisk.freq < 5000) ph.flags.push(`同形：${itemRisk.word}`);
  const ev = wordEvidence(it as unknown as WordFacts);
  const wordDelta: Delta[] = [];
  // 真实人名档不参与成词/拆词计分：它没有「从原句取字」这件事，成词证据对它既不是加分项也不是减分项
  // 自选组合（0.26.0）同理：自由搭配没有「典籍原句」可取词，成词/拆词对它不适用（同 real 档口径）
  if (it.book !== 'real' && it.book !== 'compose') {
    const wordScore = wordBonus(ev);
    if (wordScore) wordDelta.push({ rule: `${wordScore > 0 ? '成词' : '未见成词依据'} · ${ev.why}`, delta: wordScore });
    if (ev.spl) wordDelta.push({ rule: `拆词 · 原句里相邻的「${ev.spl}」被剪开，只取了它两边的字`, delta: -10 });
  }
  // 真实用名证据：只挂说明、不动分（0.23.0）：有记录挂一行说明（缺记录不扣），一律不加分。旧版给热门名
  // 加分（rn≥50 +4）把越常见的名字推得越靠前，与独特度目标背道而驰（防改回），热门与冷门的真实用名不再有别。
  const usageDelta: Delta[] =
    (it.rn ?? 0) >= 2 ? [{ rule: `真实用名 · 语料里 ${it.rn} 人用过（只说明，不加分）`, delta: 0 }] : [];
  // 独特度加分（0.23.0）：越独特加得越多（0-10），与 famous +8 的高基数形成制衡，
  // 让独特字名（穆穆/湛湛/采采…）在「按分数」排序里挤进前列。famous 仍占主导，这条不推翻它。
  const uniq = uniqueness(it.name);
  const uniqueDelta: Delta[] = uniq >= 10 ? [{ rule: `独特度 ${uniq}/100`, delta: Math.round(uniq / 10) }] : [];
  const deltas = [...st, ...ph.deltas, ...genderDelta, ...wordDelta, ...usageDelta, ...uniqueDelta, ...riskDelta];
  return {
    ...it,
    full: surname + it.name,
    gender,
    readings: ph.readings,
    deltas,
    total: deltas.reduce((a, d) => a + d.delta, 0),
    flags: ph.flags,
  };
}

export const findItem = (id: string) => allItems().find((it) => it.id === id);

// 出处今译：构建期按原句首次出现顺序编号，运行时按下标取；查不到返回空串，由界面决定是否留白
export const lineGlossOf = (it: { lg: number }) => LINE_GLOSS[it.lg] ?? '';

// 名用字表（当前 310 字）：自选页「仅名用字表」展示档与随机自由组合都基于它；展示档按用字频次降序（随机抽字不看顺序）
// 0.28.0：CHARS 由 data.init() 懒填充，模块级 const 会抓空——改惰性（调用时才算）
let _L0_CHARS: string[] | null = null;
export const l0Chars = (): string[] => {
  if (!isDataReady()) return [];
  return (
    _L0_CHARS ??
    (_L0_CHARS = Object.keys(CHARS)
      .filter((ch) => !!CHARS[ch]?.l0)
      .sort((a, b) => (CHARS[b]?.gn ?? 0) - (CHARS[a]?.gn ?? 0) || (a < b ? -1 : 1)))
  );
};

// 逐字可核对事实：字义/笔画/结构/用字频次/读音/是否在名用字表。查不到的字 known=false，界面留白
export function charFacts(ch: string) {
  const info = CHARS[ch];
  return {
    ch,
    known: !!info,
    l0: !!info?.l0,
    gloss: GLOSS[ch] ?? null,
    st: info?.st ?? null,
    sx: info?.sx ?? null,
    gn: info?.gn ?? 0,
    band: popBand(info?.gn ?? 0),
    reads: info?.pm ?? [],
  };
}

// 自选组合：只做事实核对，不套 Pool-B 的分数（那套分数只对池内候选有校准意义）
export type Composed = {
  full: string;
  name: string;
  chars: string[];
  readings: string[];
  flags: string[];
  known: boolean;
  allL0: boolean;
};
export function composeName(surname: string, name: string, surReading = 0): Composed {
  surname = toSimplified(surname);
  const chars = [...name];
  const ph = phonetics(surname, name, surReading);
  return {
    full: surname + name,
    name,
    chars,
    readings: ph.readings,
    flags: ph.flags,
    known: chars.every((c) => !!CHARS[c]) && [...surname].every((c) => !!CHARS[c]),
    allL0: chars.every((c) => !!CHARS[c]?.l0),
  };
}

// 精确查出处：双名查 Pool-B，单名查 singles；查到就是「典籍语料里确有此搭配」，查不到不拿别的句子凑
let comboIndex: Map<string, (typeof POOL)[number] | (typeof SINGLES)[number]> | null = null;
export function findCombo(name: string) {
  if (!comboIndex) {
    comboIndex = new Map();
    for (const p of POOL) if (!comboIndex.has(p.name)) comboIndex.set(p.name, p);
    for (const s of SINGLES) if (!comboIndex.has(s.char)) comboIndex.set(s.char, s);
  }
  return comboIndex.get(name) ?? null;
}

export type PairHint = {
  ch: string;
  name: string;
  book: Book;
  title: string;
  author: string;
  line: string;
  seg: string;
  foot: number;
  gap: number;
  lg: number;
  id: string;
  score: number;
};

// 顺藤摸瓜：与某字在 Pool-B 同一个双名里出现过的搭配字（同一搭配字只留分数最高的一条出处）
let pairIndex: Map<string, PairHint[]> | null = null;
export function pairCandidates(ch: string): PairHint[] {
  if (!pairIndex) {
    const m = new Map<string, Map<string, PairHint>>();
    for (const c of POOL) {
      const [a, b] = c.chars;
      // 双名的 chars 恒为 2 字；类型上取不到就没有这一对，跳过
      if (a === undefined || b === undefined || a === b) continue;
      for (const [self, other] of [
        [a, b],
        [b, a],
      ] as const) {
        const inner = m.get(self) ?? new Map<string, PairHint>();
        const prev = inner.get(other);
        if (!prev || c.score > prev.score) {
          inner.set(other, {
            ch: other,
            name: c.name,
            book: c.book,
            title: c.title,
            author: c.author,
            line: c.line,
            seg: c.seg,
            foot: c.foot,
            gap: c.gap,
            lg: c.lg,
            id: c.id,
            score: c.score,
          });
        }
        m.set(self, inner);
      }
    }
    pairIndex = new Map([...m].map(([k, v]) => [k, [...v.values()].sort((x, y) => y.score - x.score)]));
  }
  return pairIndex.get(ch) ?? [];
}

// 叠字开关筛「两字本身相同」，两个来源都筛、不整档屏蔽。典籍侧照构建期 redup 标记（同时剔除
// 以德报德→德德 这类跨位假叠字）；真实人名档没有构建期标记，按写法现算（婷婷 400 人等 146 条留、
// 4,950 条非叠字挡住；旧行为整档清空，把真叠字名一起屏蔽了）。
export const isReduplexName = (name: string): boolean => {
  const cs = [...name];
  return cs.length === 2 && cs[0] === cs[1];
};

function bookUniverse(opts: Opts): (Named & { famous?: boolean; tier?: string })[] {
  // 两个来源并列：典籍候选按七本典籍的开关取，真实人名档按来源开关取（它不是典籍，没有
  // 「哪一本」可言，所以不进 books 那七个开关）。单名层没有真实人名——语料那张表记的是双字名。
  const corpus = opts.length === 2 ? POOL.filter((p) => p.tier === 'B') : singleItems();
  // 单名层只有典籍取词（语料那张表记的是双字名）：这一层里「来源」开关没有可切的东西，
  // 按全部来源处理。否则「只看真实人名」＋单名会留下一个没有任何控件能解释的空池
  const source = opts.length === 1 ? 'all' : opts.source;
  const books =
    source === 'real'
      ? []
      : corpus.filter((it) => it.book !== 'real' && opts.books[it.book as CorpusBook] && (!opts.redupOnly || it.redup));
  const real =
    source === 'book' || opts.length === 1 ? [] : REAL_ITEMS.filter((it) => !opts.redupOnly || isReduplexName(it.name));
  return [...books, ...real];
}

// 三档互斥真筛选（0.4.0）：每条名字按 genderOf 只落一档（偏男 327 / 中性 669 / 偏女 529，合计 1525），
// 选「偏男」就不给中性与偏女名。筛选必须与卡片用同一份证据（字表＋真实语料）：只传名字会让筛选按字表、
// 卡片按全证据，筛「中性」却列出偏男名，所以这里收整条条目、不许只传名字。旧版只加 4 分不筛选、
// 中性名在两档重叠 669 条（「同一个名字在男生女生里都有」），已弃。
export function genderPass(it: Named, opts: Opts): boolean {
  if (opts.gender === 'any') return true;
  return genderOf(it.name, { n: it.rn, side: it.rs }).side === opts.gender;
}

// 指定用字：双名查原句配对（这个字与谁在同句读内成对），单名就是该字本身。
// 字不在名用字白名单时池内可能一条没有——那是事实，界面如实说明，不硬凑。
export function mustPass(name: string, opts: Opts): boolean {
  const mc = toSimplified(opts.mustChar);
  if (!mc) return true;
  if (opts.length === 1 || name.length === 1) return name === mc;
  if (opts.mustPos === 'first') return name[0] === mc;
  if (opts.mustPos === 'last') return name[name.length - 1] === mc;
  return name.includes(mc);
}

// 禁用字（避讳字）：名里出现其中任何一个字，整条候选就排除。只查名、不查姓——
// 姓是用户自己的姓，要避的是给孩子取名时不想用的字（长辈名讳、家里忌讳的字）。
export function avoidPass(name: string, opts: Opts): boolean {
  const ac = toSimplified(opts.avoidChars);
  if (!ac) return true;
  for (const c of name) if (ac.includes(c)) return false;
  return true;
}

// 成词层（0.4.0）：用户反馈「名字像硬凑」，所以把「这两个字在典籍里本来就挨着吗」做成可核对的门槛。
// 数字是构建期从已登记语料算好写进条目的（a＝相邻出现次数，w＝现代汉语词表词频，spl＝被剪开的原词），运行时只读不算。
// 默认只看成词层（meta.pool_word 条）；关掉这个开关就是全池。
export type WordTier = 'attested' | 'modern' | 'redup' | 'single' | 'none';
type WordFacts = { char?: string; a?: number; w?: number; redup?: boolean; spl?: string; book?: Book };
export type WordEvidence = { tier: WordTier; a: number; w: number; spl: string; why: string };

export function wordEvidence(it: WordFacts): WordEvidence {
  const a = it.a ?? 0;
  const w = it.w ?? 0;
  const spl = it.spl ?? '';
  if (it.char !== undefined) return { tier: 'single', a, w, spl, why: '单字名：成词与否不适用，只看这个字的出处' };
  if (a >= 2) return { tier: 'attested', a, w, spl, why: `这两个字在七部典籍正文里相邻出现 ${a} 次` };
  if (w > 0) return { tier: 'modern', a, w, spl, why: `现代汉语词表收录这个词（词频 ${w}）` };
  if (it.redup) return { tier: 'redup', a, w, spl, why: '典籍里的叠字（重字成词）' };
  return {
    tier: 'none',
    a,
    w,
    spl,
    why:
      a === 1
        ? '这两个字只在所出原句里挨着过，语料里没有第二处'
        : '这两个字在语料正文里从未相邻出现：是从句子里各取一字拼的',
  };
}

// 成词门槛只管典籍候选：它挡的是「从一句里各取一字硬拼」，而真实人名档的证据是「真有人这么叫过」，
// 拿成词门槛去筛它等于把它整档删掉。
export const wordPass = (it: WordFacts, opts: Opts) =>
  it.book === 'real' || !opts.wordOnly || wordEvidence(it).tier !== 'none';

// 成词证据的加分按语料内复现次数分三档：语料里反复挨在一起的是真词，浮到第一页去；
// 只出现两次的（多半就是它自己那条出处附近）只给基础分。语料只有十万字，
// 单靠「出现两次」不足以说明它常用，所以分档而不是二值。
export function wordBonus(ev: WordEvidence): number {
  if (ev.tier === 'attested') return ev.a >= 30 ? 12 : ev.a >= 10 ? 9 : 6;
  if (ev.tier === 'modern') return 2;
  if (ev.tier === 'none') return -6;
  return 0;
}

function universe(opts: Opts): (Named & { famous?: boolean; tier?: string })[] {
  // 搜索与篇名都在匹配处归一：打「雲」要搜得到「云」，打「論語」要筛得到《论语》
  const q = toSimplified((opts.search ?? '').trim()).toLowerCase();
  const t = toSimplified((opts.title ?? '').trim());
  return bookUniverse(opts)
    .filter((it) => genderPass(it as unknown as Named, opts))
    .filter((it) => wordPass(it, opts))
    .filter((it) => passesShape(it.name, opts))
    .filter((it) => mustPass(it.name, opts))
    .filter((it) => avoidPass(it.name, opts))
    .filter((it) => !t || it.title === t)
    .filter((it) => !q || searchText(it).includes(q));
}

// 候选池里出现过的篇名（含单名条目的出处），按书在前、篇名在后排序，供筛选框的候选列表
// 篇名列表按「典籍＋篇名」存着：篇名筛选的候选列表要跟着典籍开关收窄，
// 否则关掉某本之后仍能选到那本的篇名，选完就是一条空池
// 0.28.0：语料懒填充——模块级 IIFE 会在 init 前展开空池（`[...POOL]` 报 "not iterable"，整页白屏），
// 改惰性：调用时才算（与 allItems() 同一手法）
let _TITLE_KEYS: [string, string][] | null = null;
const titleKeys = (): [string, string][] => {
  if (!isDataReady()) return [];
  return (
    _TITLE_KEYS ??
    (_TITLE_KEYS = (() => {
      const seen = new Set<string>();
      // 真实人名档没有篇名（title 为空），不进这份列表：篇名筛选管的是典籍
      for (const it of allItems()) if (it.title) seen.add(`${it.book}\u0000${it.title}`);
      return [...seen]
        .sort(
          (a, b) =>
            bookOrdinal(a.split('\u0000')[0] as Book) - bookOrdinal(b.split('\u0000')[0] as Book) || (a < b ? -1 : 1),
        )
        .map((x) => [x.slice(0, x.indexOf('\u0000')), x.slice(x.indexOf('\u0000') + 1)] as [string, string]);
    })())
  );
};

export const poolTitles = (): string[] => titleKeys().map(([, t]) => t);

// 只列开着的那些典籍的篇名
export function titlesForBooks(on: Partial<Record<string, boolean>>): string[] {
  return titleKeys()
    .filter(([b]) => on[b] !== false)
    .map(([, t]) => t);
}

// 同篇还有多少条候选（含自己）：卡片上的「同篇候选」按钮用，1 就是这一篇里只有它。
// 只按「当前筛选后的候选池」算（见 plan 返回的 titleCounts），不按全语料算：按全语料算的话，
// 设了禁用字、性别或典籍之后点这个按钮，实际条数会比按钮上写的少。
export const titleKey = (it: { book: Book; title: string }) => `${it.book}\u0000${it.title}`;

// 同音异形：读音（去声调）相同、写法不同的池内名字。多音字取常用读音，所以这一行标「按常用读音」。
// 0.23.0 同音去重之后，典籍候选池里同音只剩一条，同音栏靠真实人名档（REAL_ITEMS）补：
// 索引按拼音把两档分开建，界面分层列——典籍层先、人名层后。
export type Peer = { id: string; name: string; book: Book; title: string; real?: boolean };
let peerIndex: Map<string, { corpus: PoolItem[]; real: RealItem[] }> | null = null;
function peersIndex(): Map<string, { corpus: PoolItem[]; real: RealItem[] }> {
  if (!peerIndex) {
    const m = new Map<string, { corpus: PoolItem[]; real: RealItem[] }>();
    const cell = (py: string) => {
      let c = m.get(py);
      if (!c) {
        c = { corpus: [], real: [] };
        m.set(py, c);
      }
      return c;
    };
    for (const it of POOL) {
      const py = namePinyin(it.name);
      if (!py) continue;
      cell(py).corpus.push(it);
    }
    // 人名档也进索引：去重把典籍层的同音并掉之后，这一头才是「同音写法」的来源
    for (const it of REAL_ITEMS) {
      const py = namePinyin(it.name);
      if (!py) continue;
      cell(py).real.push(it);
    }
    peerIndex = m;
  }
  return peerIndex;
}
export function sameSoundPeers(name: string, limit = 6): Peer[] {
  const py = namePinyin(name);
  if (!py) return [];
  const seen = new Set<string>([name]);
  const out: Peer[] = [];
  const cell = peersIndex().get(py);
  if (cell) {
    for (const it of cell.corpus) {
      if (seen.has(it.name)) continue;
      seen.add(it.name);
      out.push({ id: it.id, name: it.name, book: it.book, title: it.title });
      if (out.length >= limit) return out;
    }
    for (const it of cell.real) {
      if (seen.has(it.name)) continue;
      seen.add(it.name);
      out.push({ id: it.id, name: it.name, book: it.book, title: it.title, real: true });
      if (out.length >= limit) return out;
    }
  }
  return out;
}

// 自选页无出处组合的收藏（0.26.0）：给合成一个 c: 前缀的 id（繁简归一、不碰拼音——同音异写会被按 id 去重丢数据），
// 与语料条目的 B…/S_B…/RN_… id 命名空间互不重叠。收藏时只存全名＋读音快照，回查时按快照还原成合成条目，
// 不走语料回查，也不进 favLost（只有快照缺名那种坏记录才会落 favLost，命中面不扩大）。
export const composeFavId = (name: string) => `c:${toSimplified(name)}`;

// 合成一条自选条目：出处字段全空、lg 记 -1（没有原句可引），tier 按用字 L0 事实诚实给——
// 全 L0 给 'B'（吃静态项的 +20），含非 L0 字给 'C'（不送 +20）；自选叠字也不送「典籍叠字 +3」（那是语料事实）。
export function composeFavItem(name: string): Named & { famous?: boolean; tier?: string } {
  const allL0 = [...name].every((ch) => !!CHARS[ch]?.l0);
  return {
    id: composeFavId(name),
    name,
    book: 'compose',
    title: '',
    author: '',
    line: '',
    seg: '',
    foot: 0,
    gap: 0,
    strict: false,
    redup: false,
    lg: -1,
    tier: allL0 ? 'B' : 'C',
  };
}

// 用自选条目现算一个 Result：读音走 composeName 的现算口径（与生成页一致），分数按上面构造器诚实给。
export const composeFavResult = (sur: string, c: Composed, opts: Opts, surReading: number): Result =>
  scoreItem(sur, composeFavItem(c.name), opts, surReading);

// 收藏条目的解析：先按 id；id 找不到时按卡片上记下的名字＋出处回退（旧版本 id 口径不同时会走到这里）。
// by 说明是哪条路走通的，界面据此决定要不要标「按名字对上的」。
export type SavedMatch = {
  item: (Named & { famous?: boolean; tier?: string }) | null;
  by: 'id' | 'name' | 'compose' | null;
};
export function resolveSaved(rec: { id: string; name?: string; book?: Book; title?: string }): SavedMatch {
  // c: 自选条目必须最先判（早于 findItem/名字回退）：同名的语料条目存在时，名字回退会「找回」一个带出处的条目，
  // 与「无出处」语义矛盾。合成条目按快照的名字直接还原，不进语料、也不扩 favLost。
  if (rec.id.startsWith('c:')) {
    return rec.name ? { item: composeFavItem(rec.name), by: 'compose' } : { item: null, by: null };
  }
  const byId = findItem(rec.id);
  if (byId) return { item: byId, by: 'id' };
  if (rec.name) {
    const exact = allItems().filter((it) => it.name === rec.name && it.book === rec.book && it.title === rec.title);
    const [onlyExact] = exact;
    if (exact.length === 1 && onlyExact) return { item: onlyExact, by: 'name' };
    const sameName = allItems().filter((it) => it.name === rec.name);
    const [onlySame] = sameName;
    if (sameName.length === 1 && onlySame) return { item: onlySame, by: 'name' };
  }
  return { item: null, by: null };
}

const PER_BOOK_CAP = 4;

// 换一批＝往后翻一页：发牌按分数序，同书每页最多 4 条（PER_BOOK_CAP），放不下顺延——每条名字出现在且
// 只出现在一页，翻满 pages 页不重不漏。旧做法「取分数前 band 条再批内随机」把窗口外名字永久挤掉：
// 实测 12 条 × 60 批只出 174/463，换 200 批仍漏 6 条。
function paginate(ranked: Result[], count: number, respectOrder = false): Result[][] {
  // 按笔画／按常见度排序时不再套同书上限：那条上限是给「按分数」那一屏防止一本书占满用的，
  // 用户明确要按笔画看的时候再牵制一次，界面写着「按笔画排」而结果不是笔画序，就是骗人
  if (respectOrder) {
    const chunks: Result[][] = [];
    for (let i = 0; i < ranked.length; i += count) chunks.push(ranked.slice(i, i + count));
    return chunks;
  }
  const pages: Result[][] = [];
  let rest = ranked;
  while (rest.length) {
    const per = new Map<string, number>();
    const page: Result[] = [];
    const next: Result[] = [];
    for (const r of rest) {
      const n = per.get(r.book) ?? 0;
      if (page.length >= count || n >= PER_BOOK_CAP) next.push(r);
      else {
        per.set(r.book, n + 1);
        page.push(r);
      }
    }
    // 第一轮受同书上限牵制可能装不满（只剩一本书时每页最多 4 条），按分数序从顺延队头补足，补走的同时移出顺延队
    if (page.length < count) page.push(...next.splice(0, count - page.length));
    pages.push(page);
    rest = next;
  }
  return pages;
}

const byBookThenScore = (a: Result, b: Result) => bookOrdinal(a.book) - bookOrdinal(b.book) || b.total - a.total;

const strokesOf = (name: string) => [...name].reduce((a, ch) => a + (CHARS[ch]?.st ?? 0), 0);
const idCmp = (a: Result, b: Result) => (a.id < b.id ? -1 : 1);
// 排序键都把「分数」当稳定次级键，保证同分/同笔画的条目顺序可复现
const SORTERS: Record<SortKey, (a: Result, b: Result) => number> = {
  score: (a, b) => b.total - a.total || idCmp(a, b),
  strokes: (a, b) => strokesOf(a.name) - strokesOf(b.name) || b.total - a.total || idCmp(a, b),
  popular: (a, b) => popScore(b.name) - popScore(a.name) || b.total - a.total || idCmp(a, b),
  unique: (a, b) => uniqueness(b.name) - uniqueness(a.name) || b.total - a.total || idCmp(a, b),
  book: (a, b) => bookOrdinal(a.book) - bookOrdinal(b.book) || b.total - a.total || idCmp(a, b),
};

export type Plan = { page: Result[]; pageNo: number; pages: number; pool: number; titleCounts: Map<string, number> };

export function plan(surname: string, opts: Opts, batch: number, surReading = 0): Plan {
  // 姓归一一次，往下（拼分、连读风险、full 串）都用简体这一份：数据是简体的，
  // 名字与拼音、风险词都按简体算，混着两种字形算不出正确的账。
  surname = toSimplified(surname);
  const excluded = new Set(opts.exclude);
  const items = universe(opts).filter((it) => !excluded.has(it.id));
  // 卡片上的「同篇还有 N 条」按这一份算：与候选池同一个集合，点了按钮不会比这少
  const titleCounts = new Map<string, number>();
  for (const it of items) {
    const k = titleKey(it);
    titleCounts.set(k, (titleCounts.get(k) ?? 0) + 1);
  }
  const scored = items.map((it) => scoreItem(surname, it, opts, surReading));
  const byScore = [...scored].sort(SORTERS[opts.sort ?? 'score'] ?? SORTERS.score);
  const perPage = opts.count > 0 ? opts.count : byScore.length || 1;
  const pages = paginate(byScore, perPage, opts.sort === 'strokes' || opts.sort === 'popular');
  if (!pages.length) return { page: [], pageNo: 0, pages: 0, pool: 0, titleCounts };
  const pageNo = ((batch % pages.length) + pages.length) % pages.length;
  const raw = pages[pageNo] ?? []; // 上面已排除 pages 为空，取不到就交空页
  const page = opts.sort === 'strokes' || opts.sort === 'popular' ? raw : [...raw].sort(byBookThenScore);
  return { page, pageNo, pages: pages.length, pool: byScore.length, titleCounts };
}

export const poolSize = (opts: Opts) => universe(opts).filter((it) => !opts.exclude.includes(it.id)).length;
