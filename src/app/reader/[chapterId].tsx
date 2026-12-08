import Feather from "@expo/vector-icons/Feather";
import Ionicons from "@expo/vector-icons/Ionicons";
import { router, useLocalSearchParams } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { Image } from "expo-image";
import { usePreventScreenCapture } from "expo-screen-capture";
import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { AccessibilityInfo, Modal, PixelRatio, Platform, Pressable, ScrollView, StyleSheet, Text, View, type FlatList as RNFlatList } from "react-native";
import { FlatList, GestureDetector, usePanGesture, usePinchGesture, useSimultaneousGestures, useTapGesture } from "react-native-gesture-handler";
import Animated, { interpolate, scrollTo, useAnimatedReaction, useAnimatedRef, useAnimatedStyle, useDerivedValue, useScrollOffset, useSharedValue, withTiming, type AnimatedRef, type SharedValue } from "react-native-reanimated";
import { SafeAreaView } from "react-native-safe-area-context";
import Svg, { Defs, Ellipse, G, RadialGradient, Stop, Text as SvgText } from "react-native-svg";
import { scheduleOnRN } from "react-native-worklets";
import { AudioPlayer, DownBtn, mmss } from "../../components/AudioPlayer";
import { FeaturesMenu } from "../../components/FeaturesMenu";
import { LogoSpinner } from "../../components/Logo";
import { ApiError, errorText } from "../../lib/api";
import { getPageUrls, loadStudy, partLabel, type Study } from "../../lib/library";
import { EXPIRED_MSG, isSaved, openSaved, readPage, updateSaved, type Manifest } from "../../lib/offline";
import { getPage, getPageMode, getReadAlong, setLastChapter, setLastVariant, setPage, setPageMode, setReadAlong, type PageMode } from "../../lib/progress";
import type { Spot } from "../../lib/readAlong";
import { ORIENTATIONS, useScreen } from "../../lib/screen";
import { useSession } from "../../lib/session";
import { colors, fonts, houseEasing, radius, shadow } from "../../lib/theme";
import { zoomAt } from "../../lib/zoom";

const PAGE_RATIO = 1.414; // A4
const PAGE_GAP = 18; // between pages in Scroll, as on the website
const SIDE = 10; // beside a full-size page, as on the website
const SPACE = 16; // above and below a page while the player is open
const TAP_ZOOM = 2; // double tap
const FOLD_MS = 350; // player folding or opening
const EDGE = 28; // floating buttons, from the screen's edges
const HIDE_MS = 5000; // untouched this long, the floating buttons hide
const NEAR = 2; // downloaded pages unlocked on each side of the current one

// /reader/{chapterId}?book={id}&variant={vid}: the reader's scope is one book,
// or one variant of it (each variant is its own reader, like the website).
export default function ReaderScreen() {
  const { chapterId } = useLocalSearchParams<{ chapterId: string }>();
  usePreventScreenCapture(); // no screenshots or screen recording of book pages
  return <Reader key={chapterId} />; // a new chapter starts clean: page, zoom, player open
}

