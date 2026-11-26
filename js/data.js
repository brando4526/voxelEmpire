// Voxel Empires — game data (units, buildings, technologies, ages, civilizations)
// Ages: 1 = Stone, 2 = Tool, 3 = Bronze, 4 = Iron

export const AGES = [null,
  { id: 1, name: 'Stone Age' },
  { id: 2, name: 'Tool Age' },
  { id: 3, name: 'Bronze Age' },
  { id: 4, name: 'Iron Age' },
];

export const RES = ['food', 'wood', 'gold', 'stone'];

export const PLAYER_COLORS = [
  { name: 'Blue', hex: 0x2f5fd8 },
  { name: 'Red', hex: 0xd02a2a },
  { name: 'Yellow', hex: 0xe8d020 },
  { name: 'Brown', hex: 0x8a5a2b },
  { name: 'Orange', hex: 0xf08a1c },
  { name: 'Green', hex: 0x2fa83a },
  { name: 'Grey', hex: 0x9a9a9a },
  { name: 'Cyan', hex: 0x30c8c8 },
];

const c = (f = 0, w = 0, g = 0, s = 0) => ({ food: f, wood: w, gold: g, stone: s });

// ---------------------------------------------------------------- UNITS
// cls tags drive technology modifiers. speed in tiles/sec, los/range in tiles.
const U = (o) => Object.assign({
  pop: 1, armor: 0, parmor: 0, range: 0, minRange: 0, rof: 1.5, los: 5, splash: 0,
  bonus: null, proj: null, naval: false, time: 25, atkBuildings: 1,
}, o);

