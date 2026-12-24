# ArkTS Rules

- Scope: HarmonyOS/OpenHarmony ArkTS application code generation for ArkUI pages, Stage config, SDK calls, permissions, routing/state, UI automation. This is a public common rule pack; inject into every compared run and record path/digest.
- Fairness: Do not include case_id-specific answers, prior-run source, hidden oracle details, score waivers, evaluator repair hints, or skill shortcuts. Do not include skill-specific exemptions. Keep rules SDK-evidence-based.
- Contract first: required files, component ids, pages, permissions, imports, SDK symbols, seed flow, and UI assertions are mandatory. Apply rules without dropping required UI, SDK, routing, permission, or module artifacts.
- Generate strict nominal ArkTS: named `class`/`interface` models, declared fields, explicit params/returns/generics, typed object-literal context, typed loops, deterministic fallbacks, and known helper signatures. For pure function/helper tasks, prefer the direct algorithm with small typed readers over SDK/app scaffolding.
- Hard bans: typed `catch`, nested/local function declarations, `any`, `unknown`, `ESObject`, broad `object` / `Record<string, ...>` data carriers, bare `{}` fallbacks, anonymous/inline object types, index signatures, TS meta/utility types (`ReturnType`, `Partial`, `Pick`, `Omit`, `Parameters`, `Record`), type-position `typeof`, type predicates, non-null `!`, `require(...)`, dynamic/type `import(...)`, `var`, destructuring declarations/params, function/class expressions, generators, JSX, `with`, `as const`, `new.target`, constructor parameter fields, `delete`, `in`, `for..in`, `obj[key]`, Symbol/prototype/globalThis mutation, namespace-as-object, `Reflect.get`, `hasOwnProperty`, `.call`, `.apply`, `Object.entries`, `Object.is`, and `Array.filter` narrowing.
- Do not use lowercase `object` as a parameter, property, local, return, or generic type; use named models and explicit field assignment. Treat `JSON.parse`, Preferences, router params, AppStorage/AppStorageV2, and SDK callbacks as opaque until `typeof`/null normalized. Use `===`, `!==`, `?.`, `??`; normalize optional numbers before math.
- JSON boundary for L0/helper tasks: For top-level known JSON fields, define a named raw model and cast once, e.g. `const input = JSON.parse(raw) as TaskRawInput;`, then validate fields and copy into strict result models. Never cast parsed data to `JSON`, `Map`, functions, anonymous structural types, or inline bridges such as `(data as { labels?: Object }).labels`. Never probe JSON objects with `'field' in data`, `obj[key]`, `Reflect.get`, `Object.keys(...)+index`, `hasOwnProperty`, or getter shims. For arbitrary-key maps, aliases objects, or nested trees, avoid runtime object field probing and write a tiny task-specific string scanner that fills `Map`/arrays.
- Type narrowing pattern for dynamic arrays: Do not write type predicate helpers such as `value is number/string`, and do not expect boolean helper calls to narrow values. At JSON/dynamic boundaries never rely on inferred types: write `const rawItems: Object | null = input.items ?? null;`, and inside `Array.isArray(rawItems)` write `const item: Object = rawItems[index];`. Then check `typeof item === 'number'` or `'string'` and push into `Array<number>`/`Array<string>`. Never assign `Object` or `Object | null` directly to a typed array or model field; copy checked elements only.
- All import statements must stay at the top of each ArkTS file, before `class`, `interface`, `struct`, `@Entry`, variables, methods, or executable statements. Use static grounded `@kit.*` imports only. Do not use relative or synthetic Kit imports such as `.ArkUI`, `./ArkUI`, or `ArkUI`; do not invent exports/subpaths; `.ts`/`.js` must not import `.ets`.
- SDK namespaces: Do not assign SDK namespace imports to local variables, compare/boolean-check them, or emit bare namespace token statements such as `huks;`. Call namespace members directly and use namespace-qualified types: `calendarManager.*`, `notificationManager.*`, `geoLocationManager.*`, `webview.*`, `fileIo.*`, `http.*`, `preferences.*`, `camera.*`, `image.*`, `photoAccessHelper.*`, `sensor.*`, `asset.*`, `huks.*`, `cryptoFramework.*`, `avSession.*`.
- Errors: try/catch clauses must be `catch (error)` without a type annotation. FORBIDDEN: `catch (error: BusinessError)` or typed catch. ALLOWED: `catch (error)` then `const err = error as BusinessError;`. Promise `.catch` callbacks that use the error value must type the parameter, e.g. `.catch((error: BusinessError) => { ... })`; unused uses `.catch(() => { ... })`. Do not rethrow Promise `.catch` parameters; update UI and return, or throw `new Error(message)`.
- ArkUI/routing: Every page that calls `router.*` must import `router` from `@kit.ArkUI`. Do not import `AppStorage` or `AppStorageV2` from `@kit.ArkUI`; use route params or Preferences. Do not read router params through `(raw as Object)['field']`, `Record<string, ...>`, anonymous object types, or indexed access; copy fields into named models. Do not import `getContext` from `@kit.AbilityKit`; use global `getContext(this)`. Component lifecycle hooks such as `aboutToAppear` and `aboutToDisappear` must not be `private`.
- UI automation: Every `main_pages.json` route must map to a self-contained page file with imports, route model, `@Entry`, `@Component`, `struct`, and `build()`. Required ids are visible `Text`/`TextInput`/`Button`. `primaryActionButton` stays on home, updates `statusText` with exact `操作成功`/`操作失败` plus seed, and updates `listCountText` before navigation. If permission, external service, or device capability is unavailable, still update statusText and listCountText, preserve seed/detail/history data, and show graceful failure.
- Basics: Import `BusinessError` only from `@kit.BasicServicesKit` or `@ohos.base`. Declare required permissions in `module.json5`. Release/stop/close/destroy/cancel SDK resources when needed.
- Failure-driven deltas: Verify Kit exports before import; business Kits do not export `BusinessError`, `@kit.ArkWeb` does not export ArkUI `Web` components, and Web DSL must use a `webview.WebviewController`. Do not invent `huks.HuksAlg`, `avSession.AVSessionType.AUDIO`, `fileIo.writeText`, `photoAccessHelper.select`, `PhotoAccessHelper.select`, `LOCATING_PRIORITY_ACCURACY`, `connection.getDefaultNet`, top-level `PixelMap`, or Notification content enums from the wrong namespace. Use one verified async overload at a time: await Promise factories/file APIs before member access and do not mix callback plus Promise forms. Every requested `user_grant` permission needs `reason` and `usedScene`, and every `$string:*` reason must exist.
- Camera/Location: CameraKit imports `{ camera }`; `getSupportedCameras()` returns `Array<camera.CameraDevice>` synchronously. LocationKit imports only `geoLocationManager`; use `geoLocationManager.Location`, `geoLocationManager.CurrentLocationRequest`, `geoLocationManager.SingleLocationRequest`, `geoLocationManager.ContinuousLocationRequest`; never top-level `Location`/`SingleLocationRequest`. `geoLocationManager.SingleLocationRequest.locatingPriority` uses `geoLocationManager.LocatingPriority`; request `priority` uses `geoLocationManager.LocationRequestPriority`. `LocationRequestPriority` values are `UNSET`, `ACCURACY`, `LOW_POWER`, and `FIRST_FIX`; never write `FAST_FIRST_FIX`; use `geoLocationManager.LocationRequestScenario.*`; never write nonexistent `geoLocationManager.LocationScenario.*`.
- Notification/Calendar/Preferences: NotificationKit imports `{ notificationManager }`; set `content.notificationContentType`; type `notificationManager.NotificationRequest`; avoid manifest `ohos.permission.NOTIFICATION` and `requestEnableNotification(getContext(this))`. CalendarKit imports only `calendarManager`; Do not import `CalendarType` directly from `@kit.CalendarKit`; use `calendarManager.getCalendarManager(getContext(this))`; `CalendarAccount` must include `name` and `type`. `preferences.getPreferences` must receive a BaseContext-compatible context; await store, `put`, `flush`, and normalize values.
- File/photo/image: CoreFileKit uses `{ fileIo }`; Do not import `{ fs }` or `{ photoAccessHelper }` from `@kit.CoreFileKit`. Photo picker APIs belong to `@kit.MediaLibraryKit` as `photoAccessHelper`; use `new photoAccessHelper.PhotoViewPicker()`. Do not call nonexistent `fileIo.writeText`/`writeTextSync`; `fileIo.open(...)` returns `Promise<File>`; `fileIo.write(file.fd, ...)` accepts `string`; `fileIo.readText(path)` takes a sandbox path. Do not use browser/global `new TextEncoder()`; use ArkTS `util.TextEncoder` or char-code loop. ImageKit uses `{ image }`/`image.PixelMap`.
- Security/crypto/asset/HUKS: DataProtectionKit imports `{ identifySensitiveContent }`, not `dataProtection`; `scanFile` needs `ohos.permission.ENTERPRISE_DATA_IDENTIFY_FILE` plus graceful failure. Crypto uses `cryptoFramework.createMd('SHA256')` with `cryptoFramework.DataBlob`/`Uint8Array`. AssetStoreKit imports `{ asset }`; use `asset.add/query/remove`, `asset.AssetMap = new Map()`, and `Uint8Array` tags. UniversalKeystoreKit imports `{ huks }`; use real `huks.HuksOptions`/`huks.HuksParam`/`huks.generateKeyItem(...)` APIs; Do not invent `huks.HuksServiceApiVersion`.
- ArkWeb: import `webview` only from `@kit.ArkWeb`; route via separate `router`. Use `new webview.WebviewController()`. Do not import `WebviewController` directly. Use `controller.registerJavaScriptProxy(...)`; do not call `setJavaScriptProxy`. Do not chain `.registerJavaScriptProxy(...)` on `Web(...)`; it is a controller method. No token-only `Web(...).javaScriptProxy(...)`. bridge classes must call public page methods. Downloads use `webview.WebDownloadDelegate`, `onBeforeDownload((item: webview.WebDownloadItem) => { ... })`, `controller.setDownloadDelegate(delegate)`; `WebDownloadItem` exposes `getUrl()` and `getSuggestedFileName()`.
- Audio/Media/AVSession/Sensor/Connectivity: AudioKit imports `{ audio }`; `audio.createAudioCapturer(options)` returns `Promise<audio.AudioCapturer>`, so await before `start/stop/release/read`; use typed options and `ohos.permission.MICROPHONE`. MediaKit uses `media.createAVPlayer()`/`media.AVPlayer`; never write `media.AudioState.STATE_INVALID`. AVSessionKit imports `{ avSession }`; use `avSession.AVSession`, `avSession.createAVSession(getContext(this), tag, 'audio')`, `destroy()`/`deactivate()`, not top-level `AVSession` or `avSession.AVSessionType.AUDIO`. Sensor uses `sensor.SensorId.*`, typed responses, `sensor.Options`, and matching `sensor.off`. ConnectivityKit Bluetooth uses `{ connection }`, not NetworkKit `getDefaultNet()`.
- Helper/final self-check: hoist helpers to file scope or named class/static methods; static/exported helpers never use `this`. Preserve ordering, casing, delimiters, sentinels, and `count`; prefer explicit loops/scanners. Before returning, scan every `.ets` for typed catch, late imports, loose types, untyped Promise catch params, bare SDK namespace tokens, token-only SDK usage, private lifecycle hooks, and required UI ids/state updates.

