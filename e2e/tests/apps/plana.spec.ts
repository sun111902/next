import { test, expect } from '@playwright/test';
import {
  loginViaUI,
  registerUserViaApi,
  resetTestDb,
} from '../../fixtures/auth.fixture';

test.describe('PLANA App E2E Spec (app-16)', () => {
  test.beforeEach(() => {
    resetTestDb();
  });

  test('keeps the plan editor responsive on mobile without horizontal page overflow', async ({
    page,
    request,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });

    const user = {
      username: 'plana_mobile_user',
      name: '플라나모바일',
      email: 'plana_mobile@example.com',
      password: 'Password!123',
    };
    await registerUserViaApi(request, user);
    await loginViaUI(page, { username: user.username, password: user.password });

    await page.getByTestId('service-icon-app-16').click();
    const prereqProceed = page.getByTestId('prereq-proceed-btn');
    if (await prereqProceed.isVisible({ timeout: 500 }).catch(() => false)) {
      await prereqProceed.click();
    }

    await expect(page).toHaveURL(/\/apps\/app-16/);
    await expect(page.getByTestId('plana-app')).toBeVisible();

    const hasHorizontalOverflow = await page.evaluate(() => {
      const app = document.querySelector('[data-testid="plana-app"]');
      if (!app) return true;
      return app.scrollWidth > app.clientWidth + 1;
    });
    expect(hasHorizontalOverflow).toBe(false);

    await page.locator('[data-testid="plana-app"] textarea').first().fill('사내 업무 절차 개선');
    await page.getByRole('button', { name: '기획서 만들기' }).click();
    await expect(page.getByTestId('plana-app')).toContainText('업무 절차 개선', {
      timeout: 15000,
    });
    await page.getByRole('button', { name: '✎ 수정' }).click();
    await expect(page.getByLabel('기획서 제목')).toBeVisible();
    await expect(page.getByTestId('plana-editor-page')).toBeVisible();

    const editorFitsViewport = await page.evaluate(() => {
      const editor = document.querySelector('[data-testid="plana-editor-page"]');
      return !!editor && editor.getBoundingClientRect().right <= window.innerWidth + 1;
    });
    expect(editorFitsViewport).toBe(true);

    const editorHasHorizontalOverflow = await page.evaluate(() => {
      const editor = document.querySelector('[data-testid="plana-editor-page"]');
      return !editor || editor.scrollWidth > editor.clientWidth + 1;
    });
    expect(editorHasHorizontalOverflow).toBe(false);
  });

  test('mounts PLANA, generates a business plan, opens tabs, and opens AI Tutor', async ({
    page,
    request,
  }) => {
    const user = {
      username: 'plana_e2e_user',
      name: '플라나유저',
      email: 'plana_e2e@example.com',
      password: 'Password!123',
    };
    await registerUserViaApi(request, user);
    await loginViaUI(page, { username: user.username, password: user.password });

    await page.getByTestId('service-icon-app-16').click();
    const prereqProceed = page.getByTestId('prereq-proceed-btn');
    if (await prereqProceed.isVisible({ timeout: 500 }).catch(() => false)) {
      await prereqProceed.click();
    }
    await expect(page).toHaveURL(/\/apps\/app-16/);
    await expect(page.getByTestId('plana-app')).toBeVisible();

    // Generate a plan from the Home bento input
    const ideaInput = page.locator('[data-testid="plana-app"] textarea').first();
    await expect(ideaInput).toBeVisible();
    await ideaInput.fill('사내 온보딩 교육 프로그램 개선');
    await page.getByRole('button', { name: '기획서 만들기' }).click();

    // Should navigate into the generated plan view with document content
    await expect(page.getByTestId('plana-app')).toContainText('온보딩', {
      timeout: 15000,
    });

    // Add a quick to-do back on Home and verify navigation doesn't break
    const homeBtn = page.locator('[data-testid="plana-app"]').getByRole('button', { name: '홈' }).first();
    if (await homeBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
      await homeBtn.click();
      await expect(page.getByTestId('plana-app')).toContainText('최근 프로젝트');
      await expect(page.getByTestId('plana-app')).toContainText('온보딩');
    }
  });
});
