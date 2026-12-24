#!/bin/bash
# Fidelity tooling for a native screen (docs/prd/12-native-app.md, gates F1-F6), on the Mac, in an
# iPhone 17 Pro simulator named `fidelity` that is kept between runs (sign in inside it once, by hand:
# the session lasts). The site is the Mac's `npm run dev` (SITE_HOST, default localhost:3000).
#
#   ios/tests/fidelity.sh measure <path> <id>   the web page: screenshots and a spec dump
#   ios/tests/fidelity.sh compare <path> <id>   the native screen the same way, diffs and report.md
#   ios/tests/fidelity.sh record  <path> <id>   a cold launch of each, recorded, cut into frames and pairs
#   ios/tests/fidelity.sh act     <path> <id>   the page and then the native screen run the same steps (ACT, below), screenshot after each
#   FOLDS='<css selector>' ios/tests/fidelity.sh measure <path> <id>
#                                               the same with the <details> the selector matches open, into out/<id>/web-open/
#   FOLDS='<css selector>' ios/tests/fidelity.sh compare <path> <id>
#                                               the native screen with every fold open (the look script's `openfolds`: every FoldView, ⓘ folds included; ⓘ buttons are
#                                               sheets), into out/<id>/native-open/ and diff-open/; appends "## open folds" to report.md, so it runs AFTER the plain
#                                               compare (that one rewrites report.md and would drop the section). It also shoots the open page at scroll 1500 on both
#                                               sides (seam-0 the top, seam-1: the histogram, which the bars hide on open screens 1 and 2) into web-open/ and
#                                               native-open/, and diffs it into diff-open/seam-1 (a line under "## open folds"). Measure with the
#                                               same FOLDS first. The dashboard's: FOLDS='details.rule-fold, details.risk-details, details.risk-details details'
#   COMBOS='light:ax5' ios/tests/fidelity.sh measure|compare <path> <id>
#                                               only those theme:size combinations (default light:large dark:large light:ax5)
#   ACT='<step>|<step>|...' ACTNAME=<name> [REC=1] [FAIL=401|500|offline] ios/tests/fidelity.sh act <path> <id>
#                                               after the open and a first still, each step (the look script's: `toast`, `ring`, `openfolds`, `bar <key>`,
#                                               `tapax <text>`, `axdump`, `axwindow` (the whole window's accessible names), `fake <kind>`, `wait N`, `still`, `dump`, `js <code>`), a screenshot after each into
#                                               out/<id>/act-<name>/<side>-<step>.png and side-by-side pairs/<step>.png. `bar` (account, search, bell, closesheet) and `tapax`
#                                               (a fold header or a tab / segment choice) reach read-only controls only: anything else presses nothing, writes `refused` in
#                                               the app's look folder and stops the run. `sim <simctl args>` runs on the host
#                                               (`sim ui appearance dark`, `sim spawn defaults write ...`, the UDID inserted after the first word); REC=1 also
#                                               records both sides from the first step, frames every REC_EVERY s into frames/ and pairs-motion/
#                                               FAIL launches the native side with its model fetch failing (a cold launch: the web dashboard must show)
#   swift ios/tests/inkframes.swift <frames.json> <shot.png> <scroll>
#                                               the native frames (an act's native-frames-N.json) against that screenshot's ink: top and bottom margins of each text block, equal when the frames are right
#   STATES='<step>|<step>|...' ios/tests/fidelity.sh measure <path> <id>
#                                               the page in each state (light, large): after the open, each step, then `still; dump`,
#                                               one dump per state into out/<id>/web-states/ (a `js <code>` step may hold ; and quotes)
#                                               The dashboard's: STATES="$(paste -sd'|' ios/tests/fidelity/dashboard-states.txt)"
#
# Everything lands in ios/tests/fidelity/out/<id>/ (git-ignored: it holds real figures).
# Each screenshot and dump is taken after the app says the screen is still (ShellViewController.runLookScript).
set -euo pipefail
cd "$(dirname "$0")/../.."
MODE="${1:-}"; PAGE="${2:-}"; ID="${3:-}"
case "$MODE" in measure|compare|record|act) ;; *) echo "usage: ios/tests/fidelity.sh measure|compare|record|act <path> <id>" >&2; exit 1 ;; esac
[ -n "$PAGE" ] && [ -n "$ID" ] || { echo "usage: ios/tests/fidelity.sh $MODE <path> <id>" >&2; exit 1; }
OUT="ios/tests/fidelity/out/$ID"
BUILD="ios/build/fidelity"
COMBOS="${COMBOS:-light:large dark:large light:ax5}"
size_name() { if [ "$1" = ax5 ]; then echo accessibility-extra-extra-extra-large; else echo large; fi; }
die() { echo "fidelity: $*" >&2; exit 1; }
# FOLDS: a measure with folds open (the look script's `details` step, after a first still-wait): its two extra
# steps shift every later step by LEAD, and it lands in web-open/, so the closed-fold measure stays the baseline.
WEB=web; NATIVE=native; DIFF=diff; WEB_FOLDS=""; NATIVE_FOLDS=""; LEAD=0
if [ -n "${FOLDS:-}" ]; then
  [ "$MODE" = measure ] || [ "$MODE" = compare ] || die "FOLDS goes with measure and compare only"
  WEB=web-open; NATIVE=native-open; DIFF=diff-open; WEB_FOLDS="still; details $FOLDS; "; NATIVE_FOLDS="still; openfolds; "; LEAD=2
