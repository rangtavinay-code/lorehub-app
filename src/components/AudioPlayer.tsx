import Ionicons from "@expo/vector-icons/Ionicons";
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from "expo-audio";
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import type { File } from "expo-file-system";
import { ApiError, errorText } from "../lib/api";
import { getAudioUrls } from "../lib/library";
import { EXPIRED_MSG, isSaved, lockAudio, openSaved, readSync, unlockAudio } from "../lib/offline";
import { SPEEDS, getAudioAt, getSpeed, saveSpeed, setAudioAt } from "../lib/progress";
import { spotAt, wordAt, wordNear, type Spot, type Sync } from "../lib/readAlong";
import Animated, { FadeIn, FadeInDown } from "react-native-reanimated";
import { ORIENTATIONS, useScreen } from "../lib/screen";
import { colors, fonts, houseEasing, radius, shadow } from "../lib/theme";
import { LogoSpinner } from "./Logo";

const MENU_W = 168;
const SAVE_EVERY = 5; // seconds of audio
const THUMB = 15;

// playAt: plays from the word at a point of the page (fractions). false = no spoken word there.
export type AudioHandle = { playAt: (page: number, point: { x: number; y: number }) => Promise<boolean> };

export const mmss = (t: number) => {
  const s = Math.max(0, Math.floor(t));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

// Plays the downloaded copy if there is one. Otherwise gets a 1-hour signed ticket
// from the API and streams from the media Worker (keeps audio off the API
// server's bandwidth).
//
// Read along: onAvailable says whether this chapter has a word file; while
// readAlong is on, onSpot reports the word being spoken. Both must be stable
// (state setters).
type ReadAlongProps = { readAlong: boolean; onSpot: (spot: Spot | null) => void };
// onMinimise folds the player into the reader's round icon; onPlaying drives the
// icon's green dot. The player must stay mounted while folded or the audio stops.
type FoldProps = { onMinimise: () => void; onPlaying: (yes: boolean) => void };
// compact: one thin row, for a sideways phone.
type Props = { chapterId: string; title: string; night?: boolean; compact: boolean; onAvailable: (yes: boolean) => void; ref?: Ref<AudioHandle> } & ReadAlongProps & FoldProps;

async function loadSync(chapterId: string, url: string): Promise<Sync> {
  let res = await fetch(url);
  if (!res.ok) {
    // The link lasts 15 minutes; Read along may be turned on later than that.
    const fresh = (await getAudioUrls(chapterId)).sync;
    if (!fresh) throw new Error("no read along file");
    res = await fetch(fresh);
    if (!res.ok) throw new Error("read along file failed");
  }
  return res.json();
}

export function AudioPlayer({ chapterId, title, night, compact, readAlong, onAvailable, onSpot, onMinimise, onPlaying, ref }: Props) {
  const [uri, setUri] = useState<string | null>(null);
  const [syncUrl, setSyncUrl] = useState<string | null>(null);
  const [sync, setSync] = useState<Sync | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    let unlocked: File | null = null;
    const playSaved = async () => {
      const m = await openSaved(chapterId);
      if (!m?.audio) return false;
      const words = m.sync ? await readSync(chapterId) : null;
      const file = await unlockAudio(m);
      if (!live) {
        lockAudio(file); // left the chapter while it was being unlocked
        return true;
      }
      unlocked = file;
      setSync(words);
      setUri(file.uri);
      onAvailable(!!words);
      return true;
    };
    (async () => {
      try {
        if (await playSaved().catch(() => false)) return;
        const r = await getAudioUrls(chapterId);
        if (!live) return;
        setUri(r.audio);
        setSyncUrl(r.sync);
        onAvailable(!!r.sync);
      } catch (e) {
        if (live) setError(isSaved(chapterId) && !(e instanceof ApiError) ? EXPIRED_MSG : errorText(e));
      }
    })();
    return () => {
      live = false;
      if (unlocked) lockAudio(unlocked);
      onAvailable(false);
    };
  }, [chapterId, onAvailable]);

  useEffect(() => {
    if (!readAlong || !syncUrl || sync) return;
    let live = true;
    loadSync(chapterId, syncUrl)
      .then((d) => live && setSync(d))
      .catch(() => live && onAvailable(false)); // audio keeps playing, just no highlight
    return () => {
      live = false;
    };
  }, [chapterId, readAlong, syncUrl, sync, onAvailable]);
  if (!uri) {
    return (
      <View style={[s.bar, night && s.barNight, s.waiting, compact && s.barCompact]}>
        <View style={{ flex: 1, alignItems: "center" }}>
          {error ? <Text style={[s.time, { color: colors.coral }]}>{error}</Text> : <LogoSpinner size={compact ? 44 : 64} night={night} />}
        </View>
        <DownBtn label="Minimise audio player" onPress={onMinimise} night={night} />
      </View>
    );
  }
  return <Player ref={ref} chapterId={chapterId} uri={uri} title={title} night={night} compact={compact} sync={sync} readAlong={readAlong} onSpot={onSpot} onMinimise={onMinimise} onPlaying={onPlaying} />;
}

