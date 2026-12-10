import { NextResponse } from "next/server";
import {
  getAlertEmail,
  getPerfThresholdMs,
  getRequestTimeoutMs,
  setAlertEmail,
  setPerfThresholdMs,
  setRequestTimeoutMs,
} from "@/lib/db";
import { getEmailProviderName } from "@/lib/email";

export async function GET() {
  try {
    const [alertEmail, perfThresholdMs, requestTimeoutMs] = await Promise.all([
      getAlertEmail(),
      getPerfThresholdMs(),
      getRequestTimeoutMs(),
    ]);
    return NextResponse.json({
      alertEmail,
      perfThresholdMs,
      requestTimeoutMs,
      provider: getEmailProviderName(),
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load settings";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      alertEmail?: string;
      perfThresholdMs?: number;
      requestTimeoutMs?: number;
    };

    if (body.alertEmail !== undefined) {
      const email = (body.alertEmail || "").trim();
      if (email && !email.includes("@")) {
        return NextResponse.json(
          { error: "Please enter a valid email address." },
          { status: 400 }
        );
      }
      await setAlertEmail(email);
    }

    if (body.perfThresholdMs !== undefined) {
      const ms = Number(body.perfThresholdMs);
      if (Number.isNaN(ms) || ms < 200 || ms > 30000) {
        return NextResponse.json(
          { error: "Slow threshold must be between 200ms and 30000ms." },
          { status: 400 }
        );
      }
      await setPerfThresholdMs(ms);
    }

    if (body.requestTimeoutMs !== undefined) {
      const ms = Number(body.requestTimeoutMs);
      if (Number.isNaN(ms) || ms < 2000 || ms > 30000) {
        return NextResponse.json(
          { error: "Request timeout must be between 2000ms and 30000ms." },
          { status: 400 }
        );
      }
      await setRequestTimeoutMs(ms);
    }

    const [alertEmail, perfThresholdMs, requestTimeoutMs] = await Promise.all([
      getAlertEmail(),
      getPerfThresholdMs(),
      getRequestTimeoutMs(),
    ]);

    return NextResponse.json({
      ok: true,
      alertEmail,
      perfThresholdMs,
      requestTimeoutMs,
      provider: getEmailProviderName(),
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to save settings";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
