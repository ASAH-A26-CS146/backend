-- CreateTable
CREATE TABLE "filler_assets" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "image_url" TEXT NOT NULL,
    "thumbnail_url" TEXT,
    "unit_price" INTEGER NOT NULL,
    "default_height_px" INTEGER NOT NULL DEFAULT 140,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "filler_assets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "other_assets" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "image_url" TEXT NOT NULL,
    "thumbnail_url" TEXT,
    "unit_price" INTEGER NOT NULL,
    "default_height_px" INTEGER NOT NULL DEFAULT 120,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "other_assets_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "filler_assets_is_active_idx" ON "filler_assets"("is_active");

-- CreateIndex
CREATE INDEX "other_assets_is_active_idx" ON "other_assets"("is_active");
