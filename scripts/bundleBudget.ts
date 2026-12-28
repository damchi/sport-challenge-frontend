// Size budget of the production build, in gzip bytes (what a phone downloads).
// The initial load is what the app fetches before the first page shows: the
// entry script of index.html, the chunks it preloads, its stylesheet, and the
// texts of one language (src/i18n). Every other chunk loads with the page that
// needs it.

export const BUDGET = {
  initialScripts: 250_000,
  initialStyles: 11_500,
  lazyChunk: 50_000,
};

/** The chunks of the admin section (src/pages/Admin*Page.tsx). */
const ADMIN_CHUNK = /^\/assets\/Admin[A-Za-z]*Page-[^/]+\.js$/;

/** The texts of a language (src/i18n/fr.json, en.json): the start loads one. */
const LANGUAGE_CHUNK = /^\/assets\/(?:fr|en)-[^/]+\.js$/;

export interface Asset {
  /** Path from the root of the build, as index.html names it (/assets/x.js). */
  path: string;
  gzipBytes: number;
}

/** Scripts and stylesheets index.html loads: its script, preloads and links. */
export function initialAssets(html: string): Set<string> {
  const tags = html.match(/<(?:script|link)\b[^>]*>/g) ?? [];
  const paths = tags.flatMap((tag) => {
    const path = /\b(?:src|href)="([^"]+\.(?:js|css))"/.exec(tag)?.[1];
    return path ? [path] : [];
  });
  return new Set(paths);
}

/**
 * The chunk of texts the start adds to the initial files, the largest one: the
 * worst case. One index.html already loads is counted with them.
 */
function startupTexts(assets: Asset[], initial: Set<string>): Asset | undefined {
  return assets
    .filter(({ path }) => LANGUAGE_CHUNK.test(path) && !initial.has(path))
    .sort((a, b) => b.gzipBytes - a.gzipBytes)[0];
}

const kB = (bytes: number) => `${(bytes / 1000).toFixed(1)} kB`;

/** The overruns of the budget, one line each; empty when the build fits. */
export function overBudget(assets: Asset[], initial: Set<string>, budget = BUDGET): string[] {
  const total = (extension: string) =>
    assets
      .filter(({ path }) => initial.has(path) && path.endsWith(extension))
      .reduce((sum, { gzipBytes }) => sum + gzipBytes, 0);
  // Nothing measured is not a pass: the build or its index.html changed shape.
  if (![...initial].some((path) => path.endsWith('.js'))) return ['index.html loads no script'];
  const report: string[] = [];
  const texts = startupTexts(assets, initial);
  if (!texts) report.push('texts of the languages: not in chunks of their own');
  const scripts = total('.js') + (texts?.gzipBytes ?? 0);
  if (scripts > budget.initialScripts) {
    report.push(`initial scripts: ${kB(scripts)} > ${kB(budget.initialScripts)}`);
  }
  const styles = total('.css');
  if (styles > budget.initialStyles) {
    report.push(`initial styles: ${kB(styles)} > ${kB(budget.initialStyles)}`);
  }
  // The admin section loads in a chunk of its own, never with the app.
  const admin = assets.filter(({ path }) => ADMIN_CHUNK.test(path));
  if (admin.length === 0 || admin.some(({ path }) => initial.has(path))) {
    report.push('admin pages: not in a lazy chunk of their own');
  }
  for (const { path, gzipBytes } of assets) {
    if (!initial.has(path) && gzipBytes > budget.lazyChunk) {
      report.push(`${path}: ${kB(gzipBytes)} > ${kB(budget.lazyChunk)}`);
    }
  }
  return report;
}

/** The sizes the build has, for the log. */
export function summary(assets: Asset[], initial: Set<string>): string {
  const scripts = assets.filter(({ path }) => initial.has(path) && path.endsWith('.js'));
  const lazy = assets.filter(({ path }) => !initial.has(path));
  const largest = lazy.reduce<Asset | undefined>(
    (max, asset) => (!max || asset.gzipBytes > max.gzipBytes ? asset : max),
    undefined,
  );
  const styles = assets.filter(({ path }) => initial.has(path) && path.endsWith('.css'));
  const texts = startupTexts(assets, initial);
  const sum = (list: Asset[]) => list.reduce((total, { gzipBytes }) => total + gzipBytes, 0);
  return [
    `initial scripts: ${kB(sum(scripts) + (texts?.gzipBytes ?? 0))} (budget ${kB(BUDGET.initialScripts)}), of which texts: ${kB(texts?.gzipBytes ?? 0)}`,
    `initial styles: ${kB(sum(styles))} (budget ${kB(BUDGET.initialStyles)})`,
    largest &&
      `largest lazy file: ${largest.path} ${kB(largest.gzipBytes)} (budget ${kB(BUDGET.lazyChunk)})`,
  ]
    .filter(Boolean)
    .join('\n');
}
