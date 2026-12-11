import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { collection, getDocs, limit, query, where } from "firebase/firestore";
import { useDeferredValue, useEffect, useMemo, useState } from "react";
import {
  Dimensions,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleProp,
  StyleSheet,
  View,
  ViewStyle,
} from "react-native";
import { Text, TextInput } from "../../components/ui/Text";
import { onAuthStateChanged } from "firebase/auth";
import { auth, db } from "../../../firebaseConfig";
import { AnimatedPressable } from "../../components/AnimatedPressable";
import { FadeInItem } from "../../components/FadeInItem";
import FragranceImage from "../../components/FragranceImage";
import { BottleCard } from "../../components/liveliness/BottleCard";
import { RandomPicks } from "../../components/RandomPicks";
import { FamilyGrid } from "../../components/discover/FamilyGrid";
import { ScentOfTheDay } from "../../components/discover/ScentOfTheDay";
import { SkeletonBlock } from "../../components/SkeletonBlock";
import Avatar from "../../components/ui/Avatar";
import { fonts } from "../../constants/fonts";
import { ThemeColors } from "../../constants/theme";
import { useTheme } from "../../context/ThemeContext";
import { loadBlockedIds } from "../../lib/moderation";
import {
  buildTasteProfile,
  capitalize,
  RecommendedFragrance,
  recommendFragrances,
  scentWords,
  scoreAgainst,
} from "../../lib/recommendations";
import {
  IndexedEntry,
  loadCatalog,
  searchCatalog,
} from "../../services/catalogCache";

type DiscoverUser = {
  id: string;
  displayName: string;
  username: string | null;
  bio: string;
  photoURL: string | null;
  followerCount: number;
  createdAt: { toDate: () => Date } | null;
  topNotes: string[];
  currentlyWearing: string | null;
  scentWords: Set<string>;
};

type SuggestedCollector = DiscoverUser & { reason: string | null };

// The search box looks through either the fragrance catalog or collectors.
type SearchMode = "fragrances" | "collectors";
const SEARCH_MODES: { label: string; value: SearchMode }[] = [
  { label: "Fragrances", value: "fragrances" },
  { label: "Collectors", value: "collectors" },
];
const MAX_FRAGRANCE_RESULTS = 50;

// One list renders either kind of search result.
type ResultRow =
  | { kind: "user"; id: string; user: DiscoverUser }
  | { kind: "fragrance"; id: string; fragrance: IndexedEntry };

const SUGGESTION_COUNT = 3;
// "Fragrances for you" is a swipeable row, so it can show more.
const FRAGRANCE_SUGGESTION_COUNT = 10;
// Same tile as the Collection grid, a little smaller so the next one peeks
// in at the edge and the row reads as swipeable.
const FRAGRANCE_TILE = Math.floor((Dimensions.get("window").width - 20) / 3.4);

const PAGE_SIZE = 50;
const FRAGRANCE_CHUNK_SIZE = 10; // Firestore "in" query limit we're targeting

function chunkArray<T>(arr: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < arr.length; i += size) {
    chunks.push(arr.slice(i, i + size));
  }
  return chunks;
}

// Splits comma-separated "notes" strings, tallies frequency, and returns the
// top N notes preserving their original (first-seen) casing for display.
function computeTopNotes(notesStrings: string[], topN: number): string[] {
  const tally = new Map<string, { count: number; display: string }>();
  notesStrings.forEach((str) => {
    str
      .split(",")
      .map((n) => n.trim())
      .filter(Boolean)
      .forEach((note) => {
        const key = note.toLowerCase();
        const existing = tally.get(key);
        if (existing) {
          existing.count += 1;
        } else {
          tally.set(key, { count: 1, display: note });
        }
      });
  });
  return Array.from(tally.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, topN)
    .map((n) => n.display);
}

