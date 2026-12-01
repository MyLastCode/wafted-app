import { Ionicons } from "@expo/vector-icons";
import * as Sharing from "expo-sharing";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import { ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  HostInstance,
  AppState,
  Platform,
  Pressable,
  Share,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import Animated, {
  FadeIn,
  FadeInDown,
  FadeOut,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSpring,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { captureRef } from "react-native-view-shot";
import { Logo } from "../components/brand/Logo";
import { BreathingAura } from "../components/stories/BreathingAura";
import { StoryProgressBars, useStoryTimer } from "../components/stories/StoryPlayer";
import { StoryVisual } from "../components/stories/StoryVisual";
import { Aura } from "../components/liveliness/Aura";
import Button from "../components/ui/Button";
import { Text } from "../components/ui/Text";
import { AccordFamily, accordColor } from "../constants/accords";
import { fonts } from "../constants/fonts";
import { motion } from "../constants/motion";
import { brand } from "../constants/theme";
import { ThemeOverride, useTheme } from "../context/ThemeContext";
import { useCountUp } from "../hooks/useCountUp";
import { haptics } from "../lib/haptics";
import { loadYearInScent, wrapUpYear, YearInScent } from "../lib/yearInScent";

const CARD_MS = 6500;

type Palette = { fg: string; muted: string; accent: string; surface: string };

type Card = {
  key: string;
  families: AccordFamily[];
  content: (p: Palette) => ReactNode;
  // The share card: waits for you instead of moving on.
  final?: boolean;
};

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function buildCards(y: YearInScent): Card[] {
  const top = y.profile.map((p) => p.family);
  const cards: Card[] = [];

  if (y.added > 0) {
    const grew = y.newFamilies.length;
    cards.push({
      key: "added",
      families: top,
      content: (p) => (
        <BigStat
          p={p}
          eyebrow="This year you added"
          value={y.added}
          title={y.added === 1 ? "bottle to your shelf" : "bottles to your shelf"}
          body={[
            // A rate only means something with a few bottles.
            y.daysPerBottle && y.added >= 3 ? `That's one every ${y.daysPerBottle} days.` : null,
            grew > 0 ? `Your shelf grew by ${plural(grew, "accord family", "accord families")}.` : null,
          ]
            .filter(Boolean)
            .join(" ")}
        />
      ),
    });
  }

  if (y.mostWorn) {
    const m = y.mostWorn;
    cards.push({
      key: "most-worn",
      families: m.families.length ? m.families : top,
      content: (p) => <MostWorn p={p} worn={m} />,
    });
  }

  if (y.wearDays > 0) {
    cards.push({
      key: "wears",
      families: top.slice(1).concat(top.slice(0, 1)),
      content: (p) => (
        <BigStat
          p={p}
          eyebrow="You shared what you wore on"
          value={y.wearDays}
          title={y.wearDays === 1 ? "day this year" : "days this year"}
          body={[
            y.longestStreak > 1 ? `Your longest streak: ${y.longestStreak} days in a row.` : null,
            y.busiestMonth ? `${y.busiestMonth.month} was your most fragrant month.` : null,
          ]
            .filter(Boolean)
            .join(" ")}
        />
      ),
    });
  }

  if (y.profile.length > 0) {
    cards.push({
      key: "profile",
      families: top,
      content: (p) => <Profile p={p} y={y} />,
    });
  }

  if (y.spritzes > 0) {
    cards.push({
      key: "spritzes",
      families: top.slice().reverse(),
      content: (p) => (
        <BigStat
          p={p}
          eyebrow="Your posts collected"
          value={y.spritzes}
          title={y.spritzes === 1 ? "spritz" : "spritzes"}
          body={`Across ${plural(y.posts, "post")}. People like what you wear.`}
        />
      ),
    });
  }

  if (cards.length === 0) {
    cards.push({
      key: "empty",
      families: [],
      content: (p) => <Empty p={p} year={y.year} />,
      final: true,
    });
    return cards;
  }

  cards.push({ key: "share", families: top, content: (p) => <ShareCardPage p={p} y={y} />, final: true });
  return cards;
}

export default function YearInScentScreen() {
  const year = wrapUpYear() ?? new Date().getFullYear();
  const [data, setData] = useState<YearInScent | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    loadYearInScent(year)
      .then((y) => !cancelled && setData(y))
      .catch((e) => {
        console.error("Year in Scent failed:", e);
        if (!cancelled) setError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [year]);

  if (!data) return <Loading year={year} error={error} />;
  return <Player data={data} />;
}

function Player({ data }: { data: YearInScent }) {
  const { theme } = useTheme();
  const dark = theme === "dark";
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const reduceMotion = useReducedMotion();
  const cards = useMemo(() => buildCards(data), [data]);
  const [index, setIndex] = useState(0);
  const [held, setHeld] = useState(false);
  const [backgrounded, setBackgrounded] = useState(false);
  const card = cards[index];

  const palette: Palette = dark
    ? { fg: brand.white, muted: brand.textMuted, accent: brand.mist, surface: brand.black }
    : { fg: brand.onMint, muted: "#3E4346", accent: brand.trailMintDeep, surface: brand.white };

  const go = useCallback(
    (d: 1 | -1) => {
      const next = index + d;
      if (next < 0) return;
      if (next >= cards.length) return; // the last card stays until you close it
      haptics.select();
      setIndex(next);
    },
    [index, cards.length],
  );

  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => setBackgrounded(s !== "active"));
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (card.final && card.key === "share") haptics.success();
  }, [card]);

  const progress = useStoryTimer({
    storyKey: card.key,
    durationMs: CARD_MS,
    paused: held || backgrounded || !!card.final,
    onEnd: () => go(1),
  });

  return (
    <View style={[styles.screen, { backgroundColor: palette.surface }]}>
      <Animated.View
        key={`bg-${card.key}`}
        entering={FadeIn.duration(reduceMotion ? motion.reducedFade.duration : 600)}
        exiting={FadeOut.duration(400)}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      >
        <BreathingAura
          families={card.families}
          width={width}
          height={height}
          surface={palette.surface}
          opacity={dark ? 0.95 : 0.8}
        />
      </Animated.View>
      {/* Fades to the surface behind the words, so they always read. */}
      <LinearGradient
        colors={[dark ? "rgba(0,0,0,0)" : "rgba(255,255,255,0)", palette.surface]}
        locations={[0, 0.75]}
        style={styles.scrim}
        pointerEvents="none"
      />

      {/* Tap left to go back, right to go on; hold to pause. */}
      <View style={[StyleSheet.absoluteFill, styles.tapZones]}>
        <Pressable
          style={{ flex: 1 }}
          onPress={() => go(-1)}
          onLongPress={() => setHeld(true)}
          onPressOut={() => setHeld(false)}
          delayLongPress={180}
          accessibilityRole="button"
          accessibilityLabel="Previous"
        />
        <Pressable
          style={{ flex: 2 }}
          onPress={() => go(1)}
          onLongPress={() => setHeld(true)}
          onPressOut={() => setHeld(false)}
          delayLongPress={180}
          accessibilityRole="button"
          accessibilityLabel="Next"
        />
      </View>

      <View
        key={card.key}
        // Room for "Tap to continue" under the words.
        style={[styles.body, { paddingBottom: insets.bottom + 56 }]}
        pointerEvents={card.final ? "box-none" : "none"}
      >
        {card.content(palette)}
      </View>

      <View style={[styles.top, { paddingTop: insets.top + 8 }]} pointerEvents="box-none">
        <StoryProgressBars
          count={cards.length}
          index={index}
          progress={progress}
          tone={dark ? "light" : "dark"}
        />
        <View style={styles.header} pointerEvents="box-none">
          <Text style={[styles.eyebrow, { color: palette.fg }]}>YEAR IN SCENT · {data.year}</Text>
          <Pressable
            onPress={() => router.back()}
            style={styles.close}
            accessibilityRole="button"
            accessibilityLabel="Close Year in Scent"
          >
            <Ionicons name="close" size={26} color={palette.fg} />
          </Pressable>
        </View>
      </View>

      {index === 0 && !card.final ? (
        <Animated.View
          entering={reduceMotion ? undefined : FadeIn.delay(1600).duration(500)}
          style={[styles.hint, { bottom: insets.bottom + 12 }]}
          pointerEvents="none"
        >
          <Text style={[styles.hintText, { color: palette.muted }]}>Tap to continue</Text>
        </Animated.View>
      ) : null}
    </View>
  );
}

