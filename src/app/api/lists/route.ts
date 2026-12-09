import { NextResponse } from "next/server";
import {
  createSavedList,
  deleteSavedList,
  listSavedLists,
} from "@/lib/db";
import type { CreateTargetInput } from "@/types/crawler";

export async function GET() {
  try {
    const lists = await listSavedLists();
    return NextResponse.json({ lists });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load saved link lists";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      name?: string;
      description?: string;
      links?: CreateTargetInput[];
    };

    if (!body.name?.trim()) {
      return NextResponse.json(
        { error: "Please enter a name for this saved link file." },
        { status: 400 }
      );
    }

    if (!Array.isArray(body.links) || body.links.length === 0) {
      return NextResponse.json(
        { error: "Cannot save an empty link list." },
        { status: 400 }
      );
    }

    const id = await createSavedList({
      name: body.name,
      description: body.description,
      links: body.links,
    });

    return NextResponse.json({ id }, { status: 201 });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to save link list";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const id = Number(searchParams.get("id"));
    if (Number.isNaN(id)) {
      return NextResponse.json({ error: "Invalid list ID" }, { status: 400 });
    }
    await deleteSavedList(id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to delete saved list";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
