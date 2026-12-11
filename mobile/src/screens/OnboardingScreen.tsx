import { useState, useRef } from "react";
import { View, Text, Image, StyleSheet, Pressable, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { LinearGradient } from "expo-linear-gradient";          // draws the photo's fade into the black page
import { Ionicons } from "@expo/vector-icons";
import Animated, { useSharedValue, useAnimatedScrollHandler, useAnimatedStyle, interpolate, Extrapolation } from "react-native-reanimated";
import type { SharedValue } from "react-native-reanimated";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { RootStackParamList } from "../navigation/types";
import { colors } from "../theme/colors";
import { spacing } from "../theme/spacing";
import { radius } from "../theme/radius";
import { fonts, type } from "../theme/typography";

type Props = NativeStackScreenProps<RootStackParamList, "Onboarding">;

// Pure black page, the colour every photo fades into
const PAGE = "#000000";
const TEXT_DIM = "#B3B3B3";      // supporting text on black, about 9:1

// How much of the screen the photo covers. The words sit on its faded
// bottom, just above the buttons, so the screen has no empty band.
const PHOTO_SHARE = 0.78;
const FOOTER_SPACE = 52 + spacing[4] + spacing[6];   // button height + gaps above and below it
const SKIP_ROW = 44 + spacing[3];                    // the Skip row, which "whole" photos stay below

type Slide = {
    image: ReturnType<typeof require>;
    // "fill": the photo covers the top of the screen (busy scenes that should
    // feel full-bleed). "whole": shown complete at screen width under the
    // logo, for dark studio shots whose key detail is near the bottom (the
    // scale's reading), which "fill" would push under the words.
    layout: "fill" | "whole";
    aspect?: number;            // width / height of a "whole" photo; square when left out
    title: string;
    description: string;
};

// The order a customer meets the service: it's delivered and weighed at the
// door, they can follow it, they confirm the weight (which gives the code
// the rider needs), and it comes from a checked shop. Each claim matches
// what the app does today.
const SLIDES: Slide[] = [
    {
        image: require("../../assets/onboarding/welcome.jpeg"),
        layout: "fill",
        title: "Delivered and weighed at your door.",
        description: "Order a refill or a new cylinder and pay with M-Pesa. Your rider weighs it in front of you.",
    },
    {
        image: require("../../assets/onboarding/tracking.jpeg"),
        layout: "whole",
        title: "Follow your order live.",
        description: "See each step as it happens: shop confirmed, rider on the way, rider at your door.",
    },
    {
        image: require("../../assets/onboarding/confirm.jpeg"),
        layout: "fill",
        title: "You confirm the weight.",
        description: "Enter the weight you saw and get a 4-digit code. Your rider needs it to complete the delivery.",
    },
    {
        image: require("../../assets/onboarding/shop.jpeg"),
        layout: "fill",
        title: "Only licensed shops.",
        description: "Every shop on Gas Mlangoni holds an EPRA permit that we have checked.",
    },
];

// The current slide's dot stretches into a bar; the others stay small and dim
function PaginationDot({ index, scrollX, width }: { index: number; scrollX: SharedValue<number>; width: number }) {
    const style = useAnimatedStyle(() => {
        const range = [(index - 1) * width, index * width, (index + 1) * width];
        return {
            width: interpolate(scrollX.value, range, [8, 24, 8], Extrapolation.CLAMP),
            opacity: interpolate(scrollX.value, range, [0.35, 1, 0.35], Extrapolation.CLAMP),
        };
    });
    return <Animated.View style={[styles.dot, style]} />;
}

// The fade over a photo's bottom edge, so it melts into the black page
function BottomFade({ top, height, width }: { top: number; height: number; width: number }) {
    return (
        <LinearGradient
            colors={["rgba(0,0,0,0)", "rgba(0,0,0,0.85)", PAGE]}
            locations={[0, 0.6, 1]}
            style={[styles.fadeBottom, { width, top, height: height + 1 }]}
            pointerEvents="none"
        />
    );
}

function SlideContent({ slide, width, height, topInset, bottomInset }: { slide: Slide; width: number; height: number; topInset: number; bottomInset: number }) {
    // The space a "whole" photo can use: between the Skip row and the words,
    // measured once laid out, so it fits any screen height
    const [room, setRoom] = useState(0);
    const aspect = slide.aspect ?? 1;
    // As big as fits, never wider than the screen, never taller than the room
    const wholeHeight = Math.min(width / aspect, room);
    const fillHeight = height * PHOTO_SHARE;

    return (
        <View style={{ width, height }}>
            {/* "fill": the photo covers the top of the screen, cropping what doesn't
                fit; the words sit on its faded bottom. Decorative, so screen readers skip it. */}
            {slide.layout === "fill" ? (
                <>
                    <Image source={slide.image} style={{ position: "absolute", top: 0, width, height: fillHeight }} resizeMode="cover" accessible={false} />
                    <BottomFade width={width} top={fillHeight * 0.45} height={fillHeight * 0.55} />
                </>
            ) : null}
            {/* A little shade at the top so Skip and the status bar read over any photo */}
            <LinearGradient colors={["rgba(0,0,0,0.6)", "rgba(0,0,0,0)"]} style={[styles.fadeTop, { width }]} pointerEvents="none" />

            {/* Top to bottom: Skip row, the space for a "whole" photo, the words, the buttons */}
            <View style={{ flex: 1, paddingTop: topInset + SKIP_ROW, paddingBottom: bottomInset + FOOTER_SPACE + spacing[4] }}>
                <View style={styles.photoRoom} onLayout={(e) => setRoom(e.nativeEvent.layout.height)}>
                    {/* Its edges are faded to black in the file itself, so no line shows */}
                    {slide.layout === "whole" && wholeHeight > 0 ? (
                        <Image source={slide.image} style={{ width: wholeHeight * aspect, height: wholeHeight }} resizeMode="cover" accessible={false} />
                    ) : null}
                </View>
                <View style={styles.textBlock}>
                    <Text style={styles.title} accessibilityRole="header">{slide.title}</Text>
                    <Text style={styles.description}>{slide.description}</Text>
                </View>
            </View>
        </View>
    );
}

export function OnboardingScreen({ navigation }: Props) {
    const { width, height } = useWindowDimensions();
    const insets = useSafeAreaInsets();
    const [currentIndex, setCurrentIndex] = useState(0);
    const scrollX = useSharedValue(0);
    const listRef = useRef<Animated.FlatList<Slide>>(null);
    const last = currentIndex === SLIDES.length - 1;

    const scrollHandler = useAnimatedScrollHandler({
        onScroll: (event) => { scrollX.value = event.contentOffset.x; },
    });

    function handleMomentumEnd(e: { nativeEvent: { contentOffset: { x: number } } }) {
        setCurrentIndex(Math.round(e.nativeEvent.contentOffset.x / width));
    }

    function handleNext() {
        if (last) navigation.replace("SignIn");
        else listRef.current?.scrollToIndex({ index: currentIndex + 1 });
    }

    return (
        <View style={styles.container}>
            <StatusBar style="light" />

            <Animated.FlatList
                ref={listRef}
                data={SLIDES}
                keyExtractor={(_, i) => String(i)}
                horizontal
                pagingEnabled
                bounces={false}
                showsHorizontalScrollIndicator={false}
                onScroll={scrollHandler}
                onMomentumScrollEnd={handleMomentumEnd}
                scrollEventThrottle={16}
                renderItem={({ item }) => <SlideContent slide={item} width={width} height={height} topInset={insets.top} bottomInset={insets.bottom} />}
            />

            {/* Skip floats over the photos. No logo here: the photos carry these
                slides, and the brand opens the sign-in screen that follows. */}
            <View style={[styles.header, { paddingTop: insets.top + spacing[3] }]} pointerEvents="box-none">
                {/* Hidden on the last slide, where the main button already moves on */}
                {!last ? (
                    <Pressable hitSlop={12} onPress={() => navigation.replace("SignIn")} accessibilityRole="button" style={styles.skip}>
                        <Text style={styles.skipText}>Skip</Text>
                    </Pressable>
                ) : null}
            </View>

            <View style={[styles.footer, { paddingBottom: insets.bottom + spacing[6] }]} pointerEvents="box-none">
                <View style={styles.dots} accessibilityLabel={`Page ${currentIndex + 1} of ${SLIDES.length}`}>
                    {SLIDES.map((_, i) => <PaginationDot key={i} index={i} scrollX={scrollX} width={width} />)}
                </View>
                <Pressable
                    onPress={handleNext}
                    accessibilityRole="button"
                    accessibilityLabel={last ? "Get started" : "Next"}
                    style={({ pressed }) => [styles.nextButton, pressed && styles.nextPressed]}
                >
                    <Text style={styles.nextText}>{last ? "Get started" : "Next"}</Text>
                    <Ionicons name="arrow-forward" size={18} color={colors.black} />
                </Pressable>
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: PAGE },
    header: { position: "absolute", top: 0, left: 0, right: 0, flexDirection: "row", justifyContent: "flex-end", alignItems: "center", paddingHorizontal: spacing[6] },
    skip: { minHeight: 44, justifyContent: "center" },
    skipText: { fontFamily: fonts.semiBold, fontSize: 15, color: colors.white },

    fadeTop: { position: "absolute", top: 0, left: 0, height: 140 },
    fadeBottom: { position: "absolute", left: 0 },

    // A "whole" photo sits at the bottom of its space, right on top of the words
    photoRoom: { flex: 1, alignItems: "center", justifyContent: "flex-end" },
    textBlock: { paddingHorizontal: spacing[6] },
    title: { fontFamily: fonts.extraBold, fontSize: 34, lineHeight: 38, letterSpacing: -0.8, color: colors.white },
    description: { ...type.body, fontSize: 16, lineHeight: 24, color: TEXT_DIM, marginTop: spacing[3] },

    footer: { position: "absolute", left: 0, right: 0, bottom: 0, flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: spacing[6], paddingTop: spacing[4] },
    dots: { flexDirection: "row", gap: spacing[2] },
    dot: { height: 8, borderRadius: radius.pill, backgroundColor: colors.white },
    // White, like the Google button on the sign-in screens: the one bright thing on the page
    nextButton: { flexDirection: "row", alignItems: "center", gap: spacing[2], minHeight: 52, paddingHorizontal: spacing[6], borderRadius: radius.pill, backgroundColor: colors.white },
    nextPressed: { opacity: 0.85 },
    nextText: { fontFamily: fonts.bold, fontSize: 16, color: colors.black },
});
