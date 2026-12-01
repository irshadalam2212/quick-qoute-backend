-- DropForeignKey
ALTER TABLE `Category` DROP FOREIGN KEY `Category_createdById_fkey`;

-- DropForeignKey
ALTER TABLE `Invoice` DROP FOREIGN KEY `Invoice_createdById_fkey`;

-- DropForeignKey
ALTER TABLE `Invoice` DROP FOREIGN KEY `Invoice_quotationId_fkey`;

-- DropForeignKey
ALTER TABLE `InvoiceItem` DROP FOREIGN KEY `InvoiceItem_unitId_fkey`;

-- DropForeignKey
ALTER TABLE `Item` DROP FOREIGN KEY `Item_categoryId_fkey`;

-- DropForeignKey
ALTER TABLE `Item` DROP FOREIGN KEY `Item_createdById_fkey`;

-- DropForeignKey
ALTER TABLE `Item` DROP FOREIGN KEY `Item_unitId_fkey`;

-- DropForeignKey
ALTER TABLE `Payment` DROP FOREIGN KEY `Payment_createdById_fkey`;

-- DropForeignKey
ALTER TABLE `Payment` DROP FOREIGN KEY `Payment_invoiceId_fkey`;

-- DropForeignKey
ALTER TABLE `Quotation` DROP FOREIGN KEY `Quotation_createdById_fkey`;

-- DropForeignKey
ALTER TABLE `QuotationItem` DROP FOREIGN KEY `QuotationItem_unitId_fkey`;

-- DropIndex
DROP INDEX `Category_code_key` ON `Category`;

-- DropIndex
DROP INDEX `Category_createdById_fkey` ON `Category`;

-- DropIndex
DROP INDEX `Category_name_key` ON `Category`;

-- DropIndex
DROP INDEX `Invoice_createdById_fkey` ON `Invoice`;

-- DropIndex
DROP INDEX `InvoiceItem_unitId_fkey` ON `InvoiceItem`;

-- DropIndex
DROP INDEX `Quotation_createdById_fkey` ON `Quotation`;

-- DropIndex
DROP INDEX `Quotation_quotationNo_key` ON `Quotation`;

-- DropIndex
DROP INDEX `QuotationItem_unitId_fkey` ON `QuotationItem`;

-- AlterTable
ALTER TABLE `Category` DROP COLUMN `createdById`,
    ADD COLUMN `createdByUserId` INTEGER NULL,
    ADD COLUMN `organizationId` INTEGER NOT NULL,
    MODIFY `name` VARCHAR(120) NOT NULL,
    MODIFY `code` VARCHAR(40) NOT NULL;

-- AlterTable
ALTER TABLE `Invoice` DROP COLUMN `address`,
    DROP COLUMN `clientName`,
    DROP COLUMN `createdById`,
    DROP COLUMN `discount`,
    DROP COLUMN `grandTotal`,
    DROP COLUMN `paymentStatus`,
    ADD COLUMN `billingAddressSnapshot` TEXT NULL,
    ADD COLUMN `createdByUserId` INTEGER NOT NULL,
    ADD COLUMN `currencyCode` CHAR(3) NOT NULL DEFAULT 'INR',
    ADD COLUMN `customerEmailSnapshot` VARCHAR(191) NULL,
    ADD COLUMN `customerId` INTEGER NULL,
    ADD COLUMN `customerNameSnapshot` VARCHAR(191) NOT NULL,
    ADD COLUMN `customerPhoneSnapshot` VARCHAR(40) NULL,
    ADD COLUMN `discountAmount` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    ADD COLUMN `discountType` ENUM('AMOUNT', 'PERCENT') NOT NULL DEFAULT 'AMOUNT',
    ADD COLUMN `discountValue` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    ADD COLUMN `dueDate` DATE NULL,
    ADD COLUMN `invoiceNo` VARCHAR(50) NOT NULL,
    ADD COLUMN `issueDate` DATE NOT NULL,
    ADD COLUMN `notes` TEXT NULL,
    ADD COLUMN `organizationId` INTEGER NOT NULL,
    ADD COLUMN `projectId` INTEGER NULL,
    ADD COLUMN `projectNameSnapshot` VARCHAR(191) NULL,
    ADD COLUMN `siteAddressSnapshot` TEXT NULL,
    ADD COLUMN `status` ENUM('DRAFT', 'ISSUED', 'VOID') NOT NULL DEFAULT 'DRAFT',
    ADD COLUMN `termsSnapshot` TEXT NULL,
    ADD COLUMN `total` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    MODIFY `subtotal` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    MODIFY `taxRate` DECIMAL(5, 2) NOT NULL DEFAULT 0,
    MODIFY `taxAmount` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    MODIFY `quotationId` INTEGER NULL;