// ---------- cards ----------

const textIn = (reduceMotion: boolean, i: number) =>
  reduceMotion ? undefined : FadeInDown.delay(150 + i * 110).springify().damping(18);

function BigStat({
  p,
  eyebrow,
  value,
  title,
  body,
}: {
  p: Palette;
  eyebrow: string;
  value: number;
  title: string;
  body?: string;
}) {
  const reduceMotion = useReducedMotion();
  const shown = useCountUp(0, value, !reduceMotion, 300, 900);
  return (
    <View>
      <Animated.View entering={textIn(reduceMotion, 0)}>
        <Text style={[styles.lead, { color: p.muted }]}>{eyebrow}</Text>
      </Animated.View>
      <Animated.View entering={textIn(reduceMotion, 1)}>
        <Text
          style={[styles.number, { color: p.fg }]}
          numberOfLines={1}
          adjustsFontSizeToFit
          accessibilityLabel={String(value)}
        >
          {shown}
        </Text>
      </Animated.View>
      <Animated.View entering={textIn(reduceMotion, 2)}>
        <Text style={[styles.title, { color: p.fg }]}>{title}</Text>
      </Animated.View>
      {body ? (
        <Animated.View entering={textIn(reduceMotion, 3)}>
          <Text style={[styles.bodyText, { color: p.muted }]}>{body}</Text>
        </Animated.View>
      ) : null}
    </View>
  );
}

