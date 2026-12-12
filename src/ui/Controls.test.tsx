import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { useState } from 'react';
import Controls from './Controls';
import { BOOK_ORDER, type Opts } from '../engine/types';

const base: Opts = {
  gender: 'any',
  wordOnly: true,
  source: 'all',
  length: 2,
  books: Object.fromEntries(BOOK_ORDER.map((b) => [b, true])) as Opts['books'],
  redupOnly: false,
  exclude: [],
  count: 12,
  search: '',
  title: '',
  sort: 'score',
  strokeMax: 0,
  noMonotone: false,
  popFloor: 0,
  mustChar: '',
  mustPos: 'any',
  avoidChars: '',
};

function Harness({
  initialSurname = '苏',
  pages = 1,
  onBatch = () => {},
  poolCount = 1505,
  dataReady = true,
}: {
  initialSurname?: string;
  pages?: number;
  onBatch?: () => void;
  poolCount?: number;
  dataReady?: boolean;
}) {
  const [surname, setSurname] = useState(initialSurname);
  const [opts, setOpts] = useState<Opts>({ ...base });
  return (
    <Controls
      surname={surname}
      setSurname={setSurname}
      reading={0}
      setReading={() => {}}
      opts={opts}
      setOpts={setOpts}
      poolCount={poolCount}
      pageNo={0}
      pages={pages}
      onBatch={onBatch}
      dataReady={dataReady}
    />
  );
}

// 笔画/常见度/典籍/叠字都在「高级筛选」折叠面板里，用到就先展开
function openAdvanced() {
  fireEvent.click(screen.getByRole('button', { name: /高级筛选/ }));
}

