# UI-RULES: візуальні й технічні баги iOS-апки на Expo / React Native

Зібрано з досвіду попередньої апки (Expo SDK 58, expo-router, NativeTabs, Reanimated 4, react-native-gesture-handler, нова архітектура). Кожен пункт уже раз «вистрілив» у TestFlight або на скріні власника. Формат: **Симптом → Причина → Правило → Код / тест**.

Як користуватись у новій апці:
1. Зроби з самого початку базові компоненти з розділу 0 (`Screen`, `SheetOverlay`, `KeyboardBox`, `TapToDismiss`, `Enter`, `nav`, `picker`, `once`, `overlays`). Екрани використовують лише їх.
2. Перенеси статичні тести з розділу 3 (`freeze.test.ts`, `ui.test.ts`, `qa.test.ts`, `overlay.test.ts`) у `tests/` і запускай `npm test` перед кожним злиттям.
3. Кожна нова скарга власника = новий рядок у реєстрі (розділ 4) + правило в тесті, яке ловить її по ВСІЙ апці.

---

## 0. Каркас, який треба мати з першого дня

| Файл | Навіщо |
|---|---|
| `lib/nav.ts` | Усі переходи вперед (ворота 600 мс від подвійного тапу) |
| `lib/once.ts` | `makeTapGate`, `singleFlight`, `makePressGuard`, `makeRepeatGuard` |
| `lib/picker.ts` | Камера/галерея лише тут, обгорнуті `singleFlight` |
| `lib/overlays.ts` | Лічильник відкритих шторок (ховати підкладку статус-бару) |
| `lib/sheetGuard.ts` | Вимикати свайп-закриття модалки з незбереженим / з накладкою поверх |
| `lib/afterOpen.ts` | Дія після того, як шторка доїхала (камера тощо) |
| `ui/Screen` | ScrollView + KeyboardBox + useFitScroll + footer з `insets.bottom` |
| `ui/SheetOverlay.tsx` | Єдина шторка-накладка (замість RN `Modal`) |
| `ui/KeyboardBox.tsx` | `KeyboardBox`, `TapToDismiss`, `useRevealFocused` |
| `ui/Enter.tsx` | Поява без layout-анімацій Reanimated |
| `ui/base.tsx` | `Segmented`, `Choices`, `Pills`, `ListRows`, `Btn` — єдині способи виборів і кнопок |

---

## 1. Візуальні баги

### 1.1 Тінь «вискакує» / затемнення шторки з'являється різко або не на весь екран
- **Симптом:** відкриваєш шторку — тінь вмикається миттєво, шторка ривком; зверху лишається біла смуга під годинником.
- **Причина:** (а) тінь і шторка анімувались окремо або тінь не анімувалась; (б) підкладка під статус-бар (`position:absolute, top:0, height: insets.top`) лежить у layout вкладок ПОНАД екраном, тож затемнення її не накриває.
- **Правило:** одна шторка на всю апку — `SheetOverlay`: тінь на ВЕСЬ екран плавно 0 → 40 % (260 мс), шторка пружиною знизу без overshoot; закриття — те саме навпаки, потім `onClose`. Поки відкрита хоч одна шторка — підкладка під статус-бар ховається (`useAnyOverlay()`).
- **Код:**
```tsx
const OPEN = { damping: 28, stiffness: 260, mass: 1, overshootClamping: true } as const;
const SHUT = { duration: 220, easing: Easing.in(Easing.cubic) };
// mount:
y.value = withSpring(0, OPEN);
fade.value = withTiming(1, { duration: 260, easing: Easing.out(Easing.quad) });
// close:
fade.value = withTiming(0, SHUT);
y.value = withTiming(H, SHUT, () => { runOnJS(finish)(); }); // finish = setTimeout(onClose, 60) — див. 2.1
// тінь:
<Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.4)' }, shadeStyle]}>
  <Pressable style={StyleSheet.absoluteFill} onPress={close} />
</Animated.View>
// у SheetOverlay:
useCountOverlay();      // лічильник відкритих
// у підкладці під статус-бар:
const anyOverlay = useAnyOverlay(); if (anyOverlay) return null;
```
- **Тест:** `overlay.test.ts` — `SheetOverlay` містить `useCountOverlay()`; кожен файл з `position: 'absolute', top: 0 … height: insets.top` містить `useAnyOverlay()`.
- Свайп униз: шторка за пальцем, тінь блідне `1 - d/400`; закрити, якщо `translationY > 120 || velocityY > 900`, інакше пружиною назад. `Gesture.Pan().activeOffsetY(14).failOffsetY(-10).failOffsetX([-14,14])`.

