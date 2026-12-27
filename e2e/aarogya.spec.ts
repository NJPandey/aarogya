import { type BrowserContext, type Page } from '@playwright/test';
import { test, expect } from './static-demo-test';
import path from 'node:path';

test.describe.configure({ mode: 'serial' });

const SHOTS = process.env.E2E_SHOTS_DIR ?? path.resolve('docs/screenshots');
const STATIC_DEMO = process.env.E2E_STATIC_DEMO === '1';
const appUrl = (route: string) => (STATIC_DEMO ? `/#${route}` : route);

async function loginAs(page: Page, role: string): Promise<void> {
  await page.goto(appUrl('/login'), { waitUntil: 'domcontentloaded' });
  await page.getByTestId(`demo-role-${role}`).click();
  await page.waitForURL(
    (url) => (STATIC_DEMO ? !url.hash.startsWith('#/login') : !url.pathname.startsWith('/login')),
    { timeout: 25_000 },
  );
  await page.waitForLoadState('networkidle');
  await expect(page.locator('h1')).toBeVisible();
}

async function waitForSaved(page: Page): Promise<void> {
  await expect(page.locator('.save-status.is-saved').first()).toBeVisible({ timeout: 25_000 });
}

async function snap(page: Page, name: string, fullPage = true): Promise<void> {
  // Return to the top so sticky shell elements are captured where they belong.
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(220);
  await page.screenshot({ path: path.join(SHOTS, name), fullPage });
}

async function startConsult(page: Page, patientName: string): Promise<void> {
  await page.getByRole('button', { name: `Start consultation for ${patientName}` }).click();
  await page.waitForURL(/\/doctor\/consult\/.+/, { timeout: 25_000 });
  await expect(page.locator('.consult-section')).toHaveCount(4);
  await expect(page.locator('h1.consult-patient-name')).toContainText(patientName);
}

async function addDiagnosis(page: Page, query: string, code: string): Promise<void> {
  await page.getByLabel('Search diagnoses').fill(query);
  const option = page.getByRole('option', { name: new RegExp(code.replace('.', '\\.')) });
  await expect(option.first()).toBeVisible();
  await option.first().click();
}

async function reviewAndFinalize(page: Page): Promise<void> {
  await page.getByRole('button', { name: /Review & finalize/ }).first().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('heading', { name: /Review & finalize this visit/ })).toBeVisible();
  await expect(dialog.locator('.review-blockers')).toHaveCount(0);
  await dialog.getByRole('button', { name: /Finalize & hand off/ }).click();
  await expect(page.locator('.finalized-hero')).toBeVisible({ timeout: 25_000 });
  await expect(page.locator('.finalized-hero')).toContainText(/Visit finalized/);
}

test('unauthenticated staff are sent to sign in with every demo role visible', async ({ page }) => {
  await page.goto(appUrl('/doctor'), { waitUntil: 'domcontentloaded' });
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('heading', { name: 'Sign in to your clinic' })).toBeVisible();
  for (const role of ['doctor', 'assistant', 'receptionist', 'nurse', 'pharmacist', 'lab', 'admin', 'patient']) {
    await expect(page.getByTestId(`demo-role-${role}`)).toBeVisible();
  }
  await expect(page.locator('.login-hero')).toContainText('Every patient’s story');
  await expect(page.getByRole('link', { name: /Create an account/ })).toBeVisible();
});

