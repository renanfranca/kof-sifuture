import { comet, COMET_COLORS } from './comets.ts';
import { armouredFish, seaBeast } from './creatures.ts';
import { engineFlame, fighter, selectorFlame, type FighterModel } from './fighters.ts';
import { flash, hangarPanel, takeOffFlame } from './hangar.ts';
import { digits, timesSign, trackStart, trackTile } from './hud.ts';
import { collectedSparkle, evolutionCrystal, missile, wingedHeart } from './items.ts';
import { kofOpening } from './kof-symbol.ts';
import { logo } from './logo.ts';
import { Pixels, sprite, type Sprite } from './pixels.ts';
import { blasterFlight, blasterShock, laser, laserImpact, plasmaBall, spine, venomBlast } from './projectiles.ts';
import { explosion, meteor, shatteredMeteor, skyStars, starTile } from './space.ts';

export type Sheet = Record<string, Sprite>;

const frames = <Picture>(count: number, draw: (frame: number) => Picture): Picture[] => Array.from({ length: count }, (_frame, index) => draw(index));

function numbered(name: (index: number) => string, pictures: Pixels[], left = 0, top = 0): Sheet {
  return Object.fromEntries(pictures.map((picture, index) => [`${name(index)}.png`, sprite(picture, left, top)]));
}

function thrusting(model: FighterModel, ship: Pixels, flameLength: number): Sprite {
  const width = ship.width + flameLength - 1;
  const picture = new Pixels(width, ship.height).paste(engineFlame(model, flameLength), 0, 1).paste(ship, flameLength - 1, 0);
  return sprite(picture, -flameLength, -1);
}

type ShipNames = { level: string; thrust: string; icon: (index: number) => string; turning: string };

function shipSheet(model: FighterModel, names: ShipNames): Sheet {
  const level = fighter(model);
  const icon = fighter(model, { scale: 0.56, width: 28, height: 13 });
  const turning = frames(32, (frame) => fighter(model, { cellsPerUnit: 2, elevation: 34, yaw: frame * 11.25, width: 54, height: 46 }));
  return {
    [`${names.level}.png`]: sprite(level, -1, -1),
    [`${names.thrust}.png`]: thrusting(model, level, 7),
    ...numbered(names.icon, frames(3, () => icon), 0, 1),
    ...Object.fromEntries(turning.map((picture, index) => [`${names.turning}-${index}.png`, sprite(picture)])),
  };
}

function creatureSheet(): Sheet {
  return {
    'subchief.png': sprite(armouredFish(0), -2, -1),
    ...numbered((stage) => (stage === 0 ? 'bos' : `bos${stage}`), frames(3, (stage) => seaBeast(stage, 0)), -2, -1),
    'laser0.png': sprite(spine(0), 0, -2),
    ...numbered((frame) => `shoot${frame}`, frames(4, plasmaBall), -1, 0),
    ...numbered((frame) => `esp${frame}`, frames(7, venomBlast), -4, -2),
  };
}

const SHOCK_ROWS_ABOVE = 11;

function weaponSheet(): Sheet {
  const firstShock = blasterShock(0);
  const compactShock = Pixels.drawn(firstShock.width, 26, (x, y) => firstShock.at(x, y + SHOCK_ROWS_ABOVE));
  const comets = COMET_COLORS.flatMap((_tones, color) => frames(3, (frame) => comet(color, frame * 3)));
  return {
    ...numbered((frame) => `laser0${frame}`, frames(3, laser)),
    'laser03.png': sprite(laserImpact(), -4, 0),
    ...numbered((frame) => `ylwBlaster0${frame}`, frames(4, blasterFlight), -1, 0),
    'ylwBlaster08.png': sprite(blasterFlight(4), -1, 0),
    'ylwBlaster04.png': sprite(compactShock, 7, 0),
    'ylwBlaster05.png': sprite(blasterShock(1), 7, 3),
    'ylwBlaster06.png': sprite(blasterShock(2), 7, 4),
    'ylwBlaster07.png': sprite(blasterShock(3), 7, 4),
    ...numbered((index) => `e${index}`, comets, 0, -1),
    'especialActivated1.png': sprite(missile(), -2, -2),
  };
}

function spaceSheet(): Sheet {
  return {
    'background.png': sprite(starTile()),
    ...numbered((frame) => `meteor00${frame}`, frames(6, (frame) => meteor(frame / 6)), -2, -2),
    ...numbered((frame) => `meteor0C${frame}`, frames(3, shatteredMeteor), -3, -3),
    ...numbered((frame) => `explosion${frame}`, frames(10, explosion), -1, -3),
  };
}

function itemSheet(): Sheet {
  return {
    ...numbered((frame) => `iten${frame}`, frames(5, (frame) => evolutionCrystal(frame / 5)), -2, -1),
    ...numbered((frame) => `life${frame}`, frames(11, (frame) => wingedHeart(frame / 11)), -2, -1),
    ...numbered((frame) => `effect${frame}`, frames(3, collectedSparkle), -1, -2),
  };
}

function hudSheet(): Sheet {
  return {
    ...numbered((digit) => `${digit}`, digits(), 3, 4),
    'x.png': sprite(timesSign(), -2, 4),
    'StageBeginer.png': sprite(trackStart(), 0, 7),
    'StageMiddle.png': sprite(trackTile(), 0, 14),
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
    'flash.png': sprite(flash()),
    ...numbered((frame) => `take-off-${frame}`, frames(9, (frame) => takeOffFlame((frame + 1) * 7))),
  };
}

export function artSheet(): Sheet {
  return {
    ...shipSheet('heavy', { level: 'Middle', thrust: 'Middle2', icon: (index) => `${index + 1}lives`, turning: 'hangar-heavy' }),
    ...shipSheet('stealth', { level: 'stealth', thrust: 'stealth-thrust', icon: (index) => `stealth-icon-${index + 1}`, turning: 'hangar-stealth' }),
    ...creatureSheet(),
    ...weaponSheet(),
    ...spaceSheet(),
    ...itemSheet(),
    ...hudSheet(),
    ...openingSheet(),
    ...hangarSheet(),
  };
}
