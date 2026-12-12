import { useEffect, useRef, useState } from 'react';
import { META } from '../engine/data';
import { traditionalRewrites } from '../engine/simplified';
import { cleanSurname, surnameReadingOptions, surnameReads, titlesForBooks } from '../engine/name';
import {
  AVOID_MAX,
  BOOK_LABEL,
  BOOK_ORDER,
  MUST_POS_LABEL,
  POP_CEILS,
  POP_FLOORS,
  SOURCE_LABEL,
  SOURCE_ORDER,
  STROKE_MAXES,
  cleanAvoid,
  isHan,
  type CorpusBook,
  type Gender,
  type MustPos,
  type Opts,
  type SortKey,
} from '../engine/types';

const GENDERS: { v: Gender; label: string; on: string }[] = [
  { v: 'any', label: '不限', on: 'seg-on' },
  { v: 'm', label: '偏男', on: 'seg-cool' } /* 选中态：冷色，与卡片上的偏男同色 */,
  { v: 'n', label: '中性', on: 'seg-on' } /* 选中态：中性档，三档互斥，选它就不会看到偏男/偏女名 */,
  { v: 'f', label: '偏女', on: 'seg-warm' } /* 选中态：暖色，与卡片上的偏女同色 */,
];
const PRESETS = [12, 24, 48];
const SORTS: { v: SortKey; label: string }[] = [
  { v: 'score', label: '按分数' },
  { v: 'strokes', label: '笔画少→多' },
  { v: 'popular', label: '用字常见度' },
  { v: 'unique', label: '独特度' },
  { v: 'book', label: '按出处' },
];

const fmt = (n: number) => n.toLocaleString('en-US');

/**
 * 手机（<640px）把筛选收成「姓 / 每批条数 / 换一批 / 高级筛选」四行，其余收进「高级筛选」。
 * 用 matchMedia 而非纯 CSS：display:none 的输入框仍在可访问性树里、可 Tab 进去，手机上的「藏起来」必须真不渲染，折叠按钮才说得过去。
 */
const NARROW_QUERY = '(max-width: 39.98rem)'; // 640px 以下，与界面上的 sm 同一道边界

