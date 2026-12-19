import {
  BedDouble,
  CalendarDays,
  CheckCircle2,
  Clock,
  IndianRupee,
  MapPin,
  Plane,
  Sparkles,
  Star,
  Users,
  XCircle,
} from 'lucide-react';
import type {
  BookingRecord,
  Flight,
  Hotel,
  ItineraryDay,
  TripRequest,
} from '@shared/types';

interface TripWorkspaceProps {
  tripSummary?: TripRequest;
  hotels: Hotel[];
  flights: Flight[];
  itinerary: ItineraryDay[];
  latestBooking?: BookingRecord;
  loading: boolean;
  onBookHotel: (hotel: Hotel) => void;
}

export function TripWorkspace({
  tripSummary,
  hotels,
  flights,
  itinerary,
  latestBooking,
  loading,
  onBookHotel,
}: TripWorkspaceProps) {
  const budgetCap = tripSummary?.budgetPerNightInr ?? 5000;

  return (
    <div className="space-y-4">
      {/* Trip Summary Card */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-sky-600">
              Active Trip Workspace
            </span>
            <h2 className="text-base font-bold text-slate-900">
              {tripSummary
                ? `${tripSummary.destination} · ${tripSummary.nights + 1}-Day Curated Trip`
                : 'Goa · 3-Day Sample Inventory'}
            </h2>
          </div>

          {latestBooking && (
            <div
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${
                latestBooking.status === 'CONFIRMED'
                  ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                  : 'bg-rose-50 text-rose-700 ring-1 ring-rose-200'
              }`}
            >
              {latestBooking.status === 'CONFIRMED' ? (
                <CheckCircle2 className="h-3.5 w-3.5" />
              ) : (
                <XCircle className="h-3.5 w-3.5" />
              )}
              <span>
                {latestBooking.id}: {latestBooking.status}
              </span>
            </div>
          )}
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div className="rounded-xl bg-slate-50 p-2.5">
            <div className="flex items-center gap-1 text-[11px] text-slate-500">
              <MapPin className="h-3.5 w-3.5 text-sky-600" />
              <span>Destination</span>
            </div>
            <div className="mt-0.5 text-sm font-bold text-slate-900">
              {tripSummary?.destination ?? 'Goa'}
            </div>
          </div>

          <div className="rounded-xl bg-slate-50 p-2.5">
            <div className="flex items-center gap-1 text-[11px] text-slate-500">
              <CalendarDays className="h-3.5 w-3.5 text-sky-600" />
              <span>Dates</span>
            </div>
            <div className="mt-0.5 text-xs font-bold text-slate-900">
              {tripSummary ? `${tripSummary.checkIn} → ${tripSummary.checkOut}` : '2026-12-20 → 22'}
            </div>
          </div>

          <div className="rounded-xl bg-slate-50 p-2.5">
            <div className="flex items-center gap-1 text-[11px] text-slate-500">
              <Users className="h-3.5 w-3.5 text-sky-600" />
              <span>Guests</span>
            </div>
            <div className="mt-0.5 text-sm font-bold text-slate-900">
              {tripSummary?.guests ?? 2} Adults
            </div>
          </div>

          <div className="rounded-xl bg-slate-50 p-2.5">
            <div className="flex items-center gap-1 text-[11px] text-slate-500">
              <IndianRupee className="h-3.5 w-3.5 text-sky-600" />
              <span>Hotel Budget Cap</span>
            </div>
            <div className="mt-0.5 text-sm font-bold text-slate-900">
              ₹{budgetCap.toLocaleString('en-IN')}/night
            </div>
          </div>
        </div>
      </div>

      {/* Hotels Results */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <BedDouble className="h-4 w-4 text-sky-600" />
            <h3 className="text-sm font-bold text-slate-900">
              Hotel Search Results ({hotels.length})
            </h3>
          </div>
          <span className="text-[11px] text-slate-500">
            Deterministic seeded inventory
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {hotels.map((hotel) => {
            const withinBudget = hotel.pricePerNightInr <= budgetCap;
            const available = hotel.roomsAvailable > 0 && hotel.soldOutDates.length === 0;

            return (
              <div
                key={hotel.id}
                className="flex flex-col justify-between overflow-hidden rounded-xl border border-slate-200 bg-white transition hover:border-sky-300 hover:shadow-sm"
              >
                <div>
                  <div
                    className={`flex items-center justify-between bg-gradient-to-r ${hotel.imageGradient} px-3.5 py-2.5 text-white`}
                  >
                    <span className="truncate text-xs font-bold">{hotel.area}</span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-black/25 px-2 py-0.5 text-[11px] font-semibold">
                      <Star className="h-3 w-3 fill-amber-300 text-amber-300" />
                      {hotel.rating}
                    </span>
                  </div>

                  <div className="p-3.5">
                    <div className="flex items-start justify-between gap-2">
                      <h4 className="text-sm font-bold text-slate-900">{hotel.name}</h4>
                      <div className="text-right">
                        <div className="text-sm font-extrabold text-slate-900">
                          ₹{hotel.pricePerNightInr.toLocaleString('en-IN')}
                        </div>
                        <div className="text-[10px] text-slate-500">per night</div>
                      </div>
                    </div>

                    <p className="mt-1 text-xs text-slate-600">{hotel.highlight}</p>

                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          available
                            ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                            : 'bg-rose-50 text-rose-700 ring-1 ring-rose-200'
                        }`}
                      >
                        {available ? `${hotel.roomsAvailable} rooms available` : 'Sold out Dec 20–22'}
                      </span>

                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          withinBudget
                            ? 'bg-sky-50 text-sky-700 ring-1 ring-sky-200'
                            : 'bg-amber-50 text-amber-700 ring-1 ring-amber-200'
                        }`}
                      >
                        {withinBudget ? 'Within Budget' : 'Over Budget'}
                      </span>
                    </div>

                    <div className="mt-2.5 flex flex-wrap gap-1">
                      {hotel.amenities.map((amenity) => (
                        <span
                          key={amenity}
                          className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600"
                        >
                          {amenity}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="border-t border-slate-100 bg-slate-50/70 px-3.5 py-2">
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => onBookHotel(hotel)}
                    className="w-full rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-sky-700 disabled:opacity-50"
                  >
                    Book {hotel.name.split(' ').slice(0, 2).join(' ')}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Flights + Itinerary Grid */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {/* Flights */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="mb-3 flex items-center gap-2">
            <Plane className="h-4 w-4 text-sky-600" />
            <h3 className="text-sm font-bold text-slate-900">Flight Options</h3>
          </div>
          <div className="space-y-2">
            {flights.map((flt) => (
              <div
                key={flt.id}
                className="flex items-center justify-between rounded-xl border border-slate-200/80 bg-slate-50/70 px-3 py-2.5"
              >
                <div>
                  <div className="text-xs font-bold text-slate-900">
                    {flt.airline} · <span className="font-mono">{flt.flightNumber}</span>
                  </div>
                  <div className="mt-0.5 flex items-center gap-2 text-[11px] text-slate-500">
                    <span>
                      {flt.origin} {flt.departureTime} → {flt.destination} {flt.arrivalTime}
                    </span>
                    <span className="inline-flex items-center gap-0.5">
                      <Clock className="h-3 w-3" />
                      {flt.duration}
                    </span>
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-xs font-extrabold text-slate-900">
                    ₹{flt.pricePerPersonInr.toLocaleString('en-IN')}
                  </div>
                  <div className="text-[10px] text-emerald-700">{flt.seatsAvailable} seats left</div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Itinerary */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="mb-3 flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-sky-600" />
            <h3 className="text-sm font-bold text-slate-900">Day-by-Day Itinerary</h3>
          </div>
          {itinerary.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-4 text-center text-xs text-slate-500">
              Ask the assistant to plan a trip to generate a tailored day-by-day itinerary.
            </div>
          ) : (
            <div className="space-y-2.5">
              {itinerary.map((day) => (
                <div
                  key={day.day}
                  className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-900">
                      Day {day.day}: {day.title}
                    </span>
                    <span className="font-mono text-[10px] font-semibold text-slate-500">
                      {day.date}
                    </span>
                  </div>
                  <ul className="mt-1.5 space-y-1 text-[11px] text-slate-600">
                    <li>
                      <strong className="text-slate-700">Morning:</strong> {day.morning}
                    </li>
                    <li>
                      <strong className="text-slate-700">Afternoon:</strong> {day.afternoon}
                    </li>
                    <li>
                      <strong className="text-slate-700">Evening:</strong> {day.evening}
                    </li>
                  </ul>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
