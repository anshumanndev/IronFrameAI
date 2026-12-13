import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import fs from 'fs/promises';
import path from 'path';
import os from 'os';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import ffmpegStatic from 'ffmpeg-static';

const execFileAsync = promisify(execFile);

const TEST_PORT = 54399;
const tempRoot = path.join(os.tmpdir(), `ironframe-test-${Date.now()}`);
const pgDataDir = path.join(tempRoot, 'pgdata');
const storageDir = path.join(tempRoot, 'storage');

// Configure env BEFORE importing app/db modules
process.env.NODE_ENV = 'test';
process.env.PGLITE_PORT = String(TEST_PORT);
process.env.STORAGE_ROOT = storageDir;
process.env.JWT_SECRET = 'test-jwt-secret-at-least-32-characters-long';

let db: PGlite;
let socketServer: PGLiteSocketServer;
let app: ReturnType<(typeof import('../src/app.js'))['createApp']>;
let pool: (typeof import('../src/db/index.js'))['pool'];
let sampleMp4Path: string;

describe('IRONFRAME AI End-to-End API & RBAC Integration', () => {
  let adminCookie: string;
  let editorCookie: string;
  let reviewerCookie: string;
  let outsiderCookie: string;
  let workspaceAId: string;
  let brandAId: string;
  let projectId: string;
  let uploadedAssetId: string;

  beforeAll(async () => {
    await fs.mkdir(pgDataDir, { recursive: true });
    await fs.mkdir(storageDir, { recursive: true });

    db = new PGlite(pgDataDir);
    await db.waitReady;

    socketServer = new PGLiteSocketServer({
      db,
      port: TEST_PORT,
      host: '127.0.0.1',
      maxConnections: 15,
    });
    await socketServer.start();

    const { runMigrations } = await import('../src/db/migrate.js');
    const dbMod = await import('../src/db/index.js');
    pool = dbMod.pool;
    await runMigrations();

    const { createApp } = await import('../src/app.js');
    app = createApp();

    // Generate a real 2-second test MP4 video using ffmpeg-static
    sampleMp4Path = path.join(tempRoot, 'sample-clip.mp4');
    await execFileAsync(
      ffmpegStatic as string,
      [
        '-y',
        '-f',
        'lavfi',
        '-i',
        'color=c=0x181818:s=640x360:d=2',
        '-f',
        'lavfi',
        '-i',
        'sine=frequency=440:duration=2',
        '-c:v',
        'libx264',
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-shortest',
        sampleMp4Path,
      ],
      { timeout: 20000 },
    );
  }, 30000);

  afterAll(async () => {
    if (pool) await pool.end();
    if (socketServer) await socketServer.stop();
    if (db) await db.close();
    await fs.rm(tempRoot, { recursive: true, force: true }).catch(() => {});
  });

  it('rejects unauthenticated requests to private routes', async () => {
    const res = await request(app).get('/api/v1/projects');
    expect(res.status).toBe(401);

    const status = await request(app).get('/api/v1/auth/bootstrap-status');
    expect(status.status).toBe(200);
    expect(status.body.needsBootstrap).toBe(true);
  });

  it('bootstraps initial Administrator, Workspace, and Brand, and blocks duplicate bootstrap', async () => {
    const res = await request(app).post('/api/v1/auth/bootstrap').send({
      name: 'Studio Admin',
      email: 'admin@ironframe.test',
      password: 'Password123!',
      workspaceName: 'IronFrame Alpha',
      brandName: 'IronFrame Boxing',
    });
    expect(res.status).toBe(201);
    expect(res.body.workspaces).toHaveLength(1);
    workspaceAId = res.body.workspaces[0].id;
    adminCookie = res.headers['set-cookie'][0];

    const dup = await request(app).post('/api/v1/auth/bootstrap').send({
      name: 'Hacker',
      email: 'hacker@ironframe.test',
      password: 'Password123!',
      workspaceName: 'Evil',
      brandName: 'Evil',
    });
    expect(dup.status).toBe(409);

    const brandsRes = await request(app)
      .get('/api/v1/workspaces/brands')
      .set('Cookie', adminCookie)
      .set('x-workspace-id', workspaceAId);
    expect(brandsRes.status).toBe(200);
    expect(brandsRes.body.brands).toHaveLength(1);
    brandAId = brandsRes.body.brands[0].id;
  });

  it('enforces team roles (Admin, Editor, Reviewer) on backend endpoints', async () => {
    // Admin creates Editor and Reviewer accounts
    const edRes = await request(app)
      .post('/api/v1/team/invite')
      .set('Cookie', adminCookie)
      .set('x-workspace-id', workspaceAId)
      .send({
        email: 'editor@ironframe.test',
        role: 'EDITOR',
        directCreateName: 'Lead Editor',
        directCreatePassword: 'Password123!',
      });
    expect(edRes.status).toBe(201);

    const revRes = await request(app)
      .post('/api/v1/team/invite')
      .set('Cookie', adminCookie)
      .set('x-workspace-id', workspaceAId)
      .send({
        email: 'reviewer@ironframe.test',
        role: 'REVIEWER',
        directCreateName: 'QA Reviewer',
        directCreatePassword: 'Password123!',
      });
    expect(revRes.status).toBe(201);

    const edLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'editor@ironframe.test', password: 'Password123!' });
    editorCookie = edLogin.headers['set-cookie'][0];

    const revLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'reviewer@ironframe.test', password: 'Password123!' });
    reviewerCookie = revLogin.headers['set-cookie'][0];

    // Editor cannot create brands (ADMIN only)
    const forbiddenBrand = await request(app)
      .post('/api/v1/workspaces/brands')
      .set('Cookie', editorCookie)
      .set('x-workspace-id', workspaceAId)
      .send({ name: 'Unauthorized Brand' });
    expect(forbiddenBrand.status).toBe(403);

    // Reviewer cannot create projects
    const forbiddenProj = await request(app)
      .post('/api/v1/projects')
      .set('Cookie', reviewerCookie)
      .set('x-workspace-id', workspaceAId)
      .send({ title: 'Should Fail' });
    expect(forbiddenProj.status).toBe(403);
  });

  it('creates project, saves versioned script, manages scenes, and reports unconfigured AI honestly', async () => {
    const createRes = await request(app)
      .post('/api/v1/projects')
      .set('Cookie', editorCookie)
      .set('x-workspace-id', workspaceAId)
      .send({
        brandId: brandAId,
        title: 'Peek-a-Boo Head Movement Drill',
        category: 'BOXING_COMBAT',
        language: 'HINGLISH',
        targetPlatform: 'INSTAGRAM_REELS',
        targetDurationSec: 30,
        productionMode: 'HYBRID',
      });
    expect(createRes.status).toBe(201);
    projectId = createRes.body.project.id;

    // Unconfigured AI provider must return 503 PROVIDER_NOT_CONFIGURED (never fake generation)
    const aiRes = await request(app)
      .post('/api/v1/scripts/generate')
      .set('Cookie', editorCookie)
      .set('x-workspace-id', workspaceAId)
      .send({ topic: 'Peek-a-Boo defense' });
    expect(aiRes.status).toBe(503);
    expect(aiRes.body.error.code).toBe('PROVIDER_NOT_CONFIGURED');

    // Manual script save works and versions increment
    const s1 = await request(app)
      .post(`/api/v1/scripts/project/${projectId}`)
      .set('Cookie', editorCookie)
      .set('x-workspace-id', workspaceAId)
      .send({
        topic: 'Peek-a-Boo defense',
        language: 'HINGLISH',
        hooks: ['Mike Tyson ko hit karna impossible kyun tha?'],
        mainNarration: 'Watch the slip-slip-roll rhythm at 0:02.',
      });
    expect(s1.status).toBe(201);
    expect(s1.body.script.version).toBe(1);

    // Add and reorder scenes
    const sc1 = await request(app)
      .post(`/api/v1/scenes/project/${projectId}`)
      .set('Cookie', editorCookie)
      .set('x-workspace-id', workspaceAId)
      .send({ title: 'Scene 1', durationSec: 4 });
    const sc2 = await request(app)
      .post(`/api/v1/scenes/project/${projectId}`)
      .set('Cookie', editorCookie)
      .set('x-workspace-id', workspaceAId)
      .send({ title: 'Scene 2', durationSec: 5 });
    expect(sc1.status).toBe(201);
    expect(sc2.status).toBe(201);

    const reorder = await request(app)
      .patch(`/api/v1/scenes/project/${projectId}/reorder`)
      .set('Cookie', editorCookie)
      .set('x-workspace-id', workspaceAId)
      .send({ orderedSceneIds: [sc2.body.scene.id, sc1.body.scene.id] });
    expect(reorder.status).toBe(200);
  });

  it('uploads real MP4 video, probes duration/dimensions, serves private stream, and validates clip jobs', async () => {
    const upRes = await request(app)
      .post('/api/v1/assets/upload')
      .set('Cookie', editorCookie)
      .set('x-workspace-id', workspaceAId)
      .field('projectId', projectId)
      .field('folder', 'Boxing')
      .attach('file', sampleMp4Path);

    expect(upRes.status).toBe(201);
    uploadedAssetId = upRes.body.asset.id;
    expect(upRes.body.probe.width).toBe(640);
    expect(upRes.body.probe.height).toBe(360);
    expect(upRes.body.probe.durationSec).toBeGreaterThan(1.5);

    // Authorized range stream succeeds
    const streamRes = await request(app)
      .get(`/api/v1/assets/${uploadedAssetId}/stream`)
      .set('Cookie', reviewerCookie)
      .set('x-workspace-id', workspaceAId)
      .set('Range', 'bytes=0-99');
    expect(streamRes.status).toBe(206);

    // Invalid clip timestamps rejected
    const badClip = await request(app)
      .post('/api/v1/jobs/clip')
      .set('Cookie', editorCookie)
      .set('x-workspace-id', workspaceAId)
      .send({
        projectId,
        sourceAssetId: uploadedAssetId,
        startSec: 1.5,
        endSec: 0.5,
        aspectRatio: '9:16',
      });
    expect(badClip.status).toBe(400);

    // Valid clip job queued
    const goodClip = await request(app)
      .post('/api/v1/jobs/clip')
      .set('Cookie', editorCookie)
      .set('x-workspace-id', workspaceAId)
      .send({
        projectId,
        sourceAssetId: uploadedAssetId,
        startSec: 0,
        endSec: 1.5,
        aspectRatio: '9:16',
        fitMode: 'CROP',
      });
    expect(goodClip.status).toBe(202);
    expect(goodClip.body.job.status).toBe('QUEUED');
  });

  it('enforces workspace isolation and review approval workflow', async () => {
    // Editor submits project for review
    const subRes = await request(app)
      .post('/api/v1/reviews/submit')
      .set('Cookie', editorCookie)
      .set('x-workspace-id', workspaceAId)
      .send({ projectId, summary: 'Ready for QA' });
    expect(subRes.status).toBe(201);
    const reviewId = subRes.body.review.id;

    // Editor cannot approve their own submission
    const selfApprove = await request(app)
      .post(`/api/v1/reviews/${reviewId}/decide`)
      .set('Cookie', editorCookie)
      .set('x-workspace-id', workspaceAId)
      .send({ decision: 'APPROVED', comment: 'Self approve attempt' });
    expect(selfApprove.status).toBe(403);

    // Reviewer approves
    const revApprove = await request(app)
      .post(`/api/v1/reviews/${reviewId}/decide`)
      .set('Cookie', reviewerCookie)
      .set('x-workspace-id', workspaceAId)
      .send({ decision: 'APPROVED', comment: 'Clean pacing' });
    expect(revApprove.status).toBe(200);
    expect(revApprove.body.review.decision).toBe('APPROVED');

    // Create isolated Workspace B via Admin and ensure Reviewer cannot access Workspace B
    const wsB = await request(app)
      .post('/api/v1/workspaces')
      .set('Cookie', adminCookie)
      .send({ name: 'Isolated Workspace B' });
    expect(wsB.status).toBe(201);
    const workspaceBId = wsB.body.workspace.id;

    const crossWsAttempt = await request(app)
      .get('/api/v1/projects')
      .set('Cookie', reviewerCookie)
      .set('x-workspace-id', workspaceBId);
    expect(crossWsAttempt.status).toBe(403);
  });

  it('supports trends conversion, calendar entries, and real analytics aggregation', async () => {
    const trendRes = await request(app)
      .post('/api/v1/trends')
      .set('Cookie', editorCookie)
      .set('x-workspace-id', workspaceAId)
      .send({
        topic: 'Cus D Amato Motivation',
        sourcePlatform: 'YouTube',
        category: 'BOXING_COMBAT',
        relevanceScore: 9,
      });
    expect(trendRes.status).toBe(201);

    const convRes = await request(app)
      .post(`/api/v1/trends/${trendRes.body.trend.id}/convert`)
      .set('Cookie', editorCookie)
      .set('x-workspace-id', workspaceAId)
      .send({});
    expect(convRes.status).toBe(201);

    const calRes = await request(app)
      .post('/api/v1/calendar')
      .set('Cookie', editorCookie)
      .set('x-workspace-id', workspaceAId)
      .send({
        projectId,
        title: 'Peek-a-Boo Reel',
        platform: 'INSTAGRAM_REELS',
        plannedDate: '2026-12-20',
      });
    expect(calRes.status).toBe(201);

    const manAnalyt = await request(app)
      .post('/api/v1/analytics/manual')
      .set('Cookie', editorCookie)
      .set('x-workspace-id', workspaceAId)
      .send({
        platform: 'INSTAGRAM_REELS',
        periodLabel: 'Week 1',
        views: 12500,
        likes: 940,
      });
    expect(manAnalyt.status).toBe(201);

    const summary = await request(app)
      .get('/api/v1/analytics/summary')
      .set('Cookie', editorCookie)
      .set('x-workspace-id', workspaceAId);
    expect(summary.status).toBe(200);
    expect(summary.body.production.total_projects).toBe(2);
    expect(summary.body.social.totals.views).toBe(12500);
    expect(summary.body.social.records[0].source_type).toBe('MANUAL');
  });
});
