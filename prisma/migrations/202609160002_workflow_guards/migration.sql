BEGIN;
UPDATE "StaffPayee" SET "employmentStatus"='INACTIVE' WHERE NOT active;
ALTER TABLE "StaffPayee" ADD CONSTRAINT staff_status_consistent CHECK (active = ("employmentStatus"='ACTIVE') AND version>0 AND ("leftOn" IS NULL OR ("joinedOn" IS NOT NULL AND "leftOn">="joinedOn")));
ALTER TABLE "OperationalRequest" ADD CONSTRAINT operation_valid_domain CHECK (
 version>0 AND origin IN ('ADMIN','TENANT','STAFF','SYSTEM') AND NOT ("tenancyId" IS NOT NULL AND "reportedStaffId" IS NOT NULL) AND
 ((kind='MAINTENANCE' AND category IN ('PLUMBING','ELECTRICAL','INTERNET_WIFI','APPLIANCE','FURNITURE','CLEANING','PEST_CONTROL','ROOM_REPAIR','COMMON_AREA','OTHER') AND status IN ('OPEN','ACKNOWLEDGED','SCHEDULED','IN_PROGRESS','WAITING','RESOLVED','CLOSED','CANCELLED')) OR
 (kind='COMPLAINT' AND category IN ('CLEANLINESS','NOISE','ROOMMATE','STAFF_BEHAVIOR','SERVICE','SAFETY','POLICY','OTHER') AND status IN ('OPEN','UNDER_REVIEW','ACTION_REQUIRED','RESOLVED','CLOSED','REJECTED','CANCELLED')) OR
 (kind='REQUEST' AND category IN ('ROOM_CHANGE','PARKING','DOCUMENT','VISITOR','SERVICE','OTHER') AND status IN ('SUBMITTED','UNDER_REVIEW','APPROVED','REJECTED','IN_PROGRESS','COMPLETED','CANCELLED'))));
ALTER TABLE "ComplaintDetail" ADD CONSTRAINT complaint_private CHECK (confidentiality='ADMIN_ONLY');
ALTER TABLE "MaintenanceDetail" ADD CONSTRAINT maintenance_block_target CHECK (NOT "bedBlocked" OR "bedId" IS NOT NULL);
CREATE UNIQUE INDEX maintenance_one_bed_block ON "MaintenanceDetail" ("bedId") WHERE "bedBlocked";
ALTER TABLE "Notice" ADD CONSTRAINT notice_valid CHECK (
 version>0 AND priority IN ('GENERAL','IMPORTANT','URGENT') AND status IN ('DRAFT','PUBLISHED','ARCHIVED') AND
 ((audience='ALL_ACTIVE_TENANTS' AND num_nonnulls("buildingId","floorId","roomId")=0) OR
 (audience='BUILDING' AND "buildingId" IS NOT NULL AND num_nonnulls("buildingId","floorId","roomId")=1) OR
 (audience='FLOOR' AND "floorId" IS NOT NULL AND num_nonnulls("buildingId","floorId","roomId")=1) OR
 (audience='ROOM' AND "roomId" IS NOT NULL AND num_nonnulls("buildingId","floorId","roomId")=1)) AND
 (status<>'PUBLISHED' OR "publishedAt" IS NOT NULL));
ALTER TABLE "Document" ADD CONSTRAINT document_valid CHECK (
 size>0 AND size<=15728640 AND "mediaType" IN ('application/pdf','image/jpeg','image/png') AND classification IN ('PRIVATE','SENSITIVE') AND
 ("mediaType"='application/pdf' OR size<=10485760) AND
 (status<>'AVAILABLE' OR ("scannedAt" IS NOT NULL AND "scanProvider" IS NOT NULL)) AND
 ((category='PROPERTY_DOCUMENT' AND num_nonnulls("tenancyId","requestId","expenseId","billId","staffId","salaryId")=0) OR
 (num_nonnulls("tenancyId","requestId","expenseId","billId","staffId","salaryId")=1 AND
 ((category IN ('TENANT_IDENTITY','TENANT_EMPLOYMENT','TENANCY_AGREEMENT') AND "tenancyId" IS NOT NULL) OR
 (category IN ('MAINTENANCE_ATTACHMENT','COMPLAINT_ATTACHMENT','REQUEST_ATTACHMENT') AND "requestId" IS NOT NULL) OR
 (category='EXPENSE_RECEIPT' AND "expenseId" IS NOT NULL) OR (category='BILL' AND "billId" IS NOT NULL) OR
 (category='STAFF_DOCUMENT' AND "staffId" IS NOT NULL) OR (category='SALARY_PROOF' AND "salaryId" IS NOT NULL)))));
