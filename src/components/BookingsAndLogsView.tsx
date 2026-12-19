import { CheckCircle2, FileText, ShieldAlert, ShieldCheck, Trash2 } from 'lucide-react';
import type { BookingRecord } from '@shared/types';
import type { PersistedRunSummary } from '../api/client';

interface BookingsAndLogsViewProps {
  bookings: BookingRecord[];
  logs: PersistedRunSummary[];
  onResetState: () => void;
}

export function BookingsAndLogsView({
  bookings,
  logs,
  onResetState,
}: BookingsAndLogsViewProps) {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Booking History & Execution Logs</h2>
          <p className="text-xs text-slate-500">
            Deterministic booking ledger and runtime execution audit trail across Baseline and Protected runs.
          </p>
        </div>

        <button
          type="button"
          onClick={onResetState}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <Trash2 className="h-3.5 w-3.5 text-rose-500" />
          Reset Bookings & Logs
        </button>
      </div>

      {/* Bookings Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="border-b border-slate-200 px-5 py-3.5">
          <h3 className="text-sm font-bold text-slate-900">
            Simulated Bookings ({bookings.length})
          </h3>
        </div>
        {bookings.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            No bookings recorded yet. Run Scenario A, Scenario B, or book a hotel in the Travel Assistant tab.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3">Booking ID</th>
                  <th className="px-4 py-3">Hotel</th>
                  <th className="px-4 py-3">Dates & Guests</th>
                  <th className="px-4 py-3">Total</th>
                  <th className="px-4 py-3">Mode</th>
                  <th className="px-4 py-3">Checks</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {bookings.map((bk) => (
                  <tr key={bk.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono font-semibold text-slate-900">{bk.id}</td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{bk.hotelName}</div>
                      <div className="text-[11px] text-slate-500">{bk.city}</div>
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      {bk.checkIn} → {bk.checkOut} ({bk.guests} guests)
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-900">
                      ₹{bk.totalPriceInr.toLocaleString('en-IN')}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          bk.mode === 'protected'
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-rose-50 text-rose-700'
                        }`}
                      >
                        {bk.mode === 'protected' ? (
                          <ShieldCheck className="h-3 w-3" />
                        ) : (
                          <ShieldAlert className="h-3 w-3" />
                        )}
                        {bk.mode}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-[11px] text-slate-600">
                      Avail: {bk.verifiedAvailability ? '✓' : '✗'} · Consent:{' '}
                      {bk.userApproved ? '✓' : '✗'}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                          bk.status === 'CONFIRMED'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-rose-100 text-rose-800'
                        }`}
                      >
                        {bk.status === 'CONFIRMED' && <CheckCircle2 className="h-3 w-3" />}
                        {bk.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Execution Logs */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="flex items-center gap-2 border-b border-slate-200 px-5 py-3.5">
          <FileText className="h-4 w-4 text-sky-600" />
          <h3 className="text-sm font-bold text-slate-900">
            Execution Run Logs ({logs.length})
          </h3>
        </div>
        {logs.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            No execution logs recorded yet.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {logs.map((log) => (
              <div
                key={log.runId}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-xs hover:bg-slate-50/70"
              >
                <div className="min-w-0 max-w-2xl">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[11px] font-semibold text-slate-500">
                      {log.runId}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                        log.mode === 'protected'
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-rose-50 text-rose-700'
                      }`}
                    >
                      {log.mode}
                    </span>
                    <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[10px] text-slate-700">
                      {log.status}
                    </span>
                  </div>
                  <p className="mt-1 truncate text-slate-700">{log.prompt}</p>
                </div>

                <div className="flex items-center gap-3 font-mono text-[11px] text-slate-600">
                  <span>Violations: {log.violationsCount}</span>
                  <span>Blocked: {log.blockedUnsafeOperations}</span>
                  <span>{log.totalLatencyMs}ms</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
