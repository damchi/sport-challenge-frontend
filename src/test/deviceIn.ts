/**
 * Puts the device in `timeZone`, until the test restores its mocks. The tests
 * run in UTC (vite.config.ts): a formatter of another zone keeps its own.
 */
export function deviceIn(timeZone: string) {
  const resolved = Intl.DateTimeFormat.prototype.resolvedOptions;
  vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockImplementation(function (
    this: Intl.DateTimeFormat,
  ) {
    const own = resolved.call(this);
    return own.timeZone === 'UTC' ? { ...own, timeZone } : own;
  });
}
