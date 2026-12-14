-- CreateEnum
CREATE TYPE "OperationKind" AS ENUM ('MAINTENANCE', 'COMPLAINT', 'REQUEST');

-- CreateEnum
CREATE TYPE "OperationPriority" AS ENUM ('LOW', 'NORMAL', 'HIGH', 'URGENT');

-- CreateEnum
CREATE TYPE "MessageVisibility" AS ENUM ('INTERNAL_ONLY', 'TENANT_VISIBLE');

-- CreateEnum
CREATE TYPE "StaffRole" AS ENUM ('PROPERTY_MANAGER', 'CARETAKER', 'HOUSEKEEPING', 'SECURITY', 'MAINTENANCE', 'OTHER');

-- CreateEnum
CREATE TYPE "StaffStatus" AS ENUM ('ACTIVE', 'INACTIVE', 'LEFT');

-- CreateEnum
CREATE TYPE "DocumentStatus" AS ENUM ('PENDING_SCAN', 'AVAILABLE', 'QUARANTINED', 'REJECTED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "DocumentCategory" AS ENUM ('TENANT_IDENTITY', 'TENANT_EMPLOYMENT', 'TENANCY_AGREEMENT', 'PROPERTY_DOCUMENT', 'BILL', 'EXPENSE_RECEIPT', 'MAINTENANCE_ATTACHMENT', 'COMPLAINT_ATTACHMENT', 'REQUEST_ATTACHMENT', 'STAFF_DOCUMENT', 'SALARY_PROOF');

-- AlterTable
ALTER TABLE "StaffPayee" ADD COLUMN     "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "email" VARCHAR(254),
ADD COLUMN     "employmentStatus" "StaffStatus" NOT NULL DEFAULT 'ACTIVE',
ADD COLUMN     "joinedOn" DATE,
ADD COLUMN     "leftOn" DATE,
ADD COLUMN     "notes" VARCHAR(2000),
ADD COLUMN     "phone" VARCHAR(30),
ADD COLUMN     "role" "StaffRole" NOT NULL DEFAULT 'OTHER',
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- CreateTable
CREATE TABLE "OperationalRequest" (
    "id" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "kind" "OperationKind" NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "description" VARCHAR(4000) NOT NULL,
    "category" VARCHAR(40) NOT NULL,
    "priority" "OperationPriority" NOT NULL DEFAULT 'NORMAL',
    "status" VARCHAR(30) NOT NULL,
    "origin" VARCHAR(20) NOT NULL DEFAULT 'ADMIN',
    "createdBy" TEXT NOT NULL,
    "tenancyId" TEXT,
    "reportedStaffId" TEXT,
    "assignedStaffId" TEXT,
    "resolution" VARCHAR(2000),
    "completedAt" TIMESTAMPTZ(3),
    "closedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "OperationalRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MaintenanceDetail" (
    "requestId" TEXT NOT NULL,
    "buildingId" TEXT,
    "floorId" TEXT,
    "roomId" TEXT,
    "bedId" TEXT,
    "scheduledAt" TIMESTAMPTZ(3),
    "bedBlocked" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "MaintenanceDetail_pkey" PRIMARY KEY ("requestId")
);

-- CreateTable
CREATE TABLE "ComplaintDetail" (
    "requestId" TEXT NOT NULL,
    "confidentiality" TEXT NOT NULL DEFAULT 'ADMIN_ONLY',

    CONSTRAINT "ComplaintDetail_pkey" PRIMARY KEY ("requestId")
);

-- CreateTable
CREATE TABLE "OperationEvent" (
    "id" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "type" VARCHAR(40) NOT NULL,
    "visibility" "MessageVisibility" NOT NULL DEFAULT 'INTERNAL_ONLY',
    "body" VARCHAR(2000) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OperationEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OperationCommand" (
    "id" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "result" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OperationCommand_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notice" (
    "id" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "body" VARCHAR(4000) NOT NULL,
    "priority" TEXT NOT NULL DEFAULT 'GENERAL',
    "audience" TEXT NOT NULL,
    "buildingId" TEXT,
    "floorId" TEXT,
    "roomId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "acknowledgementRequired" BOOLEAN NOT NULL DEFAULT false,
    "expiresAt" TIMESTAMPTZ(3),
    "publishedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdBy" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "Notice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NoticeRecipient" (
    "noticeId" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "eligibleAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "readAt" TIMESTAMPTZ(3),
    "acknowledgedAt" TIMESTAMPTZ(3),

    CONSTRAINT "NoticeRecipient_pkey" PRIMARY KEY ("noticeId","tenantId")
);

-- CreateTable
CREATE TABLE "Document" (
    "id" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "filename" VARCHAR(120) NOT NULL,
    "mediaType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "category" "DocumentCategory" NOT NULL,
    "classification" TEXT NOT NULL DEFAULT 'PRIVATE',
    "status" "DocumentStatus" NOT NULL DEFAULT 'PENDING_SCAN',
    "scanProvider" TEXT,
    "scannedAt" TIMESTAMPTZ(3),
    "uploadedBy" TEXT NOT NULL,
    "tenancyId" TEXT,
    "requestId" TEXT,
    "expenseId" TEXT,
    "billId" TEXT,
    "staffId" TEXT,
    "salaryId" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Document_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "OperationalRequest_propertyId_kind_status_createdAt_idx" ON "OperationalRequest"("propertyId", "kind", "status", "createdAt");

-- CreateIndex
CREATE INDEX "OperationalRequest_propertyId_kind_priority_idx" ON "OperationalRequest"("propertyId", "kind", "priority");

-- CreateIndex
CREATE INDEX "OperationalRequest_assignedStaffId_status_idx" ON "OperationalRequest"("assignedStaffId", "status");

-- CreateIndex
CREATE INDEX "OperationalRequest_tenancyId_kind_createdAt_idx" ON "OperationalRequest"("tenancyId", "kind", "createdAt");

-- CreateIndex
CREATE INDEX "MaintenanceDetail_scheduledAt_idx" ON "MaintenanceDetail"("scheduledAt");

-- CreateIndex
CREATE INDEX "OperationEvent_requestId_createdAt_idx" ON "OperationEvent"("requestId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "OperationCommand_propertyId_key_key" ON "OperationCommand"("propertyId", "key");

-- CreateIndex
CREATE INDEX "Notice_propertyId_status_publishedAt_idx" ON "Notice"("propertyId", "status", "publishedAt");

-- CreateIndex
CREATE INDEX "NoticeRecipient_tenantId_readAt_idx" ON "NoticeRecipient"("tenantId", "readAt");

-- CreateIndex
CREATE UNIQUE INDEX "Document_storageKey_key" ON "Document"("storageKey");

-- CreateIndex
CREATE INDEX "Document_propertyId_category_createdAt_idx" ON "Document"("propertyId", "category", "createdAt");

-- CreateIndex
CREATE INDEX "Document_requestId_idx" ON "Document"("requestId");

-- CreateIndex
CREATE INDEX "Document_tenancyId_idx" ON "Document"("tenancyId");

-- CreateIndex
CREATE INDEX "Document_expenseId_idx" ON "Document"("expenseId");

-- CreateIndex
CREATE INDEX "Document_billId_idx" ON "Document"("billId");

-- CreateIndex
CREATE INDEX "StaffPayee_propertyId_employmentStatus_role_idx" ON "StaffPayee"("propertyId", "employmentStatus", "role");

-- AddForeignKey
ALTER TABLE "OperationalRequest" ADD CONSTRAINT "OperationalRequest_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OperationalRequest" ADD CONSTRAINT "OperationalRequest_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OperationalRequest" ADD CONSTRAINT "OperationalRequest_tenancyId_fkey" FOREIGN KEY ("tenancyId") REFERENCES "Tenancy"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OperationalRequest" ADD CONSTRAINT "OperationalRequest_reportedStaffId_fkey" FOREIGN KEY ("reportedStaffId") REFERENCES "StaffPayee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OperationalRequest" ADD CONSTRAINT "OperationalRequest_assignedStaffId_fkey" FOREIGN KEY ("assignedStaffId") REFERENCES "StaffPayee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MaintenanceDetail" ADD CONSTRAINT "MaintenanceDetail_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "OperationalRequest"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MaintenanceDetail" ADD CONSTRAINT "MaintenanceDetail_buildingId_fkey" FOREIGN KEY ("buildingId") REFERENCES "Building"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MaintenanceDetail" ADD CONSTRAINT "MaintenanceDetail_floorId_fkey" FOREIGN KEY ("floorId") REFERENCES "Floor"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MaintenanceDetail" ADD CONSTRAINT "MaintenanceDetail_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "Room"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MaintenanceDetail" ADD CONSTRAINT "MaintenanceDetail_bedId_fkey" FOREIGN KEY ("bedId") REFERENCES "Bed"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ComplaintDetail" ADD CONSTRAINT "ComplaintDetail_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "OperationalRequest"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OperationEvent" ADD CONSTRAINT "OperationEvent_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "OperationalRequest"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OperationEvent" ADD CONSTRAINT "OperationEvent_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OperationCommand" ADD CONSTRAINT "OperationCommand_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OperationCommand" ADD CONSTRAINT "OperationCommand_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notice" ADD CONSTRAINT "Notice_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notice" ADD CONSTRAINT "Notice_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notice" ADD CONSTRAINT "Notice_buildingId_fkey" FOREIGN KEY ("buildingId") REFERENCES "Building"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notice" ADD CONSTRAINT "Notice_floorId_fkey" FOREIGN KEY ("floorId") REFERENCES "Floor"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notice" ADD CONSTRAINT "Notice_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "Room"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NoticeRecipient" ADD CONSTRAINT "NoticeRecipient_noticeId_fkey" FOREIGN KEY ("noticeId") REFERENCES "Notice"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NoticeRecipient" ADD CONSTRAINT "NoticeRecipient_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "TenantProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Document" ADD CONSTRAINT "Document_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Document" ADD CONSTRAINT "Document_uploadedBy_fkey" FOREIGN KEY ("uploadedBy") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Document" ADD CONSTRAINT "Document_tenancyId_fkey" FOREIGN KEY ("tenancyId") REFERENCES "Tenancy"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Document" ADD CONSTRAINT "Document_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "OperationalRequest"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Document" ADD CONSTRAINT "Document_expenseId_fkey" FOREIGN KEY ("expenseId") REFERENCES "Expense"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Document" ADD CONSTRAINT "Document_billId_fkey" FOREIGN KEY ("billId") REFERENCES "Bill"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Document" ADD CONSTRAINT "Document_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "StaffPayee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Document" ADD CONSTRAINT "Document_salaryId_fkey" FOREIGN KEY ("salaryId") REFERENCES "SalaryObligation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