// Keeps playing in the background with lock-screen controls (app.json enables
// background playback; full check needs a dev build, Expo Go is limited).
type PlayerProps = { ref?: Ref<AudioHandle>; chapterId: string; uri: string; title: string; night?: boolean; compact: boolean; sync: Sync | null } & ReadAlongProps & FoldProps;
function Player({ ref, chapterId, uri, title, night, compact, sync, readAlong, onSpot, onMinimise, onPlaying }: PlayerProps) {
  const player = useAudioPlayer(uri, { updateInterval: 500 });
  const status = useAudioPlayerStatus(player);
  const [speed, setSpeed] = useState(1);
  // Where the speed button sits on screen; the pop-up opens just above it.
  const [menuAt, setMenuAt] = useState<{ right: number; bottom: number } | null>(null);
  const speedBtn = useRef<React.ComponentRef<typeof View>>(null);
  const { win, insets } = useScreen();
  // eslint-disable-next-line react-hooks/set-state-in-effect -- the phone turned, so the measured place is wrong
  useEffect(() => setMenuAt(null), [win.width]);

  useEffect(() => {
    setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: "doNotMix" }).catch(() => {});
    player.setActiveForLockScreen(true, { title, artist: "LoreHub" }, { showSeekForward: true, showSeekBackward: true });
    return () => player.setActiveForLockScreen(false);
  }, [player, title]);

  useEffect(() => {
    onPlaying(status.playing);
    return () => onPlaying(false);
  }, [status.playing, onPlaying]);

  // Own 100 ms clock: a faster updateInterval would rebuild the player and stop
  // the audio. Nothing is reported before the first play, so opening a chapter
  // keeps the student on their saved page.
  const started = useRef(false);
  const active = readAlong && !!sync;
  useEffect(() => {
    if (status.playing) started.current = true;
    if (!active || !sync || !started.current) return;
    let last = -2;
    const tick = () => {
      const i = wordAt(sync.words, player.currentTime);
      if (i === last) return;
      last = i;
      onSpot(spotAt(sync, i));
    };
    tick();
    if (!status.playing) return;
    const timer = setInterval(tick, 100);
    return () => clearInterval(timer);
    // Paused: status.currentTime re-runs this after a 10s skip.
  }, [active, sync, player, onSpot, status.playing, status.playing ? 0 : status.currentTime]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (active) return () => onSpot(null); // turned off, or left the chapter
  }, [active, onSpot]);

  // Continue where the student stopped. `pos` is what gets saved: it follows the audio
  // only while playing, so the 0:00 of a fresh player never replaces the real place.
  const pos = useRef(0);
  const kept = useRef(0); // last saved
  const restored = useRef(false);
  const ready = useRef(false); // at the saved place, or the student moved it first
  const keep = () => {
    if (pos.current === kept.current) return;
    kept.current = pos.current;
    setAudioAt(chapterId, pos.current).catch(() => {});
  };
  useEffect(() => {
    if (!status.isLoaded || restored.current) return;
    restored.current = true;
    getSpeed().then((v) => {
      setSpeed(v);
      player.setPlaybackRate(v);
    });
    getAudioAt(chapterId)
      .then(async (at) => {
        if (ready.current || at < 1 || (player.duration && at > player.duration - SAVE_EVERY)) return; // finished: from the start
        pos.current = kept.current = at;
        await player.seekTo(at, 0, 0);
      })
      .catch(() => {})
      .finally(() => (ready.current = true));
  }, [status.isLoaded, player, chapterId]);
  useEffect(() => {
    if (!status.playing) return keep(); // paused or ended
    if (!ready.current) return;
    pos.current = status.currentTime;
    if (Math.abs(pos.current - kept.current) >= SAVE_EVERY) keep();
  }, [status.playing, status.currentTime]); // eslint-disable-line react-hooks/exhaustive-deps -- keep only uses refs
  useEffect(() => () => keep(), []); // eslint-disable-line react-hooks/exhaustive-deps -- on leaving the chapter

  // Exact (0, 0): an iPhone may otherwise land seconds away.
  const seek = async (to: number) => {
    const t = Math.min(Math.max(0, to), status.duration || Infinity);
    ready.current = true;
    pos.current = t;
    await player.seekTo(t, 0, 0);
    keep();
  };
  const skip = (d: number) => void seek(status.currentTime + d).catch(() => {});
  const toggle = async () => {
    if (status.playing) return player.pause();
    if (status.duration && status.currentTime >= status.duration - 0.5) await seek(0).catch(() => {}); // play it again
    player.play();
  };
  useImperativeHandle(ref, () => ({
    playAt: async (page, point) => {
      const i = sync ? wordNear(sync.words, page, point) : -1;
      if (!sync || i < 0) return false;
      await seek(sync.words[i][0]);
      started.current = true;
      onSpot(spotAt(sync, i)); // now, so the page doesn't first jump back to the old word
      player.play();
      return true;
    },
  }));

  // While the bar is dragged the time follows the finger; the audio moves once, on release.
  const [dragT, setDragT] = useState<number | null>(null);
  const shownT = dragT ?? status.currentTime;
  const drop = (t: number) => {
    setDragT(t);
    seek(t)
      .catch(() => {})
      .finally(() => setDragT((d) => (d === t ? null : d))); // else already dragging again
  };

  const pickSpeed = (v: number) => {
    setSpeed(v);
    saveSpeed(v);
    player.setPlaybackRate(v);
    setMenuAt(null);
  };
  // A Modal, not an absolutely placed child: on Android a child drawn outside
  // its parent's box can't be tapped, and the menu sits above the player card.
  const openMenu = () =>
    speedBtn.current?.measureInWindow((x, y, w) => setMenuAt({ right: win.width - (x + w), bottom: win.height - y + 8 }));

  const ink = night ? colors.nightInk : colors.ink;
  const soft = night ? "#a3a3cc" : colors.inkSoft;

  const now = <Text style={{ color: ink }}>{mmss(shownT)}</Text>;
  const down = <DownBtn label="Minimise audio player" onPress={onMinimise} night={night} />;
  const speedPill = (
    <Pressable
      ref={speedBtn}
      hitSlop={8}
      onPress={openMenu}
      accessibilityLabel={`Playback speed, ${speed}x`}
      accessibilityState={{ expanded: !!menuAt }}
      style={({ pressed }) => [s.chip, s.speedBtn, night && s.chipNight, (pressed || menuAt) && s.chipOn, pressed && s.pressed]}
    >
      {!compact && (
        <>
          <Ionicons name="speedometer-outline" size={13} color={colors.primary} />
          <Text style={[s.speedLabel, { color: soft }]}>Speed</Text>
        </>
      )}
      <View style={s.speedBadge}>
        <Text style={s.speedBadgeText}>{speed}x</Text>
      </View>
      <Ionicons name={menuAt ? "chevron-down" : "chevron-up"} size={13} color={ink} />
    </Pressable>
  );
  const track = (
    <SeekBar time={shownT} duration={status.duration || 0} night={night} compact={compact} onDrag={setDragT} onDrop={drop} onStep={skip} />
  );
  const controls = (
    <View style={[s.controls, compact && { gap: 8 }]}>
      <SkipBtn dir={-1} onPress={() => skip(-10)} night={night} compact={compact} />
      <Pressable
        style={({ pressed }) => [s.play, compact && s.playCompact, pressed && { backgroundColor: colors.primaryDeep, transform: [{ scale: 0.93 }] }]}
        onPress={toggle}
        accessibilityLabel={status.playing ? "Pause" : "Play"}
      >
        <Ionicons name={status.playing ? "pause" : "play"} size={compact ? 22 : 26} color={colors.white} style={!status.playing && { marginLeft: 3 }} />
      </Pressable>
      <SkipBtn dir={1} onPress={() => skip(10)} night={night} compact={compact} />
    </View>
  );

  return (
    <View style={[s.bar, night && s.barNight, compact && s.barCompact]}>
      {compact ? (
        <>
          {controls}
          <Text style={[s.time, { color: soft }]}>{now}</Text>
          {track}
          <Text style={[s.time, { color: soft }]}>{mmss(status.duration)}</Text>
          {speedPill}
          {down}
        </>
      ) : (
        <>
          <View style={s.titleRow}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={[s.eyebrow, night && { color: "#a5a5ff" }]}>Audiobook</Text>
              <Text style={[s.title, { color: ink }]} numberOfLines={2}>
                {title}
              </Text>
            </View>
            {down}
          </View>
          <View style={s.head}>
            <Text style={[s.time, { color: soft }]}>
              {now} / {mmss(status.duration)}
            </Text>
            {speedPill}
          </View>
          {track}
          {controls}
        </>
      )}

      <Modal visible={!!menuAt} transparent animationType="none" onRequestClose={() => setMenuAt(null)} statusBarTranslucent supportedOrientations={ORIENTATIONS}>
        <Pressable style={StyleSheet.absoluteFill} onPress={() => setMenuAt(null)} accessibilityLabel="Close speed menu">
          <Animated.View entering={FadeIn.duration(180)} style={[StyleSheet.absoluteFill, s.scrim]} />
        </Pressable>
        {menuAt && (
          <Animated.View
            entering={FadeInDown.duration(240).easing(houseEasing)}
            style={[s.menu, night && s.menuNight, menuAt, { maxHeight: win.height - menuAt.bottom - insets.top - 8 }]}
            accessibilityRole="menu"
          >
            <ScrollView style={{ flexGrow: 0 }} showsVerticalScrollIndicator={false}>
              {SPEEDS.map((v, i) => {
                const on = v === speed;
                return (
                  <Animated.View key={v} entering={FadeInDown.duration(220).delay(30 + i * 25).easing(houseEasing)}>
                    <Pressable
                      onPress={() => pickSpeed(v)}
                      accessibilityRole="menuitem"
                      accessibilityState={{ selected: on }}
                      style={({ pressed }) => [s.opt, on ? s.optOn : pressed && (night ? s.optPressNight : s.optPress)]}
                    >
                      <Text style={[s.optText, { color: on ? colors.white : ink }]}>{v === 1 ? "1x · Normal" : `${v}x`}</Text>
                      {on && <Ionicons name="checkmark" size={17} color={colors.white} />}
                    </Pressable>
                  </Animated.View>
                );
              })}
            </ScrollView>
          </Animated.View>
        )}
      </Modal>
    </View>
  );
}