fi

if [ -n "${STATES:-}" ]; then
  [ "$MODE" = measure ] && [ -z "${FOLDS:-}" ] || die "STATES goes with measure only, without FOLDS"
fi

# --- The simulator: found by name, created only when it is not there. ---
UDID="$(xcrun simctl list devices -j | python3 -c 'import json,sys; d=[x["udid"] for r in json.load(sys.stdin)["devices"].values() for x in r if x["name"]=="fidelity"]; print(d[0] if d else "")')"
if [ -z "$UDID" ]; then
  RUNTIME="$(xcrun simctl list runtimes -j | python3 -c 'import json,sys; r=[x for x in json.load(sys.stdin)["runtimes"] if x["platform"]=="iOS" and x["isAvailable"]]; print(sorted(r, key=lambda x: [int(p) for p in x["version"].split(".")])[-1]["identifier"])')"
  TYPE="$(xcrun simctl list devicetypes -j | python3 -c 'import json,sys; t=[x["identifier"] for x in json.load(sys.stdin)["devicetypes"] if x["name"]=="iPhone 17 Pro"]; print(t[0] if t else "")')"
  [ -n "$TYPE" ] || die "this Xcode has no iPhone 17 Pro"
  UDID="$(xcrun simctl create fidelity "$TYPE" "$RUNTIME")"
  echo "fidelity: made the simulator; sign in inside it once, by hand"
fi
xcrun simctl boot "$UDID" 2>/dev/null || true
xcrun simctl bootstatus "$UDID" -b >/dev/null
xcrun simctl status_bar "$UDID" override --time 14:12 --batteryState charged --batteryLevel 100 --cellularBars 4 >/dev/null 2>&1 || true

# --- The Debug app against the Mac's server, installed over the old one (its sign-in stays). ---
xcodebuild -project ios/LongView.xcodeproj -scheme LongView -configuration Debug -sdk iphonesimulator \
  -destination "id=$UDID" -derivedDataPath "$BUILD" CODE_SIGNING_ALLOWED=NO SITE_HOST="${SITE_HOST:-localhost:3000}" build >"$BUILD.log" 2>&1 \
  || { tail -40 "$BUILD.log"; die "the build failed"; }