### 1.2 Розмита тінь під кожною літерою тексту
- **Симптом:** «надписи з тінями», бруд навколо тексту в кнопках-перемикачах.
- **Причина:** `shadow*` на View БЕЗ `backgroundColor` — iOS малює тінь від кожного дочірнього шару, тобто від літер. Плюс `textShadow`.
- **Правило:** `textShadow*` заборонено. Тінь — лише на стилі, де завжди є `backgroundColor` у тому ж стилі. Перемикачі «А | Б» — лише `Segmented`.
- **Тест (freeze.test.ts):** AST-обхід `StyleSheet.create`: ключ `shadowOpacity` без `backgroundColor` → червоне (винятки — білим списком `файл#стиль`, де фон гарантовано ставиться).

### 1.3 Кнопки криві: різна ширина, переноси, опис з маленької
- **Симптом:** «пігулки» переносяться рвано (3+1), сусідні кнопки різного розміру шрифту, вибрана вкладка ширша за невибрану й стрічка «стрибає».
- **Причина:** `Chip` у `Row` з `flexWrap`; `adjustsFontSizeToFit` (iOS дає різний кегль у сусідніх кнопках); жирніший шрифт вибраного елемента у вільній ширині міняє ширину.
- **Правило (як рідний iOS):**
  - 2–5 коротких варіантів → `Segmented` (рівна ширина, `flex:1, minWidth:0`, `numberOfLines={1}`);
  - варіанти з поясненням → `Choices` (іконка, заголовок, ОДИН рядок опису з великої, ≤ 28 знаків);
  - багато / мультивибір → `Pills` (сітка рівних плиток, колонки рахує `pillCols`, рівні ряди 2×2 / 3×2, порожні клітинки доповнюють останній ряд);
  - довгі динамічні → `ListRows`.
  - `Chip` лише в горизонтальній стрічці-фільтрі. Заголовок кнопки — один рядок БЕЗ `adjustsFontSizeToFit`. Без емодзі в кнопках — SF Symbol через проп `icon`. Вибраний елемент у вільній ширині (стрічка вкладок) — той самий `fontWeight`, міняється лише фон.
- **Код:**
```ts
export function pillCols(labels: readonly string[]): number {
  const n = labels.length;
  const L = Math.max(0, ...labels.map((x) => x.length));
  const fit = L <= 6 ? 4 : L <= 10 ? 3 : L <= 17 ? 2 : 1;
  if (n <= fit) return n || 1;
  if (fit >= 3 && n === 4) return fit === 4 ? 4 : 2; // 2×2, не 3+1
  return fit;
}
```
- **Тест (ui.test.ts):** `<Chip` всередині `<Row wrap>` / `flexWrap:'wrap'` → червоне; `sub="…"` з маленької або > 28 → червоне; `<Segmented items>` > 5 → червоне; `pillCols` на прикладах.

