import Link from "next/link";
import { getAllDocumentedStatusCodes } from "@/lib/http-codes";

export default function ErrorCodesPage() {
  const codes = getAllDocumentedStatusCodes();

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-12 sm:px-6">
      <div>
        <span className="rounded-full bg-slate-200 px-3 py-1 text-xs font-semibold text-slate-800">
          HTTP, Gateway & Network Error Matrix
        </span>
        <h1 className="mt-3 text-3xl font-bold tracking-tight text-slate-900">
          All Possible Webpage & Payment-Link Error Codes
        </h1>
        <p className="mt-2 max-w-3xl text-sm text-slate-600">
          Every status code below is automatically recognized, explained in your
          email report, and can be simulated live using{" "}
          <code>/api/test-lab/status?code=XXX</code>.
        </p>
      </div>

      {/* Live Network / Browser Failure Cases */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6">
        <h2 className="text-lg font-bold text-slate-900">
          Non-HTTP Browser, SSL & Page Logic Failures Checked Automatically
        </h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 text-xs">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
            <p className="font-bold text-slate-900">ERR_NAME_NOT_RESOLVED</p>
            <p className="mt-1 text-slate-600">
              Domain DNS expired or typo in URL.
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
            <p className="font-bold text-slate-900">ERR_CONNECTION_REFUSED / TIMED_OUT</p>
            <p className="mt-1 text-slate-600">
              Hosting server offline, crashed, or firewall blocked request.
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
            <p className="font-bold text-slate-900">ERR_CERT_DATE_INVALID</p>
            <p className="mt-1 text-slate-600">
              Expired or invalid SSL/TLS HTTPS certificate.
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
            <p className="font-bold text-slate-900">ERR_TOO_MANY_REDIRECTS</p>
            <p className="mt-1 text-slate-600">
              Infinite HTTP/HTTPS or WordPress redirect loop.
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
            <p className="font-bold text-slate-900">Mismatched / Missing Button Links</p>
            <p className="mt-1 text-slate-600">
              Buttons on the page do not share the same URL, or button is
              disabled/empty.
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
            <p className="font-bold text-slate-900">Frozen / Expired Timer & Expired Payment</p>
            <p className="mt-1 text-slate-600">
              Countdown stuck for 2.5s, reached 00:00, or gateway reports
              &quot;session/link expired&quot;.
            </p>
          </div>
        </div>
      </div>

      {/* HTTP Status Codes Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-600">
            <tr>
              <th className="px-4 py-3">Code</th>
              <th className="px-4 py-3">Title</th>
              <th className="px-4 py-3">What It Means for Your Webpage</th>
              <th className="px-4 py-3">Recommended Fix</th>
              <th className="px-4 py-3 text-right">Simulate</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-xs">
            {codes.map((c) => {
              const badgeClass =
                c.category === "2xx_success"
                  ? "bg-emerald-100 text-emerald-800"
                  : c.category === "3xx_redirect"
                    ? "bg-amber-100 text-amber-800"
                    : "bg-rose-100 text-rose-800";

              return (
                <tr key={c.code} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3">
                    <span
                      className={`rounded-full px-2.5 py-0.5 font-mono font-bold ${badgeClass}`}
                    >
                      {c.code}
                    </span>
                  </td>
                  <td className="px-4 py-3 font-semibold text-slate-900">
                    {c.title}
                  </td>
                  <td className="px-4 py-3 text-slate-600">{c.meaning}</td>
                  <td className="px-4 py-3 text-slate-600">{c.actionHint}</td>
                  <td className="px-4 py-3 text-right">
                    <Link
                      href={`/api/test-lab/status?code=${c.code}`}
                      target="_blank"
                      className="rounded-lg border border-slate-200 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-100"
                    >
                      Test {c.code}
                    </Link>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
