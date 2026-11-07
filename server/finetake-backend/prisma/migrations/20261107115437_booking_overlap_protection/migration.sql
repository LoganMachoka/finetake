-- Required for GiST equality comparisons on UUID columns.
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- A photographer cannot have overlapping active bookings.
-- Rejected, cancelled and expired bookings release their time slot.
--
-- NOTE: "startAt" and "endAt" are TIMESTAMP (without time zone) columns
-- in the Prisma schema (DateTime with no @db.Timestamptz). We therefore
-- use tsrange(), which is IMMUTABLE. Using tstzrange() here forces an
-- implicit timestamp -> timestamptz cast, which is STABLE (time-zone
-- dependent) and is rejected by PostgreSQL in an index expression:
--
--   ERROR: functions in index expression must be marked IMMUTABLE
--
ALTER TABLE "Booking"
ADD CONSTRAINT "Booking_no_overlapping_active_bookings"
EXCLUDE USING gist (
    "photographerId" WITH =,
    tsrange("startAt", "endAt", '[)') WITH &&
)
WHERE (
    "status" IN (
        'PENDING',
        'ACCEPTED',
        'AWAITING_PAYMENT',
        'CONFIRMED',
        'IN_PROGRESS'
    )
);