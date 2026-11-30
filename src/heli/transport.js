// DEAD AIR · THE TRAIN AND THE SHIP: things that move that you can land on.
//
// THE TRAIN runs round the railway loop (map.js builds the track and the stations) all the time: a diesel engine, three
// coaches and a flatcar. It stops at every station for a bit. The dead chase it, and when it's slow or stopped they
// climb up on the roofs and tear at it; at speed they get shaken off, and anything standing on the line gets run down
// (that hurts the train too). You can land on its roofs and ride along, and drop your team on top to shoot from there.
// THE SHIP is a cruise liner run aground in the river by the city, rocking gently. Survivors wait on the helipad at the
// back; the dead come up from below decks. Land on the pad (it rocks!) and press E.
//
// Both are made of DECKS: a flat, possibly tilted rectangle that moves. The world (terrain.js) asks them whether a box
// overlaps them and how high their top is under a point, so the helicopter's skids stand on them, and when it's sitting
// on one it's carried along with it (chopper.js).
import { WATER } from './terrain.js';

const wrap = (a) => ((a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;

export class Deck {
  constructor(id, hx, hz, depth = 3) {
    this.hx = hx; this.hz = hz; this.depth = depth;
    this.c = [0, -999, 0]; this.yaw = 0; this.sx = 0; this.sz = 0;     // centre (top surface), heading, tilt (rise per metre across / along)
    this.vel = [0, 0, 0]; this.spin = 0;
    this.box = { id, solid: true, color: [0.4, 0.4, 0.4], min: [0, 0, 0], max: [0, 0, 0], mover: this };
    this.env = { min: [0, 0, 0], max: [0, 0, 0] };
    this.on = true;
  }
  set(c, yaw, sx = 0, sz = 0, dt = 0) {
    if (dt > 0 && this.c[1] > -900) {
      for (let i = 0; i < 3; i++) this.vel[i] = (c[i] - this.c[i]) / dt;
      this.spin = wrap(yaw - this.yaw) / dt;
      if (Math.hypot(this.vel[0], this.vel[2]) > 80) { this.vel = [0, 0, 0]; this.spin = 0; }   // a jump (it went round the loop's join): no fling
    }
    this.c = c; this.yaw = yaw; this.sx = sx; this.sz = sz;
    const r = Math.hypot(this.hx, this.hz) + 0.5, rise = Math.abs(sx) * this.hx + Math.abs(sz) * this.hz;
    this.env.min[0] = c[0] - r; this.env.min[1] = c[1] - rise - this.depth; this.env.min[2] = c[2] - r;
    this.env.max[0] = c[0] + r; this.env.max[1] = c[1] + rise; this.env.max[2] = c[2] + r;
  }
  // world point -> [across, along]
  local(x, z) { const dx = x - this.c[0], dz = z - this.c[2], cs = Math.cos(this.yaw), sn = Math.sin(this.yaw); return [dx * cs - dz * sn, dx * sn + dz * cs]; }
  toWorld(lx, lz, up = 0) {
    const cs = Math.cos(this.yaw), sn = Math.sin(this.yaw);
    return [this.c[0] + lx * cs + lz * sn, this.c[1] + lx * this.sx + lz * this.sz + up, this.c[2] - lx * sn + lz * cs];
  }
  topAt(x, z) {
    if (!this.on) return null;
    const e = this.env;
    if (x < e.min[0] || x > e.max[0] || z < e.min[2] || z > e.max[2]) return null;
    const [lx, lz] = this.local(x, z);
    if (Math.abs(lx) > this.hx || Math.abs(lz) > this.hz) return null;
    return this.c[1] + lx * this.sx + lz * this.sz;
  }
  overlap(min, max) {
    const e = this.env;
    if (!this.on || max[0] < e.min[0] || min[0] > e.max[0] || max[2] < e.min[2] || min[2] > e.max[2] || max[1] < e.min[1] || min[1] > e.max[1]) return null;
    const t = this.topAt((min[0] + max[0]) / 2, (min[2] + max[2]) / 2);
    if (t == null || min[1] > t || max[1] < t - this.depth) return null;
    const b = this.box;
    b.min[0] = min[0] - 0.01; b.min[1] = t - this.depth; b.min[2] = min[2] - 0.01;
    b.max[0] = max[0] + 0.01; b.max[1] = t; b.max[2] = max[2] + 0.01;
    return b;
  }
}

// ---------------------------------------------------------------- THE TRAIN
const CARS = [
  { k: 'engine', len: 19, w: 3.1, roof: 4.3 },
  { k: 'coach', len: 18, w: 3.0, roof: 4.1 },
  { k: 'coach', len: 18, w: 3.0, roof: 4.1 },
  { k: 'coach', len: 18, w: 3.0, roof: 4.1 },
  { k: 'flat', len: 15, w: 2.9, roof: 1.45 },
];
const GAP = 1.4, CRUISE = 15, ACC = 0.9, DWELL = 18;

export class Train {
  constructor(rw) {
    this.rw = rw; this.L = rw.L;
    this.next = 1 % rw.stations.length; this.s = rw.stations[0].s + 1; this.v = 0; this.wait = 6;
    this.max = 900; this.hp = this.max; this.down = 0; this.t = 0; this.smoke = 0;
    let off = 0;
    this.cars = CARS.map((c, i) => {
      const car = { ...c, i, off: off + c.len / 2, deck: new Deck(`train${i}`, c.w / 2 + 0.7, c.len / 2 - 0.3, c.roof - 0.4), riders: 0, pos: [0, 0, 0], yaw: 0, pitch: 0 };
      car.tgt = { kind: 'chase', r: 2.2, alive: true, x: 0, z: 0, train: car };
      off += c.len + GAP;
      return car;
    });
    this.place(0);
  }
  decks() { return this.cars.map((c) => c.deck); }
  // where the track is, s metres round the loop: [x, y, z] (y = the top of the rails)
  at(s) {
    const { pts, cum, L } = this.rw;
    s = ((s % L) + L) % L;
    let lo = 0, hi = cum.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= s) lo = m; else hi = m; }
    const a = pts[lo], b = pts[(lo + 1) % pts.length], f = (s - cum[lo]) / Math.max(1e-6, cum[lo + 1] - cum[lo]);
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f + 0.35, a[2] + (b[2] - a[2]) * f];
  }
  get station() { return this.rw.stations[this.next]; }
  // how far ahead (round the loop) a point s is from here
  ahead(s) { return ((s - this.s) % this.L + this.L) % this.L; }
  place(dt) {
    for (const c of this.cars) {
      const sc = this.s - c.off, f = this.at(sc + c.len * 0.36), r = this.at(sc - c.len * 0.36);
      const yaw = Math.atan2(f[0] - r[0], f[2] - r[2]), hl = Math.hypot(f[0] - r[0], f[2] - r[2]) || 1, pitch = (f[1] - r[1]) / hl;
      c.pos = [(f[0] + r[0]) / 2, (f[1] + r[1]) / 2, (f[2] + r[2]) / 2]; c.yaw = yaw; c.pitch = pitch;
      c.deck.set([c.pos[0], c.pos[1] + c.roof, c.pos[2]], yaw, 0, pitch, dt);
      c.tgt.x = c.pos[0]; c.tgt.z = c.pos[2];
    }
  }
  // the host runs it; friends just get told where it is (sync)
  tick(dt, g) {
    this.t += dt;
    if (this.down > 0) {
      // broken down: smoking, stopped, slowly patched up by the crew
      this.down -= dt; this.v = 0; this.hp = Math.min(this.max, this.hp + this.max * 0.006 * dt);
      if (this.down <= 0) { this.hp = Math.max(this.hp, this.max * 0.5); g && g.feed && this.near(g, 1500) && g.feed('THE TRAIN IS RUNNING AGAIN', 'g'); }
    } else if (this.wait > 0) {
      this.wait -= dt; this.v = 0;
      if (this.wait <= 0 && g && this.near(g, 900)) g.feed?.(`THE TRAIN IS LEAVING ${this.rw.stations[(this.next - 1 + this.rw.stations.length) % this.rw.stations.length].name}`, 'y');
    } else {
      const d = this.ahead(this.station.s);
      const want = Math.min(CRUISE * (this.slow || 1), Math.sqrt(2 * ACC * Math.max(0, d - 0.5)));
      this.v += Math.max(-ACC * 2.5 * dt, Math.min(ACC * dt, want - this.v));
      if (d < 0.8 || (d > this.L - 5)) { this.v = 0; this.wait = DWELL; this.next = (this.next + 1) % this.rw.stations.length; this.arrived = this.rw.stations[(this.next - 1 + this.rw.stations.length) % this.rw.stations.length]; }
    }
    this.s = (this.s + this.v * dt) % this.L;
    this.place(dt);
    if (g && g.horde) this.zombies(dt, g);
    if (this.hp <= 0 && this.down <= 0) {
      this.hp = 0; this.down = 75; this.v = 0;
      if (g && this.near(g, 3000)) g.feed?.('THE TRAIN HAS BROKEN DOWN · THE CREW NEED A MINUTE', 'r');
      this.brokeN = (this.brokeN || 0) + 1;
    }
    this.smoke = this.down > 0 ? 1 : this.hp < this.max * 0.35 ? 0.5 : 0;
  }
  near(g, r) { const H = g.heli; return H && Math.hypot(H.pos[0] - this.cars[0].pos[0], H.pos[2] - this.cars[0].pos[2]) < r; }
  // the dead and the train: they chase it, climb on when it's slow, get shaken off when it's fast, get run down
  zombies(dt, g) {
    const E = this.cars[0], fx = Math.sin(E.yaw), fz = Math.cos(E.yaw), list = g.horde.list;
    if (!list.length) return;
    for (const c of this.cars) c.riders = 0;
    let hits = 0;
    const fast = this.v > 9;
    for (const z of list) {
      if (!z.alive) continue;
      if (z.st === 'ride' && z.ride && z.ride.car) {
        const c = z.ride.car; c.riders++;
        // shaken off at speed
        if (fast && Math.random() < dt * 0.06 * this.v) { z.st = 'fall'; z.ride = null; z.keep = false; z.vel = [Math.sin(c.yaw) * this.v * 0.5 + (Math.random() - 0.5) * 6, 2, Math.cos(c.yaw) * this.v * 0.5 + (Math.random() - 0.5) * 6]; }
        continue;
      }
      const dx = z.x - E.pos[0], dz = z.z - E.pos[2];
      if (Math.abs(dx) > 90 || Math.abs(dz) > 90) continue;
      // in front of the engine, on the line: run down
      const f = dx * fx + dz * fz, sd = dx * fz - dz * fx;
      if (this.v > 1.5 && f > 0 && f < E.len / 2 + 2.5 && Math.abs(sd) < 2.2 && z.st !== 'grab') {
        g.horde.damage(z, 400, [fx * this.v * 0.6 + Math.sign(sd || 1) * 4, 4, fz * this.v * 0.6], 'train'); hits++;
        continue;
      }
      // everything nearby with nothing better to do comes for the nearest carriage
      if (z.st === 'walk' && !z.tgt && Math.abs(dx) < 70 && Math.abs(dz) < 70) {
        let best = null, bd = 1e9;
        for (const c of this.cars) { const d2 = (z.x - c.pos[0]) ** 2 + (z.z - c.pos[2]) ** 2; if (d2 < bd) { bd = d2; best = c; } }
        if (best && bd < 70 * 70) z.tgt = best.tgt;
      }
    }
    if (hits) { this.hp -= hits * 3; this.v = Math.max(0, this.v - hits * 0.35); if (this.t - (this.thudT || 0) > 0.3) { this.thudT = this.t; if (this.near(g, 220)) g.snd?.burst?.(0.12, 180, 0.35, 'lowpass', 1); } }
    // the ones on the roofs tear at it
    let riders = 0; for (const c of this.cars) riders += c.riders;
    if (riders) this.hp -= riders * 1.6 * dt;
    this.riders = riders;
  }
  // a zombie that caught up with a carriage climbs on (only when it's slow enough to grab)
  board(z, car) {
    if (this.v > 6 || !z.alive || z.st === 'ride' || car.riders > 9) return false;
    z.st = 'ride'; z.keep = true; z.tgt = null;
    const lz = (Math.random() - 0.5) * (car.len - 3), lx = (Math.random() - 0.5) * (car.w - 0.8);
    z.ride = { car, deck: car.deck, lx, lz, face: Math.random() * 6.28 };
    return true;
  }
  sync(m) { if (!m) return; const [s, v, hp, down] = m; let d = s - this.s; if (Math.abs(d) > this.L / 2) d -= Math.sign(d) * this.L; this.s = Math.abs(d) > 40 ? s : this.s + d * 0.3; this.v = v; this.hp = hp; this.down = down; }
  net() { return [Math.round(this.s * 10) / 10, Math.round(this.v * 10) / 10, Math.round(this.hp), Math.round(this.down)]; }
  // drawn: an engine, coaches, a flatcar, with bogies and couplings
  parts(P, eye, t) {
    const E = this.cars[0];
    if (eye && Math.hypot(eye[0] - E.pos[0], eye[2] - E.pos[2]) > 2600) return;
    for (const c of this.cars) {
      const cs = Math.cos(c.yaw), sn = Math.sin(c.yaw), pitch = Math.atan(c.pitch);
      const L = (lx, ly, lz) => [c.pos[0] + lx * cs + lz * sn, c.pos[1] + ly + lz * c.pitch, c.pos[2] - lx * sn + lz * cs];
      const R = [-pitch, c.yaw, 0];
      const B = (lx, ly, lz, sx, sy, sz, col, o = {}) => P(L(lx, ly, lz), o.r ? [R[0] + o.r[0], R[1] + o.r[1], R[2] + o.r[2]] : R, [sx, sy, sz], col, o);
      const W = c.w, H2 = c.len / 2;
      // bogies and wheels
      for (const bz of [-H2 + 3, H2 - 3]) {
        B(0, 0.55, bz, W * 0.85, 0.5, 2.6, [0.12, 0.12, 0.12], { mat: 'metal' });
        for (const wz of [-0.8, 0.8]) for (const sd of [-1, 1]) B(sd * 0.72, 0.5, bz + wz, 0.12, 0.9, 0.9, [0.18, 0.17, 0.16], { shape: 'cyl', r: [0, Math.PI / 2, 0], mat: 'metal' });
      }
      B(0, 1.05, 0, W * 0.95, 0.3, c.len - 0.4, [0.15, 0.15, 0.16], { mat: 'metal' });                      // frame
      for (const ez of [-H2 - 0.5, H2 + 0.5]) if (!(c.i === 0 && ez > 0) && !(c.i === this.cars.length - 1 && ez < 0)) B(0, 1.05, ez, 0.3, 0.3, 1.2, [0.1, 0.1, 0.1], { mat: 'metal' });   // couplings
      if (c.k === 'engine') {
        const Y = [0.95, 0.72, 0.12], BL = [0.13, 0.2, 0.38];
        B(0, 2.6, -1.2, W - 0.5, 2.8, c.len - 6, BL, { shape: 0.08, mat: 'paint' });                       // the long hood
        B(0, 2.75, H2 - 2.6, W, 3.1, 4.4, BL, { shape: 0.08, mat: 'paint' });                             // the cab
        B(0, 4.35, H2 - 2.6, W + 0.1, 0.12, 4.6, [0.1, 0.12, 0.2], { mat: 'paint' });                     // cab roof
        B(0, 3.3, H2 - 0.37, W - 0.6, 1.0, 0.06, [0.1, 0.13, 0.16], { mat: 'glass' });                     // windscreen
        for (const sd of [-1, 1]) B(sd * (W / 2 + 0.02), 3.3, H2 - 2.6, 0.05, 0.9, 2.2, [0.1, 0.13, 0.16], { mat: 'glass' });
        for (const sd of [-1, 1]) B(sd * (W / 2 - 0.2), 1.7, 0, 0.06, 0.45, c.len - 1, Y, { mat: 'paint' }); // yellow stripe
        B(0, 1.5, H2 + 0.1, W, 0.9, 0.3, Y, { mat: 'paint' });                                              // the nose
        B(0, 1.15, H2 + 0.5, W * 0.95, 0.35, 0.6, [0.25, 0.25, 0.25], { mat: 'metal' });                   // plough
        for (const sd of [-0.8, 0.8]) B(sd, 2.2, H2 + 0.28, 0.35, 0.25, 0.05, [1, 0.95, 0.8], { em: 1 });  // headlights
        B(0, 4.6, H2 - 1.0, 0.25, 0.25, 0.25, [1, 0.2, 0.1], { em: (t * 1.5) % 1 < 0.5 ? 1 : 0.15, shape: 'sphere' });
        for (const z0 of [-H2 + 2.5, -H2 + 5.5]) B(0, 4.1, z0, 0.6, 0.35, 0.6, [0.2, 0.2, 0.2], { shape: 'cylY', mat: 'metal' });   // exhaust stacks
        for (let k = 0; k < 4; k++) B(0, 4.0, -2 + k * 1.6 - 3, W - 0.8, 0.06, 1.2, [0.25, 0.27, 0.3], { mat: 'metal' });           // radiator grilles
        B(0, 0.95, 0, W * 0.6, 0.8, 5, [0.1, 0.1, 0.1], { mat: 'metal' });                                 // fuel tank
        if (this.smoke || this.v > 1) {
          const k = (t * 3) % 1, sm = this.smoke ? 0.18 : 0.12;
          for (let i = 0; i < 4; i++) { const f = (k + i) / 4; B(0, 4.6 + f * 5, -H2 + 2.5 - f * this.v * 0.4, 0.8 + f * 2.5, 0.8 + f * 2.5, 0.8 + f * 2.5, this.smoke ? [0.12, 0.12, 0.12] : [0.4, 0.4, 0.42], { shape: 'sphere', alpha: sm * (1 - f) }); }
        }
      } else if (c.k === 'coach') {
        const SIDE = [0.62, 0.12, 0.1], CREAM = [0.88, 0.84, 0.72];
        B(0, 2.5, 0, W, 2.6, c.len - 0.3, SIDE, { shape: 0.06, mat: 'paint' });
        B(0, 3.95, 0, W - 0.1, 0.35, c.len - 0.3, [0.4, 0.4, 0.42], { shape: 0.3, mat: 'metal' });            // curved roof
        for (const sd of [-1, 1]) {
          B(sd * (W / 2 + 0.01), 2.95, 0, 0.04, 0.75, c.len - 1.6, CREAM, {});                                 // window band
          for (let k = 0; k < 7; k++) B(sd * (W / 2 + 0.03), 2.95, -H2 + 2.2 + k * (c.len - 4.4) / 6, 0.04, 0.6, 1.4, [0.12, 0.15, 0.18], { mat: 'glass' });
          for (const dz2 of [-H2 + 0.9, H2 - 0.9]) B(sd * (W / 2 + 0.02), 2.2, dz2, 0.04, 2.0, 0.9, [0.45, 0.08, 0.07], {});     // doors
        }
        for (const ez of [-H2, H2]) B(0, 2.4, ez, 1.4, 2.4, 0.4, [0.1, 0.1, 0.1], { shape: 0.2, mat: 'rubber' });   // gangways
      } else {
        // the flatcar, with crates and a tarp
        B(0, 1.3, 0, W, 0.25, c.len - 0.2, [0.32, 0.24, 0.16], { mat: 'wood' });
        for (const sd of [-1, 1]) for (let k = 0; k < 6; k++) B(sd * (W / 2 - 0.05), 1.8, -H2 + 1.2 + k * (c.len - 2.4) / 5, 0.1, 0.8, 0.1, [0.15, 0.15, 0.15], { mat: 'metal' });
        B(0, 2.0, -H2 + 2.6, 2.2, 1.2, 2.6, [0.25, 0.32, 0.2], { shape: 0.1, mat: 'cloth' });
        B(0.4, 1.85, H2 - 2.2, 1.2, 0.9, 1.2, [0.45, 0.35, 0.22], { mat: 'wood' });
      }
    }
  }
}

