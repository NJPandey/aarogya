/** Helpers for the founder plan card's seat-usage display. */

/** Seats above the plan allowance. Overages are allowed; this never caps staff. */
export function seatOverage(seatsUsed: number, seatsTotal: number): number {
  return Math.max(0, seatsUsed - seatsTotal);
}

/**
 * Progress bars must stay within 0…total. Keep this clamped even though the
 * visible "seats in use" text and the percentage may be above 100%.
 */
export function seatProgressValue(seatsUsed: number, seatsTotal: number): number {
  return Math.max(0, Math.min(seatsUsed, Math.max(0, seatsTotal)));
}

/** Plain-language explanation shown only when the clinic is over its seat plan. */
export function seatOverageMessage(seatsUsed: number, seatsTotal: number): string {
  const over = seatOverage(seatsUsed, seatsTotal);
  if (over === 0) return '';
  return `Over plan by ${over} seat${over === 1 ? '' : 's'} — seat overage is allowed and charged as an add-on. Contact your account manager to add seats.`;
}