APP="$BUILD/Build/Products/Debug-iphonesimulator/LongView.app"
codesign --force --sign - --timestamp=none "$APP" >/dev/null 2>&1 || true
BUNDLE="$(/usr/libexec/PlistBuddy -c 'Print CFBundleIdentifier' "$APP/Info.plist")"
xcrun simctl install "$UDID" "$APP"
LOOK="$(xcrun simctl get_app_container "$UDID" "$BUNDLE" data)/Documents/look"

# launch <native-arg> [steps]: a cold launch with the look script, in a clean look folder.
launch() {
  xcrun simctl terminate "$UDID" "$BUNDLE" 2>/dev/null || true
  rm -rf "${LOOK:?}"; mkdir -p "$LOOK"
  SIMCTL_CHILD_LOOK_SCRIPT="${2:-}" SIMCTL_CHILD_LOOK_THEME="${THEME:-}" SIMCTL_CHILD_LOOK_FRESH="${FRESH:-}" SIMCTL_CHILD_LOOK_FAIL="${FAIL:-}" SIMCTL_CHILD_LOOK_NO_ASK=1 xcrun simctl launch "$UDID" "$BUNDLE" -LVNative "$1" >/dev/null
}

# run <native-arg> <steps> <shot-prefix> <screens>: launches, and follows look.sh's handshake. The steps
# are OPEN, then `still` and each scroll followed by `still`: a screenshot is taken only when a `still`
# step is ready (step 2, 4, ...), as <prefix>-<screen>.png, so every shot follows a still-wait.
run() {
  local steps="$2" count i n
  count=$(( $(printf '%s' "$steps" | tr -cd ';' | wc -c) + 2 ))
  launch "$1" "$steps"
  i=0
  while [ "$i" -lt "$count" ]; do
    n=0
    while [ ! -f "$LOOK/ready-$i" ] && [ "$n" -lt 300 ]; do sleep 0.5; n=$((n + 1)); done
    [ -f "$LOOK/ready-$i" ] || die "step $i never settled (the app is stuck or the server is down)"
    [ ! -f "$LOOK/refused" ] || die "a step was refused: $(cat "$LOOK/refused")"
    if [ "$((i - LEAD))" -ge 2 ] && [ $(((i - LEAD) % 2)) -eq 0 ] && [ "$((i - LEAD))" -le $((2 * $4)) ]; then xcrun simctl io "$UDID" screenshot --type=png "$3-$(((i - LEAD - 2) / 2)).png" >/dev/null 2>&1; fi
    touch "$LOOK/shot-$i"
    i=$((i + 1))
  done
}

# The step that brings the page up: the page's own open, or a short wait on the opening page.
if [ "$PAGE" = "/" ]; then OPEN="wait 1"; else OPEN="open $PAGE"; fi

# probe: the page's dump alone, to learn its height and to refuse a page that is not the one asked for.
probe() {
  run web "$OPEN; ${WEB_FOLDS}still; dump" "" 0
  [ -f "$LOOK/dump-$((3 + LEAD)).json" ] || die "no dump: the page never settled"
  python3 - "$LOOK/dump-$((3 + LEAD)).json" "$PAGE" <<'PY'
import json, sys
path = json.load(open(sys.argv[1]))["path"]
if path.startswith("/login"):
    sys.exit("fidelity: the page is the sign-in page, not %s: sign in inside the `fidelity` simulator first, then run again" % sys.argv[2])
PY
}

# screens <dump>: how many screens tall the page is (no cap: AX5 runs to the page's end, 47 screens today; 120 is a sanity stop), and the screen's height, from a dump.
screens() {
  python3 - "$1" <<'PY'
import json, math, sys
d = json.load(open(sys.argv[1]))
h = max([b["y"] + b["h"] for b in d["boxes"]] + [1])
v = d["viewport"]["h"]
print(min(120, max(1, math.ceil(h / v))), int(v))
PY
}

