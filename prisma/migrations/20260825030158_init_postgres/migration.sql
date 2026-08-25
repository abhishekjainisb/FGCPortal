-- CreateEnum
CREATE TYPE "OrgType" AS ENUM ('GSB_COUNCIL', 'PROFESSIONAL_CLUB', 'SOCIAL_CLUB', 'ADMIN_BODY');

-- CreateEnum
CREATE TYPE "Position" AS ENUM ('VOLUNTEER', 'MEMBER', 'LC', 'VP', 'PRESIDENT', 'DIRECTOR');

-- CreateEnum
CREATE TYPE "LedgerEntryType" AS ENUM ('ALLOTTED', 'APPROVED', 'USED');

-- CreateEnum
CREATE TYPE "RequestType" AS ENUM ('EVENT', 'REIMBURSEMENT');

-- CreateEnum
CREATE TYPE "ApprovalStepStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'RETURNED');

-- CreateEnum
CREATE TYPE "EventStatus" AS ENUM ('PENDING_COOWNER_ACCEPTANCE', 'PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'RETURNED_FOR_REVISION', 'CLOSED');

-- CreateEnum
CREATE TYPE "CoOwnerAcceptanceStatus" AS ENUM ('PENDING', 'ACCEPTED', 'DECLINED');

-- CreateEnum
CREATE TYPE "AttachmentCategory" AS ENUM ('ATTENDANCE_SHEET', 'EVENT_PHOTO', 'EVENT_RECORDING', 'RECEIPT', 'OTHER');

-- CreateEnum
CREATE TYPE "AttachmentStorage" AS ENUM ('DRIVE', 'LOCAL_DEV');

-- CreateEnum
CREATE TYPE "CampusScope" AS ENUM ('HYDERABAD', 'MOHALI', 'BOTH');

-- CreateEnum
CREATE TYPE "EventMode" AS ENUM ('IN_PERSON', 'ONLINE');

-- CreateEnum
CREATE TYPE "SpeakerClass" AS ENUM ('INTERNAL_P2P', 'INTERNAL_FACULTY', 'EXTERNAL_INDUSTRY', 'EXTERNAL_ALUMNI');

-- CreateEnum
CREATE TYPE "ExpenseCategory" AS ENUM ('AIRFARE', 'ACCOMMODATION', 'GIFTS_MEMENTOS', 'FNB_CATERING', 'AV_EQUIPMENT', 'TRAVEL_LOCAL', 'MISCELLANEOUS');

-- CreateEnum
CREATE TYPE "PayeeType" AS ENUM ('INDIVIDUAL', 'VENDOR');

-- CreateEnum
CREATE TYPE "PaymentMethod" AS ENUM ('UPI', 'BANK_TRANSFER');

-- CreateEnum
CREATE TYPE "ReimbursementStatus" AS ENUM ('PENDING_APPROVAL', 'APPROVED_AWAITING_PAYMENT', 'REJECTED', 'RETURNED_FOR_REVISION', 'CLOSED');

-- CreateEnum
CREATE TYPE "ExportTrigger" AS ENUM ('SCHEDULED', 'MANUAL');

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "isSuperAdmin" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Campus" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "masterBudget" DOUBLE PRECISION NOT NULL DEFAULT 0,

    CONSTRAINT "Campus_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Organisation" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" "OrgType" NOT NULL,
    "campusId" TEXT NOT NULL,
    "approvalTierKey" TEXT,

    CONSTRAINT "Organisation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrgMembership" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "position" "Position" NOT NULL,
    "startDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endDate" TIMESTAMP(3),

    CONSTRAINT "OrgMembership_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ApprovalChainConfig" (
    "id" TEXT NOT NULL,
    "requestType" "RequestType" NOT NULL,
    "thresholdMin" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "thresholdMax" DOUBLE PRECISION,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ApprovalChainConfig_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ApprovalChainStep" (
    "id" TEXT NOT NULL,
    "chainConfigId" TEXT NOT NULL,
    "stepOrder" INTEGER NOT NULL,
    "approverTierKey" TEXT NOT NULL,

    CONSTRAINT "ApprovalChainStep_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BudgetLedgerEntry" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "type" "LedgerEntryType" NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "eventId" TEXT,
    "reimbursementId" TEXT,
    "note" TEXT,
    "actorId" TEXT NOT NULL,
    "timestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BudgetLedgerEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Event" (
    "id" TEXT NOT NULL,
    "sessionTitle" TEXT NOT NULL,
    "agenda" TEXT NOT NULL,
    "campusScope" "CampusScope" NOT NULL DEFAULT 'HYDERABAD',
    "mode" "EventMode" NOT NULL DEFAULT 'IN_PERSON',
    "sessionAt" TIMESTAMP(3),
    "expectedStudents" INTEGER,
    "registrationLink" TEXT,
    "draftInviteEmail" TEXT,
    "speakerName" TEXT,
    "speakerDesignation" TEXT,
    "speakerClass" "SpeakerClass" NOT NULL DEFAULT 'INTERNAL_P2P',
    "speakerRequirements" TEXT,
    "budgetAirfare" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "budgetAccommodation" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "budgetGifts" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "budgetFnb" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "budgetAv" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "budgetAdditional" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "budgetAdditionalNote" TEXT,
    "estimatedTotalExpense" DOUBLE PRECISION NOT NULL,
    "leadOrgId" TEXT NOT NULL,
    "isMultiClub" BOOLEAN NOT NULL DEFAULT false,
    "status" "EventStatus" NOT NULL DEFAULT 'PENDING_APPROVAL',
    "createdById" TEXT NOT NULL,
    "campusId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "closedAt" TIMESTAMP(3),

    CONSTRAINT "Event_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EventCoOwner" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "sharePercentage" DOUBLE PRECISION NOT NULL,
    "acceptanceStatus" "CoOwnerAcceptanceStatus" NOT NULL DEFAULT 'PENDING',
    "respondedAt" TIMESTAMP(3),
    "respondedById" TEXT,

    CONSTRAINT "EventCoOwner_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ApprovalStep" (
    "id" TEXT NOT NULL,
    "eventId" TEXT,
    "reimbursementId" TEXT,
    "stepOrder" INTEGER NOT NULL,
    "approverOrgId" TEXT NOT NULL,
    "status" "ApprovalStepStatus" NOT NULL DEFAULT 'PENDING',
    "actorId" TEXT,
    "comment" TEXT,
    "actedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ApprovalStep_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EventReport" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "attendanceSheetLink" TEXT,
    "photosLink" TEXT,
    "memoObjective" TEXT,
    "memoDiscussion" TEXT,
    "memoOutcome" TEXT,
    "recordingLink" TEXT,
    "driveFolderId" TEXT,
    "driveFolderUrl" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EventReport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Attachment" (
    "id" TEXT NOT NULL,
    "category" "AttachmentCategory" NOT NULL,
    "fileName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "storage" "AttachmentStorage" NOT NULL,
    "driveFileId" TEXT,
    "driveViewUrl" TEXT,
    "localPath" TEXT,
    "eventId" TEXT,
    "reimbursementId" TEXT,
    "uploadedById" TEXT NOT NULL,
    "uploadedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Attachment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReimbursementRequest" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "payeeType" "PayeeType" NOT NULL,
    "paymentMethod" "PaymentMethod" NOT NULL,
    "payeeName" TEXT NOT NULL,
    "upiId" TEXT,
    "accountNumber" TEXT,
    "ifscCode" TEXT,
    "bankName" TEXT,
    "branchName" TEXT,
    "expenseCategory" "ExpenseCategory" NOT NULL,
    "justification" TEXT NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "receiptLink" TEXT NOT NULL,
    "status" "ReimbursementStatus" NOT NULL DEFAULT 'PENDING_APPROVAL',
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "closedAt" TIMESTAMP(3),
    "closedById" TEXT,

    CONSTRAINT "ReimbursementRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SlaSetting" (
    "id" TEXT NOT NULL,
    "requestType" "RequestType" NOT NULL,
    "reminderDays" INTEGER NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SlaSetting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLogEntry" (
    "id" TEXT NOT NULL,
    "actorId" TEXT,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "beforeState" TEXT,
    "afterState" TEXT,
    "timestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLogEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExportSnapshot" (
    "id" TEXT NOT NULL,
    "triggeredBy" "ExportTrigger" NOT NULL,
    "triggeredById" TEXT,
    "fileLink" TEXT NOT NULL,
    "timestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExportSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LoginOtp" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "consumedAt" TIMESTAMP(3),
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LoginOtp_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "Campus_name_key" ON "Campus"("name");

-- CreateIndex
CREATE INDEX "Organisation_campusId_approvalTierKey_idx" ON "Organisation"("campusId", "approvalTierKey");

-- CreateIndex
CREATE UNIQUE INDEX "Organisation_name_campusId_key" ON "Organisation"("name", "campusId");

-- CreateIndex
CREATE INDEX "OrgMembership_userId_idx" ON "OrgMembership"("userId");

-- CreateIndex
CREATE INDEX "OrgMembership_orgId_idx" ON "OrgMembership"("orgId");

-- CreateIndex
CREATE UNIQUE INDEX "ApprovalChainStep_chainConfigId_stepOrder_key" ON "ApprovalChainStep"("chainConfigId", "stepOrder");

-- CreateIndex
CREATE INDEX "BudgetLedgerEntry_orgId_idx" ON "BudgetLedgerEntry"("orgId");

-- CreateIndex
CREATE INDEX "BudgetLedgerEntry_eventId_idx" ON "BudgetLedgerEntry"("eventId");

-- CreateIndex
CREATE INDEX "Event_leadOrgId_idx" ON "Event"("leadOrgId");

-- CreateIndex
CREATE INDEX "Event_campusId_idx" ON "Event"("campusId");

-- CreateIndex
CREATE UNIQUE INDEX "EventCoOwner_eventId_orgId_key" ON "EventCoOwner"("eventId", "orgId");

-- CreateIndex
CREATE INDEX "ApprovalStep_eventId_idx" ON "ApprovalStep"("eventId");

-- CreateIndex
CREATE INDEX "ApprovalStep_reimbursementId_idx" ON "ApprovalStep"("reimbursementId");

-- CreateIndex
CREATE INDEX "ApprovalStep_approverOrgId_status_idx" ON "ApprovalStep"("approverOrgId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "EventReport_eventId_key" ON "EventReport"("eventId");

-- CreateIndex
CREATE INDEX "Attachment_eventId_idx" ON "Attachment"("eventId");

-- CreateIndex
CREATE INDEX "Attachment_reimbursementId_idx" ON "Attachment"("reimbursementId");

-- CreateIndex
CREATE INDEX "ReimbursementRequest_eventId_idx" ON "ReimbursementRequest"("eventId");

-- CreateIndex
CREATE INDEX "ReimbursementRequest_orgId_idx" ON "ReimbursementRequest"("orgId");

-- CreateIndex
CREATE UNIQUE INDEX "SlaSetting_requestType_key" ON "SlaSetting"("requestType");

-- CreateIndex
CREATE INDEX "AuditLogEntry_entityType_entityId_idx" ON "AuditLogEntry"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "LoginOtp_email_idx" ON "LoginOtp"("email");

-- AddForeignKey
ALTER TABLE "Organisation" ADD CONSTRAINT "Organisation_campusId_fkey" FOREIGN KEY ("campusId") REFERENCES "Campus"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrgMembership" ADD CONSTRAINT "OrgMembership_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrgMembership" ADD CONSTRAINT "OrgMembership_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organisation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApprovalChainStep" ADD CONSTRAINT "ApprovalChainStep_chainConfigId_fkey" FOREIGN KEY ("chainConfigId") REFERENCES "ApprovalChainConfig"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BudgetLedgerEntry" ADD CONSTRAINT "BudgetLedgerEntry_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organisation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BudgetLedgerEntry" ADD CONSTRAINT "BudgetLedgerEntry_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BudgetLedgerEntry" ADD CONSTRAINT "BudgetLedgerEntry_reimbursementId_fkey" FOREIGN KEY ("reimbursementId") REFERENCES "ReimbursementRequest"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BudgetLedgerEntry" ADD CONSTRAINT "BudgetLedgerEntry_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Event" ADD CONSTRAINT "Event_leadOrgId_fkey" FOREIGN KEY ("leadOrgId") REFERENCES "Organisation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Event" ADD CONSTRAINT "Event_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Event" ADD CONSTRAINT "Event_campusId_fkey" FOREIGN KEY ("campusId") REFERENCES "Campus"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventCoOwner" ADD CONSTRAINT "EventCoOwner_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventCoOwner" ADD CONSTRAINT "EventCoOwner_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organisation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventCoOwner" ADD CONSTRAINT "EventCoOwner_respondedById_fkey" FOREIGN KEY ("respondedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApprovalStep" ADD CONSTRAINT "ApprovalStep_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApprovalStep" ADD CONSTRAINT "ApprovalStep_reimbursementId_fkey" FOREIGN KEY ("reimbursementId") REFERENCES "ReimbursementRequest"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApprovalStep" ADD CONSTRAINT "ApprovalStep_approverOrgId_fkey" FOREIGN KEY ("approverOrgId") REFERENCES "Organisation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApprovalStep" ADD CONSTRAINT "ApprovalStep_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventReport" ADD CONSTRAINT "EventReport_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_reimbursementId_fkey" FOREIGN KEY ("reimbursementId") REFERENCES "ReimbursementRequest"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReimbursementRequest" ADD CONSTRAINT "ReimbursementRequest_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReimbursementRequest" ADD CONSTRAINT "ReimbursementRequest_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organisation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReimbursementRequest" ADD CONSTRAINT "ReimbursementRequest_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReimbursementRequest" ADD CONSTRAINT "ReimbursementRequest_closedById_fkey" FOREIGN KEY ("closedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLogEntry" ADD CONSTRAINT "AuditLogEntry_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExportSnapshot" ADD CONSTRAINT "ExportSnapshot_triggeredById_fkey" FOREIGN KEY ("triggeredById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
