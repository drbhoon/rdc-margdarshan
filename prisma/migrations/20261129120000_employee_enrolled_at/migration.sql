-- Who HR has added to the programme. Signing in no longer makes anyone a
-- mentee: only people HR picked from the Employee Master (enrolledAt set)
-- appear on the Employees, Pairing and report pages.
ALTER TABLE "Employee" ADD COLUMN "enrolledAt" TIMESTAMP(3);