# native_screens <web count> <height>: the native page may run longer than the page (AX5 especially): one probe launch reads its
# content height (the frames' `contentHeight`, Debug only), and the native side goes down to its end.
native_screens() {
  local count="$1" height="$2" tall
  run "$ID" "$OPEN; ${NATIVE_FOLDS}still; dump" "" 0
  [ -f "$LOOK/frames-$((3 + LEAD)).json" ] || die "the native screen for $ID never came up on $PAGE (probe)"
  tall="$(python3 - "$LOOK/frames-$((3 + LEAD)).json" "$height" <<'PY'
import json, math, sys
print(min(120, max(1, math.ceil(json.load(open(sys.argv[1]))["contentHeight"] / float(sys.argv[2])))))
PY
)"
  if [ "$tall" -gt "$count" ]; then echo "$tall"; else echo "$count"; fi
}

# shoot <web|native> <theme> <size>: one screenshot per screen down the page, then the dump (or the model).
shoot() {
  local side="$1" theme="$2" size="$3" dest="$OUT/$1" arg steps k count height folds
  THEME="$theme"
  xcrun simctl ui "$UDID" appearance "$theme"
  xcrun simctl ui "$UDID" content_size "$(size_name "$size")"
  if [ "$side" = web ]; then
    arg=web; dest="$OUT/$WEB"; folds="$WEB_FOLDS"; mkdir -p "$dest"
    probe
    cp "$LOOK/dump-$((3 + LEAD)).json" "$dest/dump-$theme-$size.json"
  else
    arg="$ID"; dest="$OUT/$NATIVE"; folds="$NATIVE_FOLDS"; mkdir -p "$dest"
    [ -f "$OUT/$WEB/dump-$theme-$size.json" ] || die "no web dump for $theme-$size: run measure first"
  fi
  read -r count height < <(screens "$OUT/$WEB/dump-$theme-$size.json")
  [ "$side" = native ] && count="$(native_screens "$count" "$height")"
  steps="$OPEN; ${folds}still"
  k=1; while [ "$k" -lt "$count" ]; do steps="$steps; scroll $((k * height)); still"; k=$((k + 1)); done
  steps="$steps; scroll 0; still; dump"
  run "$arg" "$steps" "$dest/$theme-$size" "$count"
  if [ "$side" = native ]; then
    [ -f "$LOOK/model-$((2 * count + 3 + LEAD)).json" ] || die "the native screen for $ID never came up on $PAGE (see: xcrun simctl spawn $UDID log show --last 2m --predicate 'subsystem == \"longview\"')"
    cp "$LOOK/model-$((2 * count + 3 + LEAD)).json" "$dest/model-$theme-$size.json"
    # The native frames (Debug only): each card, head, text block, row and the poster's parts, in the web dump's document coordinates.
    cp "$LOOK/frames-$((2 * count + 3 + LEAD)).json" "$dest/frames-$theme-$size.json"
  fi
  echo "fidelity: $side $theme $size: $count screens"
}

# seams <web|native>: the places the bars hide in the shots of the screens (the fold summary at scroll 800, the donut at 1450), light, large:
# seam-0 (the top) to seam-2, as seam-N.png beside the screens.
seams() {
  local side="$1" arg=web dest="$OUT/$1"
  [ "$side" = native ] && arg="$ID"
  THEME=light
  xcrun simctl ui "$UDID" appearance light
  xcrun simctl ui "$UDID" content_size large
  mkdir -p "$dest"
  run "$arg" "$OPEN; still; scroll 800; still; scroll 1450; still" "$dest/seam" 3
  echo "fidelity: $side seams"
}

