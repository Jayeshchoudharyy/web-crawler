import { NextResponse } from "next/server";
import { deleteTarget, updateTarget } from "@/lib/db";
import type { CreateTargetInput } from "@/types/crawler";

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
    const body = (await request.json()) as Partial<CreateTargetInput> & {
      enabled?: boolean;
    };
    await updateTarget(targetId, body);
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
