-- CreateEnum
CREATE TYPE "GalleryVisibility" AS ENUM ('PUBLIC', 'PRIVATE');

-- DropIndex
DROP INDEX "Gallery_isPublished_createdAt_idx";

-- AlterTable
ALTER TABLE "Gallery" ADD COLUMN     "visibility" "GalleryVisibility" NOT NULL DEFAULT 'PUBLIC';

-- CreateTable
CREATE TABLE "GalleryAccess" (
    "id" UUID NOT NULL,
    "galleryId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GalleryAccess_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "GalleryAccess_userId_createdAt_idx" ON "GalleryAccess"("userId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "GalleryAccess_galleryId_idx" ON "GalleryAccess"("galleryId");

-- CreateIndex
CREATE UNIQUE INDEX "GalleryAccess_galleryId_userId_key" ON "GalleryAccess"("galleryId", "userId");

-- CreateIndex
CREATE INDEX "Gallery_isPublished_visibility_createdAt_idx" ON "Gallery"("isPublished", "visibility", "createdAt" DESC);

-- AddForeignKey
ALTER TABLE "GalleryAccess" ADD CONSTRAINT "GalleryAccess_galleryId_fkey" FOREIGN KEY ("galleryId") REFERENCES "Gallery"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GalleryAccess" ADD CONSTRAINT "GalleryAccess_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
