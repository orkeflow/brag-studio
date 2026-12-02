import { EventEmitter } from 'node:events';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { advance } from '../shared/stages.js';

const LOG_LIMIT = 500;
const FINAL = new Set(['done', 'failed', 'canceled']);

export function newJobId(date = new Date()) {
  const p = n => String(n).padStart(2, '0');
  const stamp = `${date.getFullYear()}${p(date.getMonth() + 1)}${p(date.getDate())}-${p(date.getHours())}${p(date.getMinutes())}${p(date.getSeconds())}`;
  return `${stamp}-${crypto.randomBytes(2).toString('hex')}`;
}

export function createJobManager({ outputsDir, startRun, idFactory = newJobId, now = () => new Date().toISOString() }) {
  const jobs = new Map();
  const queue = [];
  let running = null;
  const bus = new EventEmitter();
  bus.setMaxListeners(0);

  const dirOf = job => path.join(outputsDir, job.id);

  const view = job => ({
    id: job.id,
    config: job.config,
    status: job.status,
    stage: job.stage,
    createdAt: job.createdAt,
    startedAt: job.startedAt ?? null,
    finishedAt: job.finishedAt ?? null,
    error: job.error ?? null,
    result: job.result ?? null,
    queuePosition: job.status === 'queued' ? queue.indexOf(job) + 1 : 0,
  });

  function persist(job) {
    fs.writeFileSync(path.join(dirOf(job), 'status.json'), JSON.stringify(view(job), null, 2));
  }

  function emitState(job) {
    persist(job);
    bus.emit(job.id, { type: 'state', job: view(job) });
  }

  function addLog(job, line) {
    job.log.push(line);
    if (job.log.length > LOG_LIMIT) job.log.shift();
    fs.appendFileSync(path.join(dirOf(job), 'agent.log'), `${line}\n`);
    bus.emit(job.id, { type: 'log', line });
  }

  function setStage(job, stage) {
    const next = advance(job.stage, stage);
    if (next !== job.stage) {
      job.stage = next;
      emitState(job);
    }
  }

  function finish(job, patch) {
    Object.assign(job, patch, { finishedAt: now() });
    emitState(job);
  }

  async function pump() {
    if (running || queue.length === 0) return;
    const job = queue.shift();
    running = job;
    job.status = 'running';
    job.startedAt = now();
    emitState(job);
    for (const waiting of queue) emitState(waiting);
    try {
      const run = await startRun(job, { log: line => addLog(job, line), stage: s => setStage(job, s), dir: dirOf(job) });
      job.cancelRun = run.cancel;
      if (job.cancelRequested) await run.cancel();
      const r = await run.done;
      if (job.cancelRequested) finish(job, { status: 'canceled', error: null });
      else if (r.ok) finish(job, { status: 'done', stage: 'done', result: r.result ?? null, error: null });
      else finish(job, { status: 'failed', error: r.error ?? 'Bilinmeyen hata.' });
    } catch (e) {
      finish(job, job.cancelRequested ? { status: 'canceled', error: null } : { status: 'failed', error: e.message });
    } finally {
      running = null;
      setImmediate(pump);
    }
  }

  return {
    create(config) {
      const job = { id: idFactory(), config, status: 'queued', stage: 'inspect', createdAt: now(), log: [] };
      fs.mkdirSync(dirOf(job), { recursive: true });
      fs.writeFileSync(path.join(dirOf(job), 'job.json'), JSON.stringify({ id: job.id, ...config }, null, 2));
      jobs.set(job.id, job);
      queue.push(job);
      emitState(job);
      const snapshot = view(job);
      pump();
      return snapshot;
    },

    get(id) {
      const job = jobs.get(id);
      return job ? view(job) : null;
    },

    getLog(id) {
      return jobs.get(id)?.log.slice() ?? null;
    },

    list() {
      return [...jobs.values()].map(view).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    },

    async cancel(id) {
      const job = jobs.get(id);
      if (!job) return null;
      if (job.status === 'queued') {
        queue.splice(queue.indexOf(job), 1);
        finish(job, { status: 'canceled' });
      } else if (job.status === 'running') {
        job.cancelRequested = true;
        addLog(job, 'İptal isteniyor…');
        await job.cancelRun?.();
      }
      return view(job);
    },

    subscribe(id, fn) {
      bus.on(id, fn);
      return () => bus.off(id, fn);
    },

    loadExisting() {
      if (!fs.existsSync(outputsDir)) return;
      for (const name of fs.readdirSync(outputsDir)) {
        const file = path.join(outputsDir, name, 'status.json');
        if (!fs.existsSync(file)) continue;
        let saved;
        try {
          saved = JSON.parse(fs.readFileSync(file, 'utf8'));
        } catch {
          continue;
        }
        const job = { ...saved, log: [] };
        if (!FINAL.has(job.status)) {
          job.status = 'failed';
          job.error = 'Sunucu yeniden başlatıldığı için iş yarıda kaldı.';
          job.finishedAt = now();
          persist(job);
        }
        jobs.set(job.id, job);
      }
    },
  };
}
