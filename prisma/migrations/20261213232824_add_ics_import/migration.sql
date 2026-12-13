-- AlterEnum
ALTER TYPE "CalendarSourceKind" ADD VALUE 'ics';

-- CreateTable
CREATE TABLE "IcsImport" (
    "ownerId" TEXT NOT NULL,
    "importedAt" TIMESTAMP(3) NOT NULL,
    "rangeStart" TIMESTAMP(3) NOT NULL,
    "rangeEnd" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "IcsImport_pkey" PRIMARY KEY ("ownerId")
);

-- CreateTable
CREATE TABLE "IcsBusyInterval" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "start" TIMESTAMP(3) NOT NULL,
    "end" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "IcsBusyInterval_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "IcsBusyInterval_ownerId_start_idx" ON "IcsBusyInterval"("ownerId", "start");

-- AddForeignKey
ALTER TABLE "IcsBusyInterval" ADD CONSTRAINT "IcsBusyInterval_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "IcsImport"("ownerId") ON DELETE CASCADE ON UPDATE CASCADE;