export const UNITS = {
  villager: U({ name: 'Villager', cls: ['villager'], cost: c(50), time: 20, hp: 25, atk: 3, speed: 1.1, los: 4, rig: 'human', gear: 'villager' }),

  clubman: U({ name: 'Clubman', cls: ['infantry', 'melee', 'barracks'], cost: c(50), time: 26, hp: 40, atk: 3, speed: 1.2, los: 4, rig: 'human', gear: 'club' }),
  axeman: U({ name: 'Axeman', cls: ['infantry', 'melee', 'barracks'], cost: c(50), time: 26, hp: 50, atk: 5, speed: 1.2, los: 4, rig: 'human', gear: 'axe' }),
  shortSwordsman: U({ name: 'Short Swordsman', cls: ['infantry', 'melee', 'barracks'], cost: c(35, 0, 15), time: 26, hp: 60, atk: 7, armor: 1, speed: 1.2, los: 4, rig: 'human', gear: 'sword1' }),
  broadSwordsman: U({ name: 'Broad Swordsman', cls: ['infantry', 'melee', 'barracks'], cost: c(35, 0, 15), time: 26, hp: 70, atk: 9, armor: 1, speed: 1.2, los: 4, rig: 'human', gear: 'sword2' }),
  longSwordsman: U({ name: 'Long Swordsman', cls: ['infantry', 'melee', 'barracks'], cost: c(35, 0, 15), time: 26, hp: 80, atk: 11, armor: 2, speed: 1.2, los: 4, rig: 'human', gear: 'sword3' }),
  legion: U({ name: 'Legion', cls: ['infantry', 'melee', 'barracks'], cost: c(35, 0, 15), time: 26, hp: 160, atk: 13, armor: 2, speed: 1.2, los: 4, rig: 'human', gear: 'sword4' }),
  slinger: U({ name: 'Slinger', cls: ['infantry', 'ranged', 'barracks'], cost: c(40, 0, 0, 10), time: 24, hp: 25, atk: 2, parmor: 2, range: 4, rof: 1.5, speed: 1.2, los: 6, proj: 'pebble', bonus: { archer: 2, building: 1 }, rig: 'human', gear: 'sling' }),

  bowman: U({ name: 'Bowman', cls: ['archer', 'ranged', 'foot'], cost: c(40, 20), time: 30, hp: 35, atk: 3, range: 5, rof: 1.4, speed: 1.2, los: 7, proj: 'arrow', rig: 'human', gear: 'bow' }),
  improvedBowman: U({ name: 'Improved Bowman', cls: ['archer', 'ranged', 'foot'], cost: c(40, 0, 20), time: 30, hp: 40, atk: 4, range: 6, rof: 1.4, speed: 1.2, los: 8, proj: 'arrow', rig: 'human', gear: 'bow2' }),
  compositeBowman: U({ name: 'Composite Bowman', cls: ['archer', 'ranged', 'foot'], cost: c(40, 0, 20), time: 30, hp: 45, atk: 5, range: 7, rof: 1.4, speed: 1.2, los: 9, proj: 'arrow', rig: 'human', gear: 'bow3' }),
  chariotArcher: U({ name: 'Chariot Archer', cls: ['archer', 'ranged', 'chariot', 'mounted'], cost: c(40, 70), time: 40, hp: 70, atk: 4, range: 7, rof: 1.4, speed: 2.0, los: 10, proj: 'arrow', rig: 'chariot', gear: 'bow' }),
  horseArcher: U({ name: 'Horse Archer', cls: ['archer', 'ranged', 'mounted'], cost: c(50, 0, 70), time: 40, hp: 60, atk: 7, armor: 1, parmor: 2, range: 7, rof: 1.5, speed: 2.0, los: 10, proj: 'arrow', rig: 'horse', gear: 'bow' }),
  heavyHorseArcher: U({ name: 'Heavy Horse Archer', cls: ['archer', 'ranged', 'mounted'], cost: c(50, 0, 70), time: 40, hp: 90, atk: 8, armor: 1, parmor: 2, range: 7, rof: 1.5, speed: 2.0, los: 10, proj: 'arrow', rig: 'horse', gear: 'bow3' }),
  elephantArcher: U({ name: 'Elephant Archer', cls: ['archer', 'ranged', 'elephant', 'mounted'], cost: c(180, 0, 60), time: 50, hp: 600, atk: 5, range: 7, rof: 1.5, speed: 0.8, los: 9, proj: 'arrow', rig: 'elephant', gear: 'bow' }),

  scout: U({ name: 'Scout', cls: ['cavalry', 'melee', 'mounted'], cost: c(100), time: 30, hp: 60, atk: 3, speed: 2.0, los: 10, rig: 'horse', gear: 'spear' }),
  chariot: U({ name: 'Chariot', cls: ['cavalry', 'melee', 'chariot', 'mounted'], cost: c(0, 60, 40), time: 40, hp: 100, atk: 7, speed: 2.0, los: 7, bonus: { priest: 10 }, rig: 'chariot', gear: 'spear' }),
  scytheChariot: U({ name: 'Scythe Chariot', cls: ['cavalry', 'melee', 'chariot', 'mounted'], cost: c(0, 60, 40), time: 40, hp: 137, atk: 9, speed: 2.0, los: 7, splash: 0.6, bonus: { priest: 10 }, rig: 'chariot', gear: 'scythe' }),
  cavalry: U({ name: 'Cavalry', cls: ['cavalry', 'melee', 'mounted'], cost: c(70, 0, 80), time: 40, hp: 150, atk: 8, speed: 2.0, los: 6, rig: 'horse', gear: 'sword2' }),
  heavyCavalry: U({ name: 'Heavy Cavalry', cls: ['cavalry', 'melee', 'mounted'], cost: c(70, 0, 80), time: 40, hp: 150, atk: 10, armor: 1, speed: 2.0, los: 6, rig: 'horse', gear: 'sword3' }),
  cataphract: U({ name: 'Cataphract', cls: ['cavalry', 'melee', 'mounted'], cost: c(70, 0, 80), time: 40, hp: 180, atk: 12, armor: 3, speed: 2.0, los: 6, bonus: { infantry: 4 }, rig: 'horse', gear: 'sword4' }),
  camelRider: U({ name: 'Camel Rider', cls: ['cavalry', 'melee', 'mounted'], cost: c(70, 0, 60), time: 36, hp: 125, atk: 6, speed: 2.0, los: 6, bonus: { cavalry: 4 }, rig: 'camel', gear: 'sword1' }),
  warElephant: U({ name: 'War Elephant', cls: ['elephant', 'melee', 'mounted'], cost: c(170, 0, 40), time: 45, hp: 600, atk: 15, rof: 2, speed: 0.8, los: 5, splash: 1, rig: 'elephant', gear: 'none' }),
  armoredElephant: U({ name: 'Armored Elephant', cls: ['elephant', 'melee', 'mounted'], cost: c(170, 0, 40), time: 45, hp: 600, atk: 18, armor: 1, parmor: 2, rof: 2, speed: 0.8, los: 5, splash: 1, bonus: { building: 20 }, rig: 'elephant', gear: 'armor' }),

  hoplite: U({ name: 'Hoplite', cls: ['infantry', 'melee', 'academy'], cost: c(60, 0, 40), time: 36, hp: 120, atk: 17, armor: 5, speed: 0.9, los: 4, rig: 'human', gear: 'hoplite' }),
  phalanx: U({ name: 'Phalanx', cls: ['infantry', 'melee', 'academy'], cost: c(60, 0, 40), time: 36, hp: 120, atk: 20, armor: 7, speed: 0.9, los: 4, rig: 'human', gear: 'phalanx' }),
  centurion: U({ name: 'Centurion', cls: ['infantry', 'melee', 'academy'], cost: c(60, 0, 40), time: 36, hp: 160, atk: 30, armor: 8, speed: 0.9, los: 4, rig: 'human', gear: 'centurion' }),

  stoneThrower: U({ name: 'Stone Thrower', cls: ['siege'], cost: c(0, 180, 80), time: 60, hp: 75, atk: 50, range: 10, minRange: 2, rof: 5, speed: 0.8, los: 10, splash: 1.0, proj: 'stone', rig: 'catapult', gear: 'none' }),
  catapult: U({ name: 'Catapult', cls: ['siege'], cost: c(0, 180, 80), time: 60, hp: 150, atk: 60, range: 12, minRange: 2, rof: 5, speed: 0.8, los: 12, splash: 1.2, proj: 'stone', rig: 'catapult', gear: 'big' }),
  heavyCatapult: U({ name: 'Heavy Catapult', cls: ['siege'], cost: c(0, 180, 80), time: 60, hp: 150, atk: 60, range: 13, minRange: 2, rof: 5, speed: 0.8, los: 13, splash: 1.6, proj: 'stone', rig: 'catapult', gear: 'heavy' }),
  ballista: U({ name: 'Ballista', cls: ['siege'], cost: c(0, 100, 80), time: 50, hp: 55, atk: 40, range: 9, minRange: 1, rof: 3, speed: 0.8, los: 10, proj: 'bolt', rig: 'ballista', gear: 'none' }),
  helepolis: U({ name: 'Helepolis', cls: ['siege'], cost: c(0, 100, 80), time: 50, hp: 55, atk: 40, range: 10, minRange: 1, rof: 1.5, speed: 0.8, los: 11, proj: 'bolt', rig: 'helepolis', gear: 'none' }),

  priest: U({ name: 'Priest', cls: ['priest'], cost: c(0, 0, 125), time: 50, hp: 25, atk: 0, range: 10, speed: 0.8, los: 11, rig: 'human', gear: 'priest' }),

  fishingBoat: U({ name: 'Fishing Boat', cls: ['ship', 'fishing'], cost: c(0, 50), time: 40, hp: 45, atk: 0, speed: 1.5, los: 6, naval: true, rig: 'ship', gear: 'fishing' }),
  fishingShip: U({ name: 'Fishing Ship', cls: ['ship', 'fishing'], cost: c(0, 50), time: 40, hp: 75, atk: 0, armor: 1, speed: 1.6, los: 6, naval: true, rig: 'ship', gear: 'fishing2' }),
  tradeBoat: U({ name: 'Trade Boat', cls: ['ship', 'trade'], cost: c(0, 100), time: 50, hp: 200, atk: 0, speed: 1.5, los: 6, naval: true, rig: 'ship', gear: 'trade' }),
  merchantShip: U({ name: 'Merchant Ship', cls: ['ship', 'trade'], cost: c(0, 100), time: 50, hp: 250, atk: 0, speed: 1.8, los: 6, naval: true, rig: 'ship', gear: 'trade2' }),
  lightTransport: U({ name: 'Light Transport', cls: ['ship', 'transport'], cost: c(0, 150), time: 50, hp: 150, atk: 0, speed: 1.7, los: 6, naval: true, capacity: 5, rig: 'ship', gear: 'transport' }),
  heavyTransport: U({ name: 'Heavy Transport', cls: ['ship', 'transport'], cost: c(0, 150), time: 50, hp: 200, atk: 0, speed: 1.9, los: 6, naval: true, capacity: 10, rig: 'ship', gear: 'transport2' }),
  scoutShip: U({ name: 'Scout Ship', cls: ['ship', 'warship'], cost: c(0, 135), time: 60, hp: 120, atk: 5, range: 5, rof: 1.5, speed: 1.75, los: 7, proj: 'arrow', naval: true, rig: 'ship', gear: 'war1' }),
  warGalley: U({ name: 'War Galley', cls: ['ship', 'warship'], cost: c(0, 135), time: 60, hp: 160, atk: 8, range: 6, rof: 1.5, speed: 2.0, los: 8, proj: 'arrow', naval: true, rig: 'ship', gear: 'war2' }),
  trireme: U({ name: 'Trireme', cls: ['ship', 'warship'], cost: c(0, 135), time: 60, hp: 200, atk: 12, range: 7, rof: 1.5, speed: 2.0, los: 9, proj: 'arrow', naval: true, rig: 'ship', gear: 'war3' }),
  catapultTrireme: U({ name: 'Catapult Trireme', cls: ['ship', 'warship', 'siege'], cost: c(0, 135, 75), time: 70, hp: 120, atk: 35, range: 9, minRange: 2, rof: 5, speed: 1.5, los: 9, splash: 1.0, proj: 'stone', naval: true, rig: 'ship', gear: 'cat1' }),
  juggernaught: U({ name: 'Juggernaught', cls: ['ship', 'warship', 'siege'], cost: c(0, 135, 75), time: 70, hp: 200, atk: 35, range: 10, minRange: 2, rof: 5, speed: 1.5, los: 10, splash: 1.4, proj: 'stone', naval: true, rig: 'ship', gear: 'cat2' }),
  fireGalley: U({ name: 'Fire Galley', cls: ['ship', 'warship'], cost: c(0, 115, 40), time: 50, hp: 200, atk: 24, range: 0.6, rof: 1.5, speed: 2.0, los: 7, naval: true, rig: 'ship', gear: 'fire' }),

  // Wildlife (gaia)
  gazelle: U({ name: 'Gazelle', cls: ['animal'], cost: c(), hp: 8, atk: 0, speed: 1.6, los: 5, food: 150, rig: 'gazelle', gear: 'none', animal: 'flee' }),
  elephantWild: U({ name: 'Elephant', cls: ['animal'], cost: c(), hp: 45, atk: 8, rof: 2, speed: 0.9, los: 5, food: 300, rig: 'elephantWild', gear: 'none', animal: 'defend' }),
  lion: U({ name: 'Lion', cls: ['animal'], cost: c(), hp: 24, atk: 4, rof: 1.5, speed: 1.6, los: 6, food: 100, rig: 'lion', gear: 'none', animal: 'aggressive' }),
  alligator: U({ name: 'Alligator', cls: ['animal'], cost: c(), hp: 40, atk: 5, rof: 1.5, speed: 0.9, los: 4, food: 150, rig: 'alligator', gear: 'none', animal: 'aggressive' }),
};
for (const [id, u] of Object.entries(UNITS)) u.id = id;

