// DEAD AIR: things happening round the world (on top of the buildings you can raid with your team).
//   RESCUE   people stuck on a roof, waving a green flare. The infected pile up the walls to get them, so be quick:
//            land on the roof (or winch them up) and press E. Bring them back to the Spire.
//   CRATE    a supply drop parachuting in. Land next to it (or hook it) and press E; carry it back to the Spire.
//   BRIDGE   a crowd stuck in the traffic jam on one of the big bridges, and the dead walking in from both ends along
//            the deck. Land on the bridge next to them and press E (it takes a few trips).
//   CRASH    a helicopter came down on a roof: the crew are alive, the wreck's burning, everything heard it.
//   OUTBREAK a town square full of them. Clear it (kill nine in ten) before the clock runs out or it spreads.
//   CONVOY   survivors' trucks driving down a road to safety. They only move while you're overhead: clear the
//            road ahead and keep the dead off them.
//   HORDE    a migrating horde: hundreds of them, walking across the country towards a town. Thin them out with
//            bombs and rockets before they get there. Far away it's just a number on the map; get close and there they are.
// A scenario's zombies only turn up when you're near it, so nothing goes wrong far away while you're busy.
import { WATER } from './terrain.js';
import { WORLD } from './map.js';
import { pickType, BOSS_TYPES } from './horde.js';

const NEAR = 320;
const dist2 = (a, x, z) => Math.hypot(a.x - x, a.z - z);
export { randName } from './team.js';

class Ev {
  constructor(kind, name, x, z) { this.kind = kind; this.name = name; this.x = x; this.z = z; this.done = false; this.id = Math.random().toString(36).slice(2, 7); }
  // how far the nearest player is (the host, or a friend flying their own helicopter)
  dist(g) { return g.pilotDist ? g.pilotDist(this.x, this.z) : dist2(this, g.heli.pos[0], g.heli.pos[2]); }
  near(g) { return this.dist(g) < NEAR; }
  edgeSpot(g, x, z, r0 = 50, r1 = 100) {
    for (let i = 0; i < 14; i++) {
      const a = Math.random() * Math.PI * 2, r = r0 + Math.random() * (r1 - r0), px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
      if (Math.abs(px) < WORLD - 10 && Math.abs(pz) < WORLD - 10 && !g.horde.blockedAt(px, pz)) return [px, pz];
    }
    return null;
  }
  spawnAt(g, type, x, z, tgt) {
    const p = this.edgeSpot(g, x, z);
    if (!p) return null;
    const zb = g.horde.spawn(type, p[0], p[1], { tgt });
    zb.ev = this.id;
    return zb;
  }
  mix(g) { return pickType(g.night || 0, g.time, true); }
  parts() {}
}

export class Rescue extends Ev {
  constructor(roof) {
    super('rescue', 'RESCUE', roof.x, roof.z);
    this.roof = { ...roof, kind: 'roof', active: true, count: 2 + Math.floor(Math.random() * 4), wave: Math.random() * 6 };
    this.roof.start = this.roof.count;
    // where they stand: off to one side, clear of the stair hut and the plant room in the middle of the roof
    this.roof.sx0 = roof.bridge ? roof.x : roof.x - (roof.sx || 12) * 0.3; this.roof.sz0 = roof.bridge ? roof.z : roof.z + (roof.sz || 12) * 0.3;
    this.spawnT = 0; this.spawned = 0;
  }
  update(dt, g) {
    const r = this.roof;
    if (!r.active || r.count <= 0) { r.active = false; this.done = true; return; }
    if (!this.near(g)) return;
    this.spawnT -= dt;
    // a steady trickle, never an impossible flood: enough to build a pile if you take your time
    if (this.spawnT <= 0 && this.spawned < (this.fast ? 80 : 30) + g.time / 30) { this.spawnT = this.fast ? 0.9 : 2.4; this.spawned++; this.spawnAt(g, this.mix(g), r.x, r.z, r); }
  }
  marker(g) {
    const p = g.horde.piles.get(`roof${this.roof.box.id}`);
    const k = p ? Math.min(1, p.h / Math.max(1, p.reach)) : 0;
    return { p: [this.x, this.roof.top + 4, this.z], col: '#7dff9a', icon: this.roof.count, text: 'SOS', sub: k > 0.05 ? `⚠ PILE ${Math.round(k * 100)}% UP THE WALL` : '' };
  }
  parts(P, t, person) {
    const r = this.roof;
    const sx = r.sx0 ?? r.x, sz = r.sz0 ?? r.z;
    for (let i = 0; i < r.count; i++) { const a = (r.start - r.count + i) * 2.1 + r.wave; person(sx + Math.cos(a) * 1.8, r.top, sz + Math.sin(a) * 1.8, -a, true, i); }
    P([sx + 2.2, r.top + 0.3, sz - 2.2], [0, 0, 0], [0.5, 0.5, 0.5], [0.4, 1, 0.4], { em: 1, shape: 'sphere' });
    P([sx + 2.2, r.top + 45, sz - 2.2], [0, 0, 0], [1.8, 90, 1.8], [0.3, 1, 0.35], { em: 1, shape: 'cylY', alpha: 0.16 });
  }
  net() { const r = this.roof; return { k: 'rescue', x: r.sx0 ?? r.x, y: r.top, z: r.sz0 ?? r.z, n: r.count, s: r.start, w: r.wave }; }
}

// survivors on a bridge deck; the dead come along the deck from both ends
export class BridgeRescue extends Rescue {
  constructor(br) {
    const P = 14;
    super({ box: br.box, top: br.top, x: br.x, z: br.z, h: br.h });
    this.kind = 'rescue'; this.name = 'BRIDGE';
    this.br = br;
    this.roof.count = this.roof.start = 6 + Math.floor(Math.random() * 5);
    this.roof.pick = { min: [br.x - P, br.top - 1, br.z - P], max: [br.x + P, br.top, br.z + P] };
    this.roof.bridge = true;
  }
  update(dt, g) {
    const r = this.roof;
    if (!r.active || r.count <= 0) { if (!this.done && r.count <= 0) g.storyHit?.('bridge', 1); r.active = false; this.done = true; for (const z of g.horde.list) if (z.ev === this.id) { z.keep = false; z.roof = null; z.st = 'fall'; z.vel = [0, 0, 0]; } return; }
    if (!this.near(g)) return;
    this.spawnT -= dt;
    if (this.spawnT <= 0 && this.spawned < 90) {
      this.spawnT = 1.1; this.spawned++;
      const b = this.br, end = Math.random() < 0.5 ? b.xa : b.xb, x = end + Math.sign(b.x - end) * (6 + Math.random() * 20), z = b.z + (Math.random() - 0.5) * 18;
      const zb = g.horde.spawn(this.mix(g), x, z);
      zb.y = b.top; zb.st = 'roof'; zb.roof = r; zb.ev = this.id; zb.keep = true;
    }
  }
  marker(g) {
    const n = g.horde.list.filter((z) => z.ev === this.id && z.alive).length;
    return { p: [this.x, this.roof.top + 4, this.z], col: '#7dff9a', icon: this.roof.count, text: 'SOS · BRIDGE', sub: n ? `⚠ ${n} ON THE BRIDGE` : '' };
  }
}

// SHIP: survivors on the helipad at the back of the cruise liner run aground in the river. It rocks. The dead climb
// up out of the hatches onto the deck and go for them.
export class ShipRescue extends Rescue {
  constructor(ship) {
    const p = ship.pad;
    super({ box: { id: 'ship', min: [ship.x - 13, 0, ship.z - 85], max: [ship.x + 13, ship.base + 1, ship.z + 85] }, top: p[1], x: p[0], z: p[2], h: 10, sx: 18, sz: 18 });
    this.kind = 'rescue'; this.name = 'SHIP'; this.ship = ship;
    // the box the dead walk about on: the whole deck (it's lined up with the map, so this is exact)
    const c = Math.cos(ship.yaw), sn = Math.sin(ship.yaw), hx = 12 * Math.abs(c) + 82 * Math.abs(sn), hz = 12 * Math.abs(sn) + 82 * Math.abs(c);
    this.roof.box = { id: 'ship', min: [ship.x - hx, 0, ship.z - hz], max: [ship.x + hx, ship.base + 1, ship.z + hz] };
    this.roof.count = this.roof.start = 10 + Math.floor(Math.random() * 7);
    this.roof.bridge = true; this.roof.ship = ship;
    this.roof.sx0 = p[0]; this.roof.sz0 = p[2];
    this.roof.pick = { min: [p[0] - 13, 0, p[2] - 13], max: [p[0] + 13, p[1], p[2] + 13] };
  }
  update(dt, g) {
    const r = this.roof, sh = this.ship, p = sh.pad;
    r.top = p[1]; r.pick.max[1] = p[1] + 0.3; r.pick.min[1] = p[1] - 1;
    if (!r.active || r.count <= 0) {
      if (!this.done && r.count <= 0) { g.storyHit?.('ship', 1); g.banner?.('EVERYONE OFF THE SHIP', 'THE LINER IS CLEAR', 'g', 3); }
      r.active = false; this.done = true;
      for (const z of g.horde.list) if (z.ev === this.id) { z.keep = false; z.roof = null; z.st = 'fall'; z.vel = [0, 0, 0]; }
      return;
    }
    if (!this.near(g)) return;
    this.spawnT -= dt;
    if (this.spawnT <= 0 && this.spawned < 120 && g.horde.list.filter((z) => z.ev === this.id && z.alive).length < 26) {
      this.spawnT = 1.5; this.spawned++;
      const h = sh.hatch(this.spawned);
      const zb = g.horde.spawn(this.mix(g), h[0] + (Math.random() - 0.5) * 2, h[2] + (Math.random() - 0.5) * 2);
      zb.y = h[1]; zb.st = 'roof'; zb.roof = r; zb.ev = this.id; zb.keep = true;
    }
  }
  marker(g) {
    const n = g.horde.list.filter((z) => z.ev === this.id && z.alive).length;
    return { p: [this.x, this.roof.top + 5, this.z], col: '#7dff9a', icon: this.roof.count, text: 'SOS · THE LINER', sub: n ? `⚠ ${n} ON DECK · LAND ON THE PAD AT THE BACK` : 'LAND ON THE PAD AT THE BACK (IT ROCKS)' };
  }
}