function MostWorn({ p, worn }: { p: Palette; worn: NonNullable<YearInScent["mostWorn"]> }) {
  const reduceMotion = useReducedMotion();
  const { width } = useWindowDimensions();
  const pop = useSharedValue(reduceMotion ? 1 : 0);
  useEffect(() => {
    if (!reduceMotion) pop.set(withDelay(150, withSpring(1, motion.spring.bouncy)));
  }, [reduceMotion, pop]);
  const popStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, pop.get() * 1.5),
    transform: [{ scale: 0.7 + 0.3 * pop.get() }, { rotate: `${(1 - pop.get()) * -8}deg` }],
  }));
  return (
    <View>
      <Animated.View entering={textIn(reduceMotion, 0)}>
        <Text style={[styles.lead, { color: p.muted }]}>Your most-worn scent</Text>
      </Animated.View>
      <Animated.View style={[styles.wornVisual, popStyle]}>
        <ThemeOverride theme="dark">
          <StoryVisual
            photoURL={worn.photoURL}
            name={worn.name}
            house={worn.house}
            families={worn.families}
            size={Math.min(width * 0.52, 220)}
          />
        </ThemeOverride>
      </Animated.View>
      <Animated.View entering={textIn(reduceMotion, 2)}>
        <Text style={[styles.title, { color: p.fg }]} numberOfLines={2}>
          {worn.name}
        </Text>
        {worn.house ? <Text style={[styles.house, { color: p.muted }]}>{worn.house}</Text> : null}
      </Animated.View>
      <Animated.View entering={textIn(reduceMotion, 3)}>
        <Text style={[styles.bodyText, { color: p.muted }]}>
          You reached for it {worn.times === 1 ? "once" : `${worn.times} times`} this year.
        </Text>
      </Animated.View>
    </View>
  );
}