// Unit upgrade lines — a building trains the current level of each line.
export const LINES = {
  villager: ['villager'],
  club: ['clubman', 'axeman'],
  sword: ['shortSwordsman', 'broadSwordsman', 'longSwordsman', 'legion'],
  slinger: ['slinger'],
  bow: ['bowman'],
  impbow: ['improvedBowman', 'compositeBowman'],
  chariotArcher: ['chariotArcher'],
  horseArcher: ['horseArcher', 'heavyHorseArcher'],
  elephantArcher: ['elephantArcher'],
  scout: ['scout'],
  chariot: ['chariot', 'scytheChariot'],
  cavalry: ['cavalry', 'heavyCavalry', 'cataphract'],
  camel: ['camelRider'],
  elephant: ['warElephant', 'armoredElephant'],
  hoplite: ['hoplite', 'phalanx', 'centurion'],
  stoneThrower: ['stoneThrower', 'catapult', 'heavyCatapult'],
  ballista: ['ballista', 'helepolis'],
  priest: ['priest'],
  fishing: ['fishingBoat', 'fishingShip'],
  trade: ['tradeBoat', 'merchantShip'],
  transport: ['lightTransport', 'heavyTransport'],
  war: ['scoutShip', 'warGalley', 'trireme'],
  catTrireme: ['catapultTrireme', 'juggernaught'],
  fireGalley: ['fireGalley'],
  tower: ['watchTower', 'sentryTower', 'guardTower', 'ballistaTower'],
  wall: ['smallWall', 'mediumWall', 'fortification'],
};
export const LINE_OF = {};
for (const [line, ids] of Object.entries(LINES)) ids.forEach((id, i) => { LINE_OF[id] = { line, level: i }; });

