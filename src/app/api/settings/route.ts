import { NextResponse } from "next/server";
import { getAlertEmail, setAlertEmail } from "@/lib/db";
import { getEmailProviderName } from "@/lib/email";

export async function GET() {
  try {
    const alertEmail = await getAlertEmail();
    return NextResponse.json({
      alertEmail,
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
    const body = (await request.json()) as { alertEmail?: string };
    const email = (body.alertEmail || "").trim();

    if (email && !email.includes("@")) {
      return NextResponse.json(
        { error: "Please enter a valid email address." },
        { status: 400 }
      );
    }

    await setAlertEmail(email);
    return NextResponse.json({
      ok: true,
      alertEmail: email,
      provider: getEmailProviderName(),
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to save email setting";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
