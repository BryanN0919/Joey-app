// Timers are stored as start/end timestamps (never a running counter), so they
// survive app restarts and will stay correct across devices once sync lands.
import type { ActivityData, Segment, Side } from '../data/types';

export function isRunning(segments: Segment[]): boolean {
  return segments.some((s) => s.end === undefined);
}

export function runningSide(segments: Segment[]): Side | null {
  const open = segments.find((s) => s.end === undefined);
  return open?.side ?? null;
}

export function elapsed(segments: Segment[], now: number, side?: Side): number {
  return segments
    .filter((s) => side === undefined || s.side === side)
    .reduce((sum, s) => sum + Math.max(0, (s.end ?? now) - s.start), 0);
}

export function firstStart(segments: Segment[]): number | null {
  return segments.length ? Math.min(...segments.map((s) => s.start)) : null;
}

export function lastEnd(segments: Segment[], now: number): number {
  return segments.length ? Math.max(...segments.map((s) => s.end ?? now)) : now;
}

export function pause(segments: Segment[], now: number): Segment[] {
  return segments.map((s) => (s.end === undefined ? { ...s, end: now } : s));
}

export function resume(segments: Segment[], now: number, side?: Side): Segment[] {
  const closed = pause(segments, now);
  return [...closed, side ? { side, start: now } : { start: now }];
}

/** Tap a side: if it's running, pause it; otherwise pause the other side and start this one. */
export function toggleSide(segments: Segment[], side: Side, now: number): Segment[] {
  if (runningSide(segments) === side) return pause(segments, now);
  return resume(segments, now, side);
}

/** Moves the first segment's start (used for "Started at" edits). Keeps it before its end. */
export function setStart(segments: Segment[], start: number, now: number): Segment[] {
  if (!segments.length) return [{ start }];
  const firstIdx = segments.findIndex((s) => s.start === firstStart(segments));
  return segments.map((s, i) => (i === firstIdx ? { ...s, start: Math.min(start, s.end ?? now) } : s));
}

/** The side that was used last (by most recent segment start). */
export function lastUsedSide(segments: Segment[]): Side | null {
  const withSide = segments.filter((s) => s.side);
  if (!withSide.length) return null;
  return withSide.reduce((a, b) => (b.start >= a.start ? b : a)).side ?? null;
}

/** What an activity timer was started for. */
export const timedActivity = (segments: Segment[]): ActivityData | undefined => segments.find((s) => s.activity)?.activity;
