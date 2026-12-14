#!/usr/bin/env bash
# Fork pre-merge probe: build the upstream target in a scratch worktree, boot a
# second host on a copy of the installed profiles, and report what the target
# tree does to the fork's surfaces before the merge commit exists.
#
# The upgrade decisions are otherwise made on the merged tree, where an
# incompatible plugin shows up as a red row or as a missing tool after the fact.
# This probe answers the same questions on a tree nobody depends on: the loader
# refuses or skips a bundle, a plugin fails to import, a profile stops composing.
#
# Usage: scripts/fork-premerge-probe.sh [<target-ref>] [--serve]
#   <target-ref>  tag, branch, or commit to probe; default upstream/master
#   --serve       keep the probe host running and print the URL and checklist
#                 for the visual pass, instead of stopping it
#
# Environment:
#   FORK_PROBE_DIR        worktree directory (default $TMPDIR/dsh-upstream-probe)
#   FORK_PROBE_HOME       probe DSH_HOME (default $TMPDIR/dsh-upstream-probe-home)
#   FORK_PROBE_PORT       probe host port (default 3091)
#   FORK_PROBE_PROFILE    profile booted for the log check (default web)
#   DSH_HOME              profile source (default ~/.dsh)
#   NODE_BIN_DIR          Node 24 bin directory, as in the merge ritual
#
# Bundles that resolve from the profile's `link:` dependencies must load: a skip
# there is a failure. Bundles that live in this repository are absent from the
# target tree by construction, so their skip is reported as expected and their
# adaptation stays with the post-merge typecheck and profile audit.

set -euo pipefail
cd "$(dirname "$0")/.."
ROOT="$PWD"

TARGET="${1:-${UPSTREAM_REMOTE:-upstream}/${UPSTREAM_BRANCH:-master}}"
case "${1:-}" in --serve) SERVE=1; TARGET="${UPSTREAM_REMOTE:-upstream}/${UPSTREAM_BRANCH:-master}" ;; *) SERVE=0 ;; esac
case "${2:-}" in --serve) SERVE=1 ;; esac

PROBE_DIR="${FORK_PROBE_DIR:-${TMPDIR:-/tmp}/dsh-upstream-probe}"
PROBE_HOME="${FORK_PROBE_HOME:-${TMPDIR:-/tmp}/dsh-upstream-probe-home}"
PROBE_PORT="${FORK_PROBE_PORT:-3091}"
PROBE_PROFILE="${FORK_PROBE_PROFILE:-web}"
DSH_HOME="${DSH_HOME:-$HOME/.dsh}"
NODE_BIN_DIR="${NODE_BIN_DIR:-/home/prog7/.local/share/node-lts/bin}"
PROBE_LOG="$PROBE_HOME/host.log"

[ -x "$NODE_BIN_DIR/node" ] && export PATH="$NODE_BIN_DIR:$PATH"
export NODE_OPTIONS="${NODE_OPTIONS:+$NODE_OPTIONS }--max-old-space-size=8192"

log() { printf '\n== %s ==\n' "$*"; }
die() { printf 'fork-premerge-probe: %s\n' "$*" >&2; exit 1; }

HOST_PIDS=""
cleanup() {
  local pid
  for pid in $HOST_PIDS; do kill "$pid" 2>/dev/null || true; done
}
trap cleanup EXIT

# ------------------------------------------------------------- target tree
log "target $TARGET"
TARGET_SHA="$(git rev-parse "$TARGET^{commit}")" || die "неизвестная цель $TARGET"
TARGET_SUBJECT="$(git log -1 --format=%s "$TARGET_SHA")"
echo "$TARGET_SHA $TARGET_SUBJECT"

if git worktree list --porcelain | grep -Fxq "worktree $PROBE_DIR"; then
  if [ "$(git -C "$PROBE_DIR" rev-parse HEAD 2>/dev/null || true)" = "$TARGET_SHA" ]; then
    echo "переиспользую пробное дерево $PROBE_DIR"
  else
    echo "пробное дерево на другой цели — пересоздаю"
    git worktree remove --force "$PROBE_DIR"
  fi
elif [ -e "$PROBE_DIR" ]; then
  die "$PROBE_DIR существует и не является worktree этого репозитория — убери вручную"
fi
if [ ! -d "$PROBE_DIR" ]; then
  git worktree add --detach "$PROBE_DIR" "$TARGET_SHA"
fi