test('doctor reviews Sunita’s story, completes the consultation, and prints the prescription', async ({
  page,
}) => {
  await loginAs(page, 'doctor');
  await expect(page.locator('h1')).toContainText('Dr. Ananya');
  await expect(page.locator('.queue-row')).toHaveCount(7);
  await snap(page, '20-doctor-today.png', true);

  await startConsult(page, 'Sunita Verma');
  await expect(page.locator('[aria-label="Reception intake vitals"]')).toContainText('Sugar 142 mg/dL');

  // Prior-visit context is visible in the rail — nothing is auto-copied.
  await expect(page.locator('.previous-card')).toContainText('Last visit');
  await expect(page.locator('.previous-card')).toContainText('Routine diabetes review');
  await expect(page.locator('.previous-card')).toContainText('Metformin');

  // Clicking "Add medicine" makes an empty row before anything is typed. That
  // must autosave instead of flashing “Couldn't save” at the doctor.
  await page.getByRole('button', { name: /Add medicine/ }).click();
  await expect(page.locator('.medicine-editor')).toHaveCount(1);
  await expect(page.locator('.save-status.is-saving').first()).toBeVisible();
  await expect(page.locator('.save-status.is-saved').first()).toBeVisible({ timeout: 25_000 });
  await expect(page.locator('.save-status.is-error')).toHaveCount(0);
  await page.getByRole('button', { name: 'Remove medicine 1' }).click();
  await expect(page.locator('.medicine-editor')).toHaveCount(0);

  await page.getByLabel('Chief complaint').fill('Increased thirst and fatigue for 2 weeks');
  await page.getByLabel('Duration').fill('2 weeks');
  const severity = page.getByLabel('Pain or symptom severity from 0 to 10');
  await severity.focus();
  for (let i = 0; i < 5; i += 1) await severity.press('ArrowRight');
  await expect(page.locator('.severity-value')).toContainText('5');

  await page.getByLabel('Temperature in °C').fill('36.9');
  await page.getByLabel('BP systolic in mmHg').fill('130');
  // Half-entered BP is a mid-typing draft state; it must save silently.
  await expect(page.locator('.save-status.is-saving').first()).toBeVisible();
  await expect(page.locator('.save-status.is-saved').first()).toBeVisible({ timeout: 25_000 });
  await expect(page.locator('.save-status.is-error')).toHaveCount(0);
  await page.getByLabel('BP diastolic in mmHg').fill('84');
  await page.getByLabel('Pulse in /min').fill('78');
  await page.getByLabel('Resp. rate in /min').fill('16');
  await page.getByLabel('SpO₂ in %').fill('98');
  await page.getByLabel('Weight in kg').fill('72');
  await page.getByLabel('Height in cm').fill('165');
  await expect(page.locator('.bmi-pill')).toContainText('26.4');
  await page.getByLabel('History notes').fill('Reports irregular meal timings; no hypoglycaemic episodes.');
  await page.getByLabel('Examination notes').fill('Alert, afebrile. No pedal edema.');
  await page.getByLabel('Clinical notes / reasoning').fill('Suboptimal glycaemic control; reinforce adherence and review labs.');

  await addDiagnosis(page, 'E11.9', 'E11.9');
  await addDiagnosis(page, 'I10', 'I10');
  await expect(page.locator('.diagnosis-row')).toHaveCount(2);
  await expect(page.locator('.diagnosis-row').nth(1)).toContainText('Secondary');

  // Investigations: quick-pick HbA1c (lab loop continues in the next role).
  const labsSection = page.locator('.subsection').nth(0);
  await labsSection.locator('.quick-picks').getByRole('button', { name: /HbA1c/ }).click();
  await expect(labsSection.locator('.order-row')).toHaveCount(1);

  // Medicines: quick pick then adjust duration and quantity.
  const medsSection = page.locator('.subsection').nth(1);
  await medsSection.locator('.quick-picks').getByRole('button', { name: /Metformin 500 mg/ }).click();
  await expect(medsSection.locator('.medicine-editor')).toHaveCount(1);
  await page.getByLabel('Medicine 1 duration in days').fill('14');
  await page.getByLabel('Medicine 1 quantity').fill('28');

  // Lifestyle and follow-up.
  await page.getByRole('button', { name: /Return sooner if symptoms worsen/ }).click();
  await page.getByRole('button', { name: /Walk 30 minutes daily, 5 days a week/ }).click();
  await page.getByRole('button', { name: /Low-salt, low-sugar home-cooked meals/ }).click();
  await page.getByRole('button', { name: '2 weeks', exact: true }).click();
  await expect(page.locator('.plan-list li')).toHaveCount(3);
  await expect(page.getByLabel('Follow-up date')).not.toHaveValue('');

  await waitForSaved(page);
  await snap(page, '21-consult-filled.png', true);

  // Draft survives a real browser refresh.
  await page.reload({ waitUntil: 'networkidle' });
  await expect(page.locator('.consult-section')).toHaveCount(4);
  await expect(page.getByLabel('Chief complaint')).toHaveValue('Increased thirst and fatigue for 2 weeks');
  await expect(page.locator('.diagnosis-row')).toHaveCount(2);
  await expect(page.locator('.medicine-editor')).toHaveCount(1);
  await expect(page.getByLabel('Medicine 1 quantity')).toHaveValue('28');
  await expect(page.locator('.plan-list li')).toHaveCount(3);

  // A half-entered BP pair cannot be finalized: the review modal explains it
  // and disables the final action instead of sending a doomed request.
  await page.getByLabel('BP diastolic in mmHg').fill('');
  await expect(page.locator('.save-status.is-saved').first()).toBeVisible({ timeout: 25_000 });
  await page.getByRole('button', { name: /Review & finalize/ }).first().click();
  const blockedDialog = page.getByRole('dialog');
  await expect(blockedDialog).toBeVisible();
  await expect(blockedDialog.locator('.review-blockers')).toContainText(
    'Enter both systolic and diastolic blood pressure.',
  );
  await expect(blockedDialog.getByRole('button', { name: /Finalize & hand off/ })).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(blockedDialog).toBeHidden();
  await page.getByLabel('BP diastolic in mmHg').fill('84');
  await expect(page.locator('.save-status.is-saved').first()).toBeVisible({ timeout: 25_000 });

  // Review, finalize, hand off.
  await page.getByRole('button', { name: /Review & finalize/ }).first().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('.prescription-sheet')).toContainText('Metformin');
  await expect(dialog.locator('.prescription-sheet')).toContainText('HbA1c');
  await expect(dialog.locator('.prescription-sheet')).toContainText('Type 2 diabetes mellitus without complications');
  await expect(dialog.locator('.review-blockers')).toHaveCount(0);
  await snap(page, '22-review-modal.png', false);
  await dialog.getByRole('button', { name: /Finalize & hand off/ }).click();
  await expect(page.locator('.finalized-hero')).toBeVisible({ timeout: 25_000 });
  await expect(page.locator('.finalized-hero')).toContainText(/Visit finalized/);
  await snap(page, '23-visit-finalized.png', true);

  // Print-ready prescription page.
  await page.getByRole('link', { name: /Print prescription/ }).click();
  await page.waitForURL(/\/prescriptions\/.+/, { timeout: 25_000 });
  await expect(page.locator('.prescription-sheet')).toBeVisible({ timeout: 15_000 });
  const sheet = page.locator('.prescription-sheet');
  await expect(sheet).toContainText('Sunita Verma');
  await expect(sheet).toContainText('Dr. Ananya Sharma');
  await expect(sheet).toContainText('Metformin');
  await expect(sheet).toContainText('HbA1c');
  await expect(sheet).toContainText('Return sooner if symptoms worsen.');
  await expect(sheet).toContainText('Allergies:');
  await snap(page, '24-prescription-view.png', true);
});

