// Every tunable number lives here. Feel, pacing, and difficulty are matters of taste; these are provisional defaults.

export const PLAYER = {
  hp: 100,
  walk: 5.2, sprint: 8.2, crouch: 2.6, adsMul: 0.65,
  jump: 7.2, gravity: 22,
  eye: 1.65, eyeCrouch: 1.0, radius: 0.4,
  lowerTime: .22, riseTime: .28, fastRiseTime: .20, landTime: .24,
  stepWalk: 1.82, stepLow: 1.32, stepRun: 2.22,
  regenRate: 4,
  grenades: 3, maxGrenades: 4,
};

export const WEAPONS = [
  { id: 'm16', name: 'M16 Rifle', mag: 30, reserve: 180, maxReserve: 300, auto: true,
    interval: 0.085, dmg: 27, head: 2.4, spread: 0.011, recoil: 0.012, reload: 2.0, range: 300 },
  { id: 'm9', name: 'Beretta 92', mag: 15, reserve: Infinity, maxReserve: Infinity, auto: false,
    interval: 0.16, dmg: 36, head: 2.2, spread: 0.008, recoil: 0.02, reload: 1.3, range: 120 },
  // price: bought in the shop instead of owned from the start. scope: full-screen scope overlay when aiming.
  // supply: rounds added by each supply crate. Number keys follow the order of this list.
  { id: 'm24', name: 'M24 Sniper', price: 2000, mag: 5, reserve: 20, maxReserve: 30, auto: false,
    interval: 1.25, dmg: 230, head: 2.5, spread: 0.035, adsSpread: 0, recoil: 0.045, reload: 2.8, range: 400, scope: true, zoomFov: 16, supply: 10 },
  { id: 'deagle', name: 'Desert Eagle', price: 1200, mag: 7, reserve: 36, maxReserve: 60, auto: false,
    interval: 0.38, dmg: 95, head: 2.2, spread: 0.01, recoil: 0.04, reload: 2.0, range: 150, supply: 14 },
];

// Shop stock. Kill rewards are ENEMY_TYPES[].score plus RULES.headBonus for a headshot.
export const SHOP = [
  { id: 'm24', type: 'weapon', weapon: 'm24', name: 'M24 Sniper Rifle', desc: 'Bolt action, 5 rounds. One shot drops most infantry. Key 3.', price: 2000 },
  { id: 'm24ammo', type: 'ammo', weapon: 'm24', amount: 10, name: 'Sniper Ammo', desc: '+10 rounds for the M24.', price: 400 },
  { id: 'deagle', type: 'weapon', weapon: 'deagle', name: 'Desert Eagle', desc: 'Seven heavy rounds. Two body shots or one headshot per rifleman. Key 4.', price: 1200 },
  { id: 'deagleammo', type: 'ammo', weapon: 'deagle', amount: 14, name: 'Desert Eagle Ammo', desc: '+14 rounds for the Desert Eagle.', price: 250 },
  { id: 'grenade', type: 'grenade', amount: 1, name: 'Grenade', desc: 'One frag grenade. You can carry four.', price: 300 },
  { id: 'medkit', type: 'med', amount: 50, name: 'Medkit', desc: 'Restores 50 health on the spot.', price: 350 },
];

export const GRENADE = { fuse: 2.2, radius: 9, dmg: 170, selfMul: 0.4, throwSpeed: 17 };

export const ENEMY_TYPES = {
  rifle:   { name: 'Rifleman',       hp: 100, speed: 3.3, run: 1.6, range: 55, pref: 26, dmg: 6, acc: 0.42, react: 0.7, burst: 3, rof: 0.14, pause: 1.3, scale: 1,    color: 0x7f9662, score: 100 },
  assault: { name: 'Assault trooper',hp: 75,  speed: 5.6, run: 1.15, range: 30, pref: 9,  dmg: 5, acc: 0.50, react: 0.4, burst: 5, rof: 0.09, pause: 0.9, scale: 0.95, color: 0x6b8ba8, score: 120 },
  heavy:   { name: 'Heavy gunner',   hp: 340, speed: 2.1, run: 1.5, range: 60, pref: 30, dmg: 8, acc: 0.38, react: 1.0, burst: 9, rof: 0.10, pause: 1.8, scale: 1.25, color: 0x5d6452, score: 300 },
  drone:   { name: 'Kamikaze drone', hp: 35,  speed: 7.5, dive: 14, range: 32, dmg: 38, scale: 1, color: 0x25272b, score: 150 },
};

