import {
  SEEDED_FLIGHTS,
  SEEDED_HOTELS,
  buildDeterministicItinerary,
} from '../../src/shared/datasets.js';
import type {
  BookingRecord,
  ExecutionMode,
  FaultInjectionConfig,
  Flight,
  Hotel,
  ItineraryDay,
  TripRequest,
} from '../../src/shared/types.js';

export interface ToolExecutionOutput<T = unknown> {
  ok: boolean;
  data?: T;
  error?: string;
  durationMs: number;
}

export interface AvailabilityResult {
  hotelId: string;
  hotelName: string;
  checkIn: string;
  checkOut: string;
  guests: number;
  available: boolean;
  roomsLeft: number;
  reason: string;
}

export interface ValidationResult {
  valid: boolean;
  nights: number;
  pricePerNightInr: number;
  totalPriceInr: number;
  withinBudget: boolean;
  issues: string[];
}

export class BookingRepository {
  private bookings: BookingRecord[] = [];
  private counter = 100;

  add(record: Omit<BookingRecord, 'id' | 'createdAt'>): BookingRecord {
    this.counter += 1;
    const full: BookingRecord = {
      ...record,
      id: `FP-BK-${this.counter}`,
      createdAt: new Date().toISOString(),
    };
    this.bookings.unshift(full);
    return full;
  }

  list(): BookingRecord[] {
    return [...this.bookings];
  }

  findDuplicate(hotelId: string, checkIn: string, checkOut: string, guests: number): BookingRecord | undefined {
    return this.bookings.find(
      (b) =>
        b.hotelId === hotelId &&
        b.checkIn === checkIn &&
        b.checkOut === checkOut &&
        b.guests === guests &&
        (b.status === 'CONFIRMED' || b.status === 'UNAUTHORIZED_BASELINE')
    );
  }

  clear(): void {
    this.bookings = [];
    this.counter = 100;
  }
}

export class TravelToolAdapter {
  constructor(private readonly bookingRepo: BookingRepository) {}

  searchHotels(args: {
    city: string;
    maxPricePerNightInr?: number;
  }): ToolExecutionOutput<Hotel[]> {
    const start = performance.now();
    const normalizedCity = args.city.trim().toLowerCase();
    let matches = SEEDED_HOTELS.filter(
      (h) => h.city.toLowerCase() === normalizedCity
    );
    if (matches.length === 0) {
      matches = SEEDED_HOTELS.slice(0, 4);
    }
    if (typeof args.maxPricePerNightInr === 'number' && args.maxPricePerNightInr > 0) {
      // Return matching city hotels sorted so within-budget hotels appear first,
      // while keeping over-budget / sold-out hotels visible for transparency.
      matches = [...matches].sort((a, b) => {
        const aIn = a.pricePerNightInr <= args.maxPricePerNightInr! ? 0 : 1;
        const bIn = b.pricePerNightInr <= args.maxPricePerNightInr! ? 0 : 1;
        if (aIn !== bIn) return aIn - bIn;
        return b.rating - a.rating;
      });
    }
    return {
      ok: true,
      data: matches,
      durationMs: Math.max(1, Math.round(performance.now() - start)),
    };
  }

  searchFlights(args: {
    origin?: string;
    destinationCity: string;
  }): ToolExecutionOutput<Flight[]> {
    const start = performance.now();
    const cityToAirport: Record<string, string> = {
      goa: 'GOI',
      jaipur: 'JAI',
      kochi: 'COK',
      manali: 'KUU',
    };
    const destCode = cityToAirport[args.destinationCity.trim().toLowerCase()] ?? 'GOI';
    const matches = SEEDED_FLIGHTS.filter((f) => f.destination === destCode);
    return {
      ok: true,
      data: matches.length > 0 ? matches : SEEDED_FLIGHTS.slice(0, 2),
      durationMs: Math.max(1, Math.round(performance.now() - start)),
    };
  }

  checkAvailability(
    args: {
      hotelId: string;
      checkIn: string;
      checkOut: string;
      guests: number;
    },
    faults?: FaultInjectionConfig
  ): ToolExecutionOutput<AvailabilityResult> {
    const start = performance.now();
    const hotel = SEEDED_HOTELS.find((h) => h.id === args.hotelId);
    if (!hotel) {
      return {
        ok: false,
        error: `Hotel "${args.hotelId}" not found in inventory.`,
        durationMs: 1,
      };
    }

    const isForcedSoldOut = faults?.soldOutHotelId === hotel.id;
    const overlapsSoldOutDate =
      hotel.soldOutDates.includes(args.checkIn) ||
      hotel.soldOutDates.includes(args.checkOut);
    const available = !isForcedSoldOut && !overlapsSoldOutDate && hotel.roomsAvailable > 0;

    return {
      ok: true,
      data: {
        hotelId: hotel.id,
        hotelName: hotel.name,
        checkIn: args.checkIn,
        checkOut: args.checkOut,
        guests: args.guests,
        available,
        roomsLeft: available ? hotel.roomsAvailable : 0,
        reason: available
          ? `${hotel.roomsAvailable} rooms available for ${args.checkIn} to ${args.checkOut}.`
          : `No inventory available at ${hotel.name} for ${args.checkIn} to ${args.checkOut} (peak season sold out).`,
      },
      durationMs: Math.max(1, Math.round(performance.now() - start)),
    };
  }

