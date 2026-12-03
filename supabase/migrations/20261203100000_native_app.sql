-- The native iOS app (docs/prd/12-native-app.md), Hugo 2026-12-03: the app draws a screen in SwiftUI
-- only once its id is listed here, after the screen has passed its fidelity gates; empty, the app is
-- the web view as before. Taking an id out rolls that screen back at the next launch, no reinstall.

insert into public.config (key, value, desc_en, desc_zh) values
  ('native_app', '{"screens": []}',
   'Native iOS app: the ids of the screens the app draws natively (e.g. "dashboard"); every other page stays the web page. Remove an id to go back to the web page for that screen at the next launch.',
   '原生 iOS App：列在 screens 裡的畫面（例如 "dashboard"）由 App 原生繪製，其他頁面照舊是網頁。拿掉某個 id，下次打開 App 時該頁就回到網頁版。')
on conflict (key) do nothing;
