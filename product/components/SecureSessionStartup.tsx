import { useEffect, useRef, useState } from 'react';
import { ConfirmDialog } from './ConfirmDialog';

// This view deliberately has no backend or general-purpose storage access.
export type StartupStorage = {
  get(): Promise<{ token?: string }>;
  resetLocal(input: { confirmed: true }): Promise<void>;
};

type Phase = 'reading' | 'failed' | 'confirm' | 'resetting' | 'resetFailed';

export function SecureSessionStartup({ storage, onReady }: {
  storage: StartupStorage | null;
  onReady: (token: string | null) => void;
}) {
  const [attempt, setAttempt] = useState(0);
  const [phase, setPhase] = useState<Phase>('reading');
  const generation = useRef(0);
  const resetting = useRef(false);

  useEffect(() => {
    const id = ++generation.current;
    async function read() {
      try {
        const result = storage ? await storage.get() : {};
        if (generation.current === id) onReady(result.token ?? null);
      } catch {
        if (generation.current === id) setPhase('failed');
      }
    }
    void read();
    return () => { ++generation.current; };
  }, [storage, onReady, attempt]);

  async function confirmReset() {
    if (!storage || phase !== 'confirm' || attempt < 1 || resetting.current) return;
    resetting.current = true;
    const id = generation.current;
    setPhase('resetting');
    try {
      await storage.resetLocal({ confirmed: true });
      if (generation.current === id) onReady(null);
    } catch {
      if (generation.current === id) setPhase('resetFailed');
    } finally {
      resetting.current = false;
    }
  }

  if (phase === 'reading') {
    return <main className="appShell">
      <section className="paper emptyState">
        <p className="emptyStateTitle" role="status">正在读取安全身份…</p>
      </section>
    </main>;
  }

  return <main className="appShell">
    <section className="paper stackForm">
      <h1 className="brandTitle">无法读取本机登录</h1>
      <p role="alert" className="warning">
        {phase === 'resetFailed' ? '本机登录恢复未完成。请解锁手机后重试。'
          : attempt === 0 ? '请先确认手机已解锁，再重试。不会清除已保存的登录。'
          : '已多次读取失败。可以继续重试，也可以清除本机登录后用原账号重新登录。'}
      </p>
      <button type="button" className="btnPrimary" disabled={phase !== 'failed' && phase !== 'resetFailed'}
        onClick={() => { setPhase('reading'); setAttempt(n => n + 1); }}>
        重新读取
      </button>
      {attempt > 0 && <button type="button" className="btnSecondary"
        disabled={phase !== 'failed' && phase !== 'resetFailed'} onClick={() => setPhase('confirm')}>
        清除本机登录并重新登录
      </button>}
      <ConfirmDialog open={phase === 'confirm' || phase === 'resetting'} busy={phase === 'resetting'}
        title="清除这台设备的登录？" confirmLabel="确认清除本机登录" cancelLabel="取消，保留登录"
        body="请先确认你记得个人登录口令。清除后需要重新登录；你的账号、小队数据、推送绑定和其他设备的登录都不会改变。"
        onCancel={() => { if (!resetting.current) setPhase('failed'); }}
        onConfirm={() => void confirmReset()} />
    </section>
  </main>;
}
