import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { checkRateLimits } from "@/lib/rateLimit";
import { sendReviewPushNotification } from "@/lib/pushNotification";
import { reviewInputSchema, resolveReviewerName } from "@/lib/validation";

/**
 * Real, database-backed reviews — replaces relying on a Google Business
 * profile (none exists yet). See Review model in prisma/schema.prisma
 * for the "published defaults to false" reasoning: nothing submitted
 * here becomes publicly visible on its own.
 *
 * Now wired to a real customer-facing form (src/app/[locale]/review),
 * linked from the review-request email sent ~1 day after each ride (see
 * api/cron/review-requests + lib/email.ts's sendReviewRequestEmail).
 * Moderation still has no dedicated admin UI — a push notification
 * (sendReviewPushNotification) tells the owner to go approve/reject via
 * Supabase's own Table Editor; reviews are only ever surfaced on the
 * site once `published` is flipped to true there. Spam-rate-limited the
 * same way /api/bookings is.
 */
const RATE_LIMIT = { limit: 5, windowMs: 10 * 60_000 };
// All visitors combined — see checkRateLimits for why this exists.
const GLOBAL_RATE_LIMIT = { limit: 20, windowMs: 60 * 60_000 };

export async function POST(request: Request) {
  const { allowed, retryAfterSeconds } = checkRateLimits("reviews", request, RATE_LIMIT, GLOBAL_RATE_LIMIT);
  if (!allowed) {
    return NextResponse.json(
      { error: "rate_limited" },
      { status: 429, headers: { "Retry-After": String(retryAfterSeconds) } }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = reviewInputSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_input" }, { status: 400 });
  }

  const { locale, customerName, ...rest } = parsed.data;
  const review = await prisma.review.create({
    data: {
      ...rest,
      customerName: resolveReviewerName(customerName, locale),
      published: false,
    },
  });

  // Fire-and-forget, same pattern as the booking notifications — never
  // delays or fails this response.
  void sendReviewPushNotification(review);

  return NextResponse.json({ id: review.id });
}

export async function GET() {
  // Same filter as Reviews.tsx's own query (and the same reasoning —
  // see that file's note): a star-only review is never public-facing,
  // regardless of which code path reads published reviews.
  const reviews = await prisma.review.findMany({
    where: { published: true, comment: { not: "" } },
    orderBy: { createdAt: "desc" },
    take: 9,
    select: { id: true, customerName: true, rating: true, comment: true },
  });
  return NextResponse.json({ reviews });
}
