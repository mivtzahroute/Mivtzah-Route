#!/usr/bin/env node
import { execSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const cwd = process.cwd();
const isWatch = process.argv.includes('--watch');
const customMessage = process.argv
  .slice(2)
  .filter((a) => a !== '--watch')
  .join(' ')
  .trim();

function run(cmd, args) {
  return spawnSync(cmd, args, { cwd, encoding: 'utf8', stdio: 'pipe' });
}

function ensureGitReady() {
  if (!fs.existsSync(path.join(cwd, '.git'))) {
    console.error(
      'This folder is not connected to a Git repository yet.\n' +
        'Run:\n' +
        '  git init -b main\n' +
        '  git remote add origin <YOUR_GITHUB_REPO_URL>\n' +
        'Then re-run: npm run auto-push'
    );
    process.exit(1);
  }

  const remoteCheck = run('git', ['remote', 'get-url', 'origin']);
  if (remoteCheck.status !== 0 || !remoteCheck.stdout.trim()) {
    console.error(
      'No "origin" GitHub remote is configured.\n' +
        'Run: git remote add origin <YOUR_GITHUB_REPO_URL>\n' +
        'Then re-run: npm run auto-push'
    );
    process.exit(1);
  }
}

function getCurrentBranch() {
  const res = run('git', ['rev-parse', '--abbrev-ref', 'HEAD']);
  const branch = (res.stdout || '').trim();
  return branch && branch !== 'HEAD' ? branch : 'main';
}

function pushChangesOnce() {
  const status = run('git', ['status', '--porcelain']);
  if (status.status !== 0) {
    console.error(status.stderr || 'Unable to inspect git status.');
    return false;
  }
  if (!status.stdout.trim()) {
    console.log('No new changes to push.');
    return true;
  }

  const branch = getCurrentBranch();
  const msg = customMessage || `Auto-push ${new Date().toISOString()}`;

  try {
    execSync('git add -A', { cwd, stdio: 'inherit' });
    execSync(`git commit -m ${JSON.stringify(msg)}`, { cwd, stdio: 'inherit' });
    execSync(`git push -u origin ${JSON.stringify(branch)}`, { cwd, stdio: 'inherit' });
    console.log(`Pushed changes to origin/${branch}.`);
    return true;
  } catch (err) {
    console.error('Git push failed:', err instanceof Error ? err.message : String(err));
    return false;
  }
}

ensureGitReady();

if (!isWatch) {
  const ok = pushChangesOnce();
  process.exit(ok ? 0 : 1);
}

console.log('Watching for file changes to auto-push to GitHub (Ctrl+C to stop)...');
pushChangesOnce();

let timer = null;
const ignoredSegments = new Set(['.git', 'node_modules', 'dist', '.env', '.env.local']);

fs.watch(cwd, { recursive: true }, (_eventType, filename) => {
  if (!filename) return;
  const parts = String(filename).split(/[\\/]/);
  if (parts.some((p) => ignoredSegments.has(p) || p.startsWith('.env'))) return;

  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    pushChangesOnce();
  }, 3000);
});
