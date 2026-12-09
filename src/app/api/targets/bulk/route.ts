import { NextResponse } from "next/server";
import { bulkUpdateTargets, createTargetsBulk } from "@/lib/db";
import type { CreateTargetInput, TargetCategory } from "@/types/crawler";

interface BulkRequestBody {
  rawLinks?: string;
  category?: TargetCategory;
  expected_statuses?: string;
  check_buttons?: boolean;
  check_same_button_link?: boolean;
  expected_button_link?: string;
  button_selector?: string;
  check_timers?: boolean;
  timer_selector?: string;
  check_payment_links?: boolean;
  payment_selector?: string;
  required_text?: string;
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as BulkRequestBody;
    const raw = body.rawLinks || "";

    const lines = raw
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    if (lines.length === 0) {
      return NextResponse.json(
        { error: "Please paste at least one webpage URL." },
        { status: 400 }
      );
    }

    const validTargets: CreateTargetInput[] = [];
    const invalidLines: string[] = [];

    for (const line of lines) {
      let name = "";
      let urlCandidate = line;

      // Supports optional "Page Name | https://example.com" format
      if (line.includes("|")) {
        const parts = line.split("|");
        name = parts[0]?.trim() || "";
        urlCandidate = parts.slice(1).join("|").trim();
      }

      try {
        const parsed = new URL(urlCandidate);
        if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
          invalidLines.push(line);
          continue;
        }
        if (!name) {
          const pathPart =
            parsed.pathname === "/" ? "" : parsed.pathname.slice(0, 40);
          name = `${parsed.hostname}${pathPart}`;
        }

        validTargets.push({
          name,
          url: parsed.toString(),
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
      } catch {
        invalidLines.push(line);
      }
    }

    if (validTargets.length === 0) {
      return NextResponse.json(
        { error: "No valid http:// or https:// URLs found in input." },
        { status: 400 }
      );
    }

    const ids = await createTargetsBulk(validTargets);

    return NextResponse.json(
      {
        insertedCount: ids.length,
        skippedInvalid: invalidLines,
      },
      { status: 201 }
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to add bulk targets";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const body = (await request.json()) as {
      ids?: number[];
      action?: "pause" | "resume" | "delete" | "assign_category";
      category?: TargetCategory;
    };

    if (!Array.isArray(body.ids) || body.ids.length === 0 || !body.action) {
      return NextResponse.json(
        { error: "Provide target ids and a valid bulk action." },
        { status: 400 }
      );
    }

    await bulkUpdateTargets({
      ids: body.ids,
      action: body.action,
      category: body.category,
    });

    return NextResponse.json({ ok: true, updatedCount: body.ids.length });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed bulk target update";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
