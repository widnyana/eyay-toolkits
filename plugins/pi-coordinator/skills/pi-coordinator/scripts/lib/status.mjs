// Pure parsers and table rendering for worker status; no fs, no child_process.

export const parseState = (text) => {
  const lines = String(text ?? '').split('\n').filter((l) => l.trim() !== '');
  const line = lines.length ? lines[lines.length - 1].trim() : '';
  const sp = line.indexOf(' ');
  if (sp < 0) return { epochMs: null, state: 'starting' };
  const epochMs = Number(line.slice(0, sp));
  const state = line.slice(sp + 1).trim();
  if (!Number.isFinite(epochMs) || state === '') return { epochMs: null, state: 'starting' };
  return { epochMs, state };
};

export const parseResult = (text) => {
  const lines = String(text ?? '').split('\n');
  const first = (lines[0] ?? '').trim();
  const m = /^OUTCOME:\s*(\S+)\s*$/i.exec(first);
  if (!m) return { outcome: null, summary: '' };
  return { outcome: m[1], summary: lines.slice(1).join('\n').trim() };
};

const parseLines = (text) =>
  String(text ?? '')
    .split('\n')
    .map((l) => {
      try {
        return JSON.parse(l);
      } catch {
        return null;
      }
    });

export const countTools = (eventsText) =>
  parseLines(eventsText).filter((o) => o && o.type === 'tool_execution_start').length;

const flatten = (s) => String(s ?? '').replace(/[\r\n\t]+/g, ' ').trim();

export const lastAction = (eventsText) => {
  const lines = String(textOrEmpty(eventsText)).split('\n');
  for (let i = lines.length - 1; i >= 0; i--) {
    let o = null;
    try {
      o = JSON.parse(lines[i]);
    } catch {
      continue;
    }
    if (!o || o.type !== 'tool_execution_start') continue;
    const args = o.args;
    const detail = args && typeof args === 'object' ? args.command || args.file_path || args.path || JSON.stringify(args) : '';
    return { toolName: o.toolName || '', detail: flatten(detail) };
  }
  return null;
};

const textOrEmpty = (t) => String(t ?? '');

export const gateRound = (text) => {
  const all = String(text ?? '').match(/gate round (\d+)/g);
  if (!all || all.length === 0) return null;
  const m = /gate round (\d+)/.exec(all[all.length - 1]);
  return m ? Number(m[1]) : null;
};

export const parseMeta = (text) => {
  try {
    const o = JSON.parse(text);
    return o && typeof o === 'object' && !Array.isArray(o) ? o : null;
  } catch {
    return null;
  }
};

export const warnings = (row = {}) => {
  const out = [];
  const { state, outcome, tools, cap, idleSec, dirty, headAtStart, head, metaMissing, retryFailed } = row;
  if (String(state ?? '').startsWith('running') && idleSec > 120) out.push(`idle ${idleSec}s while running`);
  if (retryFailed) out.push('provider timeout (auto_retry_end success=false)');
  if (cap != null && tools != null && tools >= cap && outcome == null) out.push(`tool cap reached (${tools}/${cap})`);
  if (outcome === 'VERIFIED' && headAtStart && head && head === headAtStart) out.push('VERIFIED with no new commit (HEAD == headAtStart)');
  if (outcome === 'CAPPED' && dirty > 0) out.push(`CAPPED with ${dirty} uncommitted file(s)`);
  if (outcome === 'VERIFIED' && dirty > 0) out.push('dirty worktree at VERIFIED');
  if (metaMissing) out.push('meta.json missing (cap unknown)');
  return out;
};

const colorCode = (text) => {
  if (/^running/.test(String(text ?? ''))) return 32;
  if (/^gate round \d+: failed, sending back$/.test(text)) return 33;
  if (/^(CAPPED|ERROR|STALLED|TIMEOUT|VERIFY-FAILED|EXITED.*)$/.test(text)) return 31;
  if (text === 'VERIFIED') return 36;
  return null;
};

const paint = (text, color) => {
  if (!color) return text;
  const code = colorCode(text);
  return code ? `\x1b[${code}m${text}\x1b[0m` : text;
};

const truncate = (s, n) => (s.length <= n ? s : s.slice(0, Math.max(0, n - 1)) + '…');

export const renderTable = (rows = [], opts = {}) => {
  const color = opts.color === true;
  const width = Number(opts.width) > 0 ? Number(opts.width) : 120;
  const header = ['UNIT', 'STATE', 'TOOLS/CAP', 'IDLE', 'COMMITS', 'DIRTY', 'GATE', 'LAST ACTION', 'OUTCOME', '!'];
  const out = [header.join(' | ')];
  for (const row of rows) {
    const r = row || {};
    const toolsCap = `${r.tools ?? '-'}/${r.cap ?? '?'}`;
    const idle = r.idleSec == null ? '-' : `${r.idleSec}s`;
    const commits = r.landed === true ? 'landed' : r.commits == null ? '-' : String(r.commits);
    const dirty = r.dirty == null ? '-' : String(r.dirty);
    const gate = r.gateOk ? 'ok' : r.gateRound != null ? `round ${r.gateRound}` : '-';
    const action = r.lastAction ? `${r.lastAction.toolName}: ${r.lastAction.detail}` : '-';
    const outcome = r.outcome == null ? '-' : String(r.outcome);
    const warn = Array.isArray(r.warnings) && r.warnings.length > 0 ? '!' : '';
    const stateCell = r.state == null ? '-' : String(r.state);
    const statePainted = paint(stateCell, color);
    const outcomePainted = paint(outcome, color);
    const fixed = [
      String(r.unit ?? '-'),
      statePainted,
      toolsCap,
      idle,
      commits,
      dirty,
      gate,
      '',
      outcomePainted,
      warn,
    ];
    const fixedLen = fixed.reduce((a, c) => a + c.length, 0) + 9 * 3;
    const avail = Math.max(20, width - fixedLen);
    fixed[7] = truncate(action, avail);
    out.push(fixed.join(' | '));
  }
  return out.join('\n') + '\n';
};
