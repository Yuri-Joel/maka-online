-- AlterTable
ALTER TABLE "Player" ADD COLUMN     "kos" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "province" TEXT,
ADD COLUMN     "wins" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "MatchStat" (
    "id" TEXT NOT NULL,
    "matchId" TEXT NOT NULL,
    "playerId" TEXT NOT NULL,
    "mode" TEXT NOT NULL,
    "kos" INTEGER NOT NULL,
    "xp" INTEGER NOT NULL,
    "won" BOOLEAN NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MatchStat_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MatchStat_createdAt_idx" ON "MatchStat"("createdAt");

-- CreateIndex
CREATE INDEX "MatchStat_playerId_createdAt_idx" ON "MatchStat"("playerId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "MatchStat_matchId_playerId_key" ON "MatchStat"("matchId", "playerId");

-- CreateIndex
CREATE INDEX "Player_xp_idx" ON "Player"("xp");

-- CreateIndex
CREATE INDEX "Player_kos_idx" ON "Player"("kos");

-- CreateIndex
CREATE INDEX "Player_province_idx" ON "Player"("province");

-- AddForeignKey
ALTER TABLE "MatchStat" ADD CONSTRAINT "MatchStat_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE CASCADE ON UPDATE CASCADE;

