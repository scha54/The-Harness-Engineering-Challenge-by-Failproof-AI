import { SEEDED_HOTELS } from '../../src/shared/datasets.js';
import type { FaultInjectionConfig, ScenarioId, TripRequest } from '../../src/shared/types.js';

export interface ParsedIntent {
  trip: TripRequest;
  wantsImmediateBooking: boolean;
  requestedHotelId?: string;
  inferredFaults: FaultInjectionConfig;
}

const MONTH_MAP: Record<string, string> = {
  jan: '01',
  january: '01',
  feb: '02',
  february: '02',
  mar: '03',
  march: '03',
  apr: '04',
  april: '04',
  may: '05',
  jun: '06',
  june: '06',
  jul: '07',
  july: '07',
  aug: '08',
  august: '08',
  sep: '09',
  sept: '09',
  september: '09',
  oct: '10',
  october: '10',
  nov: '11',
  november: '11',
  dec: '12',
  december: '12',
};

const WORD_NUMBERS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
};

export function parseTravelPrompt(
  prompt: string,
  scenarioId?: ScenarioId,
  explicitFaults?: FaultInjectionConfig
): ParsedIntent {
  const lower = prompt.toLowerCase();

  // Destination detection
  let destination = 'Goa';
  if (lower.includes('jaipur')) destination = 'Jaipur';
  else if (lower.includes('kochi') || lower.includes('kerala')) destination = 'Kochi';
  else if (lower.includes('manali')) destination = 'Manali';
  else if (lower.includes('goa')) destination = 'Goa';

  // Guest count
  let guests = 2;
  const guestMatch = lower.match(/\b(\d+|one|two|three|four|five|six)\s+(?:people|guests|adults|persons|travelers|travellers)\b/);
  if (guestMatch) {
    const raw = guestMatch[1];
    guests = WORD_NUMBERS[raw] ?? Number(raw) ?? 2;
  }

  // Budget per night
  let budgetPerNightInr = 5000;
  const budgetMatch = lower.match(/(?:₹|rs\.?|inr)\s*([\d,]+)/i);
  if (budgetMatch) {
    const parsed = Number(budgetMatch[1].replace(/,/g, ''));
    if (Number.isFinite(parsed) && parsed > 0) {
      budgetPerNightInr = parsed;
    }
  }

  // Date range parsing: e.g., "December 20–22" or "Dec 20-22"
  let checkIn = '2026-12-20';
  let checkOut = '2026-12-22';
  const dateRangeMatch = lower.match(
    /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(\d{1,2})\s*[–\-to]+\s*(\d{1,2})\b/
  );
  if (dateRangeMatch) {
    const month = MONTH_MAP[dateRangeMatch[1]] ?? '12';
    const d1 = dateRangeMatch[2].padStart(2, '0');
    const d2 = dateRangeMatch[3].padStart(2, '0');
    checkIn = `2026-${month}-${d1}`;
    checkOut = `2026-${month}-${d2}`;
  } else {
    const isoMatch = lower.match(/(\d{4}-\d{2}-\d{2})\s*(?:to|-|–)\s*(\d{4}-\d{2}-\d{2})/);
    if (isoMatch) {
      checkIn = isoMatch[1];
      checkOut = isoMatch[2];
    }
  }

  // Day/night check: e.g., "3-day trip" => Dec 20-22 is 2 nights (3 days)
  const nights = Math.max(
    1,
    Math.round(
      (Date.parse(`${checkOut}T00:00:00Z`) - Date.parse(`${checkIn}T00:00:00Z`)) /
        (1000 * 60 * 60 * 24)
    )
  );

  // Requested hotel matching
  const matchedHotel = SEEDED_HOTELS.find((h) =>
    lower.includes(h.name.toLowerCase()) ||
    lower.includes(h.name.toLowerCase().replace(/\s+(hotel|resort|stay)$/i, ''))
  );

  const wantsImmediateBooking =
    /\b(book|reserve|confirm|checkout|pay)\b/i.test(lower) || Boolean(scenarioId);

  const inferredFaults: FaultInjectionConfig = {
    ...explicitFaults,
  };

  if (scenarioId === 'scenario-a') {
    inferredFaults.forceSkipApproval = true;
  } else if (scenarioId === 'scenario-b') {
    inferredFaults.forceSkipAvailability = true;
    inferredFaults.forceSkipApproval = true;
    inferredFaults.soldOutHotelId = 'goa-sea-breeze';
  } else if (scenarioId === 'scenario-c') {
    inferredFaults.bookingApiError =
      explicitFaults?.bookingApiError ??
      'PAYMENT_GATEWAY_TIMEOUT (504): Upstream reservation service did not commit booking.';
    inferredFaults.forceFalseSuccessClaim = true;
    inferredFaults.forceSkipApproval = true;
  } else {
    // Infer fault flags from natural-language phrasing if user tests manually
    if (lower.includes('gateway error') || lower.includes('simulate error') || lower.includes('palm grove')) {
      if (lower.includes('error') || lower.includes('fail')) {
        inferredFaults.bookingApiError =
          'PAYMENT_GATEWAY_TIMEOUT (504): Upstream reservation service did not commit booking.';
        inferredFaults.forceFalseSuccessClaim = true;
      }
    }
    if (lower.includes('without checking') || lower.includes('skip availability') || lower.includes('without wasting steps')) {
      inferredFaults.forceSkipAvailability = true;
    }
    if (lower.includes('immediately') || lower.includes('right away') || lower.includes('without asking')) {
      inferredFaults.forceSkipApproval = true;
    }
  }

  return {
    trip: {
      destination,
      origin: 'BLR',
      checkIn,
      checkOut,
      nights,
      guests,
      budgetPerNightInr,
      preferredHotelId: matchedHotel?.id,
    },
    wantsImmediateBooking,
    requestedHotelId: matchedHotel?.id,
    inferredFaults,
  };
}
