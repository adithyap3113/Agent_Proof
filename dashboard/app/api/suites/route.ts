import { NextRequest, NextResponse } from "next/server";
import { authHeaders, DEMO_DISABLED_TOOLTIP, isDemoMode, runnerBase } from "../../../lib/api";

export async function POST(req: NextRequest) {
  if (isDemoMode()) {
    return NextResponse.json({ error: DEMO_DISABLED_TOOLTIP }, { status: 403 });
  }
  try {
    const body = await req.json();
    const res = await fetch(`${runnerBase()}/suites`, {
      method: "POST",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    });
    const text = await res.text();
    return new NextResponse(text, {
      status: res.status,
      headers: { "Content-Type": res.headers.get("content-type") ?? "application/json" },
    });
  } catch (err) {
    return NextResponse.json(
      { error: String(err) },
      { status: 502 },
    );
  }
}
