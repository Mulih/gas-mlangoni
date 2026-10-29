import { Text, StyleSheet } from "react-native";                  // Text shows words
import { SafeAreaView } from "react-native-safe-area-context";    // keeps content below the status bar
import { colors } from "../theme/colors";
import { spacing } from "../theme/spacing";
import { type } from "../theme/typography";

export function ProfileScreen() {
    return (
        <SafeAreaView style={styles.safeArea} edges={["top"]}>    {/* top edge only; the tab bar handles the bottom */}
            <Text style={styles.title}>Profile</Text>             {/* replaced with the real screen in Step 5 */}
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: colors.white, padding: spacing[5] }, // fill the screen, white page, 20 padding
    title: { ...type.display, color: colors.textPrimary },                     // big screen title
});