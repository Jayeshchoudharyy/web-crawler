export default function TestLabPaymentExpiredPage() {
  return (
    <div className="mx-auto max-w-xl px-4 py-16 text-center">
      <span className="rounded-full bg-rose-100 px-3 py-1 text-xs font-semibold text-rose-800">
        Simulated Gateway Failure
      </span>
      <h1 className="mt-4 text-2xl font-bold text-slate-900">
        This payment link has expired
      </h1>
      <p className="mt-2 text-sm text-slate-600">
        The checkout session is no longer available. Your crawler should detect
        this message even though the HTTP status is 200!
      </p>
    </div>
  );
}
