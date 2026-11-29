// @vitest-environment jsdom
import { act, Profiler, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { WeeklyTemplate } from '../features';
import type { WeekSpan, WriteFn } from '../types';

it('周模板收到合并时段回执后，不会短暂解锁旧时段供继续编辑', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const initial = { schedule_revision: 1, template: [{ day: 1, from: 28, to: 32 }] };
  const normalized: WeekSpan[] = [{ day: 1, from: 28, to: 36 }];
  let accept!: () => void;
  const receipt = new Promise<void>((resolve) => { accept = resolve; });
  const submissions = vi.fn();
  function Harness() {
    const [member, setMember] = useState(initial);
    const write: WriteFn = async (path, input) => {
      submissions(path, input);
      await receipt;
      setMember({ schedule_revision: 2, template: normalized });
      return true;
    };
    return <WeeklyTemplate member={member} now={0} visible busy={false} write={write} />;
  }

  const ends = () => [...host.querySelectorAll<HTMLSelectElement>('select[aria-label="周一结束时间"]')];
  const button = (label: string) => [...host.querySelectorAll('button')].find((el) => el.textContent === label)!;
  const setEnd = (index: number, value: string) => {
    const select = ends()[index];
    select.value = value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  };
  let inspectingReceipt = false;
  const unlockedOldCommits: string[][] = [];
  try {
    await act(async () => root.render(
      <Profiler id="weekly-template" onRender={() => {
        if (!inspectingReceipt) return;
        const fields = ends();
        if (fields.length === 2 && fields.some((field) => !field.disabled)) {
          unlockedOldCommits.push(fields.map((field) => field.value));
        }
      }}>
        <Harness />
      </Profiler>,
    ));
    act(() => {
      host.querySelector('details')!.open = true;
      button('添加时段').click();
    });
    act(() => setEnd(1, '36'));
    act(() => button('保存周模板').click());
    expect(submissions).toHaveBeenCalledWith('/api/schedule/template', {
      revision: 1, template: [{ day: 1, from: 28, to: 32 }, ...normalized],
    });
    expect(ends().every((field) => field.disabled)).toBe(true);

    // A final DOM check alone misses a commit between receipt and useEffect.
    inspectingReceipt = true;
    await act(async () => accept());
    inspectingReceipt = false;
    expect(unlockedOldCommits).toEqual([]);
    expect(ends().map(({ value, disabled }) => [value, disabled])).toEqual([['36', false]]);

    act(() => setEnd(0, '37'));
    expect(ends()[0].value).toBe('37');
    await act(async () => button('保存周模板').click());
    expect(submissions).toHaveBeenLastCalledWith('/api/schedule/template', {
      revision: 2, template: [{ day: 1, from: 28, to: 37 }],
    });
  } finally {
    act(() => root.unmount());
    host.remove();
  }
});
