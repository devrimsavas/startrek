// Which original images to convert, and how to color them.
// Rectangles are in original CGA pixels (640x200), inclusive.

// VGA palette indices (same as src/screen/palette.ts).
const C = {
  Black: 0, Blue: 1, Green: 2, Cyan: 3, Red: 4, Magenta: 5, Brown: 6, LightGray: 7,
  DarkGray: 8, LightBlue: 9, LightGreen: 10, LightCyan: 11, LightRed: 12, LightMagenta: 13, Yellow: 14, White: 15,
};

/** Colors shared by the bridge screen and all main-viewer pictures (they overlap the same area). */
const BRIDGE_TOP = {
  base: {
    ink: C.LightGray,
    paper: C.Black,
    patterns: {
      checker: C.DarkGray,
      sparse: C.Blue,
      hstripe2: C.DarkGray,
      vstripe2: C.LightGray,
      vstripe4thick: C.DarkGray,
      hstripe4: C.DarkGray,
      vstripe4: C.DarkGray,
    },
  },
  regions: [
    // Viewer frame and side panels.
    { rect: [0, 0, 639, 75], ink: C.White },
    // Main viewer screen: space is black, pictures are light cyan.
    { rect: [85, 8, 536, 70], ink: C.LightCyan, patterns: { checker: C.Cyan, sparse: C.Blue, hstripe2: C.Cyan, vstripe2: C.Cyan } },
    // Floor strip under the viewer.
    { rect: [0, 76, 639, 97], patterns: { sparse: C.Brown, checker: C.Brown } },
    // Consoles in front of the viewer.
    { rect: [100, 68, 245, 97], ink: C.LightGray, patterns: { hstripe2: C.LightBlue, vstripe2: C.LightBlue } },
    { rect: [385, 68, 535, 97], ink: C.LightGray, patterns: { hstripe2: C.LightBlue, vstripe2: C.LightBlue } },
  ],
};

export const IMAGES = [
  {
    name: "bridge",
    source: { screen: "00K.GFX" },
    base: BRIDGE_TOP.base,
    regions: [
      ...BRIDGE_TOP.regions,
      // Message bar above the sector map.
      { rect: [10, 100, 228, 116], patterns: { checker: C.Blue } },
      // Sector map.
      { rect: [20, 117, 228, 199], ink: C.LightCyan, patterns: { sparse: C.Blue } },
      // Side panel picture.
      { rect: [232, 104, 631, 183], ink: C.Yellow, patterns: { checker: C.Brown } },
    ],
  },
  ...["A", "B", "C", "D", "E", "F", "G", "H", "I", "J"].map((letter) => ({
    name: `viewer-${letter.toLowerCase()}`,
    source: { even: `00${letter}.GX1`, odd: `00${letter}.GX2` },
    base: BRIDGE_TOP.base,
    regions: BRIDGE_TOP.regions,
  })),
  {
    name: "hall-of-fame",
    source: { screen: "00L.GFX" },
    base: {
      ink: C.LightGray,
      paper: C.Black,
      patterns: { checker: C.DarkGray, sparse: C.Blue, hstripe2: C.DarkGray, vstripe2: C.DarkGray, vstripe4thick: C.DarkGray, hstripe4: C.DarkGray, vstripe4: C.DarkGray },
    },
    regions: [
      // Station on the left.
      { rect: [0, 0, 160, 199], ink: C.LightGray, patterns: { checker: C.DarkGray, sparse: C.Blue } },
      // Table.
      { rect: [161, 0, 639, 199], ink: C.LightCyan, patterns: { checker: C.Blue } },
    ],
  },
  {
    name: "ten-forward",
    source: { screen: "00M.GFX" },
    base: {
      ink: C.LightGray,
      paper: C.Black,
      patterns: { checker: C.DarkGray, sparse: C.Blue, hstripe2: C.DarkGray, vstripe2: C.LightBlue, vstripe4thick: C.DarkGray, hstripe4: C.DarkGray, vstripe4: C.DarkGray },
    },
    regions: [
      // Windows with stars.
      { rect: [40, 20, 600, 110], patterns: { vstripe2: C.LightBlue } },
      // Floor.
      { rect: [0, 110, 639, 104 + 96], ink: C.DarkGray, patterns: { checker: C.Brown } },
      // Text panel.
      { rect: [0, 105, 639, 199], ink: C.LightCyan, patterns: { checker: C.Blue, sparse: C.DarkGray } },
    ],
  },
  {
    name: "top-officers",
    source: { screen: "00O.GFX" },
    base: {
      ink: C.LightCyan,
      paper: C.Black,
      patterns: { checker: C.Blue, sparse: C.Blue, hstripe2: C.Blue, vstripe2: C.Blue, vstripe4thick: C.Blue, hstripe4: C.Blue, vstripe4: C.Blue },
    },
    regions: [],
  },
];
