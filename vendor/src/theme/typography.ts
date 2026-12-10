// Font names must match what @expo-google-fonts exports;
export const fonts = {
    regular: "PlusJakartaSans_400Regular",   // body text
    medium: "PlusJakartaSans_500Medium",     // captions
    semiBold: "PlusJakartaSans_600SemiBold", // labels and buttons
    bold: "PlusJakartaSans_700Bold",         // section headings
    extraBold: "PlusJakartaSans_800ExtraBold", // titles and money amounts
} as const; // as const makes the names exact strings, so a typo is a compile error

// Ready-made text styles; spread one into a style with ...type.title
export const type = {
    display: { fontFamily: fonts.extraBold, fontSize: 30, lineHeight: 36, letterSpacing: -0.5 }, // big screen titles
    title: { fontFamily: fonts.extraBold, fontSize: 24, lineHeight: 30 },  // greeting
    heading: { fontFamily: fonts.bold, fontSize: 17, lineHeight: 22 },     // section headers
    body: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20 },     // normal text
    label: { fontFamily: fonts.semiBold, fontSize: 14, lineHeight: 18 },   // list labels
    caption: { fontFamily: fonts.medium, fontSize: 12, lineHeight: 16 },   // hints; 12 instead of mobile's 11 for legibility
    price: { fontFamily: fonts.extraBold, fontSize: 15, lineHeight: 20 },  // KSh amounts
} as const;