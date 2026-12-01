import { readFileSync } from 'node:fs';
import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const calendarDate = z.iso.date();

const briefings = defineCollection({
  loader: glob({
    pattern: '*.md',
    base: '../briefings',
    generateId: ({ entry, base, data }) => {
      // Astro's YAML parser normalizes unquoted dates before schema validation.
      if (data.date instanceof Date) {
        const source = readFileSync(new URL(encodeURIComponent(entry), base), 'utf8');
        const [, frontMatter] = source.split(/^\uFEFF?---[ \t]*\r?$/m, 3);
        const rawDate = frontMatter?.match(/^date:[ \t]+([^\s#]+)[ \t]*(?:#.*)?\r?$/m)?.[1];
        if (!calendarDate.safeParse(rawDate).success) {
          throw new Error(`briefings/${entry}: date must be a valid YYYY-MM-DD calendar date`);
        }
      }

      return entry.slice(0, -'.md'.length);
    },
  }),
  schema: z
    .object({
      date: z.union([z.date(), calendarDate.transform((date) => new Date(date))]),
      edition: z.enum(['am', 'pm']),
      warDay: z.number().int().positive(),
      // Archived paragraphs and pipeline story lists stay in front matter.
      openStories: z.union([z.string(), z.array(z.string())]).optional(),
    })
    .strict(),
});

export const collections = { briefings };
