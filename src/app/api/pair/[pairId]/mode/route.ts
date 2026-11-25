import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import {
  AccessError,
  protectedRoute,
  pairWrite,
  logChange,
} from "@/lib/access";
export const PUT = protectedRoute(async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ pairId: string }> },
) {
  const { pairId } = await params,
    user = (await getSession())!,
    body = await req.json();
  const result = await pairWrite(
    pairId,
    user,
    async (tx, pair) => {
      const isParticipant = [pair.mentorCode, pair.menteeCode].includes(
        user.employeeCode,
      );
      if (!isParticipant && user.role !== "ADMIN")
        throw new AccessError(
          403,
          "Only participants or administrators can change the recording mode.",
        );

      let data;
      if (body.action === "PAUSE") {
        const reqWeekNumber = Number(body.weekNumber);
        if (
          Number.isInteger(reqWeekNumber) &&
          reqWeekNumber >= 1 &&
          reqWeekNumber <= 12
        ) {
          const weekSess = await tx.session.findFirst({
            where: { pairId, weekNumber: reqWeekNumber },
            select: { status: true },
          });
          if (
            weekSess &&
            (weekSess.status === "COMPLETED" || weekSess.status === "MISSED")
          ) {
            throw new AccessError(
              403,
              `Off-record mode is locked while viewing completed Week ${reqWeekNumber}.`,
            );
          }
        }
        data = { isOffRecord: true, resumeMentor: false, resumeMentee: false };
      } else if (body.action === "RESUME") {
        data = {
          isOffRecord: false,
          resumeMentor: false,
          resumeMentee: false,
        };
      } else throw new AccessError(400, "Invalid mode action.");
      const updated = await tx.mentoringPair.update({
        where: { id: pairId },
        data: { ...data, version: { increment: 1 } },
      });
      await logChange(tx, user, "RECORD_MODE", {
        pairId,
        isOffRecord: updated.isOffRecord,
        resumeMentor: updated.resumeMentor,
        resumeMentee: updated.resumeMentee,
      });
      return updated;
    },
    true,
  );
  return NextResponse.json({ pair: result });
});
