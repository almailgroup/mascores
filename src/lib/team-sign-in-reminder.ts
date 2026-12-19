type ReminderState = {
  signedIn: boolean;
  authLoading: boolean;
  favoritesReady: boolean;
  teamCount: number;
  setupActive: boolean;
  languageReady: boolean;
  pathname: string;
  pendingEntry: boolean;
};

/** Dismissal lasts only for the current foreground visit, never across launches. */
export function shouldShowTeamSignInReminder(state: ReminderState): boolean {
  return !state.signedIn && !state.authLoading && state.favoritesReady
    && state.teamCount > 0 && !state.setupActive && state.languageReady
    && !/^\/auth(?:\/|$)/.test(state.pathname) && state.pendingEntry;
}