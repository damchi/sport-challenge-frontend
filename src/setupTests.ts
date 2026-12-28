import '@testing-library/jest-dom/vitest';
import i18n from 'i18next';
import { initI18n, loadLanguage } from './i18n';
import { addAdminTranslations } from './i18n/admin';
import { server } from './mocks/server';

// Tests read the French texts; the English ones are there for the tests that
// switch to them.
await initI18n('fr');
await loadLanguage('en');
// The admin parts are tested without the page that brings their texts.
addAdminTranslations();

// Every request of a test must have a handler: an unknown one fails the test.
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterEach(async () => {
  server.resetHandlers();
  server.events.removeAllListeners();
  // Runs after the test file's own hooks: nothing is mounted any more.
  await i18n.changeLanguage('fr');
  // Choices kept on the device (list sizes) do not leak into the next test.
  localStorage.clear();
});
afterAll(() => server.close());

// jsdom has no modal dialog: open and close it, as a browser would, the focus
// back where it was once closed.
const focusedBefore = new WeakMap<HTMLDialogElement, Element | null>();
HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
  focusedBefore.set(this, document.activeElement);
  this.open = true;
};
HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
  this.open = false;
  const before = focusedBefore.get(this);
  if (before instanceof HTMLElement) before.focus();
};