function Profile({ p, y }: { p: Palette; y: YearInScent }) {
  const reduceMotion = useReducedMotion();
  const { theme } = useTheme();
  const lead = y.profile[0];
  return (
    <View>
      <Animated.View entering={textIn(reduceMotion, 0)}>
        <Text style={[styles.lead, { color: p.muted }]}>Your year smelled mostly</Text>
      </Animated.View>
      <Animated.View entering={textIn(reduceMotion, 1)}>
        <Text style={[styles.headline, { color: p.fg }]}>{lead.label}</Text>
      </Animated.View>
      <View style={styles.bars}>
        {y.profile.map((s, i) => (
          <ProfileBar
            key={s.family}
            label={s.label}
            percent={s.percent}
            max={lead.percent}
            color={accordColor(s.family, theme)}
            delay={350 + i * 120}
            p={p}
          />
        ))}
      </View>
    </View>
  );
}

function ProfileBar({
  label,
  percent,
  max,
  color,
  delay,
  p,
}: {
  label: string;
  percent: number;
  max: number;
  color: string;
  delay: number;
  p: Palette;
}) {
  const reduceMotion = useReducedMotion();
  const grow = useSharedValue(reduceMotion ? 1 : 0);
  useEffect(() => {
    if (!reduceMotion) grow.set(withDelay(delay, withSpring(1, motion.spring.soft)));
  }, [reduceMotion, grow, delay]);
  const style = useAnimatedStyle(() => ({ width: `${(percent / max) * 100 * grow.get()}%` }));
  return (
    <View
      style={styles.barRow}
      accessible
      accessibilityLabel={`${label}, ${percent} percent`}
    >
      <View style={styles.barLabels}>
        <Text style={[styles.barLabel, { color: p.fg }]}>{label}</Text>
        <Text style={[styles.barPercent, { color: p.muted }]}>{percent}%</Text>
      </View>
      <View style={[styles.barTrack, { backgroundColor: p.fg === brand.white ? "rgba(255,255,255,0.12)" : "rgba(17,18,20,0.08)" }]}>
        <Animated.View style={[styles.barFill, { backgroundColor: color }, style]} />
      </View>
    </View>
  );
}

function ShareCardPage({ p, y }: { p: Palette; y: YearInScent }) {
  const reduceMotion = useReducedMotion();
  const { width, height } = useWindowDimensions();
  const ref = useRef<HostInstance>(null);
  const [sharing, setSharing] = useState(false);
  // 9:16, as big as fits between the header and the buttons.
  const cardW = Math.min(width - 72, ((height - 330) * 9) / 16, 320);

  const pop = useSharedValue(reduceMotion ? 1 : 0);
  useEffect(() => {
    if (!reduceMotion) pop.set(withSpring(1, motion.spring.bouncy));
  }, [reduceMotion, pop]);
  const popStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, pop.get() * 1.4),
    transform: [{ translateY: (1 - pop.get()) * 40 }, { rotate: `${(1 - pop.get()) * 4}deg` }],
  }));

  const share = async () => {
    setSharing(true);
    try {
      const summary = `My ${y.year} in scent: ${plural(y.added, "bottle")} added${
        y.mostWorn ? `, most worn ${y.mostWorn.name}` : ""
      }. On wafted.`;
      if (Platform.OS === "web" || !(await Sharing.isAvailableAsync())) {
        await Share.share({ message: summary });
        return;
      }
      // A 1080×1920 image, ready for Instagram stories.
      const uri = await captureRef(ref, {
        format: "png",
        quality: 1,
        result: "tmpfile",
        width: 1080,
        height: 1920,
      });
      await Sharing.shareAsync(uri, {
        mimeType: "image/png",
        UTI: "public.png",
        dialogTitle: `Share your ${y.year} in scent`,
      });
    } catch (e) {
      console.error("Couldn't share Year in Scent:", e);
    } finally {
      setSharing(false);
    }
  };

  return (
    <View style={styles.shareWrap}>
      {/* Same corner radius as the card, so the shadow follows its shape. */}
      <Animated.View style={[styles.shareShadow, { borderRadius: 24 * (cardW / 300) }, popStyle]}>
        <View ref={ref} collapsable={false}>
          <ShareCard y={y} width={cardW} />
        </View>
      </Animated.View>
      <Animated.View entering={textIn(reduceMotion, 3)} style={styles.shareButtons}>
        <Button title="Share your year" onPress={share} loading={sharing} glow />
        <Pressable onPress={() => router.back()} style={styles.done} accessibilityRole="button">
          <Text style={[styles.doneText, { color: p.muted }]}>Done</Text>
        </Pressable>
      </Animated.View>
    </View>
  );
}

