# Real-Phone Verification Checklist (Android 10–15)

Test the signed **Release APK** on physical devices before announcing to classmates. Recommended OEM matrix:
- **Xiaomi / Redmi / Poco** (MIUI 13–14 / HyperOS)
- **Samsung** (OneUI 4–6)
- **Oppo / Realme** (ColorOS / Realme UI)
- **Vivo** (Funtouch OS)
- **Infinix / Tecno** (XOS / HiOS)

---

## 17-Scenario Verification Table

| # | Scenario | What to Verify | Pass? |
| --- | --- | --- | --- |
| 1 | Camera scan + Multi-page + PDF | Capture 1–4 pages via ML Kit scanner & pick a multi-page PDF; entries merge cleanly with `pageIndex`. | [ ] |
| 2 | Share-to-ClassBell intent | Share a routine screenshot from Messenger / WhatsApp / Files directly to ClassBell; opens consent & scan flow. | [ ] |
| 3 | Sections & lab sub-groups | Test single section (`A`), sub-group (`A1`), and ambiguous shared lab (`B1/B2`) selection; filtered schedule updates live. | [ ] |
| 4 | Credit hours & bi-weekly labs | `0.75` credit / Odd-Even week labs show bi-weekly badge & respect Week A / Week B parity setting. | [ ] |
| 5 | Notification content upfront | Lock screen & heads-up notification clearly show **TIME**, **COURSE/SUBJECT TITLE**, and **ROOM NO** pill immediately. | [ ] |
| 6 | Global & per-course alarm control | Toggle global alarm OFF/ON and exclude a specific course; excluded course fires silent notification only. | [ ] |
| 7 | Ringtone chooser & audio | Preview built-in tones, select custom device ringtone, confirm gradual volume fade-in + auto-stop (`60s`). | [ ] |
| 8 | Screen-off + Doze exact alarm | Lock phone 15+ min or run `adb shell dumpsys deviceidle force-idle`; alarm rings within 0–5s of scheduled minute. | [ ] |
| 9 | Reboot & APK update recovery | Reboot phone (`BOOT_COMPLETED`) and install higher-version APK over old one; next alarm re-registers automatically. | [ ] |
| 10 | OEM swipe-away / background kill | Swipe ClassBell from Recents on Xiaomi/Samsung/Oppo/Vivo/Infinix after completing **Reliable** tab OEM steps; test 10s/1min alarm still fires. | [ ] |
| 11 | Today room change & Skip today | Change a room or skip today's class; notification & widget reflect override today and revert next week. | [ ] |
| 12 | Vacation mode | Enable Vacation Mode; alarms pause (`AlarmScheduler` cancels pending triggers) until toggled off / end date passes. | [ ] |
| 13 | Exam night-before & seat plan | Exam routine triggers 8 PM night-before reminder + exam day reminder; seat plan filters by student roll number. | [ ] |
| 14 | Offline classmate share (QR/JSON) | Turn Airplane Mode ON, scan QR code or open `classbell://import` / `.json`; classmate's routine imports with zero internet. | [ ] |
| 15 | Backup, restore & wipe all data | Export full JSON backup → **Delete all my data** (alarms cancelled) → Restore JSON backup (routines, settings & alarms restored). | [ ] |
| 16 | Home-screen widget | Add `NextClassesWidget`; verify next class, room, time, and today-override refresh immediately on routine/entry edits. | [ ] |
| 17 | In-app update + offline scan queue | Verify **Settings → Check for updates** checks `latest.json` + SHA-256; scan offline → queue notice → turn Wi-Fi ON and verify auto-scan resumes. | [ ] |
