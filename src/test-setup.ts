import '@testing-library/jest-dom/vitest';
import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';
import { init } from './engine/data';

// 0.28.0：语料改懒填充——先 await init() 再让测试模块加载，引擎单例（POOL／META／…）就位，
// 与旧的静态 import 行为一致（否则测试模块顶层的 POOL.find 之类会抓到空池）。
await init();

afterEach(() => cleanup());