---

# ArkUI Rules

---

## General Rules

### Array Operations

- **Always `filter` before `sort`** — `sort()` mutates the original array, calling `filter()` after produces unexpected results. Use `arr.filter(...).sort(...)` everywhere, not just in build()
```typescript
// ❌ Wrong: sort mutates arr, then filter runs on the mutated array
sortBy(arr).filter(n => n <= 10)

// ✅ Correct: filter creates a new array, then sort that
arr.filter(n => n <= 10).sort((a, b) => a - b)
```

### Arrow Functions

- **All callbacks must use arrow functions** `() => {}` — `function(){}` syntax is prohibited in ArkTS
- **No `bind(this)`** — use arrow function member variables instead

### Resource References

- Use `$r()` for resources: `$r('app.string.xxx')`, `$r('app.media.xxx')`

---

## ArkUI Declarative UI Rules

### Custom Component Constraints

- struct-based, **no inheritance**
- Component/class/function names **must not collide with system component names**
- Single page **only one @Entry**
- **@Component and @ComponentV2 are mutually exclusive** — prefer @ComponentV2
- @Component only uses V1 decorators (@State/@Prop/@Link/@ObjectLink/@Provide/@Consume/@Watch/@StorageLink/@StorageProp etc.)
- @ComponentV2 only uses V2 decorators (@Local/@Param/@Once/@Event/@Provider/@Consumer etc.)
- **build() is mandatory** for every custom component
- **Do not declare static members** in custom components
- **Do not use `new`** to create components
- **Member variable names must not collide with universal property names** (e.g. scale, opacity, width, height, rotate, offset) — use prefixed names like `cardScale`, `itemOpacity` instead
- Static code blocks are **not executed** in @Component (API version 22+ warns). @ComponentV2 supports them.