CREATE FUNCTION operations_no_delete() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Operational history cannot be deleted' USING ERRCODE='23514'; END; $$;
CREATE FUNCTION operations_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Operational history is append only' USING ERRCODE='23514'; END; $$;
CREATE TRIGGER operation_events_immutable BEFORE UPDATE OR DELETE ON "OperationEvent" FOR EACH ROW EXECUTE FUNCTION operations_append_only();
CREATE TRIGGER operation_commands_immutable BEFORE UPDATE OR DELETE ON "OperationCommand" FOR EACH ROW EXECUTE FUNCTION operations_append_only();
CREATE TRIGGER operations_retain BEFORE DELETE ON "OperationalRequest" FOR EACH ROW EXECUTE FUNCTION operations_no_delete();
CREATE TRIGGER staff_retain BEFORE DELETE ON "StaffPayee" FOR EACH ROW EXECUTE FUNCTION operations_no_delete();
CREATE TRIGGER notices_retain BEFORE DELETE ON "Notice" FOR EACH ROW EXECUTE FUNCTION operations_no_delete();
CREATE TRIGGER documents_retain BEFORE DELETE ON "Document" FOR EACH ROW EXECUTE FUNCTION operations_no_delete();
CREATE TRIGGER recipients_retain BEFORE DELETE ON "NoticeRecipient" FOR EACH ROW EXECUTE FUNCTION operations_no_delete();
CREATE TRIGGER maintenance_retain BEFORE DELETE ON "MaintenanceDetail" FOR EACH ROW EXECUTE FUNCTION operations_no_delete();
CREATE TRIGGER complaint_retain BEFORE DELETE ON "ComplaintDetail" FOR EACH ROW EXECUTE FUNCTION operations_no_delete();

