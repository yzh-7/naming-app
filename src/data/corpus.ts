// 0.28.0：语料懒加载的中转模块。
// 直接 `import('../data/candidates.json')`（动态）时，打包器把 JSON 编成带转义引号的字符串进 chunk，
// 实测 13 份语料因此多花 161 KB 原始体积（gzip 后约 52 KB，直接顶穿站点体积门禁）。
// 改经本静态 re-export 模块再动态 import：JSON 仍走静态编码（模板字面量、无转义），
// 数据块体积与 0.27.0 持平，而首帧壳（控件与导航）不再含语料。
import candidates from './candidates.json';
import singles from './singles.json';
import realnames from './realnames.json';
import chars from './chars.json';
import whitelistL0 from './whitelist-L0.json';
import sources from './sources.json';
import homophone from './homophone.json';
import risk from './risk.json';
import gender from './gender.json';
import radical from './radical.json';
import gloss from './gloss.json';
import lineGloss from './line_gloss.json';
import meta from './meta.json';
import t2s from './t2s.json';

export {
  candidates,
  chars,
  gender,
  gloss,
  homophone,
  lineGloss,
  meta,
  radical,
  realnames,
  risk,
  singles,
  sources,
  t2s,
  whitelistL0,
};
