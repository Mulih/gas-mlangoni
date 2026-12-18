import { useWindowDimensions } from "react-native";

// 1024 px and wider (a laptop or a tablet in landscape): left sidebar and tables.
// Narrower (phones, small windows): bottom tabs and cards.
export const WIDE_BREAKPOINT = 1024;

// Re-renders the caller whenever the window is resized past the breakpoint
export function useIsWide(): boolean {
    const { width } = useWindowDimensions();
    return width >= WIDE_BREAKPOINT;
}
