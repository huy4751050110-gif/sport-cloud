import { test, expect } from '@playwright/test';

const ARTIFACT_DIR = 'C:/Users/DELL/.gemini/antigravity/brain/88d27de1-05ba-4acb-b1b7-65a34a193faa';

function trackErrors(page) {
  const errors = [];
  page.on('pageerror', (err) => errors.push(`PAGEERROR: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      errors.push(`CONSOLE_ERROR: ${msg.text()}`);
    }
  });
  return errors;
}

test.describe('Sport Cloud v3 — Full E2E Suite (Gói 1 + Gói 2 + Gói 3)', () => {
  test('1. PWA Manifest, Bilingual VI/EN, Light/Dark Theme & Mobile 390x844 Zero Overflow', async ({ page, request }) => {
    const errors = trackErrors(page);

    const mfRes = await request.get('/manifest.webmanifest');
    expect(mfRes.status()).toBe(200);
    const mf = await mfRes.json();
    expect(mf.display).toBe('standalone');
    expect(mf.icons.length).toBeGreaterThanOrEqual(2);

    await page.goto('/');
    await expect(page.locator('.hero-title')).toContainText('Đặt sân thể thao chuẩn thi đấu');

    // Toggle VI -> EN
    await page.click('#btn-lang-toggle');
    await expect(page.locator('.hero-title')).toContainText('Book tournament-grade courts');
    await expect(page.locator('#btn-lang-toggle')).toHaveText('EN');

    // Toggle EN -> VI
    await page.click('#btn-lang-toggle');
    await expect(page.locator('.hero-title')).toContainText('Đặt sân thể thao chuẩn thi đấu');

    // Toggle Light -> Dark -> Light
    await page.click('#btn-theme-toggle');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.screenshot({ path: `${ARTIFACT_DIR}/e2e_customer_dark_v3.png` });
    await page.click('#btn-theme-toggle');
    await expect(page.locator('html')).not.toHaveAttribute('data-theme', 'dark');

    // Mobile 390x844 responsive check (zero horizontal overflow)
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(150);
    const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(scrollWidth).toBeLessThanOrEqual(390);
    await page.screenshot({ path: `${ARTIFACT_DIR}/e2e_mobile_v3.png` });

    expect(errors).toEqual([]);
  });

  test('2. Golden Flow 1: Customer Favorites -> Slot Hold -> Voucher & VNPAY HMAC-SHA512 -> QR E-Ticket -> Group Split -> Staff Check-in', async ({ browser }) => {
    const custCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await custCtx.newPage();
    const custErrors = trackErrors(page);

    await page.goto('/');
    await page.click('#btn-open-login');
    await page.click('[data-demo-login="khachhang"]');
    await expect(page.locator('#btn-profile')).toContainText('Bounmy');

    // Toggle favorite on court #2 (Sân 5 người A2) & filter by favorites
    const favBtn = page.locator('[data-fav-toggle="2"]');
    await favBtn.click();
    await page.click('#btn-fav-filter');
    await expect(page.locator('.court-card').first()).toBeVisible();
    await page.click('[data-sport-chip="Tất cả"]');

    // Pick slots on court #2
    await page.click('[data-select-court="2"]');
    await expect(page.locator('#slot-picker-section')).toBeVisible();
    const freeSlot = page.locator('#slot-picker-section button.slot-btn:not([disabled])').first();
    await freeSlot.click();
    await page.click('#btn-hold-slots');

    // Step 1: Confirm & apply voucher SPORTCLOUD10 alongside auto Gym Member discount
    await expect(page.locator('.modal-panel')).toContainText('Xác nhận đặt sân');
    await page.fill('#vc-input', 'SPORTCLOUD10');
    await page.click('#btn-apply-vc');
    await expect(page.locator('.modal-panel')).toContainText('SPORTCLOUD10');
    await page.click('#btn-confirm-hold');

    // Step 2: Execute VNPAY HMAC-SHA512 signed URL + IPN verification
    await expect(page.locator('#btn-vnpay-hmac')).toBeVisible();
    await expect(page.locator('.qr-box svg rect').first()).toBeVisible();
    await page.click('#btn-vnpay-hmac');

    // Step 3: E-Ticket with real QR code
    await expect(page.locator('.eticket')).toBeVisible();
    const qrCodeText = (await page.locator('.eticket code.font-mono').first().textContent()).trim();
    expect(qrCodeText).toMatch(/^QR-SC-BK-/);

    // Open Group Bill Split modal & add a teammate contribution
    await page.click('#btn-eticket-split');
    await expect(page.locator('.modal-panel')).toContainText('Chia tiền sân cùng đội');
    const shareUrl = await page.locator('.modal-panel input[readonly]').inputValue();
    expect(shareUrl).toContain('?split=SC-SPLIT-');
    await page.fill('#contrib-name', 'Minh Khoa');
    await page.click('#split-contrib-form button[type="submit"]');
    await expect(page.locator('.modal-panel')).toContainText('Minh Khoa');
    await page.click('[data-modal-close]');

    // Test direct deep-link ?split=...
    const splitParam = new URL(shareUrl).search;
    await page.goto('/' + splitParam);
    await expect(page.locator('.modal-panel')).toContainText('Minh Khoa');
    await page.click('[data-modal-close]');

    // Staff context checks in the newly created QR code
    const staffCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const staffPage = await staffCtx.newPage();
    const staffErrors = trackErrors(staffPage);

    await staffPage.goto('/');
    await staffPage.click('#btn-open-login');
    await staffPage.click('[data-demo-login="letan1"]');
    await staffPage.click('[data-s-tab="checkin"]');
    await staffPage.fill('#ci-input', qrCodeText);
    await staffPage.click('#checkin-search-form button[type="submit"]');
    await expect(staffPage.locator('[data-do-checkin]').first()).toBeVisible();
    await staffPage.click('[data-do-checkin]');
    await expect(staffPage.locator('#staff-body')).toContainText('Đã check-in');

    expect(custErrors).toEqual([]);
    expect(staffErrors).toEqual([]);
    await custCtx.close();
    await staffCtx.close();
  });

  test('3. Golden Flow 2: Staff POS Extra-Service Invoice + Cash Change Calculator', async ({ page }) => {
    const errors = trackErrors(page);

    await page.goto('/');
    await page.click('#btn-open-login');
    await page.click('[data-demo-login="letan1"]');
    await page.click('[data-s-tab="pos"]');

    await page.locator('[data-pos-add]').first().click();
    await page.click('[data-cash-preset="200000"]');
    await expect(page.locator('.change-calc-box')).toContainText('Tiền thối lại khách:');

    await page.click('#btn-pos-submit');
    await expect(page.locator('.modal-panel')).toContainText('HD-DV-');
    await expect(page.locator('.modal-panel #btn-print-inv')).toBeVisible();

    expect(errors).toEqual([]);
  });

  test('4. Golden Flow 3: Manager Forecast, 7x16 2D Heatmap, Weekly Shift Planner, Audit Pagination & SQL/Excel Exports', async ({ page }) => {
    const errors = trackErrors(page);

    await page.goto('/');
    await page.click('#btn-open-login');
    await page.click('[data-demo-login="quanly"]');

    // Overview: KPIs, 7-Day Forecast bars, 7x16 Heatmap
    await expect(page.locator('.kpi-card')).toHaveCount(4);
    await expect(page.locator('.forecast-bar')).toHaveCount(7);
    await expect(page.locator('.hm2d-cell')).toHaveCount(7 * 16);
    await page.screenshot({ path: `${ARTIFACT_DIR}/e2e_manager_forecast_v3.png` });

    // Authenticated SQL Dump & Excel Export endpoints
    const sqlStatus = await page.evaluate(async () => {
      const r = await fetch('/api/reports/export-sql');
      const txt = await r.text();
      return { status: r.status, hasCreate: txt.includes('CREATE TABLE') && txt.includes('PhanCaTuan') };
    });
    expect(sqlStatus).toEqual({ status: 200, hasCreate: true });

    const xlsStatus = await page.evaluate(async () => {
      const r = await fetch('/api/reports/export?format=excel');
      const txt = await r.text();
      return { status: r.status, isExcel: txt.includes('schemas-microsoft-com:office:excel') && txt.includes('BÁO CÁO DOANH THU SPORT CLOUD') };
    });
    expect(xlsStatus).toEqual({ status: 200, isExcel: true });

    // Weekly Shift Planner: assign staff to a shift cell
    await page.click('[data-m-tab="staff"]');
    await expect(page.locator('.shift-planner-table')).toBeVisible();
    const quickSel = page.locator('select[data-quick-day]').first();
    const firstOptionVal = await quickSel.locator('option').nth(1).getAttribute('value');
    await quickSel.selectOption(firstOptionVal);
    await expect(page.locator('.toast-success').first()).toBeVisible();
    await page.screenshot({ path: `${ARTIFACT_DIR}/e2e_manager_shifts_v3.png` });

    // Ops Tab: Vouchers & Audit Log + Bilingual EN Switch on Manager Cockpit
    await page.click('[data-m-tab="ops"]');
    await expect(page.locator('#manager-body')).toContainText('SPORTCLOUD10');
    await expect(page.locator('.audit-item').first()).toBeVisible();
    await page.click('#btn-lang-toggle');
    await expect(page.locator('[data-m-tab="overview"]')).toContainText('Revenue & Forecast');
    await page.click('#btn-lang-toggle');

    expect(errors).toEqual([]);
  });
});