test('doctor finalizes the day-care plan for Devendra so nursing can act on it', async ({ page }) => {
  await loginAs(page, 'doctor');
  await startConsult(page, 'Devendra Singh');

  await page.getByLabel('Chief complaint').fill('Routine diabetic foot dressing');
  await page.getByLabel('Duration').fill('1 day');
  await addDiagnosis(page, 'E11.5', 'E11.5');
  const medsSection = page.locator('.subsection').nth(1);
  await medsSection.locator('.quick-picks').getByRole('button', { name: /Paracetamol 650 mg/ }).click();
  await page.getByRole('button', { name: /Return sooner if symptoms worsen/ }).click();
  await page.getByRole('button', { name: '1 week', exact: true }).click();
  await waitForSaved(page);
  await reviewAndFinalize(page);
  await page.getByRole('link', { name: /Back to Today/ }).click();
  await page.waitForURL(/\/doctor$/);
  await expect(page.locator('.queue-row').filter({ hasText: 'Devendra Singh' })).toContainText(
    'Completed',
  );
});

test('lab collects the sample, processes it, releases the result, and the doctor gets notified', async ({
  page,
}) => {
  await loginAs(page, 'lab');
  await expect(page.locator('h1')).toContainText('Samples in');

  await page.getByRole('button', { name: 'Collect sample for HbA1c — Sunita Verma' }).click();
  await expect(page.getByText(/Sample collected · HbA1c for Sunita Verma/)).toBeVisible();
  const processButton = page.getByRole('button', {
    name: 'Start processing HbA1c — Sunita Verma',
  });
  await expect(processButton).toBeVisible({ timeout: 15_000 });
  await processButton.click();
  await expect(page.getByText(/Processing started · HbA1c/)).toBeVisible();

  const enterResult = page.getByRole('button', {
    name: 'Enter result for HbA1c — Sunita Verma',
  });
  await expect(enterResult).toBeVisible({ timeout: 15_000 });
  await enterResult.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Sunita Verma' })).toBeVisible();
  await dialog.getByLabel(/Result value/).fill('7.8');
  await dialog.getByLabel(/^Unit/).fill('%');
  await dialog.getByLabel(/^Reference range/).fill('4.0–5.6');
  await dialog.getByLabel('Result flag').selectOption('high');
  await dialog.getByLabel(/Result notes/).fill('Above target; review therapy and adherence.');
  await dialog.getByRole('button', { name: /Release result/ }).click();
  await expect(dialog).toBeHidden({ timeout: 15_000 });
  await expect(page.getByText(/Result released · HbA1c for Sunita Verma/)).toBeVisible();
  await expect(
    page.locator('.lab-order').filter({ hasText: 'Sunita Verma' }).filter({ hasText: 'HbA1c' }).filter({ hasText: '7.8' }),
  ).toBeVisible();
  await snap(page, '25-lab-result.png', true);

  // A fresh doctor session receives the deep-linked notification. The static
  // demo's localStorage is per browser context, so switch roles in this same
  // context/DB instead of opening a disconnected second context.
  let doctorPage: Page = page;
  let doctorContext: BrowserContext | null = null;
  if (STATIC_DEMO) {
    await page.evaluate(() => localStorage.removeItem('aarogya-pages-demo-session-v1'));
    // Hash navigation alone does not remount AuthProvider; reload so the
    // signed-out localStorage state is read before switching roles.
    await page.reload({ waitUntil: 'domcontentloaded' });
    await loginAs(page, 'doctor');
  } else {
    doctorContext = await page.context().browser()!.newContext({
      baseURL: 'http://127.0.0.1:3100',
      viewport: { width: 1440, height: 1000 },
    });
    doctorPage = await doctorContext.newPage();
    await loginAs(doctorPage, 'doctor');
  }
  await doctorPage.getByRole('button', { name: /Notifications, \d+ unread/ }).click();
  const panel = doctorPage.locator('.notif-panel');
  await expect(panel).toBeVisible();
  const ready = panel.getByRole('button', { name: /Lab result ready · Sunita Verma/ }).first();
  await expect(ready).toBeVisible();
  await expect(ready).toContainText('HbA1c');
  await ready.click();
  await doctorPage.waitForURL(/\/patients\/pat-01\?tab=labs/, { timeout: 20_000 });
  await expect(doctorPage.locator('.tab.is-active')).toContainText('Labs');
  await expect(
    doctorPage.locator('.lab-record').filter({ hasText: 'HbA1c' }).filter({ hasText: '7.8' }),
  ).toBeVisible();
  await snap(doctorPage, '26-patient-labs.png', true);
  if (doctorContext) await doctorContext.close();
});

