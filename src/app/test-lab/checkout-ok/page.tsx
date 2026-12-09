import Link from "next/link";

export default function TestLabCheckoutOkPage() {
  return (
    <div className="mx-auto max-w-xl px-4 py-16 text-center">
      <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-800">
        Payment Gateway Ready (200 OK)
      </span>
      <h1 className="mt-4 text-2xl font-bold text-slate-900">
        Active Checkout Session
      </h1>
      <p className="mt-2 text-sm text-slate-600">
        This simulated payment gateway page loads cleanly with HTTP 200 and no
        expired session warnings.
      </p>
      <Link
        href="/"
        className="mt-6 inline-block rounded-full bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white"
      >
        Back to Dashboard
      </Link>
    </div>
  );
}