function DiscoverSkeleton({ colors }: { colors: ThemeColors }) {
  return (
    <View style={{ paddingHorizontal: 20, paddingTop: 16 }}>
      <SkeletonBlock width="100%" height={46} borderRadius={12} colors={colors} />
      <SkeletonBlock
        width="55%"
        height={18}
        colors={colors}
        style={{ marginTop: 24 }}
      />
      <View style={{ flexDirection: "row", marginTop: 14, gap: 12 }}>
        {[0, 1, 2].map((i) => (
          <SkeletonBlock
            key={i}
            width={112}
            height={140}
            borderRadius={16}
            colors={colors}
          />
        ))}
      </View>
      <View style={{ marginTop: 28 }}>
        {[0, 1, 2, 3, 4].map((i) => (
          <View
            key={i}
            style={{
              flexDirection: "row",
              alignItems: "center",
              paddingVertical: 12,
            }}
          >
            <SkeletonBlock
              width={48}
              height={48}
              borderRadius={24}
              colors={colors}
            />
            <View style={{ marginLeft: 12, flex: 1 }}>
              <SkeletonBlock width="50%" height={15} colors={colors} />
              <SkeletonBlock
                width="30%"
                height={12}
                colors={colors}
                style={{ marginTop: 6 }}
              />
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

export default function DiscoverScreen() {
  const router = useRouter();
  const [users, setUsers] = useState<DiscoverUser[]>([]);
  const [suggestedCollectors, setSuggestedCollectors] = useState<
    SuggestedCollector[]
  >([]);
  const [suggestedFragrances, setSuggestedFragrances] = useState<
    RecommendedFragrance[]
  >([]);
  const [loading, setLoading] = useState(true);
  const [searchText, setSearchText] = useState("");
  const [searchFocused, setSearchFocused] = useState(false);
  const [searchMode, setSearchMode] = useState<SearchMode>("fragrances");
  const [catalog, setCatalog] = useState<IndexedEntry[]>([]);
  const [catalogError, setCatalogError] = useState(false);
  // Lets typing stay instant while the catalog search catches up.
  const deferredSearch = useDeferredValue(searchText);
  // Pull-to-refresh bumps reloadKey, which re-runs the load effect below.
  const [reloadKey, setReloadKey] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  const { colors } = useTheme();
  const styles = createStyles(colors);

  useEffect(() => {
    const loadDiscoverData = async () => {
      try {
        const currentUid = auth.currentUser?.uid;
        if (!currentUid) return;

        const usersSnap = await getDocs(
          query(collection(db, "users"), limit(PAGE_SIZE)),
        );
        const blocked = await loadBlockedIds();
        const userDocs = usersSnap.docs.filter(
          (d) => d.id !== currentUid && !blocked.has(d.id),
        );
        const userIds = userDocs.map((d) => d.id);

        const baseUsers: DiscoverUser[] = userDocs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            displayName: data.displayName || "Unnamed Collector",
            username: typeof data.username === "string" ? data.username : null,
            bio: data.bio || "",
            photoURL: data.photoURL || null,
            followerCount: data.followerCount || 0,
            createdAt: data.createdAt ?? null,
            topNotes: [],
            currentlyWearing: null,
            scentWords: new Set<string>(),
          };
        });

        const idChunks = chunkArray(userIds, FRAGRANCE_CHUNK_SIZE);

        const [fragranceSnaps, postSnaps, ownFragranceSnap, followSnap] =
          await Promise.all(
          [
            Promise.all(
              idChunks.map((chunk) =>
                getDocs(
                  query(
                    collection(db, "fragrances"),
                    where("userId", "in", chunk),
                    // Private collections stay out of Discover.
                    where("private", "==", false),
                  ),
                ),
              ),
            ),
            Promise.all(
              idChunks.map((chunk) =>
                getDocs(
                  query(
                    collection(db, "posts"),
                    where("userId", "in", chunk),
                    where("private", "==", false),
                  ),
                ),
              ),
            ),
            getDocs(
              query(
                collection(db, "fragrances"),
                where("userId", "==", currentUid),
              ),
            ),
            // Only used to hide already-followed people from suggestions, so
            // a failure here (e.g. security rules) shouldn't break Discover.
            getDocs(
              query(
                collection(db, "follows"),
                where("followerId", "==", currentUid),
              ),
            ).catch(() => null),
          ],
        );

        // Group each discover user's fragrance notes (and every scent word,
        // for matching against the current user's taste) together.
        const notesByUser = new Map<string, string[]>();
        const wordsByUser = new Map<string, Set<string>>();
        fragranceSnaps.forEach((snap) => {
          snap.docs.forEach((docSnap) => {
            const data = docSnap.data();
            if (!data.userId) return;
            const words = wordsByUser.get(data.userId) ?? new Set<string>();
            scentWords(data).forEach((w) => words.add(w));
            wordsByUser.set(data.userId, words);
            if (!data.notes) return;
            if (!notesByUser.has(data.userId)) {
              notesByUser.set(data.userId, []);
            }
            notesByUser.get(data.userId)!.push(data.notes);
          });
        });

        // Find each discover user's most recent post caption.
        const latestPostByUser = new Map<
          string,
          { caption: string; createdAt: Date }
        >();
        postSnaps.forEach((snap) => {
          snap.docs.forEach((docSnap) => {
            const data = docSnap.data();
            if (!data.userId || !data.caption || !data.createdAt?.toDate) {
              return;
            }
            const createdAtDate = data.createdAt.toDate();
            const existing = latestPostByUser.get(data.userId);
            if (!existing || createdAtDate > existing.createdAt) {
              latestPostByUser.set(data.userId, {
                caption: data.caption,
                createdAt: createdAtDate,
              });
            }
          });
        });

        const enrichedUsers: DiscoverUser[] = baseUsers.map((u) => ({
          ...u,
          topNotes: computeTopNotes(notesByUser.get(u.id) || [], 2),
          currentlyWearing: latestPostByUser.get(u.id)?.caption || null,
          scentWords: wordsByUser.get(u.id) ?? new Set<string>(),
        }));

        // Collectors for you: people not already followed, ranked by how much
        // of the user's taste their collection shares. Popular collectors fill
        // any gaps (e.g. when the user's own collection is still empty).
        const ownFragrances = ownFragranceSnap.docs.map((d) => d.data());
        const profile = buildTasteProfile(ownFragrances);
        const followed = new Set(
          (followSnap?.docs ?? []).map((d) => d.data().followingId as string),
        );
        const ranked = enrichedUsers
          .filter((u) => !followed.has(u.id))
          .map((u) => {
            const { score, reason } = scoreAgainst(profile, u.scentWords);
            return { ...u, score, reason: reason ? capitalize(reason) : null };
          })
          .sort((a, b) => b.score - a.score || b.followerCount - a.followerCount)
          .slice(0, SUGGESTION_COUNT);

        setUsers(enrichedUsers);
        setSuggestedCollectors(ranked);

        // Fragrance recommendations are a separate query; if it fails the rest
        // of Discover should still show.
        recommendFragrances(profile, ownFragrances, FRAGRANCE_SUGGESTION_COUNT)
          .then(setSuggestedFragrances)
          .catch((error) =>
            console.error("Error loading fragrance suggestions:", error),
          );
      } catch (error) {
        console.error("Error loading discover list:", error);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    };
    loadDiscoverData();
  }, [reloadKey]);

  // The catalog is usually already in memory (the root layout warms it up
  // at sign-in), so this is instant after the first launch. It waits for a
  // signed-in user: the tabs can mount for a moment before the redirect to
  // Log In, and the rules (rightly) refuse catalog reads when signed out.
  useEffect(() => {
    let cancelled = false;
    let started = false;
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (!user || started || cancelled) return;
      started = true;
      loadCatalog((fresh) => {
        if (!cancelled) setCatalog(fresh);
      })
        .then((items) => {
          if (!cancelled) setCatalog(items);
        })
        .catch((error) => {
          console.error("Error loading catalog:", error);
          if (!cancelled) setCatalogError(true);
        });
    });
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  // Client-side search over the collectors already loaded.
  const searching = searchText.trim().length > 0;
  const visibleUsers = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    if (!q) return users;
    // "@ana" and "ana" both match the @username as well as the name.
    const handle = q.replace(/^@+/, "");
    return users.filter(
      (u) => u.displayName.toLowerCase().includes(q) || (!!u.username && u.username.includes(handle)),
    );
  }, [users, searchText]);

  const fragranceResults = useMemo(
    () => searchCatalog(catalog, deferredSearch, MAX_FRAGRANCE_RESULTS),
    [catalog, deferredSearch],
  );

  const rows: ResultRow[] = !searching
    ? []
    : searchMode === "fragrances"
      ? fragranceResults.map((f) => ({ kind: "fragrance", id: f.id, fragrance: f }))
      : visibleUsers.map((u) => ({ kind: "user", id: u.id, user: u }));
  const resultCount = rows.length;
  const resultNoun =
    searchMode === "fragrances"
      ? resultCount === 1 ? "fragrance" : "fragrances"
      : resultCount === 1 ? "collector" : "collectors";
  // Don't flash "no results" while the deferred search is still catching up.
  const searchSettled = searchMode === "collectors" || deferredSearch === searchText;

  if (loading) {
    return <DiscoverSkeleton colors={colors} />;
  }

  return (
    <FlatList
      style={styles.container}
      contentContainerStyle={styles.listContent}
      // Results only show while searching; otherwise it's the suggestions.
      data={rows}
      keyExtractor={(item) => item.id}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            setRefreshing(true);
            setReloadKey((k) => k + 1);
          }}
          tintColor={colors.accent}
          colors={[colors.accent]}
        />
      }
      keyboardShouldPersistTaps="handled"
      ListHeaderComponent={
        <View>
          <View style={styles.modeRow}>
            {SEARCH_MODES.map((mode) => {
              const selected = searchMode === mode.value;
              return (
                <Pressable
                  key={mode.value}
                  onPress={() => setSearchMode(mode.value)}
                  style={[
                    styles.modeOption,
                    selected && { backgroundColor: colors.accent },
                  ]}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                >
                  <Text
                    style={[
                      styles.modeLabel,
                      { color: selected ? colors.onAccent : colors.text },
                    ]}
                  >
                    {mode.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View
            style={[
              styles.searchBox,
              { borderColor: searchFocused ? colors.accent : colors.border },
            ]}
          >
            <Ionicons
              name="search"
              size={18}
              color={searchFocused ? colors.accent : colors.tertiaryText}
            />
            <TextInput
              style={styles.searchInput}
              value={searchText}
              onChangeText={setSearchText}
              onFocus={() => setSearchFocused(true)}
              onBlur={() => setSearchFocused(false)}
              placeholder={
                searchMode === "fragrances"
                  ? catalog.length > 0
                    ? `Search ${catalog.length.toLocaleString()} fragrances`
                    : "Search fragrances, brands, notes"
                  : "Search collectors"
              }
              placeholderTextColor={colors.tertiaryText}
              autoCapitalize="none"
              autoCorrect={false}
            />
            {searching ? (
              <Pressable onPress={() => setSearchText("")} hitSlop={8}>
                <Ionicons
                  name="close-circle"
                  size={18}
                  color={colors.tertiaryText}
                />
              </Pressable>
            ) : null}
          </View>

          {!searching && suggestedFragrances.length > 0 && (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Fragrances for you</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={styles.fragranceScroller}
                contentContainerStyle={styles.fragranceRow}
              >
                {suggestedFragrances.map((f) => (
                  <BottleCard
                    key={f.id}
                    type="grid"
                    fragrance={f}
                    size={FRAGRANCE_TILE}
                    subtitle={f.reason ? `You like ${f.reason}` : null}
                    onPress={() => router.push(`/fragrance/${f.id}`)}
                  />
                ))}
              </ScrollView>
            </View>
          )}

          {!searching && suggestedCollectors.length > 0 && (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Collectors for you</Text>
              <View style={styles.tileRow}>
                {suggestedCollectors.map((item) => (
                  <CollectorCard
                    key={`suggested-${item.id}`}
                    user={item}
                    subtitle={
                      item.reason
                        ? `Also loves ${item.reason}`
                        : item.topNotes.join(" · ")
                    }
                    colors={colors}
                    style={styles.tile}
                    onPress={() => router.push(`/user/${item.id}`)}
                  />
                ))}
              </View>
            </View>
          )}

          {!searching && catalog.length > 0 && (
            <>
              <View style={styles.section}>
                <ScentOfTheDay catalog={catalog} />
              </View>
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Explore by scent family</Text>
                <FamilyGrid catalog={catalog} />
              </View>
            </>
          )}

          {searching && resultCount > 0 && (
            <Text style={styles.allSectionTitle}>
              {resultCount >= MAX_FRAGRANCE_RESULTS && searchMode === "fragrances"
                ? `Top ${resultCount} fragrances`
                : `${resultCount} ${resultNoun}`}
            </Text>
          )}
        </View>
      }
      ListEmptyComponent={
        searching && searchSettled ? (
          <View style={styles.emptyState}>
            <View style={styles.emptyIcon}>
              <Ionicons
                name={searchMode === "fragrances" ? "flask-outline" : "people-outline"}
                size={36}
                color={colors.accent}
              />
            </View>
            <Text style={styles.emptyTitle}>
              {searchMode === "fragrances"
                ? catalogError
                  ? "Couldn't load fragrances"
                  : "No fragrances found"
                : "No collectors found"}
            </Text>
            <Text style={styles.emptyText}>
              {searchMode === "fragrances"
                ? catalogError
                  ? "Check your connection and try again."
                  : "Try a different name, brand, or note."
                : "Try a different name."}
            </Text>
            {searchMode === "fragrances" && !catalogError ? (
              <View style={styles.emptyPicks}>
                <RandomPicks title="Or try one of these" target="view" />
              </View>
            ) : null}
          </View>
        ) : undefined
      }
      renderItem={({ item: row, index }) =>
        row.kind === "fragrance" ? (
          <AnimatedPressable
            style={styles.row}
            onPress={() => router.push(`/fragrance/${row.id}`)}
            scaleTo={0.98}
          >
            <FragranceImage
              name={row.fragrance.name}
              brand={row.fragrance.brand}
              accords={row.fragrance.accords}
              style={styles.resultThumb}
            />
            <View style={styles.rowText}>
              <Text style={styles.name} numberOfLines={1}>
                {row.fragrance.name}
              </Text>
              <Text style={styles.bio} numberOfLines={1}>
                {row.fragrance.brand}
                {row.fragrance.year ? ` · ${row.fragrance.year}` : ""}
              </Text>
              {row.fragrance.accords.length > 0 ? (
                <Text style={styles.followerCount} numberOfLines={1}>
                  {row.fragrance.accords.slice(0, 4).join(", ")}
                </Text>
              ) : null}
            </View>
            <Ionicons
              name="chevron-forward"
              size={18}
              color={colors.tertiaryText}
            />
          </AnimatedPressable>
        ) : (
        <FadeInItem index={index}>
          <AnimatedPressable
            style={styles.row}
            onPress={() => router.push(`/user/${row.id}`)}
            scaleTo={0.98}
          >
            <Avatar name={row.user.displayName} photoURL={row.user.photoURL} size={48} />
            <View style={styles.rowText}>
              <Text style={styles.name} numberOfLines={1}>
                {row.user.displayName}
                {row.user.username ? (
                  <Text style={styles.nameHandle}> @{row.user.username}</Text>
                ) : null}
              </Text>
              <RowSubtitle item={row.user} colors={colors} />
            </View>
            <Ionicons
              name="chevron-forward"
              size={18}
              color={colors.tertiaryText}
            />
          </AnimatedPressable>
        </FadeInItem>
        )
      }
    />
  );
}

// Priority: what they're currently wearing > their top notes > their bio >
// follower count. Each tier is a richer, more "alive" signal than the last.
function RowSubtitle({
  item,
  colors,
}: {
  item: DiscoverUser;
  colors: ThemeColors;
}) {
  const styles = createStyles(colors);

  if (item.currentlyWearing) {
    return (
      <View style={styles.wearingRow}>
        <Ionicons name="sparkles-outline" size={12} color={colors.accent} />
        <Text style={styles.wearingText} numberOfLines={1}>
          {item.currentlyWearing}
        </Text>
      </View>
    );
  }

  if (item.topNotes.length > 0) {
    return (
      <Text style={styles.notesText} numberOfLines={1}>
        {item.topNotes.join(" · ")}
      </Text>
    );
  }

  if (item.bio) {
    return (
      <Text style={styles.bio} numberOfLines={1}>
        {item.bio}
      </Text>
    );
  }

  return (
    <Text style={styles.followerCount}>
      {item.followerCount === 1
        ? "1 follower"
        : `${item.followerCount} followers`}
    </Text>
  );
}

function CollectorCard({
  user,
  subtitle,
  colors,
  style,
  onPress,
}: {
  user: DiscoverUser;
  subtitle: string;
  colors: ThemeColors;
  style?: StyleProp<ViewStyle>;
  onPress: () => void;
}) {
  const styles = createStyles(colors);
  return (
    <AnimatedPressable
      style={[styles.card, style]}
      onPress={onPress}
      scaleTo={0.96}
    >
      <View style={{ marginBottom: 8 }}>
        <Avatar name={user.displayName} photoURL={user.photoURL} size={56} />
      </View>
      <Text style={styles.cardName} numberOfLines={1}>
        {user.displayName}
      </Text>
      {subtitle ? (
        <Text style={styles.cardSubtitle} numberOfLines={2}>
          {subtitle}
        </Text>
      ) : null}
    </AnimatedPressable>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    listContent: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 40 },
    searchBox: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      borderWidth: 1,
      borderRadius: 12,
      paddingHorizontal: 14,
      paddingVertical: 11,
      backgroundColor: colors.inputBackground,
      marginBottom: 22,
    },
    searchInput: { flex: 1, fontSize: 16, padding: 0, color: colors.text },
    modeRow: {
      flexDirection: "row",
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      overflow: "hidden",
      marginBottom: 12,
    },
    modeOption: { flex: 1, paddingVertical: 9, alignItems: "center" },
    modeLabel: { fontSize: 14, fontWeight: "600" },
    resultThumb: { width: 48, height: 48, borderRadius: 10 },
    section: { marginBottom: 24 },
    sectionTitle: {
      fontFamily: fonts.semiBold,
      fontSize: 17,
      color: colors.text,
      marginBottom: 12,
    },
    allSectionTitle: {
      fontFamily: fonts.semiBold,
      fontSize: 17,
      color: colors.text,
      marginBottom: 4,
    },
    cardRow: { gap: 12, paddingRight: 8 },
    // Three equal columns, matching the Figma Discover tile row.
    tileRow: { flexDirection: "row", gap: 10 },
    tile: { flex: 1, width: undefined, minWidth: 0 },
    // "Fragrances for you": small fixed-size tiles in a horizontal scroller
    // that runs edge to edge (the negative margin undoes the page padding).
    fragranceScroller: { marginHorizontal: -20 },
    fragranceRow: { paddingHorizontal: 20, gap: 10 },
    card: {
      width: 112,
      alignItems: "center",
      backgroundColor: colors.card,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: colors.divider,
      paddingVertical: 14,
      paddingHorizontal: 8,
    },
    cardName: {
      fontFamily: fonts.semiBold,
      fontSize: 13,
      color: colors.text,
      textAlign: "center",
    },
    cardSubtitle: {
      fontSize: 11,
      color: colors.secondaryText,
      textAlign: "center",
      marginTop: 4,
      lineHeight: 14,
    },
    row: {
      flexDirection: "row",
      alignItems: "center",
      paddingVertical: 12,
      borderBottomWidth: 1,
      borderBottomColor: colors.divider,
    },
    rowText: { flex: 1, marginLeft: 12 },
    name: {
      fontFamily: fonts.semiBold,
      fontSize: 16,
      color: colors.text,
    },
    nameHandle: { fontFamily: undefined, fontSize: 13, color: colors.secondaryText },
    bio: { fontSize: 13, color: colors.secondaryText, marginTop: 2 },
    notesText: {
      fontSize: 13,
      color: colors.secondaryText,
      marginTop: 2,
    },
    wearingRow: {
      flexDirection: "row",
      alignItems: "center",
      marginTop: 3,
      gap: 4,
    },
    wearingText: {
      fontSize: 13,
      color: colors.secondaryText,
      fontStyle: "italic",
      flexShrink: 1,
    },
    followerCount: {
      fontSize: 13,
      color: colors.tertiaryText,
      marginTop: 2,
    },
    emptyPicks: { alignSelf: "stretch", marginHorizontal: -32, marginTop: 28 },
    emptyState: {
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: 32,
      paddingTop: 60,
    },
    emptyIcon: {
      width: 80,
      height: 80,
      borderRadius: 40,
      backgroundColor: colors.accentBackground,
      alignItems: "center",
      justifyContent: "center",
    },
    emptyTitle: {
      fontFamily: fonts.semiBold,
      fontSize: 20,
      color: colors.text,
      marginTop: 16,
    },
    emptyText: {
      fontSize: 14,
      color: colors.secondaryText,
      textAlign: "center",
      marginTop: 8,
      lineHeight: 20,
    },
  });
}