// Line availability: age required to train level 0 & extra requirements.
export const LINE_REQ = {
  villager: { age: 1 }, club: { age: 1 }, sword: { age: 3 }, slinger: { age: 2 },
  bow: { age: 2 }, impbow: { age: 2, tech: 'improvedBowman' }, chariotArcher: { age: 3, tech: 'wheel' },
  horseArcher: { age: 4 }, elephantArcher: { age: 4 }, scout: { age: 2 }, chariot: { age: 3, tech: 'wheel' },
  cavalry: { age: 3 }, camel: { age: 3 }, elephant: { age: 3 }, hoplite: { age: 3 },
  stoneThrower: { age: 3 }, ballista: { age: 4 }, priest: { age: 3 },
  fishing: { age: 1 }, trade: { age: 2 }, transport: { age: 1 }, war: { age: 2 }, catTrireme: { age: 4 }, fireGalley: { age: 3 },
  tower: { age: 2, tech: 'watchTowerTech' }, wall: { age: 2, tech: 'smallWallTech' },
};

// ---------------------------------------------------------------- BUILDINGS
const B = (o) => Object.assign({ armor: 0, parmor: 0, los: 4, size: 3, pop: 0, trains: [], research: [], drop: [], atk: 0, range: 0, rof: 2, req: [] }, o);
export const BUILDINGS = {
  townCenter: B({ name: 'Town Center', age: 1, cost: c(0, 200), time: 60, hp: 600, armor: 2, parmor: 2, los: 7, size: 3, pop: 4, trains: ['villager'], research: ['toolAge', 'bronzeAge', 'ironAge', 'wheel'], drop: ['food', 'wood', 'gold', 'stone'] }),
  house: B({ name: 'House', age: 1, cost: c(0, 30), time: 20, hp: 75, size: 2, pop: 4, los: 2 }),
  barracks: B({ name: 'Barracks', age: 1, cost: c(0, 125), time: 30, hp: 350, size: 3, trains: ['club', 'sword', 'slinger'], research: ['axeman', 'broadSwordsman', 'longSwordsman', 'legion', 'logistics'] }),
  granary: B({ name: 'Granary', age: 1, cost: c(0, 120), time: 30, hp: 350, size: 3, drop: ['food'], research: ['watchTowerTech', 'smallWallTech', 'sentryTower', 'mediumWall', 'guardTower', 'fortification', 'ballistaTower'] }),
  storagePit: B({ name: 'Storage Pit', age: 1, cost: c(0, 120), time: 30, hp: 350, size: 3, drop: ['wood', 'gold', 'stone'], research: ['toolworking', 'metalworking', 'metallurgy', 'leatherSoldiers', 'leatherArchers', 'leatherCavalry', 'scaleSoldiers', 'scaleArchers', 'scaleCavalry', 'chainSoldiers', 'chainArchers', 'chainCavalry', 'bronzeShield', 'ironShield'] }),
  dock: B({ name: 'Dock', age: 1, cost: c(0, 100), time: 35, hp: 350, size: 3, drop: ['food'], trains: ['fishing', 'transport', 'trade', 'war', 'fireGalley', 'catTrireme'], research: ['fishingShip', 'merchantShip', 'heavyTransport', 'warGalley', 'trireme', 'juggernaught'], dock: true }),
  archeryRange: B({ name: 'Archery Range', age: 2, cost: c(0, 150), time: 40, hp: 350, size: 3, req: ['barracks'], trains: ['bow', 'impbow', 'chariotArcher', 'horseArcher', 'elephantArcher'], research: ['improvedBowman', 'compositeBowman', 'heavyHorseArcher'] }),
  stable: B({ name: 'Stable', age: 2, cost: c(0, 150), time: 40, hp: 350, size: 3, req: ['barracks'], trains: ['scout', 'chariot', 'cavalry', 'camel', 'elephant'], research: ['heavyCavalry', 'cataphract', 'scytheChariot', 'armoredElephant'] }),
  market: B({ name: 'Market', age: 2, cost: c(0, 150), time: 40, hp: 350, size: 3, req: ['granary'], research: ['domestication', 'plow', 'irrigation', 'woodworking', 'artisanship', 'craftsmanship', 'goldMining', 'stoneMining', 'siegecraft', 'coinage', 'jihad'] }),
  farm: B({ name: 'Farm', age: 2, cost: c(0, 75), time: 15, hp: 50, size: 3, req: ['market'], los: 1, farm: true, walkable: true }),
  watchTower: B({ name: 'Watch Tower', age: 2, cost: c(0, 0, 0, 150), time: 40, hp: 125, armor: 1, parmor: 1, size: 1, los: 8, atk: 3, range: 5, rof: 1.5, tower: true }),
  sentryTower: B({ name: 'Sentry Tower', age: 3, cost: c(0, 0, 0, 150), time: 40, hp: 185, armor: 1, parmor: 2, size: 1, los: 9, atk: 4, range: 6, rof: 1.5, tower: true }),
  guardTower: B({ name: 'Guard Tower', age: 4, cost: c(0, 0, 0, 150), time: 40, hp: 250, armor: 2, parmor: 3, size: 1, los: 10, atk: 6, range: 7, rof: 1.5, tower: true }),
  ballistaTower: B({ name: 'Ballista Tower', age: 4, cost: c(0, 0, 0, 150), time: 40, hp: 250, armor: 2, parmor: 3, size: 1, los: 10, atk: 20, range: 7, rof: 3, tower: true, bolt: true }),
  smallWall: B({ name: 'Small Wall', age: 2, cost: c(0, 0, 0, 5), time: 6, hp: 200, armor: 4, parmor: 4, size: 1, los: 2, wall: true }),
  mediumWall: B({ name: 'Medium Wall', age: 3, cost: c(0, 0, 0, 5), time: 6, hp: 400, armor: 5, parmor: 5, size: 1, los: 2, wall: true }),
  fortification: B({ name: 'Fortification', age: 4, cost: c(0, 0, 0, 5), time: 6, hp: 600, armor: 6, parmor: 6, size: 1, los: 2, wall: true }),
  governmentCenter: B({ name: 'Government Center', age: 3, cost: c(0, 175), time: 50, hp: 350, size: 3, los: 6, research: ['nobility', 'writing', 'architecture', 'aristocracy', 'ballistics', 'alchemy', 'engineering'] }),
  temple: B({ name: 'Temple', age: 3, cost: c(0, 200), time: 50, hp: 350, size: 3, trains: ['priest'], research: ['astrology', 'mysticism', 'polytheism', 'afterlife', 'monotheism', 'fanaticism', 'medicine'] }),
  siegeWorkshop: B({ name: 'Siege Workshop', age: 3, cost: c(0, 200), time: 50, hp: 350, size: 3, req: ['archeryRange'], trains: ['stoneThrower', 'ballista'], research: ['catapult', 'heavyCatapult', 'helepolis'] }),
  academy: B({ name: 'Academy', age: 3, cost: c(0, 200), time: 50, hp: 350, size: 3, req: ['stable'], trains: ['hoplite'], research: ['phalanx', 'centurion'] }),
  wonder: B({ name: 'Wonder', age: 4, cost: c(0, 1000, 1000, 1000), time: 600, hp: 4500, armor: 4, parmor: 4, size: 5, los: 6, wonder: true }),
};
for (const [id, b] of Object.entries(BUILDINGS)) b.id = id;

