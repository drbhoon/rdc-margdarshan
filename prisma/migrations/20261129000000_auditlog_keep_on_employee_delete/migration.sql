-- The schema says an audit entry outlives the employee who made it
-- (onDelete: SetNull), but the first migration created the key with
-- ON DELETE CASCADE, so removing an employee silently erased their audit
-- trail. Bring the database in line with the schema.
ALTER TABLE "AuditLog" DROP CONSTRAINT "AuditLog_performedByCode_fkey";
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_performedByCode_fkey" FOREIGN KEY ("performedByCode") REFERENCES "Employee"("employeeCode") ON DELETE SET NULL ON UPDATE CASCADE;
