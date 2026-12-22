-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "AssetKind" ADD VALUE 'PROFILE_COVER';
ALTER TYPE "AssetKind" ADD VALUE 'PORTFOLIO_IMAGE';
ALTER TYPE "AssetKind" ADD VALUE 'STUDIO_IMAGE';
ALTER TYPE "AssetKind" ADD VALUE 'EDITING_BEFORE';
ALTER TYPE "AssetKind" ADD VALUE 'EDITING_AFTER';
ALTER TYPE "AssetKind" ADD VALUE 'PRINT_PREVIEW';
ALTER TYPE "AssetKind" ADD VALUE 'RESOURCE_FILE';

-- AlterTable
ALTER TABLE "MediaAsset" ADD COLUMN     "deliveryType" TEXT NOT NULL DEFAULT 'upload',
ADD COLUMN     "resourceType" TEXT NOT NULL DEFAULT 'image',
ADD COLUMN     "storageProvider" TEXT NOT NULL DEFAULT 'CLOUDINARY',
ALTER COLUMN "width" DROP NOT NULL,
ALTER COLUMN "height" DROP NOT NULL;

-- CreateIndex
CREATE INDEX "MediaAsset_kind_createdAt_idx" ON "MediaAsset"("kind", "createdAt");