CREATE FUNCTION operations_scope() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE p text; k text;
BEGIN
 IF TG_TABLE_NAME='OperationalRequest' THEN
  p:=NEW."propertyId";
  IF (NEW."tenancyId" IS NOT NULL AND NOT EXISTS(SELECT 1 FROM "Tenancy" WHERE id=NEW."tenancyId" AND "propertyId"=p)) OR
     (NEW."assignedStaffId" IS NOT NULL AND NOT EXISTS(SELECT 1 FROM "StaffPayee" WHERE id=NEW."assignedStaffId" AND "propertyId"=p)) OR
     (NEW."reportedStaffId" IS NOT NULL AND NOT EXISTS(SELECT 1 FROM "StaffPayee" WHERE id=NEW."reportedStaffId" AND "propertyId"=p)) THEN
   RAISE EXCEPTION 'Foreign operational context' USING ERRCODE='23514';
  END IF;
  IF TG_OP='UPDATE' THEN
   IF (NEW."propertyId",NEW.kind,NEW."createdBy",NEW."tenancyId",NEW."reportedStaffId",NEW.origin,NEW.title,NEW.description,NEW.category) IS DISTINCT FROM
      (OLD."propertyId",OLD.kind,OLD."createdBy",OLD."tenancyId",OLD."reportedStaffId",OLD.origin,OLD.title,OLD.description,OLD.category) THEN
    RAISE EXCEPTION 'Operational identity and original report are immutable' USING ERRCODE='23514';
   END IF;
   IF NEW.version<>OLD.version+1 THEN RAISE EXCEPTION 'Operational version required' USING ERRCODE='23514'; END IF;
   IF NEW.status<>OLD.status AND NOT (
    (NEW.kind='MAINTENANCE' AND ((OLD.status='OPEN' AND NEW.status IN ('ACKNOWLEDGED','SCHEDULED','IN_PROGRESS','CANCELLED')) OR (OLD.status='ACKNOWLEDGED' AND NEW.status IN ('SCHEDULED','IN_PROGRESS','CANCELLED')) OR (OLD.status='SCHEDULED' AND NEW.status IN ('IN_PROGRESS','WAITING','CANCELLED')) OR (OLD.status='IN_PROGRESS' AND NEW.status IN ('WAITING','RESOLVED','CANCELLED')) OR (OLD.status='WAITING' AND NEW.status IN ('SCHEDULED','IN_PROGRESS','CANCELLED')) OR (OLD.status='RESOLVED' AND NEW.status='CLOSED'))) OR
    (NEW.kind='COMPLAINT' AND ((OLD.status='OPEN' AND NEW.status IN ('UNDER_REVIEW','CANCELLED')) OR (OLD.status='UNDER_REVIEW' AND NEW.status IN ('ACTION_REQUIRED','RESOLVED','REJECTED','CANCELLED')) OR (OLD.status='ACTION_REQUIRED' AND NEW.status IN ('UNDER_REVIEW','RESOLVED','CANCELLED')) OR (OLD.status='RESOLVED' AND NEW.status='CLOSED'))) OR
    (NEW.kind='REQUEST' AND ((OLD.status='SUBMITTED' AND NEW.status IN ('UNDER_REVIEW','CANCELLED')) OR (OLD.status='UNDER_REVIEW' AND NEW.status IN ('APPROVED','REJECTED','CANCELLED')) OR (OLD.status='APPROVED' AND NEW.status IN ('IN_PROGRESS','CANCELLED')) OR (OLD.status='IN_PROGRESS' AND NEW.status IN ('COMPLETED','CANCELLED'))))
   ) THEN RAISE EXCEPTION 'Invalid operational transition' USING ERRCODE='23514'; END IF;
  END IF;
 ELSIF TG_TABLE_NAME='MaintenanceDetail' THEN
  SELECT "propertyId",kind INTO p,k FROM "OperationalRequest" WHERE id=NEW."requestId";
  IF k<>'MAINTENANCE' OR
   (NEW."buildingId" IS NOT NULL AND NOT EXISTS(SELECT 1 FROM "Building" WHERE id=NEW."buildingId" AND "propertyId"=p)) OR
   (NEW."floorId" IS NOT NULL AND NOT EXISTS(SELECT 1 FROM "Floor" WHERE id=NEW."floorId" AND "buildingId"=NEW."buildingId")) OR
   (NEW."roomId" IS NOT NULL AND NOT EXISTS(SELECT 1 FROM "Room" WHERE id=NEW."roomId" AND "floorId"=NEW."floorId")) OR
   (NEW."bedId" IS NOT NULL AND NOT EXISTS(SELECT 1 FROM "Bed" WHERE id=NEW."bedId" AND "roomId"=NEW."roomId"))
  THEN RAISE EXCEPTION 'Invalid maintenance hierarchy' USING ERRCODE='23514'; END IF;
  IF TG_OP='UPDATE' AND (NEW."requestId",NEW."buildingId",NEW."floorId",NEW."roomId",NEW."bedId") IS DISTINCT FROM (OLD."requestId",OLD."buildingId",OLD."floorId",OLD."roomId",OLD."bedId") THEN RAISE EXCEPTION 'Maintenance target immutable' USING ERRCODE='23514'; END IF;
 ELSIF TG_TABLE_NAME='ComplaintDetail' THEN
  IF NOT EXISTS(SELECT 1 FROM "OperationalRequest" WHERE id=NEW."requestId" AND kind='COMPLAINT') THEN RAISE EXCEPTION 'Invalid complaint details' USING ERRCODE='23514'; END IF;
 ELSIF TG_TABLE_NAME='Notice' THEN
  p:=NEW."propertyId";
  IF (NEW."buildingId" IS NOT NULL AND NOT EXISTS(SELECT 1 FROM "Building" WHERE id=NEW."buildingId" AND "propertyId"=p)) OR
   (NEW."floorId" IS NOT NULL AND NOT EXISTS(SELECT 1 FROM "Floor" f JOIN "Building" b ON b.id=f."buildingId" WHERE f.id=NEW."floorId" AND b."propertyId"=p)) OR
   (NEW."roomId" IS NOT NULL AND NOT EXISTS(SELECT 1 FROM "Room" r JOIN "Floor" f ON f.id=r."floorId" JOIN "Building" b ON b.id=f."buildingId" WHERE r.id=NEW."roomId" AND b."propertyId"=p)) THEN RAISE EXCEPTION 'Foreign notice audience' USING ERRCODE='23514'; END IF;
  IF TG_OP='UPDATE' THEN
   IF NEW."propertyId"<>OLD."propertyId" OR NEW."createdBy"<>OLD."createdBy" OR NEW.version<>OLD.version+1 THEN RAISE EXCEPTION 'Notice owner or version mismatch' USING ERRCODE='23514'; END IF;
   IF OLD.status<>'DRAFT' AND (NEW.title,NEW.body,NEW.audience,NEW.priority,NEW."buildingId",NEW."floorId",NEW."roomId",NEW."expiresAt",NEW."publishedAt",NEW."acknowledgementRequired") IS DISTINCT FROM (OLD.title,OLD.body,OLD.audience,OLD.priority,OLD."buildingId",OLD."floorId",OLD."roomId",OLD."expiresAt",OLD."publishedAt",OLD."acknowledgementRequired") THEN RAISE EXCEPTION 'Published notice immutable' USING ERRCODE='23514'; END IF;
   IF OLD.status='ARCHIVED' OR (OLD.status='PUBLISHED' AND NEW.status<>'ARCHIVED') THEN RAISE EXCEPTION 'Invalid notice transition' USING ERRCODE='23514'; END IF;
  END IF;
 ELSIF TG_TABLE_NAME='Document' THEN
  p:=NEW."propertyId";
  IF (NEW."tenancyId" IS NOT NULL AND NOT EXISTS(SELECT 1 FROM "Tenancy" WHERE id=NEW."tenancyId" AND "propertyId"=p)) OR
   (NEW."requestId" IS NOT NULL AND NOT EXISTS(SELECT 1 FROM "OperationalRequest" WHERE id=NEW."requestId" AND "propertyId"=p AND NEW.category::text=kind::text||'_ATTACHMENT')) OR
   (NEW."expenseId" IS NOT NULL AND NOT EXISTS(SELECT 1 FROM "Expense" WHERE id=NEW."expenseId" AND "propertyId"=p)) OR
   (NEW."billId" IS NOT NULL AND NOT EXISTS(SELECT 1 FROM "Bill" WHERE id=NEW."billId" AND "propertyId"=p)) OR
   (NEW."staffId" IS NOT NULL AND NOT EXISTS(SELECT 1 FROM "StaffPayee" WHERE id=NEW."staffId" AND "propertyId"=p)) OR
   (NEW."salaryId" IS NOT NULL AND NOT EXISTS(SELECT 1 FROM "SalaryObligation" WHERE id=NEW."salaryId" AND "propertyId"=p)) THEN RAISE EXCEPTION 'Foreign document context' USING ERRCODE='23514'; END IF;
  IF TG_OP='UPDATE' AND (to_jsonb(NEW)-'status'-'scanProvider'-'scannedAt') IS DISTINCT FROM (to_jsonb(OLD)-'status'-'scanProvider'-'scannedAt') THEN RAISE EXCEPTION 'Document metadata immutable' USING ERRCODE='23514'; END IF;
 ELSIF TG_TABLE_NAME='NoticeRecipient' THEN
  IF TG_OP='INSERT' AND NOT EXISTS(SELECT 1 FROM "Notice" n JOIN "Tenancy" t ON t."propertyId"=n."propertyId" WHERE n.id=NEW."noticeId" AND n.status='DRAFT' AND t."tenantId"=NEW."tenantId" AND t."startedAt" IS NOT NULL AND t."endedAt" IS NULL) THEN RAISE EXCEPTION 'Invalid notice recipient' USING ERRCODE='23514'; END IF;
  IF TG_OP='UPDATE' AND ((NEW."noticeId",NEW."tenantId",NEW."eligibleAt") IS DISTINCT FROM (OLD."noticeId",OLD."tenantId",OLD."eligibleAt") OR (OLD."readAt" IS NOT NULL AND NEW."readAt" IS DISTINCT FROM OLD."readAt") OR (OLD."acknowledgedAt" IS NOT NULL AND NEW."acknowledgedAt" IS DISTINCT FROM OLD."acknowledgedAt")) THEN RAISE EXCEPTION 'Recipient history immutable' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER operations_scope BEFORE INSERT OR UPDATE ON "OperationalRequest" FOR EACH ROW EXECUTE FUNCTION operations_scope();