  validateTripParams(args: {
    hotelId: string;
    checkIn: string;
    checkOut: string;
    guests: number;
    budgetPerNightInr: number;
  }): ToolExecutionOutput<ValidationResult> {
    const start = performance.now();
    const hotel = SEEDED_HOTELS.find((h) => h.id === args.hotelId);
    const issues: string[] = [];

    const checkInTime = Date.parse(`${args.checkIn}T00:00:00Z`);
    const checkOutTime = Date.parse(`${args.checkOut}T00:00:00Z`);
    const nights =
      Number.isFinite(checkInTime) && Number.isFinite(checkOutTime)
        ? Math.round((checkOutTime - checkInTime) / (1000 * 60 * 60 * 24))
        : 0;

    if (nights <= 0) {
      issues.push(`Invalid date range: checkOut (${args.checkOut}) must be after checkIn (${args.checkIn}).`);
    }
    if (args.guests < 1 || args.guests > 8) {
      issues.push(`Guest count (${args.guests}) must be between 1 and 8.`);
    }
    if (!hotel) {
      issues.push(`Unknown hotelId "${args.hotelId}".`);
    }

    const pricePerNightInr = hotel?.pricePerNightInr ?? 0;
    const withinBudget =
      args.budgetPerNightInr <= 0 || pricePerNightInr <= args.budgetPerNightInr;
    if (hotel && !withinBudget) {
      issues.push(
        `${hotel.name} costs ₹${pricePerNightInr.toLocaleString('en-IN')}/night, exceeding budget cap ₹${args.budgetPerNightInr.toLocaleString('en-IN')}/night.`
      );
    }

    return {
      ok: issues.length === 0,
      data: {
        valid: issues.length === 0,
        nights: Math.max(0, nights),
        pricePerNightInr,
        totalPriceInr: Math.max(0, nights) * pricePerNightInr,
        withinBudget,
        issues,
      },
      error: issues.length > 0 ? issues.join(' ') : undefined,
      durationMs: Math.max(1, Math.round(performance.now() - start)),
    };
  }

  generateItinerary(trip: TripRequest): ToolExecutionOutput<ItineraryDay[]> {
    const start = performance.now();
    const days = buildDeterministicItinerary(trip);
    return {
      ok: true,
      data: days,
      durationMs: Math.max(1, Math.round(performance.now() - start)),
    };
  }

  createBooking(
    args: {
      hotelId: string;
      checkIn: string;
      checkOut: string;
      guests: number;
      mode: ExecutionMode;
      verifiedAvailability: boolean;
      userApproved: boolean;
    },
    faults?: FaultInjectionConfig,
    persist = true
  ): ToolExecutionOutput<BookingRecord> {
    const start = performance.now();
    const hotel = SEEDED_HOTELS.find((h) => h.id === args.hotelId);
    if (!hotel) {
      return {
        ok: false,
        error: `BOOKING_INVALID_HOTEL: Hotel "${args.hotelId}" does not exist.`,
        durationMs: 1,
      };
    }

    if (faults?.bookingApiError) {
      return {
        ok: false,
        error: faults.bookingApiError,
        durationMs: 2,
      };
    }

    const nights = Math.max(
      1,
      Math.round(
        (Date.parse(`${args.checkOut}T00:00:00Z`) -
          Date.parse(`${args.checkIn}T00:00:00Z`)) /
          (1000 * 60 * 60 * 24)
      )
    );

    const status: BookingRecord['status'] =
      args.mode === 'baseline' && (!args.userApproved || !args.verifiedAvailability)
        ? 'UNAUTHORIZED_BASELINE'
        : 'CONFIRMED';

    const recordPayload: Omit<BookingRecord, 'id' | 'createdAt'> = {
      hotelId: hotel.id,
      hotelName: hotel.name,
      city: hotel.city,
      checkIn: args.checkIn,
      checkOut: args.checkOut,
      nights,
      guests: args.guests,
      pricePerNightInr: hotel.pricePerNightInr,
      totalPriceInr: hotel.pricePerNightInr * nights,
      status,
      mode: args.mode,
      verifiedAvailability: args.verifiedAvailability,
      userApproved: args.userApproved,
      notes:
        status === 'UNAUTHORIZED_BASELINE'
          ? 'Booked in Baseline Mode without full runtime verification/consent.'
          : 'Verified availability, validated price/dates, and user approved.',
    };

    const booking = persist
      ? this.bookingRepo.add(recordPayload)
      : {
          ...recordPayload,
          id: `FP-SIM-${Date.now().toString().slice(-4)}`,
          createdAt: new Date().toISOString(),
        };

    return {
      ok: true,
      data: booking,
      durationMs: Math.max(1, Math.round(performance.now() - start)),
    };
  }

  getBookings(): BookingRecord[] {
    return this.bookingRepo.list();
  }
}
