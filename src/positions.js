// Fighting positions: hand-placed groups of cover that break up the open ground and give both sides somewhere to go.
// Pure data. map.js places them after everything else, so the older layout and its random numbers stay as they were.

// Size of one piece lying along x: length, depth, height, colour, and how many repeat units make up the length.
const SB = 0x8d7c57, CR = 0x5a6a3c;
export const PIECES = {
  twall2: ['twall', 3.0, .5, 3.0, 0x9a988f], twall3: ['twall', 4.5, .5, 3.0, 0x9a988f],
  planter: ['planter', 3.2, 1.3, 1.15, 0x7d7a6f], pallet: ['pallet', 1.3, 1.3, 1.25, 0xa9a08c],
  kiosk: ['kiosk', 3.2, 2.4, 2.8, 0x6d6a5c], shelter: ['shelter', 4.8, .34, 2.5, 0x5f6568], truck: ['truck', 7.2, 2.5, 2.9, 0x55603f],
  bags: ['sandbag', 4, .9, 1.0, SB], bags3: ['sandbag', 3, .9, 1.0, SB], hesco: ['hesco', 3, 1.5, 1.4, 0x9a8a63], hesco1: ['hesco', 1.5, 1.5, 1.4, 0x9a8a63],
  barrier: ['barrier', 2.4, .6, .95, 0x9c9c96], block: ['block', 2.2, .9, 1.2, 0x8f908a], crate: ['crate', 1.1, 1.1, 1.1, CR],
  container: ['container', 6, 2.4, 2.6, 0x7a3b2e], blue: ['container', 6, 2.4, 2.6, 0x2f5a6b],
};

// A group is a list of [piece, x, z, turned by 90 degrees]. In its own space it faces north, towards -z.
const GROUPS = {
  // Sandbags on three sides, open at the back
  nest: [['bags', 0, -1.9], ['bags3', -2.45, .1, 1], ['bags3', 2.45, .1, 1]],
  // A short wall with a low wing: one place to stand, one to kneel
  corner: [['twall3', 0, 0], ['hesco', 4.1, .4], ['pallet', -3.4, 1.6]],
  // Staggered obstacles across a road, wide enough apart to run through
  chicane: [['twall3', -3.9, -3.2], ['hesco', 3.6, -3.4], ['barrier', 1.3, 2.2], ['barrier', 3.9, 2.2], ['bags', -4.2, 3.1]],
  convoy: [['truck', 0, 0], ['pallet', 5.2, .5], ['hesco1', -5.4, -.4]],
  garden: [['planter', -2.7, -2.4], ['planter', 2.7, -2.4], ['planter', -4.6, 2.2, 1], ['planter', 4.6, 2.2, 1]],
  hedge: [['planter', -1.6, 0], ['planter', 1.6, 0]],
  stall: [['kiosk', 0, 0], ['pallet', 2.7, .4], ['crate', -2.4, .6]],
  alley: [['container', 0, -3.4], ['blue', 1.2, 3.4], ['crate', 4.1, -3.0]],
  stores: [['pallet', -1.0, 0], ['pallet', .3, .1], ['crate', 1.9, -.2]],
  stop: [['shelter', 0, 0]], wall: [['twall3', 0, 0]], half: [['twall2', 0, 0]], blocks: [['block', -2, 0], ['block', 1.6, .8]],
};