type SeekProps = {
  time: number;
  duration: number;
  night?: boolean;
  compact: boolean;
  onDrag: (time: number | null) => void; // null = the drag was cancelled
  onDrop: (time: number) => void;
  onStep: (seconds: number) => void; // screen readers
};
function SeekBar({ time, duration, night, compact, onDrag, onDrop, onStep }: SeekProps) {
  const [width, setWidth] = useState(0);
  const start = useRef(0); // finger's page position minus its place on the bar
  const part = duration ? Math.min(1, time / duration) : 0;
  const room = Math.max(1, width - THUMB);
  const timeAt = (x: number) => Math.min(1, Math.max(0, (x - THUMB / 2) / room)) * duration;

  return (
    <View
      style={[s.seek, compact && s.trackCompact]}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      onStartShouldSetResponder={() => duration > 0}
      onResponderTerminationRequest={() => false}
      onResponderGrant={(e) => {
        start.current = e.nativeEvent.pageX - e.nativeEvent.locationX;
        onDrag(timeAt(e.nativeEvent.locationX));
      }}
      onResponderMove={(e) => onDrag(timeAt(e.nativeEvent.pageX - start.current))}
      onResponderRelease={(e) => onDrop(timeAt(e.nativeEvent.pageX - start.current))}
      onResponderTerminate={() => onDrag(null)}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel="Audio position"
      accessibilityValue={{ text: `${mmss(time)} of ${mmss(duration)}` }}
      accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
      onAccessibilityAction={(e) => onStep(e.nativeEvent.actionName === "increment" ? 10 : -10)}
    >
      {/* Not touchable, so the finger's place is always measured on the bar itself. */}
      <View pointerEvents="none" style={[s.track, night && { backgroundColor: "#2c2c55" }]}>
        <View style={[s.fill, { width: part * room + THUMB / 2 }]} />
      </View>
      <View pointerEvents="none" style={[s.thumb, { left: part * room }]} />
    </View>
  );
}

