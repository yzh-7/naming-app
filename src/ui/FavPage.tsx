// 收藏页（0.22.0 起从 App.tsx 拆出）：收藏列表的搜索／排序／分组／快速筛选／对比／导出。数据与共享动作（名单、回查打分的 favPairs、收藏／拉黑／分享／复制回调）都由 App 提供，撤销反馈归 App（要记「这一步之前」的名单快照）。
// 本页视图状态（搜索词、排序档、当前分组、两个快速筛选、对比勾选）在 App 主体，切 tab 不丢。
import { useEffect, useMemo, useRef, useState } from 'react';
import { glossOf, lineGlossOf, namePinyin, popularity, popScore, shapeTags } from '../engine/name';
import { BOOK_LABEL, type Opts, type Result } from '../engine/types';
import { toSimplified, traditionalRewrites } from '../engine/simplified';
import { FAV_GENDER_LABEL, favoritesCsv } from '../lib/candidates';
import { downloadBlob, downloadText, renderListCard } from '../lib/share';
import type { FavRecord } from '../store/local';
import NameCard from './NameCard';

// 收藏页一条：本机存下的记录 ＋ 在当前候选池里回查并打过分的那条结果（stale＝编号对不上、按名字与出处回退找到的）
export type Pair = { rec: FavRecord; r: Result; stale: boolean };
export type FavSort = 'recent' | 'score' | 'strokes' | 'popular';
export type FavFilterSource = '' | 'gen' | 'compose' | 'none';
export type FavFilterGender = '' | 'f' | 'm' | 'n';

const FAV_SORTS: { v: FavSort; label: string }[] = [
  { v: 'recent', label: '最近收藏' },
  { v: 'score', label: '分数高→低' },
  { v: 'strokes', label: '笔画少→多' },
  { v: 'popular', label: '用字常见度' },
];
const FAV_SOURCE_LABEL: Record<FavFilterSource, string> = {
  '': '全部',
  gen: '生成页',
  compose: '自选页',
  none: '未记录',
};
const FAV_GENDER_FILTERS: { v: FavFilterGender; label: string }[] = [
  { v: '', label: '性别不限' },
  { v: 'm', label: '偏男' },
  { v: 'n', label: '中性' },
  { v: 'f', label: '偏女' },
];