// TRAIN RUN: the train is carrying survivors to a station further down the line. The dead are camped on the track
// ahead and waiting at the station. Keep it running: clear the line, knock them off the roofs.
export class TrainEv extends Ev {
  constructor(g, train, lvl = 1) {
    const E = train.cars[0];
    super('train', 'TRAIN', E.pos[0], E.pos[2]);
    this.train = train; this.lvl = lvl;
    const n = train.rw.stations.length;
    this.dest = (train.next + 1) % n;            // past the next stop, to the one after
    this.destSt = train.rw.stations[this.dest];
    this.people = 14 + Math.floor(Math.random() * 10);
    this.broke0 = train.brokeN || 0;
    train.hp = train.max;
    // crowds on the line ahead, and a big one at the station
    const d = train.ahead(this.destSt.s);
    this.blocks = [0.3, 0.55, 0.8].map((f) => train.s + d * f).concat([this.destSt.s - 25]);
    this.placed = new Set();
  }
  update(dt, g) {
    const T = this.train, E = T.cars[0];
    this.x = E.pos[0]; this.z = E.pos[2];
    // the crowds turn up when the train (or you) gets close to them
    this.blocks.forEach((s, i) => {
      if (this.placed.has(i) || T.ahead(s) > 700) return;
      this.placed.add(i);
      const p = T.at(s), p2 = T.at(s + 3), yaw = Math.atan2(p2[0] - p[0], p2[2] - p[2]), N = (i === 3 ? 24 : 12) + this.lvl * 3;
      for (let k = 0; k < N; k++) {
        const f = (Math.random() - 0.5) * 30, sd = (Math.random() - 0.5) * (k < N * 0.6 ? 3 : 18);
        const x = p[0] + Math.sin(yaw) * f + Math.cos(yaw) * sd, z = p[2] + Math.cos(yaw) * f - Math.sin(yaw) * sd;
        const zb = g.horde.spawn(this.mix(g), x, z); zb.ev = this.id; zb.keep = true;
      }
      if (i < 3 && T.near(g, 2500)) g.feed('RADIO: THE DEAD ARE ON THE LINE AHEAD OF THE TRAIN', 'r');
    });
    if ((T.brokeN || 0) > this.broke0) {
      this.done = true;
      g.banner('TRAIN RUN FAILED', 'THE TRAIN BROKE DOWN · THE SURVIVORS SCATTERED', 'r', 3);
      for (const z of g.horde.list) if (z.ev === this.id) { z.keep = false; z.ev = null; }
      return;
    }
    if (T.arrived === this.destSt && T.wait > 0 && !this.atDest) { this.atDest = true; g.feed(`THE TRAIN IS AT ${this.destSt.name} · HOLD THEM OFF WHILE EVERYONE GETS OFF`, 'y'); }
    if (this.atDest && T.wait <= 0) {
      this.done = true;
      const b = 900 + Math.round((T.hp / T.max) * 700) + this.lvl * 150;
      g.addScrap(b); g.save.rescued = (g.save.rescued || 0) + this.people; g.save.saved = (g.save.saved || 0) + this.people;
      g.banner('THE TRAIN MADE IT', `${this.people} SURVIVORS SAFE AT ${this.destSt.name} · +⚙${b}`, 'g', 3.5);
      g.storyHit?.('train', 1); g.career?.ev?.(g, 'train');
      for (const z of g.horde.list) if (z.ev === this.id) { z.keep = false; z.ev = null; }
    }
  }
  marker() {
    const T = this.train, E = T.cars[0];
    const sub = T.down > 0 ? 'BROKEN DOWN' : `${Math.ceil((T.hp / T.max) * 100)}%${T.riders ? ` · ⚠ ${T.riders} ON THE ROOF` : ''} · ${this.atDest ? `UNLOADING ${Math.ceil(T.wait)}s` : `TO ${this.destSt.name}`}`;
    return { p: [E.pos[0], E.pos[1] + 8, E.pos[2]], col: '#ffcf3a', icon: '🚂', text: 'TRAIN RUN', sub };
  }
  net() { return { k: 'train' }; }
}

// a migrating horde: a big crowd walking towards a town. Only real (zombies you can see and shoot) when you're near.
const SKULL = '☠';
export class HordeEv extends Ev {
  constructor(town, x, z, n) {
    super('horde', 'HORDE', x, z);
    this.town = town; this.n = this.start = n; this.real = false; this.spd = 1.5; this.arrived = 0;
    this.tgt = { kind: 'chase', sticky: true, r: town.r * 0.5, alive: true, x: town.x, z: town.z, field: `horde${this.id}` };
  }
  update(dt, g) {
    const d = this.dist(g);
    const mine = this.real ? g.horde.list.filter((z) => z.ev === this.id) : [];
    if (this.real) {
      const live = mine.filter((z) => z.alive);
      this.n = live.length + (this.unspawned || 0);
      if (live.length) { let sx = 0, sz = 0; for (const z of live) { sx += z.x; sz += z.z; } this.x = sx / live.length; this.z = sz / live.length; }
      // top up as they arrive in view
      if (this.unspawned > 0) { for (let k = 0; k < 40 && this.unspawned > 0; k++) { if (this.make(g)) this.unspawned--; else break; } }
      if (d > 760) { this.real = false; for (const z of mine) z.alive = false; this.n = Math.max(this.n, 0); }
    } else {
      // out of sight: just a number moving across the map
      const dx = this.town.x - this.x, dz = this.town.z - this.z, dd = Math.hypot(dx, dz);
      if (dd > this.town.r) { this.x += (dx / dd) * this.spd * dt; this.z += (dz / dd) * this.spd * dt; }
      else this.arrived += dt * this.n * 0.05;
      if (d < 620) { this.real = true; this.unspawned = this.n; }
    }
    if (this.arrived >= 30 || (Math.hypot(this.town.x - this.x, this.town.z - this.z) < this.town.r && this.n > 20)) { this.overrun(g); return; }
    if (this.n <= Math.max(12, this.start * 0.08)) {
      this.done = true;
      const bonus = 300 + Math.round(this.start * 0.6);
      g.addScrap(bonus); g.save.events = (g.save.events || 0) + 1;
      g.banner('HORDE BROKEN', `${this.town.name} IS SAFE · +⚙${bonus}`, 'g', 3);
      g.storyHit?.('horde', 1);
      for (const z of g.horde.list) if (z.ev === this.id) { z.keep = false; z.ev = null; z.tgt = null; }
    }
  }
  make(g) {
    const R = Math.sqrt(this.start) * 1.7;
    for (let i = 0; i < 6; i++) {
      const a = Math.random() * 6.28, r = Math.sqrt(Math.random()) * R, x = this.x + Math.cos(a) * r, z = this.z + Math.sin(a) * r;
      if (g.horde.blockedAt(x, z)) continue;
      const zb = g.horde.spawn(pickType(g.night || 0, g.time, false), x, z, { tgt: this.tgt });
      zb.ev = this.id; zb.keep = true;
      return zb;
    }
    return null;
  }
  hitTarget(tgt, dmg) { this.arrived += dmg / 6; }
  overrun(g) {
    this.done = true;
    g.banner('TOO LATE', `THE HORDE OVERRAN ${this.town.name}`, 'r', 3);
    g.feed(`${this.town.name} IS GONE`, 'r');
    for (const z of g.horde.list) if (z.ev === this.id) { z.keep = false; z.ev = null; z.tgt = null; }
  }
  marker() { return { p: [this.x, (this.y || 20) + 30, this.z], col: '#ff4a3a', icon: SKULL, text: `HORDE · ${this.n}`, sub: `HEADING FOR ${this.town.name}`, horde: true, r: Math.sqrt(this.n) * 1.7 }; }
  net() { return { k: 'horde', x: this.x, z: this.z, n: this.n }; }
}

export class Crate extends Ev {
  constructor(x, z) {
    super('crate', 'SUPPLY DROP', x, z);
    this.y = 160; this.landed = false; this.carried = false;
    this.tgt = { kind: 'chase', sticky: true, r: 1.4, alive: true, x, z };
    this.hp = 300; this.spawnT = 3;
  }
  update(dt, g) {
    if (this.dust) { const d = this.dust.pos; this.x = d[0]; this.y = d[1] - 7; this.z = d[2]; this.tgt.x = this.x; this.tgt.z = this.z; return; }
    if (this.carried) { const p = g.heli.toWorld([0, -6.5, 0.3]); this.x = p[0]; this.y = p[1]; this.z = p[2]; this.tgt.x = this.x; this.tgt.z = this.z; return; }
    if (!this.landed) {
      this.y -= 6 * dt;
      const floor = g.groundAt(this.x, this.z);
      if (this.y <= floor) { this.y = floor; this.landed = true; g.fx.dust([this.x, this.y, this.z], 10); }
      return;
    }
    this.tgt.x = this.x; this.tgt.z = this.z;
    if (!this.near(g)) return;
    this.spawnT -= dt;
    if (this.spawnT <= 0 && g.horde.list.filter((z) => z.ev === this.id).length < 14) { this.spawnT = 3; this.spawnAt(g, this.mix(g), this.x, this.z, this.tgt); }
  }
  hitTarget(tgt, dmg, g) {
    if (this.carried || this.dust) return;
    this.hp -= dmg;
    if (this.hp <= 0) { this.done = true; this.tgt.alive = false; g.feed('THE INFECTED SMASHED THE CRATE OPEN', 'r'); }
  }
  marker() { return { p: [this.x, this.y + 4, this.z], col: '#ff9f3a', icon: '▣', text: this.carried ? 'CRATE · TAKE IT TO THE SPIRE' : 'SUPPLY DROP', sub: this.landed && !this.carried ? `${Math.ceil((this.hp / 300) * 100)}%` : '' }; }
  parts(P, t, person, heli) { crateParts(P, this.x, this.y, this.z, this.landed, this.carried, t, heli); }
  net() { return { k: 'crate', x: this.x, y: this.y, z: this.z, l: this.landed, c: this.carried, dz: !!this.dust, dn: !!this.done }; }
}
export function crateParts(P, x, y, z, landed, carried, t, heli) {
  P([x, y + 0.9, z], [0, 0.3, 0], [1.8, 1.8, 1.8], [0.45, 0.36, 0.2], { tex: 12, shape: 0.05 });
  P([x, y + 0.9, z], [0, 0.3, 0], [1.85, 0.25, 1.85], [0.85, 0.2, 0.15], { shape: 0.03 });
  if (!landed) {
    P([x, y + 9, z], [0, t * 0.5, 0], [8, 2.5, 8], [0.95, 0.9, 0.85], { shape: 'sphere', mat: 'cloth' });
    for (const [dx, dz] of [[-2.5, -2.5], [2.5, -2.5], [-2.5, 2.5], [2.5, 2.5]]) P([x + dx / 2, y + 5, z + dz / 2], [Math.atan2(dz, 7) * 0.5, 0, -Math.atan2(dx, 7) * 0.5], [0.05, 7, 0.05], [0.9, 0.9, 0.9], {});
  }
  if (carried && heli) {
    const top = heli.toWorld([0, -1.9, 0.3]), l = Math.hypot(top[0] - x, top[1] - (y + 1.8), top[2] - z);
    P([(top[0] + x) / 2, (top[1] + y + 1.8) / 2, (top[2] + z) / 2], [0, 0, 0], [0.06, l, 0.06], [0.1, 0.1, 0.1], {});
  }
  if (landed && !carried) P([x, y + 2.2, z], [0, 0, 0], [0.25, 0.25, 0.25], [1, 0.6, 0.2], { em: (t * 2) % 1 < 0.5 ? 1 : 0.2, shape: 'sphere' });
}