export function useNarrowPane() {
  const matches = () => window.matchMedia?.(NARROW_QUERY)?.matches ?? false;
  const [narrow, setNarrow] = useState(matches);
  useEffect(() => {
    const mq = window.matchMedia?.(NARROW_QUERY);
    if (!mq) return;
    const on = () => setNarrow(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return narrow;
}

function poolSummary(poolCount: number, perPage: number, pages: number, pageNo: number): string {
  const parts: string[] = [];
  if (poolCount > 0) {
    parts.push(`候选池 ${fmt(poolCount)} 条`);
    if (pages > 1 && perPage > 0) parts.push(`${perPage}×${pages}页·第${pageNo + 1}页`);
    else if (pages === 1 && perPage > 0) parts.push('一屏全展');
  }
  return parts.join(' · ');
}

/**
 * 汉字输入框：值不由 React 回填（中文输入法组字时框里先出拉丁字母，回填会打断组字），也不可用 key={value} 重建（实测首字上屏后焦点掉到 <body>、次字落空）。
 * 只在「外部改值」（点不限、导入文件、带参链接）且框非焦点时把 DOM 拉回状态值；打字途中 DOM 与状态可短暂不一致，失焦时对齐。
 */
function CharField({
  value,
  onInput,
  maxLength,
  ariaLabel,
  placeholder,
  className,
}: {
  value: string;
  onInput: (raw: string) => void;
  maxLength: number;
  ariaLabel: string;
  placeholder: string;
  className: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (el && el !== document.activeElement && el.value !== value) el.value = value;
  }, [value]);
  return (
    <input
      ref={ref}
      defaultValue={value}
      onChange={(e) => onInput(e.target.value)}
      onBlur={(e) => {
        e.target.value = value;
      }}
      maxLength={maxLength}
      aria-label={ariaLabel}
      placeholder={placeholder}
      className={className}
    />
  );
}

export default function Controls({
  surname,
  setSurname,
  reading,
  setReading,
  opts,
  setOpts,
  poolCount,
  pageNo,
  pages,
  onBatch,
  dataReady,
}: {
  surname: string;
  setSurname: (s: string) => void;
  reading: number;
  setReading: (n: number) => void;
  opts: Opts;
  setOpts: React.Dispatch<React.SetStateAction<Opts>>;
  poolCount: number;
  pageNo: number;
  pages: number;
  onBatch: () => void;
  dataReady: boolean;
}) {
  const sur = cleanSurname(surname);
  const surReadCount = surnameReads(sur);
  const surReads = surnameReadingOptions(sur, surReadCount);
  const pick = Math.min(reading, surReads.length - 1);
  const perPage = opts.count === 0 ? poolCount : opts.count;
  const patch = (p: Partial<Opts>) => setOpts((o) => ({ ...o, ...p }));
  const toggleBook = (b: CorpusBook) => setOpts((o) => ({ ...o, books: { ...o.books, [b]: !o.books[b] } }));
  const [open, setOpen] = useState(false);
  const narrow = useNarrowPane();
  // 手机上这一组默认收起（四行之外全进「高级筛选」）；宽屏照旧常驻
  const showSecondary = open || !narrow;

  return (
    <section className="card space-y-4">
      {/* 第一组：手机只留姓、每批条数、换一批——首屏先留给引导语与第一张卡片；宽屏把名字字数/性别风格/成词门槛摆进同一组 */}
      <div
        className={
          narrow
            ? 'grid grid-cols-1 items-end gap-3'
            : 'grid grid-cols-1 gap-3 xs:grid-cols-2 sm:flex sm:flex-wrap sm:items-end sm:gap-4'
        }
      >
        <label className="col-span-full">
          <span className="lab mb-1">姓（可复姓）</span>
          <input
            value={surname}
            onChange={(e) => setSurname(e.target.value)}
            onBlur={() => setSurname(sur)}
            placeholder="如 苏 / 欧阳"
            className="field w-full font-serif text-title sm:w-40"
          />
          <ScriptHint value={surname} />
        </label>
        {surReads.length > 1 && (
          <label className="col-span-full sm:block">
            <span className="lab mb-1">{sur.length > 1 ? `姓首字「${sur[0]}」的读音` : '姓的读音（多音姓请选）'}</span>
            <select value={pick} onChange={(e) => setReading(Number(e.target.value))} className="field w-full">
              {surReads.map((r, i) => (
                <option key={i} value={i}>
                  {sur[0]} {r.mark}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="col-span-full sm:block">
          <span className="lab mb-1" title="决定一屏几条，也决定要翻几页">
            每批条数
          </span>
          <select
            value={opts.count === 0 ? 'all' : String(opts.count)}
            onChange={(e) => patch({ count: e.target.value === 'all' ? 0 : Number(e.target.value) })}
            className="field w-full sm:w-auto"
          >
            {PRESETS.map((n) => (
              <option key={n} value={String(n)}>
                {n} 条
              </option>
            ))}
            {opts.count > 0 && opts.count < poolCount && !PRESETS.includes(opts.count) && (
              <option value={String(opts.count)}>{opts.count} 条</option>
            )}
            <option value="all">全部 {fmt(poolCount)} 条</option>
          </select>
        </label>
        {!narrow && <FormFilters opts={opts} patch={patch} />}
        {/* 「每批条数」选全部时只有一页，换一批点了没作用——不摆出来 */}
        {pages > 1 && (
          <button onClick={onBatch} className={`btn-primary ${narrow ? 'w-full' : 'col-span-full sm:ml-auto'}`}>
            换一批 · {pageNo + 1}/{pages}
          </button>
        )}
      </div>

      {/* 第二组：搜索、指定字、禁用字、排序。宽屏常驻；手机上跟其余次要条件一起收进「高级筛选」 */}
      {showSecondary && (
        <div
          id={narrow ? 'sec-filters' : undefined}
          className="grid grid-cols-1 gap-3 border-t border-line pt-4 sm:flex sm:flex-wrap sm:items-center sm:gap-3"
        >
          {narrow && <FormFilters opts={opts} patch={patch} />}
          <SearchFilters opts={opts} patch={patch} />
        </div>
      )}

      {/* 第三组：高级筛选（默认收起，手机端少占屏） */}
      <AdvancedFilters
        opts={opts}
        patch={patch}
        toggleBook={toggleBook}
        open={open}
        setOpen={setOpen}
        narrow={narrow}
        dataReady={dataReady}
      />

      {/* 池内计数常驻：筛选折叠起来时也要看得见命中多少 */}
      <p className="measure text-meta tabular-nums text-ink-3" title="「换一批」往后翻，翻满页数看遍全部">
        {poolSummary(poolCount, perPage, pages, pageNo)}
      </p>
      {opts.mustChar && poolCount === 0 && (
        <p role="status" className="measure rounded-card border border-warn-line bg-warn-soft p-3 text-meta text-warn">
          典籍里没有含「{opts.mustChar}」的可用搭配（这个字多半不在名用字表，或所在句读配不出符合其它条件的名字）。
          可换个字，或到{' '}
          <a className="text-accent-ink underline" href="#/compose">
            自选页
          </a>{' '}
          自由搭配这个字并逐字核对事实。
        </p>
      )}
      {opts.avoidChars && poolCount === 0 && (
        <p role="status" className="measure rounded-card border border-warn-line bg-warn-soft p-3 text-meta text-warn">
          禁用字「{opts.avoidChars}」也在收窄结果：先点「不限」，看是不是这几个字把这一池滤空了。
        </p>
      )}
    </section>
  );
}

function AdvancedFilters({
  opts,
  patch,
  toggleBook,
  open,
  setOpen,
  narrow,
  dataReady,
}: {
  opts: Opts;
  patch: (p: Partial<Opts>) => void;
  toggleBook: (b: CorpusBook) => void;
  open: boolean;
  setOpen: (v: boolean | ((o: boolean) => boolean)) => void;
  narrow: boolean;
  dataReady: boolean;
}) {
  return (
    <div>
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls={narrow ? 'sec-filters adv-filters' : 'adv-filters'}
        className="btn w-full sm:w-auto"
        title={
          narrow ? '搜索、指定字、禁用字、排序与字形／来源／典籍筛选都在这一处' : '整名笔画、用字常见度、来源与典籍开关'
        }
      >
        <svg
          className={`size-3 transition-transform ${open ? 'rotate-90' : ''}`}
          viewBox="0 0 12 12"
          fill="currentColor"
          aria-hidden="true"
        >
          <path d="M4.5 2l5 4-5 4z" />
        </svg>
        {open ? '收起筛选' : narrow ? '高级筛选（其余条件都在这里）' : '高级筛选'}
      </button>
      {open && (
        <div id="adv-filters" className="mt-3 space-y-3">
          {/* Fact-based filters */}
          <div className="grid grid-cols-1 gap-3 xs:grid-cols-2 sm:flex sm:flex-wrap sm:items-center">
            <label className="flex items-center gap-2">
              <span className="lab shrink-0">整名笔画</span>
              <select
                value={opts.strokeMax}
                onChange={(e) => patch({ strokeMax: Number(e.target.value) })}
                aria-label="整名笔画上限"
                className="field w-full sm:w-auto"
              >
                {STROKE_MAXES.map((s) => (
                  <option key={s.v} value={s.v}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-2">
              <span className="lab shrink-0">用字常见度</span>
              <select
                value={opts.popFloor}
                onChange={(e) => patch({ popFloor: Number(e.target.value) })}
                aria-label="用字常见度下限"
                className="field w-full sm:w-auto"
              >
                {POP_FLOORS.map((p) => (
                  <option key={p.v} value={p.v}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-2">
              <span className="lab shrink-0">常见度上限</span>
              <select
                value={String(opts.popCeil ?? 0)}
                onChange={(e) => patch({ popCeil: Number(e.target.value) })}
                aria-label="用字常见度上限"
                className="field w-full sm:w-auto"
              >
                {POP_CEILS.map((p) => (
                  <option key={p.v} value={p.v}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>
            {opts.length === 2 && (
              <button
                onClick={() => patch({ noMonotone: !opts.noMonotone })}
                aria-pressed={opts.noMonotone}
                title="两字结构相同（都是左右/上下…）时字形偏单调，勾上只看不同结构的"
                className={`chip self-start ${opts.noMonotone ? 'chip-ok' : ''}`}
              >
                避开同结构
              </button>
            )}
          </div>

          <p className="measure text-meta text-ink-3">
            三档互斥：偏男＝每个字都只在男性风格字表或只有一个字在该表；中性＝两表都有字或两表都没有；偏女同偏男反方向。卡片上的「疑似」＝只有一个字在性别字表里；「避开同结构」＝两字结构相同（都左右、都上下）时字形偏单调。
          </p>

          {/* 来源：典籍出处与真实人名是两种证据，分成两个开关，别混成「哪个更好」 */}
          {opts.length === 2 && (
            <div className="space-y-2">
              <span className="lab">来源</span>
              <div className="flex flex-wrap items-center gap-2">
                {SOURCE_ORDER.map((v) => (
                  <button
                    key={v}
                    onClick={() => patch({ source: v })}
                    aria-pressed={opts.source === v}
                    className={`chip ${opts.source === v ? 'chip-accent' : 'text-ink-3'}`}
                  >
                    {SOURCE_LABEL[v]}
                  </button>
                ))}
              </div>
              {dataReady && (
                <p className="measure text-meta text-ink-3">
                  真实人名档共 {META.real_tier} 个名字，来自 120 万条真实姓名语料，证据是「真有人这么叫过 N 次」，
                  <strong className="font-semibold">不是典籍出处</strong>
                  ；卡片与导出里都单独标注。选「只看真实人名」时不再有任何典籍候选。
                </p>
              )}
            </div>
          )}

          {/* Books */}
          <div className="space-y-2">
            <span className="lab">典籍</span>
            <div className="flex flex-wrap items-center gap-2">
              {BOOK_ORDER.map((b) => (
                <button
                  key={b}
                  onClick={() => toggleBook(b)}
                  aria-pressed={opts.books[b]}
                  className={`chip ${opts.books[b] ? 'chip-accent' : 'text-ink-3'}`}
                >
                  {BOOK_LABEL[b]}
                </button>
              ))}
              {opts.length === 2 && (
                <button
                  onClick={() => patch({ redupOnly: !opts.redupOnly })}
                  aria-pressed={opts.redupOnly}
                  title="只看这两个字本身相同的名字：典籍叠字 ＋ 真实人名里的叠字名。单名层没有叠字，切到双名才能筛"
                  className={`chip ${opts.redupOnly ? 'chip-ok' : 'text-ink-3'}`}
                >
                  只看叠字
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// 名字形态与成词门槛：宽屏留在第一组，手机上收进「高级筛选」里——同一份 JSX，两处共用
function FormFilters({ opts, patch }: { opts: Opts; patch: (p: Partial<Opts>) => void }) {
  return (
    <>
      <label className="col-span-full sm:block">
        <span className="lab mb-1">名字字数</span>
        <div className="seg w-full sm:w-auto" role="group" aria-label="名字字数">
          {([2, 1] as const).map((n) => (
            <button
              key={n}
              onClick={() => patch(n === 1 ? { length: 1, redupOnly: false, mustPos: 'any' } : { length: 2 })}
              aria-pressed={opts.length === n}
              className={`seg-btn flex-1 sm:flex-none ${opts.length === n ? 'seg-on' : ''}`}
            >
              {n === 2 ? '双名' : '单名'}
            </button>
          ))}
        </div>
      </label>
      <label className="col-span-full sm:block">
        <span className="lab mb-1" title="选定后反向名不进候选池">
          性别风格
        </span>
        <div className="seg w-full sm:w-auto" role="group" aria-label="性别风格">
          {GENDERS.map((g) => (
            <button
              key={g.v}
              onClick={() => patch({ gender: g.v })}
              aria-pressed={opts.gender === g.v}
              className={`seg-btn flex-1 sm:flex-none ${opts.gender === g.v ? g.on : ''}`}
            >
              {g.label}
            </button>
          ))}
        </div>
      </label>
      <button
        onClick={() => patch({ wordOnly: !opts.wordOnly })}
        aria-pressed={opts.wordOnly}
        title="成词＝这两个字在七部典籍正文里本来就挨着（相邻出现过两次以上），或现代汉语词表收录这个词，或是典籍里的叠字。关掉它就把手没挨着的拼字也放进来"
        className={`chip self-start ${opts.wordOnly ? 'chip-ok' : 'text-ink-3'}`}
      >
        只看成词的名字
      </button>
    </>
  );
}

// 输入里出现表内繁体字时给一行对照：输入框保留用户打下的字形，归一只发生在匹配处——「你的字没被换掉，只是按简体去搜」。
function ScriptHint({ value }: { value: string }) {
  const rewrites = traditionalRewrites(value);
  if (!rewrites.length) return null;
  return (
    <p className="measure text-meta text-ink-3" role="status">
      按简体匹配：{rewrites.join('、')}
    </p>
  );
}

// 搜索 / 篇名 / 指定字 / 禁用字 / 排序：宽屏常驻那一组，手机上展开「高级筛选」才出现
function SearchFilters({ opts, patch }: { opts: Opts; patch: (p: Partial<Opts>) => void }) {
  return (
    <>
      <label className="flex items-center gap-2">
        <span className="lab shrink-0">搜索</span>
        <input
          value={opts.search}
          onChange={(e) => patch({ search: e.target.value })}
          aria-label="搜索名字、拼音或篇名"
          placeholder="名字 / 拼音 / 篇名"
          maxLength={40}
          className="field w-full sm:w-44"
        />
        {opts.search && (
          <button onClick={() => patch({ search: '' })} aria-label="清除搜索" className="btn">
            清除
          </button>
        )}
        <ScriptHint value={opts.search} />
      </label>
      <label className="flex items-center gap-2">
        <span
          className="lab shrink-0"
          title="只保留这一篇里的候选。篇名可以从卡片上的「同篇候选」进来，也可以在这里直接写"
        >
          篇名
        </span>
        <input
          value={opts.title}
          onChange={(e) => patch({ title: e.target.value })}
          list="pool-titles"
          aria-label="篇名（只看这一篇）"
          placeholder={opts.title ? '' : '如 离骚'}
          maxLength={14}
          className="field w-full sm:w-44"
        />
        <datalist id="pool-titles">
          {titlesForBooks(opts.books).map((t) => (
            <option key={t} value={t} />
          ))}
        </datalist>
        {opts.title && (
          <button onClick={() => patch({ title: '' })} aria-label="不限篇名" className="btn">
            不限篇
          </button>
        )}
        <ScriptHint value={opts.title} />
      </label>
      <label className="flex flex-wrap items-center gap-2">
        <span className="lab shrink-0" title="结果里每条名字都必须含这个字；双名还能限定它当首字或末字">
          指定字
        </span>
        {/* 指定字：一个字。maxLength 2 是给拼音组字留位置（1 会让输入法打不出拼音） */}
        <CharField
          value={opts.mustChar}
          onInput={(raw) => patch({ mustChar: [...raw].find(isHan) ?? '' })}
          maxLength={2}
          ariaLabel="指定用字（结果必须包含）"
          placeholder="如 清"
          className="field w-16 text-center font-serif text-title sm:w-20"
        />
        {opts.mustChar && opts.length === 2 && (
          <select
            value={opts.mustPos}
            onChange={(e) => patch({ mustPos: e.target.value as MustPos })}
            aria-label="指定字的位置"
            className="field w-full sm:w-auto"
          >
            {(['any', 'first', 'last'] as const).map((p) => (
              <option key={p} value={p}>
                {MUST_POS_LABEL[p]}
              </option>
            ))}
          </select>
        )}
        {opts.mustChar && (
          <button onClick={() => patch({ mustChar: '' })} aria-label="清除指定字" className="btn">
            不限制
          </button>
        )}
        <ScriptHint value={opts.mustChar} />
      </label>
      <label className="flex flex-wrap items-center gap-2">
        <span
          className="lab shrink-0"
          title="名里出现其中任何一个字，这条候选就不出现（只查名，不查姓）。用于避长辈名讳、家里忌讳的字"
        >
          禁用字
        </span>
        <CharField
          value={opts.avoidChars}
          onInput={(raw) => patch({ avoidChars: cleanAvoid(raw) })}
          maxLength={AVOID_MAX + 4}
          ariaLabel="禁用字（名里出现这些字的候选不出现）"
          placeholder="如 艳涛"
          className="field w-24 text-center font-serif text-title sm:w-28"
        />
        {/* 上限写在这里而不是只写在 title 里：触屏没有 hover，框里能多打几个字（给拼音组字留的位置）也要说明白 */}
        <span className="text-meta text-ink-3 tabular-nums" role="status">
          已填 {[...opts.avoidChars].length}/{AVOID_MAX} 个字
        </span>
        {opts.avoidChars && (
          <button onClick={() => patch({ avoidChars: '' })} aria-label="清除禁用字" className="btn">
            不限
          </button>
        )}
        <ScriptHint value={opts.avoidChars} />
      </label>
      <label className="flex items-center gap-2">
        <span className="lab shrink-0">排序</span>
        <select
          value={opts.sort}
          onChange={(e) => patch({ sort: e.target.value as SortKey })}
          aria-label="结果排序"
          className="field w-full sm:w-auto"
        >
          {SORTS.map((s) => (
            <option key={s.v} value={s.v}>
              {s.label}
            </option>
          ))}
        </select>
      </label>
    </>
  );
}