describe('Controls：输入与条件渲染', () => {
  it('姓氏输入双向绑定，池内条数可见', () => {
    render(<Harness />);
    const input = screen.getByLabelText('姓（可复姓）') as HTMLInputElement;
    expect(input.value).toBe('苏');
    fireEvent.change(input, { target: { value: '欧阳' } });
    expect(input.value).toBe('欧阳');
    expect(screen.getByText(/候选池 1,505 条/)).toBeInTheDocument();
  });

  it('多音姓才显示读音选择，单音姓不显示', () => {
    // 展开高级筛选后常驻 6 个 combobox（每批条数、排序、篇名、笔画、常见度上下限；带 list 的输入框也是 combobox），多音姓再多 1 个读音下拉 → 7
    const { unmount } = render(<Harness initialSurname="曾" />);
    openAdvanced();
    expect(screen.getAllByRole('combobox')).toHaveLength(7);
    expect(screen.getByText('姓的读音（多音姓请选）')).toBeInTheDocument();
    unmount();
    // 单音姓（欧 ōu）不显示
    render(<Harness initialSurname="欧" />);
    openAdvanced();
    expect(screen.getAllByRole('combobox')).toHaveLength(6);
    expect(screen.queryByText('姓的读音（多音姓请选）')).not.toBeInTheDocument();
  });

  it('切到单名时藏起「只看叠字」（否则开关不可见却清空池子）', () => {
    render(<Harness />);
    openAdvanced();
    const btn = screen.getByRole('button', { name: '只看叠字' });
    // 这个开关筛的是「这两个字本身相同」：典籍叠字加真实人名里的叠字名，标签与说明都要写到位
    expect(btn.getAttribute('title')).toContain('典籍叠字 ＋ 真实人名里的叠字名');
    expect(btn.getAttribute('title')).toContain('单名层没有叠字，切到双名才能筛');
    fireEvent.click(screen.getByRole('button', { name: '单名' }));
    expect(screen.queryByRole('button', { name: '只看叠字' })).not.toBeInTheDocument();
  });

  it('性别筛选是互斥三档＋不限，按下去只有一档是按下态', () => {
    render(<Harness />);
    const seg = within(screen.getByRole('group', { name: '性别风格' })).getAllByRole('button');
    expect(seg.map((b) => b.textContent)).toEqual(['不限', '偏男', '中性', '偏女']);
    expect(screen.queryByRole('button', { name: /疑似/ })).not.toBeInTheDocument();
    for (const btn of seg) {
      fireEvent.click(btn);
      const pressed = seg.filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.textContent);
      expect(pressed).toEqual([btn.textContent]);
    }
  });

  it('「只看成词的名字」默认按下：默认只给典籍里本来就挨着的名字，点一下才放开', () => {
    render(<Harness />);
    const chip = screen.getByRole('button', { name: '只看成词的名字' });
    expect(chip).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(chip);
    expect(chip).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(chip);
    expect(chip).toHaveAttribute('aria-pressed', 'true');
  });

  it('典籍标签点击即切换选中态', () => {
    render(<Harness />);
    openAdvanced();
    const shijing = screen.getByRole('button', { name: '诗经' });
    expect(shijing.getAttribute('aria-pressed')).toBe('true');
    expect(shijing.className).toContain('chip-accent');
    fireEvent.click(shijing);
    expect(shijing.getAttribute('aria-pressed')).toBe('false');
    expect(shijing.className).not.toContain('chip-accent');
  });

  it('搜索输入出现清除按钮，点清除后清空', () => {
    render(<Harness />);
    const box = screen.getByLabelText('搜索名字、拼音或篇名') as HTMLInputElement;
    expect(screen.queryByRole('button', { name: '清除搜索' })).not.toBeInTheDocument();
    fireEvent.change(box, { target: { value: '云' } });
    expect(box.value).toBe('云');
    fireEvent.click(screen.getByRole('button', { name: '清除搜索' }));
    expect(box.value).toBe('');
  });

  it('排序下拉可切换', () => {
    render(<Harness />);
    const sel = screen.getByLabelText('结果排序') as HTMLSelectElement;
    expect(sel.value).toBe('score');
    fireEvent.change(sel, { target: { value: 'popular' } });
    expect(sel.value).toBe('popular');
  });

  it('只有一页（每批条数选了全部）时不摆一个点了没反应的「换一批」', () => {
    render(<Harness pages={1} />);
    expect(screen.queryByRole('button', { name: /换一批/ })).toBeNull();
  });
  it('篇名候选跟着典籍开关收窄：关掉楚辞就不再列出楚辞的篇名', () => {
    render(<Harness />);
    const options = () =>
      Array.from(document.querySelectorAll('#pool-titles option')).map((o) => o.getAttribute('value'));
    const before = options();
    expect(before).toContain('离骚');
    fireEvent.click(screen.getByRole('button', { name: '高级筛选' }));
    fireEvent.click(screen.getByRole('button', { name: '楚辞' }));
    const after = options();
    expect(after).not.toContain('离骚');
    expect(after.length).toBeLessThan(before.length);
  });
  it('换一批回调父级；多页时显示页码', () => {
    const onBatch = vi.fn();
    render(<Harness pages={2} onBatch={onBatch} />);
    fireEvent.click(screen.getByRole('button', { name: /换一批/ }));
    expect(onBatch).toHaveBeenCalledOnce();
    expect(screen.getByText(/1\/2/)).toBeInTheDocument();
  });

  it('字形筛选：笔画上限与常见度下限可切换', () => {
    render(<Harness />);
    openAdvanced();
    const stroke = screen.getByLabelText('整名笔画上限') as HTMLSelectElement;
    expect(stroke.value).toBe('0');
    fireEvent.change(stroke, { target: { value: '20' } });
    expect(stroke.value).toBe('20');
    const pop = screen.getByLabelText('用字常见度下限') as HTMLSelectElement;
    fireEvent.change(pop, { target: { value: '500' } });
    expect(pop.value).toBe('500');
  });

  it('「避开同结构」只在双名下出现，切换 aria-pressed', () => {
    render(<Harness />);
    openAdvanced();
    const btn = screen.getByRole('button', { name: '避开同结构' });
    expect(btn).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(btn);
    expect(btn).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: '单名' }));
    expect(screen.queryByRole('button', { name: '避开同结构' })).not.toBeInTheDocument();
  });
});

