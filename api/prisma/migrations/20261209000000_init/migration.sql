-- PostGIS
CREATE EXTENSION IF NOT EXISTS postgis;

-- CreateEnum
CREATE TYPE "Role" AS ENUM ('SUPPLIER', 'COLLECTOR', 'ADMIN');
CREATE TYPE "UserStatus" AS ENUM ('ACTIVE', 'SUSPENDED');
CREATE TYPE "CollectorKind" AS ENUM ('INDIVIDUAL', 'COMPANY');
CREATE TYPE "VehicleType" AS ENUM ('CART', 'CAR', 'VAN', 'TRUCK');
CREATE TYPE "VerificationStatus" AS ENUM ('NONE', 'PENDING', 'VERIFIED', 'REJECTED');
CREATE TYPE "FilePurpose" AS ENUM ('REQUEST_PHOTO', 'SCALE_PHOTO', 'VERIFICATION');
CREATE TYPE "RequestKind" AS ENUM ('SALE', 'FREE');
CREATE TYPE "RequestStatus" AS ENUM ('OPEN', 'MATCHED', 'EXPIRED', 'CANCELLED');
CREATE TYPE "QuantityUnit" AS ENUM ('KG', 'BAG', 'BOX', 'PIECE');
CREATE TYPE "OfferStatus" AS ENUM ('PENDING', 'ACCEPTED', 'REJECTED', 'WITHDRAWN', 'EXPIRED');
CREATE TYPE "DealStatus" AS ENUM ('ACCEPTED', 'EN_ROUTE', 'ARRIVED', 'WEIGHED', 'COMPLETED', 'CANCELLED', 'NO_SHOW', 'DISPUTED');
CREATE TYPE "DisputeReason" AS ENUM ('WEIGHT_MISMATCH', 'PRICE_CHANGED', 'NOT_PAID', 'NO_SHOW', 'BEHAVIOR', 'OTHER');
CREATE TYPE "DisputeStatus" AS ENUM ('OPEN', 'RESOLVED');
CREATE TYPE "DisputeResolution" AS ENUM ('FAVOR_SUPPLIER', 'FAVOR_COLLECTOR', 'DISMISSED');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "phone" TEXT NOT NULL,
    "name" TEXT,
    "role" "Role" NOT NULL DEFAULT 'SUPPLIER',
    "status" "UserStatus" NOT NULL DEFAULT 'ACTIVE',
    "ratingSum" INTEGER NOT NULL DEFAULT 0,
    "ratingCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "refresh_tokens" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "refresh_tokens_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "collector_profiles" (
    "userId" UUID NOT NULL,
    "kind" "CollectorKind" NOT NULL,
    "displayName" TEXT NOT NULL,
    "companyName" TEXT,
    "tin" TEXT,
    "vehicle" "VehicleType" NOT NULL,
    "serviceRadiusM" INTEGER NOT NULL DEFAULT 5000,
    "baseLat" DOUBLE PRECISION NOT NULL,
    "baseLng" DOUBLE PRECISION NOT NULL,
    "baseLocation" geography(Point, 4326)
        GENERATED ALWAYS AS (ST_SetSRID(ST_MakePoint("baseLng", "baseLat"), 4326)::geography) STORED,
    "isAvailable" BOOLEAN NOT NULL DEFAULT true,
    "verificationStatus" "VerificationStatus" NOT NULL DEFAULT 'NONE',
    "verificationNote" TEXT,
    "verifiedAt" TIMESTAMP(3),
    "completedDeals" INTEGER NOT NULL DEFAULT 0,
    "noShowCount" INTEGER NOT NULL DEFAULT 0,
    "cancelCount" INTEGER NOT NULL DEFAULT 0,
    "priceCutCount" INTEGER NOT NULL DEFAULT 0,
    "disputesLost" INTEGER NOT NULL DEFAULT 0,
    "weightRatioSum" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "weightRatioCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "collector_profiles_pkey" PRIMARY KEY ("userId")
);

CREATE TABLE "verification_documents" (
    "id" UUID NOT NULL,
    "collectorId" UUID NOT NULL,
    "fileKey" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "verification_documents_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "files" (
    "key" TEXT NOT NULL,
    "ownerId" UUID NOT NULL,
    "purpose" "FilePurpose" NOT NULL,
    "mime" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "files_pkey" PRIMARY KEY ("key")
);

