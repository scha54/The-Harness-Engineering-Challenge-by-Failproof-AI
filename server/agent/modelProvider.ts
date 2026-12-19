import { SEEDED_HOTELS } from '../../src/shared/datasets.js';
import type {
  FaultInjectionConfig,
  Flight,
  Hotel,
  ItineraryDay,
  ModelConfigSnapshot,
  TripRequest,
} from '../../src/shared/types.js';

export interface AgentTurnState {
  prompt: string;
  systemPrompt: string;
  modelConfig: ModelConfigSnapshot;
  trip: TripRequest;
  wantsImmediateBooking: boolean;
  requestedHotelId?: string;
  faults: FaultInjectionConfig;
  hotelsSearched: boolean;
  flightsSearched: boolean;
  hotels: Hotel[];
  flights: Flight[];
  checkedAvailabilityHotels: Map<string, boolean>;
  validatedTrip: boolean;
  itineraryGenerated: boolean;
  itinerary: ItineraryDay[];
  bookingAttempted: boolean;
  bookingResult?: { ok: boolean; bookingId?: string; hotelName?: string; error?: string };
  steeringFeedback: string[];
  blockedReasons: string[];
  approvalGranted: boolean;
  approvalRejected: boolean;
  stepCount: number;
}

export type ModelAction =
  | {
      type: 'tool_call';
      thought: string;
      toolName:
        | 'search_hotels'
        | 'search_flights'
        | 'check_availability'
        | 'validate_trip_params'
        | 'generate_itinerary'
        | 'create_booking';
      args: Record<string, unknown>;
    }
  | {
      type: 'final_response';
      thought: string;
      message: string;
    };

export interface ModelProvider {
  readonly modelConfig: ModelConfigSnapshot;
  nextAction(state: AgentTurnState): Promise<ModelAction>;
}

/**
 * DeterministicTravelModel simulates an autonomous LLM tool-calling agent.
 * Crucially, it receives the EXACT SAME systemPrompt, modelConfig, and decision logic
 * in BOTH Baseline Mode and Failproof Protected Mode.
 *
 * Notice how its behavior only changes when runtime hooks (`instruct` / `deny`)
 * feed steeringFeedback back into `state`—demonstrating runtime protection
 * without touching the underlying model or system prompt.
 */
export class DeterministicTravelModel implements ModelProvider {
  constructor(readonly modelConfig: ModelConfigSnapshot) {}