export default function FavPage({
  sur,
  opts,
  favPairs,
  favLost,
  favGroups,
  favAvoidHits,
  blockIds,
  narrow,
  notify,
  onFav,
  onBlock,
  onShare,
  onCopy,
  onExportBackup,
  onImportBackup,
  onPatchFav,
  onRemoveFav,
  onRenameGroup,
  onDeleteGroup,
  favQuery,
  setFavQuery,
  favSort,
  setFavSort,
  favGroup,
  setFavGroup,
  favFrom,
  setFavFrom,
  favGender,
  setFavGender,
  compare,
  setCompare,
}: {
  // 收藏里「找不回」的条目要把名字拼全展示
  sur: string;
  // 禁用字那条提示要写清当前设的是哪些字
  opts: Opts;
  favPairs: Pair[];
  favLost: FavRecord[];
  favGroups: string[];
  favAvoidHits: number;
  blockIds: Set<string>;
  narrow: boolean;
  // 本页只发提示、不发撤销步：名单类改动（收藏／拉黑／改组／解散组）都在 App 侧记快照
  notify: (msg: string) => void;
  onFav: (r: Result) => void;
  onBlock: (r: Result) => void;
  onShare: (r: Result) => void;
  onCopy: (r: Result) => void;
  // 备份/导入委托 App 的 doExport／doImportFile（与生成页同一份处理器）：本页只给两个按钮
  onExportBackup: () => void;
  onImportBackup: (f: File) => void;
  onPatchFav: (id: string, p: { note?: string; group?: string }) => void;
  onRemoveFav: (id: string) => void;
  // 数据改动（改组名／解散组）在 App 侧做并记撤销快照；这里只管视图跟不跟
  onRenameGroup: (from: string, to: string) => void;
  onDeleteGroup: (g: string) => void;
  // 视图状态在 App 主体：切 tab 不丢（搜索词、排序、分组、快速筛选、对比勾选）
  favQuery: string;
  setFavQuery: (v: string) => void;
  favSort: FavSort;
  setFavSort: (v: FavSort) => void;
  favGroup: string;
  setFavGroup: (v: string) => void;
  favFrom: FavFilterSource;
  setFavFrom: (v: FavFilterSource) => void;
  favGender: FavFilterGender;
  setFavGender: (v: FavFilterGender) => void;
  compare: string[];
  setCompare: (v: string[]) => void;
}) {
  const favView = useMemo(() => {
    // 收藏页的搜索也归一：备注里写的是简体，输入繁体也应当搜得到（表外的字符原样留着）
    const q = toSimplified(favQuery.trim()).toLowerCase();
    let list = favPairs;
    if (favGroup) list = list.filter((p) => p.rec.group === favGroup);
    if (favFrom) list = list.filter((p) => (p.rec.from ?? 'none') === favFrom);
    // 老记录没存性别档时按当前条目重算（性别档只由用字决定，与筛选无关，不会变来变去）
    if (favGender) list = list.filter((p) => p.r.gender.side === favGender);
    if (q)
      list = list.filter(({ rec, r }) =>
        `${r.full} ${namePinyin(r.name)} ${r.title} ${rec.note ?? ''} ${rec.group ?? ''}`.toLowerCase().includes(q),
      );
    const out = [...list];
    if (favSort === 'recent')
      out.sort((a, b) => (b.rec.ts ?? 0) - (a.rec.ts ?? 0)); // 「最近收藏」按收藏时间，不靠数组顺序碰运气
    else if (favSort === 'score') out.sort((a, b) => b.r.total - a.r.total);
    else if (favSort === 'strokes') out.sort((a, b) => shapeTags(a.r.name).strokes - shapeTags(b.r.name).strokes);
    else if (favSort === 'popular') out.sort((a, b) => popScore(b.r.name) - popScore(a.r.name));
    return out;
  }, [favPairs, favQuery, favGroup, favSort, favFrom, favGender]);

  const importRef = useRef<HTMLInputElement>(null);

  const toggleCompare = (id: string) => {
    // 到上限时说明白，不要静默不勾
    if (compare.includes(id)) setCompare(compare.filter((x) => x !== id));
    else if (compare.length >= 3) notify('对比最多 3 个：先取消一个再勾新的');
    else setCompare([...compare, id]);
  };

  const doExportFavCsv = () => {
    // 分组与备注存在 rec 上、不在候选条目里：导出要显式带上，否则这两列会是空的
    const rows = favView.map((p) => ({
      r: p.r,
      group: p.rec.group,
      note: p.rec.note,
      from: p.rec.from,
    }));
    if (!rows.length) {
      notify('当前视图里没有条目可导出');
      return;
    }
    downloadText(
      favoritesCsv(rows),
      `收藏${favGroup ? `-${favGroup}` : ''}-${new Date().toISOString().slice(0, 10)}.csv`,
    );
    notify(`已导出 CSV：${rows.length} 条${favGroup ? `（分组「${favGroup}」）` : '（全部）'}`);
  };
  const doExportList = async () => {
    const entries = favView.filter((p) => p.r).map((p) => ({ r: p.r!, note: p.rec.note }));
    if (!entries.length) {
      notify('当前视图里没有可画进名单图的条目。');
      return;
    }
    const { blob, qr } = await renderListCard(entries, {
      title: sur ? `${sur} · 备选名单` : '取名 · 备选名单',
      url: `${location.origin}${location.pathname}`,
    });
    downloadBlob(blob, `名单-${new Date().toISOString().slice(0, 10)}.png`);
    notify(`名单图已生成（${entries.length} 条）${qr ? '，含扫码二维码' : '，二维码没画出来（链接过长）'}`);
  };
  // 打印走浏览器自身的 @media print（令牌已整组拉回浅色）：不必先等一个 magic 时长
  const doPrint = () => {
    window.print?.();
  };

  // 改组名／解散组：数据改动交给 App（那里记撤销快照），视图这边跟到新的分组
  const handleRename = (to: string) => {
    if (!to || to === favGroup) return;
    onRenameGroup(favGroup, to);
    setFavGroup(to);
  };
  const handleDelete = () => {
    onDeleteGroup(favGroup);
    setFavGroup('');
  };

  return (
    <div className="max-w-4xl space-y-3">
      <p className="measure text-meta leading-6 text-ink-3 no-print">
        收藏存在本机浏览器，换设备不同步；分数会随姓氏读音选择重新计算。可加备注/分组，勾选 2–3 个做对比。本页的
        CSV／名单图导出用于留存清单，不能再导入；备份与换设备迁移用「导出备份」（备份
        JSON：收藏、拉黑与设置；生成页有同款入口）。
      </p>
      <div className="flex flex-wrap items-center gap-2 no-print">
        <input
          value={favQuery}
          onChange={(e) => setFavQuery(e.target.value)}
          aria-label="搜索收藏"
          placeholder="名字 / 拼音 / 备注 / 分组"
          className="field w-full sm:w-56"
        />
        {traditionalRewrites(favQuery).length > 0 && (
          <p role="status" className="w-full text-meta text-ink-3">
            按简体匹配：{traditionalRewrites(favQuery).join('、')}
          </p>
        )}
        <select
          value={favSort}
          onChange={(e) => setFavSort(e.target.value as FavSort)}
          aria-label="收藏排序"
          className="field"
        >
          {FAV_SORTS.map((s) => (
            <option key={s.v} value={s.v}>
              {s.label}
            </option>
          ))}
        </select>
        <button onClick={() => void doExportList()} disabled={favView.length === 0} className="btn btn-outlined">
          导出名单图
        </button>
        <button
          onClick={doExportFavCsv}
          disabled={favView.length === 0}
          className="btn btn-outlined"
          title="按当前搜索、来源、性别档与分组视图导出 CSV，含备注、分组、收藏来源、性别档四列"
        >
          导出 CSV
        </button>
        <button onClick={doPrint} disabled={favView.length === 0} className="btn btn-outlined">
          打印名单
        </button>
        <button
          onClick={onExportBackup}
          className="btn btn-outlined"
          title="导出备份 JSON：收藏（含备注与分组）、拉黑、姓与读音、筛选设置、主题档——与生成页「导出」同一份"
        >
          导出备份
        </button>
        <button
          onClick={() => importRef.current?.click()}
          className="btn btn-outlined"
          title="导入备份 JSON：选文件后选「合并」或「覆盖」，校验与生成页「导入」同一套"
        >
          导入备份
        </button>
        <input
          ref={importRef}
          type="file"
          accept=".json,application/json"
          className="hidden"
          aria-hidden="true"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) onImportBackup(f);
            e.target.value = '';
          }}
        />
      </div>
      <div className="flex flex-wrap items-center gap-1.5 no-print">
        <span className="lab">收藏来源</span>
        {(['', 'gen', 'compose', 'none'] as FavFilterSource[]).map((v) => (
          <button
            key={v || '__all'}
            onClick={() => setFavFrom(v)}
            aria-pressed={favFrom === v}
            className={`chip ${favFrom === v ? 'chip-accent' : 'text-ink-3'}`}
          >
            {FAV_SOURCE_LABEL[v]}
          </button>
        ))}
        <span className="lab ml-2">性别档</span>
        {FAV_GENDER_FILTERS.map(({ v, label }) => (
          <button
            key={v || '__any'}
            onClick={() => setFavGender(v)}
            aria-pressed={favGender === v}
            className={`chip ${favGender === v ? 'chip-accent' : 'text-ink-3'}`}
          >
            {label}
          </button>
        ))}
      </div>
      {favGroups.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 no-print">
          <span className="lab">分组</span>
          {['', ...favGroups].map((g) => (
            <button
              key={g || '__all'}
              onClick={() => setFavGroup(g)}
              aria-pressed={favGroup === g}
              className={`chip ${favGroup === g ? 'chip-accent' : 'text-ink-3'}`}
            >
              {g || '全部'}
            </button>
          ))}
        </div>
      )}
      {/* 组名候选只写一份 datalist：原来每张卡各带一个同 id 的 datalist，那是重复 id */}
      <datalist id="fav-groups">
        {favGroups.map((g) => (
          <option key={g} value={g} />
        ))}
      </datalist>
      {favGroup && <GroupTools key={favGroup} group={favGroup} onRename={handleRename} onDelete={handleDelete} />}
      {favAvoidHits > 0 && (
        <p className="text-meta leading-6 text-ink-3 no-print" role="status">
          禁用字「{opts.avoidChars}」只筛生成页；收藏里含这些字的 {favAvoidHits} 条照旧留在下面，要清掉就逐条取消收藏。
        </p>
      )}
      {compare.length >= 2 && <Compare pairs={favPairs.filter((p) => compare.includes(p.rec.id))} />}
      {favView.length === 0 ? (
        <p className="rounded-card border border-dashed border-line-strong bg-surface-2 p-6 text-center text-meta text-ink-3">
          {favPairs.length === 0 ? '还没有条目。' : '没有符合搜索／来源／性别档／分组的条目。'}
        </p>
      ) : (
        favView.map(({ rec, r, stale }) => (
          <div key={rec.id} className="space-y-2">
            {stale && (
              <p className="text-meta leading-6 text-warn no-print">
                这条收藏记的编号在当前候选池里找不到了，下面这张卡是按名字与出处对上的；分数可能与当初收藏时不同。
              </p>
            )}
            <p className="text-meta text-ink-3 no-print">
              来自{FAV_SOURCE_LABEL[rec.from ?? 'none']} · {FAV_GENDER_LABEL[r.gender.side]}档
            </p>
            <NameCard
              r={r}
              fav
              blocked={blockIds.has(rec.id)}
              onFav={() => onFav(r)}
              onBlock={() => onBlock(r)}
              onShare={() => void onShare(r)}
              onCopy={() => void onCopy(r)}
            />
            <FavCardTools
              rec={rec}
              full={r.full}
              compareOn={compare.includes(rec.id)}
              narrow={narrow}
              onPatch={(p) => onPatchFav(rec.id, p)}
              onToggleCompare={() => toggleCompare(rec.id)}
            />
          </div>
        ))
      )}
      {favLost.length > 0 && (
        <div className="space-y-2">
          <p className="text-meta leading-6 text-ink-3 no-print">
            下面 {favLost.length}{' '}
            条收藏在当前候选池里已经对不上任何条目（旧版本收录过、或数据换过）。这里只留当时记下的名字与出处，不能重新打分。
          </p>
          {favLost.map((rec) => (
            <div
              key={rec.id}
              className="rounded-card border border-dashed border-line-strong bg-surface-2 p-3 space-y-1.5"
            >
              <p className="text-body text-ink-2">
                {rec.name ? `${sur}${rec.name}` : '一条旧收藏'}
                {rec.book ? ` · 《${BOOK_LABEL[rec.book]}·${rec.title}》` : ''}
                {rec.group ? ` · 分组「${rec.group}」` : ''}
              </p>
              {rec.line && <p className="text-meta leading-6 text-ink-3">{rec.line}</p>}
              {rec.note && <p className="text-meta leading-6 text-ink-3">备注：{rec.note}</p>}
              <div className="no-print">
                <button onClick={() => onRemoveFav(rec.id)} className="btn btn-quiet">
                  删除这条
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// 卡底一行只留备注＋「分组/对比」入口：分组输入与对比勾都收在入口后；分组、按组筛、整组改名/解散、对比最多 3 条的功能都保留。
function FavCardTools({
  rec,
  full,
  compareOn,
  narrow,
  onPatch,
  onToggleCompare,
}: {
  rec: FavRecord;
  full: string;
  compareOn: boolean;
  narrow: boolean;
  onPatch: (p: { note?: string; group?: string }) => void;
  onToggleCompare: () => void;
}) {
  // 宽屏默认展开、手机默认收起；用户手动开合过就以他的为准（不写 effect：同步 setState 会引发级联渲染）
  const [override, setOverride] = useState<boolean | null>(null);
  const open = override ?? !narrow;
  const panel = `fav-tools-${rec.id}`;
  // 备注/分组在失焦、Enter、卸载兜底时才写盘，且只提交改过的字段；打字期间 DOM 归用户（IME 安全，同 CharField 口径），不做逐键读改写
  const noteRef = useRef<HTMLInputElement>(null);
  const grpRef = useRef<HTMLInputElement>(null);
  // 提交闭包经 ref 保存最新值，避免卸载兜底读到陈旧闭包
  const onPatchRef = useRef(onPatch);
  const recRef = useRef(rec);
  useEffect(() => {
    onPatchRef.current = onPatch;
    recRef.current = rec;
  });
  const commitNote = () => {
    const el = noteRef.current;
    if (!el) return;
    const next = el.value;
    if (next === (recRef.current.note ?? '')) return;
    onPatchRef.current({ note: next });
  };
  const commitGroup = () => {
    const el = grpRef.current;
    if (!el) return;
    const next = el.value;
    if (next === (recRef.current.group ?? '')) return;
    onPatchRef.current({ group: next });
  };
  // 卸载兜底 flush：组件销毁时把未提交的输入补提交（切 tab 等场景）
  useEffect(() => {
    return () => {
      commitNote();
      commitGroup();
    };
  }, [rec.id]);
  return (
    <div className="space-y-2 px-1 no-print">
      <label className="block">
        <span className="sr-only">{full} 的备注</span>
        <input
          ref={noteRef}
          key={`${rec.id}::n::${rec.note ?? ''}`}
          defaultValue={rec.note ?? ''}
          onBlur={commitNote}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commitNote();
          }}
          placeholder="为什么喜欢它"
          className="field w-full"
        />
      </label>
      <button
        onClick={() => setOverride(!open)}
        aria-expanded={open}
        aria-controls={panel}
        title="分组与对比都收在这里：给这条起个组名，或勾它进对比表（最多三条）"
        className="btn btn-quiet"
      >
        <svg
          className={`size-3 transition-transform ${open ? 'rotate-90' : ''}`}
          viewBox="0 0 12 12"
          fill="currentColor"
          aria-hidden="true"
        >
          <path d="M4.5 2l5 4-5 4z" />
        </svg>
        分组／对比
      </button>
      {/* 当前组名写在这里而不是塞进按钮名里：按钮名带上组名会和分组筛选那一排的 chip 撞名 */}
      {rec.group && <span className="text-meta text-ink-3">当前分组：{rec.group}</span>}
      {open && (
        <div id={panel} className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2">
            <span className="lab shrink-0">分组</span>
            <input
              ref={grpRef}
              key={`${rec.id}::g::${rec.group ?? ''}`}
              list="fav-groups"
              defaultValue={rec.group ?? ''}
              onBlur={commitGroup}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitGroup();
              }}
              placeholder="如 女孩/备选"
              className="field w-full min-w-0 sm:w-40"
            />
          </label>
          <label className="flex min-h-11 items-center gap-1.5">
            <input type="checkbox" checked={compareOn} onChange={onToggleCompare} className="size-6 accent-accent" />
            <span className="text-meta text-ink-3">对比</span>
          </label>
          <span className="text-meta text-ink-3">勾 2–3 条出对比表，最多 3 条</span>
        </div>
      )}
    </div>
  );
}

// 分组改名 / 删组：只在选中某个分组时出现
function GroupTools({
  group,
  onRename,
  onDelete,
}: {
  group: string;
  onRename: (to: string) => void;
  onDelete: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [val, setVal] = useState(group);
  if (editing) {
    return (
      <form
        className="flex flex-wrap items-center gap-2 no-print"
        onSubmit={(e) => {
          e.preventDefault();
          onRename(val.trim());
          setEditing(false);
        }}
      >
        <input
          value={val}
          onChange={(e) => setVal(e.target.value)}
          aria-label={`分组「${group}」的新名字`}
          maxLength={24}
          placeholder="新组名"
          className="field w-full min-w-0 sm:w-40"
          autoFocus
        />
        <button type="submit" className="btn btn-outlined">
          改名
        </button>
        <button
          type="button"
          onClick={() => {
            setVal(group);
            setEditing(false);
          }}
          className="btn btn-quiet"
        >
          取消
        </button>
      </form>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-2 no-print">
      <button onClick={() => setEditing(true)} className="btn btn-quiet">
        改组名
      </button>
      <button onClick={onDelete} className="btn btn-quiet" title="解散这个分组；组里的收藏不删，回到未分组">
        解散组
      </button>
      <span className="text-meta text-ink-3">组名最长 24 字；解散组只删组名，不删收藏</span>
    </div>
  );
}

function Compare({ pairs }: { pairs: Pair[] }) {
  const rows: [string, (p: Pair) => string][] = [
    ['名字', (p) => p.r.full],
    ['读音', (p) => p.r.readings.join(' ')],
    ['分数', (p) => `${p.r.total}`],
    [
      '性别风格',
      (p) =>
        p.r.gender.side === 'n'
          ? '中性'
          : `${p.r.gender.strong ? '' : '疑似'}${p.r.gender.side === 'f' ? '偏女' : '偏男'}`,
    ],
    [
      '字义',
      (p) =>
        [...new Set([...p.r.name])]
          .map((ch) => (glossOf(ch) ? `${ch}·${glossOf(ch)}` : ''))
          .filter(Boolean)
          .join('；'),
    ],
    [
      '字形',
      (p) => {
        const s = shapeTags(p.r.name);
        return `${s.strokesTotal != null ? `共 ${s.strokesTotal} 画` : '笔画未收录全'} · ${s.chars.map((c) => `${c.ch}${c.sx ?? '结构未收录'}`).join(' ')}`;
      },
    ],
    ['用字常见度', (p) => popularity(p.r.name).band],
    ['出处', (p) => (p.r.book === 'compose' ? '自选组合（无典籍出处）' : `《${BOOK_LABEL[p.r.book]}·${p.r.title}》`)],
    ['原句', (p) => (p.r.book === 'compose' ? '—' : p.r.line)],
    ['今译', (p) => (p.r.book === 'compose' ? '—' : lineGlossOf(p.r))],
    ['备注', (p) => p.rec.note ?? ''],
  ];
  return (
    <div className="overflow-x-auto rounded-card border border-line bg-surface no-print">
      <table className="w-full min-w-[30rem] text-body">
        <caption className="sr-only">收藏对比</caption>
        <thead>
          <tr>
            <th scope="col" className="px-3 py-2 text-left text-meta text-ink-3">
              对比
            </th>
            {pairs.map((p) => (
              <th key={p.rec.id} scope="col" className="px-3 py-2 text-left font-serif text-title">
                {p.r.full}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, f]) => (
            <tr key={label} className="border-t border-line">
              <th scope="row" className="whitespace-nowrap px-3 py-2 text-left align-top text-meta text-ink-3">
                {label}
              </th>
              {pairs.map((p) => (
                <td key={p.rec.id} className="px-3 py-2 align-top text-ink-2">
                  {f(p)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