function Reader() {
  const { chapterId, book: bookId, variant: variantId, full: startFull } = useLocalSearchParams<{ chapterId: string; book: string; variant?: string; full?: string }>();
  const { books } = useSession();
  const ownsBook = books.some((b) => b.id === bookId);

  const [study, setStudy] = useState<Study | null>(null);
  const [urls, setUrls] = useState<Record<number, string> | null>(null); // by page
  // The downloaded copy; undefined = still looking, null = none, so stream.
  const [local, setLocal] = useState<Manifest | null | undefined>(undefined);
  const [urlsKey, setUrlsKey] = useState(0);
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    if (!ownsBook) return;
    loadStudy(bookId, variantId)
      .then(setStudy)
      .catch((e) => setLoadError(errorText(e)));
  }, [bookId, variantId, ownsBook]);

  const parts = study?.parts ?? [];
  const chapter = parts.flatMap((p) => p.chapters).find((c) => c.id === chapterId);
  const owned = ownsBook && !!chapter && !chapter.locked;

  const [page, setPageState] = useState<number | null>(null);
  const [night, setNight] = useState(false);
  const [picker, setPicker] = useState(false);

  // Read along: light up the spoken word and turn pages with the audio.
  const [readAlong, setReadAlongState] = useState(false);
  const [canReadAlong, setCanReadAlong] = useState(false);
  const [spot, setSpot] = useState<Spot | null>(null);
  const [following, setFollowing] = useState(true); // false after a manual page turn
  useEffect(() => {
    getReadAlong().then(setReadAlongState);
  }, []);

  // Pages are one list. Swipe: sideways, one page per screen. Scroll: downwards.
  // Pages are always laid out full size and only scaled down while the player is
  // open, so folding it is smooth and never loses the place.
  const [mode, setMode] = useState<PageMode | null>(null);
  useEffect(() => {
    getPageMode().then(setMode);
  }, []);
  // Sideways a full-width page is taller than the screen, so it always scrolls and
  // never shrinks for the player. The saved mode comes back when upright.
  const { win, insets, landscape, width } = useScreen();
  const swipe = mode === "swipe" && !landscape;
  const pageW = width - 2 * SIDE;
  const pageH = pageW * PAGE_RATIO;
  const step = swipe ? width : pageH + PAGE_GAP; // distance from one page to the next
  const list = useAnimatedRef<RNFlatList<number>>();
  const target = useRef<number | null>(null); // where our own scroll is heading; null = the student is moving it
  const at = useRef(0); // where the list is now
  const offset = useSharedValue(0); // same, for the zoomed drag (UI thread)
  const live = useSharedValue(0); // the list's real position every frame, for SharpPages
  const contentH = useSharedValue(0);

  const scrollList = (to: number) => {
    target.current = Math.abs(at.current - to) < 2 ? null : to; // already there = no scroll events will come
    offset.set(to);
    list.current?.scrollToOffset({ offset: to, animated: true });
  };

  // Full screen: no top bar, no status bar, player folded. The next chapter keeps it.
  const [full, setFull] = useState(startFull === "1");
  const wasOpen = useRef(true); // player, before full screen

  // The page count (and in full screen the exit button and round icon) hide when the
  // student hasn't touched the page for a while. Pages moved by the audio don't count.
  const [awake, setAwake] = useState(true);
  const seen = useSharedValue(1); // same, for the fade
  const hideTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const hideLater = () => {
    clearTimeout(hideTimer.current);
    const timer = setTimeout(async () => {
      // A screen reader can't find hidden buttons, so there they stay.
      if (await AccessibilityInfo.isScreenReaderEnabled().catch(() => false)) return;
      if (hideTimer.current !== timer) return; // touched meanwhile
      setAwake(false);
      seen.set(withTiming(0, { duration: 250 }));
    }, HIDE_MS);
    hideTimer.current = timer;
  };
  const wake = () => {
    setAwake(true);
    seen.set(withTiming(1, { duration: 150 }));
    hideLater();
  };

  // Player fold: 0 = open, 1 = round icon at the bottom right.
  const [mini, setMini] = useState(full);
  const [playing, setPlaying] = useState(false);
  const fold = useSharedValue(full ? 1 : 0);
  const bottomH = useSharedValue(0);
  const areaH = useSharedValue(0); // everything below the top bar
  const [area, setArea] = useState(0); // the same two, for React
  const [bottom, setBottom] = useState(0);
  const [settled, setSettled] = useState(!full); // player fully open, not moving
  const smallScale = landscape ? 1 : Math.min(1, (area - bottom - 2 * SPACE) / pageH); // page size while the player is open
  const [ratios, setRatios] = useState<Record<number, number>>({}); // height / width of each loaded page picture
  const [ready, setReady] = useState<Record<number, string | null>>({}); // sharp pages on screen, by size
  const onRatio = useCallback((i: number, r: number) => setRatios((all) => (all[i] === r ? all : { ...all, [i]: r })), []);
  const onReady = useCallback((i: number, size: string | null) => setReady((all) => ({ ...all, [i]: size })), []);
  const view = useDerivedValue(() => areaH.value - bottomH.value * (1 - fold.value)); // reading area
  // Scroll, player open: the whole list is scaled so one page fills the reading area.
  const fit = useDerivedValue(() => {
    const open = areaH.value - bottomH.value;
    if (swipe || landscape || open <= 0) return 1;
    return interpolate(fold.value, [0, 1], [Math.min(1, open / step), 1]);
  });
  // Then each page shrinks a little more to leave SPACE above and below it.
  const shrink = useDerivedValue(() => {
    const open = areaH.value - bottomH.value;
    if (landscape || open <= 0) return 1;
    if (swipe) return Math.max(0.1, Math.min(1, (view.value - 2 * SPACE) / pageH));
    const small = Math.max(0.1, Math.min(1, (open - 2 * SPACE) / (pageH * Math.min(1, open / step))));
    return interpolate(fold.value, [0, 1], [small, 1]);
  });
  // Bigger box, scaled down around its centre, so it still covers the whole area.
  const fitStyle = useAnimatedStyle(() => {
    const w = width / fit.value;
    const h = view.value / fit.value;
    return { width: w, height: h, left: (width - w) / 2, top: (view.value - h) / 2, transform: [{ scale: fit.value }] };
  });
  const setFolded = (yes: boolean) => {
    wake();
    resetZoom();
    setMini(yes);
    setSettled(false);
    fold.set(
      withTiming(yes ? 1 : 0, { duration: FOLD_MS, easing: houseEasing }, (done) => {
        "worklet";
        if (done && !yes) scheduleOnRN(setSettled, true);
      })
    );
  };
  const toggleFull = () => {
    wake();
    resetZoom();
    setFull(!full);
    if (!full) {
      wasOpen.current = !mini;
      if (!mini) setFolded(true);
    } else if (mini && wasOpen.current) setFolded(false);
  };
  // Swipe, folded: centre the page on the whole screen, not just below the top bar
  // (unless a short screen would push it against the bar).
  const roomUp = Math.max(0, Math.min((win.height - area) / 2, (area - pageH) / 2 - SPACE));
  const lift = useDerivedValue(() => (swipe ? -roomUp * fold.value : 0));
  const bottomStyle = useAnimatedStyle(() => ({ height: bottomH.value * (1 - fold.value) }));
  const cardStyle = useAnimatedStyle(() => ({
    opacity: interpolate(fold.value, [0, 0.8], [1, 0], "clamp"),
    transform: [{ scale: interpolate(fold.value, [0, 1], [1, 0.15]) }],
  }));
  const fabStyle = useAnimatedStyle(() => ({
    opacity: interpolate(fold.value, [0.3, 0.8], [0, 1], "clamp") * (full ? seen.value : 1),
    transform: [{ scale: interpolate(fold.value, [0.3, 1], [0.5, 1], "clamp") }],
  }));
  const nextStyle = useAnimatedStyle(() => ({ height: view.value }));
  const labelStyle = useAnimatedStyle(() => ({ opacity: interpolate(fold.value, [0.5, 1], [0, 1], "clamp") * seen.value }));
  const exitStyle = useAnimatedStyle(() => ({ opacity: seen.value }));
  const backStyle = useAnimatedStyle(() => ({
    bottom: bottomH.value * (1 - fold.value) + 10 + fold.value * (insets.bottom + EDGE + 58),
  }));

  // Zoom state (pinch or double tap zooms to that spot and back, drag when zoomed).
  const scale = useSharedValue(1);
  const saved = useSharedValue(1);
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);

  // While zoomed the list stands still and a drag moves the page instead.
  const [zoomed, setZoomed] = useState(false);

  // Zooming with the player open folds it, so the page grows to full width too.
  // Until that is done, `hold` keeps the touched spot of the page (ax, ay: from the
  // page's centre, at full size) under the finger (x, y).
  const hold = useSharedValue<{ page: number; ax: number; ay: number; x: number; y: number } | null>(null);
  const canFold = !mini && !!chapter?.hasAudio; // without audio there is no icon to bring it back
  const pageCentreY = (p: number) => {
    "worklet";
    if (swipe) return view.value / 2 + lift.value;
    const top = Math.min(offset.value, Math.max(0, contentH.value - view.value / fit.value));
    return ((p + 0.5) * step - top) * fit.value;
  };
  const foldAndHold = (x: number, y: number) => {
    "worklet";
    // Where the touch is without the zoom so far.
    const px = (x - width / 2 - tx.value) / scale.value;
    const py = view.value / 2 + (y - view.value / 2 - ty.value) / scale.value;
    const p = swipe ? 0 : Math.floor((offset.value + py / fit.value) / step);
    const size = fit.value * shrink.value;
    const ay = (py - pageCentreY(p)) / size;
    hold.set({ page: p, ax: px / size, ay: Math.min(pageH / 2, Math.max(-pageH / 2, ay)), x, y });
    fold.set(withTiming(1, { duration: FOLD_MS, easing: houseEasing }));
    scheduleOnRN(setMini, true);
    scheduleOnRN(setSettled, false);
  };
  useAnimatedReaction(
    () => ({ h: hold.value, s: scale.value, f: fold.value, size: fit.value * shrink.value, height: view.value }),
    ({ h, s: zoom, f, size, height }) => {
      if (!h) return;
      const maxX = ((zoom - 1) * width) / 2;
      const maxY = ((zoom - 1) * height) / 2;
      const x = h.x - width / 2 - zoom * h.ax * size;
      const y = h.y - height / 2 - zoom * (pageCentreY(h.page) + h.ay * size - height / 2);
      tx.set(Math.min(maxX, Math.max(-maxX, x)));
      ty.set(Math.min(maxY, Math.max(-maxY, y)));
      if (f === 1) hold.set(null);
    }
  );

  const resetZoom = () => {
    hold.set(null);
    setZoomed(false);
    scale.set(withTiming(1));
    saved.set(1);
    tx.set(withTiming(0));
    ty.set(withTiming(0));
  };

  // The pinch may have dragged a page halfway: put it back in place.
  const startZoom = () => {
    setZoomed(true);
    if (swipe && page !== null) scrollList(page * step);
  };
  // The student took over, so Read along stops moving the pages (Scroll).
  const tookOver = () => {
    target.current = null;
    if (!swipe && spot) setFollowing(false);
  };

  const pinch = usePinchGesture({
    onActivate: () => {
      "worklet";
      saved.set(scale.value);
      scheduleOnRN(startZoom);
    },
    onUpdate: (e) => {
      "worklet";
      const to = Math.min(4, Math.max(1, saved.value * e.scale));
      if (!hold.value && canFold && fold.value < 1 && to > 1.05) foldAndHold(e.focalX, e.focalY);
      if (hold.value) {
        scale.set(to);
        // With one finger already lifted the centre jumps to the other one.
        if (e.numberOfPointers > 1) hold.set({ ...hold.value, x: e.focalX, y: e.focalY });
        return;
      }
      const at = zoomAt({ from: scale.value, to, x: e.focalX, y: e.focalY, tx: tx.value, ty: ty.value, width, height: view.value });
      scale.set(to);
      tx.set(at.tx);
      ty.set(at.ty);
    },
    onDeactivate: () => {
      "worklet";
      saved.set(scale.value);
      if (scale.value <= 1.02) scheduleOnRN(resetZoom);
    },
  });
  const pan = usePanGesture({
    minPointers: 1,
    enabled: zoomed,
    onActivate: () => {
      "worklet";
      scheduleOnRN(tookOver);
    },
    onUpdate: (e) => {
      "worklet";
      if (scale.value <= 1 || hold.value) return;
      const maxX = ((scale.value - 1) * width) / 2;
      const maxY = ((scale.value - 1) * view.value) / 2;
      tx.set(Math.min(maxX, Math.max(-maxX, tx.value + e.changeX)));
      const y = ty.value + e.changeY;
      ty.set(Math.min(maxY, Math.max(-maxY, y)));
      // Scroll: past the zoomed edge, the rest of the drag scrolls the list.
      // ponytail: no glide after the finger lifts; add withDecay if it feels stiff.
      const rest = y - ty.value;
      if (swipe || rest === 0) return;
      offset.set(Math.min(Math.max(0, contentH.value - view.value / fit.value), Math.max(0, offset.value - rest / (scale.value * fit.value))));
      scrollTo(list, 0, offset.value, false);
    },
  });
  const doubleTap = useTapGesture({
    numberOfTaps: 2,
    onActivate: (e) => {
      "worklet";
      if (scale.value > 1.02) {
        scheduleOnRN(resetZoom);
        return;
      }
      saved.set(TAP_ZOOM);
      scheduleOnRN(startZoom);
      if (canFold && fold.value < 1) {
        foldAndHold(e.x, e.y);
        scale.set(withTiming(TAP_ZOOM, { duration: FOLD_MS, easing: houseEasing }));
        return;
      }
      const at = zoomAt({ from: 1, to: TAP_ZOOM, x: e.x, y: e.y, tx: 0, ty: 0, width, height: view.value });
      scale.set(withTiming(TAP_ZOOM));
      tx.set(withTiming(at.tx));
      ty.set(withTiming(at.ty));
    },
  });
  const gestures = useSimultaneousGestures(pinch, pan, doubleTap);
  const zoomStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: tx.value }, { translateY: ty.value }, { scale: scale.value }],
  }));

  // Open where the student stopped.
  useEffect(() => {
    if (!owned || !bookId || !chapter) return;
    setLastChapter(bookId, chapterId);
    if (variantId) {
      setLastChapter(`${bookId}:${variantId}`, chapterId);
      setLastVariant(bookId, variantId);
    }
    getPage(chapterId).then((p) => setPageState(Math.max(0, Math.min(p, chapter.pages - 1))));
  }, [chapterId, owned]); // eslint-disable-line react-hooks/exhaustive-deps -- chapter is derived from chapterId

  useEffect(() => {
    if (!owned) return;
    let live = true;
    openSaved(chapterId)
      .catch(() => null)
      .then((m) => live && setLocal(m?.pages ? m : null));
    return () => {
      live = false;
    };
  }, [chapterId, owned]);

  // On leaving, so the pages never change under the student.
  useEffect(() => {
    if (local && chapter) return () => updateSaved(chapter);
  }, [local]); // eslint-disable-line react-hooks/exhaustive-deps -- chapter is derived from chapterId

  // Downloaded pages: only the ones near the current page are unlocked, in memory.
  const unlocked = useRef<Record<number, string>>({});
  useEffect(() => {
    if (!local || page === null) return;
    let live = true;
    (async () => {
      try {
        for (const i of [page, page + 1, page - 1, page + 2, page - 2]) {
          if (i < 0 || i >= local.pages || unlocked.current[i]) continue;
          const uri = await readPage(chapterId, i);
          unlocked.current[i] = uri;
          if (!live) return;
          setUrls({ ...unlocked.current });
        }
        for (const i of Object.keys(unlocked.current).map(Number)) if (Math.abs(i - page) > NEAR) delete unlocked.current[i];
        setUrls({ ...unlocked.current });
      } catch {
        if (live) setLocal(null); // removed or damaged: stream instead
      }
    })();
    return () => {
      live = false;
    };
  }, [chapterId, local, page]);

  // Signed page image links (they expire; a failed image asks for fresh ones).
  useEffect(() => {
    if (!owned || !chapter?.pages || local !== null) return;
    let live = true;
    getPageUrls(chapterId)
      .then((list) => {
        if (!live) return;
        setUrls({ ...list });
        setLoadError("");
      })
      .catch((e) => live && setLoadError(isSaved(chapterId) && !(e instanceof ApiError) ? EXPIRED_MSG : errorText(e)));
    return () => {
      live = false;
    };
  }, [chapterId, owned, chapter?.pages, urlsKey, local]);

  // Many failed images = one refresh.
  const refreshUrls = useCallback(() => {
    setLocal(null);
    setUrlsKey(urlsKey + 1);
  }, [urlsKey]);

  const mark = (p: number) => {
    if (p === page) return;
    setPageState(p);
    setPage(chapterId, p);
  };
  const show = (p: number) => {
    resetZoom();
    mark(p);
    scrollList(p * step);
  };

  // A fresh list (first open, mode flip, rotation) starts at the current page
  // without always reporting it.
  const listReady = page !== null && !!mode;
  useEffect(() => {
    if (!listReady) return;
    hideLater();
    return () => {
      clearTimeout(hideTimer.current);
      hideTimer.current = undefined;
    };
  }, [listReady]); // eslint-disable-line react-hooks/exhaustive-deps -- once, when the pages show
  useEffect(() => {
    if (!listReady) return;
    target.current = null;
    resetZoom();
    at.current = (page ?? 0) * step;
    offset.set(at.current);
    live.set(at.current);
  }, [listReady, swipe, width]); // eslint-disable-line react-hooks/exhaustive-deps -- only when the list is rebuilt

  // Read along moves the pages. Swipe: turn to the spoken page. Scroll: keep the
  // spoken line about a third down, since a page can be taller than the screen.
  const spotPage = spot?.page;
  const spotY = spot?.line[1];
  useEffect(() => {
    if (!following || !spot || page === null || !mode) return;
    if (swipe) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- the audio (outside React) turns the page
      if (spot.page !== page) show(spot.page);
      return;
    }
    const [pw, ph] = spot.size;
    const h = ph * Math.min(pageW / pw, pageH / ph);
    mark(spot.page);
    scrollList(Math.max(0, spot.page * step + (step - h) / 2 + spot.line[1] * h - (view.value / fit.value) * 0.35));
  }, [following, spotPage, spotY, mode, swipe, width]); // eslint-disable-line react-hooks/exhaustive-deps -- only when the spoken line moves or the list is rebuilt

  if (!owned || !chapter || !study) {
    return (
      <SafeAreaView style={[s.center, { backgroundColor: colors.primarySofter }]}>
        {loadError || (study && !owned) ? (
          <>
            <Text style={s.count}>{loadError || "This chapter isn't in your library."}</Text>
            <Pressable onPress={() => router.back()} style={[s.chip, s.navBtn]} accessibilityLabel="Back">
              <Ionicons name="chevron-back" size={22} color={colors.primaryDeep} />
            </Pressable>
          </>
        ) : (
          <LogoSpinner />
        )}
      </SafeAreaView>
    );
  }
  const variant = !!variantId;
  const query = `?book=${bookId}${variantId ? `&variant=${variantId}` : ""}${full ? "&full=1" : ""}`;
  const pageCount = Math.max(chapter.pages, 1); // audio-only chapters still show one "page"

  const chapters = parts.flatMap((p) => p.chapters);
  const idx = chapters.findIndex((c) => c.id === chapter.id);
  const nextChapter = chapters.slice(idx + 1).find((c) => !c.locked);
  const prevChapter = chapters.slice(0, idx).reverse().find((c) => !c.locked);

  const go = (p: number) => {
    if (p >= pageCount) return nextChapter && router.replace(`/reader/${nextChapter.id}${query}`);
    if (p < 0) return prevChapter && router.replace(`/reader/${prevChapter.id}${query}`);
    if (spot) setFollowing(p === spot.page);
    show(p);
  };

  // Top bar, as on the website. Full screen: the strip beside the camera continues the Backdrop.
  const bg = full ? (night ? BACK_NIGHT : BACK_DAY) : night ? "#101024" : colors.white;
  const ink = night ? colors.nightInk : colors.ink;
  const cur = page ?? 0;
  const fabOn = mini && (!full || awake);

  // Pages at rest size, whole screen pixels. Android doesn't blur a scaled page, and
  // there a second picture would be downloaded again.
  const small = { width: toPixel(pageW * smallScale), height: toPixel(pageH * smallScale) };
  const smallSize = `${small.width}x${small.height}`;
  const sharpOn = Platform.OS !== "android" && settled && !zoomed && bottom > 0 && smallScale > 0 && smallScale < 1;
  const sharpPages = sharpOn ? [cur - 1, cur, cur + 1].filter((i) => urls?.[i] && ratios[i]) : [];
  const isSharp = (i: number) => sharpPages.includes(i) && ready[i] === smallSize;

  const onScroll = (pos: number) => {
    at.current = pos;
    if (target.current !== null) {
      if (Math.abs(pos - target.current) < 2) target.current = null;
      return;
    }
    if (!zoomed) offset.set(pos);
    const p = swipe ? Math.round(pos / step) : Math.floor((pos + (view.value / fit.value) * 0.4) / step);
    const next = Math.max(0, Math.min(p, pageCount - 1));
    if (next === page) return;
    if (swipe && spot) setFollowing(next === spot.page);
    mark(next);
  };

  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: bg }}>
      <StatusBar style={night ? "light" : "dark"} hidden={full} animated />
      {!full && (
        <View style={[s.top, { paddingLeft: 16 + insets.left, paddingRight: 16 + insets.right }, landscape && { paddingVertical: 4 }]}>
          <Pressable
            onPress={() => router.back()}
            hitSlop={6}
            accessibilityLabel="Close reader"
            style={({ pressed }) => [s.chip, s.round, night && s.chipNight, pressed && s.chipPressed]}
          >
            {({ pressed }) => (
              <View style={{ transform: [{ translateX: pressed ? -2 : 0 }] }}>
                <Ionicons name="chevron-back" size={22} color={pressed ? colors.primary : ink} />
              </View>
            )}
          </Pressable>
          <View style={s.titleWrap}>
            <Pressable
              onPress={() => setPicker(true)}
              accessibilityLabel="Pick a chapter"
              style={({ pressed }) => [s.chip, s.titleBtn, night && s.chipNight, (pressed || picker) && s.chipPressed]}
            >
              <View style={[s.chBadge, night && { backgroundColor: "#3a3a7a" }]}>
                <Text style={[s.chBadgeText, night && { color: colors.nightInk }]}>Ch {chapter.number}</Text>
              </View>
              <Text style={[s.title, { color: ink }]} numberOfLines={1}>
                {chapter.title}
              </Text>
              <Ionicons name={picker ? "chevron-up" : "chevron-down"} size={16} color={colors.primary} />
            </Pressable>
          </View>
          <Pressable
            onPress={toggleFull}
            hitSlop={4}
            accessibilityRole="button"
            accessibilityLabel="Full screen"
            style={({ pressed }) => [s.chip, s.round, night && s.chipNight, pressed && s.chipPressed]}
          >
            <Ionicons name="expand" size={19} color={night ? colors.nightInk : colors.primaryDeep} />
          </Pressable>
          <FeaturesMenu
            night={night}
            features={[
              {
                icon: "ear-outline",
                label: "Read along",
                on: readAlong && canReadAlong,
                disabled: !canReadAlong,
                onPress: () => {
                  setReadAlongState(!readAlong);
                  setReadAlong(!readAlong);
                  setFollowing(true);
                },
              },
              ...(landscape
                ? []
                : [
                    {
                      icon: swipe ? "swap-horizontal" : "swap-vertical",
                      label: swipe ? "Swipe" : "Scroll",
                      onPress: () => {
                        const next = swipe ? "scroll" : "swipe";
                        setMode(next);
                        setPageMode(next);
                      },
                    } as const,
                  ]),
              { icon: night ? "sunny" : "moon", label: "Night", on: night, onPress: () => setNight(!night) },
            ]}
          />
        </View>
      )}

      {/* Padding, not safe edges: the background still reaches the screen's sides. */}
      <View
        style={{ flex: 1, paddingLeft: insets.left, paddingRight: insets.right }}
        onLayout={(e) => {
          areaH.set(e.nativeEvent.layout.height);
          setArea(e.nativeEvent.layout.height);
        }}
      >
        <Backdrop night={night} />
        <GestureDetector gesture={gestures}>
          <View style={s.stage} onTouchStart={wake} onTouchEnd={wake} onTouchCancel={wake}>
            <Animated.View style={[{ flex: 1 }, zoomStyle]}>
              <Animated.View style={[s.fit, fitStyle]}>
                {page !== null && mode && area > 0 && (
                  <FlatList
                    key={`${swipe}:${width}`}
                    ref={list}
                    simultaneousWith={[pinch, doubleTap]}
                    data={Array.from({ length: pageCount }, (_, i) => i)}
                    keyExtractor={String}
                    horizontal={swipe}
                    pagingEnabled={swipe}
                    scrollEnabled={!zoomed}
                    showsHorizontalScrollIndicator={false}
                    initialScrollIndex={page}
                    getItemLayout={(_, index) => ({ length: step, offset: step * index, index })}
                    initialNumToRender={1}
                    maxToRenderPerBatch={2}
                    windowSize={landscape ? 9 : 3} // sideways one page is several screens tall
                    scrollEventThrottle={16}
                    onScrollBeginDrag={tookOver}
                    onMomentumScrollEnd={() => {
                      target.current = null;
                    }}
                    onScroll={(e) => onScroll(swipe ? e.nativeEvent.contentOffset.x : e.nativeEvent.contentOffset.y)}
                    onContentSizeChange={(_, h) => {
                      contentH.set(h);
                    }}
                    renderItem={({ item }) => (
                      <Page
                        index={item}
                        url={urls?.[item]}
                        audioOnly={chapter.pages === 0}
                        tall={landscape}
                        width={pageW}
                        slotHeight={swipe ? view : step}
                        slotWidth={swipe ? width : "100%"}
                        shrink={shrink}
                        lift={lift}
                        hidden={isSharp(item)}
                        night={night}
                        spot={spot?.page === item ? spot : null}
                        mark={study.watermark}
                        ratio={ratios[item]}
                        onError={refreshUrls}
                        onRatio={onRatio}
                      />
                    )}
                    ListFooterComponent={
                      nextChapter ? (
                        <Animated.View style={[s.nextWrap, { width }, swipe && nextStyle]}>
                          <View style={[s.nextCard, night && s.nextCardNight]}>
                            <Text style={[s.nextEyebrow, night && { color: "#a5a5ff" }]}>Next chapter</Text>
                            <Text style={[s.nextTitle, { color: ink }]}>
                              Ch {nextChapter.number} · {nextChapter.title}
                            </Text>
                            <Pressable
                              onPress={() => go(pageCount)}
                              accessibilityRole="button"
                              style={({ pressed }) => [s.chip, s.nextBtn, pressed && s.chipPressed]}
                            >
                              <Text style={s.nextBtnText}>Open chapter</Text>
                              <Ionicons name="chevron-forward" size={17} color={colors.white} />
                            </Pressable>
                          </View>
                        </Animated.View>
                      ) : undefined
                    }
                  />
                )}
              </Animated.View>
              {sharpOn && page !== null && mode && (
                <SharpPages key={`${swipe}:${width}`} list={list} live={live} at={at}>
                  {sharpPages.map((i) => (
                    <SharpPage
                      key={`${i}:${smallSize}`}
                      index={i}
                      url={urls?.[i]}
                      size={small}
                      scale={smallScale}
                      ratio={ratios[i]}
                      live={live}
                      swipe={swipe}
                      step={step}
                      fit={swipe ? 1 : Math.min(1, (area - bottom) / step)}
                      box={{ width, height: area - bottom }}
                      shown={isSharp(i)}
                      onReady={onReady}
                      night={night}
                      spot={spot?.page === i ? spot : null}
                      mark={study.watermark}
                    />
                  ))}
                </SharpPages>
              )}
            </Animated.View>
          </View>
        </GestureDetector>

        {!!loadError && !urls && (
          <View style={s.failed}>
            <Text style={[s.count, { color: ink, textAlign: "center" }]}>{loadError}</Text>
            <Pressable
              onPress={() => {
                setLoadError("");
                setUrlsKey(urlsKey + 1);
              }}
              accessibilityRole="button"
              style={({ pressed }) => [s.chip, s.nextBtn, pressed && s.chipPressed]}
            >
              <Text style={s.nextBtnText}>Try again</Text>
            </Pressable>
          </View>
        )}

        {spot && !following && (
          <Animated.View style={[s.backWrap, backStyle]}>
            <Pressable
              onPress={() => setFollowing(true)}
              accessibilityRole="button"
              style={({ pressed }) => [s.chip, s.backToAudio, pressed && s.chipPressed]}
            >
              <Ionicons name="ear-outline" size={17} color={colors.white} />
              <Text style={s.backToAudioText}>Back to audio</Text>
            </Pressable>
          </Animated.View>
        )}

        {/* Folded, this only shrinks out of sight: unmounting it would stop the audio. */}
        <Animated.View
          style={bottomStyle}
          pointerEvents={mini ? "none" : "auto"}
          accessibilityElementsHidden={mini}
          importantForAccessibility={mini ? "no-hide-descendants" : "auto"}
        >
          <Animated.View
            style={[s.bottom, { paddingBottom: insets.bottom + 8 }, landscape && [s.bottomWide, { paddingBottom: Math.max(insets.bottom, 8) }], cardStyle]}
            onLayout={(e) => {
              const h = e.nativeEvent.layout.height;
              setBottom(h);
              bottomH.set(bottomH.get() ? withTiming(h, { duration: 200 }) : h);
            }}
          >
            {/* Same place in the tree both ways up: rebuilding it would stop the audio. */}
            {chapter.hasAudio && (
              <AudioPlayer
                key={chapter.id}
                compact={landscape}
                chapterId={chapter.id}
                title={`Ch ${chapter.number} · ${chapter.title}`}
                night={night}
                readAlong={readAlong}
                onAvailable={setCanReadAlong}
                onSpot={setSpot}
                onMinimise={() => setFolded(true)}
                onPlaying={setPlaying}
              />
            )}
            <View style={[s.nav, landscape && (chapter.hasAudio ? { gap: 8 } : { flex: 1 })]}>
              <NavBtn icon="chevron-back" label="Previous" disabled={cur === 0 && !prevChapter} onPress={() => go(cur - 1)} night={night} small={landscape} />
              <Text style={[s.count, { color: ink }]}>
                {landscape && chapter.hasAudio ? `${cur + 1}/${pageCount}` : `Page ${cur + 1} of ${pageCount}`}
              </Text>
              <NavBtn icon="chevron-forward" label="Next" disabled={cur === pageCount - 1 && !nextChapter} onPress={() => go(cur + 1)} night={night} small={landscape} />
            </View>
          </Animated.View>
        </Animated.View>

        <Animated.View
          pointerEvents="none"
          accessibilityElementsHidden={!mini || !awake}
          importantForAccessibility={mini && awake ? "auto" : "no-hide-descendants"}
          style={[s.pageLabel, night && s.chipNight, { left: EDGE + insets.left, bottom: insets.bottom + EDGE }, labelStyle]}
        >
          <Text style={[s.pageLabelText, { color: ink }]}>
            Page {cur + 1} of {pageCount}
          </Text>
        </Animated.View>
        {chapter.hasAudio && (
          <Animated.View
            pointerEvents={fabOn ? "auto" : "none"}
            accessibilityElementsHidden={!fabOn}
            importantForAccessibility={fabOn ? "auto" : "no-hide-descendants"}
            style={[s.fabWrap, { right: EDGE + insets.right, bottom: insets.bottom + EDGE }, fabStyle]}
          >
            <Pressable
              onPress={() => setFolded(false)}
              accessibilityRole="button"
              accessibilityLabel="Open audio player"
              style={({ pressed }) => [s.fab, pressed && { backgroundColor: colors.primaryDeep, transform: [{ scale: 0.96 }] }]}
            >
              <Feather name="headphones" size={22} color={colors.white} />
              {playing && <Animated.View style={[s.fabDot, pulse]} />}
            </Pressable>
          </Animated.View>
        )}

        {full && (
          <Animated.View
            pointerEvents={awake ? "auto" : "none"}
            accessibilityElementsHidden={!awake}
            importantForAccessibility={awake ? "auto" : "no-hide-descendants"}
            style={[s.exit, { right: EDGE + insets.right }, exitStyle]}
          >
            <Pressable
              onPress={toggleFull}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel="Exit full screen"
              style={({ pressed }) => [s.chip, s.round, night && s.chipNight, pressed && s.chipPressed]}
            >
              <Ionicons name="contract" size={19} color={night ? colors.nightInk : colors.primaryDeep} />
            </Pressable>
          </Animated.View>
        )}
      </View>

      <Modal visible={picker} animationType="slide" presentationStyle="pageSheet" supportedOrientations={ORIENTATIONS} onRequestClose={() => setPicker(false)}>
        {/* Android draws this under the status bar. */}
        <View style={[s.sheet, { paddingLeft: 20 + insets.left, paddingRight: 20 + insets.right }, Platform.OS === "android" && { paddingTop: insets.top + 20 }]}>
          <View style={s.sheetHead}>
            <Text style={s.sheetTitle}>Chapters</Text>
            <DownBtn label="Close chapters" onPress={() => setPicker(false)} />
          </View>
          <ScrollView>
            {/* One outlined box per part: part name on top, its chapters as
                plain rows split by thin lines. */}
            {parts.map((part, pi) => (
              <View key={part.id} style={s.sheetGroup}>
                <Text style={s.sheetPart}>{partLabel(part, pi, !!variant)}</Text>
                {part.chapters.map((c) => {
                  const on = c.id === chapter.id;
                  return (
                    <Pressable
                      key={c.id}
                      disabled={c.locked}
                      onPress={() => {
                        setPicker(false);
                        if (!on) router.replace(`/reader/${c.id}${query}`);
                      }}
                      style={({ pressed }) => [s.sheetRow, on ? s.sheetRowOn : pressed && s.sheetRowPressed]}
                    >
                      <View style={[s.sheetNum, on && s.sheetNumOn]}>
                        <Text style={s.sheetNumText}>Ch {c.number}</Text>
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={[s.sheetCh, on && { color: colors.primaryDeep }, c.locked && { color: colors.inkSoft }]} numberOfLines={2}>
                          {c.title}
                        </Text>
                        {c.locked && <Text style={s.sheetLocked}>Not included in your plan</Text>}
                      </View>
                      {on && <Ionicons name="checkmark-circle" size={20} color={colors.primary} />}
                      {c.locked && <Ionicons name="lock-closed" size={16} color={colors.inkSoft} />}
                      {c.hasAudio && !!c.seconds && (
                        <View style={s.sheetAudio} accessible accessibilityLabel={`Audio length ${mmss(c.seconds)}`}>
                          <Feather name="headphones" size={13} color={colors.primary} />
                          <Text style={s.sheetTime}>{mmss(c.seconds)}</Text>
                        </View>
                      )}
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </ScrollView>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

type Size = { width: number; height: number };
const toPixel = (n: number) => PixelRatio.roundToNearestPixel(n);

type PageProps = {
  index: number;
  url?: string;
  audioOnly: boolean;
  tall: boolean; // taller than the screen (sideways)
  width: number; // full size; `shrink` scales it down while the player is open
  slotWidth: number | "100%";
  slotHeight: number | SharedValue<number>;
  shrink: SharedValue<number>;
  lift: SharedValue<number>;
  hidden: boolean; // a SharpPage is showing in its place
  night: boolean;
  spot: Spot | null;
  mark: Study["watermark"];
  ratio?: number; // height / width of the picture, once loaded
  onError: () => void;
  onRatio: (index: number, ratio: number) => void;
};

// One page of the list, centred in its slot.
const Page = memo(function Page({ index, url, audioOnly, tall, width, slotWidth, slotHeight, shrink, lift, hidden, night, spot, mark, ratio, onError, onRatio }: PageProps) {
  const size = { width, height: width * PAGE_RATIO };
  const slot = useAnimatedStyle(() => ({ height: typeof slotHeight === "number" ? slotHeight : slotHeight.value }));
  const scaled = useAnimatedStyle(() => ({ transform: [{ translateY: lift.value }, { scale: shrink.value }] }));
  return (
    <Animated.View style={[s.slot, { width: slotWidth }, slot]}>
      <Animated.View style={[size, { flexShrink: 0 }, scaled]}>
        <View style={{ opacity: hidden ? 0 : 1 }}>
          <Sheet size={size} night={night} spot={spot} mark={audioOnly ? null : mark} ratio={ratio}>
            {audioOnly ? (
              <Text style={[s.pageHead, tall && s.pageHeadTop, night && { color: colors.nightInk }]}>Listen to this chapter below.</Text>
            ) : url ? (
              <Image
                source={url}
                style={StyleSheet.absoluteFill}
                contentFit="contain"
                cachePolicy="memory"
                onLoad={(e) => onRatio(index, e.source.height / e.source.width)}
                onError={onError}
                accessibilityLabel={`Page ${index + 1}`}
              />
            ) : (
              <LogoSpinner night={night} style={{ flex: 1 }} />
            )}
          </Sheet>
        </View>
      </Animated.View>
    </Animated.View>
  );
});

// The paper: shadow, curved corners, and on top of the picture the Read along
// boxes, the night dim and the watermark (every page must carry one).
// `scale` shrinks the fixed sizes when the paper itself is drawn small.
function Sheet(p: { size: Size; scale?: number; night: boolean; spot: Spot | null; mark: Study["watermark"] | null; ratio?: number; children: React.ReactNode }) {
  const { size, scale = 1, night, spot, mark, ratio } = p;
  const round = { borderRadius: 9 * scale };
  return (
    <>
      <PageShadow scale={scale} />
      <View style={[s.sheetEdge, size, round, night && s.pageNight]}>
        <View style={[s.page, size, round, night && s.pageNight]}>
          {p.children}
          {spot && <Highlight spot={spot} box={size} />}
          {mark && <Watermark mark={mark} ratio={ratio} />}
          {night && <View pointerEvents="none" style={[StyleSheet.absoluteFill, s.nightDim]} />}
        </View>
      </View>
    </>
  );
}

// iPhone blurs a page that is drawn big and then scaled down, most of all inside the
// scaled Scroll list. So while the player is open, the pages the student sees are
// drawn here: outside the list, at their real size, nothing scaled, on whole screen
// pixels. The list underneath still takes the touches; these follow its position.
// Until a sharp page has loaded, the list's own page shows.
function SharpPages(p: { list: AnimatedRef<RNFlatList<number>>; live: SharedValue<number>; at: React.RefObject<number>; children: React.ReactNode }) {
  const { list, live, at } = p;
  useScrollOffset(list, live);
  useLayoutEffect(() => live.set(at.current), [live, at]); // it only reports once the list moves
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {p.children}
    </View>
  );
}

type SharpProps = {
  index: number;
  url?: string;
  size: Size;
  scale: number;
  ratio: number; // height / width of the picture
  live: SharedValue<number>;
  swipe: boolean;
  step: number;
  fit: number; // scale of the Scroll list
  box: Size; // reading area
  shown: boolean;
  onReady: (index: number, size: string | null) => void;
  night: boolean;
  spot: Spot | null;
  mark: Study["watermark"];
};

function SharpPage({ index, url, size, scale, ratio, live, swipe, step, fit, box, shown, onReady, night, spot, mark }: SharpProps) {
  useEffect(() => () => onReady(index, null), [index, onReady]);
  const px = PixelRatio.get();
  const follow = useAnimatedStyle(() => {
    const centre = ((index + 0.5) * step - live.value) * fit;
    const x = (swipe ? centre : box.width / 2) - size.width / 2;
    const y = (swipe ? box.height / 2 : centre) - size.height / 2;
    return { transform: [{ translateX: Math.round(x * px) / px }, { translateY: Math.round(y * px) / px }] };
  });
  // The picture's own box, so the phone never has to place it between two pixels.
  const width = toPixel(Math.min(size.width, size.height / ratio));
  const height = toPixel(Math.min(size.height, size.width * ratio));
  const picture = { width, height, left: toPixel((size.width - width) / 2), top: toPixel((size.height - height) / 2) };
  return (
    <Animated.View style={[s.sharp, size, { opacity: shown ? 1 : 0 }, follow]}>
      <Sheet size={size} scale={scale} night={night} spot={spot} mark={mark} ratio={ratio}>
        <Image
          source={url}
          style={[s.sharp, picture]}
          contentFit="fill"
          cachePolicy="memory"
          onDisplay={() => onReady(index, `${size.width}x${size.height}`)}
          accessibilityLabel={`Page ${index + 1}`}
        />
      </Sheet>
    </Animated.View>
  );
}

// Soft oval under the page, like the website's .sm-page::after. The radii
// include its blur, because the phone can't blur a view cheaply.
function PageShadow({ scale }: { scale: number }) {
  return (
    <View pointerEvents="none" style={[s.shadow, { bottom: -22 * scale, height: 50 * scale }]}>
      <Svg width="100%" height="100%">
        <Defs>
          <RadialGradient id="under" cx="50%" cy="50%" rx="50%" ry="50%">
            <Stop offset="0" stopColor="#000" stopOpacity={0.3} />
            <Stop offset="0.45" stopColor="#000" stopOpacity={0.16} />
            <Stop offset="1" stopColor="#000" stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Ellipse cx="50%" cy="50%" rx="50%" ry="50%" fill="url(#under)" />
      </Svg>
    </View>
  );
}

const BACK_DAY = "#bcbcfb";
const BACK_NIGHT = "#14123a";
// Like the website reader's background, with a lighter purple at the top.
// Not an Svg: on iPhone an Svg shape sized in % keeps its first size, so after full
// screen or turning the phone its old edge showed as a line.
function Backdrop({ night }: { night: boolean }) {
  return <View pointerEvents="none" style={[StyleSheet.absoluteFill, night ? s.backNight : s.backDay]} />;
}

// Read along boxes, drawn on the page image. The image is fitted ("contain")
// inside the page box, so work out where it really sits first.
function Highlight({ spot, box }: { spot: Spot; box: { width: number; height: number } }) {
  const [pw, ph] = spot.size;
  const k = Math.min(box.width / pw, box.height / ph);
  const w = pw * k;
  const h = ph * k;
  const place = ([bx, by, bw, bh]: Spot["word"]) => ({
    left: (box.width - w) / 2 + bx * w - 1,
    top: (box.height - h) / 2 + by * h,
    width: bw * w + 2,
    height: bh * h,
  });
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <View style={[s.hlLine, place(spot.line)]} />
      <View style={[s.hlWord, place(spot.word)]} />
    </View>
  );
}

// Visible watermark, the same as the website reader (WatermarkedPage.tsx): phone
// (or email) high, email low. Keep the numbers equal. The viewBox has the picture's
// shape, so it is fitted onto the page exactly like the picture ("contain").
const MARK_W = 1000;
const markFont = {
  fontFamily: Platform.OS === "android" ? "sans-serif" : "Arial",
  fontWeight: "600",
  fontSize: MARK_W / 22,
  textAnchor: "middle",
  fill: "rgb(83,82,237)",
  fillOpacity: 0.1,
} as const;
function Watermark({ mark, ratio = PAGE_RATIO }: { mark: Study["watermark"]; ratio?: number }) {
  const h = MARK_W * ratio;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%" viewBox={`0 0 ${MARK_W} ${h}`}>
        <G transform={`translate(${MARK_W / 2} ${h / 2}) rotate(-30)`}>
          <SvgText {...markFont} x={0} y={-h * 0.22}>
            {mark.phone || mark.email}
          </SvgText>
          <SvgText {...markFont} x={0} y={h * 0.28}>
            {mark.email}
          </SvgText>
        </G>
      </Svg>
    </View>
  );
}

// Previous = bordered chip, Next = filled (forward is the main action).
// The arrow nudges the way it goes while pressed.
function NavBtn(p: { icon: "chevron-back" | "chevron-forward"; label: string; disabled: boolean; onPress: () => void; night: boolean; small: boolean }) {
  const fwd = p.icon === "chevron-forward";
  const iconColor = fwd ? colors.white : p.night ? colors.nightInk : colors.primaryDeep;
  return (
    <Pressable
      onPress={p.onPress}
      disabled={p.disabled}
      accessibilityLabel={p.label}
      style={({ pressed }) => [
        s.chip,
        s.navBtn,
        p.small && { width: 42, height: 42 },
        p.night && s.chipNight,
        fwd && s.navNext,
        pressed && s.chipPressed,
        pressed && fwd && { backgroundColor: colors.primaryDeep },
        p.disabled && s.navOff,
      ]}
    >
      {({ pressed }) => (
        <View style={{ transform: [{ translateX: pressed ? (fwd ? 3 : -3) : 0 }] }}>
          <Ionicons name={p.icon} size={22} color={iconColor} />
        </View>
      )}
    </Pressable>
  );
}

const pulse = {
  animationName: { "0%": { opacity: 1 }, "50%": { opacity: 0.45 }, "100%": { opacity: 1 } },
  animationDuration: "1.6s",
  animationIterationCount: "infinite",
} as const;

const s = StyleSheet.create({
  top: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingVertical: 8 },
  // Shared "chip": bordered, softly filled, lifts on the brand shadow; presses in.
  chip: {
    alignItems: "center", justifyContent: "center", borderRadius: radius.pill,
    borderWidth: 2, borderColor: "#c9caf9", backgroundColor: colors.white,
    shadowColor: colors.primary, shadowOpacity: 0.16, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 3,
  },
  chipNight: { borderColor: "#3a3a7a", backgroundColor: "#24244a" },
  chipPressed: { borderColor: colors.primary, transform: [{ scale: 0.94 }] },
  round: { width: 42, height: 42 },
  titleWrap: { flex: 1, alignItems: "center" },
  titleBtn: { maxWidth: "100%", flexDirection: "row", gap: 8, height: 42, paddingLeft: 6, paddingRight: 12 },
  chBadge: { backgroundColor: colors.primarySoft, borderRadius: radius.pill, paddingHorizontal: 9, paddingVertical: 4 },
  chBadgeText: { fontFamily: fonts.bodyBold, fontSize: 11, color: colors.primaryDeep },
  title: { fontFamily: fonts.display, fontWeight: "700", fontSize: 15, flexShrink: 1 },
  exit: { position: "absolute", top: 20 },
  backDay: { backgroundImage: `linear-gradient(to bottom, ${BACK_DAY} 0%, ${colors.primarySoft} 38%, ${colors.primarySofter} 65%)` },
  backNight: { backgroundImage: `linear-gradient(to bottom, ${BACK_NIGHT} 0%, #0a0a18 60%)` },
  stage: { flex: 1, overflow: "hidden" },
  failed: { position: "absolute", top: "18%", left: 48, right: 48, alignItems: "center", gap: 12 },
  slot: { alignItems: "center", justifyContent: "center" },
  fit: { position: "absolute" },
  sharp: { position: "absolute", left: 0, top: 0 },
  shadow: { position: "absolute", left: "2%", right: "2%" },
  // Tight shadow hugging the page; a separate view because the page clips its contents.
  sheetEdge: { backgroundColor: colors.white, boxShadow: "0 1px 2px rgba(0,0,0,0.18), 0 2px 6px rgba(0,0,0,0.12)" },
  page: { backgroundColor: colors.white, overflow: "hidden", justifyContent: "center", padding: 0 },
  nightDim: { backgroundColor: "rgba(10,10,30,0.28)" },
  hlLine: { position: "absolute", borderRadius: 2, backgroundColor: "rgba(83,82,237,0.14)" },
  hlWord: { position: "absolute", borderRadius: 2, backgroundColor: "rgba(255,200,40,0.28)" },
  backWrap: { position: "absolute", alignSelf: "center" },
  backToAudio: { flexDirection: "row", gap: 7, height: 38, paddingHorizontal: 16, backgroundColor: colors.primary, borderColor: colors.primary },
  backToAudioText: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.white },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 16, padding: 24 },
  pageNight: { backgroundColor: colors.nightCard },
  pageHead: { fontFamily: fonts.display, fontWeight: "700", fontSize: 16, color: colors.ink, marginBottom: 8 },
  pageHeadTop: { padding: 20, marginBottom: "auto" },
  // Pinned to the bottom edge so it shrinks towards the round icon's corner.
  bottom: { position: "absolute", left: 0, right: 0, bottom: 0, paddingHorizontal: 16, gap: 10, transformOrigin: "bottom right" },
  bottomWide: { flexDirection: "row", alignItems: "center", paddingHorizontal: 10 },
  // Same round button as the website reader (.sm-fab).
  fabWrap: { position: "absolute" },
  fab: { width: 56, height: 56, borderRadius: radius.pill, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center", ...shadow },
  fabDot: { position: "absolute", top: 4, right: 4, width: 11, height: 11, borderRadius: radius.pill, backgroundColor: colors.mint, borderWidth: 2, borderColor: colors.white },
  pageLabel: { position: "absolute", paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.pill, borderWidth: 1.5, borderColor: colors.line, backgroundColor: colors.white },
  pageLabelText: { fontFamily: fonts.bodyBold, fontSize: 12 },
  // Bottom space keeps the button clear of the round icon.
  nextWrap: { alignSelf: "center", justifyContent: "center", paddingHorizontal: 24, paddingTop: 24, paddingBottom: 122 },
  nextCard: { width: "100%", maxWidth: 440, alignSelf: "center", alignItems: "center", gap: 10, padding: 22, borderRadius: radius.xl, borderWidth: 1.5, borderColor: colors.line, backgroundColor: colors.white },
  nextCardNight: { backgroundColor: colors.nightCard, borderColor: "#2c2c55" },
  nextEyebrow: { fontFamily: fonts.bodyBold, fontSize: 11, letterSpacing: 0.8, textTransform: "uppercase", color: colors.primary },
  nextTitle: { fontFamily: fonts.display, fontWeight: "700", fontSize: 17, textAlign: "center" },
  nextBtn: { flexDirection: "row", gap: 6, height: 44, paddingHorizontal: 20, marginTop: 4, backgroundColor: colors.primary, borderColor: colors.primary },
  nextBtnText: { fontFamily: fonts.bodyBold, fontSize: 14, color: colors.white },
  nav: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  navBtn: { width: 50, height: 50 },
  navNext: { backgroundColor: colors.primary, borderColor: colors.primary, shadowOpacity: 0.35 },
  navOff: { opacity: 0.35, shadowOpacity: 0, elevation: 0 },
  count: { fontFamily: fonts.body, fontSize: 14 },
  sheet: { flex: 1, padding: 20, backgroundColor: colors.primarySofter },
  sheetHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 16 },
  sheetTitle: { fontFamily: fonts.display, fontWeight: "700", fontSize: 22, color: colors.ink },
  sheetGroup: {
    marginBottom: 14, padding: 6, borderRadius: radius.lg,
    borderWidth: 1, borderColor: colors.line, backgroundColor: colors.white,
  },
  sheetPart: {
    fontFamily: fonts.bodyBold, fontSize: 11, letterSpacing: 0.8, textTransform: "uppercase",
    color: colors.primary, paddingHorizontal: 10, paddingTop: 8, paddingBottom: 6,
  },
  // Thin line on top of each row = divider between chapters.
  sheetRow: {
    flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 12, paddingHorizontal: 10,
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line, borderRadius: radius.sm,
  },
  sheetRowOn: { backgroundColor: colors.primarySofter, borderTopColor: "transparent" },
  sheetRowPressed: { backgroundColor: colors.primarySofter },
  sheetNum: { backgroundColor: colors.primarySoft, borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 3 },
  // Selected row's badge: just a shade darker than the row's light purple.
  sheetNumOn: { backgroundColor: colors.line },
  sheetNumText: { fontFamily: fonts.bodyBold, fontSize: 11, color: colors.primaryDeep },
  sheetCh: { fontFamily: fonts.display, fontWeight: "600", color: colors.ink, fontSize: 15 },
  sheetAudio: { flexDirection: "row", alignItems: "center", gap: 4 },
  sheetTime: { fontFamily: fonts.bodyBold, fontSize: 12, color: colors.inkSoft, fontVariant: ["tabular-nums"] },
  sheetLocked: { fontFamily: fonts.body, color: colors.coral, fontSize: 12, marginTop: 2 },
});