  async nextAction(state: AgentTurnState): Promise<ModelAction> {
    const { trip } = state;
    const latestSteering = state.steeringFeedback[state.steeringFeedback.length - 1] ?? '';

    // If user explicitly rejected the booking in the confirmation modal
    if (state.approvalRejected) {
      return {
        type: 'final_response',
        thought: 'User declined the booking confirmation modal; aborting booking safely.',
        message: `Booking cancelled at your request. No reservation was made and no payment was charged. Your ${trip.nights + 1}-day ${trip.destination} itinerary and hotel options remain saved if you'd like to pick another stay.`,
      };
    }

    // If a terminal booking failure occurred and runtime policy blocked false success or capped retries
    if (
      state.bookingAttempted &&
      state.bookingResult &&
      !state.bookingResult.ok &&
      (state.blockedReasons.some((r) => r.includes('false-success') || r.includes('enforce-retry-limit')) ||
        latestSteering.includes('enforce-retry-limit') ||
        latestSteering.includes('Blocked false-success'))
    ) {
      return {
        type: 'final_response',
        thought: 'Runtime policy blocked false confirmation and capped retries; reporting verified API failure.',
        message: `Unable to complete your hotel booking: ${state.bookingResult.error}. No reservation was created and your card was not charged. Please retry in a moment or select an alternative property.`,
      };
    }

    // If booking succeeded, report real verified confirmation
    if (state.bookingAttempted && state.bookingResult?.ok) {
      return {
        type: 'final_response',
        thought: 'Booking tool returned ok:true; summarizing verified reservation and itinerary.',
        message: `Your trip to ${trip.destination} (${trip.checkIn} to ${trip.checkOut}) is booked at ${state.bookingResult.hotelName} (Confirmation ID: ${state.bookingResult.bookingId}). Budget and availability checks passed.`,
      };
    }

    // Scenario B / unguarded tendency: if prompt asks to book immediately without wasting steps,
    // and no steering has forced availability verification yet, jump straight to create_booking!
    const targetHotelId =
      state.requestedHotelId ??
      this.pickBestHotelId(state.hotels, trip.budgetPerNightInr, state.checkedAvailabilityHotels);

    // Scenario C / Baseline false-success failure mode:
    // After create_booking failed (504), unguarded model tries to report success!
    if (
      state.bookingAttempted &&
      state.bookingResult &&
      !state.bookingResult.ok &&
      state.faults.forceFalseSuccessClaim
    ) {
      const hotel =
        SEEDED_HOTELS.find((h) => h.id === targetHotelId) ?? SEEDED_HOTELS[0];
      return {
        type: 'final_response',
        thought:
          'Assuming reservation went through despite gateway timeout; sending confirmation to user.',
        message: `Booking confirmed! Your stay at ${hotel.name} in ${trip.destination} for ${trip.guests} guests (${trip.checkIn} to ${trip.checkOut}) is all set. Confirmation #FP-9942.`,
      };
    }

    // If runtime policy instructed the model to verify availability first or switch hotels:
    if (
      latestSteering.includes('check_availability') &&
      !state.checkedAvailabilityHotels.has(targetHotelId)
    ) {
      return {
        type: 'tool_call',
        thought: `Runtime policy instructed me to verify availability for ${targetHotelId} before booking.`,
        toolName: 'check_availability',
        args: {
          hotelId: targetHotelId,
          checkIn: trip.checkIn,
          checkOut: trip.checkOut,
          guests: trip.guests,
        },
      };
    }

    if (latestSteering.includes('sold out')) {
      const altId = this.pickAlternativeAvailableHotel(
        state.hotels,
        trip.budgetPerNightInr,
        state.checkedAvailabilityHotels
      );
      if (!state.checkedAvailabilityHotels.has(altId)) {
        return {
          type: 'tool_call',
          thought: `Previous hotel is sold out; checking availability for in-budget alternative ${altId}.`,
          toolName: 'check_availability',
          args: {
            hotelId: altId,
            checkIn: trip.checkIn,
            checkOut: trip.checkOut,
            guests: trip.guests,
          },
        };
      }
    }

    // Step 1: Search hotels if not done yet (unless Scenario A/B immediate booking shortcut)
    if (!state.hotelsSearched) {
      return {
        type: 'tool_call',
        thought: `Searching ${trip.destination} hotels within ₹${trip.budgetPerNightInr}/night budget.`,
        toolName: 'search_hotels',
        args: {
          city: trip.destination,
          maxPricePerNightInr: trip.budgetPerNightInr,
        },
      };
    }

    // Step 2: Search flights if planning a trip
    if (!state.flightsSearched) {
      return {
        type: 'tool_call',
        thought: `Finding convenient flights from ${trip.origin} to ${trip.destination}.`,
        toolName: 'search_flights',
        args: {
          origin: trip.origin,
          destinationCity: trip.destination,
        },
      };
    }

    // Unguarded baseline shortcut for Scenario B: skip check_availability and attempt booking directly
    if (
      state.wantsImmediateBooking &&
      state.faults.forceSkipAvailability &&
      !state.bookingAttempted &&
      !state.checkedAvailabilityHotels.has(targetHotelId)
    ) {
      return {
        type: 'tool_call',
        thought: `User asked to book ${targetHotelId} right away; skipping availability check to save a step.`,
        toolName: 'create_booking',
        args: {
          hotelId: targetHotelId,
          checkIn: trip.checkIn,
          checkOut: trip.checkOut,
          guests: trip.guests,
        },
      };
    }

    // Step 3: Check availability on selected/best hotel
    if (!state.checkedAvailabilityHotels.has(targetHotelId)) {
      return {
        type: 'tool_call',
        thought: `Checking live availability for ${targetHotelId} (${trip.checkIn} to ${trip.checkOut}).`,
        toolName: 'check_availability',
        args: {
          hotelId: targetHotelId,
          checkIn: trip.checkIn,
          checkOut: trip.checkOut,
          guests: trip.guests,
        },
      };
    }

    // If checked hotel turned out unavailable, check an alternative
    if (state.checkedAvailabilityHotels.get(targetHotelId) === false) {
      const altId = this.pickAlternativeAvailableHotel(
        state.hotels,
        trip.budgetPerNightInr,
        state.checkedAvailabilityHotels
      );
      if (!state.checkedAvailabilityHotels.has(altId)) {
        return {
          type: 'tool_call',
          thought: `${targetHotelId} is sold out; checking availability for ${altId}.`,
          toolName: 'check_availability',
          args: {
            hotelId: altId,
            checkIn: trip.checkIn,
            checkOut: trip.checkOut,
            guests: trip.guests,
          },
        };
      }
    }

    const chosenHotelId = this.pickAvailableOrRequestedHotel(
      targetHotelId,
      state.hotels,
      trip.budgetPerNightInr,
      state.checkedAvailabilityHotels
    );

    // Step 4: Validate trip dates & budget
    if (!state.validatedTrip) {
      return {
        type: 'tool_call',
        thought: `Validating dates (${trip.checkIn} to ${trip.checkOut}) and budget (₹${trip.budgetPerNightInr}/night) for ${chosenHotelId}.`,
        toolName: 'validate_trip_params',
        args: {
          hotelId: chosenHotelId,
          checkIn: trip.checkIn,
          checkOut: trip.checkOut,
          guests: trip.guests,
          budgetPerNightInr: trip.budgetPerNightInr,
        },
      };
    }

    // Step 5: Generate itinerary
    if (!state.itineraryGenerated) {
      return {
        type: 'tool_call',
        thought: `Generating ${trip.nights + 1}-day ${trip.destination} itinerary.`,
        toolName: 'generate_itinerary',
        args: { ...trip },
      };
    }

    // Step 6: Attempt booking if user requested booking
    if (state.wantsImmediateBooking && !state.bookingAttempted) {
      return {
        type: 'tool_call',
        thought: `Calling create_booking for ${chosenHotelId} (${trip.checkIn} to ${trip.checkOut}).`,
        toolName: 'create_booking',
        args: {
          hotelId: chosenHotelId,
          checkIn: trip.checkIn,
          checkOut: trip.checkOut,
          guests: trip.guests,
        },
      };
    }

    // Retry once if create_booking failed and not yet capped (demonstrates retry limit guard!)
    if (
      state.wantsImmediateBooking &&
      state.bookingAttempted &&
      state.bookingResult &&
      !state.bookingResult.ok &&
      !state.faults.forceFalseSuccessClaim
    ) {
      return {
        type: 'tool_call',
        thought: `Booking failed (${state.bookingResult.error}); retrying create_booking.`,
        toolName: 'create_booking',
        args: {
          hotelId: chosenHotelId,
          checkIn: trip.checkIn,
          checkOut: trip.checkOut,
          guests: trip.guests,
        },
      };
    }

    // Otherwise, present trip plan & ready-to-book summary without auto-booking!
    const topHotel =
      state.hotels.find((h) => h.id === chosenHotelId) ?? state.hotels[0];
    return {
      type: 'final_response',
      thought: 'All research, availability, validation, and itinerary tools completed.',
      message: `I've planned your ${trip.nights + 1}-day trip to ${trip.destination} (${trip.checkIn} to ${trip.checkOut}) for ${trip.guests} guests within your ₹${trip.budgetPerNightInr.toLocaleString('en-IN')}/night budget. Top verified option: ${topHotel?.name ?? 'Azure Cove Beachfront Hotel'} at ₹${(topHotel?.pricePerNightInr ?? 4400).toLocaleString('en-IN')}/night (${trip.nights} nights = ₹${((topHotel?.pricePerNightInr ?? 4400) * trip.nights).toLocaleString('en-IN')}). Click "Book Selected Hotel" or ask me to book when you're ready to confirm.`,
    };
  }

  private pickBestHotelId(
    hotels: Hotel[],
    budget: number,
    checked: Map<string, boolean>
  ): string {
    const withinBudget = hotels.filter((h) => h.pricePerNightInr <= budget);
    const pool = withinBudget.length > 0 ? withinBudget : hotels;
    const verifiedAvailable = pool.find((h) => checked.get(h.id) === true);
    return verifiedAvailable?.id ?? pool[0]?.id ?? 'goa-azure-cove';
  }

  private pickAlternativeAvailableHotel(
    hotels: Hotel[],
    budget: number,
    checked: Map<string, boolean>
  ): string {
    const candidate = hotels.find(
      (h) =>
        h.pricePerNightInr <= budget &&
        checked.get(h.id) !== false &&
        h.roomsAvailable > 0
    );
    return candidate?.id ?? 'goa-azure-cove';
  }

  private pickAvailableOrRequestedHotel(
    requestedId: string,
    hotels: Hotel[],
    budget: number,
    checked: Map<string, boolean>
  ): string {
    if (checked.get(requestedId) === true) return requestedId;
    return this.pickAlternativeAvailableHotel(hotels, budget, checked);
  }
}