# open_seam <web|native>: with the folds open (FOLDS), the page at scroll 1500, where the histogram stands clear of the bars (they hide it on open screens 1 and 2), light, large:
# seam-0 (the top) and seam-1, beside the open screens.
open_seam() {
  local side="$1" arg=web dest="$OUT/$WEB" folds="$WEB_FOLDS"
  [ "$side" = native ] && { arg="$ID"; dest="$OUT/$NATIVE"; folds="$NATIVE_FOLDS"; }
  THEME=light
  xcrun simctl ui "$UDID" appearance light
  xcrun simctl ui "$UDID" content_size large
  mkdir -p "$dest"
  run "$arg" "$OPEN; ${folds}still; scroll 1500; still" "$dest/seam" 2
  echo "fidelity: $side open seam"
}

each_combo() { local c; for c in $COMBOS; do "$1" "${c%%:*}" "${c##*:}"; done; }
measure_one() { shoot web "$1" "$2"; }
native_one() { shoot native "$1" "$2"; }
# states: STATES (items split at |). The look script splits its steps at ";", so a `js` item is sent
# percent-encoded and decoded in the page. Dumps are dump-<state number>.json: after the open (step 1) and
# a first still (2), state k (from 0) is step 3+3k, its still, and its dump at 5+3k.
states() {
  local steps="$OPEN; still" item j=0 k=0 dest="$OUT/web-states"
  THEME=light
  xcrun simctl ui "$UDID" appearance light
  xcrun simctl ui "$UDID" content_size large
  while IFS= read -r item; do
    [ -n "$item" ] || continue
    case "$item" in
      "js "*) item="js eval(decodeURIComponent(\"$(python3 -c 'import sys, urllib.parse; print(urllib.parse.quote(sys.argv[1], safe=""))' "${item#js }")\"))" ;;
    esac
    steps="$steps; $item; still; dump"; j=$((j + 1))
  done <<<"$(printf '%s' "$STATES" | tr '|' '\n')"
  rm -rf "${dest:?}"; mkdir -p "$dest"
  run web "$steps" "" 0
  while [ "$k" -lt "$j" ]; do
    [ -f "$LOOK/dump-$((5 + 3 * k)).json" ] || die "no dump for state $((k + 1))"
    cp "$LOOK/dump-$((5 + 3 * k)).json" "$dest/dump-$((k + 1)).json"; k=$((k + 1))
  done
  echo "fidelity: $j states in $dest"
}
measure() { if [ -n "${STATES:-}" ]; then states; else each_combo measure_one; if [ -n "${FOLDS:-}" ]; then open_seam web; else seams web; fi; fi; }

# diff_pair <web png> <native png> <out prefix> <name>: one line for report.md (a native screen the page has no pair for is said so).
diff_pair() {
  local res=0
  [ -f "$1" ] || { echo "- $4: native only (the page ends before it)"; return; }
  swift ios/tests/diff.swift "$1" "$2" "$3" >"$3.json" 2>/dev/null || res=$?
  python3 - "$3.json" "$4" "$res" <<'PY'
import json, sys
name, code = sys.argv[2], sys.argv[3]
try:
    r = json.load(open(sys.argv[1]))
    worst = ", ".join("(%d,%d) %.1f" % (w["x"], w["y"], w["delta"]) for w in r["worst"][:5])
    print("- %s: score %s (max %s), %s; worst blocks: %s" % (name, r["score"], r["max"], "pass" if r["pass"] else "FAIL", worst or "none"))
except Exception:
    print("- %s: the images could not be compared (diff.swift exit %s)" % (name, code))
PY
}