// a helicopter down on a roof: the crew are on the roof by the burning wreck
export class CrashSite extends Rescue {
  constructor(roof) {
    super(roof);
    this.name = 'CRASH SITE'; this.crash = true;
    this.roof.count = this.roof.start = 2 + Math.floor(Math.random() * 3);
    this.roof.eaten = 0;
    this.wx = roof.x + (roof.sx || 16) * 0.27; this.wz = roof.z - (roof.sz || 16) * 0.27;
    this.yaw = Math.random() * 6.28; this.smokeT = 0; this.paid = false;
  }
  update(dt, g) {
    const r = this.roof;
    if (r.count <= 0 && !this.paid) {
      this.paid = true;
      const saved = r.start - (r.eaten || 0);
      if (saved > 0) g.storyHit?.('crash', 1);
      if (saved > 0) { const b = 150 + saved * 90; g.addScrap(b); g.save.events = (g.save.events || 0) + 1; g.banner('CREW RECOVERED', `THE BLACK BOX TOO · +⚙${b}`, 'g', 3); }
    }
    super.update(dt, g);
    if (!this.near(g)) return;
    // the wreck smokes
    this.smokeT -= dt;
    if (this.smokeT <= 0 && g.smokes) {
      this.smokeT = 0.35;
      g.smokes.push({ pos: [this.wx + (Math.random() - 0.5) * 2, r.top + 1.5, this.wz + (Math.random() - 0.5) * 2], t: 0, life: 7 + Math.random() * 3, size: 2.5 + Math.random() * 2, drift: [0.6, 0.3], fire: Math.random() < 0.3 ? 0.6 : 0 });
    }
  }
  marker(g) { const m = super.marker(g); return { ...m, col: '#ffb03a', text: 'CRASH SITE', icon: this.roof.count }; }
  parts(P, t, person) {
    super.parts(P, t, person);
    wreckParts(P, this.wx, this.roof.top, this.wz, this.yaw, t);
  }
  net() { return { ...super.net(), k: 'crash', wx: this.wx, wz: this.wz, yw: this.yaw }; }
}
export function wreckParts(P, x, y, z, yaw, t) {
  const c = Math.cos(yaw), s = Math.sin(yaw), W = (lx, ly, lz) => [x + lx * c + lz * s, y + ly, z - lx * s + lz * c];
  const BURNT = [0.13, 0.12, 0.11];
  P(W(0, 1.35, 0), [0.15, yaw, 1.35], [1, 1, 1], BURNT, { shape: 'h_hornet', mat: 'metal', tex: 68 });
  P(W(0.2, 0.25, 3.6), [0.3, yaw + 0.5, 0.2], [0.26, 0.28, 2.4], BURNT, { shape: 'cyl', mat: 'metal' });
  for (let k = 0; k < 3; k++) P(W(-1.5 + k * 1.4, 0.12, -1 + k * 0.9), [0.05 * k, yaw + k * 1.9, 0.1], [0.4, 0.06, 3 + k], [0.08, 0.08, 0.08], { mat: 'metal' });
  P(W(0, 0.6, 0.4), [0, 0, 0], [1.6, 1.0, 1.6], [1, 0.45, 0.1], { em: 0.7 + 0.3 * Math.sin(t * 13), shape: 'sphere', alpha: 0.55 });
  P(W(-1.4, 0.05, 1.2), [0, 0, 0], [2.4, 0.04, 2.0], [0.04, 0.04, 0.04], { alpha: 0.7 });
}

// an outbreak: a town square packed with them. Clear it before the clock runs out.
export class Outbreak extends Ev {
  constructor(town) {
    super('outbreak', 'OUTBREAK', town.x, town.z);
    this.town = town; this.start = 120 + Math.floor(Math.random() * 90); this.left = this.start; this.real = false; this.time = 210; this.y = town.y || 10;
    this.tgt = { kind: 'chase', sticky: true, r: 26, alive: true, x: town.x, z: town.z, field: `ob${this.id}` };
  }
  update(dt, g) {
    const d = this.dist(g);
    if (!this.real) { if (d < 650) { this.real = true; this.unspawned = this.left; g.feed(`OUTBREAK IN ${this.town.name}: CLEAR IT!`, 'r'); } return; }
    const mine = g.horde.list.filter((z) => z.ev === this.id && z.alive);
    if (this.unspawned > 0) for (let k = 0; k < 30 && this.unspawned > 0; k++) {
      const a = Math.random() * 6.28, r = Math.sqrt(Math.random()) * 45, x = this.x + Math.cos(a) * r, z = this.z + Math.sin(a) * r;
      if (g.horde.blockedAt(x, z)) continue;
      const zb = g.horde.spawn(this.mix(g), x, z, { tgt: this.tgt }); zb.ev = this.id; zb.keep = true; this.unspawned--;
    }
    this.left = mine.length + (this.unspawned || 0);
    if (d > 950) { this.real = false; for (const z of mine) z.alive = false; return; }   // you left: they stay put, the clock stops
    this.time -= dt;
    if (this.left <= Math.ceil(this.start * 0.1)) {
      this.done = true;
      const b = 400 + Math.round(this.start * 1.5);
      g.addScrap(b); g.save.events = (g.save.events || 0) + 1;
      g.banner('OUTBREAK CLEARED', `${this.town.name} · +⚙${b}`, 'g', 3);
      g.storyHit?.(this.hitKey || 'outbreak', 1);
      for (const z of mine) { z.keep = false; z.ev = null; z.tgt = null; }
    } else if (this.time <= 0) {
      this.done = true;
      g.banner('IT SPREAD', `THE OUTBREAK IN ${this.town.name} GOT AWAY`, 'r', 3);
      for (const z of mine) { z.keep = false; z.ev = null; z.tgt = null; z.angry = 30; }
    }
  }
  marker() { return { p: [this.x, this.y + 30, this.z], col: '#ff6a2a', icon: '☣', text: `${this.hitKey === 'purge' ? 'PURGE' : 'OUTBREAK'} · ${this.left}`, story: !!this.op, sub: this.real ? `CLEAR IT · ${Math.max(0, Math.ceil(this.time))}s` : this.town.name, horde: true, r: 45 }; }
  net() { return { k: 'outbreak', x: this.x, z: this.z, n: this.left }; }
}

// a convoy of survivors' trucks driving along a road. They move while you're near; anything on the road ahead stops them.
export class Convoy extends Ev {
  constructor(path) {
    super('convoy', 'CONVOY', path[0][0], path[0][1]);
    this.path = path; this.L = 0;
    for (const p of path) { p.s = this.L; this.L += p.len; }
    this.s = 30; this.hp = this.max = 1000; this.spawnT = 2; this.trucks = [];
    this.tgt = { kind: 'chase', sticky: true, r: 4, alive: true, x: this.x, z: this.z };
    this.blocked = false; this.place();
  }
  at(s) {
    s = Math.max(0, Math.min(this.L - 0.01, s));
    let i = 0; while (i < this.path.length - 1 && this.path[i + 1].s <= s) i++;
    const p = this.path[i], f = (s - p.s) / p.len;
    return [p[0] + (p[2] - p[0]) * f, p[4] + (p[5] - p[4]) * f, p[1] + (p[3] - p[1]) * f, Math.atan2(p[2] - p[0], p[3] - p[1])];
  }
  place() {
    this.trucks = [0, 1, 2].map((k) => this.at(this.s - k * 13));
    const m = this.trucks[1]; this.x = m[0]; this.z = m[2]; this.tgt.x = m[0]; this.tgt.z = m[2];
  }
  update(dt, g) {
    const d = this.dist(g), near = d < 450;
    const lead = this.trucks[0];
    // anything standing on the road just ahead blocks it
    let block = 0;
    if (near) for (const z of g.horde.list) if (z.alive && Math.abs(z.x - lead[0]) < 14 && Math.abs(z.z - lead[2]) < 14) { const ahead = (z.x - lead[0]) * Math.sin(lead[3]) + (z.z - lead[2]) * Math.cos(lead[3]); if (ahead > 0 && ahead < 12) block++; }
    this.blocked = block >= 3;
    if (near && !this.blocked) { this.s += 6.5 * dt; this.place(); }
    if (this.s >= this.L - 5) {
      this.done = true; this.tgt.alive = false;
      const b = 500 + Math.round((this.hp / this.max) * 500);
      g.addScrap(b); g.save.events = (g.save.events || 0) + 1; g.save.saved = (g.save.saved || 0) + 8;
      g.banner('CONVOY SAFE', `8 SURVIVORS MADE IT · +⚙${b}`, 'g', 3);
      g.save.rescued = (g.save.rescued || 0) + 8; g.storyHit?.(this.hitKey || 'convoy', 1);
      for (const z of g.horde.list) if (z.ev === this.id) { z.keep = false; z.ev = null; z.tgt = null; }
      return;
    }
    if (!near) return;
    // they come at it from the sides of the road ahead
    this.spawnT -= dt;
    if (this.spawnT <= 0 && g.horde.list.filter((z) => z.ev === this.id && z.alive).length < 45) {
      this.spawnT = 1.1;
      const ah = this.at(this.s + 50 + Math.random() * 90), side = Math.random() < 0.5 ? -1 : 1, off = 14 + Math.random() * 22;
      const x = ah[0] + Math.cos(ah[3]) * off * side, z = ah[2] - Math.sin(ah[3]) * off * side;
      if (!g.horde.blockedAt(x, z)) { const zb = g.horde.spawn(this.mix(g), x, z, { tgt: this.tgt }); zb.ev = this.id; zb.keep = true; }
    }
  }
  hitTarget(tgt, dmg, g) {
    if (this.done) return;
    this.hp -= dmg;
    if (this.hp <= 0) {
      this.done = true; this.tgt.alive = false;
      g.banner('CONVOY LOST', 'THEY OVERRAN THE TRUCKS', 'r', 3);
      for (const t of this.trucks) g.fires?.push({ pos: [t[0], t[1], t[2]], r: 5, t: 10, tick: 0 });
      for (const z of g.horde.list) if (z.ev === this.id) { z.keep = false; z.ev = null; z.tgt = null; }
    }
  }
  marker() {
    const left = Math.max(0, Math.round(this.L - this.s));
    return { p: [this.x, this.trucks[1][1] + 8, this.z], col: '#7ad7ff', icon: '⛟', text: this.blocked ? 'CONVOY · ROAD BLOCKED' : 'CONVOY', sub: `${Math.ceil((this.hp / this.max) * 100)}% · ${left} M TO GO` };
  }
  parts(P) { convoyParts(P, this.trucks); }
  net() { return { k: 'convoy', t: this.trucks.map((t) => t.map((v) => Math.round(v * 10) / 10)) }; }
}
export function convoyParts(P, trucks) {
  trucks.forEach((t, k) => {
    const [x, y, z, yaw] = t, c = Math.cos(yaw), s = Math.sin(yaw), W = (lx, ly, lz) => [x + lx * c + lz * s, y + ly, z - lx * s + lz * c];
    const col = k === 1 ? [0.75, 0.72, 0.65] : [0.3, 0.38, 0.25];
    P(W(0, 0.9, 2.6), [0, yaw, 0], [2.3, 1.9, 2.0], col, { shape: 0.12, mat: 'paint' });
    P(W(0, 1.4, 3.55), [0, yaw, 0], [2.0, 0.8, 0.1], [0.1, 0.13, 0.16], { mat: 'glass' });
    P(W(0, 1.7, -1.4), [0, yaw, 0], [2.4, 2.8, 5.6], k === 1 ? [0.85, 0.85, 0.82] : [0.36, 0.4, 0.3], { shape: 0.06, mat: k === 1 ? 'paint' : 'cloth' });
    if (k === 1) for (const sd of [-1, 1]) P(W(sd * 1.22, 1.9, -1.4), [0, yaw, 0], [0.02, 0.9, 0.9], [0.85, 0.1, 0.1], {});
    for (const lz of [2.6, -0.4, -3]) for (const sd of [-1, 1]) P(W(sd * 1.1, 0.45, lz), [0, yaw, Math.PI / 2], [0.9, 0.4, 0.9], [0.06, 0.06, 0.06], { shape: 'cylY' });
    for (const sd of [-0.8, 0.8]) P(W(sd, 0.95, 3.62), [0, yaw, 0], [0.3, 0.2, 0.05], [1, 0.95, 0.75], { em: 1 });
  });
}