-- AlterTable
ALTER TABLE `InvoiceItem` DROP COLUMN `price`,
    DROP COLUMN `total`,
    ADD COLUMN `catalogItemId` INTEGER NULL,
    ADD COLUMN `discountAmount` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    ADD COLUMN `lineSubtotal` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    ADD COLUMN `lineTotal` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    ADD COLUMN `sortOrder` INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN `taxAmount` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    ADD COLUMN `unitNameSnapshot` VARCHAR(40) NULL,
    ADD COLUMN `unitPrice` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    MODIFY `quantity` DECIMAL(12, 3) NOT NULL DEFAULT 1,
    MODIFY `taxRate` DECIMAL(5, 2) NOT NULL DEFAULT 0,
    MODIFY `unitId` INTEGER NULL;

-- AlterTable
ALTER TABLE `Quotation` DROP COLUMN `address`,
    DROP COLUMN `clientName`,
    DROP COLUMN `createdById`,
    DROP COLUMN `date`,
    DROP COLUMN `discount`,
    DROP COLUMN `grandTotal`,
    DROP COLUMN `instructions`,
    DROP COLUMN `projectName`,
    ADD COLUMN `acceptedAt` DATETIME(3) NULL,
    ADD COLUMN `billingAddressSnapshot` TEXT NULL,
    ADD COLUMN `convertedAt` DATETIME(3) NULL,
    ADD COLUMN `createdByUserId` INTEGER NOT NULL,
    ADD COLUMN `currencyCode` CHAR(3) NOT NULL DEFAULT 'INR',
    ADD COLUMN `customerEmailSnapshot` VARCHAR(191) NULL,
    ADD COLUMN `customerId` INTEGER NULL,
    ADD COLUMN `customerNameSnapshot` VARCHAR(191) NOT NULL,
    ADD COLUMN `customerPhoneSnapshot` VARCHAR(40) NULL,
    ADD COLUMN `discountAmount` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    ADD COLUMN `discountType` ENUM('AMOUNT', 'PERCENT') NOT NULL DEFAULT 'AMOUNT',
    ADD COLUMN `discountValue` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    ADD COLUMN `issueDate` DATE NOT NULL,
    ADD COLUMN `notes` TEXT NULL,
    ADD COLUMN `organizationId` INTEGER NOT NULL,
    ADD COLUMN `projectId` INTEGER NULL,
    ADD COLUMN `projectNameSnapshot` VARCHAR(191) NULL,
    ADD COLUMN `rejectedAt` DATETIME(3) NULL,
    ADD COLUMN `sentAt` DATETIME(3) NULL,
    ADD COLUMN `siteAddressSnapshot` TEXT NULL,
    ADD COLUMN `termsSnapshot` TEXT NULL,
    ADD COLUMN `total` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    ADD COLUMN `validUntil` DATE NULL,
    ADD COLUMN `viewedAt` DATETIME(3) NULL,
    MODIFY `quotationNo` VARCHAR(50) NOT NULL,
    MODIFY `subtotal` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    MODIFY `taxRate` DECIMAL(5, 2) NOT NULL DEFAULT 0,
    MODIFY `taxAmount` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    MODIFY `status` ENUM('DRAFT', 'SENT', 'VIEWED', 'ACCEPTED', 'REJECTED', 'EXPIRED', 'CONVERTED', 'CANCELLED') NOT NULL DEFAULT 'DRAFT';

