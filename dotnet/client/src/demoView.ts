// The demo view shows the whole app as a good or a slow season. The choice is kept in a cookie so
// the server answers every request, downloads included, from its temporary copy of the records.
export type DemoSeason = 'good' | 'slow';

const COOKIE = 'prophetops-demo';

function read(): DemoSeason | null {
  const match = typeof document === 'undefined' ? null : document.cookie.match(new RegExp(`(?:^|; )${COOKIE}=(good|slow)`));
  return match ? (match[1] as DemoSeason) : null;
}

function write(season: DemoSeason | null) {
  document.cookie = season
    ? `${COOKIE}=${season}; path=/; SameSite=Strict`
    : `${COOKIE}=; path=/; SameSite=Strict; max-age=0`;
}

/** The season this page was loaded with; null for the actual records. */
export const demoSeason = read();

/** Every figure on screen belongs to one season, so a change starts the page afresh. */
export function chooseDemoSeason(season: DemoSeason | null) {
  if (season === demoSeason) return;
  write(season);
  window.location.reload();
}

/** The choice does not outlive the person who made it. */
export function leaveDemoView() {
  write(null);
}

/** Another tab changed the view, so what this one would load no longer matches what it shows. */
export function demoSeasonChanged(): boolean {
  return read() !== demoSeason;
}