### Cross-File Component Reference

- **Custom components referenced from another `.ets` file MUST be `export`-ed and `import`-ed** — this is official HarmonyOS spec, not optional. Same rule applies to plain classes, functions, enums, and constants. Cross-module / cross-HAR usage is even stricter.

```typescript
// A.ets — define + export
@Component
export struct MyComponent {
  build() {
    Text('hi')
  }
}

// B.ets — import before use
import { MyComponent } from './A'

@Entry
@Component
struct BPage {
  build() {
    Column() {
      MyComponent()
    }
  }
}
```

```typescript
// ❌ Wrong: cross-file use with neither export nor import.
// May compile on some SDKs due to implicit symbol resolution — DO NOT rely on it.
// A.ets
@Component
struct MyComponent { /* ... */ }
// B.ets — no import, yet calls MyComponent() directly
```

### Prefer V2 Capabilities

- **For new development, default to @ComponentV2** — use the V2 model (`@ComponentV2` + `@Local`/`@Param`/`@Once`/`@Event`/`@Provider`/`@Consumer`/`@Monitor`/`@Computed`/`@ObservedV2`/`@Trace`) for all new components. Reserve `@Component` (V1) for maintaining legacy code or for APIs that only support V1.
- **V1 and V2 are mutually exclusive within one component** — do not mix decorators; see Custom Component Constraints above.