CREATE TRIGGER maintenance_scope BEFORE INSERT OR UPDATE ON "MaintenanceDetail" FOR EACH ROW EXECUTE FUNCTION operations_scope();
CREATE TRIGGER complaint_scope BEFORE INSERT OR UPDATE ON "ComplaintDetail" FOR EACH ROW EXECUTE FUNCTION operations_scope();
CREATE TRIGGER notice_scope BEFORE INSERT OR UPDATE ON "Notice" FOR EACH ROW EXECUTE FUNCTION operations_scope();
CREATE TRIGGER document_scope BEFORE INSERT OR UPDATE ON "Document" FOR EACH ROW EXECUTE FUNCTION operations_scope();
CREATE TRIGGER recipient_scope BEFORE INSERT OR UPDATE ON "NoticeRecipient" FOR EACH ROW EXECUTE FUNCTION operations_scope();
CREATE FUNCTION operations_parent_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_TABLE_NAME='StaffPayee' AND NEW."propertyId"<>OLD."propertyId" THEN RAISE EXCEPTION 'Staff property immutable' USING ERRCODE='23514';
 ELSIF TG_TABLE_NAME='Tenancy' AND (NEW."propertyId",NEW."tenantId") IS DISTINCT FROM (OLD."propertyId",OLD."tenantId") AND (EXISTS(SELECT 1 FROM "OperationalRequest" WHERE "tenancyId"=OLD.id) OR EXISTS(SELECT 1 FROM "Document" WHERE "tenancyId"=OLD.id)) THEN RAISE EXCEPTION 'Operational tenancy immutable' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER staff_property_immutable BEFORE UPDATE ON "StaffPayee" FOR EACH ROW EXECUTE FUNCTION operations_parent_immutable();
CREATE TRIGGER tenancy_operations_immutable BEFORE UPDATE ON "Tenancy" FOR EACH ROW EXECUTE FUNCTION operations_parent_immutable();
COMMIT;
