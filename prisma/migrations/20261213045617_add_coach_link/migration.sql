-- CreateEnum
CREATE TYPE "CoachLinkStatus" AS ENUM ('invited', 'active', 'revoked');

-- CreateTable
CREATE TABLE "CoachLink" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "coachId" TEXT,
    "status" "CoachLinkStatus" NOT NULL DEFAULT 'invited',
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "acceptedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CoachLink_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CoachLink_tokenHash_key" ON "CoachLink"("tokenHash");

-- CreateIndex
CREATE INDEX "CoachLink_userId_status_idx" ON "CoachLink"("userId", "status");

-- CreateIndex
CREATE INDEX "CoachLink_coachId_status_idx" ON "CoachLink"("coachId", "status");

-- AddForeignKey
ALTER TABLE "CoachLink" ADD CONSTRAINT "CoachLink_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CoachLink" ADD CONSTRAINT "CoachLink_coachId_fkey" FOREIGN KEY ("coachId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
