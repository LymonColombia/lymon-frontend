/**
 * Feature: Audit Log
 *
 * Gherkin Source: tests/features/audit/audit-log.feature
 *
 * Pre-condition : Manager is already authenticated (storageState injected by Playwright setup).
 * Post-condition: Read-only test — no cleanup required.
 */

import { test, expect } from '../../fixtures/api.fixture';
import { ManagerFlow } from '../../support/screenplay/manager-flow';

test.describe('Feature: Audit Log', () => {
  let manager: ManagerFlow;

  test.beforeEach(async ({ page }) => {
    manager = new ManagerFlow(page);
    // Session already loaded from storageState — land on dashboard.
    await page.goto('/admin/dashboard');
  });

  // ──────────────────────────────────────────────────────────────────────────
  // Scenario: Audit log list is visible and contains entries
  // Given  the manager is on the Dashboard
  // When   the manager navigates to Audit Log
  // Then   the Audit Log page is visible with at least one timestamped entry
  // ──────────────────────────────────────────────────────────────────────────
  test('Scenario: audit log list is visible and contains entries', async ({ page }) => {
    // When
    await manager.openAuditLogPage();

    // Then
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Registros de Auditoría');
    await expect(page.getByRole('searchbox', { name: 'Buscar en el registro' })).toBeVisible();
    // the log is grouped by day; each entry opens with the time it happened
    await expect(page.locator('.ev time').first()).toContainText(/\d{1,2}:\d{2}\s*[ap]\.\s*m\./i);
  });
});