-- AlterTable
ALTER TABLE `QuotationItem` DROP COLUMN `price`,
    DROP COLUMN `total`,
    ADD COLUMN `catalogItemId` INTEGER NULL,
    ADD COLUMN `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    ADD COLUMN `discountAmount` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    ADD COLUMN `lineSubtotal` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    ADD COLUMN `lineTotal` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    ADD COLUMN `pricingMode` ENUM('LUMP_SUM', 'QUANTITY_RATE') NOT NULL DEFAULT 'QUANTITY_RATE',
    ADD COLUMN `sortOrder` INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN `taxAmount` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    ADD COLUMN `unitNameSnapshot` VARCHAR(40) NULL,
    ADD COLUMN `unitPrice` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    ADD COLUMN `updatedAt` DATETIME(3) NOT NULL,
    MODIFY `quantity` DECIMAL(12, 3) NOT NULL DEFAULT 1,
    MODIFY `taxRate` DECIMAL(5, 2) NOT NULL DEFAULT 0,
    MODIFY `unitId` INTEGER NULL;

-- AlterTable
ALTER TABLE `Unit` DROP COLUMN `category`,
    DROP COLUMN `updatedAt`,
    ADD COLUMN `dimension` ENUM('COUNT', 'AREA', 'LENGTH', 'VOLUME', 'WEIGHT', 'TIME', 'OTHER') NOT NULL DEFAULT 'OTHER',
    MODIFY `name` VARCHAR(80) NOT NULL,
    MODIFY `shortName` VARCHAR(20) NOT NULL;

-- AlterTable
ALTER TABLE `User` DROP COLUMN `address`,
    DROP COLUMN `alternateMobile`,
    DROP COLUMN `companyName`,
    DROP COLUMN `gstNumber`,
    DROP COLUMN `logo`,
    DROP COLUMN `mobileNumber`,
    DROP COLUMN `panNumber`,
    DROP COLUMN `password`,
    DROP COLUMN `refreshToken`,
    DROP COLUMN `role`,
    DROP COLUMN `services`,
    DROP COLUMN `signature`,
    DROP COLUMN `website`,
    ADD COLUMN `passwordHash` VARCHAR(255) NOT NULL,
    ADD COLUMN `platformRole` ENUM('NONE', 'SUPPORT_ADMIN') NOT NULL DEFAULT 'NONE',
    ADD COLUMN `status` ENUM('ACTIVE', 'DISABLED') NOT NULL DEFAULT 'ACTIVE',
    MODIFY `name` VARCHAR(120) NOT NULL;

-- DropTable
DROP TABLE `Item`;

-- DropTable
DROP TABLE `Payment`;

-- CreateTable
CREATE TABLE `AuthSession` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `userId` INTEGER NOT NULL,
    `organizationId` INTEGER NOT NULL,
    `refreshTokenHash` VARCHAR(255) NOT NULL,
    `expiresAt` DATETIME(3) NOT NULL,
    `revokedAt` DATETIME(3) NULL,
    `ipAddress` VARCHAR(45) NULL,
    `userAgent` VARCHAR(512) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `lastUsedAt` DATETIME(3) NULL,

    UNIQUE INDEX `AuthSession_refreshTokenHash_key`(`refreshTokenHash`),
    INDEX `AuthSession_userId_expiresAt_idx`(`userId`, `expiresAt`),
    INDEX `AuthSession_organizationId_revokedAt_idx`(`organizationId`, `revokedAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Organization` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(191) NOT NULL,
    `slug` VARCHAR(100) NOT NULL,
    `status` ENUM('ACTIVE', 'SUSPENDED', 'CLOSED') NOT NULL DEFAULT 'ACTIVE',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `Organization_slug_key`(`slug`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `OrganizationSettings` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `organizationId` INTEGER NOT NULL,
    `legalName` VARCHAR(191) NULL,
    `companyName` VARCHAR(191) NULL,
    `email` VARCHAR(191) NULL,
    `phone` VARCHAR(40) NULL,
    `alternatePhone` VARCHAR(40) NULL,
    `website` VARCHAR(255) NULL,
    `gstNumber` VARCHAR(40) NULL,
    `panNumber` VARCHAR(20) NULL,
    `services` TEXT NULL,
    `address` TEXT NULL,
    `logoUrl` VARCHAR(1024) NULL,
    `signatureUrl` VARCHAR(1024) NULL,
    `defaultCurrency` CHAR(3) NOT NULL DEFAULT 'INR',
    `locale` VARCHAR(20) NOT NULL DEFAULT 'en-IN',
    `timeZone` VARCHAR(64) NOT NULL DEFAULT 'Asia/Kolkata',
    `quotationPrefix` VARCHAR(20) NULL,
    `invoicePrefix` VARCHAR(20) NULL,
    `quotationValidityDays` INTEGER NOT NULL DEFAULT 15,
    `defaultTerms` TEXT NULL,
    `bankAccountName` VARCHAR(191) NULL,
    `bankName` VARCHAR(191) NULL,
    `bankAccountNumber` VARCHAR(64) NULL,
    `bankIfsc` VARCHAR(20) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `OrganizationSettings_organizationId_key`(`organizationId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `OrganizationMember` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `organizationId` INTEGER NOT NULL,
    `userId` INTEGER NOT NULL,
    `role` ENUM('OWNER', 'ADMIN', 'ESTIMATOR', 'ACCOUNTANT', 'VIEWER') NOT NULL DEFAULT 'ESTIMATOR',
    `status` ENUM('ACTIVE', 'SUSPENDED') NOT NULL DEFAULT 'ACTIVE',
    `joinedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `OrganizationMember_userId_status_idx`(`userId`, `status`),
    UNIQUE INDEX `OrganizationMember_organizationId_userId_key`(`organizationId`, `userId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `OrganizationInvitation` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `organizationId` INTEGER NOT NULL,
    `email` VARCHAR(191) NOT NULL,
    `role` ENUM('OWNER', 'ADMIN', 'ESTIMATOR', 'ACCOUNTANT', 'VIEWER') NOT NULL,
    `tokenHash` VARCHAR(255) NOT NULL,
    `invitedByUserId` INTEGER NOT NULL,
    `expiresAt` DATETIME(3) NOT NULL,
    `acceptedAt` DATETIME(3) NULL,
    `revokedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `OrganizationInvitation_tokenHash_key`(`tokenHash`),
    INDEX `OrganizationInvitation_organizationId_email_idx`(`organizationId`, `email`),
    INDEX `OrganizationInvitation_expiresAt_idx`(`expiresAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Customer` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `organizationId` INTEGER NOT NULL,
    `type` ENUM('INDIVIDUAL', 'BUSINESS', 'SOCIETY', 'OTHER') NOT NULL DEFAULT 'INDIVIDUAL',
    `name` VARCHAR(191) NOT NULL,
    `contactName` VARCHAR(191) NULL,
    `email` VARCHAR(191) NULL,
    `phone` VARCHAR(40) NULL,
    `alternatePhone` VARCHAR(40) NULL,
    `gstNumber` VARCHAR(40) NULL,
    `panNumber` VARCHAR(20) NULL,
    `billingAddress` TEXT NULL,
    `notes` TEXT NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `Customer_organizationId_name_idx`(`organizationId`, `name`),
    INDEX `Customer_organizationId_email_idx`(`organizationId`, `email`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Project` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `organizationId` INTEGER NOT NULL,
    `customerId` INTEGER NULL,
    `name` VARCHAR(191) NOT NULL,
    `reference` VARCHAR(100) NULL,
    `siteAddress` TEXT NULL,
    `notes` TEXT NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `Project_organizationId_name_idx`(`organizationId`, `name`),
    INDEX `Project_customerId_idx`(`customerId`),
    UNIQUE INDEX `Project_organizationId_reference_key`(`organizationId`, `reference`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `CatalogItem` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `organizationId` INTEGER NOT NULL,
    `categoryId` INTEGER NOT NULL,
    `unitId` INTEGER NOT NULL,
    `createdByUserId` INTEGER NULL,
    `description` TEXT NOT NULL,
    `baseRate` DECIMAL(14, 2) NOT NULL,
    `taxRate` DECIMAL(5, 2) NOT NULL DEFAULT 0,
    `notes` TEXT NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `CatalogItem_organizationId_categoryId_isActive_idx`(`organizationId`, `categoryId`, `isActive`),
    INDEX `CatalogItem_organizationId_description_idx`(`organizationId`, `description`(100)),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `QuotationRevision` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `quotationId` INTEGER NOT NULL,
    `revisionNumber` INTEGER NOT NULL,
    `snapshot` JSON NOT NULL,
    `createdByUserId` INTEGER NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `QuotationRevision_createdAt_idx`(`createdAt`),
    UNIQUE INDEX `QuotationRevision_quotationId_revisionNumber_key`(`quotationId`, `revisionNumber`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `QuotationShare` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `quotationId` INTEGER NOT NULL,
    `tokenHash` VARCHAR(255) NOT NULL,
    `response` ENUM('PENDING', 'ACCEPTED', 'REJECTED') NOT NULL DEFAULT 'PENDING',
    `expiresAt` DATETIME(3) NULL,
    `firstViewedAt` DATETIME(3) NULL,
    `lastViewedAt` DATETIME(3) NULL,
    `respondedAt` DATETIME(3) NULL,
    `responseNote` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `QuotationShare_tokenHash_key`(`tokenHash`),
    INDEX `QuotationShare_quotationId_expiresAt_idx`(`quotationId`, `expiresAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `QuotationEvent` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `quotationId` INTEGER NOT NULL,
    `actorUserId` INTEGER NULL,
    `eventType` ENUM('CREATED', 'UPDATED', 'SENT', 'VIEWED', 'ACCEPTED', 'REJECTED', 'EXPIRED', 'CONVERTED_TO_INVOICE', 'CANCELLED') NOT NULL,
    `message` TEXT NULL,
    `metadata` JSON NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `QuotationEvent_quotationId_createdAt_idx`(`quotationId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `PaymentRecord` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `organizationId` INTEGER NOT NULL,
    `invoiceId` INTEGER NOT NULL,
    `recordedByUserId` INTEGER NOT NULL,
    `amount` DECIMAL(14, 2) NOT NULL,
    `currencyCode` CHAR(3) NOT NULL DEFAULT 'INR',
    `paidAt` DATETIME(3) NOT NULL,
    `method` ENUM('CASH', 'BANK_TRANSFER', 'UPI', 'CARD', 'CHEQUE', 'OTHER') NOT NULL,
    `reference` VARCHAR(191) NULL,
    `notes` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `PaymentRecord_organizationId_paidAt_idx`(`organizationId`, `paidAt`),
    INDEX `PaymentRecord_invoiceId_paidAt_idx`(`invoiceId`, `paidAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `SubscriptionPlan` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `code` VARCHAR(40) NOT NULL,
    `name` VARCHAR(100) NOT NULL,
    `description` TEXT NULL,
    `monthlyPrice` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    `yearlyPrice` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    `currencyCode` CHAR(3) NOT NULL DEFAULT 'INR',
    `maxMembers` INTEGER NULL,
    `maxQuotationsMonth` INTEGER NULL,
    `maxStorageMb` INTEGER NULL,
    `features` JSON NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `SubscriptionPlan_code_key`(`code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `OrganizationSubscription` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `organizationId` INTEGER NOT NULL,
    `planId` INTEGER NOT NULL,
    `provider` ENUM('STRIPE', 'RAZORPAY', 'MANUAL') NOT NULL DEFAULT 'MANUAL',
    `providerCustomerId` VARCHAR(191) NULL,
    `providerSubscriptionId` VARCHAR(191) NULL,
    `status` ENUM('TRIALING', 'ACTIVE', 'PAST_DUE', 'CANCELLED', 'EXPIRED') NOT NULL DEFAULT 'TRIALING',
    `currentPeriodStart` DATETIME(3) NULL,
    `currentPeriodEnd` DATETIME(3) NULL,
    `trialEndsAt` DATETIME(3) NULL,
    `cancelAtPeriodEnd` BOOLEAN NOT NULL DEFAULT false,
    `cancelledAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `OrganizationSubscription_providerSubscriptionId_key`(`providerSubscriptionId`),
    INDEX `OrganizationSubscription_organizationId_status_idx`(`organizationId`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `UsageCounter` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `organizationId` INTEGER NOT NULL,
    `metric` VARCHAR(60) NOT NULL,
    `periodStart` DATE NOT NULL,
    `count` INTEGER NOT NULL DEFAULT 0,
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `UsageCounter_organizationId_metric_periodStart_key`(`organizationId`, `metric`, `periodStart`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `AuditLog` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `organizationId` INTEGER NOT NULL,
    `actorUserId` INTEGER NULL,
    `action` VARCHAR(100) NOT NULL,
    `entityType` VARCHAR(80) NOT NULL,
    `entityId` VARCHAR(80) NOT NULL,
    `metadata` JSON NULL,
    `ipAddress` VARCHAR(45) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `AuditLog_organizationId_createdAt_idx`(`organizationId`, `createdAt`),
    INDEX `AuditLog_entityType_entityId_idx`(`entityType`, `entityId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `Category_organizationId_isActive_idx` ON `Category`(`organizationId`, `isActive`);

-- CreateIndex
CREATE UNIQUE INDEX `Category_organizationId_name_key` ON `Category`(`organizationId`, `name`);

-- CreateIndex
CREATE UNIQUE INDEX `Category_organizationId_code_key` ON `Category`(`organizationId`, `code`);

-- CreateIndex
CREATE INDEX `Invoice_organizationId_status_issueDate_idx` ON `Invoice`(`organizationId`, `status`, `issueDate`);

-- CreateIndex
CREATE INDEX `Invoice_customerId_issueDate_idx` ON `Invoice`(`customerId`, `issueDate`);

-- CreateIndex
CREATE UNIQUE INDEX `Invoice_organizationId_invoiceNo_key` ON `Invoice`(`organizationId`, `invoiceNo`);

-- CreateIndex
CREATE INDEX `InvoiceItem_invoiceId_sortOrder_idx` ON `InvoiceItem`(`invoiceId`, `sortOrder`);

-- CreateIndex
CREATE INDEX `InvoiceItem_catalogItemId_idx` ON `InvoiceItem`(`catalogItemId`);

-- CreateIndex
CREATE INDEX `Quotation_organizationId_status_createdAt_idx` ON `Quotation`(`organizationId`, `status`, `createdAt`);

-- CreateIndex
CREATE INDEX `Quotation_customerId_createdAt_idx` ON `Quotation`(`customerId`, `createdAt`);

-- CreateIndex
CREATE INDEX `Quotation_projectId_idx` ON `Quotation`(`projectId`);

-- CreateIndex
CREATE UNIQUE INDEX `Quotation_organizationId_quotationNo_key` ON `Quotation`(`organizationId`, `quotationNo`);

-- CreateIndex
CREATE INDEX `QuotationItem_quotationId_sortOrder_idx` ON `QuotationItem`(`quotationId`, `sortOrder`);

-- CreateIndex
CREATE INDEX `QuotationItem_catalogItemId_idx` ON `QuotationItem`(`catalogItemId`);

-- AddForeignKey
ALTER TABLE `AuthSession` ADD CONSTRAINT `AuthSession_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AuthSession` ADD CONSTRAINT `AuthSession_organizationId_fkey` FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `OrganizationSettings` ADD CONSTRAINT `OrganizationSettings_organizationId_fkey` FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `OrganizationMember` ADD CONSTRAINT `OrganizationMember_organizationId_fkey` FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `OrganizationMember` ADD CONSTRAINT `OrganizationMember_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `OrganizationInvitation` ADD CONSTRAINT `OrganizationInvitation_organizationId_fkey` FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `OrganizationInvitation` ADD CONSTRAINT `OrganizationInvitation_invitedByUserId_fkey` FOREIGN KEY (`invitedByUserId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Customer` ADD CONSTRAINT `Customer_organizationId_fkey` FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Project` ADD CONSTRAINT `Project_organizationId_fkey` FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Project` ADD CONSTRAINT `Project_customerId_fkey` FOREIGN KEY (`customerId`) REFERENCES `Customer`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Category` ADD CONSTRAINT `Category_organizationId_fkey` FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Category` ADD CONSTRAINT `Category_createdByUserId_fkey` FOREIGN KEY (`createdByUserId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CatalogItem` ADD CONSTRAINT `CatalogItem_organizationId_fkey` FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CatalogItem` ADD CONSTRAINT `CatalogItem_categoryId_fkey` FOREIGN KEY (`categoryId`) REFERENCES `Category`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CatalogItem` ADD CONSTRAINT `CatalogItem_unitId_fkey` FOREIGN KEY (`unitId`) REFERENCES `Unit`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CatalogItem` ADD CONSTRAINT `CatalogItem_createdByUserId_fkey` FOREIGN KEY (`createdByUserId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Quotation` ADD CONSTRAINT `Quotation_organizationId_fkey` FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Quotation` ADD CONSTRAINT `Quotation_customerId_fkey` FOREIGN KEY (`customerId`) REFERENCES `Customer`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Quotation` ADD CONSTRAINT `Quotation_projectId_fkey` FOREIGN KEY (`projectId`) REFERENCES `Project`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Quotation` ADD CONSTRAINT `Quotation_createdByUserId_fkey` FOREIGN KEY (`createdByUserId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `QuotationItem` ADD CONSTRAINT `QuotationItem_catalogItemId_fkey` FOREIGN KEY (`catalogItemId`) REFERENCES `CatalogItem`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `QuotationItem` ADD CONSTRAINT `QuotationItem_unitId_fkey` FOREIGN KEY (`unitId`) REFERENCES `Unit`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `QuotationRevision` ADD CONSTRAINT `QuotationRevision_quotationId_fkey` FOREIGN KEY (`quotationId`) REFERENCES `Quotation`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `QuotationRevision` ADD CONSTRAINT `QuotationRevision_createdByUserId_fkey` FOREIGN KEY (`createdByUserId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `QuotationShare` ADD CONSTRAINT `QuotationShare_quotationId_fkey` FOREIGN KEY (`quotationId`) REFERENCES `Quotation`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `QuotationEvent` ADD CONSTRAINT `QuotationEvent_quotationId_fkey` FOREIGN KEY (`quotationId`) REFERENCES `Quotation`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `QuotationEvent` ADD CONSTRAINT `QuotationEvent_actorUserId_fkey` FOREIGN KEY (`actorUserId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Invoice` ADD CONSTRAINT `Invoice_organizationId_fkey` FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Invoice` ADD CONSTRAINT `Invoice_quotationId_fkey` FOREIGN KEY (`quotationId`) REFERENCES `Quotation`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Invoice` ADD CONSTRAINT `Invoice_customerId_fkey` FOREIGN KEY (`customerId`) REFERENCES `Customer`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Invoice` ADD CONSTRAINT `Invoice_projectId_fkey` FOREIGN KEY (`projectId`) REFERENCES `Project`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Invoice` ADD CONSTRAINT `Invoice_createdByUserId_fkey` FOREIGN KEY (`createdByUserId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `InvoiceItem` ADD CONSTRAINT `InvoiceItem_catalogItemId_fkey` FOREIGN KEY (`catalogItemId`) REFERENCES `CatalogItem`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `InvoiceItem` ADD CONSTRAINT `InvoiceItem_unitId_fkey` FOREIGN KEY (`unitId`) REFERENCES `Unit`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `PaymentRecord` ADD CONSTRAINT `PaymentRecord_organizationId_fkey` FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `PaymentRecord` ADD CONSTRAINT `PaymentRecord_invoiceId_fkey` FOREIGN KEY (`invoiceId`) REFERENCES `Invoice`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `PaymentRecord` ADD CONSTRAINT `PaymentRecord_recordedByUserId_fkey` FOREIGN KEY (`recordedByUserId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `OrganizationSubscription` ADD CONSTRAINT `OrganizationSubscription_organizationId_fkey` FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `OrganizationSubscription` ADD CONSTRAINT `OrganizationSubscription_planId_fkey` FOREIGN KEY (`planId`) REFERENCES `SubscriptionPlan`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `UsageCounter` ADD CONSTRAINT `UsageCounter_organizationId_fkey` FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AuditLog` ADD CONSTRAINT `AuditLog_organizationId_fkey` FOREIGN KEY (`organizationId`) REFERENCES `Organization`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AuditLog` ADD CONSTRAINT `AuditLog_actorUserId_fkey` FOREIGN KEY (`actorUserId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- RenameIndex
ALTER TABLE `Invoice` RENAME INDEX `Invoice_quotationId_fkey` TO `Invoice_quotationId_idx`;