compare() {
  local report="$OUT/report.md" c theme size png n pair
  each_combo native_one
  if [ -n "${FOLDS:-}" ]; then printf '\n## open folds\n' >>"$report"; else echo "# $ID on $PAGE" >"$report"; seams native; fi
  mkdir -p "$OUT/$DIFF"
  for c in $COMBOS; do
    theme="${c%%:*}"; size="${c##*:}"
    for png in "$OUT/$NATIVE/$theme-$size"-*.png; do
      n="${png##*-}"; n="${n%.png}"; pair="$theme-$size-$n"
      diff_pair "$OUT/$WEB/$pair.png" "$png" "$OUT/$DIFF/$pair" "$pair" >>"$report"
    done
  done
  if [ -n "${FOLDS:-}" ]; then
    open_seam native
    diff_pair "$OUT/$WEB/seam-1.png" "$OUT/$NATIVE/seam-1.png" "$OUT/$DIFF/seam-1" "open seam-1 (scroll 1500: the histogram)" >>"$report"
    echo "fidelity: appended the open folds to $report"; return
  fi
  printf '\n## seams (scroll 800: the fold summary, 1450: the donut; light, large)\n' >>"$report"
  mkdir -p "$OUT/diff-seams"
  for n in 1 2; do diff_pair "$OUT/web/seam-$n.png" "$OUT/native/seam-$n.png" "$OUT/diff-seams/seam-$n" "seam-$n" >>"$report"; done
  # F4: the model's display strings (lib/native/parity.ts) that the web dump's texts do not hold.
  python3 - "$OUT" >>"$report" <<'PY'
import json, sys
out = sys.argv[1]
NOT_SHOWN = {"a11y", "id", "key", "href", "symbol", "tone", "kind", "line", "chart", "direction", "color"}
found = []
def walk(n):
    if isinstance(n, str):
        if n not in found: found.append(n)
    elif isinstance(n, list):
        for x in n: walk(x)
    elif isinstance(n, dict):
        for k, v in n.items():
            # Only a string under a skipped key is skipped (lib/native/parity.ts): an object there is still walked.
            if not (k in NOT_SHOWN and isinstance(v, str)): walk(v)
model = json.load(open(out + "/native/model-light-large.json"))
walk(model["body"])
# The text of every web dump present, per folder: boxes joined with "\n" and with nothing (one string can be split across boxes), whitespace runs as one space.
import glob
norm = lambda t: " ".join(t.split())
hay = {}
for folder in ("web", "web-open", "web-states"):
    texts = [[b["text"] for b in json.load(open(f))["boxes"] if b["text"]] for f in sorted(glob.glob("%s/%s/dump-*.json" % (out, folder)))]
    hay[folder] = [norm(j.join(t)) for t in texts for j in ("\n", "")]
INFO_MARK = "\u24d8"
def where(s):
    s = norm(s)
    for folder, hs in hay.items():
        if any(s in h for h in hs): return folder
    # components/info.tsx draws "ⓘ " in an aria-hidden span (lib/i18n.ts INFO_MARK), so a dump holds the label without it.
    if s.startswith(INFO_MARK + " "): return where(s[len(INFO_MARK) + 1:])
    return None
places = [(s, where(s)) for s in found]
missing = [s for s, w in places if w is None]
print("\n## F4 words\n%d display strings, %d missing from the page's text" % (len(found), len(missing)))
print("found in: " + ", ".join("%s %d" % (f, sum(1 for _, w in places if w == f)) for f in hay))
for s in missing: print("- %s" % s)
PY
  echo "fidelity: wrote $report"
}

