export const MOST_REQUESTS = 2;

export const OUTCOMES = Object.freeze({
  sensorsRed: 'sensors-red',
  nothingNew: 'nothing-new',
  askedEnough: 'asked-enough',
  reviewDue: 'review-due',
});

export function designGate(facts) {
  if (!facts.sensorsGreen) return OUTCOMES.sensorsRed;
  if (facts.uncovered.length === 0) return OUTCOMES.nothingNew;
  if (facts.requests >= MOST_REQUESTS) return OUTCOMES.askedEnough;
  return OUTCOMES.reviewDue;
}
