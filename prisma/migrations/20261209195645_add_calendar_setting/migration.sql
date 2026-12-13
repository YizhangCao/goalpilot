-- CreateEnum
CREATE TYPE "CalendarSourceKind" AS ENUM ('demo');

-- CreateTable
CREATE TABLE "CalendarSetting" (
    "ownerId" TEXT NOT NULL,
    "source" "CalendarSourceKind" NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CalendarSetting_pkey" PRIMARY KEY ("ownerId")
);