export function DownBtn({ label, onPress, night }: { label: string; onPress: () => void; night?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [s.chip, s.down, night && s.chipNight, pressed && [s.chipOn, s.pressed]]}
    >
      <Ionicons name="chevron-down" size={22} color={night ? colors.nightInk : colors.primaryDeep} />
    </Pressable>
  );
}

// "↺ 10s" / "10s ↻" pill. The arrow turns the way it skips while held.
function SkipBtn({ dir, onPress, night, compact }: { dir: -1 | 1; onPress: () => void; night?: boolean; compact: boolean }) {
  const ink = night ? colors.nightInk : colors.ink;
  return (
    <Pressable
      onPress={onPress}
      accessibilityLabel={dir < 0 ? "Back 10 seconds" : "Forward 10 seconds"}
      style={({ pressed }) => [s.chip, s.skip, compact && s.skipCompact, night && s.chipNight, pressed && [s.chipOn, s.pressed]]}
    >
      {({ pressed }) => {
        const icon = (
          <View style={{ transform: [{ scaleX: dir < 0 ? -1 : 1 }, { rotate: pressed ? "40deg" : "0deg" }] }}>
            <Ionicons name="reload" size={17} color={pressed ? colors.primary : ink} />
          </View>
        );
        const label = <Text style={[s.skipText, { color: pressed ? colors.primary : ink }]}>10s</Text>;
        return (
          <>
            {dir < 0 && icon}
            {label}
            {dir > 0 && icon}
          </>
        );
      }}
    </Pressable>
  );
}