// ---------------------------------------------------------------- the big ones (mostly from the story)
// MAST: a radio mast on a hill. Land on its pad and press E: your engineer gets the radios going (it takes a while) and
// everything on the hill comes for the hut. Keep them off it.
export class MastEv extends Ev {
  constructor(mast) {
    super('mast', mast.name, mast.x, mast.z);
    this.mast = mast; this.y = mast.y; this.prog = 0; this.working = false; this.hut = 100; this.spawnT = 0;
    this.tgt = { kind: 'chase', sticky: true, r: 4, alive: true, x: mast.hut[0], z: mast.hut[2], field: `mast${mast.n}` };
  }
  start(g) { if (this.working) return; this.working = true; this.hut = 100; g.feed(`ENGINEER ON THE GROUND AT ${this.name} · KEEP THEM OFF THE HUT`, 'y'); g.radio?.(`${this.name}: I'm in. Give me a minute to get the radios going. Keep them off me.`); }
  update(dt, g) {
    if (!this.working) return;
    const d = this.dist(g);
    if (d > 500) { this.working = false; this.prog = Math.max(0, this.prog - 0.25); g.feed(`YOU LEFT THE ENGINEER AT ${this.name} · THEY HID`, 'r'); return; }
    this.prog += dt / 55;
    this.spawnT -= dt;
    if (this.spawnT <= 0 && g.horde.list.filter((z) => z.ev === this.id && z.alive).length < 70) { this.spawnT = 0.55; this.spawnAt(g, this.mix(g), this.x, this.z, this.tgt); }
    if (this.prog >= 1) {
      this.done = true; this.tgt.alive = false; this.mast.on = true;
      g.addScrap(400); g.save.events = (g.save.events || 0) + 1;
      g.banner(`${this.name} BACK ON THE AIR`, '+⚙400', 'g', 3); g.snd?.finish?.();
      g.storyHit?.('mast', this.mast.n);
      for (const z of g.horde.list) if (z.ev === this.id) { z.keep = false; z.ev = null; z.tgt = null; }
    }
  }
  spawnAt(g, type, x, z, tgt) { const p = this.edgeSpot(g, x, z, 60, 120); if (!p) return null; const zb = g.horde.spawn(type, p[0], p[1], { tgt }); zb.ev = this.id; zb.keep = true; return zb; }
  hitTarget(tgt, dmg, g) {
    this.hut -= dmg * 0.7;
    if (this.hut <= 0) { this.working = false; this.prog = Math.max(0, this.prog - 0.4); this.hut = 100; g.banner('THE ENGINEER HAD TO RUN', `${this.name} · LAND AND TRY AGAIN`, 'r', 2.6); for (const z of g.horde.list) if (z.ev === this.id) { z.tgt = null; z.keep = false; z.ev = null; } }
  }
  marker() { return { p: [this.x, this.mast.top + 4, this.z], col: '#ffd23a', icon: '📡', text: this.name, sub: this.working ? `FIXING ${Math.floor(this.prog * 100)}% · HUT ${Math.ceil(this.hut)}%` : 'LAND ON THE PAD AND PRESS E', story: true }; }
  parts(P, t, person) {
    if (!this.working) return;
    const [hx, hy, hz] = this.mast.hut;
    person(hx - 4, hy, hz + 1, Math.sin(t) * 0.5 + 1.6, false, 3);
    if (Math.sin(t * 9) > 0.6) P([hx - 4.6, hy + 1.3, hz + 0.6], [0, 0, 0], [0.25, 0.25, 0.25], [1, 0.9, 0.5], { em: 1, shape: 'sphere' });
  }
  net() { return { k: 'mast', x: this.x, z: this.z, p: this.prog, wk: !!this.working, my: this.mast.y, nm: this.name }; }
}

// FORT CALDER: the base is full of them. Kill nine in ten and it's yours: a second base with fuel, repairs and guns.
export class FortEv extends Ev {
  constructor(fort) {
    super('fort', 'FORT CALDER', fort.x, fort.z);
    this.fort = fort; this.y = fort.y; this.start = 340; this.left = this.start; this.real = false;
    this.tgt = { kind: 'chase', sticky: true, r: 60, alive: true, x: fort.x, z: fort.z, field: `fort${this.id}` };
  }
  update(dt, g) {
    const d = this.dist(g);
    if (!this.real) { if (d < 700) { this.real = true; this.unspawned = this.left; g.radio?.('Fort Calder dead ahead. The whole garrison turned. Clear the place out and we can use it.'); } return; }
    const mine = g.horde.list.filter((z) => z.ev === this.id && z.alive);
    if (this.unspawned > 0) for (let k = 0; k < 40 && this.unspawned > 0; k++) {
      const x = this.x + (Math.random() - 0.5) * 200, z = this.z + (Math.random() - 0.5) * 200;
      if (g.horde.blockedAt(x, z)) continue;
      const zb = g.horde.spawn(Math.random() < 0.3 ? 'riot' : this.mix(g), x, z, { tgt: this.tgt }); zb.ev = this.id; zb.keep = true; this.unspawned--;
    }
    this.left = mine.length + (this.unspawned || 0);
    if (d > 1000) { this.real = false; for (const z of mine) z.alive = false; return; }
    if (this.left <= Math.ceil(this.start * 0.1)) {
      this.done = true; this.fort.locked = false;
      g.addScrap(1500); g.save.events = (g.save.events || 0) + 1;
      g.banner('FORT CALDER IS OURS', 'A SECOND BASE · FUEL, REPAIRS AND GUNS · +⚙1500', 'g', 4); g.snd?.finish?.();
      g.storyHit?.('fort');
      for (const z of mine) { z.keep = false; z.ev = null; z.tgt = null; }
    }
  }
  marker() { return { p: [this.x, this.y + 30, this.z], col: '#c8ff5a', icon: '★', text: `FORT CALDER · ${this.left}`, sub: this.real ? 'CLEAR OUT THE GARRISON' : 'TAKE IT BACK', horde: this.real, r: 90, story: true }; }
  net() { return { k: 'fort', x: this.x, z: this.z, n: this.left }; }
}

// EVACUATION: St Mary's. Thirty people on the roof and the whole district coming. It takes trips.
export class Evac extends Rescue {
  constructor(h) {
    const r = h.roof;
    super({ ...r, sx: r.sx, sz: r.sz });
    this.name = 'EVACUATION'; this.evac = true; this.hosp = h;
    this.roof.count = this.roof.start = 30;
    this.roof.sx0 = r.x - 8; this.roof.sz0 = r.z + 6;
    this.announced = false;
  }
  update(dt, g) {
    const r = this.roof;
    if (r.count <= 0 && !this.paid) {
      this.paid = true;
      const saved = r.start - (r.eaten || 0);
      g.addScrap(1000 + saved * 40); g.save.events = (g.save.events || 0) + 1;
      g.banner("ST MARY'S IS EMPTY", `${saved} PEOPLE GOT OUT · +⚙${1000 + saved * 40}`, 'g', 4);
      g.storyHit?.('evac', saved);
    }
    if (!r.active || r.count <= 0) { r.active = false; this.done = true; return; }
    if (!this.near(g)) return;
    if (!this.announced) { this.announced = true; g.radio?.("St Mary's roof, this is the Spire. We see you. Hang on, help's coming. Pilot: this'll take more than one trip."); }
    this.spawnT -= dt;
    if (this.spawnT <= 0 && this.spawned < 600) { this.spawnT = 0.45; this.spawned++; const zb = this.spawnAt(g, Math.random() < 0.3 ? 'runner' : this.mix(g), r.x, r.z, r); if (zb) zb.keep = true; }
  }
  edgeSpot(g, x, z) { return super.edgeSpot(g, x, z, 70, 160); }
  marker(g) { const m = super.marker(g); return { ...m, col: '#ff6aa0', text: "EVACUATION · ST MARY'S", story: true }; }
}

