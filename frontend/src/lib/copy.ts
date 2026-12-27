/** Small copy helpers shared by workspace screens. */

/** Hint shown under the command palette's no-match message. */
export function commandEmptyHint(canSearchPatients: boolean): string {
  return canSearchPatients
    ? 'Try a patient name, phone or screen name.'
    : 'Try a screen name.';
}
