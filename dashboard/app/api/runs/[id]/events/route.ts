import { NextRequest, NextResponse } from "next/server";
import { authHeaders, runnerBase } from "../../../../../lib/api";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  try {
    const res = await fetch(`${runnerBase()}/runs/${id}/events`, {
      cache: "no-store",
      headers: authHeaders({ Accept: "text/event-stream" }),
    });
    if (!res.ok || !res.body) {
      return NextResponse.json({ error: "Event stream unavailable" }, { status: res.status || 502 });
    }
    return new NextResponse(res.body, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
      },
    });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 502 });
  }
}
