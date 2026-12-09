import { NextResponse } from "next/server";
import { deleteTarget, toggleTarget } from "@/lib/db";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const targetId = Number(id);
    if (Number.isNaN(targetId)) {
      return NextResponse.json({ error: "Invalid target ID" }, { status: 400 });
    }
    const body = (await request.json()) as { enabled?: boolean };
    await toggleTarget(targetId, Boolean(body.enabled));
    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Update failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const targetId = Number(id);
    if (Number.isNaN(targetId)) {
      return NextResponse.json({ error: "Invalid target ID" }, { status: 400 });
    }
    await deleteTarget(targetId);
    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Delete failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