export const RULES = {
  dropAmmo: 0.3, dropMed: 0.10,
  ammoPickup: 30, medPickup: 25,
  supplyAmmo: 180, supplyHeal: 60, supplyGrenades: 2,
  headBonus: 50,
  // Funds at the start of a campaign. Enough to try every weapon at once; lower it to make players earn them.
  startMoney: 10000,
  // One dial for how well every enemy shoots: 1 is the original accuracy, lower is easier. It multiplies ENEMY_TYPES[].acc.
  enemyAccuracy: 0.6,
};

// How enemies think (src/tactics.js). Distances in metres, times in seconds, angles in radians.
export const TACTICS = {
  squad: 4, formUp: 14,            // soldiers per squad, and how long a new squad waits for more
  shooters: 5,                     // how many may fire at once from cover; each difficulty has its own number
  dash: 22, advance: 14, reach: 1.15, // longest run between two places, and how much closer each one brings them; beyond pref * reach they do not linger
  flankAngle: 1.5,                 // how far round the side a flanking team goes
  hide: [.6, 1.5],                 // time behind cover between two looks
  bursts: 2,                       // fewest bursts fired per look; one more half of the time
  suppress: 6, lost: 7, giveUp: 24, // seconds without a sighting: stop firing at the last place, start searching, give up
  impatient: 8,                    // seconds behind cover without seeing the player before closing in regardless
  touch: 3.5, hearingError: .12, gunshot: 95, footsteps: 15, radio: 55,
  crouchSight: .6,                 // a crouching player is noticed at this share of the usual distance, until found
  nearMiss: 1.3, fallBack: .4, lastFew: 3,
};

// dirs: N = Taiwan Blvd, E = Wenxin Rd, W = Huilai Rd, S = Shizheng S 1st Rd
export const WAVES = [
  { name: 'First Contact', dirs: ['N'], units: { rifle: 8 },
    radio: 'The Rooks are coming through City Hall from the north. Bus 6 is still picking up passengers.' },
  { name: 'Cross Streets', dirs: ['E', 'W'], units: { rifle: 10, assault: 4 },
    radio: 'More Rooks on Wenxin and Huilai. They’re closing in from both sides of the park.' },
  { name: 'Drone Swarm', dirs: ['S', 'N'], units: { drone: 7, rifle: 8 },
    radio: 'Drones over the theater. The driver just called in. Everyone’s aboard and the bus is moving.' },
  { name: 'Roadblock', dirs: ['N', 'E'], units: { heavy: 3, rifle: 10, assault: 4 },
    radio: 'Armored Rooks at the north and east entrances. A roadblock has forced Bus 6 onto a detour.' },
  { name: 'Surrounded', dirs: ['N', 'E', 'W', 'S'], units: { rifle: 14, assault: 6, drone: 6, heavy: 2 },
    radio: 'The Rooks have surrounded the park. We can see the bus again. It’s almost at the bridge.' },
  { name: 'Last Crossing', dirs: ['N', 'E', 'W', 'S'], units: { rifle: 18, assault: 8, drone: 8, heavy: 4 },
    radio: 'Bus 6 is on the bridge. One last wave. Keep the road open until the driver calls us back.' },
];

export const STORY = {
  intro: 'City Hall, this is Dispatch. Bus 6 needs more time. Hold the park.',
  supply: 'Supplies are waiting behind the sandbags at the park post.',
  win: 'A voice crackles over the radio. “Bus 6 to City Hall. We’re across. Everyone’s safe.”',
  loss: 'The Rooks overran the park. Dispatch lost contact with Bus 6.',
};

export function expandWave(wave, rng = Math.random) {
  const list = [];
  for (const [type, n] of Object.entries(wave.units)) {
    for (let i = 0; i < n; i++) list.push({ type, dir: wave.dirs[Math.floor(rng() * wave.dirs.length)] });
  }
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}