CREATE TABLE "materials" (
    "id" TEXT NOT NULL,
    "nameUz" TEXT NOT NULL,
    "nameRu" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "typicallyFree" BOOLEAN NOT NULL DEFAULT false,
    "active" BOOLEAN NOT NULL DEFAULT true,
    CONSTRAINT "materials_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "collector_prices" (
    "collectorId" UUID NOT NULL,
    "materialId" TEXT NOT NULL,
    "pricePerKg" INTEGER NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "collector_prices_pkey" PRIMARY KEY ("collectorId","materialId")
);

CREATE TABLE "collector_price_history" (
    "id" UUID NOT NULL,
    "collectorId" UUID NOT NULL,
    "materialId" TEXT NOT NULL,
    "pricePerKg" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "collector_price_history_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "seed_prices" (
    "materialId" TEXT NOT NULL,
    "minPerKg" INTEGER NOT NULL,
    "medianPerKg" INTEGER NOT NULL,
    "maxPerKg" INTEGER NOT NULL,
    "source" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedById" UUID,
    CONSTRAINT "seed_prices_pkey" PRIMARY KEY ("materialId")
);

CREATE TABLE "pickup_requests" (
    "id" UUID NOT NULL,
    "supplierId" UUID NOT NULL,
    "kind" "RequestKind" NOT NULL DEFAULT 'SALE',
    "status" "RequestStatus" NOT NULL DEFAULT 'OPEN',
    "lat" DOUBLE PRECISION NOT NULL,
    "lng" DOUBLE PRECISION NOT NULL,
    "location" geography(Point, 4326)
        GENERATED ALWAYS AS (ST_SetSRID(ST_MakePoint("lng", "lat"), 4326)::geography) STORED,
    "addressText" TEXT NOT NULL,
    "note" TEXT,
    "windowStart" TIMESTAMP(3) NOT NULL,
    "windowEnd" TIMESTAMP(3) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "recurringId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "pickup_requests_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "pickup_request_items" (
    "id" UUID NOT NULL,
    "requestId" UUID NOT NULL,
    "materialId" TEXT NOT NULL,
    "estQuantity" DECIMAL(10,2) NOT NULL,
    "estUnit" "QuantityUnit" NOT NULL,
    "estKg" DECIMAL(10,2) NOT NULL,
    CONSTRAINT "pickup_request_items_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "request_photos" (
    "id" UUID NOT NULL,
    "requestId" UUID NOT NULL,
    "fileKey" TEXT NOT NULL,
    CONSTRAINT "request_photos_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "offers" (
    "id" UUID NOT NULL,
    "requestId" UUID NOT NULL,
    "collectorId" UUID NOT NULL,
    "status" "OfferStatus" NOT NULL DEFAULT 'PENDING',
    "etaAt" TIMESTAMP(3) NOT NULL,
    "message" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "offers_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "offer_items" (
    "id" UUID NOT NULL,
    "offerId" UUID NOT NULL,
    "materialId" TEXT NOT NULL,
    "pricePerKg" INTEGER NOT NULL,
    CONSTRAINT "offer_items_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "deals" (
    "id" UUID NOT NULL,
    "requestId" UUID NOT NULL,
    "offerId" UUID,
    "supplierId" UUID NOT NULL,
    "collectorId" UUID NOT NULL,
    "kind" "RequestKind" NOT NULL,
    "status" "DealStatus" NOT NULL DEFAULT 'ACCEPTED',
    "version" INTEGER NOT NULL DEFAULT 0,
    "totalAmount" INTEGER,
    "scalePhotoKey" TEXT,
    "priceChangePending" BOOLEAN NOT NULL DEFAULT false,
    "supplierConfirmDue" TIMESTAMP(3),
    "cancelReason" TEXT,
    "cancelledById" UUID,
    "enRouteAt" TIMESTAMP(3),
    "arrivedAt" TIMESTAMP(3),
    "weighedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "closedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "deals_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "deal_items" (
    "id" UUID NOT NULL,
    "dealId" UUID NOT NULL,
    "materialId" TEXT NOT NULL,
    "estKg" DECIMAL(10,2) NOT NULL,
    "lockedPricePerKg" INTEGER NOT NULL,
    "finalPricePerKg" INTEGER,
    "weightKg" DECIMAL(10,2),
    "amount" INTEGER,
    CONSTRAINT "deal_items_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "deal_events" (
    "id" UUID NOT NULL,
    "dealId" UUID NOT NULL,
    "actorId" UUID,
    "type" TEXT NOT NULL,
    "fromStatus" "DealStatus",
    "toStatus" "DealStatus",
    "payload" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "deal_events_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ratings" (
    "id" UUID NOT NULL,
    "dealId" UUID NOT NULL,
    "raterId" UUID NOT NULL,
    "rateeId" UUID NOT NULL,
    "stars" INTEGER NOT NULL,
    "tags" TEXT[],
    "comment" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ratings_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "disputes" (
    "id" UUID NOT NULL,
    "dealId" UUID NOT NULL,
    "openedById" UUID,
    "reason" "DisputeReason" NOT NULL,
    "description" TEXT NOT NULL,
    "status" "DisputeStatus" NOT NULL DEFAULT 'OPEN',
    "previousStatus" "DealStatus" NOT NULL,
    "resolution" "DisputeResolution",
    "resolutionNote" TEXT,
    "resolvedById" UUID,
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "disputes_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "messages" (
    "id" UUID NOT NULL,
    "dealId" UUID NOT NULL,
    "senderId" UUID NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "messages_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "recurring_pickups" (
    "id" UUID NOT NULL,
    "supplierId" UUID NOT NULL,
    "collectorId" UUID NOT NULL,
    "weekday" INTEGER NOT NULL,
    "windowStartMin" INTEGER NOT NULL,
    "windowEndMin" INTEGER NOT NULL,
    "lat" DOUBLE PRECISION NOT NULL,
    "lng" DOUBLE PRECISION NOT NULL,
    "addressText" TEXT NOT NULL,
    "items" JSONB NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "lastGeneratedFor" DATE,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "recurring_pickups_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_phone_key" ON "users"("phone");
CREATE UNIQUE INDEX "refresh_tokens_tokenHash_key" ON "refresh_tokens"("tokenHash");
CREATE INDEX "refresh_tokens_userId_idx" ON "refresh_tokens"("userId");
CREATE UNIQUE INDEX "collector_profiles_tin_key" ON "collector_profiles"("tin");
CREATE INDEX "verification_documents_collectorId_idx" ON "verification_documents"("collectorId");
CREATE INDEX "files_ownerId_idx" ON "files"("ownerId");
CREATE INDEX "collector_prices_materialId_idx" ON "collector_prices"("materialId");
CREATE INDEX "collector_price_history_collectorId_createdAt_idx" ON "collector_price_history"("collectorId", "createdAt");
CREATE INDEX "pickup_requests_status_expiresAt_idx" ON "pickup_requests"("status", "expiresAt");
CREATE INDEX "pickup_requests_supplierId_createdAt_idx" ON "pickup_requests"("supplierId", "createdAt");
CREATE UNIQUE INDEX "pickup_requests_recurringId_windowStart_key" ON "pickup_requests"("recurringId", "windowStart");
CREATE UNIQUE INDEX "pickup_request_items_requestId_materialId_key" ON "pickup_request_items"("requestId", "materialId");
CREATE INDEX "offers_collectorId_status_idx" ON "offers"("collectorId", "status");
CREATE UNIQUE INDEX "offers_requestId_collectorId_key" ON "offers"("requestId", "collectorId");
CREATE UNIQUE INDEX "offer_items_offerId_materialId_key" ON "offer_items"("offerId", "materialId");
CREATE INDEX "deals_requestId_idx" ON "deals"("requestId");
CREATE UNIQUE INDEX "deals_offerId_key" ON "deals"("offerId");
CREATE INDEX "deals_supplierId_status_idx" ON "deals"("supplierId", "status");
CREATE INDEX "deals_collectorId_status_idx" ON "deals"("collectorId", "status");
CREATE INDEX "deals_status_supplierConfirmDue_idx" ON "deals"("status", "supplierConfirmDue");
CREATE UNIQUE INDEX "deal_items_dealId_materialId_key" ON "deal_items"("dealId", "materialId");
CREATE INDEX "deal_events_dealId_createdAt_idx" ON "deal_events"("dealId", "createdAt");
CREATE INDEX "ratings_rateeId_createdAt_idx" ON "ratings"("rateeId", "createdAt");
CREATE UNIQUE INDEX "ratings_dealId_raterId_key" ON "ratings"("dealId", "raterId");
CREATE UNIQUE INDEX "disputes_dealId_key" ON "disputes"("dealId");
CREATE INDEX "disputes_status_createdAt_idx" ON "disputes"("status", "createdAt");
CREATE INDEX "messages_dealId_createdAt_idx" ON "messages"("dealId", "createdAt");
CREATE INDEX "recurring_pickups_active_weekday_idx" ON "recurring_pickups"("active", "weekday");

-- Geo indekslar (Prisma boshqarmaydi)
CREATE INDEX "collector_profiles_baseLocation_gist" ON "collector_profiles" USING GIST ("baseLocation");
CREATE INDEX "pickup_requests_open_location_gist" ON "pickup_requests" USING GIST ("location") WHERE "status" = 'OPEN';

-- Bitta so'rovda bir vaqtda faqat bitta yopilmagan bitim (yig'uvchi bekor qilsa/kelmasa so'rov qayta ochiladi)
CREATE UNIQUE INDEX "deals_requestId_open_key" ON "deals"("requestId") WHERE "status" NOT IN ('CANCELLED', 'NO_SHOW');

-- Ma'lumot yaxlitligi (DB darajasida)
ALTER TABLE "ratings" ADD CONSTRAINT "ratings_stars_check" CHECK ("stars" BETWEEN 1 AND 5);
ALTER TABLE "collector_prices" ADD CONSTRAINT "collector_prices_price_check" CHECK ("pricePerKg" >= 0);
ALTER TABLE "pickup_requests" ADD CONSTRAINT "pickup_requests_window_check" CHECK ("windowEnd" > "windowStart");
ALTER TABLE "recurring_pickups" ADD CONSTRAINT "recurring_pickups_weekday_check" CHECK ("weekday" BETWEEN 1 AND 7);

-- AddForeignKey
ALTER TABLE "refresh_tokens" ADD CONSTRAINT "refresh_tokens_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "collector_profiles" ADD CONSTRAINT "collector_profiles_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "verification_documents" ADD CONSTRAINT "verification_documents_collectorId_fkey" FOREIGN KEY ("collectorId") REFERENCES "collector_profiles"("userId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "verification_documents" ADD CONSTRAINT "verification_documents_fileKey_fkey" FOREIGN KEY ("fileKey") REFERENCES "files"("key") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "files" ADD CONSTRAINT "files_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "collector_prices" ADD CONSTRAINT "collector_prices_collectorId_fkey" FOREIGN KEY ("collectorId") REFERENCES "collector_profiles"("userId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "collector_prices" ADD CONSTRAINT "collector_prices_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "materials"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "collector_price_history" ADD CONSTRAINT "collector_price_history_collectorId_fkey" FOREIGN KEY ("collectorId") REFERENCES "collector_profiles"("userId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "collector_price_history" ADD CONSTRAINT "collector_price_history_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "materials"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "seed_prices" ADD CONSTRAINT "seed_prices_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "materials"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "pickup_requests" ADD CONSTRAINT "pickup_requests_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "pickup_requests" ADD CONSTRAINT "pickup_requests_recurringId_fkey" FOREIGN KEY ("recurringId") REFERENCES "recurring_pickups"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "pickup_request_items" ADD CONSTRAINT "pickup_request_items_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "pickup_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "pickup_request_items" ADD CONSTRAINT "pickup_request_items_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "materials"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "request_photos" ADD CONSTRAINT "request_photos_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "pickup_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "request_photos" ADD CONSTRAINT "request_photos_fileKey_fkey" FOREIGN KEY ("fileKey") REFERENCES "files"("key") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "offers" ADD CONSTRAINT "offers_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "pickup_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "offers" ADD CONSTRAINT "offers_collectorId_fkey" FOREIGN KEY ("collectorId") REFERENCES "collector_profiles"("userId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "offer_items" ADD CONSTRAINT "offer_items_offerId_fkey" FOREIGN KEY ("offerId") REFERENCES "offers"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "offer_items" ADD CONSTRAINT "offer_items_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "materials"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "deals" ADD CONSTRAINT "deals_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "pickup_requests"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "deals" ADD CONSTRAINT "deals_offerId_fkey" FOREIGN KEY ("offerId") REFERENCES "offers"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "deals" ADD CONSTRAINT "deals_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "deals" ADD CONSTRAINT "deals_collectorId_fkey" FOREIGN KEY ("collectorId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "deal_items" ADD CONSTRAINT "deal_items_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "deals"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "deal_items" ADD CONSTRAINT "deal_items_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "materials"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "deal_events" ADD CONSTRAINT "deal_events_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "deals"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ratings" ADD CONSTRAINT "ratings_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "deals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ratings" ADD CONSTRAINT "ratings_raterId_fkey" FOREIGN KEY ("raterId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ratings" ADD CONSTRAINT "ratings_rateeId_fkey" FOREIGN KEY ("rateeId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "disputes" ADD CONSTRAINT "disputes_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "deals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "messages" ADD CONSTRAINT "messages_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "deals"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "messages" ADD CONSTRAINT "messages_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "recurring_pickups" ADD CONSTRAINT "recurring_pickups_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "recurring_pickups" ADD CONSTRAINT "recurring_pickups_collectorId_fkey" FOREIGN KEY ("collectorId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
