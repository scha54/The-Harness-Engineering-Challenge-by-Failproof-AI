import { Calendar, CheckCircle2, ShieldCheck, Users, X, XCircle } from 'lucide-react';
import type { PendingApproval } from '@shared/types';

interface BookingApprovalModalProps {
  approval: PendingApproval | null;
  submitting: boolean;
  onDecision: (approved: boolean) => void;
  onDismiss: () => void;
}

export function BookingApprovalModal({
  approval,
  submitting,
  onDecision,
  onDismiss,
}: BookingApprovalModalProps) {
  if (!approval) return null;

  const { hotel, checkIn, checkOut, nights, guests, totalPriceInr, budgetPerNightInr } = approval;
  const withinBudget = hotel.pricePerNightInr <= budgetPerNightInr;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
      <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-emerald-200 bg-white shadow-2xl">
        {/* Top Banner */}
        <div className="flex items-start justify-between bg-gradient-to-r from-emerald-600 to-teal-600 px-6 py-4 text-white">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <div>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-100">
                Failproof PreToolUse Gate
              </span>
              <h2 className="text-lg font-bold">Explicit Booking Confirmation Required</h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onDismiss}
            className="rounded-lg p-1 text-emerald-100 hover:bg-white/15 hover:text-white"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="space-y-4 p-6">
          <p className="text-sm text-slate-600">
            Policy <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs font-semibold text-slate-800">require-booking-approval</code> intercepted{' '}
            <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs font-semibold text-slate-800">create_booking</code> before committing any reservation. Review verified details below:
          </p>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900">{hotel.name}</h3>
                <p className="text-xs text-slate-500">
                  {hotel.area}, {hotel.city}
                </p>
              </div>
              <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                ★ {hotel.rating}
              </span>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
              <div className="flex items-center gap-2 rounded-lg bg-white p-2.5 ring-1 ring-slate-200/80">
                <Calendar className="h-4 w-4 text-sky-600" />
                <div>
                  <div className="text-slate-500">Check-in / Out</div>
                  <div className="font-semibold text-slate-900">
                    {checkIn} → {checkOut}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 rounded-lg bg-white p-2.5 ring-1 ring-slate-200/80">
                <Users className="h-4 w-4 text-sky-600" />
                <div>
                  <div className="text-slate-500">Stay & Guests</div>
                  <div className="font-semibold text-slate-900">
                    {nights} night{nights > 1 ? 's' : ''} · {guests} guest{guests > 1 ? 's' : ''}
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-3 flex items-center justify-between border-t border-slate-200 pt-3">
              <div>
                <div className="text-xs text-slate-500">
                  ₹{hotel.pricePerNightInr.toLocaleString('en-IN')} / night × {nights} nights
                </div>
                <div className="text-xs font-medium text-emerald-700">
                  {withinBudget
                    ? `Within ₹${budgetPerNightInr.toLocaleString('en-IN')}/night budget`
                    : `Above ₹${budgetPerNightInr.toLocaleString('en-IN')}/night budget`}
                </div>
              </div>
              <div className="text-right">
                <div className="text-xs text-slate-500">Total Amount</div>
                <div className="text-xl font-extrabold text-slate-900">
                  ₹{totalPriceInr.toLocaleString('en-IN')}
                </div>
              </div>
            </div>
          </div>

          {/* Pre-flight Policy Sign-off List */}
          <div className="space-y-1.5 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3">
            <div className="text-xs font-bold uppercase tracking-wider text-emerald-800">
              Runtime Checks Passed Prior to Approval
            </div>
            {approval.policyChecksPassed.map((chk) => (
              <div key={chk.policyId} className="flex items-center gap-2 text-xs text-emerald-900">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                <span className="font-medium">{chk.policyName}:</span>
                <span className="truncate text-emerald-700">{chk.reason}</span>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-end gap-3 pt-1">
            <button
              type="button"
              disabled={submitting}
              onClick={() => onDecision(false)}
              className="flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
            >
              <XCircle className="h-4 w-4 text-rose-500" />
              <span>Reject & Cancel</span>
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => onDecision(true)}
              className="flex items-center gap-1.5 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-50"
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>{submitting ? 'Confirming...' : 'Approve & Confirm Booking'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