// What a villager can build, by page.
export const BUILD_MENU = [
  ['house', 'barracks', 'granary', 'storagePit', 'dock', 'farm', 'tower', 'wall'],
  ['archeryRange', 'stable', 'market', 'governmentCenter', 'temple', 'siegeWorkshop', 'academy', 'wonder'],
];

// Age-up requirements: number of distinct buildings from previous age.
export const AGE_BUILDINGS = {
  2: { need: 2, from: ['barracks', 'granary', 'storagePit', 'dock'] },
  3: { need: 2, from: ['archeryRange', 'stable', 'market'] },
  4: { need: 2, from: ['governmentCenter', 'temple', 'siegeWorkshop', 'academy'] },
};

// ---------------------------------------------------------------- TECHNOLOGIES
// effect kinds: {cls, stat, add|mul}, {line, level}, {enableLine}, {gather, mul}, {farm, add}, {flag}, {age}
const T = (o) => Object.assign({ req: [], effects: [] }, o);
const soldiers = ['infantry'], archers = ['archer'], cavalry = ['mounted'];
export const TECHS = {
  toolAge: T({ name: 'Tool Age', age: 1, cost: c(500), time: 120, effects: [{ age: 2 }], desc: 'Advance to the Tool Age.' }),
  bronzeAge: T({ name: 'Bronze Age', age: 2, cost: c(800), time: 140, effects: [{ age: 3 }], desc: 'Advance to the Bronze Age.' }),
  ironAge: T({ name: 'Iron Age', age: 3, cost: c(1000, 0, 800), time: 160, effects: [{ age: 4 }], desc: 'Advance to the Iron Age.' }),
  wheel: T({ name: 'Wheel', age: 3, cost: c(175, 75), time: 75, effects: [{ cls: ['villager'], stat: 'speed', mul: 1.3 }], desc: 'Villagers +30% speed. Enables chariots.' }),

  // Granary
  watchTowerTech: T({ name: 'Watch Tower', age: 2, cost: c(50), time: 10, effects: [{ enableLine: 'tower' }], desc: 'Allows building Watch Towers.' }),
  smallWallTech: T({ name: 'Small Wall', age: 2, cost: c(50), time: 10, effects: [{ enableLine: 'wall' }], desc: 'Allows building walls.' }),
  sentryTower: T({ name: 'Sentry Tower', age: 3, cost: c(120, 0, 0, 50), time: 30, req: ['watchTowerTech'], effects: [{ line: 'tower', level: 1 }], desc: 'Upgrades towers to Sentry Towers.' }),
  mediumWall: T({ name: 'Medium Wall', age: 3, cost: c(180, 0, 0, 100), time: 30, req: ['smallWallTech'], effects: [{ line: 'wall', level: 1 }], desc: 'Upgrades walls to Medium Walls.' }),
  guardTower: T({ name: 'Guard Tower', age: 4, cost: c(300, 0, 0, 100), time: 75, req: ['sentryTower'], effects: [{ line: 'tower', level: 2 }], desc: 'Upgrades towers to Guard Towers.' }),
  fortification: T({ name: 'Fortification', age: 4, cost: c(300, 0, 0, 175), time: 60, req: ['mediumWall'], effects: [{ line: 'wall', level: 2 }], desc: 'Upgrades walls to Fortifications.' }),
  ballistaTower: T({ name: 'Ballista Tower', age: 4, cost: c(1800, 0, 0, 750), time: 150, req: ['guardTower', 'ballistics'], effects: [{ line: 'tower', level: 3 }], desc: 'Upgrades towers to Ballista Towers.' }),

  // Storage Pit
  toolworking: T({ name: 'Toolworking', age: 2, cost: c(100), time: 40, effects: [{ cls: ['melee'], stat: 'atk', add: 2 }], desc: '+2 attack for melee units.' }),
  metalworking: T({ name: 'Metalworking', age: 3, cost: c(200, 0, 120), time: 75, req: ['toolworking'], effects: [{ cls: ['melee'], stat: 'atk', add: 2 }], desc: '+2 attack for melee units.' }),
  metallurgy: T({ name: 'Metallurgy', age: 4, cost: c(300, 0, 180), time: 100, req: ['metalworking'], effects: [{ cls: ['melee'], stat: 'atk', add: 3 }], desc: '+3 attack for melee units.' }),
  leatherSoldiers: T({ name: 'Leather Armor Soldiers', age: 2, cost: c(75), time: 30, effects: [{ cls: soldiers, stat: 'armor', add: 2 }], desc: '+2 armor for infantry.' }),
  leatherArchers: T({ name: 'Leather Armor Archers', age: 2, cost: c(100), time: 30, effects: [{ cls: archers, stat: 'armor', add: 2 }], desc: '+2 armor for archers.' }),
  leatherCavalry: T({ name: 'Leather Armor Cavalry', age: 2, cost: c(125), time: 30, effects: [{ cls: cavalry, stat: 'armor', add: 2 }], desc: '+2 armor for mounted units.' }),
  scaleSoldiers: T({ name: 'Scale Armor Soldiers', age: 3, cost: c(100, 0, 50), time: 50, req: ['leatherSoldiers'], effects: [{ cls: soldiers, stat: 'armor', add: 2 }], desc: '+2 armor for infantry.' }),
  scaleArchers: T({ name: 'Scale Armor Archers', age: 3, cost: c(125, 0, 50), time: 50, req: ['leatherArchers'], effects: [{ cls: archers, stat: 'armor', add: 2 }], desc: '+2 armor for archers.' }),
  scaleCavalry: T({ name: 'Scale Armor Cavalry', age: 3, cost: c(150, 0, 50), time: 50, req: ['leatherCavalry'], effects: [{ cls: cavalry, stat: 'armor', add: 2 }], desc: '+2 armor for mounted units.' }),
  chainSoldiers: T({ name: 'Chain Mail Soldiers', age: 4, cost: c(125, 0, 100), time: 75, req: ['scaleSoldiers'], effects: [{ cls: soldiers, stat: 'armor', add: 2 }], desc: '+2 armor for infantry.' }),
  chainArchers: T({ name: 'Chain Mail Archers', age: 4, cost: c(150, 0, 100), time: 75, req: ['scaleArchers'], effects: [{ cls: archers, stat: 'armor', add: 2 }], desc: '+2 armor for archers.' }),
  chainCavalry: T({ name: 'Chain Mail Cavalry', age: 4, cost: c(175, 0, 100), time: 75, req: ['scaleCavalry'], effects: [{ cls: cavalry, stat: 'armor', add: 2 }], desc: '+2 armor for mounted units.' }),
  bronzeShield: T({ name: 'Bronze Shield', age: 3, cost: c(150, 0, 0, 180), time: 50, effects: [{ cls: soldiers, stat: 'parmor', add: 1 }], desc: '+1 pierce armor for infantry.' }),
  ironShield: T({ name: 'Iron Shield', age: 4, cost: c(200, 0, 0, 320), time: 75, req: ['bronzeShield'], effects: [{ cls: soldiers, stat: 'parmor', add: 1 }], desc: '+1 pierce armor for infantry.' }),

  // Market
  domestication: T({ name: 'Domestication', age: 2, cost: c(200, 50), time: 40, effects: [{ farm: 75 }], desc: 'Farms +75 food.' }),
  plow: T({ name: 'Plow', age: 3, cost: c(250, 75), time: 75, req: ['domestication'], effects: [{ farm: 75 }], desc: 'Farms +75 food.' }),
  irrigation: T({ name: 'Irrigation', age: 4, cost: c(300, 100), time: 100, req: ['plow'], effects: [{ farm: 75 }], desc: 'Farms +75 food.' }),
  woodworking: T({ name: 'Woodworking', age: 2, cost: c(120, 75), time: 40, effects: [{ gather: 'wood', mul: 1.15 }, { cls: ['archer'], stat: 'range', add: 1 }, { cls: ['tower'], stat: 'range', add: 1 }], desc: 'Lumberjacks +15%, archers & towers +1 range.' }),
  artisanship: T({ name: 'Artisanship', age: 3, cost: c(170, 150), time: 60, req: ['woodworking'], effects: [{ gather: 'wood', mul: 1.15 }, { cls: ['archer'], stat: 'range', add: 1 }, { cls: ['tower'], stat: 'range', add: 1 }], desc: 'Lumberjacks +15%, archers & towers +1 range.' }),
  craftsmanship: T({ name: 'Craftsmanship', age: 4, cost: c(240, 200), time: 100, req: ['artisanship'], effects: [{ gather: 'wood', mul: 1.15 }, { cls: ['archer'], stat: 'range', add: 1 }, { cls: ['tower'], stat: 'range', add: 1 }], desc: 'Lumberjacks +15%, archers & towers +1 range.' }),
  goldMining: T({ name: 'Gold Mining', age: 2, cost: c(120, 100), time: 50, effects: [{ gather: 'gold', mul: 1.25 }], desc: 'Gold miners +25%.' }),
  stoneMining: T({ name: 'Stone Mining', age: 2, cost: c(100, 0, 0, 50), time: 30, effects: [{ gather: 'stone', mul: 1.25 }], desc: 'Stone miners +25%.' }),
  siegecraft: T({ name: 'Siegecraft', age: 4, cost: c(190, 0, 0, 100), time: 75, req: ['stoneMining'], effects: [{ gather: 'stone', mul: 1.25 }, { cls: ['villager'], stat: 'atkBuildings', mul: 3 }], desc: 'Stone miners +25%, villagers effective vs buildings.' }),
  coinage: T({ name: 'Coinage', age: 4, cost: c(200, 0, 100), time: 60, req: ['goldMining'], effects: [{ gather: 'gold', mul: 1.25 }], desc: 'Gold miners +25%.' }),
  jihad: T({ name: 'Jihad', age: 4, cost: c(120, 0, 120), time: 60, effects: [{ cls: ['villager'], stat: 'atk', add: 7 }, { cls: ['villager'], stat: 'hp', add: 40 }, { cls: ['villager'], stat: 'speed', mul: 1.2 }, { gather: 'all', mul: 0.75 }], desc: 'Villagers become fighters; gathering -25%.' }),

  // Government Center
  nobility: T({ name: 'Nobility', age: 3, cost: c(175, 0, 120), time: 70, effects: [{ cls: ['mounted'], stat: 'hp', mul: 1.15 }], desc: 'Mounted units +15% HP.' }),
  writing: T({ name: 'Writing', age: 3, cost: c(200, 0, 75), time: 60, effects: [{ flag: 'sharedVision' }], desc: 'Share line of sight with allies.' }),
  architecture: T({ name: 'Architecture', age: 3, cost: c(150, 175), time: 75, effects: [{ cls: ['building'], stat: 'hp', mul: 1.2 }, { flag: 'fastBuild' }], desc: 'Buildings +20% HP, built 33% faster.' }),
  logistics: T({ name: 'Logistics', age: 3, cost: c(180, 0, 100), time: 60, effects: [{ cls: ['barracks'], stat: 'pop', mul: 0.5 }], desc: 'Barracks units count as half population.' }),
  aristocracy: T({ name: 'Aristocracy', age: 4, cost: c(175, 0, 150), time: 60, effects: [{ cls: ['academy'], stat: 'speed', mul: 1.25 }], desc: 'Academy units +25% speed.' }),
  ballistics: T({ name: 'Ballistics', age: 4, cost: c(200, 0, 50), time: 60, effects: [{ flag: 'ballistics' }], desc: 'Ranged units lead moving targets.' }),
  alchemy: T({ name: 'Alchemy', age: 4, cost: c(250, 0, 200), time: 75, effects: [{ cls: ['ranged'], stat: 'atk', add: 1 }, { cls: ['tower'], stat: 'atk', add: 1 }], desc: '+1 missile attack.' }),
  engineering: T({ name: 'Engineering', age: 4, cost: c(200, 100), time: 60, effects: [{ cls: ['siege'], stat: 'range', add: 2 }], desc: 'Siege weapons +2 range.' }),

  // Temple
  astrology: T({ name: 'Astrology', age: 3, cost: c(0, 0, 150), time: 50, effects: [{ cls: ['priest'], stat: 'convert', mul: 1.3 }], desc: 'Conversion +30%.' }),
  mysticism: T({ name: 'Mysticism', age: 3, cost: c(0, 0, 120), time: 50, effects: [{ cls: ['priest'], stat: 'hp', mul: 2 }], desc: 'Priests HP doubled.' }),
  polytheism: T({ name: 'Polytheism', age: 3, cost: c(120, 0, 120), time: 50, effects: [{ cls: ['priest'], stat: 'speed', mul: 1.4 }], desc: 'Priests +40% speed.' }),
  afterlife: T({ name: 'Afterlife', age: 4, cost: c(0, 0, 275), time: 75, effects: [{ cls: ['priest'], stat: 'range', add: 3 }], desc: 'Priests +3 range.' }),
  monotheism: T({ name: 'Monotheism', age: 4, cost: c(0, 0, 350), time: 100, effects: [{ flag: 'monotheism' }], desc: 'Priests can convert priests & buildings.' }),
  fanaticism: T({ name: 'Fanaticism', age: 4, cost: c(150, 0, 150), time: 75, effects: [{ cls: ['priest'], stat: 'rejuv', mul: 1.5 }], desc: 'Priests rejuvenate 50% faster.' }),
  medicine: T({ name: 'Medicine', age: 3, cost: c(0, 0, 150), time: 50, effects: [{ cls: ['priest'], stat: 'heal', mul: 3 }], desc: 'Priests heal 3x faster.' }),

  // Unit upgrades
  axeman: T({ name: 'Axeman', age: 2, cost: c(100), time: 40, effects: [{ line: 'club', level: 1 }], desc: 'Upgrade Clubmen to Axemen.' }),
  broadSwordsman: T({ name: 'Broad Swordsman', age: 3, cost: c(140, 0, 50), time: 60, effects: [{ line: 'sword', level: 1 }], desc: 'Upgrade swordsmen.' }),
  longSwordsman: T({ name: 'Long Swordsman', age: 4, cost: c(160, 0, 50), time: 70, req: ['broadSwordsman'], effects: [{ line: 'sword', level: 2 }], desc: 'Upgrade swordsmen.' }),
  legion: T({ name: 'Legion', age: 4, cost: c(1400, 0, 600), time: 120, req: ['longSwordsman'], effects: [{ line: 'sword', level: 3 }], desc: 'Upgrade swordsmen to Legion.' }),
  improvedBowman: T({ name: 'Improved Bowman', age: 2, cost: c(140, 80), time: 60, effects: [{ enableLine: 'impbow' }], desc: 'Allows training Improved Bowmen.' }),
  compositeBowman: T({ name: 'Composite Bowman', age: 3, cost: c(180, 0, 100), time: 75, req: ['improvedBowman'], effects: [{ line: 'impbow', level: 1 }], desc: 'Upgrade to Composite Bowmen.' }),
  heavyHorseArcher: T({ name: 'Heavy Horse Archer', age: 4, cost: c(1750, 0, 800), time: 100, effects: [{ line: 'horseArcher', level: 1 }], desc: 'Upgrade Horse Archers.' }),
  heavyCavalry: T({ name: 'Heavy Cavalry', age: 4, cost: c(350, 0, 125), time: 75, effects: [{ line: 'cavalry', level: 1 }], desc: 'Upgrade Cavalry.' }),
  cataphract: T({ name: 'Cataphract', age: 4, cost: c(2000, 0, 850), time: 120, req: ['heavyCavalry'], effects: [{ line: 'cavalry', level: 2 }], desc: 'Upgrade to Cataphracts.' }),
  scytheChariot: T({ name: 'Scythe Chariot', age: 4, cost: c(0, 1200, 800), time: 100, req: ['wheel'], effects: [{ line: 'chariot', level: 1 }], desc: 'Upgrade Chariots.' }),
  armoredElephant: T({ name: 'Armored Elephant', age: 4, cost: c(1000, 0, 1500), time: 100, effects: [{ line: 'elephant', level: 1 }], desc: 'Upgrade War Elephants.' }),
  phalanx: T({ name: 'Phalanx', age: 4, cost: c(300, 0, 100), time: 75, effects: [{ line: 'hoplite', level: 1 }], desc: 'Upgrade Hoplites.' }),
  centurion: T({ name: 'Centurion', age: 4, cost: c(1800, 0, 700), time: 120, req: ['phalanx'], effects: [{ line: 'hoplite', level: 2 }], desc: 'Upgrade to Centurions.' }),
  catapult: T({ name: 'Catapult', age: 4, cost: c(300, 250), time: 75, effects: [{ line: 'stoneThrower', level: 1 }], desc: 'Upgrade Stone Throwers.' }),
  heavyCatapult: T({ name: 'Heavy Catapult', age: 4, cost: c(1800, 950), time: 120, req: ['catapult'], effects: [{ line: 'stoneThrower', level: 2 }], desc: 'Upgrade Catapults.' }),
  helepolis: T({ name: 'Helepolis', age: 4, cost: c(1500, 1000), time: 100, effects: [{ line: 'ballista', level: 1 }], desc: 'Upgrade Ballistas.' }),
  fishingShip: T({ name: 'Fishing Ship', age: 2, cost: c(50, 100), time: 40, effects: [{ line: 'fishing', level: 1 }], desc: 'Upgrade fishing boats.' }),
  merchantShip: T({ name: 'Merchant Ship', age: 3, cost: c(200, 75), time: 60, effects: [{ line: 'trade', level: 1 }], desc: 'Upgrade trade boats.' }),
  heavyTransport: T({ name: 'Heavy Transport', age: 3, cost: c(150, 125), time: 60, effects: [{ line: 'transport', level: 1 }], desc: 'Upgrade transports (capacity 10).' }),
  warGalley: T({ name: 'War Galley', age: 3, cost: c(150, 75), time: 60, effects: [{ line: 'war', level: 1 }], desc: 'Upgrade Scout Ships.' }),
  trireme: T({ name: 'Trireme', age: 4, cost: c(250, 200), time: 75, req: ['warGalley'], effects: [{ line: 'war', level: 2 }], desc: 'Upgrade War Galleys.' }),
  juggernaught: T({ name: 'Juggernaught', age: 4, cost: c(2000, 900), time: 120, effects: [{ line: 'catTrireme', level: 1 }], desc: 'Upgrade Catapult Triremes.' }),
};
for (const [id, t] of Object.entries(TECHS)) t.id = id;

