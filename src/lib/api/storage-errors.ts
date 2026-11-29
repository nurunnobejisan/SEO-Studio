import { NextResponse } from "next/server";
import { StorageNotConfiguredError } from "@/core/storage";

/**
 * Maps durable-store misconfiguration to the one 503 shape the UI understands.
 * Routes should rethrow every other error so existing handling stays intact.
 */
export function storageErrorResponse(error: unknown): NextResponse | null {
  if (error instanceof StorageNotConfiguredError) {
    return NextResponse.json(
      { error: error.message, code: error.code },
      { status: error.statusCode },
    );
  }
  return null;
}
