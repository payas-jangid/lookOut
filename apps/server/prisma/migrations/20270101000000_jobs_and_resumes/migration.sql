-- CreateEnum
CREATE TYPE "JobStatus" AS ENUM ('SAVED', 'APPLIED', 'SKIPPED');

-- CreateEnum
CREATE TYPE "JobType" AS ENUM ('INTERNSHIP', 'FULL_TIME', 'PART_TIME', 'CONTRACT', 'UNKNOWN');

-- CreateEnum
CREATE TYPE "WorkMode" AS ENUM ('REMOTE', 'HYBRID', 'ONSITE', 'UNKNOWN');

-- CreateEnum
CREATE TYPE "ExtractorSource" AS ENUM ('HEURISTIC', 'LLM', 'HYBRID');

-- CreateTable
CREATE TABLE "UserProfile" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "gradYear" INTEGER,
    "degree" TEXT,
    "branch" TEXT,
    "cgpa" DOUBLE PRECISION,
    "cgpaScale" DOUBLE PRECISION,
    "preferredLocations" TEXT[],
    "targetRoles" TEXT[],
    "openToUnpaid" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UserProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LatexResume" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "contentTex" TEXT NOT NULL,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LatexResume_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JobOpening" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "clusterId" TEXT,
    "sourceUrl" TEXT,
    "canonicalSourceUrl" TEXT,
    "applyUrl" TEXT,
    "roleTitle" TEXT NOT NULL,
    "company" TEXT,
    "jobType" "JobType" NOT NULL DEFAULT 'UNKNOWN',
    "workMode" "WorkMode" NOT NULL DEFAULT 'UNKNOWN',
    "location" TEXT,
    "eligibleBatches" INTEGER[],
    "degreeHints" TEXT[],
    "minCgpa" DOUBLE PRECISION,
    "cgpaScale" DOUBLE PRECISION,
    "compensation" TEXT,
    "isUnpaid" BOOLEAN NOT NULL DEFAULT false,
    "duration" TEXT,
    "deadline" TEXT,
    "requiredSkills" TEXT[],
    "preferredSkills" TEXT[],
    "summaryBullets" TEXT[],
    "rawText" TEXT NOT NULL,
    "extractorSource" "ExtractorSource" NOT NULL DEFAULT 'HEURISTIC',
    "fetchWarning" TEXT,
    "status" "JobStatus" NOT NULL DEFAULT 'SAVED',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "JobOpening_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "UserProfile_userId_key" ON "UserProfile"("userId");

-- CreateIndex
CREATE INDEX "LatexResume_userId_isDefault_idx" ON "LatexResume"("userId", "isDefault");

-- CreateIndex
CREATE INDEX "JobOpening_userId_status_updatedAt_idx" ON "JobOpening"("userId", "status", "updatedAt" DESC);

-- CreateIndex
CREATE INDEX "JobOpening_userId_canonicalSourceUrl_idx" ON "JobOpening"("userId", "canonicalSourceUrl");

-- CreateIndex
CREATE INDEX "JobOpening_userId_clusterId_idx" ON "JobOpening"("userId", "clusterId");

-- AddForeignKey
ALTER TABLE "UserProfile" ADD CONSTRAINT "UserProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LatexResume" ADD CONSTRAINT "LatexResume_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JobOpening" ADD CONSTRAINT "JobOpening_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JobOpening" ADD CONSTRAINT "JobOpening_clusterId_fkey" FOREIGN KEY ("clusterId") REFERENCES "Cluster"("id") ON DELETE SET NULL ON UPDATE CASCADE;
