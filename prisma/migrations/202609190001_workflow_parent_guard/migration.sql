BEGIN;
-- Resolve the row type before PostgreSQL prepares table-specific field references.
CREATE OR REPLACE FUNCTION operations_parent_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_TABLE_NAME='StaffPayee' THEN
  IF NEW."propertyId"<>OLD."propertyId" THEN
   RAISE EXCEPTION 'Staff property immutable' USING ERRCODE='23514';
  END IF;
 ELSIF TG_TABLE_NAME='Tenancy' THEN
  IF (NEW."propertyId",NEW."tenantId") IS DISTINCT FROM (OLD."propertyId",OLD."tenantId") AND
   (EXISTS(SELECT 1 FROM "OperationalRequest" WHERE "tenancyId"=OLD.id) OR EXISTS(SELECT 1 FROM "Document" WHERE "tenancyId"=OLD.id)) THEN
   RAISE EXCEPTION 'Operational tenancy immutable' USING ERRCODE='23514';
  END IF;
 END IF;
 RETURN NEW;
END; $$;
CREATE FUNCTION operation_details_required() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.kind='MAINTENANCE' AND NOT EXISTS(SELECT 1 FROM "MaintenanceDetail" WHERE "requestId"=NEW.id) THEN
  RAISE EXCEPTION 'Maintenance detail required' USING ERRCODE='23514';
 ELSIF NEW.kind='COMPLAINT' AND NOT EXISTS(SELECT 1 FROM "ComplaintDetail" WHERE "requestId"=NEW.id) THEN
  RAISE EXCEPTION 'Complaint detail required' USING ERRCODE='23514';
 END IF;
 RETURN NULL;
END; $$;
CREATE CONSTRAINT TRIGGER operation_details_required AFTER INSERT ON "OperationalRequest" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION operation_details_required();
CREATE FUNCTION document_state_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.status<>OLD.status AND NOT
  ((OLD.status='PENDING_SCAN' AND NEW.status IN ('AVAILABLE','QUARANTINED','REJECTED','ARCHIVED')) OR
   (OLD.status='AVAILABLE' AND NEW.status IN ('QUARANTINED','ARCHIVED')) OR
   (OLD.status IN ('QUARANTINED','REJECTED') AND NEW.status='ARCHIVED')) THEN
  RAISE EXCEPTION 'Invalid document transition' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER document_state_guard BEFORE UPDATE ON "Document" FOR EACH ROW EXECUTE FUNCTION document_state_guard();
COMMIT;
