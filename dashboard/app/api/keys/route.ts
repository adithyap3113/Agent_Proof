import { NextRequest, NextResponse } from "next/server";
import { authHeaders, DEMO_DISABLED_TOOLTIP, isDemoMode, runnerBase } from "../../../lib/api";

export async function GET() {
  if (isDemoMode()) {
    return NextResponse.json([]);
  }
  try {
    const res = await fetch(`${runnerBase()}/keys`, {
      cache: "no-store",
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

export async function POST(req: NextRequest) {
  if (isDemoMode()) {
    return NextResponse.json({ error: DEMO_DISABLED_TOOLTIP }, { status: 403 });
  }
  try {
    const body = await req.json();
    const res = await fetch(`${runnerBase()}/keys`, {
      method: "POST",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify(body),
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
