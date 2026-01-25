import { useState, useEffect, useMemo } from 'react';

/** Day names in Finnish (matching JSON keys) */
type FinnishDay =
	| 'Maanantai'
	| 'Tiistai'
	| 'Keskiviikko'
	| 'Torstai'
	| 'Perjantai'
	| 'Lauantai'
	| 'Sunnuntai';

/** Day translation keys for i18n */
type DayKey =
	| 'hours.Monday'
	| 'hours.Tuesday'
	| 'hours.Wednesday'
	| 'hours.Thursday'
	| 'hours.Friday'
	| 'hours.Saturday'
	| 'hours.Sunday';

interface DayHours {
	closed: boolean;
	start?: string;
	end?: string;
}

interface ExceptionalDay {
	date: string; // ISO date string: YYYY-MM-DD
	closed: boolean;
	start?: string;
	end?: string;
}

interface OpeningHoursData {
	generatedAt: string;
	normalOpeningHours: Record<FinnishDay, DayHours>;
	exceptionalOpeningHours: ExceptionalDay[];
}

export interface NormalHoursEntry {
	dayKey: DayKey;
	time: string;
	closed: boolean;
}

export interface ExceptionalHoursRange {
	startDate: Date;
	endDate: Date;
	closed: boolean;
	time?: string;
}

interface UseOpeningHoursResult {
	normalHours: NormalHoursEntry[];
	exceptionalHours: ExceptionalHoursRange[];
	loading: boolean;
	error: string | null;
}

/** Map Finnish day names to translation keys */
const finnishToDayKey: Record<FinnishDay, DayKey> = {
	Maanantai: 'hours.Monday',
	Tiistai: 'hours.Tuesday',
	Keskiviikko: 'hours.Wednesday',
	Torstai: 'hours.Thursday',
	Perjantai: 'hours.Friday',
	Lauantai: 'hours.Saturday',
	Sunnuntai: 'hours.Sunday',
};

/** Order of days for consistent display */
const dayOrder: FinnishDay[] = [
	'Maanantai',
	'Tiistai',
	'Keskiviikko',
	'Torstai',
	'Perjantai',
	'Lauantai',
	'Sunnuntai',
];

/**
 * Parse ISO date string to Date object (in local timezone at start of day)
 */
function parseDate(dateStr: string): Date {
	const [year, month, day] = dateStr.split('-').map(Number);
	return new Date(year, month - 1, day);
}

/**
 * Check if a date is in the past (before today)
 */
function isDateInPast(date: Date): boolean {
	const today = new Date();
	today.setHours(0, 0, 0, 0);
	return date < today;
}

/**
 * Check if two dates are consecutive days
 */
function areConsecutiveDays(date1: Date, date2: Date): boolean {
	const diff = date2.getTime() - date1.getTime();
	const oneDay = 24 * 60 * 60 * 1000;
	return diff === oneDay;
}

/**
 * Group consecutive exceptional days with the same status into ranges
 */
function groupExceptionalDays(
	days: ExceptionalDay[]
): ExceptionalHoursRange[] {
	if (days.length === 0) return [];

	// Filter out past dates and sort by date
	const futureDays = days
		.filter((day) => !isDateInPast(parseDate(day.date)))
		.sort((a, b) => parseDate(a.date).getTime() - parseDate(b.date).getTime());

	if (futureDays.length === 0) return [];

	const ranges: ExceptionalHoursRange[] = [];
	let currentRange: ExceptionalHoursRange | null = null;

	for (const day of futureDays) {
		const date = parseDate(day.date);
		const time = day.closed ? undefined : `${day.start}–${day.end}`;

		// Check if this day can be merged with the current range
		const canMerge =
			currentRange &&
			areConsecutiveDays(currentRange.endDate, date) &&
			day.closed === currentRange.closed &&
			time === currentRange.time;

		if (canMerge && currentRange) {
			// Extend the current range
			currentRange.endDate = date;
		} else {
			// Start a new range
			if (currentRange) {
				ranges.push(currentRange);
			}
			currentRange = {
				startDate: date,
				endDate: date,
				closed: day.closed,
				time,
			};
		}
	}

	// Push the last range
	if (currentRange) {
		ranges.push(currentRange);
	}

	return ranges;
}

/**
 * Hook to fetch and process opening hours from /opening-hours.json
 */
export function useOpeningHours(): UseOpeningHoursResult {
	const [data, setData] = useState<OpeningHoursData | null>(null);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		let cancelled = false;

		async function fetchOpeningHours() {
			try {
				const response = await fetch('/opening-hours.json');
				if (!response.ok) {
					throw new Error(`Failed to fetch opening hours: ${response.status}`);
				}
				const json = (await response.json()) as OpeningHoursData;
				if (!cancelled) {
					setData(json);
					setError(null);
				}
			} catch (err) {
				if (!cancelled) {
					setError(err instanceof Error ? err.message : 'Unknown error');
				}
			} finally {
				if (!cancelled) {
					setLoading(false);
				}
			}
		}

		fetchOpeningHours();

		return () => {
			cancelled = true;
		};
	}, []);

	const normalHours = useMemo<NormalHoursEntry[]>(() => {
		if (!data) return [];

		return dayOrder.map((finnishDay) => {
			const hours = data.normalOpeningHours[finnishDay];
			const dayKey = finnishToDayKey[finnishDay];

			if (hours.closed) {
				return { dayKey, time: '', closed: true };
			}

			return {
				dayKey,
				time: `${hours.start}–${hours.end}`,
				closed: false,
			};
		});
	}, [data]);

	const exceptionalHours = useMemo<ExceptionalHoursRange[]>(() => {
		if (!data) return [];
		return groupExceptionalDays(data.exceptionalOpeningHours);
	}, [data]);

	return { normalHours, exceptionalHours, loading, error };
}
