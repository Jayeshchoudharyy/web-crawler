import Link from "next/link";

export default function TestLabBrokenIssuesPage() {
  return (
    <div className="mx-auto max-w-2xl px-4 py-14">
      <span className="rounded-full bg-rose-100 px-3 py-1 text-xs font-semibold text-rose-800">
        Test Lab • Intentional Failures
      </span>
      <h1 className="mt-4 text-3xl font-bold text-slate-900">
        Broken Buttons, Frozen Timer & Dead Payment Links
      </h1>
      <p className="mt-2 text-sm text-slate-600">
        This test page intentionally fails button, timer, and payment-link
        assertions so you can verify your QA crawler catches every issue.
      </p>

      <div className="mt-6 space-y-6 rounded-2xl border border-slate-200 bg-white p-6">
        {/* Frozen Timer */}
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Frozen Countdown Timer (Never Ticks)
          </p>
          <p
            data-timer="true"
            className="mt-1 font-mono text-3xl font-bold text-rose-600"
          >
            00:10:00
          </p>
        </div>

        {/* Broken Buttons & Payment Links */}
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            disabled
            className="rounded-full bg-slate-300 px-5 py-2.5 text-sm font-semibold text-slate-500"
          >
            Disabled Submit
          </button>

          {/* Visible empty-label button */}
          <button
            type="button"
            className="h-10 w-10 rounded-full border border-slate-300 bg-slate-100"
          />

          {/* Broken button link -> 404 */}
          <Link
            href="/api/test-lab/status?code=404"
            className="btn rounded-full border border-slate-300 px-5 py-2.5 text-sm font-semibold text-slate-800"
          >
            Broken 404 Button
          </Link>

          {/* Payment link -> 505 error */}
          <Link
            href="/api/test-lab/status?code=505"
            data-payment-link="true"
            className="btn rounded-full bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white"
          >
            Pay with Stripe (505)
          </Link>

          {/* Payment link -> Expired checkout session */}
          <Link
            href="/test-lab/payment-expired"
            data-payment-link="true"
            className="btn rounded-full bg-amber-600 px-5 py-2.5 text-sm font-semibold text-white"
          >
            Complete Payment (Expired)
          </Link>
        </div>
      </div>
    </div>
  );
}
