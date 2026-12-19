# Component rules

- Admin lineup lists include squad members and match-assigned participants via lineupSquad; keep temporary/borrowed players scoped to the match side without changing their club.

- One dialog generates/saves images; cancel rendering and revoke previews to avoid duplicates/leaks.
- Collapsing headers keep identity and tabs sticky.
- SportsHeaderBackground uses semantic surfaces and sampled logo colours, preserving artwork.
- Public standings share StandingsTable with position-label/qualification fallbacks.
- Portalled keyboard-accessible SeasonMenu selects seasons, rounds and club competitions; separate labels from stored values to prevent header clipping.
- Portal ticket overlays outside the browsing wrapper and lock background scrolling so transforms and bottom navigation cannot clip them.
- Use TeamCrest for missing club artwork and localized free-agent labels for unattached players so national call-ups never imply club membership.
- Avatar uploads use user-ID folders; crop dialogs portal outside page gestures to keep touch editing stable.
- VoiceHub shares the social layout across separate live, recording, search, messaging and profile routes, keeping navigation consistent without changing the app Home page.
- Tabbed views share SwipeTabGroup, SwipeTabs and SwipeTabPanels with a stable gesture controller and background pre-mounted panels so swipes and gliding underlines stay synchronized in LTR and RTL without mid-swipe mounting, scroll jumps, or blocking nested scrollers/edge-back gestures.
- Knockout brackets merge fixture-backed ties with manual placeholders; linked matches own the round, teams and scores in admin and public views.
- Competition title totals combine saved competition-team rows, every title-history winner and manually picked teams; saving totals never edits season winners, and the public overview shows only Most titles without a separate Title winners list.
- Tab panels mark their opening card with `data-tab-focus`; the pager glides in resting on it and scrolls once at handover, so pages never scroll after the animation.
- The tab pager measures a panel's focus offset once per switch and makes the only scroll at handover; panels never scroll themselves on activation, so tap and swipe land identically.
- Tab indices stay logical with explicit RTL; shared rows own content swipes while excluding edges and scrolling controls.
- Event navigation uses the deduplicated participant list: one participant opens directly, multiple participants open the portrait chooser.
- Confirmation pop-ups are styled only by `.mas-toast` rules prefixed with sonner's toaster selector; a weaker selector silently loses to sonner's injected CSS.
- Rabta posts go through RabtaPostEditor; a database trigger, not the client, decides whether a post waits for approval, so the desk and admin cannot disagree.
- Club transfers shade arrivals and departures from the club's sampled colour via `--club`, never fixed brand or danger colours.
- Admin sections share `admin/kit` (PanelHead, Segmented, card, Pill, `useConfirm`); full-page `Modal` keeps a fixed bar and scrolls only its body, so sheets never drag the page behind them.
- Tab panels moved out of the flow keep their in-flow box (inside the container's side padding) so content never changes size mid-switch; `swipeScope` lets a page start tab swipes from its header too.
- Full-screen chats size themselves with `useKeyboardViewport` over a backdrop painted past the screen, so the header stays pinned and the app's dark shell never shows around the keyboard.
- Admin screens are written in English only; `AdminArabic` swaps known phrases in the page from `lib/admin-phrases` (plus already-cached translations) and never calls the translator, so hand-typed names are not guessed. New admin wording needs a line there.
- Admin match lists render fixtures through `admin/match-face` (compact time/state column, divider, stacked clubs, scores at the end) so one component sets row size and long names truncate instead of widening the page.
- Manage-match saves go through LiveTab's optimistic `patchMatch` (cache first, then the write) so switches answer the first tap.
- Ticketing lives in `admin/ticketing` behind `TicketingHub`; each entry shows only for accounts the database permits (`my_ticketing_permissions`), and stadium list order is saved through `reorder_stadium_items`, never derived from names.