record() {
  local m="$OUT/motion" side arg rec f ms n
  rm -rf "${m:?}"; mkdir -p "$m/frames" "$m/pairs"
  # Light, and the one-time motions (the poster's intro, the milestone ring) not yet played: both launches play them.
  THEME=light; FRESH=1
  xcrun simctl ui "$UDID" appearance light
  xcrun simctl ui "$UDID" content_size large
  for side in web native; do
    arg="$side"; [ "$side" = native ] && arg="$ID"
    # Recording first, then the launch: frames.swift finds the cover in the video and cuts from its lifting, so
    # web and native line up there. A page other than the opening one is opened by the look script (12 s in).
    xcrun simctl io "$UDID" recordVideo --codec h264 --force "$m/$side.mp4" >/dev/null 2>&1 &
    rec=$!
    sleep 1.5
    launch "$arg" "$OPEN; still"
    # Until the look script's `still` step is done (the cover lifted, the page painted, its opening motion over: the time
    # that takes varies with the Mac's load), then a moment more.
    # The handshake as in run(), without screenshots: each step is released as it is ready.
    for i in 0 1 2; do
      n=0; while [ ! -f "$LOOK/ready-$i" ] && [ "$n" -lt 240 ]; do sleep 0.5; n=$((n + 1)); done
      [ -f "$LOOK/ready-$i" ] || { kill -INT "$rec" 2>/dev/null; die "the page never settled in 120 s ($side)"; }
      touch "$LOOK/shot-$i"
    done
    sleep "${REC_AFTER:-2}"
    kill -INT "$rec"; wait "$rec" 2>/dev/null || true
    # The launch's stamps (the page's `.leaving`, the native intro's origin: Debug, look runs) before the next launch clears the folder.
    [ -f "$LOOK/stamps.log" ] && cp "$LOOK/stamps.log" "$m/stamps-$side.log"
    swift ios/tests/frames.swift "$m/$side.mp4" "$m/$side-cut" --every "${REC_EVERY:-0.1}"
    for f in "$m/$side-cut"/*.png; do mv "$f" "$m/frames/$side-$(basename "$f")"; done
    rmdir "${m:?}/${side:?}-cut"
  done
  for f in "$m"/frames/web-*.png; do
    ms="${f##*/web-}"
    [ -f "$m/frames/native-$ms" ] || continue
    swift ios/tests/diff.swift "$f" "$m/frames/native-$ms" "$m/pair-tmp" >/dev/null 2>&1 || true
    [ -f "$m/pair-tmp/side.png" ] && mv "$m/pair-tmp/side.png" "$m/pairs/$ms"
  done
  rm -rf "${m:?}/pair-tmp"
  echo "fidelity: $(ls "$m/frames" | wc -l | tr -d ' ') frames, $(ls "$m/pairs" | wc -l | tr -d ' ') pairs in $m"
}

# act: ACT (items split at |) on each side, the page and then the native screen. A `sim <simctl args>` item runs on the host when its step is
# ready, not in the app (the UDID goes after the first word: `sim ui appearance dark`); the app waits it out with a short `wait`. After every
# step a screenshot, <side>-<step number>.png (step 1 the open, 2 the first still, then the items from 3); steps that write files (`dump`, `axdump`)
# are copied as <side>-<kind>-<step number>.json (a native `dump` also writes the screen's frames, frames-N). With REC=1 each side is recorded from the first item.
# After each side, at the end and when the run stops early: the simulator's appearance is set to the run's (THEME, light unless given), the text size to large, Reduce Motion to off
# (not read first: these are the run's defaults, not what they were), and a recording still running is stopped.
act_restore() {
  [ -n "${REC_PID:-}" ] && kill -INT "$REC_PID" 2>/dev/null
  REC_PID=""
  xcrun simctl ui "$UDID" appearance "${THEME:-light}" >/dev/null 2>&1 || true
  xcrun simctl ui "$UDID" content_size large >/dev/null 2>&1 || true
  xcrun simctl spawn "$UDID" defaults write com.apple.Accessibility ReduceMotionEnabled -bool false >/dev/null 2>&1 || true
}

