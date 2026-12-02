import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createJobManager, newJobId } from '../server/jobs.js';

const CFG = { voiceId: 'voice00000001', voiceName: 'Deniz', width: 720, height: 1080 };
const tick = () => new Promise(r => setTimeout(r, 10));

function setup() {
  const outputsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bs-jobs-'));
  const runs = [];
  const startRun = async (job, ctx) => {
    let resolve;
    const done = new Promise(r => (resolve = r));
    const run = { job, ctx, resolve, canceled: false };
    runs.push(run);
    return { done, cancel: async () => { run.canceled = true; resolve({ ok: false, error: 'öldürüldü' }); } };
  };
  let n = 0;
  const manager = createJobManager({ outputsDir, startRun, idFactory: () => `job${++n}` });
  return { manager, runs, outputsDir };
}

describe('newJobId', () => {
  it('is sortable and unique-ish', () => {
    expect(newJobId(new Date(2026, 11, 2, 9, 5, 7))).toMatch(/^20261202-090507-[0-9a-f]{4}$/);
  });
});

describe('job manager', () => {
  it('runs one job at a time and queues the rest', async () => {
    const { manager, runs, outputsDir } = setup();
    manager.create(CFG);
    const second = manager.create(CFG);
    await tick();
    expect(manager.get('job1').status).toBe('running');
    expect(second.status).toBe('queued');
    expect(manager.get('job2').queuePosition).toBe(1);
    expect(runs).toHaveLength(1);
    expect(JSON.parse(fs.readFileSync(path.join(outputsDir, 'job1', 'job.json'), 'utf8'))).toEqual({ id: 'job1', ...CFG });

    runs[0].resolve({ ok: true, result: { width: 720, height: 1080 } });
    await tick();
    expect(manager.get('job1')).toMatchObject({ status: 'done', stage: 'done', result: { width: 720, height: 1080 } });
    expect(manager.get('job2').status).toBe('running');
  });

  it('records failures', async () => {
    const { manager, runs } = setup();
    manager.create(CFG);
    await tick();
    runs[0].resolve({ ok: false, error: 'Video boyutu tutmadı.' });
    await tick();
    expect(manager.get('job1')).toMatchObject({ status: 'failed', error: 'Video boyutu tutmadı.' });
  });

  it('fails the job when startRun throws', async () => {
    const outputsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bs-jobs-'));
    const manager = createJobManager({ outputsDir, startRun: async () => { throw new Error('şablon yok'); }, idFactory: () => 'jx' });
    manager.create(CFG);
    await tick();
    expect(manager.get('jx')).toMatchObject({ status: 'failed', error: 'şablon yok' });
  });

  it('streams logs and monotonic stages, and persists them', async () => {
    const { manager, runs, outputsDir } = setup();
    const events = [];
    manager.create(CFG);
    manager.subscribe('job1', e => events.push(e));
    await tick();
    runs[0].ctx.log('$ npx hyperframes check');
    runs[0].ctx.stage('check');
    runs[0].ctx.stage('plan');
    expect(manager.get('job1').stage).toBe('check');
    expect(manager.getLog('job1')).toEqual(['$ npx hyperframes check']);
    expect(events).toContainEqual({ type: 'log', line: '$ npx hyperframes check' });
    expect(fs.readFileSync(path.join(outputsDir, 'job1', 'agent.log'), 'utf8')).toBe('$ npx hyperframes check\n');
    expect(JSON.parse(fs.readFileSync(path.join(outputsDir, 'job1', 'status.json'), 'utf8')).stage).toBe('check');
  });

  it('cancels queued and running jobs', async () => {
    const { manager, runs } = setup();
    manager.create(CFG);
    manager.create(CFG);
    await tick();
    expect((await manager.cancel('job2')).status).toBe('canceled');
    await manager.cancel('job1');
    await tick();
    expect(runs[0].canceled).toBe(true);
    expect(manager.get('job1').status).toBe('canceled');
    expect(runs).toHaveLength(1);
    expect(await manager.cancel('yok')).toBeNull();
  });

  it('marks interrupted jobs as failed after a restart', () => {
    const outputsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bs-jobs-'));
    fs.mkdirSync(path.join(outputsDir, 'old1'));
    fs.writeFileSync(path.join(outputsDir, 'old1', 'status.json'), JSON.stringify({ id: 'old1', config: CFG, status: 'running', stage: 'render', createdAt: '2026-12-01T10:00:00.000Z' }));
    fs.mkdirSync(path.join(outputsDir, 'bozuk'));
    fs.writeFileSync(path.join(outputsDir, 'bozuk', 'status.json'), '{');
    const manager = createJobManager({ outputsDir, startRun: async () => { throw new Error('çağrılmamalı'); } });
    manager.loadExisting();
    expect(manager.get('old1')).toMatchObject({ status: 'failed', error: expect.stringMatching(/yeniden başlatıldı/) });
    expect(manager.list().map(j => j.id)).toEqual(['old1']);
  });
});
