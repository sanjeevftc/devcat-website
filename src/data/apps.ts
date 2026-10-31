// The catalog. Adding an entry here creates its home page row and its /apps/<slug> page.
// Set a download URL and version when a build ships: the install buttons turn on by themselves.

export type Platform = 'mac' | 'windows';

export interface App {
  slug: string;
  name: string;
  tagline: string;
  summary: string;
  status: 'In development' | 'Available';
  // Each app gets its own color for its row hover and its page. Pick from Catppuccin Mocha:
  // mauve #cba6f7, teal #94e2d5, peach #fab387, sapphire #74c7ec, green #a6e3a1, pink #f5c2e7, red #f38ba8
  accent: string;
  // Optional moving thumbnail for the app's home page row.
  preview?: 'tiling';
  version: string | null;
  downloads: Record<Platform, string | null>;
  features: { title: string; body: string }[];
  setupNotes: { title: string; body: string }[];
}

export const platformNames: Record<Platform, string> = {
  mac: 'macOS',
  windows: 'Windows',
};

export const apps: App[] = [
  {
    slug: 'openspace',
    name: 'openspace',
    tagline: 'A window manager for Mac and Windows.',
    summary: 'Put every window where you want it, without dragging it there.',
    status: 'In development',
    accent: '#cba6f7',
    preview: 'tiling',
    version: null,
    downloads: { mac: null, windows: null },
    features: [
      {
        title: 'Snap to layouts',
        body: 'Halves, thirds, quarters. Send a window to its place in one move.',
      },
      {
        title: 'Keyboard first',
        body: 'Arrange your screen with your hands on the keys.',
      },
      {
        title: 'Same on both systems',
        body: 'Learn it once. Use it on your Mac and your Windows machine.',
      },
    ],
    setupNotes: [
      {
        title: 'macOS asks for Accessibility access',
        body: 'macOS requires this permission before an app can move windows belonging to other apps.',
      },
    ],
  },
];