test('pharmacist dispenses Sunita’s prescription and stock moves with it', async ({ page }) => {
  await loginAs(page, 'pharmacist');
  await expect(page.locator('h1')).toContainText('Prescriptions');
  await page.getByRole('button', { name: 'Open prescription for Sunita Verma' }).click();
  const drawer = page.getByRole('dialog');
  await expect(drawer).toBeVisible();
  await expect(drawer.locator('.pharmacy-detail')).toContainText('Metformin 500 mg');
  await expect(drawer.locator('.pharmacy-detail')).toContainText('Type 2 diabetes mellitus');
  await snap(page, '27-pharmacy-detail.png', false);
  await drawer.getByRole('button', { name: /Dispense 1 medicine/ }).click();
  await expect(page.getByText(/Medicines dispensed for Sunita Verma/)).toBeVisible();
  await expect(drawer).toBeHidden({ timeout: 15_000 });
  await expect(page.getByRole('button', { name: 'Open prescription for Sunita Verma' })).toHaveCount(0);

  // Inventory was deducted by the 28 units dispensed.
  await page.goto(appUrl('/pharmacy/inventory'), { waitUntil: 'networkidle' });
  await page.getByRole('textbox', { name: 'Search inventory' }).fill('Metformin');
  const metformin = page.locator('.inventory-row').filter({ hasText: 'Metformin' });
  await expect(metformin).toContainText('212');
  await expect(metformin).toContainText('tablets on shelf');

  // Restocking the low-stock medicine from the UI.
  await page.getByRole('textbox', { name: 'Search inventory' }).fill('Azithromycin');
  const azithro = page.locator('.inventory-row').filter({ hasText: 'Azithromycin' });
  await expect(azithro).toContainText('Low');
  await azithro.getByRole('button', { name: 'Restock Azithromycin' }).click();
  const restockDialog = page.getByRole('dialog');
  await expect(restockDialog.getByLabel('Quantity to add')).toBeVisible();
  await restockDialog.getByLabel('Quantity to add').fill('10');
  await restockDialog.getByRole('button', { name: /Add stock/ }).click();
  await expect(page.getByText(/Azithromycin restocked/)).toBeVisible();
  await expect(azithro).toContainText('16');
  await expect(azithro).not.toContainText('Low');
});

test('nurse reads the doctor’s plan, records observations, starts and completes day care', async ({
  page,
}) => {
  await loginAs(page, 'nurse');
  await expect(page.locator('h1')).toContainText('Day care');
  const detail = page.locator('.floor-detail');
  await expect(detail).toContainText('Devendra Singh');
  await expect(detail).toContainText('E11.5');
  await expect(detail).toContainText('Paracetamol');
  await expect(detail).toContainText('Return sooner if symptoms worsen.');

  await page.getByLabel('BP systolic in mmHg').fill('138');
  await page.getByLabel('BP diastolic in mmHg').fill('86');
  await page.getByLabel('Pulse in beats per minute').fill('78');
  await page.getByLabel('Temperature in Celsius').fill('36.8');
  await page.getByLabel('SpO2 in percent').fill('98');
  await page.getByLabel('Weight in kilograms').fill('72');
  await page.getByLabel('Observation notes').fill('Dressing changed; foot looks clean. No dizziness.');
  await page.getByRole('button', { name: /Save observations/ }).click();
  await expect(page.getByText('Observations saved')).toBeVisible();

  await page.getByRole('button', { name: /Start care/ }).click();
  await expect(page.getByText('Care started — observations saved')).toBeVisible();
  const complete = page.getByRole('button', { name: /Complete care/ });
  await expect(complete).toBeVisible({ timeout: 15_000 });
  await complete.click();
  await expect(page.getByText('Day-care session completed')).toBeVisible();
  await expect(detail).toContainText('Care complete');
  await expect(page.getByLabel('BP systolic in mmHg')).toBeDisabled();
  await expect(page.getByLabel('Observation notes')).toBeDisabled();
  await snap(page, '28-nurse-complete.png', true);
});

