import { NextResponse } from "next/server";
import { analyzeUrlCodeLive } from "@/crawler/engine";

export const maxDuration = 60;

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { url?: string };
    const rawUrl = (body.url || "").trim();
    if (!rawUrl) {
      return NextResponse.json(
        { error: "Please provide a valid URL to analyze." },
        { status: 400 }
      );
    }

    let normalized: string;
    try {
      const parsed = new URL(
        rawUrl.startsWith("http://") || rawUrl.startsWith("https://")
          ? rawUrl
          : `https://${rawUrl}`
      );
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        throw new Error("Unsupported protocol");
      }
      normalized = parsed.toString();
    } catch {
      return NextResponse.json(
        { error: "Invalid URL format. Include http:// or https://." },
        { status: 400 }
      );
    }

    const analysis = await analyzeUrlCodeLive(normalized);
    return NextResponse.json({ ok: true, analysis });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Code analysis failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
