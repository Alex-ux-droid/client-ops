// Після `eas init` у app.json є projectId — вписуємо адресу оновлень по повітрю (EAS Update).
import { readFileSync, writeFileSync } from "node:fs";
const app = JSON.parse(readFileSync("app.json", "utf8"));
const id = app.expo.extra?.eas?.projectId;
if (!id) { console.error("::error::Нема projectId після eas init"); process.exit(1); }
app.expo.updates = { ...(app.expo.updates ?? {}), url: `https://u.expo.dev/${id}` };
// Віджет (@bacons/apple-targets) підписується тією ж командою Apple — їй потрібен Team ID.
if (process.env.EXPO_APPLE_TEAM_ID) app.expo.ios.appleTeamId = process.env.EXPO_APPLE_TEAM_ID;
writeFileSync("app.json", JSON.stringify(app, null, 2));
console.log(`EAS project: ${id}`);
