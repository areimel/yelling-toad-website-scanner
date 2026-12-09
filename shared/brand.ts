export const brand = {
  name: "Yelling Toad",                 // window title, About, tray tooltip, home heading
  tagline: "A free website crawler for SEO audits",
  packageName: "yelling-toad",          // package.json "name", .deb name, executable
  appId: "com.areimel.yellingtoad",     // electron-builder appId, Windows AppUserModelId
  scheme: "yelling-toad",               // deep links: yelling-toad://open/<appId>
  envPrefix: "APP",                     // APP_CAPTURE, APP_LOG_LEVEL, APP_WINDOW_BOUNDS
  author: "Alec Reimel",
  copyright: "Copyright © Alec Reimel. MIT licence.",
  links: {
    website: "https://github.com/areimel/yelling-toad-website-scanner",
    issues: "https://github.com/areimel/yelling-toad-website-scanner/issues",
    source: "https://github.com/areimel/yelling-toad-website-scanner",
  },
  defaultTheme: "toad",
  defaultMode: "system",
} as const;

export type LinkKey = keyof typeof brand.links;