const s = StyleSheet.create({
  bar: { backgroundColor: colors.white, borderRadius: radius.xl, borderWidth: 1.5, borderColor: colors.line, padding: 14, gap: 12, ...shadow, shadowOpacity: 0.15 },
  barNight: { backgroundColor: colors.nightCard, borderColor: "#2c2c55" },
  waiting: { flexDirection: "row", alignItems: "center", minHeight: 192 }, // as tall as the loaded player, so the page does not resize
  barCompact: { flex: 1, minHeight: 58, flexDirection: "row", alignItems: "center", paddingVertical: 5, paddingHorizontal: 8, gap: 8 },
  trackCompact: { flex: 1, minWidth: 24 },
  playCompact: { width: 44, height: 44 },
  skipCompact: { gap: 4, height: 38, paddingHorizontal: 8 },
  titleRow: { flexDirection: "row", alignItems: "flex-start", gap: 10, paddingLeft: 8 },
  down: { width: 40, height: 40, justifyContent: "center" },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingLeft: 8 },
  eyebrow: { fontFamily: fonts.bodyBold, fontSize: 11, letterSpacing: 0.8, textTransform: "uppercase", color: colors.primary },
  title: { fontFamily: fonts.display, fontWeight: "700", fontSize: 14, lineHeight: 19 },
  time: { fontFamily: fonts.bodyBold, fontSize: 12 },
  // Tall enough for a finger; the margins give the extra height back to the layout.
  seek: { height: 29, marginVertical: -12, justifyContent: "center" },
  thumb: { position: "absolute", top: 7, width: THUMB, height: THUMB, borderRadius: radius.pill, backgroundColor: colors.primary, borderWidth: 2, borderColor: colors.white },
  track: { height: 5, borderRadius: radius.pill, backgroundColor: colors.primarySoft, overflow: "hidden" },
  fill: { height: 5, borderRadius: radius.pill, backgroundColor: colors.primary },
  controls: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 16 },
  play: { width: 54, height: 54, borderRadius: radius.pill, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center", ...shadow, shadowOpacity: 0.35, shadowRadius: 10, shadowOffset: { width: 0, height: 5 } },

  // Shared "chip": bordered, softly filled, lifts on the brand shadow.
  chip: {
    flexDirection: "row", alignItems: "center", borderRadius: radius.pill,
    borderWidth: 2, borderColor: "#c9caf9", backgroundColor: colors.primarySofter,
    shadowColor: colors.primary, shadowOpacity: 0.14, shadowRadius: 6, shadowOffset: { width: 0, height: 3 }, elevation: 2,
  },
  chipNight: { borderColor: "#3a3a7a", backgroundColor: "#24244a" },
  chipOn: { borderColor: colors.primary },
  pressed: { transform: [{ scale: 0.94 }] },

  skip: { gap: 6, height: 42, paddingHorizontal: 14 },
  skipText: { fontFamily: fonts.bodyBold, fontSize: 13 },
  speedBtn: { gap: 5, height: 29, paddingLeft: 8, paddingRight: 7 },
  speedLabel: { fontFamily: fonts.bodyBold, fontSize: 11 },
  speedBadge: { backgroundColor: colors.primary, borderRadius: radius.pill, paddingHorizontal: 6, paddingVertical: 1 },
  speedBadgeText: { fontFamily: fonts.bodyBold, fontSize: 11, color: colors.white },

  scrim: { backgroundColor: "rgba(22,22,58,0.12)" },
  menu: {
    position: "absolute", width: MENU_W, padding: 6, borderRadius: radius.lg,
    backgroundColor: colors.white, borderWidth: 1.5, borderColor: "#c9caf9", ...shadow,
  },
  menuNight: { backgroundColor: colors.nightCard, borderColor: "#3a3a7a" },
  opt: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 10, paddingHorizontal: 12, borderRadius: radius.md },
  optOn: { backgroundColor: colors.primary },
  optPress: { backgroundColor: colors.primarySoft },
  optPressNight: { backgroundColor: "#2c2c55" },
  optText: { fontFamily: fonts.bodyBold, fontSize: 14 },
});
