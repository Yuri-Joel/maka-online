-- Nome único (nicknameKey) e aparência do lutador (AvatarConfig).

-- AlterTable
ALTER TABLE "Player" ADD COLUMN     "nicknameKey" TEXT;

-- Os jogadores que já existem: o mais recente de cada nome fica com a chave (os outros, repetidos, ficam sem
-- chave até mudarem de nome). Chave = minúsculas e espaços colapsados (a api também tira os acentos).
UPDATE "Player" p SET "nicknameKey" = k.key
FROM (
  SELECT DISTINCT ON (lower(regexp_replace(trim(nickname), '\s+', ' ', 'g')))
         id, lower(regexp_replace(trim(nickname), '\s+', ' ', 'g')) AS key
  FROM "Player"
  ORDER BY lower(regexp_replace(trim(nickname), '\s+', ' ', 'g')), "updatedAt" DESC
) k
WHERE p.id = k.id;

-- CreateTable
CREATE TABLE "AvatarConfig" (
    "playerId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "skin" TEXT NOT NULL,
    "shirt" TEXT NOT NULL,
    "pants" TEXT NOT NULL,
    "hat" TEXT NOT NULL,
    "footwear" TEXT NOT NULL,
    "accent" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AvatarConfig_pkey" PRIMARY KEY ("playerId")
);

-- CreateIndex
CREATE UNIQUE INDEX "Player_nicknameKey_key" ON "Player"("nicknameKey");

-- AddForeignKey
ALTER TABLE "AvatarConfig" ADD CONSTRAINT "AvatarConfig_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE CASCADE ON UPDATE CASCADE;
