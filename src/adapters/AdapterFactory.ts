/**
 * AdapterFactory.ts — Factory for creating system adapters
 * 
 * Safe, case-insensitive, resilient adapter lookup.
 * Guaranteed never to throw or crash the UI.
 */

import { AcademicSystemAdapter } from "./AcademicSystemAdapter";
import { APCAdapter } from "./APCAdapter";
import { NigerianAdapter } from "./NigerianAdapter";
import { GradingSystem } from "@/types/exam";

const apcAdapter = new APCAdapter();
const nigerianAdapter = new NigerianAdapter();

/**
 * Get the appropriate adapter for a grading system.
 * Case-insensitive and supports aliases (apc, nigerian).
 * Defaults safely to APCAdapter if system is undefined or unknown.
 * Legacy "french"/"aefe" values fall back to APC.
 */
export function getAdapter(gradingSystem?: string | GradingSystem): AcademicSystemAdapter {
  const normalized = String(gradingSystem || "apc").toLowerCase().trim();

  if (normalized === "nigerian_university" || normalized === "nigerian" || normalized === "ng") {
    return nigerianAdapter;
  }

  return apcAdapter;
}

/**
 * Check if a grading system is supported
 */
export function isSystemSupported(gradingSystem: string): boolean {
  const normalized = String(gradingSystem || "").toLowerCase().trim();
  return ["apc", "nigerian_university", "nigerian"].includes(normalized);
}