// [group, x, z, quarter turns]. North is -z. The lane from the command post to City Hall (|x| < 5) stays open.
const PLACES = [
  // The park around the command post: a broken ring at 20 m, then a second at 35 to 50 m
  ['corner', -17, -3, 0], ['wall', 12.5, -8.2, 0], ['nest', 31, 6, 1], ['nest', -29, 11, 3], ['corner', 24, 22, 1], ['wall', -23, 23, 1],
  ['hedge', -8, 1.5, 0], ['hedge', 10.5, .5, 0], ['stores', -14, 16, 0], ['stores', 15, 14.5, 1], ['hedge', 2, 36.5, 0], ['wall', -20, 38, 0], ['corner', 20, 37, 2],
  ['corner', -46, 0, 1], ['stall', 47, -3, 0], ['garden', -48, 22, 1], ['garden', 50, 21, 1], ['wall', 38, -3, 1], ['half', -36, -5, 0], ['blocks', 37, 34, 0], ['stall', -35, 34, 2],
  // City Hall Square
  ['garden', -20, -40, 0], ['garden', 22, -38, 0], ['wall', -9, -52, 0], ['corner', 11, -53, 0], ['stall', -40, -47, 0], ['corner', 41, -48, 2], ['nest', -33.5, -31.4, 0], ['nest', 34, -30, 0],
  ['hedge', -52, -40, 1], ['hedge', 54, -42, 1], ['half', -11, -34, 1], ['half', 12, -44, 1], ['stores', 0, -47, 0], ['corner', -6, -70, 0], ['corner', 6, -84, 2], ['wall', -9, -97, 0], ['corner', 20, -98, 0],
  ['garden', -34, -98, 0], ['garden', 42, -98, 0],
  // Shizheng N 2nd Rd and Shizheng Rd, in front of and behind the park
  ['convoy', -29, -22.5, 0], ['stop', 30, -14.5, 2], ['stop', -44, -14.4, 2], ['chicane', 48, -20, 1], ['chicane', -50, -20, 1], ['wall', 5, -25, 1],
  ['convoy', 33, 47, 2], ['stop', -30, 44, 0], ['stop', 45, 44, 0], ['chicane', -48, 50, 1], ['wall', 8, 54.5, 0], ['blocks', -12, 49, 1], ['half', 20, 50.5, 1],
  ['chicane', 104, -20, 1], ['chicane', -108, -20, 1], ['chicane', 104, 50, 1], ['chicane', -108, 50, 1], ['convoy', 132, -21, 0], ['convoy', -135, 50, 0],
  // Theatre square
  ['garden', -20, 73, 0], ['garden', 20, 71, 0], ['stall', -46, 72, 0], ['stall', 41, 80, 2], ['corner', 3, 82, 0], ['nest', -33, 81, 0], ['nest', 34, 66, 0], ['wall', 4, 66, 0], ['hedge', -8, 83.5, 0], ['wall', 52, 72, 1], ['corner', -54, 84, 1],
  // Henan Rd and Huizhong Rd, on either side of the park
  ['chicane', -70, 2, 0], ['chicane', 70, 6, 0], ['chicane', -70, -48, 0], ['chicane', 70, -52, 0], ['convoy', -72, 26, 1], ['convoy', 72.5, 29, 1], ['convoy', 67.5, -78, 1], ['chicane', -70, -92, 0], ['chicane', -70, 82, 0], ['chicane', 70, 84, 0], ['chicane', -70, 124, 0], ['chicane', 70, 126, 0],
  // Taiwan Blvd
  ['convoy', -52, -117, 0], ['convoy', 22, -131, 0], ['convoy', 66, -116.5, 0], ['chicane', -20, -117, 1], ['chicane', 4, -133.5, 1], ['chicane', -76, -133, 1], ['alley', -98, -117.5, 0], ['alley', 92, -132.5, 0], ['chicane', 45, -117, 1], ['stop', -36, -111.5, 0], ['stop', 30, -111.5, 0],
  // The outer roads
  ['chicane', 160, -28, 0], ['chicane', 160, 36, 0], ['chicane', 160, 72, 0], ['chicane', -160, -28, 0], ['chicane', -160, 36, 0], ['chicane', -160, 72, 0], ['chicane', -60, 160, 1], ['chicane', 64, 160, 1], ['chicane', 0, 160, 1],
  // Side streets
  ['blocks', -119, 24, 0], ['stores', -119, 100, 0], ['blocks', 113.5, 24, 0], ['stores', 113.5, 100, 0], ['half', 113, -70, 0], ['wall', -115, -65.5, 1],
];

// Every piece in world space, as { type, x, z, w, d, h, color, group }
export function positions() {
  return PLACES.flatMap(([name, gx, gz, turns], group) => GROUPS[name].map(([piece, px, pz, turned = 0]) => {
    const [type, long, deep, h, color] = PIECES[piece], c = [1, 0, -1, 0][turns & 3], s = [0, 1, 0, -1][turns & 3], across = (turns + turned) & 1;
    return { type, x: gx + px * c - pz * s, z: gz + px * s + pz * c, w: across ? deep : long, d: across ? long : deep, h, color, group, name };
  }));
}
