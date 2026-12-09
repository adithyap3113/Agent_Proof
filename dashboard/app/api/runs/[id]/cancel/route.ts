import { NextRequest, NextResponse } from "next/server";
import { authHeaders, runnerBase } from "../../../../../lib/api";

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  try {
    const res = await fetch(`${runnerBase()}/runs/${id}/cancel`, {
      method: "POST",
      headers: authHeaders(),
      signal: AbortSignal.timeout(15000),
    });
    return new NextResponse(await res.text(), {
      status: res.status,
      headers: { "Content-Type": "application/json" },
    });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 502 });
  }
}
