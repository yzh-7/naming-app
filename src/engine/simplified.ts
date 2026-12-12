// 繁简输入归一（0.20.0）：数据是简体的，此前输入繁体什么都搜不到（「蘇」搜不到「苏晚」，姓填「陳」生成不出名字）。
// 归一靠一张表不靠运行时库——运行期零网络，不为输入归一背几十 KB 转换器。表口径（两种方案的实测 gzip）见
// DESIGN.md「预研：繁简输入归一要花多少体积」；这里带的是「简体侧落在可匹配字符集里」档：1,122 对、覆盖 1,031 个简体字。
// 两条口径：① 只在匹配处用，不改用户写下的东西（界面另给「蘇 → 苏」对照行）；② 表里没有的字一律原样留着——
// 表只覆盖本应用搜得到的简体字，不许把表外繁体映射到语料里没有的字上。
//
// 0.28.0：表（t2s.json）改由 data.init() 注入（语料懒加载）。模块不再静态 import 它：静态 import 会把这张表
// 拉进业务块，业务块就静态依赖数据块，首帧又被挡回去。注入前查表一律「空表」，注入后生效。
import { META } from './data';

let T2S = '';
let _MAP: Map<string, string> | null = null;
// 注入表：同时清掉可能已记忆的空表（注入前任何查表都会把空表缓存下来）
export function setT2S(table: string) {
  T2S = table;
  _MAP = null;
}

// 0.28.0：meta 在 init() 阶段才填充（语料懒加载），模块顶层的对账挪成 checkT2S()，
// 由 data.init() 在 META 与表都就位后调用——对不上照样大声失败，只是时机后移。
export function checkT2S() {
  if (T2S.length !== META.t2s_pairs * 2)
    throw new Error(
      `t2s.json 形状不符：应当是 ${META.t2s_pairs * 2} 个字符的「繁体简体相邻成对」串，实际 ${T2S.length} 个`,
    );
}

// 产物里存的是相邻串：偶数位繁体、奇数位对应简体（省掉 JSON 数组的引号与逗号，实测省 1.7 KB gzip）
const t2sMap = (): Map<string, string> =>
  _MAP ??
  (_MAP = (() => {
    const m = new Map<string, string>();
    for (let i = 0; i + 1 < T2S.length; i += 2) {
      const trad = T2S[i];
      const simp = T2S[i + 1];
      // 串若被截成奇数个字符（手改产物、写入中断），丢掉最后那半个而不是崩在这里
      if (trad === undefined || simp === undefined) continue;
      m.set(trad, simp);
    }
    return m;
  })());

/** 逐字映射成简体；表里没有的原样保留（拼音、标点、假名都不受影响） */
export const toSimplified = (text: string): string => {
  if (!text) return text;
  let out = '';
  let mapped = false;
  const m = t2sMap();
  for (const ch of text) {
    const s = m.get(ch);
    if (s === undefined) {
      out += ch;
      continue;
    }
    out += s;
    mapped = true;
  }
  return mapped ? out : text;
};

/** 这个串里有没有本表认得的繁体字 */
export const hasTraditional = (text: string): boolean => {
  const m = t2sMap();
  for (const ch of text) if (m.has(ch)) return true;
  return false;
};

/** 界面提示用的逐字对照，按出现顺序去重：['蘇 → 苏', '陳 → 陈'] */
export const traditionalRewrites = (text: string): string[] => {
  const m = t2sMap();
  const seen = new Set<string>();
  const out: string[] = [];
  for (const ch of text) {
    const s = m.get(ch);
    if (s === undefined) continue;
    const line = `${ch} → ${s}`;
    if (seen.has(line)) continue;
    seen.add(line);
    out.push(line);
  }
  return out;
};