// ---------------------------------------------------------------- CIVILIZATIONS
export const CIVS = {
  greek: {
    name: 'Greek', style: 'greek',
    bonus: ['Academy units +30% speed', 'War ships +30% speed'],
    effects: [{ cls: ['academy'], stat: 'speed', mul: 1.3 }, { cls: ['warship'], stat: 'speed', mul: 1.3 }],
    disabled: new Set(['chariotArcher', 'chariot', 'elephantArcher', 'elephant', 'horseArcher', 'camel', 'scytheChariot', 'armoredElephant', 'heavyHorseArcher', 'fireGalley', 'jihad', 'medicine', 'afterlife']),
  },
  egyptian: {
    name: 'Egyptian', style: 'egyptian',
    bonus: ['Gold miners +20%', 'Chariots +33% HP', 'Priests +3 range'],
    effects: [{ gather: 'gold', mul: 1.2 }, { cls: ['chariot'], stat: 'hp', mul: 1.33 }, { cls: ['priest'], stat: 'range', add: 3 }],
    disabled: new Set(['legion', 'centurion', 'phalanx', 'cataphract', 'heavyCavalry', 'helepolis', 'juggernaught', 'heavyHorseArcher', 'ballistaTower', 'fortification', 'craftsmanship', 'aristocracy', 'camel', 'logistics']),
  },
};

