import { NextRequest, NextResponse } from "next/server";
import { revokeSession } from "@/lib/auth";
import { appOrigin } from "@/lib/auth-policy";
export async function POST(req: NextRequest) {
  try {
    const reqOrigin = req.headers.get("origin");
    const expectedOrigin = appOrigin(req.nextUrl.origin);
    const sameOriginFallback =
      !reqOrigin && req.headers.get("sec-fetch-site") === "same-origin";
    if (
      !sameOriginFallback &&
      reqOrigin !== expectedOrigin &&
      reqOrigin !== req.nextUrl.origin
    ) {
      return NextResponse.json(
        { error: "Invalid request origin" },
        { status: 403 },
      );
    }
    await revokeSession();
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json(
      { error: "Unable to end your session. Please retry." },
      { status: 503 },
    );
  }
}