test('reception checks in, registers a new patient, books & checks in a slot, and cannot see clinical notes', async ({
  page,
}) => {
  await loginAs(page, 'receptionist');
  await expect(page.locator('h1')).toContainText('Front desk');

  const rameshRow = page.locator('.board-row').filter({ hasText: 'Ramesh Tiwari' });
  await expect(rameshRow).toContainText('Booked');
  await rameshRow.getByRole('button', { name: 'Check in Ramesh Tiwari' }).click();
  await expect(page.getByText(/Ramesh Tiwari checked in/)).toBeVisible();
  await expect(rameshRow).toContainText('Waiting');

  await rameshRow.getByRole('button', { name: 'Cancel appointment for Ramesh Tiwari' }).click();
  const cancelDialog = page.getByRole('dialog');
  await expect(cancelDialog.getByRole('heading', { name: 'Cancel this appointment?' })).toBeVisible();
  await cancelDialog.getByRole('button', { name: 'Cancel appointment' }).click();
  await expect(page.getByText(/Appointment for Ramesh Tiwari cancelled/)).toBeVisible();
  await expect(cancelDialog).toBeHidden({ timeout: 10_000 });
  await expect(rameshRow).toContainText('Cancelled');

  await page.getByRole('button', { name: 'Register patient' }).first().click();
  const registerDialog = page.getByRole('dialog');
  await expect(registerDialog.getByRole('heading', { name: 'Register a new patient' })).toBeVisible();
  await registerDialog.getByLabel('Full name').fill('Asha E2E');
  await registerDialog.getByLabel('Mobile number').fill('9812345678');
  await registerDialog.getByLabel('Date of birth').fill('1992-04-10');
  await registerDialog.getByLabel('Sex').selectOption('female');
  await registerDialog.getByLabel(/Blood group/).selectOption('O+');
  await registerDialog.getByRole('button', { name: 'Register patient' }).click();

  const bookingDialog = page.getByRole('dialog');
  await expect(bookingDialog.getByRole('heading', { name: 'Book an appointment' })).toBeVisible();
  await expect(bookingDialog.locator('.picked-patient')).toContainText('Asha E2E');
  await bookingDialog.getByLabel('Doctor').selectOption({ index: 1 });
  const slotButton = bookingDialog.getByRole('button', { name: '3:00 pm', exact: true });
  await expect(slotButton).toBeEnabled({ timeout: 15_000 });
  await slotButton.click();
  await expect(bookingDialog.getByRole('switch', { name: 'Check patient in immediately' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await bookingDialog.getByLabel(/Reason for visit/).fill('Fever and sore throat');
  await bookingDialog.getByRole('button', { name: /Confirm booking/ }).click();
  await expect(page.getByText(/Appointment booked · Token 08/)).toBeVisible();
  const ashaRow = page.locator('.board-row').filter({ hasText: 'Asha E2E' });
  await expect(ashaRow).toBeVisible({ timeout: 15_000 });
  await expect(ashaRow).toContainText('Waiting');
  await expect(ashaRow).toContainText('Token 08');

  // Initial check-up vitals: reception records them instantly and the board
  // reflects them without a refresh. They are visible to the doctor next.
  await ashaRow.getByRole('button', { name: 'Record vitals for Asha E2E' }).click();
  const vitalsDialog = page.getByRole('dialog');
  await expect(vitalsDialog.getByRole('heading', { name: 'Asha E2E' })).toBeVisible();
  await vitalsDialog.getByLabel('Weight in kg').fill('54');
  await vitalsDialog.getByLabel('Height in cm').fill('158');
  await vitalsDialog.getByLabel('BP systolic in mmHg').fill('118');
  await vitalsDialog.getByLabel('BP diastolic in mmHg').fill('76');
  await vitalsDialog.getByLabel('Pulse in /min').fill('82');
  await vitalsDialog.getByLabel('Temperature in °C').fill('36.9');
  await vitalsDialog.getByLabel('SpO₂ in %').fill('99');
  await vitalsDialog.getByLabel('Blood sugar in mg/dL').fill('104');
  await vitalsDialog.getByLabel(/^Notes/).fill('Sore throat; no breathlessness.');
  await vitalsDialog.getByRole('button', { name: 'Save vitals' }).click();
  await expect(page.getByText(/Vitals saved for Asha E2E — doctor notified/)).toBeVisible();
  await expect(vitalsDialog).toBeHidden({ timeout: 15_000 });
  await expect(ashaRow).toContainText('BP 118/76');
  await expect(ashaRow).toContainText('Sugar 104 mg/dL');

  await snap(page, '29-reception-new-booking.png', true);

  // Front desk sees demographics + appointments only.
  await page.goto(appUrl('/patients'), { waitUntil: 'networkidle' });
  await page.getByLabel('Search patients by name, phone or patient code').fill('Sunita Verma');
  await page.getByRole('link', { name: 'Open Sunita Verma' }).click();
  await expect(page.locator('.profile-name')).toHaveText('Sunita Verma');
  await expect(page.locator('.privacy-note')).toContainText('Clinical notes are restricted to the treating team');
  await expect(page.locator('.tabs')).toHaveCount(0);
  const bodyText = await page.locator('body').innerText();
  expect(bodyText).not.toContain('Metformin');
  expect(bodyText).not.toContain('E11.9');
});

test('admin has full access, creates a doctor account, pauses and restores access, and reads the audit trail', async ({
  page,
}) => {
  await loginAs(page, 'admin');
  await expect(page.locator('h1')).toContainText('Kabir');
  await expect(page.locator('.membership-card')).toContainText('Clinic Pro');
  await expect(page.locator('.membership-card')).toContainText('₹5,999');
  await expect(page.locator('.chart-col')).toHaveCount(7);
  const adminText = await page.locator('body').innerText();
  expect(adminText).not.toContain('Metformin');
  expect(adminText).not.toContain('E11.9');

  await page.getByRole('link', { name: 'Team & access', exact: true }).first().click();
  await page.waitForURL(/\/team$/);
  await expect(page.getByRole('heading', { name: /The right access/ })).toBeVisible();
  await page.getByRole('button', { name: 'Add person' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Add a person to the team' })).toBeVisible();
  await dialog.getByLabel('Full name').fill('Dr. Nisha E2E');
  await dialog.getByLabel('Work email').fill('nisha.e2e@aarogya.health');
  await dialog.getByLabel('Role').selectOption('doctor');
  await dialog.getByLabel(/Title/).fill('Duty Medical Officer');
  await dialog.getByLabel('Temporary password').fill('StrongPass@1');
  await dialog.getByRole('button', { name: /Create account/ }).click();
  await expect(page.getByText(/Dr. Nisha E2E added as Doctor/)).toBeVisible();
  await expect(dialog).toBeHidden({ timeout: 15_000 });

  const row = page.locator('.team-row').filter({ hasText: 'Dr. Nisha E2E' });
  await expect(row).toBeVisible();
  const accessSwitch = row.getByRole('switch');
  await expect(accessSwitch).toHaveAttribute('aria-checked', 'true');
  await accessSwitch.click();
  await expect(page.getByText(/Dr. Nisha E2E’s access is paused/)).toBeVisible();
  await expect(accessSwitch).toHaveAttribute('aria-checked', 'false');
  await accessSwitch.click();
  await expect(page.getByText(/Dr. Nisha E2E can sign in again/)).toBeVisible();
  await expect(accessSwitch).toHaveAttribute('aria-checked', 'true');
  await snap(page, '30-admin-team.png', true);

  await page.getByRole('link', { name: 'Audit trail', exact: true }).first().click();
  await page.waitForURL(/\/admin\/audit$/);
  await page.getByLabel('Search audit trail').fill('Nisha');
  await expect(page.locator('.audit-card')).toContainText('Staff member added');
  await expect(page.locator('.audit-card')).toContainText('Staff access paused');
  await expect(page.locator('.audit-card')).toContainText('Staff access restored');
  await snap(page, '31-admin-audit.png', true);

  // Admin is now the super-user: full access includes clinical surfaces.
  await page.goto(appUrl('/patients'), { waitUntil: 'networkidle' });
  await expect(page.getByRole('heading', { name: /This desk isn.t part of your workspace/ })).toHaveCount(0);
  await page.getByLabel('Search patients by name, phone or patient code').fill('Sunita Verma');
  await page.getByRole('link', { name: 'Open Sunita Verma' }).click();
  await expect(page.locator('.profile-name')).toHaveText('Sunita Verma');
  await expect(page.locator('.tabs')).toHaveCount(1);
  await expect(page.locator('body')).toContainText('Type 2 diabetes mellitus');
});

test('command palette searches patients, dark theme persists, and the mobile shell stays inside the screen', async ({
  page,
}) => {
  await loginAs(page, 'doctor');
  await page.keyboard.press('Control+K');
  const command = page.getByRole('dialog', { name: 'Search and jump' });
  await expect(command).toBeVisible();
  await command.getByRole('combobox').fill('zzzz-no-such-patient');
  await page.keyboard.press('Escape');
  await expect(command).toBeHidden();
  await page.keyboard.press('Control+K');
  await expect(command).toBeVisible();
  await expect(command.getByRole('combobox')).toHaveValue('');
  await command.getByRole('combobox').fill('Sunita');
  const option = command.getByRole('option', { name: /Sunita Verma/ });
  await expect(option).toBeVisible({ timeout: 10_000 });
  await option.click();
  await page.waitForURL(/\/patients\/pat-01/, { timeout: 15_000 });
  await expect(page.locator('.profile-name')).toHaveText('Sunita Verma');

  await page.goto(appUrl('/doctor'), { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Switch to dark theme' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.reload({ waitUntil: 'networkidle' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await snap(page, '32-doctor-dark.png', true);
  await page.getByRole('button', { name: 'Switch to light theme' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');

  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload({ waitUntil: 'networkidle' });
  await expect(page.locator('h1')).toContainText('Good');
  let overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, 'doctor mobile horizontal overflow').toBeLessThanOrEqual(1);
  await snap(page, '33-doctor-mobile.png', true);
  await page.getByRole('button', { name: 'Open navigation' }).click();
  await expect(page.locator('.sidebar.is-open')).toBeVisible();
  await page.locator('.nav-item').filter({ hasText: 'Patients' }).click();
  await page.waitForURL(/\/patients$/, { timeout: 15_000 });
  await expect(page.locator('.sidebar.is-open')).toHaveCount(0, { timeout: 5_000 });
  await expect(page.getByLabel('Search patients by name, phone or patient code')).toBeVisible();
  overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, 'patients mobile horizontal overflow').toBeLessThanOrEqual(1);
  await snap(page, '34-patients-mobile.png', true);
});


test('assistant creates a custom role and delegates an account strictly below their level', async ({ page }) => {
  await loginAs(page, 'assistant');
  await expect(page.locator('h1')).toContainText('The right access');
  await page.getByRole('button', { name: 'Custom role', exact: true }).click();
  const roleDialog = page.getByRole('dialog');
  await expect(roleDialog.getByRole('heading', { name: 'Create a custom role' })).toBeVisible();
  await roleDialog.getByLabel('Role name').fill('E2E Sample Collector');
  await roleDialog.getByLabel(/What is this role for/).fill('Collects samples and releases basic lab reports.');
  await roleDialog.getByLabel('Seniority level').fill('30');
  await roleDialog.getByRole('checkbox', { name: /View patients/ }).check();
  await roleDialog.getByRole('checkbox', { name: /View lab worklist/ }).check();
  await roleDialog.getByRole('checkbox', { name: /Collect, process and release lab results/ }).check();
  await roleDialog.getByRole('button', { name: 'Create role' }).click();
  await expect(page.getByText(/E2E Sample Collector saved · level 30/)).toBeVisible();
  await expect(roleDialog).toBeHidden({ timeout: 15_000 });

  await page.getByRole('tab', { name: /Roles & capabilities/ }).click();
  await expect(page.locator('body')).toContainText('E2E Sample Collector');
  await expect(page.locator('body')).toContainText('Custom');
  await page.getByRole('tab', { name: /^Team/ }).click();

  await page.getByRole('button', { name: 'Add person' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Add a person to the team' })).toBeVisible();
  await dialog.getByLabel('Full name').fill('Rekha E2E');
  await dialog.getByLabel('Work email').fill('rekha.e2e@aarogya.health');
  await dialog.getByLabel('Role').selectOption({ label: 'E2E Sample Collector · level 30' });
  await dialog.getByLabel('Temporary password').fill('StrongPass@1');
  await dialog.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByText(/Rekha E2E added as E2E Sample Collector/)).toBeVisible();
  await expect(dialog).toBeHidden({ timeout: 15_000 });

  const row = page.locator('.team-row').filter({ hasText: 'Rekha E2E' });
  await expect(row).toContainText('E2E Sample Collector');
  await expect(row).toContainText('Level 30');
  await snap(page, '35-assistant-custom-role.png', true);
});

test('a custom-role account lands on its capability home and cannot open the team console', async ({ page }) => {
  await page.goto(appUrl('/login'), { waitUntil: 'domcontentloaded' });
  await page.getByLabel('Work email').fill('rekha.e2e@aarogya.health');
  await page.getByLabel('Password', { exact: true }).fill('StrongPass@1');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.waitForURL(/\/lab$/, { timeout: 25_000 });
  await expect(page.locator('h1')).toContainText('Samples in');
  await expect(page.locator('.nav-item').filter({ hasText: 'Patients' })).toBeVisible();
  await expect(page.locator('.nav-item').filter({ hasText: 'Team & roles' })).toHaveCount(0);
  await page.goto(appUrl('/team'), { waitUntil: 'networkidle' });
  await expect(page.getByRole('heading', { name: /This desk isn.t part of your workspace/ })).toBeVisible();
});

test('reception issues a numbered payment receipt and the ledger total rises', async ({ page }) => {
  await loginAs(page, 'receptionist');
  await page.goto(appUrl('/billing'), { waitUntil: 'networkidle' });
  await expect(page.locator('h1')).toContainText('Every payment');
  await expect(page.locator('body')).toContainText('R-00001');
  await page.getByRole('button', { name: 'New receipt' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Record a payment receipt' })).toBeVisible();
  await dialog.getByLabel('Patient').selectOption('pat-01');
  await dialog.getByLabel('Amount (INR)').fill('300');
  await dialog.getByLabel('Category').selectOption('procedure');
  await dialog.getByLabel('Payment method').selectOption('cash');
  await dialog.getByLabel(/^Notes/).fill('E2E dressing charge');
  await dialog.getByRole('button', { name: 'Issue receipt' }).click();
  await expect(page.getByText(/Receipt R-00004 issued · ₹300/)).toBeVisible();
  await expect(dialog).toBeHidden({ timeout: 15_000 });
  await expect(page.locator('body')).toContainText('R-00004');
  await expect(page.locator('body')).toContainText('E2E dressing charge');
  await snap(page, '36-billing-receipts.png', true);
});

test('the patient portal shows only Sunita’s own prescriptions, released labs and receipts', async ({ page }) => {
  await loginAs(page, 'patient');
  await expect(page.locator('h1')).toContainText('Your health');
  await expect(page.locator('.profile-name')).toHaveText('Sunita Verma');
  await expect(page.locator('.nav-item')).toHaveCount(1);
  await expect(page.locator('.nav-item')).toContainText('My health');
  await expect(page.locator('body')).toContainText('HbA1c');
  await expect(page.locator('body')).toContainText('7.8');
  await expect(page.locator('body')).toContainText('R-00004');
  await expect(page.locator('body')).toContainText('E2E dressing charge');
  await expect(page.locator('body')).not.toContainText('Arjun Patel');

  await snap(page, '37-patient-portal.png', true);
  await page.getByRole('button', { name: /View prescription/ }).first().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.locator('.prescription-sheet')).toContainText('Metformin');
  await expect(dialog.locator('.prescription-sheet')).toContainText('Type 2 diabetes mellitus');
  await page.keyboard.press('Escape');

  await page.goto(appUrl('/patients'), { waitUntil: 'networkidle' });
  await expect(page.getByRole('heading', { name: /This desk isn.t part of your workspace/ })).toBeVisible();
});


test('public signup waits for role approval, then the new account signs in to its assigned lane', async ({ page }) => {
  const signup = {
    name: 'Rhea Signup E2E',
    email: 'rhea.signup.e2e@aarogya.health',
    phone: '9876543210',
    password: 'StrongPass@1',
  };
  await page.goto(appUrl('/login'), { waitUntil: 'networkidle' });
  await page.getByRole('link', { name: /Create an account/ }).click();
  await page.waitForURL(/\/signup$/);
  await expect(page.locator('h1')).toContainText('One account');
  await page.getByLabel('Full name').fill(signup.name);
  await page.getByLabel('Work email').fill(signup.email);
  await page.getByLabel('Mobile number').fill(signup.phone);
  await page.getByLabel('Password', { exact: true }).fill(signup.password);
  await page.getByLabel('Confirm password').fill(signup.password);
  await page.getByRole('button', { name: /Create account request/ }).click();
  await expect(page.getByRole('heading', { name: 'Your signup is pending.' })).toBeVisible();
  await expect(page.locator('body')).toContainText(signup.email);
  await expect(page.locator('body')).not.toContainText('Demo role');

  await page.getByRole('link', { name: /Back to sign in/ }).click();
  await page.getByLabel('Work email').fill(signup.email);
  await page.getByLabel('Password', { exact: true }).fill(signup.password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.locator('.login-error')).toContainText('waiting for a clinic manager to assign your role');

  await page.getByTestId('demo-role-admin').click();
  await page.waitForURL(/\/admin$/);
  await page.goto(appUrl('/team'), { waitUntil: 'networkidle' });
  const pendingRow = page.locator('.team-row').filter({ hasText: signup.name });
  await expect(pendingRow).toContainText('Pending signup');
  await expect(pendingRow).toContainText('Awaiting approval');
  await pendingRow.getByRole('button', { name: `Assign role for ${signup.name}` }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: `Approve signup for ${signup.name}` })).toBeVisible();
  await dialog.getByLabel('Role').selectOption('doctor');
  await dialog.getByRole('button', { name: 'Approve & assign role' }).click();
  await expect(page.getByText(`${signup.name} approved as Doctor`)).toBeVisible();
  await expect(dialog).toBeHidden({ timeout: 15_000 });
  await expect(page.locator('.team-row').filter({ hasText: signup.name })).toContainText('Doctor');
  await snap(page, '38-signup-approved.png', true);

  await page.getByRole('button', { name: 'Sign out' }).click();
  await page.waitForURL(/\/login$/);
  await page.getByLabel('Work email').fill(signup.email);
  await page.getByLabel('Password', { exact: true }).fill(signup.password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.waitForURL(/\/doctor$/, { timeout: 25_000 });
  await expect(page.locator('h1')).toBeVisible();
  await expect(page.locator('.nav-item').filter({ hasText: 'Team & roles' })).toBeVisible();
});
