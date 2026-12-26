import { tool } from 'langchain';
import { z } from 'zod';

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS_PER_DAY = 86_400_000;
const MIN_YEAR = 1900;
const MAX_YEAR = 2100;
const MAX_BUSINESS_DAYS = 3_650;
const MAX_CALENDAR_SPAN_DAYS = 36_525;

function parseUtcDate(value: string): Date {
  const match = DATE_PATTERN.exec(value);
  if (!match) {
    throw new Error(`Invalid date "${value}". Use YYYY-MM-DD format, e.g. 2026-12-21.`);
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  if (year < MIN_YEAR || year > MAX_YEAR) {
    throw new Error(`Date "${value}" is out of range. Use a date between 1900-01-01 and 2100-12-31.`);
  }

  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    throw new Error(`Invalid calendar date: ${value}.`);
  }

  return date;
}

function formatIsoDate(date: Date): string {
  const year = String(date.getUTCFullYear()).padStart(4, '0');
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getWeekday(date: Date): string {
  return date.toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' });
}

function isWeekend(date: Date): boolean {
  const day = date.getUTCDay();
  return day === 0 || day === 6;
}

function pluralize(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

function addBusinessDays(start: Date, days: number): { result: Date; skippedWeekendDays: number } {
  const current = new Date(start.getTime());
  if (days === 0) {
    return { result: current, skippedWeekendDays: 0 };
  }

  const stepMs = days > 0 ? MS_PER_DAY : -MS_PER_DAY;
  let remaining = Math.abs(days);
  let skippedWeekendDays = 0;

  while (remaining > 0) {
    current.setTime(current.getTime() + stepMs);
    if (isWeekend(current)) {
      skippedWeekendDays += 1;
    } else {
      remaining -= 1;
    }
  }

  return { result: current, skippedWeekendDays };
}

function countBusinessDaysAfterStart(start: Date, end: Date): number {
  const direction = end.getTime() >= start.getTime() ? 1 : -1;
  const totalCalendarDays = Math.abs((end.getTime() - start.getTime()) / MS_PER_DAY);
  const fullWeeks = Math.floor(totalCalendarDays / 7);
  const remainingDays = totalCalendarDays % 7;
  let businessDays = fullWeeks * 5;
  const startDay = start.getUTCDay();

  for (let step = 1; step <= remainingDays; step += 1) {
    const weekday = (startDay + direction * step + 7) % 7;
    if (weekday !== 0 && weekday !== 6) {
      businessDays += 1;
    }
  }

  return businessDays;
}

export default tool(
  ({ mode, startDate, endDate, days }) => {
    const start = parseUtcDate(startDate);

    if (mode === 'add') {
      if (days === undefined) {
        throw new Error('The "days" field is required when mode is "add".');
      }

      const { result, skippedWeekendDays } = addBusinessDays(start, days);
      const resultDate = formatIsoDate(result);
      const resultWeekday = getWeekday(result);
      const sign = days < 0 ? '-' : '+';
      const dayLabel = pluralize(Math.abs(days), 'business day', 'business days');
      const skippedLabel = pluralize(skippedWeekendDays, 'weekend day', 'weekend days');

      return `${startDate} ${sign} ${dayLabel} = ${resultDate} (${resultWeekday}); skipped ${skippedLabel}.`;
    }

    if (endDate === undefined) {
      throw new Error('The "endDate" field is required when mode is "between".');
    }

    const end = parseUtcDate(endDate);
    const diffDays = (end.getTime() - start.getTime()) / MS_PER_DAY;
    const calendarDays = Math.abs(diffDays);

    if (calendarDays > MAX_CALENDAR_SPAN_DAYS) {
      throw new Error(
        `Date span (${calendarDays} days) exceeds the maximum allowed span of ${MAX_CALENDAR_SPAN_DAYS} days.`,
      );
    }

    const businessDays = countBusinessDaysAfterStart(start, end);
    const calendarLabel = pluralize(calendarDays, 'calendar day', 'calendar days');
    const businessLabel = pluralize(businessDays, 'business day', 'business days');

    if (diffDays < 0) {
      return `${endDate} (${getWeekday(end)}) is ${calendarLabel} (${businessLabel}, Mon–Fri, excluding start date) before ${startDate} (${getWeekday(start)}).`;
    }

    return `From ${startDate} to ${endDate}: ${calendarLabel}, ${businessLabel} (Mon–Fri, excluding start date).`;
  },
  {
    name: 'business_days',
    description:
      'Calculates weekday business days (Monday-Friday only; public holidays are not considered) between two calendar dates or adds/subtracts business days from a start date. Use it for deadlines, SLAs, notice periods, and working-day counts.',
    schema: z.object({
      mode: z
        .enum(['add', 'between'])
        .describe(
          'Calculation mode: "add" adds or subtracts business days, "between" counts calendar and business days between two dates. Example: "add"',
        ),
      startDate: z
        .string()
        .describe('Start calendar date in YYYY-MM-DD format (1900-01-01 to 2100-12-31), e.g. 2026-12-21'),
      endDate: z
        .string()
        .optional()
        .describe(
          'End calendar date in YYYY-MM-DD format (1900-01-01 to 2100-12-31); required when mode is "between", e.g. 2026-12-31',
        ),
      days: z
        .number()
        .int()
        .min(-MAX_BUSINESS_DAYS)
        .max(MAX_BUSINESS_DAYS)
        .optional()
        .describe(
          'Whole number of business days to add (negative to subtract), between -3650 and 3650; required when mode is "add", e.g. 5',
        ),
    }),
  },
);