// ---------------------------------------------------------------- THE SHIP
export class Ship {
  constructor(sp) {
    this.x = sp.x; this.z = sp.z; this.yaw = sp.yaw; this.t = 0;
    this.base = WATER + 8.5;                                // the main deck
    this.deck = new Deck('ship', 12.5, 84, 12);
    this.upper = new Deck('shipup', 10, 22, 10);           // the superstructure top (you can land on it too)
    this.set(0);
  }
  decks() { return [this.upper, this.deck]; }
  set(dt) {
    const t = this.t, heave = Math.sin(t * 0.31) * 0.45, sx = Math.sin(t * 0.53) * 0.022, sz = Math.sin(t * 0.37 + 1) * 0.008;
    this.sx = sx; this.sz = sz; this.heave = heave;
    this.deck.set([this.x, this.base + heave, this.z], this.yaw, sx, sz, dt);
    // the superstructure: 12 m above the deck, centred a bit forward of the middle
    const c = this.deck.toWorld(0, 14, 12);
    this.upper.set(c, this.yaw, sx, sz, dt);
    this.deck.vel = [0, this.deck.vel[1], 0]; this.upper.vel = [0, this.upper.vel[1], 0];
    this.deck.spin = 0; this.upper.spin = 0;
  }
  tick(dt) { this.t += dt; this.set(dt); }
  // the helipad at the stern
  get pad() { return this.deck.toWorld(0, -66, 0); }
  // hatches the dead climb out of
  hatch(i) { return this.deck.toWorld([-6, 6, -5, 5][i % 4], [-40, -28, 50, 62][i % 4], 0); }
  parts(P, eye, t) {
    if (eye && Math.hypot(eye[0] - this.x, eye[2] - this.z) > 3000) return;
    const d = this.deck, roll = Math.atan(this.sx), pitch = Math.atan(this.sz);
    const R = [-pitch, this.yaw, roll];
    const B = (lx, ly, lz, sx, sy, sz, col, o = {}) => P(d.toWorld(lx, lz, ly), o.r ? [R[0] + o.r[0], R[1] + o.r[1], R[2] + o.r[2]] : R, [sx, sy, sz], col, o);
    const WH = [0.92, 0.92, 0.9], NAVY = [0.08, 0.12, 0.25], RED = [0.6, 0.1, 0.08], TEAK = [0.55, 0.4, 0.26], GL = [0.12, 0.18, 0.24];
    // the hull: dark below, white above, a red boot-top at the waterline, a pointed bow
    B(0, -10, 0, 25, 6, 166, RED, { shape: 0.1 });
    B(0, -5.25, 0, 25.2, 3.5, 166, NAVY, { shape: 0.08 });
    B(0, -1.78, 0, 25.2, 3.45, 166, WH, { shape: 0.05 });
    for (const sd of [-1, 1]) {
      B(sd * 6.6, -6.7, 88, 10, 12.6, 20, NAVY, { r: [0, sd * -0.45, 0], shape: 0.1 });                  // the bow, in two angled halves
      B(sd * 6.6, -1.78, 88, 10.05, 3.45, 20.05, WH, { r: [0, sd * -0.45, 0], shape: 0.1 });
      B(sd * 6.3, -0.06, 87, 9.4, 0.1, 18.5, TEAK, { r: [0, sd * -0.45, 0], mat: 'wood' });
    }
    B(0, -1.78, -84, 24.6, 3.45, 5, WH, { shape: 0.35 }); B(0, -5.25, -84, 24.4, 3.5, 5, NAVY, { shape: 0.35 });   // rounded stern
    for (const sd of [-1, 1]) for (const ry of [-1.2, -2.6]) for (let k = 0; k < 24; k++) B(sd * 12.62, ry, -76 + k * 6.5, 0.06, 0.55, 1.0, GL, { mat: 'glass' });   // two rows of cabin windows
    for (const sd of [-1, 1]) B(sd * 12.63, -3.3, 0, 0.05, 0.2, 164, [0.75, 0.6, 0.2], {});                            // gold stripe
    // the name on the stern
    B(0, -2.0, -86.6, 9, 0.9, 0.05, [0.08, 0.12, 0.25], {});
    B(0, -0.12, 0, 24.6, 0.25, 166, TEAK, { mat: 'wood' });                                           // the deck
    for (const sd of [-1, 1]) { B(sd * 12.4, 0.55, 0, 0.08, 1.1, 166, [0.85, 0.85, 0.85], { alpha: 0.6 }); B(sd * 12.4, 1.1, 0, 0.12, 0.08, 166, [0.6, 0.6, 0.6], { mat: 'metal' }); }
    // the helipad at the back: a big green square with a white H in a circle
    B(0, 0.04, -66, 21, 0.06, 21, [0.18, 0.32, 0.22], {});
    B(0, 0.08, -66, 15, 0.04, 15, [0.92, 0.92, 0.92], { shape: 'cylY' }); B(0, 0.1, -66, 13.4, 0.04, 13.4, [0.18, 0.32, 0.22], { shape: 'cylY' });
    B(-2.5, 0.12, -66, 1.1, 0.04, 7, [0.95, 0.95, 0.95], {}); B(2.5, 0.12, -66, 1.1, 0.04, 7, [0.95, 0.95, 0.95], {}); B(0, 0.12, -66, 4, 0.04, 1.1, [0.95, 0.95, 0.95], {});
    for (const a of [0, 1, 2, 3]) B(Math.cos(a * 1.57) * 10.3, 0.2, -66 + Math.sin(a * 1.57) * 10.3, 0.3, 0.3, 0.3, [0.4, 1, 0.4], { em: (t * 2 + a * 0.25) % 1 < 0.5 ? 1 : 0.2, shape: 'sphere' });
    // a pool and sun loungers
    B(0, 0.1, 30, 9, 0.2, 14, [0.25, 0.65, 0.8], { em: 0.15 });
    B(0, 0.05, 30, 11, 0.25, 16, [0.85, 0.85, 0.85], {});
    // the superstructure: three decks of cabins stepping back, the bridge up front, two funnels
    for (let k = 0; k < 3; k++) {
      const hz = 26 - k * 2.5, z0 = 14 - k * 1, w = 21 - k * 1;
      B(0, 2 + k * 4, z0, w, 4, hz * 2, WH, { shape: 0.04 });
      for (const sd of [-1, 1]) B(sd * (w / 2 + 0.02), 2.4 + k * 4, z0, 0.05, 1.6, hz * 2 - 3, GL, { mat: 'glass' });
    }
    B(0, 11.4, 36, 19, 1.6, 6, GL, { mat: 'glass' });                                                // the bridge windows
    for (const sd of [-1, 1]) B(sd * 11.5, 11.4, 36, 4.5, 1.2, 4, WH, {});                            // bridge wings
    for (const fz of [0, -10]) {
      B(0, 15.5, fz, 4.2, 7, 6.2, WH, { shape: 0.4 });                                                // funnel
      B(0, 18.4, fz, 4.3, 1.2, 6.3, NAVY, { shape: 0.4 });
      B(0, 16.6, fz, 4.25, 0.8, 6.25, RED, { shape: 0.4 });
    }
    B(0, 17, 30, 0.3, 10, 0.3, [0.6, 0.6, 0.6], { mat: 'metal' }); B(0, 21.6, 30, 3.5, 0.15, 0.15, [0.6, 0.6, 0.6], { mat: 'metal' });   // mast
    B(0, 22.3, 30, 0.3, 0.3, 0.3, [1, 1, 1], { em: (t * 0.8) % 1 < 0.15 ? 1 : 0.1, shape: 'sphere' });
    // lifeboats on davits down both sides
    for (const sd of [-1, 1]) for (let k = 0; k < 5; k++) {
      const lz = -4 + k * 8;
      B(sd * 11.4, 5.6, lz, 2.0, 1.4, 6.2, [1, 0.45, 0.08], { shape: 0.45 });
      B(sd * 11.4, 6.45, lz, 2.05, 0.3, 6.25, [0.95, 0.95, 0.95], { shape: 0.4 });
    }
    // hatches the dead come out of
    for (let i = 0; i < 4; i++) B([-6, 6, -5, 5][i], 0.25, [-40, -28, 50, 62][i], 2.2, 0.5, 2.2, [0.3, 0.32, 0.33], { mat: 'metal' });
    // deck clutter: loungers by the pool, crates the crew dumped, a crane forward
    for (const sd of [-1, 1]) for (let k = 0; k < 4; k++) B(sd * 7.5, 0.3, 24 + k * 3.2, 0.9, 0.3, 2.0, [0.95, 0.95, 0.92], {});
    for (const [lx, lz] of [[-8, -48], [-7, -46], [8, -50], [-6, 72]]) B(lx, 0.6, lz, 1.4, 1.2, 1.4, [0.45, 0.35, 0.22], { mat: 'wood' });
    B(5, 3.5, 70, 0.5, 7, 0.5, [0.85, 0.65, 0.1], { mat: 'paint' }); B(5, 6.8, 74, 0.4, 0.4, 8, [0.85, 0.65, 0.1], { r: [-0.3, 0, 0], mat: 'paint' });
  }
}
