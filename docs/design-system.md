# outcode design system

## Cherry Protocol

Use the shared Logo component in the header and footer. It centers the supplied transparent PNG and darkens the cream lettering in light mode. The section marker uses the five-arm asterisk. The favicon and monochrome symbol include its brackets. All assets live in `apps/web/public/branding`.

The pixel cherries, skyline and player sprites use solid shapes and crisp edges. Keep grain and patterns away from the code and form controls.

## Color

Use the semantic properties in `apps/web/src/styles/globals.css`. Tailwind’s theme supplies the dark defaults. The light theme overrides the same properties on the root element.

| Property          | Dark    | Light   | Use                                 |
| ----------------- | ------- | ------- | ----------------------------------- |
| --color-base      | #210F18 | #FFF5F3 | Page                                |
| --color-surface   | #3A1D2B | #FFFFFF | Cards, dialog, raised sections      |
| --color-secondary | #482437 | #F5E0E4 | Match header, selected items        |
| --color-accent    | #FF5277 | #C92C54 | Brand, primary actions and progress |
| --color-ink       | #FCE8E5 | #351321 | Main text                           |
| --color-muted     | #C29BA9 | #805266 | Supporting text                     |
| --color-button    | #210F18 | #FFFFFF | Text on the primary action          |
| --color-hover     | #FF7693 | #A91F43 | Primary hover, labels and focus     |
| --color-border    | #563043 | #E5C5CF | Dividers and outlines               |
| --color-editor    | #170B12 | #F8E9ED | Code background                     |

Success, danger and warning have separate values for each theme. Pair statuses with labels and icons. The robot and fox have distinct silhouettes and names.

## Type and spacing

- Syne ExtraBold (800) for display headings and mode titles. Check the widest words on phones.
- Space Grotesk for body text and controls, with a 16px baseline.
- JetBrains Mono for the editor, countdown, status labels and step numbers.
- Fontsource serves all three fonts locally. Use an 8px spacing unit with 4px half steps, responsive gutters and a 1320px maximum content width.
- Use pill buttons and 8–24px radii for cases, inputs, cards and panels. The sticky header sits at layer 10, the skip link at 20 and native dialogs in the browser top layer.

## Components and motion

Use the shared buttons for actions and real anchors for navigation. Use one primary action per group. The dialog owns focus entry, containment, dismissal and restoration. Keep temporary actions explicitly labeled as previews. Never imply a room, session or submission was created.

Account pages use the same semantic tokens, buttons, typography and responsive gutters. Form controls have visible labels, keyboard focus, inline validation feedback and pending states. Profile avatar options use native radios with the existing pixel sprites, initials, and custom square image previews. File selection has size and type guidance, visible errors, and an upload-in-progress indicator on save. Skill classification is a read-only profile detail. The dashboard presents saved profile details and labels planned gameplay clearly.

The landing header and hero make Create Account the primary action for signed-out visitors, with Sign In available alongside it. Signed-in visitors can open their dashboard from either location. Room preview actions remain available in the closing section.

Registration displays the password requirements, an estimated strength label and meter, confirmation, and visibility controls. Checklist entries use symbols and text alongside semantic status colors. Separate helper text explains the breached-password check, which runs at submission and provides feedback when unavailable. In private development, a duplicate email highlights the email field and displays an associated inline error with an icon.

Button feedback lasts 160ms. Modal entry takes 220ms and exit 180ms. Hero lines enter 80ms apart. Section reveals use 520ms and graph strokes draw in 680ms. Favor transforms and opacity with the shared ease-out curve. Mode artwork responds to pointer hover and keyboard focus. A tap opens the same description and rules.

## Accessibility checks

Check heading order, skip navigation, visible focus, both Tab directions, Escape and return focus. Test reduced motion, hidden-tab behavior, offscreen pausing and manual playback. Keep animated match details out of live regions and provide a static explanation. Check both palettes on reload and after switching with the keyboard. Test at 320, 375, 390, 768, 1024, 1280, 1440 and 1920 CSS pixels, including long dialog content on short screens.
