import { NextResponse } from "next/server";
import { createTarget, listTargets } from "@/lib/db";
import type { CreateTargetInput } from "@/types/crawler";

export async function GET() {
  try {
    const targets = await listTargets(false);
    return NextResponse.json(
      { targets },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load targets";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as Partial<CreateTargetInput>;

    if (!body.name?.trim() || !body.url?.trim()) {
      return NextResponse.json(
        { error: "Target name and URL are required." },
        { status: 400 }
      );
    }

    try {
      const parsed = new URL(body.url.trim());
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        throw new Error("Invalid protocol");
      }
    } catch {
      return NextResponse.json(
        { error: "Please enter a valid http:// or https:// URL." },
        { status: 400 }
      );
    }

    const id = await createTarget({
      name: body.name,
      url: body.url,
      category: body.category,
      expected_statuses: body.expected_statuses || "200,201",
      check_buttons: body.check_buttons ?? true,
      check_same_button_link: body.check_same_button_link ?? true,
      expected_button_link: body.expected_button_link,
      button_selector: body.button_selector,
      check_timers: body.check_timers ?? true,
      timer_selector: body.timer_selector,
      check_payment_links: body.check_payment_links ?? true,
      payment_selector: body.payment_selector,
      required_text: body.required_text,
    });

    return NextResponse.json({ id }, { status: 201 });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to create target";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