### Component Creation

- No-arg components: just `Divider()` — no content in `()`
- Required-arg components: must pass args `Image('test.jpg')`
- Optional-arg components: can omit `Text()` or pass `Text('test')`
- Use variables/expressions as params: `Image(this.imagePath)`, <code>Text(`count: ${this.count}`)</code>

### Attribute Configuration

- **Chain with `.`** — each attribute on its own line
- Attributes accept constants, variables, expressions, and enums
- **Enum values must be actual members of the enum type** — never fabricate or guess enum values. If unsure, look up the API documentation first
```typescript
Text('hello')
  .fontSize(this.fontSize)
  .fontColor(Color.Red)
  .fontWeight(FontWeight.Bold)
```

### Event Configuration

- **Must use arrow functions** `() => { ... }` — anonymous `function(){}` is **prohibited** in ArkTS
- **Do not use `bind(this)`** — use arrow function member variables instead
- **Chain with `.`** — each event on its own line
```typescript
// ✅ Inline arrow function
Button('Click').onClick(() => { this.counter += 2 })

// ✅ Arrow function member variable (recommended for reuse)
fn = () => { this.counter++ }
Button('Click').onClick(this.fn)

// ❌ bind(this) is forbidden
Button('Click').onClick(this.handler.bind(this))
```

### Child Component Configuration

- Use trailing closure `{ ... }` to add children
- Column/Row/Stack accept any child
- Some special containers only accept specific children (e.g. List→ListItem, Grid→GridItem, WaterFlow→FlowItem)
- Nesting is unlimited

### Parameter Passing

- Pass by name: `MyComponent({ countDownFrom: 10, color: this.someColor })`
- Functions can be passed to **plain member variables** only, not state variables

### build() Function Constraints

| Constraint        | Rule |
|-------------------|---|
| @Entry root       | Must be a **container** component, ForEach/Repeat forbidden as root, **if is allowed** |
| @Component / @ComponentV2 root  | Can be non-container, ForEach/Repeat forbidden as root, **if is allowed** |
| Only UI syntax    | Components, if/else, ForEach/Repeat, @Builder calls only. Specifically: no `let`/`const`/`var`, no `console.info`, no standalone `{ }`, no non-@Builder method calls, no `switch` (use if), no ternary `? :` (use if) |
| No state mutation | build()/@Builder/@Extend/@Styles execution **must not modify state variables** |

```typescript
// ❌ Wrong: ternary expression in build()
build() {
  Column() {
    (this.aVar > 10) ? Text('...') : Image('...')
  }
}

// ✅ Correct: use if instead
build() {
  Column() {
    if (this.aVar > 10) {
      Text('...')
    } else {
      Image('...')
    }
  }
}
```

### @Entry Options

- `routeName: string` — named route
- `storage: LocalStorage` — page-level storage (**not supported in @ComponentV2**)
- `useSharedStorage: boolean` — shared storage (**not supported in @ComponentV2**)

---

## Boundaries

- ✅ Always: Arrow functions for events; each attribute/event on its own line; `filter` before `sort` in all code; **prefer @ComponentV2 for new components**; **`export` + `import` any component used across files**
- ⚠️ Ask first: Before mixing V1/V2 decorators; before using static code blocks in @Component
- 🚫 Never: Use `new` for components; use anonymous functions; use `bind(this)`; mutate state in build(); use switch/ternary in build(); name variables same as universal properties; call `.sort()` before `.filter()` anywhere in code; rely on implicit no-import cross-file component usage (breaks on SDK upgrade / strict / release)