// THE SIEGE: everything in the city comes for the Spire at once, in waves. They go for the doors at the bottom. If the
// doors go, the Spire loses power: no fuel, repairs or guns for two minutes.
export class Siege extends Ev {
  constructor(sp) {
    super('siege', 'THE SIEGE', sp.foot[0], sp.foot[2]);
    this.sp = sp; this.gate = this.gateMax = 2400; this.wave = 0; this.waves = 6; this.waveT = 25; this.toSpawn = 0; this.spawnT = 0; this.t = 0;
    this.tgt = { kind: 'chase', sticky: true, r: 6, alive: true, x: sp.foot[0], z: sp.foot[2], field: `siege${this.id}` };
  }
  update(dt, g) {
    this.t += dt;
    const mine = g.horde.list.filter((z) => z.ev === this.id && z.alive);
    this.alive = mine.length;
    this.waveT -= dt;
    if (this.waveT <= 0 && this.wave < this.waves) {
      this.wave++; this.waveT = 55; this.toSpawn += 120 + this.wave * 40;
      g.banner(`WAVE ${this.wave} OF ${this.waves}`, 'THEY\'RE COMING FOR THE SPIRE', 'bad', 2.5); g.snd?.alarm?.();
      this.dirs = [0, 1, 2].map(() => Math.random() * Math.PI * 2);
    }
    this.spawnT -= dt;
    while (this.toSpawn > 0 && this.spawnT <= 0) {
      this.spawnT += 0.04;
      const a = this.dirs[Math.floor(Math.random() * this.dirs.length)] + (Math.random() - 0.5) * 0.5, r = 330 + Math.random() * 120;
      const x = this.x + Math.cos(a) * r, z = this.z + Math.sin(a) * r;
      if (g.horde.blockedAt(x, z)) continue;
      const type = this.wave >= 4 && Math.random() < 0.08 ? 'brute' : Math.random() < 0.25 ? 'runner' : this.mix(g);
      const zb = g.horde.spawn(type, x, z, { tgt: this.tgt }); zb.ev = this.id; zb.keep = true; this.toSpawn--;
    }
    if (this.wave >= this.waves && this.toSpawn <= 0 && mine.length < 20) {
      this.done = true; this.tgt.alive = false;
      const b = 2500 + Math.round((this.gate / this.gateMax) * 1500);
      g.addScrap(b); g.save.events = (g.save.events || 0) + 1;
      g.banner('THE SPIRE HELD', `+⚙${b}`, 'g', 4); g.snd?.finish?.();
      g.storyHit?.('siege');
      for (const z of mine) { z.keep = false; z.ev = null; z.tgt = null; }
    }
  }
  hitTarget(tgt, dmg, g) {
    if (this.done) return;
    this.gate -= dmg;
    if (this.gate <= 0 && !this.sp.wrecked) {
      this.gate = this.gateMax * 0.5;
      this.sp.wrecked = true; this.sp.wreckT = 120;
      g.banner('THE DOORS ARE DOWN', 'THE SPIRE HAS NO POWER FOR 2 MINUTES · KEEP KILLING', 'bad', 3); g.snd?.fail?.();
    }
  }
  marker() { return { p: [this.x, this.sp.pos[1] + 12, this.z], col: '#ff3a3a', icon: '⚔', text: `THE SIEGE · WAVE ${this.wave}/${this.waves}`, sub: `DOORS ${Math.ceil((this.gate / this.gateMax) * 100)}% · ${(this.alive || 0) + this.toSpawn} LEFT`, story: true, horde: true, r: 60 }; }
  net() { return { k: 'siege', x: this.x, z: this.z, w: this.wave }; }
}

// THE GREAT HORDE: every zombie for miles, walking on the city. It's a horde, but enormous.
export class GreatHorde extends HordeEv {
  constructor(town, x, z, n) { super(town, x, z, n); this.great = true; this.spd = 1.1; }
  update(dt, g) {
    const was = this.done;
    super.update(dt, g);
    if (!was && this.done && this.n <= Math.max(12, this.start * 0.08)) g.storyHit?.('great');
  }
  overrun(g) {
    // the great horde never really "wins": it hits the city and turns round for another go
    g.banner('THEY REACHED THE CITY', 'THE HORDE IS REGROUPING · HIT THEM AGAIN', 'r', 3);
    this.arrived = 0; const a = Math.random() * 6.28; this.x = this.town.x + Math.cos(a) * 900; this.z = this.town.z + Math.sin(a) * 900;
    for (const z of g.horde.list) if (z.ev === this.id) z.alive = false;
    this.real = false;
  }
  marker() { const m = super.marker(); return { ...m, col: '#b02aff', text: `THE GREAT HORDE · ${this.n}`, story: true }; }
}

// BOSSES: a giant walking for a town. Each has its own trick, and they all swat anything that comes too close.
export const BOSSES = {
  goliath: { n: 'GOLIATH', sub: 'THROWS CARS · STAY MOVING', col: '#ff4a2a', scrap: 1500, lore: "ATLAS subject one. It throws cars like stones: never hover where it can see you." },
  spitter: { n: 'THE SPITTER', sub: 'SPITS ACID AT ANYTHING FLYING', col: '#9aff3a', scrap: 1200, lore: "It lives in the chemical works now and it spits that stuff. Keep moving and keep your distance." },
  mother: { n: 'THE BROODMOTHER', sub: 'KEEPS MAKING MORE OF THEM', col: '#ff8a6a', scrap: 1300, lore: "Every one of those glowing things on its back is another runner. Kill it fast or you'll be fighting its children all day." },
};
export const CARS = [[0.6, 0.12, 0.1], [0.15, 0.25, 0.5], [0.75, 0.75, 0.72], [0.12, 0.12, 0.13], [0.8, 0.65, 0.15]];
export class BossEv extends Ev {
  constructor(bk, x, z, town, lair) {
    super('boss', BOSSES[bk].n, x, z);
    this.bk = bk; this.town = town; this.lair = lair || null; this.wind = 0; this.atkT = 4; this.swipeT = 0; this.spawnT = 3; this.shots = []; this.z0 = null; this.y = 0; this.saidT = 0;
  }
  update(dt, g) {
    if (!this.z0) {
      const Z = this.z0 = g.horde.spawn(this.bk, this.x, this.z);
      Z.ev = this.id; Z.side = Math.random() < 0.5 ? 1 : -1;
      if (this.town) Z.goal = { x: this.town.x, z: this.town.z };
    }
    const Z = this.z0, B = BOSSES[this.bk];
    this.x = Z.x; this.z = Z.z; this.y = Z.y;
    // what it's thrown or spat, flying
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const sh = this.shots[i];
      sh.t += dt; sh.v[1] -= (sh.k === 'r' ? 9.8 : 5) * dt;
      for (let k = 0; k < 3; k++) sh.p[k] += sh.v[k] * dt;
      sh.spin += dt * 4;
      let hit = false;
      for (const P of g.pilots()) {
        if (Math.hypot(P.pos[0] - sh.p[0], P.pos[1] - sh.p[1], P.pos[2] - sh.p[2]) < (sh.k === 'r' ? 5.5 : 4.5)) { P.hurt(sh.k === 'r' ? 90 : 40, sh.p); hit = true; break; }
      }
      if (hit || sh.t > 9 || sh.p[1] < g.groundAt(sh.p[0], sh.p[2])) {
        if (sh.k === 'r') { g.boom?.(sh.p, 1.6); g.horde.blast(sh.p, 8, 200, 10, 'boss'); }
        else { g.boom?.(sh.p, 0.6); g.horde.blast(sh.p, 5, 60, 3, 'boss'); }
        this.shots.splice(i, 1);
      }
    }
    if (!Z.alive) {
      this.done = true;
      g.addScrap(B.scrap); g.save.events = (g.save.events || 0) + 1; g.save.bosses = (g.save.bosses || 0) + 1;
      g.banner(`${B.n} IS DOWN`, `+⚙${B.scrap.toLocaleString('en-GB')}`, 'good', 4);
      g.snd?.finish?.();
      const p = [Z.x, Z.y + Z.s, Z.z];
      for (let i = 0; i < 6; i++) setTimeout(() => g.boom?.([p[0] + (Math.random() - 0.5) * 14, p[1] + Math.random() * 6, p[2] + (Math.random() - 0.5) * 14], 2.2), i * 200);
      g.storyHit?.('boss', 1);
      if (g.save.story) { const pr = g.save.story.prog = g.save.story.prog || {}; (pr.killed = pr.killed || []).push(this.bk); }
      for (const z of g.horde.list) if (z.ev === this.id) { z.keep = false; z.ev = null; }
      return;
    }
    // it reached the town: it tears through it, then turns for the next one
    if (this.town && Math.hypot(Z.x - this.town.x, Z.z - this.town.z) < Math.max(25, this.town.r * 0.5)) {
      g.banner(`${B.n} TORE THROUGH ${this.town.name}`, 'IT\'S HEADING FOR THE NEXT TOWN', 'r', 3);
      const nx = (g.map.towns || []).filter((t) => t !== this.town).sort((a, b) => Math.hypot(a.x - Z.x, a.z - Z.z) - Math.hypot(b.x - Z.x, b.z - Z.z))[0];
      this.town = nx || null; Z.goal = nx ? { x: nx.x, z: nx.z } : null;
    }
    // attacks: only when someone's in reach
    const P = g.pilots().map((q) => ({ ...q, d: Math.hypot(q.pos[0] - Z.x, q.pos[2] - Z.z) })).sort((a, b) => a.d - b.d)[0];
    if (!P || P.d > 650) return;
    const rage = Z.hp < Z.max * 0.4 ? 0.6 : 1;
    if (rage < 1 && !this.raged) { this.raged = true; g.feed(`${B.n} IS ENRAGED`, 'r'); }
    this.atkT -= dt; this.swipeT -= dt; this.spawnT -= dt;
    const h = P.pos[1] - Z.y;
    // too close: it swats you
    if (this.swipeT <= 0 && P.d < Z.s * 3.2 && h < Z.s * 2.8) { this.swipeT = 2.5; Z.stomp = 0.7; P.hurt(120, P.pos); g.feed(`${B.n} SWATTED YOU`, 'r'); }
    const hand = [Z.x, Z.y + Z.s * 2, Z.z];
    if (Z.atk > 0) Z.atk = Math.max(0, Z.atk - dt / (this.bk === 'goliath' ? 0.9 : 0.55));
    // the throw / spit lets go at the end of the wind-up, aimed at wherever you are then
    const throwAt = (spd, grav, kind) => {
      const T = Math.min(4.5, Math.max(1, P.d / spd));
      const tg = [P.pos[0] + (P.vel[0] || 0) * T, P.pos[1] + (P.vel[1] || 0) * T * 0.5, P.pos[2] + (P.vel[2] || 0) * T];
      const v = [(tg[0] - hand[0]) / T, (tg[1] - hand[1]) / T + 0.5 * grav * T, (tg[2] - hand[2]) / T];
      this.shots.push({ k: kind, p: [...hand], v, t: 0, spin: 0, c: CARS[Math.floor(Math.random() * CARS.length)] });
      Z.yaw = Math.atan2(-(P.pos[0] - Z.x), -(P.pos[2] - Z.z));
    };
    if (this.wind > 0) { this.wind -= dt; if (this.wind <= 0) { if (this.bk === 'goliath') throwAt(42, 9.8, 'r'); else { Z.spit = 0.4; throwAt(60, 5, 'a'); } } }
    if (this.bk === 'goliath' && this.atkT <= 0 && P.d < 260) { this.atkT = 4.5 * rage; Z.stomp = 1.0; Z.atk = 1; this.wind = 0.85; g.roar?.(0.25, P.d); }
    if (this.bk === 'spitter' && this.atkT <= 0 && P.d < 300) { this.atkT = 1.9 * rage; Z.atk = 1; this.wind = 0.5; }
    if (Z.spit > 0) Z.spit -= dt;
    if (this.bk === 'mother' && this.spawnT <= 0 && P.d < 500) {
      this.spawnT = 3.5 * rage;
      const kids = g.horde.list.filter((z) => z.alive && z.ev === this.id && !z.boss).length;
      if (kids < 45) for (let k = 0; k < 3; k++) { const a = Math.random() * 6.28, x = Z.x + Math.cos(a) * Z.s * 1.5, zz = Z.z + Math.sin(a) * Z.s * 1.5; if (g.horde.blockedAt(x, zz)) continue; const kz = g.horde.spawn('runner', x, zz); kz.ev = this.id; kz.keep = true; kz.angry = 20; }
    }
  }
  marker() {
    const B = BOSSES[this.bk], Z = this.z0;
    const pct = Z ? Math.max(1, Math.round(Z.hp / Z.max * 100)) : 100;
    return { p: [this.x, (this.y || 10) + (Z ? Z.s * 2.3 : 10) + 8, this.z], col: B.col, icon: '☠', text: `${B.n} · ${pct}%`, sub: this.town ? `HEADING FOR ${this.town.name}` : B.sub, boss: true, story: this.story };
  }
  parts(P) {
    for (const sh of this.shots) {
      if (sh.k === 'r') P(sh.p, [sh.spin, sh.spin * 0.7, 0], [2.0, 1.4, 4.2], sh.c, { shape: 0.15, mat: 'paint' });
      else P(sh.p, [0, 0, 0], [1.3, 1.3, 1.3], [0.55, 1, 0.2], { em: 1, shape: 'sphere' });
    }
  }
  net() {
    const Z = this.z0, r = (v) => Math.round(v * 10) / 10;
    return { k: 'boss', x: this.x, z: this.z, b: this.bk, w: Z && Z.atk > 0 ? 1 : 0, h: Z ? Math.round(Z.hp) : 1, m: Z ? Z.max : 1, p: this.shots.map((s) => [s.k, r(s.p[0]), r(s.p[1]), r(s.p[2]), r(s.spin), CARS.indexOf(s.c), r(s.v[0]), r(s.v[1]), r(s.v[2])]) };
  }
}

