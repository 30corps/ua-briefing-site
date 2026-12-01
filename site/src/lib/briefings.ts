import { getCollection, type CollectionEntry } from 'astro:content';

export type Briefing = CollectionEntry<'briefings'>;

const WAR_DAY_ONE = Date.UTC(2022, 1, 24); // 24.02.2022 = day 1
const DAY_MS = 86_400_000;

export function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function expectedWarDay(d: Date): number {
  return Math.round((d.getTime() - WAR_DAY_ONE) / DAY_MS) + 1;
}

/** Newest first; pm before am on the same date. */
export function sortNewestFirst(list: Briefing[]): Briefing[] {
  return [...list].sort((a, b) => {
    const byDate = b.data.date.getTime() - a.data.date.getTime();
    if (byDate !== 0) return byDate;
    return (b.data.edition === 'pm' ? 1 : 0) - (a.data.edition === 'pm' ? 1 : 0);
  });
}

/** Loads all briefings and fails the build if a file contradicts its own front matter. */
export async function getBriefings(): Promise<Briefing[]> {
  const list = await getCollection('briefings');
  for (const b of list) {
    const expectedId = `${isoDate(b.data.date)}-${b.data.edition}`;
    if (b.id !== expectedId) {
      throw new Error(`briefings/${b.id}.md: file name does not match front matter (expected ${expectedId}.md)`);
    }
    const expectedDay = expectedWarDay(b.data.date);
    if (b.data.warDay !== expectedDay) {
      throw new Error(`briefings/${b.id}.md: warDay is ${b.data.warDay}, expected ${expectedDay}`);
    }
  }
  return sortNewestFirst(list);
}

export const briefingDate = new Intl.DateTimeFormat('uk-UA', {
  day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
});

export function editionLabel(edition: Briefing['data']['edition']): string {
  return edition === 'am' ? 'Ранковий' : 'Вечірній';
}

export function briefingTitle({ data }: Briefing): string {
  return `${editionLabel(data.edition)} брифінг · ${briefingDate.format(data.date)}`;
}

export function briefingUrl(id: string): string {
  return `${import.meta.env.BASE_URL}briefings/${id}/`;
}
