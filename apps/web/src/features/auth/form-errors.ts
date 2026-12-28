import type { FieldValues, Path, UseFormSetError } from "react-hook-form";
import { ApiError } from "../../lib/api";

/**
 * Puts the API's field errors under the matching inputs, and returns the
 * message to show at the top of the form (or null if every error found a field).
 */
export function applyServerErrors<T extends FieldValues>(
  error: unknown,
  setError: UseFormSetError<T>,
  fields: readonly Path<T>[],
): string | null {
  if (!(error instanceof ApiError)) return "Can't reach MiniSpot. Check your connection.";
  let unmatched = false;
  for (const [field, messages] of Object.entries(error.fields ?? {})) {
    if ((fields as readonly string[]).includes(field) && messages[0]) {
      setError(field as Path<T>, { message: messages[0] });
    } else {
      unmatched = true;
    }
  }
  return !error.fields || unmatched ? error.message : null;
}
