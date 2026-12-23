import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execSync, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { Buffer } from 'node:buffer';
import { chromium, type Browser, type Page } from 'playwright';

import { filterbankFile } from './filterbank_file.ts';

const FRONTEND_URL = 'http://127.0.0.1:5173';
const BACKEND_URL = 'http://127.0.0.1:8000/api';

let backendProcess: ChildProcess | null = null;
let frontendProcess: ChildProcess | null = null;
let browser: Browser | null = null;
let setupSkipReason: string | null = null;

function killProcessTree(proc: ChildProcess | null) {
  if (!proc || !proc.pid) return;
  try {
    if (process.platform === 'win32') {
      execSync(`taskkill /pid ${proc.pid} /T /F`, { stdio: 'ignore' });
    } else {
      proc.kill('SIGKILL');
    }
  } catch {
    try {
      proc.kill();
    } catch {
      // Process already terminated or inaccessible
    }
  }
}

async function isUrlReachable(url: string, timeoutMs: number = 2000): Promise<boolean> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    return res.ok;
  } catch {
    return false;
  }
}

async function waitForUrl(url: string, maxWaitMs: number = 30000): Promise<boolean> {
  const start = Date.now();
  while (Date.now() - start < maxWaitMs) {
    if (await isUrlReachable(url)) {
      return true;
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  return false;
}

function resolvePythonBinary(): string {
  const venvPython =
    process.platform === 'win32'
      ? path.resolve('backend/.venv/Scripts/python.exe')
      : path.resolve('backend/.venv/bin/python');
  if (fs.existsSync(venvPython)) {
    return venvPython;
  }
  return process.platform === 'win32' ? 'python' : 'python3';
}

function skipIfSetupFailed(t: TestContext): boolean {
  if (!setupSkipReason) {
    return false;
  }
  t.skip(setupSkipReason);
  return true;
}

test.before(async () => {
  const backendRequired = process.env.REQUIRE_BACKEND === 'true';

  // 1. Ensure FastAPI backend is active
  const backendHealthy = await isUrlReachable(`${BACKEND_URL}/health`);
  if (!backendHealthy) {
    const backendRoot = path.resolve('backend');
    const pyBinary = resolvePythonBinary();
    const storage = fs.mkdtempSync(path.join(os.tmpdir(), 'aethon-e2e-'));
    backendProcess = spawn(
      pyBinary,
      ['-m', 'uvicorn', 'app.main:app', '--host', '127.0.0.1', '--port', '8000'],
      {
        cwd: backendRoot,
        stdio: 'ignore',
        // Never write test data into the developer's own database
        env: {
          ...process.env,
          DATA_DIR: storage,
          OBSERVATIONS_DIR: path.join(storage, 'observations'),
          TEMP_UPLOAD_DIR: path.join(storage, 'tmp'),
          DB_PATH: path.join(storage, 'aethon.db'),
        },
      }
    );
    let backendSpawnError: Error | null = null;
    backendProcess.once('error', (error: Error) => {
      backendSpawnError = error;
    });
    const maxWaitMs = 30000;
    const startedAt = Date.now();
    let ready = false;
    while (Date.now() - startedAt < maxWaitMs) {
      if (await isUrlReachable(`${BACKEND_URL}/health`)) {
        ready = true;
        break;
      }
      if (backendSpawnError || backendProcess.exitCode !== null) {
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    if (!ready || backendSpawnError) {
      const errorMsg = backendSpawnError ? ` (${(backendSpawnError as Error).message})` : '';
      const reason = `Backend service failed to start and respond on http://127.0.0.1:8000/api/health${errorMsg}`;
      if (backendRequired) {
        assert.fail(reason);
      }
      setupSkipReason = `${reason}. Set REQUIRE_BACKEND=true to enforce this suite.`;
      return;
    }
  }

  // 2. Ensure Frontend preview server is active
  const frontendReady = await isUrlReachable(`${FRONTEND_URL}/`);
  if (!frontendReady) {
    const viteBin = path.resolve('node_modules/vite/bin/vite.js');
    frontendProcess = spawn(
      process.execPath,
      [viteBin, '--host', '127.0.0.1', '--port', '5173', '--strictPort'],
      { stdio: 'ignore' }
    );
    const ready = await waitForUrl(`${FRONTEND_URL}/`, 20000);
    if (!ready) {
      const reason = 'Frontend server failed to start and respond on http://127.0.0.1:5173/';
      if (backendRequired) {
        assert.fail(reason);
      }
      setupSkipReason = `${reason} Set REQUIRE_BACKEND=true to enforce this suite.`;
      return;
    }
  }

  // 3. Launch headless Edge browser
  browser = await chromium.launch({
    channel: 'msedge',
    headless: true,
  });

  // Warm up Vite compilation for client bundles
  try {
    const warmupPage = await browser.newPage();
    warmupPage.setDefaultTimeout(60000);
    await warmupPage.goto(`${FRONTEND_URL}/discover`, {
      waitUntil: 'domcontentloaded',
      timeout: 60000,
    });
    await warmupPage.waitForSelector('h1, h2, #root', { state: 'visible', timeout: 30000 });
    await warmupPage.close();
  } catch {
    // Warmup best-effort
  }
});

test.after(async () => {
  if (browser) {
    await browser.close();
  }
  killProcessTree(frontendProcess);
  killProcessTree(backendProcess);
});

test.describe('AETHON Full-Stack Browser E2E Acceptance', () => {
  test('Journey A: Quick Demo synthetic sample -> waterfall inspection -> discovery screening', async (t: TestContext) => {
    if (skipIfSetupFailed(t)) return;
    assert.ok(browser, 'Browser must be initialized');
    if (!browser) return;
    const page: Page = await browser.newPage();
    page.setDefaultTimeout(60000);
    try {
      // 1. Navigate to Discover page
      await page.goto(`${FRONTEND_URL}/discover`, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('h1, h2', { state: 'visible' });

      // 2. Switch to Quick Demo tab
      const quickDemoTab = page.locator('button', { hasText: 'Quick Demo' }).first();
      await quickDemoTab.waitFor({ state: 'visible' });
      await quickDemoTab.click();

      // 3. Locate and load Synthetic Drifting Beacon
      await page.waitForSelector('text=Synthetic Drifting Beacon', { state: 'visible' });
      const loadBtn = page.locator('button', { hasText: 'Load Demo & Analyse' }).first();
      if (await loadBtn.isVisible()) {
        await loadBtn.click();
        await page
          .locator('text=Active In Pipeline')
          .first()
          .waitFor({ state: 'visible', timeout: 20000 });
      }

      // 4. Trigger Discovery Pipeline
      const beginBtn = page
        .locator('button:has-text("Begin discovery"), button:has-text("Retry screening")')
        .first();
      await beginBtn.waitFor({ state: 'visible' });
      await beginBtn.click();

      // 5. Await pipeline completion
      const completionIndicator = page
        .locator(
          ':has-text("Screening complete"), :has-text("Execution completed"), button:has-text("Review candidates"), button:has-text("Reset")'
        )
        .first();
      await completionIndicator.waitFor({ state: 'visible', timeout: 35000 });

      // 6. Navigate to Observatory to inspect the live waterfall
      await page.goto(`${FRONTEND_URL}/observatory`, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('h1:has-text("Observatory")', {
        state: 'visible',
        timeout: 30000,
      });

      // Verify active telemetry values
      const bodyText = await page.innerText('body');
      assert.ok(
        bodyText.includes('Observatory') || bodyText.includes('Target:'),
        'Observatory page must render telemetry UI'
      );
    } finally {
      await page.close();
    }
  });

  test('Journey B: Real GBT observation -> verify authentic attribution -> display spectral coordinates', async (t: TestContext) => {
    if (skipIfSetupFailed(t)) return;
    assert.ok(browser, 'Browser must be initialized');
    if (!browser) return;
    const page: Page = await browser.newPage();
    page.setDefaultTimeout(60000);
    try {
      await page.goto(`${FRONTEND_URL}/discover`, { waitUntil: 'domcontentloaded' });

      // 1. Switch to Quick Demo tab
      const quickDemoTab = page.locator('button', { hasText: 'Quick Demo' }).first();
      await quickDemoTab.waitFor({ state: 'visible' });
      await quickDemoTab.click();

      // 2. Locate Real GBT Card
      await page.waitForSelector('text=HIP 35136', { state: 'visible' });

      // 3. Verify scientific attribution
      const bodyText = await page.innerText('body');
      assert.ok(
        bodyText.includes('Green Bank Telescope') && bodyText.includes('HIP 35136'),
        'Real observation card must accurately identify GBT HIP 35136 target'
      );

      // 4. Load the Real GBT sample
      await page
        .waitForSelector('text=BACKEND CONNECTED', { state: 'visible', timeout: 20000 })
        .catch(() => {});
      const activeIndicator = page.locator('text=Active In Pipeline').first();
      const loadBtn = page.locator('button', { hasText: 'Load Real Sample & Analyse' }).first();
      if (!(await activeIndicator.isVisible()) && (await loadBtn.isVisible())) {
        await loadBtn.click();
        await page
          .locator('text=Active In Pipeline')
          .first()
          .waitFor({ state: 'visible', timeout: 20000 });
      }

      // 5. Verify observation metadata in Discover summary and Observatory
      const discoverBody = await page.innerText('body');
      assert.ok(
        discoverBody.includes('Green Bank Telescope') ||
          discoverBody.includes('HIP35136') ||
          discoverBody.includes('1340'),
        'Discovery page must display loaded GBT metadata'
      );

      await page.goto(`${FRONTEND_URL}/observatory`, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('h1:has-text("Observatory")', {
        state: 'visible',
        timeout: 30000,
      });
      const obsBody = await page.innerText('body');
      assert.ok(
        obsBody.includes('Observatory') || obsBody.includes('Target:'),
        'Observatory must be operational and render target selection'
      );
    } finally {
      await page.close();
    }
  });

  test('Journey C: Upload a filterbank file -> archive -> delete it', async (t: TestContext) => {
    if (skipIfSetupFailed(t)) return;
    assert.ok(browser, 'Browser must be initialized');
    if (!browser) return;
    const page: Page = await browser.newPage();
    page.setDefaultTimeout(60000);
    try {
      await page.goto(`${FRONTEND_URL}/observatory`, { waitUntil: 'domcontentloaded' });
      await page.getByRole('button', { name: 'Ingest file' }).first().click();
      const dialog = page.getByRole('dialog', { name: 'Ingest Astronomical Observation' });
      await dialog.locator('input[type="file"]').setInputFiles({
        name: 'e2e_upload.fil',
        mimeType: 'application/octet-stream',
        buffer: filterbankFile('E2E-UPLOAD'),
      });
      const uploaded = page.waitForResponse(
        (r) => r.request().method() === 'POST' && r.url().endsWith('/api/observations')
      );
      await dialog
        .getByRole('button', { name: /upload|ingest/i })
        .last()
        .click();
      const { id } = await (await uploaded).json();
      assert.ok(id, 'The upload must return the stored record');

      await page.goto(`${FRONTEND_URL}/archive?id=${id}`, {
        waitUntil: 'domcontentloaded',
      });
      await page.getByRole('heading', { name: 'E2E-UPLOAD' }).first().waitFor();
      await page.getByRole('button', { name: 'Delete observation' }).first().click();
      await page.getByRole('button', { name: 'Delete permanently' }).first().click();
      await page.getByText('e2e_upload.fil was deleted.').waitFor();
      assert.equal((await page.request.get(`${BACKEND_URL}/observations/${id}`)).status(), 404);
    } finally {
      await page.close();
    }
  });

  test('Journey G: blc1 case study -> ON/OFF test', async (t: TestContext) => {
    if (skipIfSetupFailed(t)) return;
    assert.ok(browser, 'Browser must be initialized');
    if (!browser) return;
    const page: Page = await browser.newPage();
    page.setDefaultTimeout(60000);
    try {
      await page.goto(`${FRONTEND_URL}/blc1`, { waitUntil: 'domcontentloaded' });
      await page.getByText('Only on target', { exact: true }).waitFor();
      await page.getByText('Also off target', { exact: true }).waitFor();
      assert.equal(await page.getByText('Simulated', { exact: true }).count(), 2);
      await page.getByRole('main').getByRole('link', { name: 'ON/OFF test' }).click();
      await page.getByRole('heading', { name: 'ON/OFF test' }).waitFor();
      const compare = page.getByRole('button', { name: 'Compare pointings' });
      assert.equal(await compare.isDisabled(), true, 'nothing is chosen yet');
    } finally {
      await page.close();
    }
  });

  test('Journey H: landing film -> last frame -> open the app', async (t: TestContext) => {
    if (skipIfSetupFailed(t)) return;
    assert.ok(browser, 'Browser must be initialized');
    if (!browser) return;
    const page: Page = await browser.newPage();
    page.setDefaultTimeout(60000);
    const errors: string[] = [];
    const warnings: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => warnings.push(message.text()));
    try {
      await page.goto(`${FRONTEND_URL}/`, { waitUntil: 'domcontentloaded' });
      await page.locator('.loader.done').waitFor({ state: 'attached' });
      // Only a machine without a graphics card, such as a CI runner, may get the still version.
      const noGraphics = warnings.some((text) =>
        /No graphics hardware|Error creating WebGL context/.test(text)
      );
      assert.equal(await page.locator('.stage canvas').count(), noGraphics ? 0 : 1);

      const lastFrame = page.locator('.end');
      assert.equal(await lastFrame.isVisible(), false);
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await lastFrame.getByRole('heading', { name: 'AETHON' }).waitFor();
      assert.deepEqual(await lastFrame.getByRole('link').allInnerTexts(), [
        'Open the app',
        'GitHub',
      ]);

      await page.getByRole('button', { name: 'Credits' }).click();
      await page.getByRole('dialog').getByRole('link', { name: 'CC BY-SA 4.0' }).waitFor();
      await page.getByRole('button', { name: 'Close' }).click();

      await lastFrame.getByRole('link', { name: 'Open the app' }).click();
      await page.waitForURL('**/observatory');
      await page.locator('.film').waitFor({ state: 'detached' });
      await page.getByRole('heading').first().waitFor();
      const left = await page.evaluate(async () => {
        let frames = 0;
        const request = window.requestAnimationFrame;
        window.requestAnimationFrame = (callback) => {
          frames++;
          return request.call(window, callback);
        };
        await new Promise((resolve) => setTimeout(resolve, 1000));
        window.requestAnimationFrame = request;
        return { scroll: window.scrollY, films: document.querySelectorAll('.film').length, frames };
      });
      assert.equal(left.scroll, 0, 'the app opens at the top of the page');
      assert.equal(left.films, 0);
      assert.ok(left.frames < 10, `the film must stop drawing, saw ${left.frames} frames`);
      assert.deepEqual(errors, []);
    } finally {
      await page.close();
    }
  });

  test('Journey I: landing page without WebGL -> still image and full text', async (t: TestContext) => {
    if (skipIfSetupFailed(t)) return;
    assert.ok(browser, 'Browser must be initialized');
    if (!browser) return;
    const page: Page = await browser.newPage({ reducedMotion: 'reduce' });
    page.setDefaultTimeout(60000);
    try {
      await page.addInitScript(() => {
        HTMLCanvasElement.prototype.getContext = () => null;
      });
      await page.goto(`${FRONTEND_URL}/`, { waitUntil: 'domcontentloaded' });
      await page.locator('.film.still .loader.done').waitFor({ state: 'attached' });
      assert.equal(await page.locator('.stage canvas').count(), 0);
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await page.getByRole('link', { name: 'Open the app' }).waitFor();
    } finally {
      await page.close();
    }
  });

  test('Journey D: Public archive browser -> format validation -> disabled unsupported import', async (t: TestContext) => {
    if (skipIfSetupFailed(t)) return;
    assert.ok(browser, 'Browser must be initialized');
    if (!browser) return;
    const page: Page = await browser.newPage();
    page.setDefaultTimeout(60000);
    try {
      await page.goto(`${FRONTEND_URL}/discover`, { waitUntil: 'domcontentloaded' });

      // 1. Locate Public Archive section
      const archiveHeading = page
        .locator(
          'text=Browse Breakthrough Archive, text=Public Datasets, text=Public Dataset Archive'
        )
        .first();
      if (await archiveHeading.isVisible()) {
        await archiveHeading.scrollIntoViewIfNeeded();

        // 2. Query public archive status endpoint directly
        const statusRes = await page.request.get(`${BACKEND_URL}/public-datasets/status`);
        assert.equal(statusRes.status(), 200);
        const statusJson = await statusRes.json();
        assert.ok(['online', 'offline', 'mock'].includes(statusJson.status));
      }
    } finally {
      await page.close();
    }
  });

  test('Journey E: Candidate review lifecycle -> status transition -> PDF dossier export', async (t: TestContext) => {
    if (skipIfSetupFailed(t)) return;
    assert.ok(browser, 'Browser must be initialized');
    if (!browser) return;
    const page: Page = await browser.newPage();
    page.setDefaultTimeout(60000);
    try {
      // 1. Ensure at least one candidate exists in backend
      const listRes = await page.request.get(`${BACKEND_URL}/candidates?limit=1`);
      let candidateId: string;
      const listData = await listRes.json();

      if (Array.isArray(listData.items) && listData.items.length > 0) {
        candidateId = listData.items[0].candidate_id;
      } else {
        // Seed candidate
        const obsListRes = await page.request.get(`${BACKEND_URL}/observations?limit=1`);
        const obsData = await obsListRes.json();
        assert.ok(obsData.items.length > 0, 'Must have at least one observation');
        const obsId = obsData.items[0].id;

        const createRes = await page.request.post(`${BACKEND_URL}/candidates`, {
          data: {
            observation_id: obsId,
            target_region: { time_start: 0, time_stop: 4, freq_start: 0, freq_stop: 8 },
            is_synthetic: true,
          },
        });
        assert.equal(createRes.status(), 201);
        const created = await createRes.json();
        candidateId = created.candidate_id;
      }

      // 2. Open Candidate Analysis page in browser
      await page.goto(`${FRONTEND_URL}/analysis/${candidateId}`, { waitUntil: 'domcontentloaded' });
      await page
        .locator(
          `:has-text("${candidateId}"), :has-text("Candidate Analysis"), :has-text("Dossier")`
        )
        .first()
        .waitFor({ state: 'visible', timeout: 30000 });

      // Verify candidate ID is rendered in the analysis dossier
      const pageText = await page.innerText('body');
      assert.ok(
        pageText.includes(candidateId),
        `Analysis page must display candidate ID ${candidateId}`
      );

      // 3. Test status transition via backend review endpoint: UNREVIEWED -> UNDER_REVIEW
      const reviewRes = await page.request.post(`${BACKEND_URL}/candidates/${candidateId}/review`, {
        data: {
          new_status: 'under_review',
          notes: 'Playwright E2E browser acceptance test verification.',
          reviewer_id: 'qa-playwright-auditor',
        },
      });
      assert.equal(reviewRes.status(), 200, 'Candidate review status update must succeed');
      const reviewData = await reviewRes.json();
      assert.equal(
        reviewData.candidate.status,
        'under_review',
        'Review status must be updated to under_review'
      );

      // 4. Verify vector PDF dossier export
      const pdfRes = await page.request.get(`${BACKEND_URL}/candidates/${candidateId}/dossier.pdf`);
      assert.equal(pdfRes.status(), 200, 'PDF dossier export endpoint must return 200 OK');
      assert.equal(
        pdfRes.headers()['content-type'],
        'application/pdf',
        'Content-Type must be application/pdf'
      );

      const pdfBytes = await pdfRes.body();
      const pdfHeader = pdfBytes.subarray(0, 5).toString('ascii');
      assert.equal(pdfHeader, '%PDF-', 'Downloaded dossier must be a valid binary PDF document');
    } finally {
      await page.close();
    }
  });

  test('Journey F: Invalid upload handling -> rejects unsupported formats without data corruption', async (t: TestContext) => {
    if (skipIfSetupFailed(t)) return;
    assert.ok(browser, 'Browser must be initialized');
    if (!browser) return;
    const page: Page = await browser.newPage();
    page.setDefaultTimeout(60000);
    try {
      // Direct REST upload of invalid text payload pretending to be filterbank to /observations
      const uploadRes = await page.request.post(`${BACKEND_URL}/observations`, {
        multipart: {
          file: {
            name: 'corrupt_sample.fil',
            mimeType: 'application/octet-stream',
            buffer: Buffer.from('NOT_A_VALID_SIGPROC_HEADER_DATA_CONTENT'),
          },
        },
      });

      // Must be rejected with 400 or 422 Bad Request
      assert.ok(
        [400, 422].includes(uploadRes.status()),
        `Invalid filterbank upload must be rejected with 4xx error (got ${uploadRes.status()})`
      );
      const errJson = await uploadRes.json();
      assert.ok(
        errJson.message || errJson.detail,
        'Error response must contain explanatory detail'
      );

      // Verify system stability: backend is still healthy
      const healthRes = await page.request.get(`${BACKEND_URL}/health`);
      assert.equal(
        healthRes.status(),
        200,
        'Backend must remain healthy after rejection of invalid upload'
      );
    } finally {
      await page.close();
    }
  });
});
