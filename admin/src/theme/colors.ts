// Every colour the app uses lives here, so a brand change is a one-file edit.
export const colors = {
    primary: "#FF0000",       // brand red: buttons, active tab, avatar
    primaryDark: "#D90000",   // darker red for pressed states
    primaryLight: "#FF3333",  // lighter red for highlights
    primaryTint: "#FFF1F1",   // very pale red behind icon tiles
    black: "#111111",         // main dark surface, like the balance card
    blackSoft: "#1A1A1A",     // slightly lighter dark surface
    blackDeep: "#080808",     // deepest dark, used behind gradients
    white: "#FFFFFF",         // page and card background
    whiteSoft: "#F5F5F5",     // pressed-row background
    textPrimary: "#111111",   // main text on light backgrounds
    textSecondary: "#666666", // supporting text on light backgrounds
    textMuted: "#767676",     // captions; darkened from #999999 so it passes AA contrast (4.5:1)
    textOnDark: "#B3B3B3",    // secondary text on black surfaces (about 9:1)
    borderLight: "#E8E8E8",   // hairline borders on cards and rows
    borderDark: "#2A2A2A",    // borders on dark surfaces
    success: "#16A34A",       // delivered / completed
    error: "#DC2626",         // errors and log out
    errorTint: "#FDECEC",     // pale red wash behind pressed error buttons
    // Admin only: the dashboard needs a "look at this, not urgent" colour
    // (Sentry warnings, stale data notes), which the vendor app never did.
    warning: "#B45309",       // amber text; passes AA on white and on its tint
    warningTint: "#FEF3C7",   // pale amber behind notes
    successTint: "#E8F7EE",   // pale green behind "all clear" notes
    page: "#FAFAFA",          // page background behind white cards, so cards stand out on wide screens
};