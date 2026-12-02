// Small helpers shared by the pure modules. No DOM, no storage.

export const isObj = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);

export const pad = (n) => String(n).padStart(2, '0');
// "HH:MM" clock time of a Date, as shown on ballots and events.
export const clock = (now) => `${pad(now.getHours())}:${pad(now.getMinutes())}`;

// The three choices a participant can cast on a ballot.
export const CHOICES = Object.freeze(['pour', 'contre', 'abstention']);
