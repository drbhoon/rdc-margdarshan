import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { sendAdminNotice } from "@/lib/email";
import { getSession } from "@/lib/auth";
import {
  protectedRoute,
  pairWrite,
  logChange,
  AccessError,
  textValue,
} from "@/lib/access";
type Context = { params: Promise<{ pairId: string }> };

export const POST = protectedRoute(
  async (req: NextRequest, { params }: Context) => {
    const user = (await getSession())!;
    const { pairId } = await params;
    const body = await req.json();
    if (!["ACCEPT", "DECLINE"].includes(body.action))
      throw new AccessError(400, "Invalid response.");
    const result = await pairWrite(pairId, user, async (tx, pair) => {
      // Both must accept for themselves (Dr Bhoon, 2026-11-29). HR cancels or
      // ends a pair from the Pairing page or the Pairs report instead.
      const mentor = pair.mentorCode === user.employeeCode,
        mentee = pair.menteeCode === user.employeeCode,
        isAdmin = false;
      if (!mentor && !mentee)
        throw new AccessError(403, "Only the mentor or the mentee can accept or decline.");
      if (!["PROPOSED", "PENDING_ACCEPTANCE", "ACCEPTED"].includes(pair.status))
        throw new AccessError(
          409,
          "This invitation is no longer awaiting acceptance.",
        );
      const now = new Date();
      const mentorAcceptedAt =
        mentor || isAdmin ? pair.mentorAcceptedAt ?? now : pair.mentorAcceptedAt;
      const menteeAcceptedAt =
        mentee || isAdmin ? pair.menteeAcceptedAt ?? now : pair.menteeAcceptedAt;
      const status =
        body.action === "DECLINE"
          ? "DECLINED"
          : mentorAcceptedAt && menteeAcceptedAt
            ? "ACTIVE"
            : "PENDING_ACCEPTANCE";
      const result = await tx.mentoringPair.update({
        where: { id: pairId },
        data:
          body.action === "DECLINE"
            ? {
                status,
                declineReason: textValue(body.declineReason ?? ""),
                version: { increment: 1 },
              }
            : {
                status,
                mentorAcceptedAt,
                menteeAcceptedAt,
                version: { increment: 1 },
              },
      });
      if (status === "ACTIVE")
        await tx.session.createMany({
          data: Array.from({ length: 12 }, (_, i) => ({
            pairId,
            weekNumber: i + 1,
          })),
          skipDuplicates: true,
        });
      await logChange(tx, user, "PAIR_RESPONSE", {
        pairId,
        action: body.action,
        status,
      });
      return result;
    });
    if (body.action === "DECLINE") {
      // Both return to the unpaired list on their own (a declined pair is not
      // open); HR is told so they can pair them again.
      try {
        const p = await prisma.mentoringPair.findUnique({
          where: { id: pairId },
          include: { mentor: true, mentee: true },
        });
        if (p)
          await sendAdminNotice({
            subject: `${user.name} declined a pair`,
            lines: [
              `${user.name} declined the pairing of mentor ${p.mentor.name} with mentee ${p.mentee.name}.`,
              `Reason given: ${p.declineReason?.trim() || "none"}.`,
              "Both are back on the Pairing page, ready to be paired again.",
            ],
            linkPath: "/pairing",
          });
      } catch (err) {
        console.error("[respond] decline notice failed:", err instanceof Error ? err.message : err);
      }
    }
    return NextResponse.json({ success: true, status: result.status });
  },
);
