# Feature Documentation — Basketball Playbook App

Complete feature inventory, documented from the public CoachCanvas documentation
(https://coachcanvas.app/docs, all 15 pages, retrieved 2025-12-07). This is the
functional specification for building a product with the same feature set.

---

## 1. Play Editor

### 1.1 Play creation wizard
Creating a play is a 3-step flow:
1. **Name & description** — name required; description optional (holds reads and coaching points).
2. **Labels** — type to create or pick existing labels (skippable).
3. **Court setup**:
   - **League** sets line markings and court size: FIBA, NBA, WNBA, NCAA, High School.
   - **Half court** or **full court**.
   - **Offense toggle** — starts with 5 offensive players in a 1-2-2 formation.
   - **Defense toggle** — adds 5 defenders in man-to-man.
   - **Player labels** — show as numbers (1–5) or positions (PG, SG, SF, PF, C).

All settings can be changed later (see 1.7).

### 1.2 Drawing tools (toolbar)

| Tool    | Key | Behavior |
| ------- | --- | -------- |
| Select  | `V` | Select, move, and edit anything on the court |
| Move    | `M` | Player cut without the ball (follows stroke; curves allowed) |
| Dribble | `D` | Ball handler moving with the ball (follows stroke) |
| Pass    | `P` | Ball to another player (always straight) |
| Screen  | `S` | Player setting a pick (follows stroke) |
| Shoot   | `F` | Shot from the ball handler (always straight) |
| Handoff | `H` | Click between two players; handoff orients to face/connect them |
| Offense | `O` | Click court to add offensive player (next free number/position) |
| Defense | `X` | Click court to add defender |
| Cone    | `C` | Places a cone where clicked |
| Ball    | `B` | Click on/next to a player to give them the ball (on the clicked side); click open floor for a loose ball |

Tool interaction details:
- Actions are drawn by **drag** from a player, or **click start → click end** with a live preview in between.
- Actions **snap** to the player they start on and the player they end on; the target player lights up while drawing.
- After an action, the editor auto-switches back to **Select** (so you can adjust it by dragging its endpoints). Player/cone/ball tools stay active for repeated placement.
- Selected players get a contextual toolbar: **Rename player**, **Change offense/defense**, **Delete player**. Cones/balls: **Delete**.
- If the toolbar doesn't fit (narrow window), overflow tools fold into a **More tools** button. On phones the toolbar sits at the bottom with labels.

Global shortcuts: `Ctrl+Z` undo, `Ctrl+R`/`⌘⇧Z` redo, `Shift+N` new frame, `Esc` clear selection.

### 1.3 Magic Pen (gesture drawing — touch devices)
One tool (`K`) that replaces all action tools; works with finger or stylus. First use shows a short intro tutorial. Unlike other tools it **stays selected**.

- **Plain stroke** from a player → Move (cut).
- **Zigzag at start**, then path → Dribble (zigzag is stripped; action follows the rest).
- **Path, then zigzag at end** → Screen.
- **Double-tap** → pass from wherever the ball is after already-drawn actions in the frame: tap a player (pass to them), the end of an action (pass to where a cutter arrives), empty floor (pass there; snaps to a nearby player), or the basket (shot). No ball in frame → no-op.
- **Long press on empty court** → radial menu (ring fills, then menu): offense / defense / ball / handoff / cone. Slide onto item and release to place *at the press point*; release in the middle cancels. Right-click (mouse/trackpad) opens a sticky version of the menu.
- **Tap player** → select, then drag to move; while something is selected, the pen moves instead of draws. Tap empty court returns to drawing. Same works for ball, cones, and action points.

(Original is iPhone/iPad-only; our implementation should make it work on any touch device including Android.)

### 1.4 Frames (steps of the play)
- A play is a sequence of **frames**; each frame starts where the previous one ended. Frame strip shows them in order; current frame outlined.
- **Add frame**: `+` button or `Shift+N` → inserted after current frame, selected. Frame menu (tap current frame / right-click any frame) offers three creation modes:
  - **Advance frame** — everyone where the last frame left them, ball with its final holder (default).
  - **Clone frame** — everyone where *this* frame starts (pre-action state).
  - **New empty frame** — bare court with just a ball.
  - Court contents (players/ball/cones) carry over; actions and notes do not.
- **Reorder** by dragging (press-and-hold then drag on touch).
- **Delete frame** via frame menu; a play always keeps ≥1 frame; undo restores.
- **Per-frame instructions**: rich text (bold, italic, underline, bullet lists, links; `-` starts a list), auto-saved, shown in a side panel (bottom bar on phones). Printed beside/under the frame in exports.

### 1.5 Timeline & action ordering
- The **Timeline panel** lists the selected frame's actions, one row each; rows run top-to-bottom sequentially.
- **Simultaneous actions**: drop a row onto another → both join an **"At the same time"** group with its own drag handle; drag a row out to separate it (group auto-dissolves below 2 members).
- New actions append to the end, but the app **auto-places** an action where it can legally run (e.g. a pass to a player who then dribbles is placed before the dribble).
- If no actions are attached to players, the app guesses ownership/order; a **"Link all actions to reorder"** action attaches them for manual editing.

### 1.6 Animation playback & validation
- **Play button** in Timeline runs the full animation fullscreen, frame 1 → last.
- Controls: pause/play, previous/next frame, scrub bar (tap/drag to any moment), speed 0.5× / 1× / 2×, **frame-by-frame mode** (stops at the start of each frame; each play press runs one step). On phones these sit behind an Options button.
- **Frame continuity check**: if a frame doesn't start where the previous ended (e.g. after editing an earlier frame), a **broken-link mark** appears between the frame numbers and an amber counter appears next to undo. It lists affected players and offers:
  - **Update** — propagate the latest change into adjacent frames so they line up.
  - **Keep as is** — keep the intentional jump. Later fixable via frame menu: "Line up with previous/next frame…".
- **Rules engine**: the animation follows basketball logic. An action that can't run at its point in the order is **skipped** — stays drawn, doesn't animate — and gets a **`!` mark** on the action and its Timeline row, with a tooltip explaining why (e.g. "player holds the ball but the action isn't a dribble"; pass before the cutter arrives; pass after the receiver left).
- **Options**: a forked-arrow mark denotes an action shown as a *choice* (player already does something else from that spot); it doesn't run. A forked-arrow button on each Timeline row lets you mark an action as an option manually.

### 1.7 Edit play details (after creation)
Four independently-saved pages (from editor play-menu "Edit details…" or dashboard):
1. **Name & description.**
2. **Court/league change** — when switching leagues, players keep their positions *relative to court lines* in every frame (paint stays paint, corner shooter stays behind the arc). Half→full removes nothing; full→half removes everything in the back court from every frame (players, actions, ball, cones; actions crossing half court removed whole) with a warning + confirm. Undoable in the editor until you leave; not undoable from the dashboard.
3. **Rename players** — every player listed once, grouped offense/defense. Names max 5 chars, displayed uppercase. **"Fill with"** bulk-renames a team to positions or numbers. Rename applies to all frames; per-frame rename is available via the on-court player toolbar.
4. **Labels** (see §2).

---

## 2. Organization: Dashboard & Labels

- **Labels** are free-form tags on plays (≤24 chars; plays only, not playbooks; unlimited per play). Created by typing + tapping a `+` chip; existing labels are suggested/searchable and toggled by tapping.
- **Dashboard filter**: a row of label chips above the library; tapping labels narrows with AND semantics; "All Labels" clears. Dashboard search also finds labels and selects their chip.
- A label removed from its last play is deleted. (No rename — documented limitation.)
- **Multi-select** on the dashboard: checkboxes on desktop, long-press + tap on phones. Selection toolbar actions: Edit details (single), Clone, Add to Playbook, Export, Delete.
- **Clone** duplicates a play (used for per-playbook variants).

---

## 3. Playbooks

- A playbook is an **ordered collection of references** to library plays (no copies: editing a play updates it in every playbook). One play can be in many playbooks.
- **Title + rich-text introduction** (bold, italic, bullets, links); auto-saved.
- **Sections** group plays under headings (e.g. Sets, BLOB, Press break). Section menu: add plays into the section, rename (or double-click title), remove (removes its plays from the playbook; they stay in the library). Un-sectioned plays sit above the first section.
- **Add plays** from inside the playbook (searchable, label-filterable multi-select dialog; already-added plays hidden; new plays appended) or from the dashboard selection toolbar ("Add to Playbook" → pick/create playbook; these land above the first section).
- **Reorder** plays and whole sections by drag (hover handle on desktop; press-and-hold on touch).
- **Remove play** from playbook leaves it in the library/other playbooks. Deleting a play from the library removes it from all playbooks; deleting a playbook leaves its plays.
- To view, click a play inside the playbook; "Edit play" (large screens) opens the editor.

### 3.1 Playbook theming
Theme panel with **live preview**:
- **Style presets** — built-in presets + user-saved presets ("Save as Preset").
- **Backdrop** — color/gradient around the playbook; "None" removes the card.
- **Header & footer logos** — PNG/JPG/WebP/SVG uploads ≤ 5 MB.
- **Court colors** — surface, paint & midcourt, out-of-bounds; **court texture** (wood grain / concrete); cones inherit theme color.
- **Save / Reset changes** (back to last saved theme).
- Theme applies everywhere the playbook appears: shared link, PDF, image exports.
- **Team branding**: an account-level branding (set via profile menu → "Team Branding") listed first among presets; can be the default for new playbooks; existing playbooks keep their own themes.

---

## 4. Sharing

- **Share a playbook** (Share in top bar → confirm) or a **single play** (from editor/preview; inside a playbook, Share always targets the playbook). Creates a **private URL**.
- Viewers need **no account, no install**: works in any browser on any device; they can browse plays, watch animations, and save a PDF.
- **Copy link / Visit link**; button state changes to "Shared"; reopening the dialog retrieves the link.
- **Password protection** (optional): ≥4 chars from letters, digits, `! @ # $ & * ~ . , ? _ -`. Viewer devices remember the password after first entry. Change or clear anytime.
- **Stop sharing** → link shows "not found" (previously-loaded offline copies may persist on devices). **Re-sharing restores the same URL with the same password/settings.** Deleting a shared item kills its link permanently.
- Sharing requires an account (free tier OK); anonymous users are prompted to create one. Online connection required to share/change password/stop (dialog detects offline).
- Optional "Hide logo" switch removes the made-with badge from the shared page.

### 4.1 Live updates on shared links
- Links always serve the **latest saved version** — no republish step. Offline edits propagate when the author syncs.
- Viewer devices cache the last-loaded version (offline viewing); pull-to-refresh forces a check.
- **Update badges**: each play shows "Updated X ago"; a dot marks plays new/changed since *that device* last opened them; opening clears the dot. Tracked per device; nothing is marked on first visit.

### 4.2 Copy a shared playbook/play
- Any signed-in user can **"Save copy"** of a shared playbook (all plays + sections) or single play into their own library (button in top bar / phone menu; browser only, not inside installed team app).
- The copy is independent: no later updates from the original, **no original branding** (copier's own), **no labels**, no password.

---

## 5. Export

All exports open a dialog with **live preview** next to settings (tabs on phones). Entry points: editor play menu → "Export as…", play inside a playbook → Export, dashboard selection toolbar → Export.

### 5.1 PDF
- **Whole playbook**: cover page (title) → foreword page (title, description, author, date, table of contents with page numbers) → plays grouped by section with section name atop pages. A4 page size.
- **Single play**: name + description, then frames.
- **Multiple plays** (dashboard selection): one combined PDF, or **"One PDF per play"** bundled as ZIP (web only).
- Options: **Content layout** (Grid: frames side-by-side, instructions below / Row: one frame per row, instructions beside / Images only), **Image size** (small/large), **Printer-friendly** (black & white, lighter images), **Page break between plays** (playbooks), **Hide logo**.
- No direct printing — user prints the downloaded PDF. iOS app uses the share sheet instead of download.

### 5.2 Images
- **Single Image**: whole play on one PNG (frames + instructions). Options: content layout (Grid/Row/Images only), title & description toggle, padding, hide logo.
- **Diagram Images**: one image per frame, bundled as ZIP (web) / saved to Photos (iOS). Options: width 720/1080/1920 px, frame numbers in corner (default on), printer-friendly B&W, hide logo.
- Multi-play export supported (ZIP). Playbooks export as PDF only.

### 5.3 Video
- Play's animation rendered as **MP4** (max 2 minutes; estimate shown; faster speed fits more).
- Options: **Aspect ratio** (Original / Square / Portrait / Landscape — non-original letterboxes with a blurred copy of the play, no cropping), **Quality** (Low/Medium/High), **Playback speed** (0.5/1/1.5/2×), hide logo.
- Multi-play: one video per play, zipped (web).

---

## 6. Team App (installable shared playbook)

- Each **shared playbook** can become an installable app (PWA) on players' home screens: its own name + custom icon, one-tap open, offline. No account, no app store, free for players. One app per team/playbook. Not for single plays.
- **Enable** from the share dialog ("Enable mobile app"); same URL as the link — no separate link. "Configure mobile app" later for settings; online required.
- **Custom app icon**: upload image (e.g. team logo), set background color and icon size; also used as favicon. Reset to default available. Installed phones keep the icon from install time (iOS requires reinstall to update it) — set icon *before* sending the link.
- **Install flows**: a "Get the App" banner/menu item on the shared page → guided steps (iOS: Share → Add to Home Screen; Android/Chrome: Install prompt). On desktop, the install prompt shows a **QR code** that opens the playbook on a phone.
- **Offline**: first open needs a connection; afterwards the playbook is cached and opens fully offline with the last-synced content. Password remembered.
- **Background refresh**: opens cached copy instantly, fetches latest in background; pull-to-refresh for immediate check. Same update-dot system as the link.
- **Push notifications** (opt-in per playbook, off by default): "Notify players of updates" switch → app asks players once; notification (with playbook name) sent a few minutes after changes, edits debounced into one; tap opens the playbook. Browser-tab usage gets no notifications. OS-level re-enable paths documented for both platforms.
- **App shell updates**: the installed app prompts to update when the platform itself ships a new version; content updates never require this.
- **Disabling** the app removes "Get the App" and stops notifications, but the link stays shared and already-installed apps keep working.

---

## 7. Importers

### 7.1 FastDraw (.fdb files)
- Reads .fdb files exported by FastDraw desktop (no FastDraw login needed). Multiple files combined into one import. (iOS: files via Files app.)
- Flow: Create new → Import from FastDraw → add files (picker or drag-and-drop; per-file read status; removable) → **play picker** (all plays with first-frame preview + last-updated; all pre-selected; select-all toggle; footer count) → **label options** → Import (dialog must stay open; atomic — closing midway imports nothing).
- Label switches (all default on): add "FastDraw" label; seasons as labels; teams as labels; series as labels.
- Mapping: frames (empty trailing frames dropped), offense/defense players with numbers/positions, cuts/dribbles/passes/screens (straight or curved), handoffs, ball possession, colors (nearest match), court (half/full + league), play notes → description (plain text), frame notes → instructions (plain text). **Not imported**: free text, shapes, shading, cones, markers, FastDraw playbooks.
- No dedupe across imports (re-importing duplicates).

### 7.2 Hoops Geek (share links)
- Imports from **share links** (plays or playbooks; public-library links work; multiple links, one per line; playbook link brings all its plays). Online required. Marked Beta.
- Same picker flow as FastDraw. Label switches shown contextually: "HoopsGeek" label (always); tags as labels; playbook title as label; chapters as labels (default **off**).
- Mapping: phases → frames; players w/ numbers; arrows → Move/Dribble/Pass/Screen/Shoot (straight/curved) **with their order and simultaneity preserved**; handoffs + ball; colors nearest-match; court half/full + league; play description and phase notes **with bold + bullets kept**. Not imported: text boxes, circles, shapes. Playbook structure not imported (plays only).

---

## 8. Account, Sync & Offline

- **Anonymous mode**: full drawing without an account; data stored on-device only. Account needed to: share, copy others' content, sync/back up. **Sign-up migrates local data into the account** (log-in to an existing account does *not*).
- **Sign-up**: email + password.
- **Sync**: full local copy on every device; background sync of changes; works offline ("Connection Lost" indicator; keep working, nothing lost; syncs on reconnect). **Cloud Sync status page** (profile menu) shows sync state and reasons for pending items.
- **Profile settings**: profile photo (crop with drag/zoom; initials on chosen color as fallback), username (≥6 chars, starts with a letter, change requires connection), first/last name, email change (verification link to new address; old stays active until confirmed), password reset via logout → "Forgot your password?" email flow.
- **Delete account**: password-confirmed; deletes plays, playbooks, shared links, profile from servers; signs out other devices; irreversible.

---

## 9. Pricing

**The app is completely free.** No plans, no play limits, no paywalls, no billing:

- Unlimited plays, playbooks, shared links and exports for everyone.
- All theming, team branding, logo-hiding, team-app and push-notification features are available to every account.
- No subscription, checkout, billing portal or promotion-code flows exist anywhere in the product.

---

## 10. Platform & UX notes

- Runs in any modern browser — desktop, tablet, phone — nothing to install. Fully responsive variants documented throughout (bottom toolbars, long-press selection, dialogs instead of panels, tabs instead of side-by-side previews, FAB for "Create new").
- Original also ships an iOS App Store app (out of scope for us — see project plan: Android/PWA instead).
- Offline-first everywhere: editor, library, shared pages, team app.
- Auto-save everywhere (descriptions, instructions, theme drafts).
- Support contact via email from the docs page; docs include per-page FAQs.
