-- CreateTable
CREATE TABLE "ai_chat_histories" (
    "id" TEXT NOT NULL,
    "session_id" TEXT,
    "endpoint_type" TEXT NOT NULL,
    "user_message" TEXT NOT NULL,
    "request_slots" JSONB,
    "reply_text" TEXT NOT NULL,
    "next_action" TEXT,
    "response_slots" JSONB,
    "recommended_product_ids" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "status_code" INTEGER NOT NULL DEFAULT 200,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_chat_histories_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ai_chat_histories_session_id_idx" ON "ai_chat_histories"("session_id");

-- CreateIndex
CREATE INDEX "ai_chat_histories_created_at_idx" ON "ai_chat_histories"("created_at");
