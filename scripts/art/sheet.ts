import { electricBlast, resized } from './blasts.ts';
import { laserHit, LASERS } from './bolts.ts';
import { COMET_COLORS, cometStruck } from './comets.ts';
import { armouredFish, seaBeast } from './creatures.ts';
import { damagedShips } from './damage.ts';
import { emoticonStrips } from './emoticons.ts';
import { basicUrchin, emergingLance, evolvedUrchin, greenLance, LANCE_WIDTHS, PORTAL_FRAMES, portalFrame } from './enemy-fire.ts';
import { energyRing } from './energy-ring.ts';
import { engineFlame, fighter, selectorFlame, type FighterModel } from './fighters.ts';
import { cracklingFireball, fireArc, fireball, fireballBirth, pierce } from './fireball.ts';
import { hangarPanel, takeOffFlame } from './hangar.ts';
import { digits, scoreDigits, scoreShines, timesSign, trackEnergy, trackRest, trackStart } from './hud.ts';
import { evolutionCrystal, wingedHeart } from './items.ts';
import { kofOpening } from './kof-symbol.ts';
import { logo } from './logo.ts';
import { AMBER, CYAN, GREEN, HEAT_TONES, PLASMA } from './palettes.ts';
import { chunks, dots } from './particles.ts';
import { MARGIN, mixed, Pixels, PIXELS_PER_UNIT, sprite, type Sprite } from './pixels.ts';
import { spine } from './projectiles.ts';
import { chargeDashes, DASHES, fillingTubes, glassBurst, liveTubes, reactorBodies, reactorHalo, readyGlint, refusal } from './reactor.ts';
import { rivalDots, rivalShips, smallDigits } from './rivals.ts';
import { medals, nightShade, pauseBars, pointingHand } from './signs.ts';
import { explosion, meteor, skyStars, starLayer, starTile } from './space.ts';
import { starHeart } from './star-heart.ts';
import { letterPieces, letterStreaks } from './story-letters.ts';
import { storyMachines } from './story-machines.ts';
import { storyPlanets } from './story-planets.ts';
import { storyVictims } from './story-victims.ts';

export type Sheet = Record<string, Sprite>;

const frames = <Picture>(count: number, draw: (frame: number) => Picture): Picture[] => Array.from({ length: count }, (_frame, index) => draw(index));

function numbered(name: (index: number) => string, pictures: Pixels[], left = 0, top = 0): Sheet {
  return Object.fromEntries(pictures.map((picture, index) => [`${name(index)}.png`, sprite(picture, left, top)]));
}

const FLIGHT = { scale: 0.76, width: 38, height: 16 };
const IDLE_AND_THRUST = [5, 8, 15, 19] as const;
const LIGHTS = [CYAN, AMBER, PLASMA, GREEN] as const;

type ShipNames = { level: string; icon: (index: number) => string; turning: string };

function shipSheet(model: FighterModel, names: ShipNames): Sheet {
  const level = fighter(model, FLIGHT);
  const icon = fighter(model, { scale: 0.56, width: 28, height: 13 });
  const turning = frames(32, (frame) => fighter(model, { cellsPerUnit: 2, elevation: 34, yaw: frame * 11.25, width: 54, height: 46 }));
  return {
    [`${names.level}.png`]: sprite(level, -1, -1),
    ...numbered((frame) => `flame-${model}-${frame}`, IDLE_AND_THRUST.map((length) => engineFlame(model, length))),
    ...numbered((light) => `light-${model}-${light}`, LIGHTS.map((tones) => level.recolored((color) => mixed(color, tones[5]!, 0.8))), -1, -1),
    ...numbered(names.icon, frames(3, () => icon), 0, 1),
    ...numbered((index) => `damage-${model}-${index}`, damagedShips(icon), 0, 1),
    [`icon-light-${model}.png`]: sprite(icon.recolored((color) => mixed(color, GREEN[4]!, 0.75)), 0, 1),
    ...Object.fromEntries(turning.map((picture, index) => [`${names.turning}-${index}.png`, sprite(picture)])),
  };
}

