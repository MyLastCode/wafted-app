@AGENTS.md

# UI design workflow

wafted (formerly Scented Roots) is a React Native + Expo app. Don't add web-only UI libraries (shadcn/ui, Magic UI, Tailwind, framer-motion / motion.dev) — they don't run in React Native.

When building or restyling a screen:

1. **Start from the design system that already exists.** Colors come from the tokens in `src/constants/theme.ts` (they match the Figma variables one to one); fonts are Outfit from `src/constants/fonts.ts` (render text with `Text`/`TextInput` from `src/components/ui/Text`, which maps `fontWeight` to the right Outfit face). Never hard-code a hex value or font that isn't a token. Support both light and dark themes via `ThemeContext`.
2. **Reuse shared components** in `src/components/` (Button, Chip, TextField, Avatar, PhotoCarousel, ...) before writing new ones. If a new one is needed, put it there.
3. **Use the `ui-ux-pro-max` skill for design decisions** — spacing, hierarchy, UX rules, accessibility — with the React Native stack. Keep its suggestions inside the existing palette and type scale rather than introducing a new style.
4. **Animate with `react-native-reanimated`** (already installed) and `expo-linear-gradient`. Interactions should feel rewarding: press feedback, staggered list fade-ins, smooth screen transitions. Respect reduced-motion settings.
5. **Check your work with the `playwright` MCP.** Run `npx expo start --web`, open the screen at http://localhost:8081, resize to 390×844, and take screenshots in light and dark mode. Fix layout, overflow and contrast problems before saying the work is done, and check the console for errors. If a screen needs sign-in, ask me for a test account — never use a real password. The web preview is an approximation; native-only effects (glass, haptics, splash) still need a dev build.

Accessibility: `accessibilityLabel` on icon-only buttons, 44×44pt minimum touch targets, 4.5:1 text contrast.