// HALDEN BIOLAB (story): clear the dead out of the compound, then a survivor shows herself on the office roof
// COUNTDOWN (story): the army is going to firebomb a town in seven minutes. Get everyone off its roofs first.
export class CountdownEv extends Ev {
  static make(g, lvl = 1) {
    const H = g.heli.pos, M = g.map;
    // a city that isn't ours: the small cities and the Borough, with a few roofs low enough to land on
    const towns = (M.cities || []).filter((t) => t.kind !== 'city').map((t) => ({ x: t.x, z: t.z, y: t.y, r: Math.min(t.r || 230, 260), name: t.name || 'THE BOROUGH' }))
      .map((t) => [t, M.roofs.filter((r) => !r.loot && r.h < 40 && Math.hypot(r.x - t.x, r.z - t.z) < t.r)]).filter((q) => q[1].length >= 4);
    if (!towns.length) return null;
    const [t, roofs] = towns[Math.floor(Math.random() * towns.length)];
    return new CountdownEv(g, t, roofs.sort(() => Math.random() - 0.5).slice(0, Math.min(roofs.length, 4 + lvl)), lvl);
  }
  constructor(g, town, roofs, lvl = 1) {
    super('countdown', 'COUNTDOWN', town.x, town.z); this.town = town; this.story = true;
    this.t = Math.max(240, 420 - (lvl - 1) * 30); this.phase = 'run'; this.bombT = 0; this.warn = 0;
    this.resc = roofs.map((r) => { const e = new Rescue(r); e.story = true; e.roof.count = e.roof.start = 2 + Math.floor(Math.random() * 3); g.director.list.push(e); return e; });
    g.banner(`${town.name} · ${Math.floor(this.t / 60)}:${String(this.t % 60).padStart(2, '0')}`, 'THE BOMBERS ARE COMING · GET THEM OFF THE ROOFS', 'r', 4);
  }
  left() { return this.resc.reduce((a, e) => a + Math.max(0, e.roof.count), 0); }
  update(dt, g) {
    this.t -= dt;
    if (this.phase === 'run') {
      if (this.left() <= 0) {
        this.phase = 'saved'; this.t = Math.min(this.t, 25);
        g.storyHit?.('countdown', 1);
        g.banner('EVERYONE IS OFF THE ROOFS', 'NOW GET CLEAR OF THE TOWN', 'good', 4);
        g.radio?.("That's all of them! Now get out of there, pilot, the bombers aren't going to wait for you.", 6);
      }
      if (this.t <= 60 && this.warn < 1) { this.warn = 1; g.feed('ONE MINUTE TILL THE BOMBS', 'r'); g.radio?.('Sixty seconds, pilot! Grab who you can.', 4); }
    }
    if (this.phase !== 'bomb' && this.t <= 0) {
      this.phase = 'bomb'; this.bombT = 9;
      const lost = this.left();
      for (const e of this.resc) { e.roof.count = 0; e.roof.active = false; e.done = true; }
      g.feed('THE BOMBERS ARE OVERHEAD', 'r'); g.snd?.fail?.();
      if (lost) { g.banner('TOO LATE', `${lost} PEOPLE DIDN'T MAKE IT · THE ARMY WILL PICK ANOTHER TOWN`, 'bad', 4); this.failed = true; }
    }
    if (this.phase === 'bomb') {
      // a carpet of fire bombs walks across the town
      this.bombT -= dt; this.dropT = (this.dropT || 0) - dt;
      if (this.dropT <= 0) {
        this.dropT = 0.22;
        const a = Math.random() * 6.28, r = Math.sqrt(Math.random()) * this.town.r, x = this.town.x + Math.cos(a) * r, z = this.town.z + Math.sin(a) * r, p = [x, g.groundAt(x, z), z];
        g.blastAll?.(p, 16, 900, 20, 'bomb'); g.boom?.(p, 2.6); g.fires?.push({ pos: p, r: 12, t: 10, tick: 0, big: true });
        const H = g.heli; if (H && !H.dead && Math.hypot(H.pos[0] - x, H.pos[2] - z) < 25 && H.pos[1] - p[1] < 60) g.hurt?.(25, p);
      }
      if (this.bombT <= 0) this.done = true;
    }
  }
  marker() {
    const s = Math.max(0, Math.ceil(this.t)), tm = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    if (this.phase === 'bomb') return { p: [this.x, (this.town.y || 0) + 40, this.z], col: '#ff4a3a', icon: '💣', text: `${this.town.name} · BOMBS FALLING`, sub: 'STAY CLEAR', story: true };
    if (this.phase === 'saved') return { p: [this.x, (this.town.y || 0) + 40, this.z], col: '#ffd23a', icon: '💣', text: `GET CLEAR OF ${this.town.name}`, sub: `BOMBS IN ${tm}`, story: true };
    return { p: [this.x, (this.town.y || 0) + 40, this.z], col: s < 60 ? '#ff4a3a' : '#ffd23a', icon: '💣', text: `${this.town.name} · BOMBS IN ${tm}`, sub: `${this.left()} PEOPLE STILL ON THE ROOFS`, story: true };
  }
  net() { return { k: 'countdown', x: this.x, z: this.z }; }
}

// THE PIED PIPER (story): a huge horde in the hills. Fly low over it and your speaker plays: they follow you.
// Lead most of them into the army's target zone and the artillery wipes them out.
export class PiperEv extends Ev {
  static make(g, lvl = 1) {
    const sp = g.map.spire.pos;
    for (let k = 0; k < 60; k++) {
      const a = Math.random() * 6.28, d = 1500 + Math.random() * 1200, x = sp[0] + Math.cos(a) * d, z = sp[2] + Math.sin(a) * d;
      if (Math.abs(x) > WORLD - 400 || Math.abs(z) > WORLD - 400 || g.horde.blockedAt(x, z)) continue;
      // the target zone: further out, away from the city, on open ground with a clear walk to it
      const tx = x + Math.cos(a) * 380, tz = z + Math.sin(a) * 380;
      let ok = !g.horde.blockedAt(tx, tz);
      for (let i = 1; i < 10 && ok; i++) if (g.horde.blockedAt(x + (tx - x) * i / 10, z + (tz - z) * i / 10)) ok = false;
      if (ok) { const e = new PiperEv(x, z, tx, tz); e.size = Math.min(320, 160 + 40 * (lvl - 1)); return e; }
    }
    return null;
  }
  constructor(x, z, tx, tz) { super('piper', 'THE PIED PIPER', x, z); this.tx = tx; this.tz = tz; this.story = true; this.phase = 'wait'; this.n0 = 0; this.fireT = 0; }
  crowd(g) { return g.horde.list.filter((z) => z.alive && z.ev === this.id); }
  update(dt, g) {
    const H = g.heli; if (!H) return;
    if (this.phase === 'wait') {
      if (this.dist(g) > 900) return;
      for (let k = 0; k < (this.size || 160); k++) { const a = Math.random() * 6.28, r = Math.sqrt(Math.random()) * 55, x = this.x + Math.cos(a) * r, z = this.z + Math.sin(a) * r; if (g.horde.blockedAt(x, z)) continue; const zb = g.horde.spawn(k % 5 < 3 ? 'runner' : 'walker', x, z); zb.ev = this.id; zb.keep = true; this.n0++; }
      this.phase = 'lead';
      g.radio?.('There they are. Get down low over them, pilot, and the speaker will kick in. Then fly slowly to the red zone. Not too fast, or they will lose you.', 8);
      return;
    }
    const C = this.crowd(g);
    if (this.gy == null) this.gy = g.groundAt(this.tx, this.tz);
    if (this.phase === 'lead') {
      let cx = 0, cz = 0; for (const z of C) { cx += z.x; cz += z.z; } cx /= C.length || 1; cz /= C.length || 1;
      this.x = cx; this.z = cz;
      const agl = H.pos[1] - g.groundAt(H.pos[0], H.pos[2]), near = Math.hypot(H.pos[0] - cx, H.pos[2] - cz) < 220 && agl < 70 && !H.dead;
      g.piper = near ? [H.pos[0], H.pos[2]] : null;
      if (near) { this.toneT = (this.toneT || 0) - dt; if (this.toneT <= 0) { this.toneT = 0.4; const n = [523, 659, 784, 659][this.note = ((this.note || 0) + 1) % 4]; g.snd?.tone?.(n, n, 0.35, 0.06, 'triangle'); } }
      const inZone = C.filter((z) => Math.hypot(z.x - this.tx, z.z - this.tz) < 75).length;
      this.inZone = inZone;
      if (C.length && inZone >= Math.max(10, C.length * 0.6)) {
        this.phase = 'fire'; this.fireT = 7; g.piper = null;
        g.radio?.('They are in the zone! Fire mission, fire mission! Get out of there, pilot!', 5);
        g.banner('FIRE MISSION', 'GET CLEAR OF THE RED ZONE', 'r', 3);
      }
    } else if (this.phase === 'fire') {
      this.fireT -= dt; this.dropT = (this.dropT || 0) - dt;
      if (this.fireT < 5.5 && this.dropT <= 0) {
        this.dropT = 0.15;
        const a = Math.random() * 6.28, r = Math.sqrt(Math.random()) * 95, x = this.tx + Math.cos(a) * r, z = this.tz + Math.sin(a) * r, p = [x, g.groundAt(x, z), z];
        g.blastAll?.(p, 18, 2000, 25, 'bomb'); g.boom?.(p, 2.8); g.shake = Math.max(g.shake || 0, 0.3);
        const Hp = g.heli.pos; if (!g.heli.dead && Math.hypot(Hp[0] - x, Hp[2] - z) < 22 && Hp[1] - p[1] < 50) g.hurt?.(25, p);
      }
      if (this.fireT <= 0) {
        for (const z of C) if (Math.hypot(z.x - this.tx, z.z - this.tz) < 110) g.horde.damage(z, 1e5, [0, 5, 0], 'bomb');
        const left = this.crowd(g).length;
        this.done = true;
        for (const z of this.crowd(g)) z.keep = false;
        if (left < this.n0 * 0.5) { g.storyHit?.('piper', 1); g.banner('THE HORDE IS GONE', `${this.n0 - left} OF THEM IN ONE GO`, 'good', 4); }
        else g.banner('TOO MANY GOT AWAY', 'THEY ARE GATHERING AGAIN', 'bad', 3);
      }
    }
  }
  marker(g) {
    if (this.phase === 'wait') return { p: [this.x, 60, this.z], col: '#b02aff', icon: '♫', text: 'THE HORDE', sub: 'FLY OUT TO THEM', story: true };
    if (this.phase === 'fire') return { p: [this.tx, (this.gy || 0) + 40, this.tz], col: '#ff4a3a', icon: '💥', text: 'FIRE MISSION', sub: 'GET CLEAR', story: true };
    return { p: [this.tx, (this.gy || 0) + 40, this.tz], col: '#ff4a3a', icon: '◎', text: 'ARTILLERY ZONE', sub: `${this.inZone || 0} OF ${this.crowd(g).length} IN THE ZONE · FLY LOW AND SLOW, THEY FOLLOW YOUR MUSIC`, story: true };
  }
  parts(P) {
    if (this.phase === 'wait') return;
    // the zone: a red ring of flares on the ground
    for (let k = 0; k < 16; k++) { const a = k / 16 * 6.28, x = this.tx + Math.cos(a) * 75, z = this.tz + Math.sin(a) * 75; P([x, (this.gy || 0) + 0.5, z], [0, 0, 0], [0.6, 0.6, 0.6], [1, 0.15, 0.1], { em: 1, shape: 'sphere' }); }
    P([this.tx, (this.gy || 0) + 45, this.tz], [0, 0, 0], [2.5, 90, 2.5], [1, 0.2, 0.15], { em: 1, shape: 'cylY', alpha: 0.18 });
  }
  net() { return { k: 'piper', x: this.x, z: this.z }; }
}