function creatureSheet(): Sheet {
  return {
    'subchief.png': sprite(armouredFish(0), -2, -1),
    ...numbered((stage) => (stage === 0 ? 'bos' : `bos${stage}`), frames(3, (stage) => seaBeast(stage, 0)), -2, -1),
    'laser0.png': sprite(spine(0), 0, -2),
    ...numbered((frame) => `urchin-${frame}`, frames(4, basicUrchin)),
    ...numbered((index) => `urchin-grown-${index}`, frames(12, (index) => evolvedUrchin(Math.floor(index / 4), index % 4))),
    ...numbered((frame) => `lance-${frame}`, frames(4, greenLance)),
    ...numbered((stage) => `lance-out-${stage}`, frames(LANCE_WIDTHS.length, emergingLance)),
    ...numbered((frame) => `portal-${frame}`, frames(PORTAL_FRAMES, portalFrame)),
  };
}

function weaponSheet(): Sheet {
  const comets = COMET_COLORS.flatMap((_tones, color) => frames(3, (brightness) => cometStruck(color, brightness)));
  return {
    ...numbered((index) => `laser-${index}`, LASERS.flatMap((draw) => frames(4, draw))),
    ...numbered((index) => `laser-hit-${index}`, LASERS.flatMap((_draw, level) => frames(5, (frame) => laserHit(level, frame)))),
    ...numbered((index) => `fireball-${index}`, [...frames(4, fireball), ...frames(4, cracklingFireball)]),
    ...numbered((frame) => `fireball-birth-${frame}`, frames(6, fireballBirth)),
    ...numbered((frame) => `fire-arc-${frame}`, frames(6, fireArc)),
    ...numbered((frame) => `pierce-${frame}`, frames(6, pierce)),
    ...numbered((index) => `e${index}`, comets, 0, -1),
  };
}

const HEART_FRAMES = 12;
const RING_FRAMES = 8;

function effectSheet(): Sheet {
  return {
    ...numbered((index) => `star-heart-${index}`, HEAT_TONES.flatMap((tones) => frames(HEART_FRAMES, (frame) => starHeart(frame, tones)))),
    ...numbered((index) => `ring-${index}`, LIGHTS.flatMap((tones) => frames(RING_FRAMES, (frame) => energyRing(frame, tones)))),
    ...numbered((index) => `ring-lost-${index}`, LIGHTS.slice(0, 3).flatMap((tones) => frames(RING_FRAMES, (frame) => energyRing(frame, tones, true)))),
    ...numbered((index) => `dot-${index}`, dots()),
    ...numbered((index) => `chunk-${index}`, chunks()),
    ...numbered((frame) => `blast-small-${frame}`, frames(10, (frame) => resized(explosion(frame), 0.6))),
    ...numbered((frame) => `blast-great-${frame}`, frames(10, (frame) => resized(explosion(frame), 1.9))),
    ...numbered((frame) => `electric-${frame}`, frames(10, electricBlast)),
    ...numbered((frame) => `electric-small-${frame}`, frames(10, (frame) => resized(electricBlast(frame), 0.6))),
  };
}

function reactorSheet(): Sheet {
  return {
    ...numbered((look) => `reactor-${look}`, reactorBodies()),
    ...numbered((index) => `reactor-filling-${index}`, fillingTubes()),
    ...numbered((index) => `reactor-tube-${index}`, liveTubes()),
    'reactor-halo.png': sprite(reactorHalo()),
    ...numbered((frame) => `reactor-burst-${frame}`, frames(7, glassBurst)),
    ...numbered((frame) => `reactor-glint-${frame}`, frames(6, readyGlint)),
    ...numbered((frame) => `reactor-refusal-${frame}`, frames(6, refusal)),
    ...numbered((charges) => `reactor-charges-${charges}`, frames(DASHES + 2, chargeDashes)),
  };
}

function spaceSheet(): Sheet {
  return {
    'background.png': sprite(starTile(60, 9)),
    'page-stars-far.png': sprite(starLayer(150, 48, ['#2c3060', '#5a5cc8'])),
    'page-stars-near.png': sprite(starLayer(150, 34, ['#8f8fe0', '#dfe6ff'])),
    'page-streaks.png': sprite(starLayer(150, 22, ['#5a5cc8', '#8f8fe0', '#dfe6ff'], 10)),
    ...numbered((frame) => `meteor00${frame}`, frames(6, (frame) => meteor(frame / 6)), -2, -2),
    ...numbered((frame) => `explosion${frame}`, frames(10, explosion), -1, -3),
  };
}

