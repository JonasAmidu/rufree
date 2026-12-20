import { chromium } from 'playwright';
import assert from 'node:assert/strict';

// Run only against an emulator build. Prevent even a misconfigured preview from
// creating real users, sending messages or publishing plans.
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
const stamp = Date.now();
const pages = [];
const errors = [];
async function capture(page, name) {
  if (process.env.PREVIEW_DIR) {
    await page.screenshot({ path: process.env.PREVIEW_DIR + '/' + name + '.png', animations: 'disabled' });
  }
}
const text = (page, label) => page.getByText(label, { exact: true });

async function checkContrast(page, label, minimum = 3) {
  const contrast = await text(page, label).filter({ visible: true }).last().evaluate(element => {
    const luminance = color => {
      const [r, g, b] = color.match(/\d+/g).map(n => {
        const v = Number(n) / 255;
        return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    let parent = element;
    while (getComputedStyle(parent).backgroundColor === 'rgba(0, 0, 0, 0)') parent = parent.parentElement;
    const fg = luminance(getComputedStyle(element).color);
    const bg = luminance(getComputedStyle(parent).backgroundColor);
    return (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05);
  });
  if (contrast < minimum) errors.push(label + ' has insufficient contrast (' + contrast.toFixed(2) + ':1)');
}

async function measure(label, action) {
  const start = performance.now();
  await action();
  console.log(label + ' took ' + Math.round(performance.now() - start) + ' ms locally');
}
async function openApp(context) {
  const page = await context.newPage();
  pages.push(page);
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
  page.setDefaultTimeout(25000);
  await page.goto('http://127.0.0.1:18083/rufree/', { timeout: 120000 });
  return page;
}

async function signUp(name) {
  const context = await browser.newContext({ viewport: { width: 390, height: 840 } });
  await context.route('**/*', route => {
    const { hostname } = new URL(route.request().url());
    return ['localhost', '127.0.0.1'].includes(hostname) ? route.continue() : route.abort();
  });
  // Simulate a user leaving the browser's location prompt unanswered.
  await context.addInitScript(() => { navigator.geolocation.getCurrentPosition = () => {}; });
  const page = await openApp(context);
  await page.getByTestId('auth-toggle-button').click({ timeout: 60000 });
  await page.getByTestId('display-name-input').fill(name);
  await page.getByTestId('email-input').fill(name + stamp + '@example.com');
  await page.getByTestId('password-input').fill('Local-only123!');
  await page.getByTestId('auth-submit-button').click();
  await text(page, name).waitFor();
  await page.getByTestId('activity-option-Tennis').click();
  await page.getByTestId('save-profile-button').click();
  await page.getByPlaceholder('Search coffee, tennis, dinner, walks...').waitFor();
  return page;
}

try {
  const host = await signUp('Asha');
  console.log('Home is usable while location is pending');
  await checkContrast(host, 'Nearby people');
  await checkContrast(host, 'Find activities near you');
  const court = 'Court ' + stamp;
  const tab = (page, name) => page.getByTestId('tab-' + name).click();
  assert.deepEqual(await host.locator('[data-testid^="tab-"]').evaluateAll(tabs =>
    tabs.map(el => el.dataset.testid.slice(4))), ['Home', 'My Plans', 'Create', 'Messages', 'Profile']);
  await tab(host, 'Profile');
  await text(host, 'Settings').click();
  await host.getByTestId('settings-help').waitFor();
  await text(host, 'Back to profile').click();
  await tab(host, 'Create');
  await host.getByTestId('activity-preset-Tennis').click();
  await host.getByTestId('location-name-input').fill(court);
  await host.getByLabel('Skill level').fill('Intermediate');
  await host.getByLabel('Additional details').fill('Bring a racket');
  assert.equal(await host.getByLabel('Guest places').inputValue(), '1');
  await host.getByLabel('Guest places').scrollIntoViewIfNeeded();
  await capture(host, 'composer');
  await host.getByTestId('submit-activity-button').click();
  await text(host, 'Activity posted').waitFor();
  await tab(host, 'Home');
  const search = async page => page.getByPlaceholder('Search coffee, tennis, dinner, walks...').fill(court);
  await search(host);
  await text(host, 'Hosting').waitFor();

  let guest = await signUp('Ben');
  await measure('Search to matching plan', async () => {
    await search(guest);
    await text(guest, 'Intermediate').waitFor();
    await text(guest, 'Bring a racket').waitFor();
  });
  await measure('Join to confirmation', async () => {
    await text(guest, 'Join now').click();
    await text(guest, 'You’re in!').waitFor();
  });
  await capture(guest, 'confirmation');
  await text(host, 'Nothing in this radius yet').waitFor();
  await tab(host, 'My Plans');
  await text(host, 'Hosting').click();
  await text(host, 'Message Ben').waitFor();
  await text(host, 'Full').waitFor();
  await capture(host, 'full');
  console.log('Full plan left discovery and is in My Plans');

  async function chat(page, name) {
    await text(page, 'Message ' + name).click();
    await page.getByPlaceholder('Message this plan').waitFor();
  }
  async function send(page, message) {
    await page.getByPlaceholder('Message this plan').fill(message);
    await page.getByLabel('Send message').click();
  }
  await chat(guest, 'host');
  await send(guest, 'Ready for tennis?');
  await chat(host, 'Ben');
  await text(host, 'Ready for tennis?').last().waitFor();
  await measure('Reply to delivery', async () => {
    await send(host, 'See you at seven.');
    await text(guest, 'See you at seven.').last().waitFor();
  });
  await checkContrast(guest, 'Ready for tennis?', 4.5);
  await capture(guest, 'chat');
  await guest.getByLabel('Back to messages').click();
  await tab(guest, 'Messages');
  await text(guest, 'See you at seven.').waitFor();
  await checkContrast(guest, 'Tennis', 4.5);
  await capture(guest, 'inbox');
  console.log('Two-way messages and inbox preview delivered');

  // Keep the host online and reopen each guest's session in a fresh tab.
  // This checks persistence while keeping only two app instances in memory.
  const guestSession = guest.context();
  await guest.close();
  let rival = await signUp('Cleo');
  await search(rival);
  await text(rival, 'Nothing in this radius yet').waitFor();
  assert.equal(await text(rival, 'Join now').count(), 0);
  await tab(rival, 'Messages');
  await rival.getByTestId('messages-empty-state').waitFor();
  const rivalSession = rival.context();
  await rival.close();
  guest = await openApp(guestSession);
  await tab(guest, 'Messages');
  await text(guest, 'See you at seven.').waitFor();
  await tab(guest, 'My Plans');
  await text(guest, 'Joined').click();
  await text(guest, 'Leave plan').click();
  await text(guest, 'Confirm leave').click();
  await text(guest, 'You left this plan').waitFor();
  await text(host, 'This plan chat is read-only.').waitFor();
  await guest.close();
  rival = await openApp(rivalSession);
  await search(rival);
  await text(rival, 'Join now').waitFor();
  console.log('Leaving closes chat and reopens the place');
  await host.getByLabel('Back to messages').click();
  await text(host, 'Edit plan').click();
  await host.getByRole('textbox', { name: 'Additional details' }).fill('Meet at the north gate');
  await text(host, 'Save changes').click();
  await text(host, 'Plan updated').waitFor();
  await text(rival, 'Meet at the north gate').waitFor();
  await text(rival, 'Join now').click();
  await text(rival, 'Done').click();
  await tab(rival, 'My Plans');
  await chat(rival, 'host');
  assert.equal(await text(rival, 'See you at seven.').count(), 0);
  await text(host, 'Message Cleo').waitFor();
  await text(host, 'Cancel plan').click();
  await text(host, 'Confirm cancellation').click();
  await text(host, 'Plan cancelled').waitFor();
  await text(host, 'Previous').click();
  await text(host, 'Cancelled').waitFor();
  await text(rival, 'Plan cancelled. This chat is read-only.').waitFor();
  assert.deepEqual(errors, []);
  console.log('Host edits reached discovery and cancellation closed the new guest chat');
} catch (error) {
  console.error(errors);
  for (const page of pages.filter(p => !p.isClosed())) {
    const body = await page.locator('body').innerText({ timeout: 2000 }).catch(() => 'Page unavailable');
    console.error(body.slice(0, 900));
  }
  throw error;
} finally {
  await browser.close();
}
