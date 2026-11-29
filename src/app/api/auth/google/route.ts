import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { proxyAuth } from "@/lib/auth";
import { CodeChallengeMethod } from "google-auth-library";
import {
  OAUTH_COOKIE,
  oauthClient,
  randomToken,
  sealState,
} from "@/lib/google-oauth";
export async function GET() {
  // hr.rdcc.ai signs people in through the portal (see lib/auth.ts); this
  // app's own sign-in would let anyone in under any name, so it is not there.
  if (proxyAuth()) return NextResponse.json({ error: "Not found" }, { status: 404 });
  try {
    const state = randomToken(),
      nonce = randomToken(),
      verifier = randomToken();
    const url = oauthClient().generateAuthUrl({
      scope: ["openid", "email", "profile"],
      state,
      nonce,
      prompt: "select_account",
      code_challenge: crypto
        .createHash("sha256")
        .update(verifier)
        .digest("base64url"),
      code_challenge_method: CodeChallengeMethod.S256,
    });
    const response = NextResponse.redirect(url);
    response.cookies.set(
      OAUTH_COOKIE,
      sealState({ state, nonce, verifier, expires: Date.now() + 600000 }),
      {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: 600,
      },
    );
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch {
    return NextResponse.json(
      {
        error:
          "Google sign-in is not configured. Please contact the programme administrator.",
      },
      { status: 503 },
    );
  }
}