// The image people share. Always the dark wafted look, whatever the theme.
function ShareCard({ y, width }: { y: YearInScent; width: number }) {
  const h = (width * 16) / 9;
  const s = width / 300; // everything scales with the card
  const families = y.profile.map((p) => p.family);
  const rows: [string, string][] = [
    [String(y.added), y.added === 1 ? "bottle added" : "bottles added"],
    ...(y.wearDays > 0 ? ([[String(y.wearDays), y.wearDays === 1 ? "day worn" : "days worn"]] as [string, string][]) : []),
    ...(y.spritzes > 0 ? ([[String(y.spritzes), y.spritzes === 1 ? "spritz received" : "spritzes received"]] as [string, string][]) : []),
  ];
  return (
    <ThemeOverride theme="dark">
      <View style={[styles.shareCard, { width, height: h, borderRadius: 24 * s }]}>
        <Aura families={families} width={width} height={h} surface={brand.black} />
        <LinearGradient
          colors={["rgba(0,0,0,0)", "rgba(0,0,0,0.85)"]}
          locations={[0.15, 0.7]}
          style={StyleSheet.absoluteFill}
        />
        <View style={[styles.shareInner, { padding: 22 * s }]}>
          <Logo variant="lockup" size={20 * s} />
          <View style={{ flex: 1 }} />
          <Text style={[styles.shareEyebrow, { fontSize: 11 * s, letterSpacing: 1.6 * s }]}>
            MY {y.year} IN SCENT
          </Text>
          {y.mostWorn ? (
            <Text style={[styles.shareHero, { fontSize: 26 * s, lineHeight: 31 * s }]} numberOfLines={2}>
              {y.mostWorn.name}
            </Text>
          ) : null}
          {y.mostWorn ? (
            <Text style={[styles.shareSub, { fontSize: 13 * s }]}>most worn</Text>
          ) : null}
          <View style={[styles.shareRows, { gap: 10 * s, marginTop: 18 * s }]}>
            {rows.map(([n, label]) => (
              <View key={label} style={styles.shareRow}>
                <Text style={[styles.shareNumber, { fontSize: 30 * s, minWidth: 30 * s }]}>{n}</Text>
                <Text style={[styles.shareLabel, { fontSize: 14 * s }]}>{label}</Text>
              </View>
            ))}
          </View>
          {y.profile[0] ? (
            <Text style={[styles.shareSmelled, { fontSize: 14 * s, marginTop: 16 * s }]}>
              Smelled mostly {y.profile[0].label.toLowerCase()}
            </Text>
          ) : null}
          <Text style={[styles.shareFooter, { fontSize: 12 * s, marginTop: 18 * s }]}>
            {y.username ? `@${y.username} · wafted` : "wafted"}
          </Text>
        </View>
      </View>
    </ThemeOverride>
  );
}

function Empty({ p, year }: { p: Palette; year: number }) {
  return (
    <View>
      <Text style={[styles.lead, { color: p.muted }]}>Year in Scent · {year}</Text>
      <Text style={[styles.headline, { color: p.fg }]}>Your year in scent starts with one bottle.</Text>
      <Text style={[styles.bodyText, { color: p.muted }]}>
        Add what&apos;s on your shelf and share what you wear. Next time, this is all about you.
      </Text>
      <View style={styles.emptyButton}>
        <Button
          title="Add a fragrance"
          onPress={() => {
            router.back();
            router.push("/add-fragrance");
          }}
          glow
        />
      </View>
    </View>
  );
}

