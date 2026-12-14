// Знаходить Apple ID додатку в App Store Connect за bundle id (ключ API з EXPO_ASC_*) і вписує його в eas.json для eas submit.
import { readFileSync, writeFileSync } from "node:fs";
import { createPrivateKey, sign } from "node:crypto";

const { EXPO_ASC_API_KEY_PATH: path, EXPO_ASC_KEY_ID: kid, EXPO_ASC_ISSUER_ID: iss } = process.env;
const bundle = JSON.parse(readFileSync("app.json", "utf8")).expo.ios.bundleIdentifier;
const b64 = (o) => Buffer.from(typeof o === "string" ? o : JSON.stringify(o)).toString("base64url");
const now = Math.floor(Date.now() / 1000);
const head = `${b64({ alg: "ES256", kid, typ: "JWT" })}.${b64({ iss, iat: now, exp: now + 1100, aud: "appstoreconnect-v1" })}`;
const sig = sign("sha256", Buffer.from(head), { key: createPrivateKey(readFileSync(path, "utf8")), dsaEncoding: "ieee-p1363" }).toString("base64url");
const res = await fetch(`https://api.appstoreconnect.apple.com/v1/apps?filter[bundleId]=${encodeURIComponent(bundle)}`, { headers: { authorization: `Bearer ${head}.${sig}` } });
const data = await res.json();
const id = data?.data?.[0]?.id;
if (!id) {
  console.error(`::error::Додатку ${bundle} ще нема в App Store Connect (Мої програми → + → Нова програма). Відповідь Apple: ${res.status}`);
  process.exit(1);
}
const eas = JSON.parse(readFileSync("eas.json", "utf8"));
Object.assign(eas.submit.production.ios, { ascApiKeyPath: path, ascApiKeyId: kid, ascApiKeyIssuerId: iss, ascAppId: id });
writeFileSync("eas.json", JSON.stringify(eas, null, 2));
console.log(`App Store Connect app id: ${id}`);
