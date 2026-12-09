"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

export default function TestLabHealthyPage() {
  const [secondsLeft, setSecondsLeft] = useState(599);

  useEffect(() => {
    const id = setInterval(() => {
      setSecondsLeft((prev) => (prev > 1 ? prev - 1 : 599));
    }, 1000);
    return () => clearInterval(id);
  }, []);

  const mins = String(Math.floor(secondsLeft / 60)).padStart(2, "0");
  const secs = String(secondsLeft % 60).padStart(2, "0");

  return (
    <div className="mx-auto max-w-2xl px-4 py-14">
      <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-800">
        Test Lab • Healthy Page (200 OK)
      </span>
      <h1 className="mt-4 text-3xl font-bold text-slate-900">
        Flash Offer Checkout (Healthy)
      </h1>
      <p className="mt-2 text-sm text-slate-600">
        All CTA buttons on this page point to the exact same checkout URL, the
        timer ticks every second, and the payment link returns 200 OK.
      </p>

      <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-6">
        <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
          Offer Expires In
        </p>
        <p
          data-timer="true"
          className="mt-1 font-mono text-3xl font-bold text-emerald-700"
        >
          00:{mins}:{secs}
        </p>

        <div className="mt-6 flex flex-wrap gap-3">
          <Link
            href="/test-lab/checkout-ok"
            data-payment-link="true"
            className="btn rounded-full bg-slate-900 px-6 py-3 text-sm font-semibold text-white hover:bg-slate-800"
          >
            Pay Now ($49)
          </Link>
          <Link
            href="/test-lab/checkout-ok"
            data-payment-link="true"
            className="btn rounded-full border border-slate-300 px-5 py-3 text-sm font-semibold text-slate-800 hover:bg-slate-50"
          >
            Claim Offer Now
          </Link>
        </div>
      </div>
    </div>
  );
}
