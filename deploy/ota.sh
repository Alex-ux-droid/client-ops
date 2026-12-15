#!/usr/bin/env bash
# Оновлення iPhone-додатку по повітрю (EAS Update) прямо з сервера — без GitHub Actions (15.12: ліміт Actions вичерпано).
# Запускає deploy.sh після оновлення, якщо змінилась папка mobile/, або кнопка в Налаштуваннях → Доступи.
# Працює від користувача clientops, токен — EXPO_TOKEN у .env. Нативна зміна (нова version) → потрібна збірка, тут тільки пише про це.
set -uo pipefail
export HOME=/var/lib/client-ops/ota-home; mkdir -p "$HOME"
APP=/opt/client-ops; W=/var/lib/client-ops/ota; LOG=/var/lib/client-ops/ota.log
exec >>"$LOG" 2>&1
exec 9>/var/lib/client-ops/ota.lock
flock -n 9 || { echo "$(date -Is) уже йде інше оновлення"; exit 0; }
TOKEN=$(grep -m1 '^EXPO_TOKEN=' "$APP/.env" 2>/dev/null | cut -d= -f2-)
if [ -z "$TOKEN" ]; then echo "$(date -Is) ✗ нема EXPO_TOKEN (Налаштування → Доступи)"; exit 0; fi
export EXPO_TOKEN="$TOKEN" EAS_NO_VCS=1 CI=1
MSG=$(cd "$APP" && git log -1 --format=%s -- mobile | cut -c1-200)
echo "$(date -Is) старт: $MSG"
mkdir -p "$W"
find "$W" -mindepth 1 -maxdepth 1 ! -name node_modules -exec rm -rf {} +
tar -C "$APP/mobile" --exclude=node_modules -cf - . | tar -C "$W" -xf -
cd "$W" || exit 1
if ! cmp -s package-lock.json node_modules/.lock-copy 2>/dev/null; then
  npm ci --no-audit --no-fund >/dev/null || { echo "$(date -Is) ✗ npm ci впав"; exit 1; }
  cp package-lock.json node_modules/.lock-copy
fi
npx --yes eas-cli@latest init --non-interactive --force >/dev/null && node scripts/link-project.mjs || { echo "$(date -Is) ✗ eas init впав (токен?)"; exit 1; }
VER=$(node -p "require('./app.json').expo.version")
# Перевірка збірки — лише попередження: eas build:list може писати зайве у вивід і давати хибне «нема» (15.12).
N=$(npx --yes eas-cli@latest build:list --platform ios --status finished --limit 20 --json --non-interactive 2>/dev/null | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const i=s.indexOf("[");try{const a=JSON.parse(s.slice(i));console.log(a.filter(b=>(b.runtimeVersion||b.appVersion)===process.argv[1]).length)}catch{console.log("?")}})' "$VER")
[ "$N" = "0" ] && echo "$(date -Is) ⚠ збірки $VER не видно в списку EAS — оновлення все одно публікую (дійде лише на телефон з $VER)"
if npx --yes eas-cli@latest update --channel production --platform ios --message "$MSG" --non-interactive >/dev/null; then
  echo "$(date -Is) ✓ оновлено $VER: $MSG"
else echo "$(date -Is) ✗ eas update впав"; exit 1; fi