// a run of joined-up road at least minL long, starting within reach
export function convoyPath(map, H, far, minL) {
  const R = map.roads;
  for (let tries = 0; tries < 60; tries++) {
    let i = Math.floor(Math.random() * R.length);
    if (Math.hypot(R[i][0] - H[0], R[i][1] - H[2]) > far) continue;
    const path = [];
    let L = 0;
    while (i < R.length && path.length < 60) {
      const r = R[i], len = Math.hypot(r[2] - r[0], r[3] - r[1]);
      path.push(Object.assign([...r], { len })); L += len;
      if (i + 1 >= R.length || Math.hypot(R[i + 1][0] - r[2], R[i + 1][1] - r[3]) > 0.5) break;
      i++;
    }
    if (L > minL) return path;
  }
  return null;
}

// ---------------------------------------------------------------- more SPECIAL OPS
// SEARCH AND RESCUE: a group went quiet somewhere in a town. You only know the area: fly low and slow over it. When
// you get close they fire a flare, and then it's a rescue (a big one).
export class SearchEv extends Ev {
  static make(g, lvl = 1) {
    const H = g.heli.pos, M = g.map;
    const areas = [...M.towns.filter((t) => t.kind === 'town'), ...(M.cities || []).filter((c) => c.kind !== 'city')].map((t) => ({ x: t.x, z: t.z, y: t.y || 0, r: Math.min(t.r || 200, 240), name: t.name || 'THE BOROUGH' }))
      .filter((t) => Math.hypot(t.x - H[0], t.z - H[2]) > 600 && Math.hypot(t.x - H[0], t.z - H[2]) < 3500);
    for (let k = 0; k < 20 && areas.length; k++) {
      const a = areas[Math.floor(Math.random() * areas.length)];
      const roofs = M.roofs.filter((r) => !r.loot && r.h < 45 && Math.hypot(r.x - a.x, r.z - a.z) < a.r);
      if (!roofs.length) continue;
      const roof = roofs[Math.floor(Math.random() * roofs.length)];
      // the search circle is centred somewhere near them, not right on top
      const jx = roof.x + (Math.random() - 0.5) * 220, jz = roof.z + (Math.random() - 0.5) * 220;
      return new SearchEv(a, roof, jx, jz, lvl);
    }
    return null;
  }
  constructor(area, roof, x, z, lvl) { super('sar', 'SEARCH AND RESCUE', x, z); this.area = area; this.roof = roof; this.r = 260; this.t = 480; this.lvl = lvl; this.found = null; this.flareT = 0; this.ring = null; }
  update(dt, g) {
    if (!this.ring) this.ring = Array.from({ length: 28 }, (_, k) => { const a = (k / 28) * Math.PI * 2, x = this.x + Math.cos(a) * this.r, z = this.z + Math.sin(a) * this.r; return [x, g.groundAt(x, z) + 0.6, z]; });
    if (!this.found) {
      this.t -= dt;
      const d = g.pilotDist ? g.pilotDist(this.roof.x, this.roof.z) : Math.hypot(g.heli.pos[0] - this.roof.x, g.heli.pos[2] - this.roof.z);
      if (d < 130) {
        const r = new Rescue(this.roof); r.story = true; r.roof.count = r.roof.start = Math.min(14, 6 + this.lvl * 2); r.fast = true;
        this.found = r; g.director.list.push(r); this.flareT = 0;
        g.banner('FOUND THEM!', 'A FLARE FROM THE ROOF · GET THEM OUT', 'good', 3); g.snd.checkpoint?.();
      } else if (this.t <= 0) { this.done = true; g.banner('NOTHING', 'THEIR RADIO WENT QUIET FOR GOOD', 'bad', 3); }
      return;
    }
    this.flareT -= dt;
    if (this.flareT <= 0 && this.found.roof.count > 0) { this.flareT = 3; g.fx?.sparks?.([this.roof.x, this.roof.top + 2, this.roof.z], 18, [1, 0.25, 0.15], 18, 1.6, 0.1, 25); }
    if (this.found.roof.count <= 0 || this.found.done) { this.done = true; g.storyHit?.('sar', 1); }
  }
  marker() {
    if (this.found) return null;
    const s = Math.max(0, Math.ceil(this.t));
    return { p: [this.x, (this.area.y || 0) + 40, this.z], col: '#ffb02a', icon: '?', text: `SEARCH AREA · ${this.area.name}`, sub: `FLY LOW OVER IT AND LOOK · ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`, story: true };
  }
  parts(P) {
    if (this.found || !this.ring) return;
    for (const p of this.ring) P(p, [0, 0, 0], [1.2, 1.2, 1.2], [1, 0.7, 0.15], { em: 1, shape: 'sphere' });
  }
  net() { return { k: 'sar', x: this.x, z: this.z }; }
}

// VIP EXTRACTION: one person the army needs, alone on a roof, and every zombie for miles knows it. Get them aboard,
// then get them to any base.
export class VipEv extends Ev {
  static make(g, lvl = 1) {
    const H = g.heli.pos;
    const c = g.map.roofs.filter((r) => !r.loot && r.h < 50 && (r.sx || 0) >= 12 && Math.hypot(r.x - H[0], r.z - H[2]) > 800 && Math.hypot(r.x - H[0], r.z - H[2]) < 3000 && !g.director.list.some((e) => e.roof && e.roof.box === r.box));
    if (!c.length) return null;
    return new VipEv(g, c[Math.floor(Math.random() * c.length)], lvl);
  }
  constructor(g, roof, lvl) {
    super('vip', 'VIP EXTRACTION', roof.x, roof.z);
    this.res = new Rescue(roof); this.res.story = true; this.res.fast = true; this.res.roof.count = this.res.roof.start = 1;
    g.director.list.push(this.res);
    this.phase = 'pick'; this.t = Math.max(300, 480 - lvl * 30); this.base0 = 0;
    this.who = ['DR. OKAFOR', 'CAPTAIN REYES', 'PROFESSOR LIND', 'THE MAYOR', 'DR. SATO'][Math.floor(Math.random() * 5)];
  }
  update(dt, g) {
    this.t -= dt;
    if (this.phase === 'pick') {
      if (this.res.roof.count <= 0) { this.phase = 'carry'; this.base0 = (g.run && g.run.rescued) || 0; g.banner(`${this.who} IS ABOARD`, 'GET THEM TO ANY BASE', 'good', 3); }
      else if (this.t <= 0) { this.done = true; this.res.done = true; this.res.roof.active = false; g.banner('TOO LATE', `THEY GOT TO ${this.who}`, 'bad', 3); }
      return;
    }
    if (g.heli && g.heli.dead && !g.client) { this.done = true; g.banner('VIP LOST', `${this.who} WAS ABOARD WHEN YOU WENT DOWN`, 'bad', 3); return; }
    if (((g.run && g.run.rescued) || 0) > this.base0) { this.done = true; g.storyHit?.('vip', 1); }
  }
  marker(g) {
    const s = Math.max(0, Math.ceil(this.t)), tm = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    if (this.phase === 'pick') return { p: [this.x, this.res.roof.top + 12, this.z], col: '#ff5aff', icon: '★', text: `VIP · ${this.who}`, sub: `PICK THEM UP · ${tm}`, story: true };
    const sp = g.map.spire.pos;
    return { p: [sp[0], sp[1] + 90, sp[2]], col: '#ff5aff', icon: '★', text: `${this.who} ABOARD`, sub: 'LAND AT ANY BASE', story: true };
  }
  net() { return { k: 'vip', x: this.x, z: this.z }; }
}