act() {
  trap act_restore EXIT
  local name="${ACTNAME:-}" d item i n k sk c side arg steps rec ms f cmd
  [ -n "${ACT:-}" ] && [ -n "$name" ] || die "act needs ACT='<step>|<step>' and ACTNAME=<name>"
  d="$OUT/act-$name"
  rm -rf "${d:?}"; mkdir -p "$d/pairs" "$d/frames" "$d/pairs-motion"
  THEME="${THEME:-light}"
  xcrun simctl ui "$UDID" appearance "$THEME"
  xcrun simctl ui "$UDID" content_size large
  for side in web native; do
    arg="$side"; [ "$side" = native ] && arg="$ID"
    steps="$OPEN; still"; k=3
    rm -f "$d/sim-$side"
    while IFS= read -r item; do
      [ -n "$item" ] || continue
      case "$item" in
        "sim "*) printf '%s %s\n' "$k" "${item#sim }" >>"$d/sim-$side"; item="wait 0.1" ;;
        "js "*) item="js eval(decodeURIComponent(\"$(python3 -c 'import sys, urllib.parse; print(urllib.parse.quote(sys.argv[1], safe=""))' "${item#js }")\"))" ;;
      esac
      steps="$steps; $item"; k=$((k + 1))
    done <<<"$(printf '%s' "$ACT" | tr '|' '\n')"
    n=$k
    launch "$arg" "$steps"
    rec=""
    i=0
    while [ "$i" -lt "$n" ]; do
      c=0; while [ ! -f "$LOOK/ready-$i" ] && [ "$c" -lt 400 ]; do sleep 0.5; c=$((c + 1)); done
      [ -f "$LOOK/ready-$i" ] || die "step $i never settled ($side)"
      [ ! -f "$LOOK/refused" ] || die "a step was refused ($side): $(cat "$LOOK/refused")"
      if [ "$i" -ge 1 ]; then xcrun simctl io "$UDID" screenshot --type=png "$d/$side-$i.png" >/dev/null 2>&1; fi
      for f in "$LOOK"/dump-$i.json "$LOOK"/ax-$i.json "$LOOK"/axwindow-$i.json "$LOOK"/model-$i.json "$LOOK"/frames-$i.json; do [ -f "$f" ] && cp "$f" "$d/$side-$(basename "$f")"; done
      if [ "${REC:-}" = 1 ] && [ "$i" = 2 ]; then
        xcrun simctl io "$UDID" recordVideo --codec h264 --force "$d/$side.mp4" >/dev/null 2>&1 &
        rec=$!; REC_PID=$rec; sleep 1.5
      fi
      # The host's own steps run once their (empty) app step is ready, before the next is released.
      if [ -f "$d/sim-$side" ]; then
        while read -r sk cmd; do
          if [ "$sk" = "$i" ]; then
            # shellcheck disable=SC2086
            xcrun simctl "${cmd%% *}" "$UDID" ${cmd#* } >/dev/null 2>&1 </dev/null || true
            sleep 1
          fi
        done <"$d/sim-$side"
      fi
      touch "$LOOK/shot-$i"
      i=$((i + 1))
    done
    if [ -n "$rec" ]; then
      sleep "${REC_AFTER:-1}"
      kill -INT "$rec"; wait "$rec" 2>/dev/null || true; REC_PID=""
      swift ios/tests/frames.swift "$d/$side.mp4" "$d/$side-cut" --from 0 --every "${REC_EVERY:-0.1}"
      for f in "$d/$side-cut"/*.png; do mv "$f" "$d/frames/$side-$(basename "$f")"; done
      rmdir "$d/$side-cut"
    fi
    act_restore
  done
  for f in "$d"/web-[0-9]*.png; do
    [ -f "$f" ] || continue
    ms="${f##*/web-}"
    [ -f "$d/native-$ms" ] || continue
    swift ios/tests/diff.swift "$f" "$d/native-$ms" "$d/pair-tmp" >/dev/null 2>&1 || true
    [ -f "$d/pair-tmp/side.png" ] && mv "$d/pair-tmp/side.png" "$d/pairs/$ms"
  done
  for f in "$d"/frames/web-*.png; do
    [ -f "$f" ] || continue
    ms="${f##*/web-}"
    [ -f "$d/frames/native-$ms" ] || continue
    swift ios/tests/diff.swift "$f" "$d/frames/native-$ms" "$d/pair-tmp" >/dev/null 2>&1 || true
    [ -f "$d/pair-tmp/side.png" ] && mv "$d/pair-tmp/side.png" "$d/pairs-motion/$ms"
  done
  rm -rf "${d:?}/pair-tmp"
  echo "fidelity: act $name in $d"
}

"$MODE"