describe('指定字', () => {
  const mcInput = () => screen.getByLabelText('指定用字（结果必须包含）') as HTMLInputElement;
  it('输入汉字后出现位置选择；清除后消失', () => {
    render(<Harness />);
    fireEvent.change(mcInput(), { target: { value: '清' } });
    expect(mcInput().value).toBe('清');
    const sel = screen.getByLabelText('指定字的位置') as HTMLSelectElement;
    fireEvent.change(sel, { target: { value: 'first' } });
    expect(sel.value).toBe('first');
    fireEvent.click(screen.getByRole('button', { name: '清除指定字' }));
    expect(screen.queryByLabelText('指定字的位置')).not.toBeInTheDocument();
  });
  it('单名模式不显示位置选择（位置对单字没有意义）', () => {
    render(<Harness />);
    fireEvent.change(mcInput(), { target: { value: '清' } });
    fireEvent.click(screen.getByRole('button', { name: '单名' }));
    expect(screen.queryByLabelText('指定字的位置')).not.toBeInTheDocument();
  });
  it('拉丁字母不回填输入框（输入法组字不被打断），失焦后对齐真实值', () => {
    render(<Harness />);
    const input = mcInput();
    fireEvent.change(input, { target: { value: 'qing' } });
    expect(input.value).toBe('qing');
    fireEvent.blur(input);
    expect(input.value).toBe('');
  });
  it('指定字命中 0 条时给出「去自选页」的出口', () => {
    render(<Harness poolCount={0} />);
    fireEvent.change(mcInput(), { target: { value: '清' } });
    expect(screen.getByText(/典籍里没有含「清」的可用搭配/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '自选页' })).toHaveAttribute('href', '#/compose');
  });
});

describe('禁用字（避讳字）', () => {
  const acInput = () => screen.getByLabelText('禁用字（名里出现这些字的候选不出现）') as HTMLInputElement;
  it('输入汉字后出现「不限」清除按钮，清除后输入框回空', () => {
    render(<Harness />);
    fireEvent.change(acInput(), { target: { value: '月风' } });
    expect(acInput().value).toBe('月风');
    fireEvent.click(screen.getByRole('button', { name: '清除禁用字' }));
    expect(acInput().value).toBe('');
    expect(screen.queryByRole('button', { name: '清除禁用字' })).not.toBeInTheDocument();
  });
  it('重复字不进状态：输入「月月」等于输入「月」', () => {
    render(<Harness />);
    fireEvent.change(acInput(), { target: { value: '月月' } });
    expect(acInput().value).toBe('月');
  });
  it('拉丁字母不回填输入框（输入法组字不被打断），失焦后对齐归一化的值', () => {
    render(<Harness />);
    fireEvent.change(acInput(), { target: { value: '月' } });
    const input = acInput(); // 输入框不被重建，节点与状态各管各的：打字期间 DOM 保持用户输入的样子
    fireEvent.change(input, { target: { value: '月yue' } });
    expect(input.value).toBe('月yue');
    fireEvent.blur(input);
    expect(input.value).toBe('月');
  });
  it('最多 8 个字：第 9 个字起不进状态', () => {
    render(<Harness />);
    fireEvent.change(acInput(), { target: { value: '一二三四五六七八九十' } });
    expect(acInput().value).toBe('一二三四五六七八');
  });
  it('连打两个字：后打的字不把先打的字顶掉，字数计数器跟着走', () => {
    // 断言的是同一个节点的 value 而非状态：若输入框被重建（旧写法用 key 重建），打第二个字会落空，单靠状态断言看不出来
    render(<Harness />);
    const box = acInput();
    fireEvent.change(box, { target: { value: '月' } });
    fireEvent.change(box, { target: { value: '月风' } });
    const same = acInput();
    expect(same, '输入框不该被重建').toBe(box);
    expect(box.value).toBe('月风');
    expect(screen.getByText('已填 2/8 个字')).toBeInTheDocument();
  });
  it('禁用字命中 0 条时给出「先点不限」的出口', () => {
    render(<Harness poolCount={0} />);
    fireEvent.change(acInput(), { target: { value: '月' } });
    expect(screen.getByText(/禁用字「月」也在收窄结果/)).toBeInTheDocument();
  });
});
describe('来源筛选', () => {
  it('三档单选：默认「全部来源」按下，切到「只看真实人名」时另外两个弹起', () => {
    render(<Harness />);
    openAdvanced();
    const all = screen.getByRole('button', { name: '全部来源' });
    const book = screen.getByRole('button', { name: '只看典籍' });
    const real = screen.getByRole('button', { name: '只看真实人名' });
    expect(all).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(real);
    expect(real).toHaveAttribute('aria-pressed', 'true');
    expect(all).toHaveAttribute('aria-pressed', 'false');
    expect(book).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(book);
    expect(book).toHaveAttribute('aria-pressed', 'true');
    expect(real).toHaveAttribute('aria-pressed', 'false');
  });
  it('来源说明直说真实人名档不是典籍出处', () => {
    render(<Harness />);
    openAdvanced();
    expect(screen.getByText(/不是典籍出处/)).toBeInTheDocument();
  });
});