### 1.4 Dock / плаваючі кнопки висять не там над панеллю вкладок
- **Симптом:** круглі кнопки «висять» на 70 pt вище панелі вкладок.
- **Причина:** додавали висоту панелі (`insets.bottom + 60`), а низ екрана вкладки з `NativeTabs` уже = верх панелі.
- **Правило:** у вкладці з NativeTabs плаваючий dock — `bottom: insets.bottom + 12`. Перевіряти на справжньому iPhone (веб-прев'ю тут бреше). Шторка, відкрита з вкладки, — `paddingBottom: Math.max(insets.bottom, 16) + 64`, щоб низ не ховався під панель. Футер екрана — `paddingBottom: Math.max(insets.bottom, 12)`. Тост/пілюля над вкладками — `bottom: insets.bottom + 72`.
```tsx
<View pointerEvents="box-none" style={{ position: 'absolute', right: 16, bottom: insets.bottom + 12, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
```

### 1.5 Статус-бар: годинник і батарея білі на білому
- **Причина:** у збірці Expo `UIViewControllerBasedStatusBarAppearance=YES`, тому `<StatusBar>` з `expo-status-bar` iOS ігнорує.
- **Правило:** колір — лише `statusBarStyle` у `screenOptions` кореневого `Stack` (і в опціях окремих екранів). Для темних накладок на весь екран — лічильник `useCountDark()` → `statusBarStyle: darkTop ? 'light' : 'dark'`. `expo-status-bar` не імпортувати.
- **Тест (overlay.test.ts):** жоден файл не містить `from 'expo-status-bar'`; корінь містить `statusBarStyle: darkTop ? 'light' : 'dark'`.

### 1.6 Стрибки: вкладки розділів «стрибають», список смикається
- **Симптом:** сторінка з довгим меню стрибає вліво-вправо, довго відкривається, гортання до розділу промахується.
- **Причина:** ScrollView малював усі 250 рядків з фото; висоти міряли через `onLayout` (промахи); вкладки розділів перемальовувались разом зі списком; вибрана вкладка мала інший шрифт → інша ширина.
- **Правило:** довгий список — `SectionList` з **фіксованою висотою** рядка (`ROW`) і заголовка (`SEC`); старт розділу рахуємо самі; вкладки — окремий компонент зі своїм стором (`useSyncExternalStore`), список не перемальовується; після тапу по вкладці 700 мс «замок», щоб onScroll не перемкнув назад; `paddingBottom` ≈ пів екрана, щоб останній розділ доїхав угору.
```tsx
const starts = useMemo(() => { let y = headH; return sections.map((s) => { const a = y; y += SEC + s.data.length * ROW; return a; }); }, [sections, headH]);
const jump = (i: number) => { lock.current = Date.now() + 700; active.set(i);
  list.current?.getScrollResponder()?.scrollTo({ y: Math.max(0, starts[i] - BAR - insets.top + 1), animated: true }); };
<SectionList stickySectionHeadersEnabled={false} scrollEventThrottle={48} initialNumToRender={10}
  maxToRenderPerBatch={12} windowSize={9} removeClippedSubviews contentInsetAdjustmentBehavior="never" … />
```
- Довга сторінка з гортанням угору — `presentation: 'fullScreenModal', gestureEnabled: false` + свій ✕ (інакше гортання вгору «викидає» з модалки).

### 1.7 Шторка не гортається до кінця / низ обрізаний на малому iPhone
- **Причина:** `maxHeight: 680` голим числом; вміст поза ScrollView виштовхував кнопки за край.
- **Правило:** кожна шторка має `ScrollView` (усе між шапкою й кнопкою «Готово») і висоту від екрана: `'86%'` або `Math.min(760, screenH - insets.top - 24)`.
- **Тест (qa.test.ts):** файл з `<SheetOverlay` без `<ScrollView|FlatList|SectionList` → червоне; `maxHeight: <число>` у стилі шторки → червоне.
- Екран, де вміст влазить, не має гортатись і пружинити: `useFitScroll()` (`scrollEnabled: content > box`, `alwaysBounceVertical:false`; при відкритій клавіатурі гортати завжди).

### 1.8 Пусті місця й текст за краєм екрана
- **Правило:** щоденний обхід екранів у веб-прев'ю (розділ 5): дубль кнопки з тим самим текстом, проміжок > 160 px між блоками у першому екрані, текст за межами ширини 393 → звіт + скрін. Кнопки в шапках вкладок не додавати без прохання (одна вилізла за край).
- Порожній стан — не пустота, а корисний вміст (часті елементи плитками), без пояснювальних підзаголовків.

### 1.9 Тексти-інструкції в інтерфейсі
- **Симптом:** «Тапни продукт, щоб…», «Збереться тут…», «Натисни, щоб додати».
- **Правило:** в UI не пояснювати, як працює кнопка (це робить маркетинг / відео). `Alert`, `accessibilityHint`, `placeholder`, `testID` — можна.
- **Тест (qa.test.ts):** AST по JSX-текстах і рядках у JSX:
```ts
const HOWTO = /^(натисни|натисніть|тапни|тапніть|тисни|свайпни|проведи пальцем|утримуй|затисни|щоб [^,]{2,30}, (натисни|тапни))/i;
const HOWTO_ANY = /(з[ʼ'’]?явиться|збереться|збережеться|буде) тут\b|(^|[^а-яіїєґ])(тапни|натисни|натисніть|тисни|свайпни)([^а-яіїєґ]|$)/i;
```
- Системні `Alert.prompt` у потоці дії власник сприймає як «чуже айфонівське» — питання робити своїм UI.

### 1.10 Фото не оновлюється в іншому місці / старе після заміни
- **Причина:** (а) об'єкт товару кешувався назавжди (Proxy-кеш), нове фото писалось лише в одне місце; (б) кожен екран малював `<Image source={{uri: x.img}}>` сам; (в) повний `file://` шлях до Documents старіє після оновлення апки (iOS міняє шлях контейнера).
- **Правило:** одна функція оновлення фото (`setPhoto(id,url)`) оновлює базу, кеш у пам'яті і всі похідні рядки, і будить підписників версії; фото сутності малює ЛИШЕ один компонент (`EntityIcon`), він же знає zoom і «Не те фото». Локальні фото зберігати як ім'я файлу, показувати через `localUri(name)` (перебудовує шлях; нема файлу → `undefined`). Фото слати 1080 px (400 — мутні).
- **Тест (qa.test.ts):** `<Image … source={{ uri: … .img` поза `EntityIcon`/`PhotoZoom` → червоне.

### 1.11 PhotoZoom (велике фото)
- **Правило:** як «Фото» в iPhone: світле тло теми (не чорне), фото в картці з заокругленням, ✕ і назва вгорі, панель дій знизу з `insets.bottom + 10`; закриття — ✕, тап по тлу, свайп униз; щипок / подвійний тап — приблизити. Хост `PhotoZoomHost` стоїть і в `Screen`, і в `SheetOverlay` (щоб фото було поверх шторки) і показує лише коли екран у фокусі (`useIsFocused`).
- **Критично:** раз відкрите фото НЕ знімати з дерева — лише ховати (див. 2.1):
```tsx
return req ? <PhotoZoom shown={shown} onClose={() => setShown(false)} … /> : null;
// усередині: pointerEvents={shown ? 'auto' : 'none'}, opacity анімується
```
- **Тест (overlay.test.ts):** у `PhotoZoom.tsx` нема `setReq(null)`, є `pointerEvents={shown ? 'auto' : 'none'}`.

---

## 2. Технічні баги (падіння, зависання)

### 2.1 SIGSEGV у Reanimated (`LayoutAnimationsProxy::updateLightNodeProps`)
- **Симптом:** апку викидає з TestFlight (нативне падіння, JS-обробник не ловить).
- **Причина:** layout-анімації Reanimated 4 (`entering` / `exiting` / `layout`) на новій архітектурі + зняття дерева в тому ж кадрі, де закінчилась анімація стилю.
- **Правило:** `entering/exiting/layout` не використовувати взагалі. Поява — компонент `Enter` (анімація стилю на mount), зникнення миттєве. Анімовану накладку знімати через `setTimeout(…, 60)` після кінця анімації, а часто відкривану (фото) не знімати зовсім — ховати.
```tsx
export function Enter({ from = 'fade', delay = 0, duration = 250, children, style }) {
  const p = useSharedValue(0);
  useEffect(() => { const go = withTiming(1, { duration, easing: Easing.out(Easing.cubic) }); p.value = delay ? withDelay(delay, go) : go; }, []);
  const a = useAnimatedStyle(() => {
    const v = p.value, o = Math.min(1, Math.max(0, v));
    if (from === 'down') return { opacity: o, transform: [{ translateY: (1 - v) * 18 }] };
    if (from === 'zoom') return { opacity: o, transform: [{ scale: 0.6 + 0.4 * v }] };
    return { opacity: o };
  });
  return <Animated.View style={[style, a]}>{children}</Animated.View>;
}
```
- **Тест (freeze.test.ts):** у `.tsx` немає `/\b(entering|exiting)=\{|\blayout=\{\s*(Linear|Fading|Curved|Jumping|Sequenced|Entry|Layout)/`.
- Колбек кінця анімації не залежить від `finished`: `withTiming(0, cfg, () => runOnJS(done)())`, а НЕ `(ok) => { if (ok) … }` — перервана анімація інакше лишає невидимий шар, що глушить дотики. Тест ловить `if (ok)` + `runOnJS` у колбеку `withTiming|withSpring|withDecay`.

### 2.2 Зависання від навігації та подвійних тапів
- **Симптом:** два швидкі тапи відкривають екран двічі; модалка поверх модалки, що ще виїжджає, підвішує iOS.
- **Правило:** переходи вперед лише `nav.push / nav.navigate`; `router.push` заборонено. Кнопки (`Btn/Card/IconBtn`) самі гасять подвійний тап; якщо `onPress` повертає Promise — кнопка зайнята до кінця.
```ts
const gate = makeTapGate(600);
export const nav = {
  push: ((...a) => { if (gate()) router.push(...a); }) as typeof router.push,
  navigate: ((...a) => { if (gate()) router.navigate(...a); }) as typeof router.navigate,
};
export function makePressGuard(ms = 450, now = Date.now) {
  const gate = makeTapGate(ms, now); let busy = false;
  return (fn: () => unknown) => {
    if (busy || !gate()) return;
    const r = fn();
    if (r && typeof (r as any).then === 'function') { busy = true; (r as Promise<unknown>).then(() => { busy = false; }, () => { busy = false; }); }
  };
}
```
- **Тест:** AST — `router.push|navigate` / `useRouter().push` поза `lib/nav.ts` → червоне; юніт-тести `makeTapGate`, `makePressGuard`.

### 2.3 RN `Modal` — заборонений
- **Причина:** `Modal` — окреме вікно iOS поверх нативної шторки (`presentation:'modal'`); ✕ і весь екран зависали, апка падала.
- **Правило:** накладка — `SheetOverlay` як `absoluteFill` у самому екрані, рендер після `</Screen>`. Екран-шторка з накладками — `headerShown:false` (задати в `_layout`, не в самому екрані) і своя шапка з ✕, бо нативну шапку затемнити не можна.
- **Тест:** імпорт `Modal` з `react-native` → червоне.

### 2.4 Камера / галерея
- **Правило:** лише через `lib/picker` (обгортка `singleFlight`: друге вікно поверх першого, що відкривається, підвішує iOS). Камеру НЕ відкривати на mount шторки, що виїжджає (камера блимає й закривається, проміс не повертається, кнопка мертва, ✕ кладе апку) — лише `useAfterOpen` (подія `transitionEnd` + 250 мс, запасний таймер 1,2 с). Галерея: `allowsEditing` не вмикати (старий повільний пікер).
```ts
export function singleFlight<A extends unknown[], R, I>(fn: (...a: A) => Promise<R>, idle: I) {
  let busy = false;
  return async (...a: A) => { if (busy) return idle; busy = true; try { return await fn(...a); } finally { busy = false; } };
}
```
- **Тест:** `ImagePicker.launch(Camera|ImageLibrary)Async` поза `lib/picker.ts` → червоне.

### 2.5 Списки й лінійки, що «зависають після відпускання»
- `contentOffset` у ScrollView лише сталий (`useRef(x).current` або число) — змінний тягне список під пальцем.
- `scrollTo` лише під умовою (інакше `onScroll → scrollTo → onScroll` без кінця). Лінійці з `snapToInterval` НЕ робити `scrollTo` після відпускання — б'ється з snap.
- `snapToInterval + onScroll` → вміст (риски) у `useMemo`; число показувати з локального стану, `onChange` наверх — у `startTransition`.
- `useEffect` не ставить безумовно стан, від якого залежить; кожен `setInterval` має `clearInterval`; responder з `onResponderTerminationRequest={() => false}` має `Grant` і `Move`.
- **Тест:** кожне — елемент `CHECKS` у `freeze.test.ts` з `bad`/`good` прикладом (див. розділ 3).

### 2.6 Фризи від важкої роботи в рендері
- **Причини, які траплялись:** один спільний лічильник версії в сторі — будь-який перемикач налаштувань перечитував SQL усіх вкладок (NativeTabs тримають їх змонтованими); підбір по 1200 записах на кожен рендер; пошук по базі в подвійному циклі без кешу (хвилини на Hermes).
- **Правило:** окремі версії «дані» і «налаштування»; `useSettings` = `useSyncExternalStore` з тим самим об'єктом, поки JSON не змінився; важке — `useMemo` + кеш (WeakMap / Map); перемикачі — оптимістично (локальний стан одразу, запис через `requestAnimationFrame` + `setTimeout`). Заміряти функції рендера в Node на справжніх даних: Hermes на телефоні у 10–20 разів повільніший.
- **Тест:** заміри важких функцій на реальних фікстурах з межею (`assert.ok(ms < 1500)`).

### 2.7 Клавіатура
- **Симптом:** клавіатура закриває поле в шторках; кнопка «Далі» піднімається із запізненням; тап по полю «кудись перекидає».
- **Причина:** `KeyboardAvoidingView` рахує від свого `onLayout` (відносно батька) — у шторках недоїдає; висота з JS-події + `LayoutAnimation` запізнюється на кадри; `automaticallyAdjustKeyboardInsets` у шторках смикає список.
- **Правило:** `KeyboardBox` на `useAnimatedKeyboard` (UI-потік, кадр у кадр); `useRevealFocused` сам прокручує поле над клавіатуру (`measureLayout` відносно вмісту, відступ 24); `automaticallyAdjustKeyboardInsets:false`; `keyboardShouldPersistTaps="handled"`, `keyboardDismissMode="interactive"`.
```tsx
const kb = useAnimatedKeyboard();
const lift = useAnimatedStyle(() => ({ paddingBottom: Math.max(0, kb.height.value - (kb.height.value > 0 ? inset.value : 0)) }));
return <View style={[{ flex: 1 }, style]}><Animated.View style={[{ flex: 1 }, lift]}>{children}</Animated.View></View>;
```
- **Перший дотик ховає клавіатуру** (як в iOS-апках) — `TapToDismiss` обгортає весь застосунок. Глушити дотик ЛИШЕ коли є поле у фокусі (інакше застряглий `Keyboard.isVisible()` з'їдав усі тапи — «апка зависла»):
```tsx
const capture = (e) => {
  const focused = TextInput.State.currentlyFocusedInput();
  if (!focused || !Keyboard.isVisible() || !Keyboard.metrics()) return false;
  const tag = findNodeHandle(focused);
  if (tag != null && e.nativeEvent.target === tag) return false; // тап у саме поле
  Keyboard.dismiss(); return true;
};
<View style={{ flex: 1 }} onStartShouldSetResponderCapture={capture}>{children}</View>
```

### 2.8 Шторки закриваються випадково
- **Симптом:** форма з введеним закривається свайпом; закриваєш накладку поверх модалки — закривається все.
- **Правило:** `useSheetGuard(dirty)` → `navigation.setOptions({ gestureEnabled: !dirty })`; `useOverlayLock()` у `SheetOverlay` — поки накладка відкрита, модалка під нею не свайпається. Закрити можна ✕.
- **Тест:** кожна форма зі списку містить `useSheetGuard(`.

### 2.9 Свайпи між вкладками екрана
- **Правило:** свайп — лише жест-підказка поверх тих самих кнопок-перемикачів, без pager-анімації сторінки (pager зависав). `Gesture.Pan().activeOffsetX([-32,32]).failOffsetY([-14,14])`; поріг 60 pt або 600 pt/с; горизонтальні стрічки в такому екрані — `ScrollView` з `react-native-gesture-handler` (бере жест раніше); свайп рядків — `ReanimatedSwipeable`. `GestureHandlerRootView` у корені.
```ts
export function swipeTarget<K>(keys: readonly K[], value: K, dx: number, vx: number) {
  const i = keys.indexOf(value); if (i < 0) return undefined;
  const dir = dx < -60 || vx < -600 ? 1 : dx > 60 || vx > 600 ? -1 : 0;
  const j = i + dir; return dir && j >= 0 && j < keys.length ? keys[j] : undefined;
}
```

### 2.10 Повтори дій
- Та сама дія з тими самими даними вдруге за 10 с — ігнор (`makeRepeatGuard(10000)` за ключем у функціях запису). Тест: функції запису містять guard.

### 2.11 Дрібниці, що вже кусали
- Нативний модуль, якого нема в бінарнику (новий пакет) → імпорт через `requireOptionalNativeModule`, кнопку ховати; інакше OTA падає на старій збірці.
- Пошукове поле: свій ✕ (порожнє → мікрофон), `clearButtonMode` не ставити — два хрестики.
- Світла тема примусово (`Appearance.setColorScheme('light')`), якщо дизайн лише світлий — інакше нативні вкладки/клавіатура темні.
- Тема лише через `useTheme()`, кольори не хардкодити в екранах.
- `testID` на ключових кнопках (для e2e) не видаляти.

---

## 3. Як влаштовані статичні тести (переносити як шаблон)

Принцип: **кожна перевірка спершу ловить навмисно поганий приклад, потім вимагає 0 знахідок по всій апці.** Інакше тест може тихо нічого не перевіряти. Запуск — `node --test` через tsx (`npm test`), у сесії, не в CI.

```ts
import ts from 'typescript';
type F = { path: string; text: string; sf: ts.SourceFile };
const parse = (path: string, text: string): F => ({ path, text,
  sf: ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, path.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS) });
// APP = усі .ts/.tsx з src/
function visit(n: ts.Node, fn: (n: ts.Node) => void) { fn(n); n.forEachChild((c) => visit(c, fn)); }

const CHECKS = [
  { name: 'немає RN <Modal>',
    bad: `import { Modal, View } from 'react-native';`,
    run: (fs: F[]) => { const out: string[] = []; for (const f of fs) visit(f.sf, (n) => {
      if (ts.isImportDeclaration(n) && (n.moduleSpecifier as ts.StringLiteral).text === 'react-native'
        && n.importClause?.namedBindings && ts.isNamedImports(n.importClause.namedBindings)
        && n.importClause.namedBindings.elements.some((e) => e.name.text === 'Modal')) out.push(f.path);
    }); return out; } },
  // … router.push, ImagePicker.launch*, contentOffset, scrollTo без умови, if(finished), useEffect-цикл, setInterval,
  //   responder, snapToInterval+onScroll — кожне окремим елементом з bad/good
];
for (const c of CHECKS) {
  test(`ловить поганий приклад: ${c.name}`, () => assert.notDeepEqual(c.run([parse('x.tsx', c.bad)]), []));
  test(`вся апка: ${c.name}`, () => assert.deepEqual(c.run(APP), []));
}
```

Набір файлів:
- `freeze.test.ts` — зависання й падіння (2.1–2.6, 2.8, тіні 1.2).
- `ui.test.ts` — кнопки-вибори (1.3).
- `overlay.test.ts` — шторки, статус-бар, PhotoZoom (1.1, 1.5, 1.11).
- `qa.test.ts` — реєстр скарг: інструкції в UI, шторки гортаються, фото лише через один компонент, повтори (1.7, 1.9, 1.10, 2.10).

---

## 4. Правила роботи

1. **Реєстр скарг → автотест.** Повторна скарга = провал. Кожна скарга → знайти її клас у `docs/qa-rules.md` (таблиця: клас, приклади, як ловимо, де) або додати новий → правило в тест (bad/good + скан усієї апки) → полагодити ВСІ місця, що знайшов тест, а не одне.
2. **Кожна зміна — на всіх схожих екранах.** Полагодив шторку — перевір усі шторки.
3. **Скрін перед злиттям.** Будь-яка зміна UI → скрін «було / стало» і перевірка очима (рівна ширина, переноси, тіні, пусті місця, за краєм). Власник не має виправляти дизайн сам. Плаваючі елементи над вкладками перевіряти на справжньому iPhone.
4. **Перед злиттям:** `git fetch` → rebase на свіжий `main` → `npm ci && npm test && npm run typecheck && npx expo export --platform ios` (два паралельні PR, кожен зелений окремо, разом зламали main).
   Типи маршрутів expo-router генеруються лише після `expo start`: `(CI=1 EXPO_OFFLINE=1 timeout 60 npx expo start --port 8099 >/dev/null 2>&1; true)` перед typecheck.
5. **Не палити хвилини GitHub Actions.** Тести й прев'ю — локально в сесії. macOS-раннери (Maestro e2e, x10 хвилин) — ніколи автоматично, лише вручну перед релізом. Без перевірок на кожен PR; workflow не запускається на зміни тестів / `.md`. Регулярні фонові задачі — cron на сервері (Cloudflare), не в Actions.
6. **OTA і нативні зміни.** Push у `main` → якщо для поточної `version` уже є збірка — OTA (`eas update`), інакше збірка → TestFlight. Нативна зміна (новий нативний пакет, плагін, іконка, права, App Group) = підняти `version`, інакше OTA зламає старий бінарник. Фікс на стару версію, коли main уже на новій без збірки: гілка `hotfix-<версія>` від останнього коміту тієї версії + cherry-pick + ручний запуск workflow.
   Пастки: CocoaPods trunk заморожений — перед новим нативним пакетом перевірити под на cdn.cocoapods.org; eas-cli 28+ при `CI=true` не інтерактивний (перший сертифікат Apple — через expect-скрипт з `CI=false`); EAS питає про Push Notifications у вічному циклі → `cli.promptToConfigurePushNotifications: false` в eas.json.
7. **Падіння:** JS-помилки ловити `ErrorUtils` → зберегти з маршрутом → надіслати на наступному запуску. Нативні (SIGSEGV) туди не потрапляють — читати звіти TestFlight через ASC API.
8. **Швидкість вимірювати:** тап → кадр, відкриття екрана від тапу, завислий JS > 200 мс, старт — у свій журнал, щоденний топ гальм.
9. **Не додавати від себе кнопок у шапки вкладок і текстів-пояснень.** Простота: 1 тап, м'язова пам'ять.

---

## 5. Веб-прев'ю для скрінів (без телефона і без Mac)

Хмарна сесія не має симулятора iOS, тому скріни знімаємо з веб-збірки (react-native-web) Playwright'ом. Нічого з цього не комітити.

1. `npm ci && npm i --no-save react-native-web@~0.21.4 @expo/metro-runtime@~58.0.19 sql.js@1` (усі разом, інакше npm прибирає попередні).
2. `metro.config.js` з `resolveRequest`: `expo-sqlite` → шим на `sql.js` (база в `localStorage`). Обидва файли — у `.git/info/exclude`.
3. Латки в `node_modules`: `requireNativeModule.web` → повертати Proxy-noop замість throw; `requireNativeViewManager` → `View`; `TextInputState.currentlyFocusedInput(){ return null }`.
4. `EXPO_OFFLINE=1 nohup npx expo start --web --port 8099 &` — БЕЗ `CI=1` (з ним Metro не бачить змін у файлах).
5. Playwright: `viewport 393×852`, `addInitScript(sql-asm.js + initSqlJs)`, затримати `*.bundle` на 1,5 с; кроки за `testID`. Для власника — `deviceScaleFactor: 2`.
6. «Було»: `git worktree` з `origin/main` на іншому порту з симлінком `node_modules`. Склеїти до/після в один PNG.
7. `audit.cjs` — обхід усіх маршрутів: дублі кнопок, проміжок > 160 px, текст за краєм 393 px, помилки консолі → скріни + звіт.
8. Обмеження: нативні модулі, `ActionSheetIOS`, точні відступи NativeTabs і safe area на вебі не такі, як на iPhone. Позиції над панеллю вкладок перевіряти на телефоні.
