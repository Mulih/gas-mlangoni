import type { ReactNode } from "react";
import { View, Text, Pressable, StyleSheet } from "react-native";
import { colors } from "../theme/colors";
import { radius } from "../theme/radius";
import { spacing } from "../theme/spacing";
import { fonts, type } from "../theme/typography";

// A column of a wide-screen table: its heading and how much of the row it takes
export interface Column {
    key: string;
    title: string;
    flex: number;                 // share of the row's width, like CSS flex-grow
    align?: "left" | "right";     // money and counts line up on the right
}

// The rounded, bordered box a short table sits in (lists that aren't paged).
// The paged Orders list draws the same border piece by piece around its rows.
export function TableBox({ children }: { children: ReactNode }) {
    return <View style={styles.box}>{children}</View>;
}

// The grey heading row. Drawn once above the rows (as a list header).
export function TableHeader({ columns }: { columns: Column[] }) {
    return (
        <View style={[styles.row, styles.headerRow]} accessibilityRole="header">
            {columns.map((column) => (
                <Text
                    key={column.key}
                    style={[styles.headerCell, { flex: column.flex }, column.align === "right" && styles.right]}
                    numberOfLines={1}
                >
                    {column.title}
                </Text>
            ))}
        </View>
    );
}

interface RowProps {
    columns: Column[];
    cells: Record<string, ReactNode>;   // what to draw under each column key; strings become text
    onPress?: () => void;               // makes the whole row a button (opens details)
    accessibilityLabel?: string;        // read out for the whole row, since cells alone don't make a sentence
}

// One table row. A plain string cell is drawn as text; anything else (a pill,
// buttons) is drawn as given.
export function TableRow({ columns, cells, onPress, accessibilityLabel }: RowProps) {
    const content = columns.map((column) => {
        const cell = cells[column.key];
        return (
            <View key={column.key} style={[styles.cell, { flex: column.flex }, column.align === "right" && styles.cellRight]}>
                {typeof cell === "string" || typeof cell === "number" ? (
                    <Text style={[styles.cellText, column.align === "right" && styles.right]} numberOfLines={2}>
                        {cell}
                    </Text>
                ) : (
                    cell
                )}
            </View>
        );
    });

    if (!onPress) {
        return (
            <View style={styles.row} accessibilityLabel={accessibilityLabel}>
                {content}
            </View>
        );
    }
    return (
        <Pressable
            onPress={onPress}
            accessibilityRole="button"
            accessibilityLabel={accessibilityLabel}
            style={({ pressed, hovered }) => [styles.row, (pressed || hovered) && styles.rowActive]}
        >
            {content}
        </Pressable>
    );
}

const styles = StyleSheet.create({
    box: {
        borderWidth: 1,
        borderColor: colors.borderLight,
        borderRadius: radius.md,
        overflow: "hidden",
        backgroundColor: colors.white,
    },
    row: {
        flexDirection: "row",
        alignItems: "center",
        gap: spacing[3],
        paddingHorizontal: spacing[4],
        paddingVertical: spacing[3],
        minHeight: 52,
        borderBottomWidth: 1,
        borderBottomColor: colors.borderLight,
        backgroundColor: colors.white,
    },
    rowActive: { backgroundColor: colors.whiteSoft },
    headerRow: { minHeight: 40, backgroundColor: colors.whiteSoft },
    headerCell: { fontFamily: fonts.bold, fontSize: 12, letterSpacing: 0.4, textTransform: "uppercase", color: colors.textSecondary },
    cell: { justifyContent: "center", minWidth: 0 },
    cellRight: { alignItems: "flex-end" },
    cellText: { ...type.body, color: colors.textPrimary },
    right: { textAlign: "right" },
});
