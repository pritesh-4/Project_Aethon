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
      await page.goto(`${FRONTEND_URL}/discover`, { waitUntil: 'domcontentloaded' });
      await page.getByRole('heading', { name: 'Synthetic Drifting Beacon' }).waitFor();
      await page.getByRole('button', { name: 'Use the synthetic sample' }).click();
      await page.getByText('Chosen', { exact: true }).waitFor();
      const id = new URL(page.url()).searchParams.get('id');
      await page.getByRole('button', { name: 'Start the search' }).click();

      await page.getByRole('heading', { name: /candidates? saved for review/ }).waitFor();
      await page.locator('canvas').first().waitFor();

      await page.goto(`${FRONTEND_URL}/observatory?id=${id}`, { waitUntil: 'domcontentloaded' });
      await page.getByRole('heading', { level: 1, name: 'SYNTH-BEACON-01' }).waitFor();
      assert.ok((await page.getByText('Synthetic', { exact: true }).count()) > 0);
      await page.locator('canvas').first().waitFor();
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

      const sample = page.getByRole('listitem').filter({ hasText: 'HIP 35136' });
      await sample.waitFor();
      assert.match(await sample.innerText(), /Green Bank Telescope/);
      await sample.getByRole('button', { name: 'Use the real sample' }).click();
      await sample.getByText('Chosen', { exact: true }).waitFor();
      const id = new URL(page.url()).searchParams.get('id');

      await page.goto(`${FRONTEND_URL}/observatory?id=${id}`, { waitUntil: 'domcontentloaded' });
      await page.getByRole('heading', { level: 1, name: /HIP ?35136/ }).waitFor();
      assert.match(await page.innerText('main'), /134\d\.\d+/, 'the band is on the page');
      assert.equal(await page.locator('main').getByText('Synthetic', { exact: true }).count(), 0);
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
      await page.getByRole('button', { name: 'Upload file' }).first().click();
      const dialog = page.getByRole('dialog', { name: 'Upload an observation' });
      await dialog.locator('input[type="file"]').setInputFiles({
        name: 'e2e_upload.fil',
        mimeType: 'application/octet-stream',
        buffer: filterbankFile('E2E-UPLOAD'),
      });
      const uploaded = page.waitForResponse(
        (r) => r.request().method() === 'POST' && r.url().endsWith('/api/observations')
      );
      await dialog.getByRole('button', { name: 'Upload file' }).click();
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
      const contents = page.getByRole('navigation', { name: 'Contents' });
      await contents.getByRole('button', { name: 'There only on target' }).click();
      await page.getByText('Only on target', { exact: true }).waitFor();
      await contents.getByRole('button', { name: 'Look-alikes elsewhere' }).click();
      await page.getByText('Also off target', { exact: true }).waitFor();
      assert.equal(await page.getByText('Simulated', { exact: true }).count(), 2);
      await contents.getByRole('button', { name: 'What AETHON does with this' }).click();
      await page.getByRole('main').getByRole('link', { name: 'ON/OFF test' }).click();
      await page.getByRole('heading', { name: 'ON/OFF test' }).waitFor();
      const compare = page.getByRole('button', { name: 'Compare pointings' });
      assert.equal(await compare.isDisabled(), true, 'nothing is chosen yet');
    } finally {
      await page.close();
    }
  });

  test('Journey J: simulated ON/OFF set -> guide through all five steps', async (t: TestContext) => {
    if (skipIfSetupFailed(t)) return;
    assert.ok(browser, 'Browser must be initialized');
    if (!browser) return;
    const page: Page = await browser.newPage();
    page.setDefaultTimeout(60000);
    try {
      await page.goto(`${FRONTEND_URL}/discover`, { waitUntil: 'domcontentloaded' });
      await page.getByRole('button', { name: 'Load the set and start the guide' }).click();
      const guide = page.getByRole('region', { name: 'Guide' });
      const next = guide.getByRole('link', { name: 'Next' });
      await guide.getByText('Guide, step 1 of 5').waitFor();
      assert.equal(await guide.getByText('Synthetic', { exact: true }).count(), 1);
      await next.click(); // appears when the three searches are done

      await guide.getByText('Guide, step 2 of 5').waitFor();
      await page.getByRole('button', { name: 'Compare pointings' }).click();
      await page.getByText('15 candidates compared').waitFor();
      assert.equal(await page.getByText('Also off target', { exact: true }).count(), 3);
      await next.click();

      await guide.getByText('Guide, step 3 of 5').waitFor();
      await page.getByText('agrees with it within the uncertainty').waitFor();
      await page.getByRole('button', { name: 'Search this file' }).click();
      await page.getByRole('button', { name: 'Search again' }).waitFor();
      assert.equal(await page.getByText('opposite', { exact: true }).count(), 0);
      await next.click();

      await guide.getByText('Guide, step 4 of 5').waitFor();
      await page.getByRole('button', { name: 'Search this file' }).click();
      await page.getByText('opposite', { exact: true }).waitFor();
      await page.getByText('same', { exact: true }).waitFor();
      await next.click();

      await guide.getByText('Guide, step 5 of 5').waitFor();
      await guide.getByText(/The score of signal C stays high, at \d+\.\d/).waitFor();
      await page.getByRole('heading', { name: 'Decision', exact: true }).waitFor();
      await page.reload();
      await guide.getByRole('link', { name: 'Finish' }).click();
      await guide.waitFor({ state: 'detached' });
    } finally {
      await page.close();
    }
  });

  test('Journey H: landing story -> footer -> open the app', async (t: TestContext) => {
    if (skipIfSetupFailed(t)) return;
    assert.ok(browser, 'Browser must be initialized');
    if (!browser) return;
    const page: Page = await browser.newPage();
    page.setDefaultTimeout(60000);
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    try {
      await page.goto(`${FRONTEND_URL}/`, { waitUntil: 'domcontentloaded' });
      await page.locator('.ink-story[data-picture="drawn"]').waitFor();
      await page.getByRole('heading', { level: 1, name: 'AETHON' }).waitFor();

      const lastScene = page.locator('.beat.dawn');
      assert.equal(await lastScene.isVisible(), false);
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await lastScene.getByRole('link', { name: 'Open the app' }).waitFor();
      assert.deepEqual(await lastScene.getByRole('link').allInnerTexts(), [
        'Open the app',
        'GitHub',
      ]);

      await page.getByRole('button', { name: 'Credits' }).click();
      await page.getByRole('dialog').getByRole('link', { name: 'Kanagawa' }).waitFor();
      await page.getByRole('button', { name: 'Close' }).click();

      await lastScene.getByRole('link', { name: 'Open the app' }).click();
      await page.waitForURL('**/overview');
      await page.locator('.ink-story').waitFor({ state: 'detached' });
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
        return { scroll: window.scrollY, frames };
      });
      assert.equal(left.scroll, 0, 'the app opens at the top of the page');
      assert.ok(left.frames < 10, `the landing page must stop drawing, saw ${left.frames} frames`);
      assert.deepEqual(errors, []);
    } finally {
      await page.close();
    }
  });

  test('Journey I: landing page without a canvas, reduced motion -> full text', async (t: TestContext) => {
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
      await page.locator('.ink-story[data-picture="missing"]').waitFor();
      await page.getByRole('heading', { level: 1, name: 'AETHON' }).waitFor();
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
    page.setDefaultTimeout(15000);
    try {
      const item = (id: string, isCompatible: boolean) => ({
        id,
        target: id,
        telescope: 'GBT',
        file_type: isCompatible ? 'filterbank' : 'baseband data',
        size_bytes: 1_000_000,
        url: `https://example.org/${id}`,
        is_compatible: isCompatible,
        compatibility_reason: isCompatible ? null : 'Baseband files cannot be read.',
        is_within_size_limit: true,
      });
      // The archive itself is not under test, and it is not always online
      const replies: Record<string, unknown> = {
        status: {
          status: 'online',
          available: true,
          configured: true,
          archive_url: 'https://example.org',
          max_import_bytes: 83886080,
        },
        telescopes: ['GBT'],
        'file-types': ['filterbank', 'baseband data'],
        query: {
          items: [item('GOOD-1', true), item('BAD-1', false)],
          total: 2,
          limit: 25,
          offset: 0,
          has_more: false,
          provider_status: 'online',
        },
      };
      await page.route(/\/api\/public-datasets/, (route) => {
        const name = new URL(route.request().url()).pathname.split('/').pop() ?? '';
        return route.fulfill({ json: replies[name] ?? replies.query });
      });
      await page.goto(`${FRONTEND_URL}/discover?from=archive`, { waitUntil: 'domcontentloaded' });
      await page.getByRole('heading', { name: 'GOOD-1' }).waitFor();
      const importButton = page.getByRole('button', { name: 'Import this file' });
      assert.equal(await importButton.isDisabled(), false);
      await page.getByRole('button', { name: 'BAD-1' }).click();
      await page.getByText('Baseband files cannot be read.').waitFor();
      assert.equal(await importButton.isDisabled(), true);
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
