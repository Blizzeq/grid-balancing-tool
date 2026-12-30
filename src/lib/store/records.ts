"use client";

import { useSyncExternalStore } from "react";

import { z } from "zod";

import { ROUND_CHOICES } from "../domain/rounds";

const gameRecordSchema = z.object({
  points: z.number(),
  rounds: z.number(),
  pnlPln: z.number(),
});

/** Anything unreadable in storage falls back to "nothing saved", field by field. */
const recordsSchema = z.object({
  shift: gameRecordSchema.optional().catch(undefined),
  survival: gameRecordSchema.optional().catch(undefined),
  daily: z
    .record(
      z.string(),
      gameRecordSchema.extend({
        verdicts: z.array(z.enum(["good-read", "bad-luck", "lucky", "misread"])),
      })
    )
    .catch({}),
  /** Today's first try, so a reload carries on instead of starting over. */
  dailyInProgress: z
    .object({ date: z.string(), choices: z.array(z.enum(ROUND_CHOICES)) })
    .optional()
    .catch(undefined),
  hasFinishedLessons: z.boolean().catch(false),
});

/** Personal bests, kept in this browser only. */
export type GameRecord = z.infer<typeof gameRecordSchema>;
export type Records = z.infer<typeof recordsSchema>;

export function parseRecords(stored: unknown): Records {
  const parsed = recordsSchema.safeParse(stored);

  return parsed.success ? parsed.data : EMPTY_RECORDS;
}

const STORAGE_KEY = "gridbalance-records-v1";
const EMPTY_RECORDS: Records = { daily: {}, hasFinishedLessons: false };
const listeners = new Set<() => void>();
let cached: Records | undefined;

function read(): Records {
  if (cached) {
    return cached;
  }

  try {
    cached = parseRecords(JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "null"));
  } catch {
    // Storage can be blocked or hold something unreadable. The game still works.
    cached = EMPTY_RECORDS;
  }

  return cached;
}

export function updateRecords(update: (records: Records) => Records): void {
  cached = update(read());

  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(cached));
  } catch {
    // Kept in memory for this visit.
  }

  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);

  return () => listeners.delete(listener);
}

export function useRecords(): Records {
  return useSyncExternalStore(subscribe, read, () => EMPTY_RECORDS);
}
