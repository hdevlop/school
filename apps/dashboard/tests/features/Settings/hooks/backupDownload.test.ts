import { expect, it } from 'bun:test';
import { fileURLToPath } from 'node:url';

it('runs one backup download per tab, which outlives the panel that started it', () => {
  const result = Bun.spawnSync([process.execPath, fileURLToPath(new URL('./backupDownload.fixture.ts', import.meta.url))], { cwd: process.cwd(), stdout: 'pipe', stderr: 'pipe' });
  expect(result.stderr.toString()).toBe('');
  expect(result.exitCode).toBe(0);
  expect(result.stdout.toString()).toContain('one backup download per tab, outliving its panel');
}, 15000);