// IRONSIDE: the mountain army base, overrun. Get there and clear it (nine in ten of them) and it's yours: a base to
// refuel and rearm at, its guns on the walls, and the army's motor pool sells you vehicles for less.
export class IronsideEv extends Ev {
  constructor(base) { super('ironside', 'IRONSIDE', base.x, base.z); this.base = base; this.real = false; this.start = 340; this.pool = 340; this.left = 340; this.unspawned = 0; this.story = true; }
  update(dt, g) {
    const d = this.dist(g), B = this.base;
    if (!this.real) {
      if (d < 800) { this.real = true; this.unspawned = this.pool; g.feed(`IRONSIDE: ${this.pool} OF THEM INSIDE THE WALLS · CLEAR THE BASE`, 'r'); g.radio?.("Pilot, that's Ironside. The army's mountain base. It's full of them, but if we can clear it, it's ours: the walls, the guns, and the motor pool.", 8); }
      return;
    }
    const mine = g.horde.list.filter((z) => z.ev === this.id && z.alive);
    for (let k = 0; k < 40 && this.unspawned > 0; k++) {
      const x = B.x + (Math.random() - 0.5) * 2 * (B.r - 14), z = B.z + (Math.random() - 0.5) * 2 * (B.r - 14);
      if (g.horde.blockedAt(x, z)) continue;
      const zb = g.horde.spawn(this.mix(g), x, z); zb.ev = this.id; zb.keep = true; this.unspawned--;
    }
    this.left = mine.length + this.unspawned;
    if (d > 1300) { this.pool = this.left; this.real = false; for (const z of mine) z.alive = false; return; }   // you left: they stay put
    if (this.left <= Math.ceil(this.start * 0.1)) {
      this.done = true;
      g.save.iron = true; B.locked = false;
      g.addScrap(3000); g.career?.addXP(g, 800);
      g.banner('IRONSIDE IS OURS!', 'A NEW BASE · GUNS ON THE WALLS · MOTOR POOL 40% OFF · +⚙3,000', 'good', 5); g.snd.finish?.();
      for (const z of mine) { z.keep = false; z.ev = null; }
      g.saveNow?.();
    }
  }
  marker() {
    return { p: [this.x, (this.base.y || 0) + 45, this.z], col: '#ff6a2a', icon: '⚑', text: this.real ? `IRONSIDE · ${this.left} LEFT` : 'IRONSIDE ARMY BASE', sub: this.real ? `CLEAR THE BASE · ${Math.max(0, this.left - Math.ceil(this.start * 0.1))} TO GO` : 'OVERRUN · TAKE IT BACK', story: true };
  }
  net() { return { k: 'ironside', x: this.x, z: this.z }; }
}

export class Director {
  constructor() { this.list = []; this.newT = 6; }
  clear() { this.list.length = 0; this.newT = 6; this.bossT = 420; }
  start(g) { this.add(g, 'rescue'); this.add(g, 'rescue'); this.add(g, 'crate'); this.add(g, 'convoy'); this.hordeT = 70; this.add(g, 'horde'); }
  add(g, kind, opt = {}) {
    const H = g.heli.pos, map = g.map;
    let ev = null;
    // how far you hear calls for help: your radio, plus every mast you've got working
    const masts = (g.map.masts || []).filter((m) => m.on).length;
    const far = (g.S && g.S.radio ? (g.S.radio === 2 ? 9000 : 1900) : 1000) * (1 + masts * 0.35);
    if (kind === 'bridge') {
      const used = new Set(this.list.filter((e) => e.br).map((e) => e.br));
      const c = (map.bridges || []).filter((b) => !used.has(b));
      if (c.length) ev = new BridgeRescue(c[Math.floor(Math.random() * c.length)]);
    } else if (kind === 'horde') {
      // pick a town, and start the horde a long walk away from it on open ground
      const towns = map.towns.filter((t) => Math.hypot(t.x - H[0], t.z - H[2]) < far * 1.6 && !this.list.some((e) => e.town === t));
      for (let tries = 0; tries < 20 && towns.length && !ev; tries++) {
        const t = towns[Math.floor(Math.random() * towns.length)], a = Math.random() * 6.28, d = 650 + Math.random() * 250;
        const x = t.x + Math.cos(a) * d, z = t.z + Math.sin(a) * d;
        if (Math.abs(x) > WORLD - 50 || Math.abs(z) > WORLD - 50 || g.horde.blockedAt(x, z)) continue;
        ev = new HordeEv(t, x, z, Math.round(260 + Math.random() * 340 + Math.min(400, g.time * 0.5)));
        g.feed(`RADIO: A HORDE IS HEADING FOR ${t.name}`, 'r');
      }
    } else if (kind === 'rescue') {
      const used = new Set(this.list.filter((e) => e.kind === 'rescue').map((e) => e.roof.box.id));
      const c = map.roofs.filter((r) => !used.has(r.box.id) && !r.loot && Math.hypot(r.x - H[0], r.z - H[2]) > 150 && Math.hypot(r.x - H[0], r.z - H[2]) < far && r.h < 45);
      if (c.length) ev = new Rescue(c[Math.floor(Math.random() * c.length)]);
    } else if (kind === 'crash') {
      const used = new Set(this.list.filter((e) => e.kind === 'rescue').map((e) => e.roof.box.id));
      const c = map.roofs.filter((r) => !used.has(r.box.id) && !r.loot && (r.sx || 0) >= 16 && (r.sz || 0) >= 16 && r.h < 70 && Math.hypot(r.x - H[0], r.z - H[2]) > 250 && Math.hypot(r.x - H[0], r.z - H[2]) < far);
      if (c.length) { ev = new CrashSite(c[Math.floor(Math.random() * c.length)]); g.feed('RADIO: MAYDAY, MAYDAY · A HELICOPTER IS DOWN', 'y'); }
    } else if (kind === 'outbreak') {
      const towns = map.towns.filter((t) => t.kind === 'town' && Math.hypot(t.x - H[0], t.z - H[2]) < far * 1.4 && !this.list.some((e) => e.town === t));
      if (towns.length) { const t = towns[Math.floor(Math.random() * towns.length)]; ev = new Outbreak(t); g.feed(`RADIO: OUTBREAK IN ${t.name}`, 'r'); }
    } else if (kind === 'convoy') {
      const path = convoyPath(map, H, far, 700);
      if (path) { ev = new Convoy(path); g.feed('RADIO: SURVIVORS ARE MAKING A RUN FOR IT · ESCORT THE CONVOY', 'y'); }
    } else if (kind === 'convoyOLD') {
      // a run of joined-up road at least 700 m long, starting within reach
      const R = map.roads;
      for (let tries = 0; tries < 40 && !ev; tries++) {
        let i = Math.floor(Math.random() * R.length);
        if (Math.hypot(R[i][0] - H[0], R[i][1] - H[2]) > far) continue;
        const path = [];
        let L = 0;
        while (i < R.length && path.length < 40) {
          const r = R[i], len = Math.hypot(r[2] - r[0], r[3] - r[1]);
          path.push(Object.assign([...r], { len })); L += len;
          if (i + 1 >= R.length || Math.hypot(R[i + 1][0] - r[2], R[i + 1][1] - r[3]) > 0.5) break;
          i++;
        }
        if (L > 700) { ev = new Convoy(path); g.feed('RADIO: SURVIVORS ARE MAKING A RUN FOR IT · ESCORT THE CONVOY', 'y'); }
      }
    } else if (kind === 'boss') {
      // a giant walks out of its den and heads for the nearest town
      const lairs = map.lairs || {}, alive = new Set(this.list.filter((e) => e.kind === 'boss').map((e) => e.bk));
      const kinds = (opt.bk ? [opt.bk] : BOSS_TYPES).filter((k) => lairs[k] && !alive.has(k));
      if (kinds.length) {
        const bk = kinds[Math.floor(Math.random() * kinds.length)], L = lairs[bk];
        const t = (map.towns || []).filter((q) => Math.hypot(q.x - L.x, q.z - L.z) > 350).sort((a2, b2) => Math.hypot(a2.x - L.x, a2.z - L.z) - Math.hypot(b2.x - L.x, b2.z - L.z))[0];
        ev = new BossEv(bk, L.x + (Math.random() - 0.5) * 20, L.z + (Math.random() - 0.5) * 20, t || null, L);
        g.feed(`RADIO: ${BOSSES[bk].n} IS ON THE MOVE FROM ${L.name}`, 'r');
        g.radio?.(`Pilot, the masts are shaking. ${BOSSES[bk].n} just walked out of ${L.name}${t ? ` and it's heading for ${t.name}` : ''}. ${BOSSES[bk].lore}`, 10);
        g.roar?.(0.5);
      }
    } else if (kind === 'ship') {
      if (g.ship && !this.list.some((e) => e.ship)) { ev = new ShipRescue(g.ship); g.feed('RADIO: MAYDAY FROM THE CRUISE LINER IN THE RIVER · SURVIVORS ON THE HELIPAD', 'y'); }
    } else if (kind === 'train') {
      if (g.train && !g.train.down && !this.list.some((e) => e.kind === 'train')) { ev = new TrainEv(g, g.train, opt.lvl || 1); g.feed(`RADIO: THE TRAIN IS TAKING SURVIVORS TO ${ev.destSt.name} · KEEP THE LINE CLEAR`, 'y'); }
    } else if (kind === 'crate') {
      const spots = map.open.filter(([x, z]) => Math.hypot(x - H[0], z - H[2]) > 160 && Math.hypot(x - H[0], z - H[2]) < 1000 && !this.list.some((e) => Math.hypot(e.x - x, e.z - z) < 80) && g.groundAt(x, z) > WATER + 1);
      if (spots.length) { const [x, z] = spots[Math.floor(Math.random() * spots.length)]; ev = new Crate(x + (Math.random() - 0.5) * 8, z + (Math.random() - 0.5) * 8); }
    }
    if (ev) this.list.push(ev);
    return ev;
  }
  update(dt, g) {
    for (const e of this.list) e.update(dt, g);
    for (const e of this.list) if (e.done && e.kind === 'rescue') g.horde.dropField(`roof${e.roof.box.id}`);
    for (const e of this.list) if (e.done && e.kind === 'outbreak') g.horde.dropField(`ob${e.id}`);
    this.list = this.list.filter((e) => !e.done || (e.kind === 'crate' && e.carried));
    this.newT -= dt;
    const cap = (g.save && g.save.base && g.save.base.radar ? 7 : 5) + (g.coop ? g.coop.friends.size : 0);
    if (this.newT <= 0 && this.list.filter((e) => e.kind !== 'horde' && !e.story).length < cap) {
      this.newT = 30 + Math.random() * 20;
      const r = Math.random();
      const has = (k) => this.list.some((e) => e.kind === k);
      this.add(g, r < 0.1 && !this.list.some((e) => e.br) ? 'bridge' : r < 0.2 && !this.list.some((e) => e.crash) ? 'crash' : r < 0.3 && !has('outbreak') ? 'outbreak' : r < 0.4 && !has('convoy') ? 'convoy' : r < 0.47 && g.ship && !this.list.some((e) => e.ship) ? 'ship' : r < 0.54 && g.train && !has('train') ? 'train' : r < 0.8 ? 'rescue' : 'crate');
    }
    this.hordeT = (this.hordeT ?? 200) - dt;
    if (this.hordeT <= 0 && this.list.filter((e) => e.kind === 'horde' && !e.story).length < 2) { this.hordeT = 200 + Math.random() * 160; this.add(g, 'horde'); }
  }
  shootables(g) { return this.list.filter((e) => e.shootables).flatMap((e) => e.shootables(g)); }
}