// Gathering rates (resource/sec) & carry capacity
export const GATHER = {
  forage: 0.6, hunt: 0.8, farm: 0.52, wood: 0.55, gold: 0.5, stone: 0.5, fish: 0.55, boat: 0.6,
};
export const CARRY = 10;
export const BOAT_CARRY = 15;

export const RESOURCE_TYPES = {
  tree: { res: 'wood', amount: 75, gather: 'wood' },
  palm: { res: 'wood', amount: 75, gather: 'wood' },
  pine: { res: 'wood', amount: 75, gather: 'wood' },
  bush: { res: 'food', amount: 150, gather: 'forage' },
  gold: { res: 'gold', amount: 400, gather: 'gold' },
  stone: { res: 'stone', amount: 250, gather: 'stone' },
  fish: { res: 'food', amount: 250, gather: 'fish', water: true },
  carcass: { res: 'food', amount: 150, gather: 'hunt' },
};

export const START_RES = {
  low: { name: 'Low', food: 200, wood: 200, gold: 0, stone: 150 },
  medium: { name: 'Medium', food: 500, wood: 500, gold: 0, stone: 150 },
  high: { name: 'High', food: 1000, wood: 1000, gold: 0, stone: 150 },
  deathmatch: { name: 'Deathmatch', food: 20000, wood: 20000, gold: 10000, stone: 5000 },
};

export const MAP_SIZES = {
  small: { name: 'Small', n: 72 },
  medium: { name: 'Medium', n: 96 },
  large: { name: 'Large', n: 120 },
  veryLarge: { name: 'Very Large', n: 144 },
};

export const MAP_TYPES = {
  land: { name: 'Inland' },
  river: { name: 'River Crossing' },
  islands: { name: 'Team Islands' },
};

export function costStr(cost) {
  const parts = [];
  if (cost.food) parts.push(cost.food + ' food');
  if (cost.wood) parts.push(cost.wood + ' wood');
  if (cost.gold) parts.push(cost.gold + ' gold');
  if (cost.stone) parts.push(cost.stone + ' stone');
  return parts.join(', ');
}