log "install and build in the probe worktree"
BUILD_MARKER="$PROBE_DIR/.probe-build-target"
if [ -f "$BUILD_MARKER" ] && [ "$(cat "$BUILD_MARKER")" = "$TARGET_SHA" ]; then
  echo "цель уже собрана в этом worktree — сборку пропускаю"
else
  (cd "$PROBE_DIR" && pnpm install --frozen-lockfile --prefer-offline)
  (cd "$PROBE_DIR" && pnpm run build:artifacts)
  printf '%s\n' "$TARGET_SHA" > "$BUILD_MARKER"
fi

# --------------------------------------------------------- profiles to probe
log "copy installed profiles into $PROBE_HOME"
rm -rf "$PROBE_HOME"
mkdir -p "$PROBE_HOME/profiles"
[ -d "$DSH_HOME/profiles" ] || die "нет каталога профилей $DSH_HOME/profiles"
cp -a "$DSH_HOME/profiles/." "$PROBE_HOME/profiles/"

# The profile's `link:` dependencies are relative symlinks that assume the depth
# of $DSH_HOME; a copy at another depth resolves them outside its root. Resolve
# each link against the live profile and point the copy at the absolute target,
# so the probe reproduces the live composition instead of a broken one. A link
# that is already dangling stays dangling, as it is live.
while IFS= read -r link; do
  rel="${link#"$DSH_HOME"/}"
  target="$(readlink -f "$link" 2>/dev/null || true)"
  [ -n "$target" ] && [ -e "$target" ] || continue
  ln -sfn "$target" "$PROBE_HOME/$rel"
done < <(find "$DSH_HOME/profiles" -maxdepth 4 -type l -path "*/node_modules/*" 2>/dev/null || true)

# Every dependency a profile declares is a plugin this fork owns and ships into
# its sessions, whatever the spec form (`link:`, `github:`), so a skip there is
# a failure. Bundles named only in `dsh.profile.bundles` come from the
# installation itself, and this repository's own packages are absent from the
# target tree by construction.
LINKED="$(jq -r '.dependencies // {} | keys[]' "$DSH_HOME"/profiles/*/package.json 2>/dev/null | sort -u || true)"

# ------------------------------------------------------------- probe host
log "boot the probe host on port $PROBE_PORT"
(cd "$PROBE_DIR" && DSH_HOME="$PROBE_HOME" pnpm dsh web --port "$PROBE_PORT" --no-open > "$PROBE_LOG" 2>&1) &
for _ in $(seq 1 90); do
  URL="$(grep -oE "http://127\.0\.0\.1:$PROBE_PORT/\?token=[A-Za-z0-9_-]+" "$PROBE_LOG" | tail -1 || true)"
  [ -n "$URL" ] && break
  sleep 1
done
# pnpm spawns the CLI as a child; stop the process that owns the port, not only
# the launcher, or the probe leaves a host behind on the next run.
HOST_PIDS="$(pgrep -f "bin.ts web --port $PROBE_PORT" | tr '\n' ' ' || true)"
if [ -z "$URL" ]; then
  sed -n '1,40p' "$PROBE_LOG" >&2
  die "хост не поднялся на :$PROBE_PORT — смотри $PROBE_LOG"
fi