function Loading({ year, error }: { year: number; error: boolean }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.screen, styles.loading, { backgroundColor: brand.black }]}>
      <Pressable
        onPress={() => router.back()}
        style={[styles.close, styles.loadingClose, { top: insets.top + 8 }]}
        accessibilityRole="button"
        accessibilityLabel="Close"
      >
        <Ionicons name="close" size={26} color={brand.white} />
      </Pressable>
      <Logo variant="mark" size={56} />
      <Text style={styles.loadingText}>
        {error ? "Couldn't gather your year. Try again in a moment." : `Gathering your ${year}…`}
      </Text>
      {error ? null : <ActivityIndicator color={brand.mist} />}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  scrim: { position: "absolute", left: 0, right: 0, bottom: 0, height: "62%" },
  tapZones: { flexDirection: "row" },
  top: { position: "absolute", left: 0, right: 0, top: 0 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingLeft: 20,
    paddingRight: 6,
    paddingTop: 10,
  },
  eyebrow: { fontFamily: fonts.semiBold, fontSize: 13, letterSpacing: 2 },
  close: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  body: { flex: 1, justifyContent: "flex-end", paddingHorizontal: 24 },
  lead: { fontSize: 18, marginBottom: 4 },
  number: {
    fontFamily: fonts.semiBold,
    fontSize: 132,
    lineHeight: 140,
    letterSpacing: -5,
  },
  title: { fontFamily: fonts.semiBold, fontSize: 30, lineHeight: 36, letterSpacing: -0.6 },
  headline: {
    fontFamily: fonts.semiBold,
    fontSize: 46,
    lineHeight: 52,
    letterSpacing: -1.2,
    marginBottom: 8,
  },
  house: { fontSize: 17, marginTop: 2 },
  bodyText: { fontSize: 17, lineHeight: 25, marginTop: 10 },
  hint: { position: "absolute", left: 0, right: 0, alignItems: "center" },
  hintText: { fontSize: 14 },
  wornVisual: {
    alignSelf: "flex-start",
    marginVertical: 18,
    borderRadius: 24,
    shadowColor: brand.black,
    shadowOpacity: 0.35,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 12 },
    elevation: 10,
  },
  bars: { gap: 14, marginTop: 14 },
  barRow: { gap: 6 },
  barLabels: { flexDirection: "row", justifyContent: "space-between" },
  barLabel: { fontSize: 16, fontWeight: "500" },
  barPercent: { fontSize: 15, fontVariant: ["tabular-nums"] },
  barTrack: { height: 10, borderRadius: 5, overflow: "hidden" },
  barFill: { height: 10, borderRadius: 5 },
  shareWrap: { flex: 1, justifyContent: "flex-end", alignItems: "center", gap: 18 },
  shareShadow: {
    shadowColor: brand.black,
    shadowOpacity: 0.45,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 14 },
    elevation: 14,
  },
  shareCard: { overflow: "hidden", backgroundColor: brand.black },
  shareInner: { ...StyleSheet.absoluteFill },
  shareEyebrow: { color: brand.mist, fontFamily: fonts.semiBold },
  shareHero: { color: brand.white, fontFamily: fonts.semiBold, marginTop: 6 },
  shareSub: { color: brand.textMuted },
  shareRows: {},
  shareRow: { flexDirection: "row", alignItems: "baseline", gap: 10 },
  shareNumber: { color: brand.white, fontFamily: fonts.semiBold },
  shareLabel: { color: brand.textMuted },
  shareSmelled: { color: brand.white },
  shareFooter: { color: brand.textMuted },
  shareButtons: { alignSelf: "stretch", gap: 4 },
  done: { minHeight: 44, alignItems: "center", justifyContent: "center" },
  doneText: { fontSize: 15, fontWeight: "500" },
  emptyButton: { marginTop: 24 },
  loading: { alignItems: "center", justifyContent: "center", gap: 16, padding: 32 },
  loadingClose: { position: "absolute", right: 6 },
  loadingText: { color: brand.textMuted, fontSize: 16, textAlign: "center" },
});