function itemSheet(): Sheet {
  return {
    ...numbered((frame) => `iten${frame}`, frames(5, (frame) => evolutionCrystal(frame / 5)), -2, -1),
    ...numbered((frame) => `life${frame}`, frames(11, (frame) => wingedHeart(frame / 11)), -2, -1),
  };
}

function hudSheet(): Sheet {
  return {
    ...numbered((digit) => `${digit}`, digits()),
    'x.png': sprite(timesSign()),
    'StageBeginer.png': sprite(trackStart()),
    'track-energy.png': sprite(trackEnergy()),
    'track-rest.png': sprite(trackRest()),
    'badge-subchief.png': sprite(resized(armouredFish(0), 0.5)),
    'badge-boss.png': sprite(resized(seaBeast(0, 0).kept((_x, y) => y < 31), 0.45)),
    ...numbered((index) => `medal-${index + 1}`, medals()),
    ...numbered((verdict) => `emoticon-${verdict}`, emoticonStrips()),
    'hand.png': sprite(pointingHand()),
    'pause-bars.png': sprite(pauseBars()),
    'shade.png': sprite(nightShade()),
    ...numbered((index) => `digit-${index}`, scoreDigits()),
    ...numbered((tone) => `score-shine-${tone}`, scoreShines()),
    ...numbered((look) => `rival-${look}`, rivalShips()),
    ...numbered((look) => `rival-dot-${look}`, rivalDots()),
    ...numbered((digit) => `small-digit-${digit}`, smallDigits()),
  };
}

function openingSheet(): Sheet {
  const kof = kofOpening();
  const title = logo();
  return {
    'kof-symbol.png': sprite(kof.symbol),
    ...numbered((slice) => `kof-row-${slice}`, kof.symbolRows),
    ...numbered((frame) => `kof-shine-${frame}`, kof.shine),
    ...numbered((frame) => `kof-line-${frame}`, kof.underline),
    'logo.png': sprite(title.letters),
    ...numbered((slice) => `logo-row-${slice}`, title.letterRows),
    'swoosh.png': sprite(title.swoosh),
    ...numbered((slice) => `swoosh-${slice}`, title.swooshColumns),
    ...numbered((slice) => `swoosh-lit-${slice}`, title.litColumns),
    ...numbered((frame) => `logo-shine-${frame}`, title.shine),
    'logo-glow.png': sprite(title.glow),
    ...numbered((frame) => `selector-flame-${frame}`, frames(4, (frame) => selectorFlame(13 + Math.round(frame * 1.6)))),
    ...numbered((star) => `star-${star}`, skyStars()),
  };
}

function hangarSheet(): Sheet {
  return {
    'hangar-dark.png': sprite(hangarPanel(false), -2, -2),
    'hangar-lit.png': sprite(hangarPanel(true), -2, -2),
    ...numbered((frame) => `take-off-${frame}`, frames(9, (frame) => takeOffFlame((frame + 1) * 7))),
  };
}

function storySheet(): Sheet {
  const families = { ...storyPlanets(), ...storyMachines(), ...storyVictims(), streak: letterStreaks() };
  return Object.assign(
    Object.fromEntries(letterPieces().map((picture, index) => [`story-letter-${index}.png`, sprite(picture, -MARGIN, -MARGIN, PIXELS_PER_UNIT)])),
    ...Object.entries(families).map(([family, pictures]) => numbered((index) => `story-${family}-${index}`, pictures)),
  );
}

export function artSheet(): Sheet {
  return {
    ...shipSheet('heavy', { level: 'Middle', icon: (index) => `${index + 1}lives`, turning: 'hangar-heavy' }),
    ...shipSheet('stealth', { level: 'stealth', icon: (index) => `stealth-icon-${index + 1}`, turning: 'hangar-stealth' }),
    ...creatureSheet(),
    ...weaponSheet(),
    ...effectSheet(),
    ...reactorSheet(),
    ...spaceSheet(),
    ...itemSheet(),
    ...hudSheet(),
    ...openingSheet(),
    ...hangarSheet(),
    ...storySheet(),
  };
}