# A profile that stops composing shows up as a non-zero dump, before any Session
# exists. The entry diff is informational: rows of this repository's own bundles
# are absent from the target tree by construction.
PROBLEMS=()
log "profile composition"
for manifest in "$PROBE_HOME"/profiles/*/package.json; do
  profile="$(basename "$(dirname "$manifest")")"
  if ! (cd "$PROBE_DIR" && DSH_HOME="$PROBE_HOME" pnpm dsh --profile "$profile" --dump-config > "$PROBE_HOME/$profile.new.txt" 2> "$PROBE_HOME/$profile.new.err"); then
    PROBLEMS+=("профиль $profile не собирается: $(head -2 "$PROBE_HOME/$profile.new.err" | tr '\n' ' ')")
    continue
  fi
  if ! (DSH_HOME="$DSH_HOME" pnpm dsh --profile "$profile" --dump-config > "$PROBE_HOME/$profile.old.txt" 2>/dev/null); then
    echo "$profile: в текущем дереве не собирается — сравнение пропущено"
    continue
  fi
  grep -oE '^\s*- id: .*' "$PROBE_HOME/$profile.old.txt" | sed 's/^\s*- id: //' | sort -u > "$PROBE_HOME/$profile.old.ids"
  grep -oE '^\s*- id: .*' "$PROBE_HOME/$profile.new.txt" | sed 's/^\s*- id: //' | sort -u > "$PROBE_HOME/$profile.new.ids"
  lost="$(comm -23 "$PROBE_HOME/$profile.old.ids" "$PROBE_HOME/$profile.new.ids" | wc -l)"
  added="$(comm -13 "$PROBE_HOME/$profile.old.ids" "$PROBE_HOME/$profile.new.ids" | wc -l)"
  echo "$profile: записей было $(wc -l < "$PROBE_HOME/$profile.old.ids"), стало $(wc -l < "$PROBE_HOME/$profile.new.ids") (-$lost/+$added)"
  comm -23 "$PROBE_HOME/$profile.old.ids" "$PROBE_HOME/$profile.new.ids" | sed 's/^/    - /' | head -20
done

# ------------------------------------------------------------------ checks
# The host log and every dump-config stderr carry loader diagnostics. A skipped
# linked bundle, a version refusal, an import failure, and a patch target that
# exists in neither composition are failures. A skipped bundle or missing patch
# row this repository owns is absent from the target by construction and stays
# expected, as the composition diff above shows.
log "checks"
classify_line() {
  local line="$1" bundle id profile old_ids
  case "$line" in
    *"skipping profile bundle"*)
      bundle="$(printf '%s' "$line" | sed -nE 's/.*skipping profile bundle "([^"]+)".*/\1/p')"
      if printf '%s\n' "$LINKED" | grep -Fxq "$bundle"; then
        PROBLEMS+=("внешний плагин не грузится: $line")
      else
        echo "ожидаемо (пакет нашего дерева, в цели его нет): $bundle"
      fi
      ;;
    *"is incompatible with dsh"*)
      PROBLEMS+=("несовместимая версия: $line")
      ;;
    *"failed to import"*)
      PROBLEMS+=("плагин не импортируется: $line")
      ;;
    *'patch: entry '*"not found"*)
      id="$(printf '%s' "$line" | sed -nE 's/.*patch: entry "([^"]+)" not found.*/\1/p')"
      profile="$(printf '%s' "$line" | sed -nE 's|.*/profiles/([^/]+)/cordis\.patch\.yml.*|\1|p')"
      old_ids="$PROBE_HOME/$profile.old.ids"
      if [ -n "$id" ] && [ -n "$profile" ] && [ -f "$old_ids" ] && grep -Fxq -- "$id" "$old_ids"; then
        echo "ожидаемо (строка патча нашего дерева, в цели её нет): $id"
      else
        PROBLEMS+=("битый патч профиля: $line")
      fi
      ;;
  esac
}
DIAGNOSTICS="$PROBE_HOME/diagnostics.txt"
grep -E 'skipping profile bundle|is incompatible with dsh|failed to import|patch: entry .* not found' "$PROBE_LOG" > "$DIAGNOSTICS" || true
for err in "$PROBE_HOME"/*.new.err; do
  [ -f "$err" ] || continue
  grep -E 'skipping profile bundle|is incompatible with dsh|failed to import|patch: entry .* not found' "$err" >> "$DIAGNOSTICS" || true
done
while IFS= read -r line; do classify_line "$line"; done < <(sort -u "$DIAGNOSTICS")

# ------------------------------------------------------------------ verdict
log "итог"
if [ "${#PROBLEMS[@]}" -gt 0 ]; then
  printf '%s\n' "${PROBLEMS[@]}" | sed 's/^/  /' >&2
  die "проба нашла ${#PROBLEMS[@]} поломок на цели $TARGET — адаптируй поверхности до мержа"
fi
echo "проблем нет: внешние плагины грузятся, профили собираются"

cat <<CHECKLIST

Ручная часть пробы (визуальный вердикт; отказ от неё решением оператора и перенос вердикта на живую пробу после мержа называются в отчёте):
  ${URL:-<URL в $PROBE_LOG>}

  Проверить в этом инстансе, при включённой теме:
    - композер нового сеанса: ширина, кнопка отправки, выбор модели;
    - шапка сеанса и тоггл панели сеанса;
    - Plugins: ни одной красной строки у внешних плагинов;
    - Settings → General и страница, которую рисует форк-плагин (например «Раскладки Онтошип»);
    - консоль браузера: ни одной ошибки от форк-плагинов.

  Отчёт мержа называет экран, который не открывался, либо отказ от визуальной
  части, его причину и живую пробу, несущую вердикт.
CHECKLIST

if [ "$SERVE" = "1" ]; then
  log "хост оставлен запущенным; остановить: kill $HOST_PIDS"
  trap - EXIT
else
  cleanup
  echo "хост остановлен; дерево пробы оставлено в $PROBE_DIR для повторного прогона"
fi
