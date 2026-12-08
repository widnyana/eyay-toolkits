// Read-only live dashboard for pi-coordinator workers: state, tool budget, git progress, warnings.
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import {
  parseState,
  parseResult,
  countTools,
  lastAction,
  gateRound,
  parseMeta,
  warnings,
  renderTable,
} from './lib/status.mjs';

const S = process.env.PI_WORK || `${process.env.TMPDIR || '/tmp'}/pi-work`;

const readOr = (p, fallback) => {
  try {
    return readFileSync(p, 'utf8');
  } catch {
    return fallback;
  }
};

const git = (args, cwd) => {
  try {
    return execFileSync('git', ['--no-optional-locks', ...args], {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
  } catch {
    return null;
  }
};

const detectRepo = () => {
  if (process.env.PI_REPO) return process.env.PI_REPO;
  try {
    const common = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    return common.replace(/\/\.git$/, '');
  } catch {
    return null;
  }
};

const parseArgs = (argv) => {
  const opts = { once: false, interval: 5, base: process.env.PI_BASE || 'main', prefix: null, json: false, filter: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--once') opts.once = true;
    else if (a === '--json') opts.json = true;
    else if (a === '--interval') opts.interval = Number(argv[++i]) || 5;
    else if (a === '--base') opts.base = argv[++i] ?? opts.base;
    else if (a === '--prefix') opts.prefix = argv[++i] ?? null;
    else opts.filter.push(a.replace(/^out-/, ''));
  }
  return opts;
};

const worktrees = (repoRoot) => {
  const text = repoRoot ? git(['worktree', 'list', '--porcelain'], repoRoot) : null;
  const out = [];
  if (!text) return out;
  for (const block of text.split(/\n\n+/)) {
    const line = block.split('\n').find((l) => l.startsWith('worktree '));
    if (line) out.push(line.slice('worktree '.length).trim());
  }
  return out;
};

const findWorktree = (repoRoot, unit) => {
  for (const p of worktrees(repoRoot)) {
    const m = /\.worktrees\/([^/]+)\/pi-(.+)$/.exec(p);
    if (m && m[2] === unit) return { path: p, prefix: m[1] };
  }
  return null;
};

const lastEvent = (tail) => {
  const lines = tail.split('\n');
  for (let i = lines.length - 1; i >= 0; i--) {
    try {
      const o = JSON.parse(lines[i]);
      if (o && typeof o === 'object') return o;
    } catch {
      continue;
    }
  }
  return null;
};

const tailBytes = (text, n) => (Buffer.byteLength(text) <= n ? text : text.slice(-n));

const buildRow = (unit, opts, repoRoot) => {
  const dir = join(S, `out-${unit}`);
  const stateText = readOr(join(dir, 'state.txt'), '');
  const parsed = parseState(stateText);
  const resultText = existsSync(join(dir, 'result.txt')) ? readOr(join(dir, 'result.txt'), '') : null;
  const parsedResult = resultText == null ? { outcome: null } : parseResult(resultText);
  const eventsPath = join(dir, 'events.jsonl');
  const eventsText = readOr(eventsPath, '');
  const tools = countTools(eventsText);
  const tail = tailBytes(eventsText, 65536);
  const ev = lastEvent(tail);
  const retryFailed = !!ev && ev.type === 'auto_retry_end' && ev.success === false;
  let idleSec = null;
  try {
    if (existsSync(eventsPath)) idleSec = Math.floor((Date.now() - statSync(eventsPath).mtimeMs) / 1000);
  } catch {
    idleSec = null;
  }
  const meta = parseMeta(readOr(join(dir, 'meta.json'), ''));
  const metaMissing = meta == null;
  const cap = meta?.maxTools ?? null;
  const headAtStart = meta?.headAtStart ?? null;

  const row = {
    unit,
    state: parsedResult.outcome != null ? parsedResult.outcome : parsed.state,
    outcome: parsedResult.outcome,
    tools,
    cap,
    idleSec,
    commits: null,
    dirty: null,
    landed: false,
    head: null,
    headAtStart,
    lastAction: lastAction(tail),
    retryFailed,
    metaMissing,
    gateOk: false,
    gateRound: gateRound(stateText),
  };

  const found = repoRoot ? findWorktree(repoRoot, unit) : null;
  const wt = found && (!opts.prefix || found.prefix === opts.prefix) ? found.path : null;
  if (wt) {
    row.head = (git(['-C', wt, 'rev-parse', 'HEAD'], repoRoot) || '').trim() || null;
    const count = git(['-C', wt, 'rev-list', '--count', `${opts.base}..HEAD`], repoRoot);
    row.commits = count == null ? null : Number(count.trim());
    const st = git(['-C', wt, 'status', '--porcelain'], repoRoot);
    row.dirty = st == null ? null : st.split('\n').filter((l) => l.trim() !== '').length;
    row.gateOk = readOr(join(dir, 'verify.ok'), '').trim() === row.head;
  } else if (!found && parsedResult.outcome != null) {
    row.landed = true;
  }

  row.warnings = warnings(row);
  return row;
};

const collect = (opts) => {
  const repoRoot = detectRepo();
  const dirs = existsSync(S)
    ? readdirSync(S, { withFileTypes: true })
        .filter((d) => d.isDirectory() && d.name.startsWith('out-'))
        .map((d) => d.name.slice('out-'.length))
    : [];
  const units = opts.filter.length ? dirs.filter((u) => opts.filter.includes(u)) : dirs;
  const rows = units.map((u) => buildRow(u, opts, repoRoot));
  const missing = opts.filter.filter((u) => !dirs.includes(u));
  return { rows, missing, repoRoot, exists: existsSync(S) };
};

const footer = (rows, missing) => {
  const out = [];
  for (const r of rows) for (const w of r.warnings) out.push(`! ${r.unit}: ${w}`);
  const done = rows.filter((r) => r.outcome != null).length;
  const problems = rows.filter((r) => r.warnings.length > 0).length;
  out.push(`workers=${rows.length} running=${rows.filter((r) => String(r.state ?? '').startsWith('running')).length} done=${done} problems=${problems}`);
  for (const u of missing) out.push(`requested ${u}: no out-${u}`);
  return out.join('\n') + '\n';
};

const snapshot = (opts) => {
  const { rows, missing, repoRoot, exists } = collect(opts);
  let text = `PI_WORK=${S}${exists ? '' : ' (missing)'}\n`;
  text += `repo=${repoRoot ?? '-'}\n`;
  if (!exists) {
    text += 'no workers found\n';
  } else if (rows.length === 0 && missing.length === 0) {
    text += `no workers under ${S}\n`;
  } else {
    text += renderTable(rows, { color: false, width: process.stdout.columns || 120 });
    text += footer(rows, missing);
  }
  process.stdout.write(text);
};

const live = (opts) => {
  process.on('SIGINT', () => process.exit(0));
  const tick = () => {
    const { rows, missing, repoRoot } = collect(opts);
    const color = !process.env.NO_COLOR && process.stdout.isTTY;
    const width = process.stdout.columns || 120;
    let text = '\x1b[2J\x1b[H';
    text += `PI_WORK=${S}\nrepo=${repoRoot ?? '-'}\n`;
    text += renderTable(rows, { color, width });
    text += footer(rows, missing);
    process.stdout.write(text);
    setTimeout(tick, Math.max(1, opts.interval) * 1000);
  };
  tick();
};

const opts = parseArgs(process.argv.slice(2));
if (opts.json) {
  process.stdout.write(JSON.stringify(collect(opts).rows, null, 2) + '\n');
} else if (opts.once || !process.stdout.isTTY) {
  snapshot(opts);
} else {
  live(opts);
}
