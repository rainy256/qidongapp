import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

test('Android 本机会话：仅明确缺键或永久失效才创建替代密钥，未知错误不擦除', t => {
  const compiler = ['-m', 'jdk.compiler/com.sun.tools.javac.Main'];
  if (spawnSync('java', [...compiler, '-version']).status !== 0) return t.skip('requires a JDK (9+)');
  const out = mkdtempSync(join(tmpdir(), 'qidong-session-key-'));
  try {
    const root = fileURLToPath(new URL('../', import.meta.url));
    for (const args of [
      [...compiler, '-d', out, join(root, 'android/SessionKeyRecovery.java'), join(root, 'tests/jvm/SessionKeyRecoveryTest.java')],
      ['-cp', out, 'com.rainy256.qidongapp.SessionKeyRecoveryTest'],
    ]) {
      const result = spawnSync('java', args, { encoding: 'utf8' });
      assert.equal(result.status, 0, result.stderr || result.stdout || String(result.error));
    }
  } finally { rmSync(out, { recursive: true, force: true }); }
});
