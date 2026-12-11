// The dark sign-in look shared by onboarding, sign-in, the code screen and
// the name screen, matching the rider and vendor sign-in so the three apps
// read as one brand. Pure black is the colour every photo fades into.
export const dark = {
    page: "#000000",
    text: "#FFFFFF",
    textDim: "#A3A3A3",                    // supporting text on black, about 8:1
    field: "rgba(255,255,255,0.08)",       // input surfaces
    fieldLine: "rgba(255,255,255,0.18)",   // input borders
    placeholder: "#6B6B6B",
    rule: "#333333",                       // thin dividers
    error: "#FF8A8A",                      // the app's error red is too dark on black
} as const;
