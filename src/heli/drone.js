// DEAD AIR · THE DRONE: a small fixed-wing military UAV (a little Reaper) that rides under the helicopter's belly
// with its wings folded back.
//
//   0          launch it: it drops off the belly, swings its wings out, the pusher prop starts, and you're flying it (the helicopter
//              hovers on its own). 0 again sends it home: it flies back, hooks on, folds its wings and charges.
//   MOUSE      look (the camera gimbal); the plane banks round to fly the way you're looking
//   W/S        faster / slower        SPACE / SHIFT  climb / dive
//   CLICK      fire a missile (strike drones). You steer it: it flies to wherever the middle of the screen is.
//   C          camera: FPV, THERMAL (with a thermal camera), CHASE
//   RIGHT CLICK zoom (with the zoom camera)
//
// It always has a 2-minute battery and a 750 m radio range, it's fragile, and a wreck is rebuilt at a base (3 REARM).
// Everything about it comes from its own upgrades (data.js: drone, dmis, dmag, darm, dmot, dchg, dcam).
import { WATER } from './terrain.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };

const STYLE = `
.da-dcam { position: absolute; inset: 0; pointer-events: none; font: 700 12px/1.2 ui-monospace, Menlo, Consolas, monospace; color: #e8ffe8; text-shadow: 0 0 3px #000, 0 0 1px #000; letter-spacing: .06em; }
.da-dcam.hidden { display: none; }
.da-dcam .vig { position: absolute; inset: 0; background: radial-gradient(ellipse at center, transparent 55%, rgba(0,0,0,.55) 100%); }
.da-dcam .scan { position: absolute; inset: 0; background: repeating-linear-gradient(0deg, rgba(255,255,255,.035) 0 1px, transparent 1px 3px); }
.da-dcam .noise { position: absolute; inset: 0; opacity: 0; background: repeating-linear-gradient(90deg, rgba(255,255,255,.18) 0 2px, rgba(0,0,0,.25) 2px 5px, rgba(255,255,255,.06) 5px 9px); mix-blend-mode: overlay; }
.da-dcam .hit { position: absolute; inset: 0; opacity: 0; box-shadow: inset 0 0 120px rgba(255,30,20,.9); }
.da-dcam .fr { position: absolute; width: 46px; height: 46px; border: 2px solid rgba(232,255,232,.85); }
.da-dcam .fr.a { left: 6%; top: 9%; border-right: 0; border-bottom: 0; } .da-dcam .fr.b { right: 6%; top: 9%; border-left: 0; border-bottom: 0; }
.da-dcam .fr.c { left: 6%; bottom: 11%; border-right: 0; border-top: 0; } .da-dcam .fr.d { right: 6%; bottom: 11%; border-left: 0; border-top: 0; }
.da-dcam .ret { position: absolute; left: 50%; top: 50%; width: 64px; height: 64px; margin: -32px 0 0 -32px; }
.da-dcam .ret i { position: absolute; background: #e8ffe8; box-shadow: 0 0 2px #000; }
.da-dcam .ret i:nth-child(1) { left: 31px; top: 0; width: 2px; height: 20px; } .da-dcam .ret i:nth-child(2) { left: 31px; bottom: 0; width: 2px; height: 20px; }
.da-dcam .ret i:nth-child(3) { top: 31px; left: 0; height: 2px; width: 20px; } .da-dcam .ret i:nth-child(4) { top: 31px; right: 0; height: 2px; width: 20px; }
.da-dcam .ret b { position: absolute; left: 22px; top: 22px; width: 16px; height: 16px; border: 2px solid #e8ffe8; border-radius: 50%; }
.da-dcam .ret.armed i, .da-dcam .ret.armed b { background-color: #ff5a3c; border-color: #ff5a3c; }
.da-dcam .ret.armed b { background: transparent; }
.da-dcam .top { position: absolute; top: 3.5%; left: 0; right: 0; text-align: center; font-size: 14px; }
.da-dcam .top span { display: inline-block; min-width: 54px; }
.da-dcam .rec { position: absolute; top: 3.5%; left: 7%; } .da-dcam .rec i { display: inline-block; width: 9px; height: 9px; border-radius: 50%; background: #ff3b30; margin-right: 6px; vertical-align: -1px; }
.da-dcam .mode { position: absolute; top: 3.5%; right: 7%; }
.da-dcam .lft { position: absolute; left: 7%; top: 42%; line-height: 1.7; }
.da-dcam .rgt { position: absolute; right: 7%; top: 42%; line-height: 1.7; text-align: right; }
.da-dcam .bat { display: inline-block; width: 70px; height: 9px; border: 1px solid #e8ffe8; vertical-align: -1px; margin-left: 6px; position: relative; }
.da-dcam .bat u { position: absolute; left: 1px; top: 1px; bottom: 1px; background: #8dff8d; }
.da-dcam .bat.low u { background: #ff5a3c; }
.da-dcam .sig { display: inline-flex; gap: 2px; align-items: flex-end; height: 12px; margin-left: 6px; vertical-align: -1px; }
.da-dcam .sig i { width: 4px; background: rgba(232,255,232,.25); } .da-dcam .sig i.on { background: #e8ffe8; }
.da-dcam .bot { position: absolute; bottom: 4%; left: 0; right: 0; text-align: center; }
.da-dcam .mis { font-size: 16px; letter-spacing: .25em; margin-bottom: 4px; }
.da-dcam .help { opacity: .75; font-size: 11px; }
.da-dcam .warn { position: absolute; top: 24%; left: 0; right: 0; text-align: center; font-size: 16px; color: #ff5a3c; }
.da-ondrone .da-cross, .da-ondrone .da-evs, .da-ondrone .da-map, .da-ondrone .da-help, .da-ondrone .da-left, .da-ondrone .da-flight, .da-ondrone .da-right, .da-ondrone .da-tbtn, .da-ondrone .da-status, .da-ondrone .da-acts, .da-ondrone .da-radio, .da-ondrone .da-tut, .da-ondrone .da-pit, .da-ondrone .da-banner, .da-ondrone .da-wx { display: none !important; }
.da-ondrone .da-feed { bottom: 16%; }
.da-dcam.chase .vig, .da-dcam.chase .scan, .da-dcam.chase .fr, .da-dcam.chase .lft, .da-dcam.chase .top { display: none; }
`;

export class Drone {
  constructor(g, D) {
    this.g = g; this.D = D;
    this.state = 'dock'; this.bat = D.bat; this.mis = D.mis; this.hp = D.hp;
    this.p = [0, 0, 0]; this.v = [0, 0, 0]; this.yaw = 0; this.camYaw = 0; this.look = -0.15; this.tp = 0; this.tr = 0; this.spd = 0;
    this.fold = 0; this.spin = 0; this.spinA = 0; this.ctl = false; this.view = 0; this.zoom = false;
    this.missiles = []; this.trail = []; this.cd = 0; this.misT = 0; this.t = 0; this.hitT = 0; this.warn = {};
  }
  get out() { return this.state !== 'dock' && this.state !== 'broken'; }
  get flying() { return this.state === 'fly' || this.state === 'launch'; }
  dockPoint() { return this.g.heli.toWorld([0, -1.48, 0.4]); }
  feed(t, c) { this.g.feed(t, c); }

  // ---- 0
  key() {
    const g = this.g, H = g.heli, D = this.D;
    if (this.state === 'fly' || this.state === 'launch') { this.state = 'home'; this.ctl = false; this.feed('UAV RETURNING TO THE HELICOPTER', 'y'); this.view0(); return; }
    if (this.state === 'home') { this.state = 'fly'; this.ctl = true; this.feed('BACK ON THE DRONE', 'y'); return; }
    if (this.state === 'broken' || this.state === 'fall') { this.feed('THE DRONE IS WRECKED · REBUILD IT AT A BASE (3 REARM)', 'r'); return; }
    if (this.state === 'docking') return;
    if (this.bat < D.bat * 0.25) { this.feed(`DRONE STILL CHARGING · ${Math.round((this.bat / D.bat) * 100)}%`, 'y'); return; }
    if (H.dead) return;
    this.state = 'launch'; this.launchT = 0; this.ctl = true; this.trackPt = null; this.reacq = 1.2; this.fold = 0; this.spin = 0; this.warn = {};
    this.p = this.dockPoint(); this.v = H.vel.slice(); this.yaw = this.camYaw = Math.atan2(H.fwd[0], H.fwd[2]); this.look = -0.3; this.tp = this.tr = 0; this.spd = Math.max(12, Math.hypot(H.vel[0], H.vel[2]));
    this.feed(`UAV AWAY · MOUSE AIMS THE CAMERA (LET GO AND IT LOCKS ON, AND THE UAV CIRCLES IT) · A/D TURN · W/S SPEED · SPACE/SHIFT CLIMB/DIVE${D.mis ? ' · CLICK MISSILE' : ''} · C CAMERA · 0 HOME`, 'g');
    g.snd.click?.(900, 0.35); g.snd.grappleRelease?.();
  }
  view0() { this.g.canvas.style.filter = ''; }

  // ---- your hands on the sticks
  input(dt) {
    const g = this.g, D = this.D;
    if (!this.flying) return;
    const k = (c) => (g.key(c) ? 1 : 0), sens = 0.0022 * (g.save.sens || 1);
    if (g.hit('KeyC')) {
      const views = D.cam ? [0, 1, 2] : [0, 2];
      this.view = views[(views.indexOf(this.view) + 1) % views.length];
      g.flash?.(['FPV CAMERA', 'THERMAL CAMERA', 'CHASE CAMERA'][this.view]);
    }
    // the camera: move the mouse to look about; let go and it locks on to that spot on the ground and stays on it
    const mx = g.mx * sens + (k('ArrowRight') - k('ArrowLeft')) * 1.4 * dt, my = g.my * sens * (g.save.invert ? -1 : 1) - (k('ArrowUp') - k('ArrowDown')) * 1.2 * dt;
    if (mx || my) { this.camYaw -= mx; this.look = clamp(this.look - my, -1.5, 0.5); this.trackPt = null; this.reacq = 0.2; }
    this.want = { thr: k('KeyW') - k('KeyS'), up: k('Space') - (k('ShiftLeft') || k('ShiftRight')), turn: k('KeyD') - k('KeyA') };
    this.zoom = D.cam === 2 && g.btn.has(2);
    this.cd = Math.max(0, this.cd - dt);
    if ((g.clk.has(0) || g.hit('KeyF')) && g.locked) {
      if (!D.mis) this.feed('A SCOUT UAV HAS NO MISSILES · A STRIKE UAV DOES', 'y');
      else if (this.mis <= 0) this.feed('NO MISSILES LEFT · SEND IT HOME (0) TO RELOAD', 'y');
      else if (this.cd <= 0 && this.state === 'fly') this.fire();
    }
  }
  // where the middle of the screen is pointing
  aimPoint() {
    const g = this.g, c = this.cam();
    if (!c) return null;
    const hit = g.world.raycast(c.eye, c.look, 900);
    return hit ? hit.point : [c.eye[0] + c.look[0] * 900, c.eye[1] + c.look[1] * 900, c.eye[2] + c.look[2] * 900];
  }
  fire() {
    const g = this.g;
    this.cd = 0.9; const side = this.mis % 2 ? 1 : -1; this.mis--;
    const o = this.local(side * (this.D.tier >= 3 ? 0.55 : 0.4), -0.12, 0.05);
    const tp = this.aimPoint() || [o[0], o[1] - 50, o[2]];
    this.missiles.push({ p: o, v: [this.v[0], this.v[1] - 1, this.v[2]], d: norm([tp[0] - o[0], tp[1] - o[1], tp[2] - o[2]]), tp, t: 0, puff: 0 });
    g.snd.burst?.(0.12, 600, 0.3, 'lowpass', 1);
    setTimeout(() => g.snd.burst?.(0.5, 1400, 0.3, 'bandpass', 0.8), 150);
  }
  // a point on the drone (local x across, y up, z forward) in the world
  local(lx, ly, lz) {
    const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw), cp = Math.cos(this.tp), sp = Math.sin(this.tp), cr = Math.cos(this.tr), sr = Math.sin(this.tr);
    let x = lx * cr - ly * sr, y = lx * sr + ly * cr, z = lz;            // roll
    const y2 = y * cp - z * sp, z2 = y * sp + z * cp; y = y2; z = z2;      // pitch (nose down for +)
    return [this.p[0] + x * cy + z * sy, this.p[1] + y, this.p[2] - x * sy + z * cy];
  }

  // ---- every frame
  tick(dt) {
    const g = this.g, D = this.D, H = g.heli;
    this.t += dt; this.hitT = Math.max(0, this.hitT - dt);
    this.missileTick(dt);
    this.spinA += this.spin * dt * 70;
    if (this.state === 'dock' || this.state === 'broken') {
      this.spin = Math.max(0, this.spin - dt);
      if (this.state === 'dock') {
        if (this.bat < D.bat) { this.bat = Math.min(D.bat, this.bat + (D.bat / D.charge) * dt); if (this.bat >= D.bat) this.feed('DRONE CHARGED AND READY (0)', 'g'); }
        if (this.mis < D.mis) { this.misT += dt; if (this.misT > D.charge / Math.max(1, D.mis)) { this.misT = 0; this.mis++; } }
        this.hp = Math.min(D.hp, this.hp + D.hp * 0.05 * dt);
      }
      this.audio(dt);
      return;
    }
    // battery and radio
    const dist = Math.hypot(this.p[0] - H.pos[0], this.p[2] - H.pos[2]);
    this.dist = dist;
    if (this.state !== 'fall' && this.state !== 'docking') {
      this.bat -= dt;
      if (this.bat < 30 && !this.warn.bat) { this.warn.bat = true; this.feed('DRONE BATTERY LOW · 30 SECONDS · PRESS 0 TO BRING IT HOME', 'r'); }
      if (dist > D.range - 100 && !this.warn.rng) { this.warn.rng = true; this.feed('DRONE SIGNAL WEAK · TURN BACK', 'r'); } else if (dist < D.range - 150) this.warn.rng = false;
      if (this.bat <= 0) this.down('THE DRONE\'S BATTERY DIED');
      else if (dist > D.range) this.down('DRONE SIGNAL LOST');
      if (H.dead) this.down('NO HELICOPTER TO FLY IT FROM');
    }
    const v = this.v;
    if (this.state === 'launch') {
      // dropping off the belly: arms unfold, motors spin up, then it catches itself
      // dropped off the belly: wings swing out, the prop starts, it dives a little to pick up speed and pulls out
      this.launchT += dt; this.fold = Math.min(1, this.launchT / 0.5); this.spin = Math.min(1, this.launchT / 0.5);
      this.spd = Math.min(this.D.spd * 0.75, this.spd + 12 * dt);
      const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
      v[0] = fx * this.spd; v[2] = fz * this.spd; v[1] += ((this.fold < 0.6 ? -4 : 0) - v[1]) * (1 - Math.exp(-4 * dt));
      this.tp = clamp(-Math.atan2(v[1], this.spd), -0.6, 0.6);
      if (this.launchT > 0.9) { this.state = 'fly'; g.snd.tone?.(220, 380, 0.5, 0.05, 'sawtooth'); }
    } else if (this.state === 'fly') {
      // a plane: always flying forward, banking round to the way you're looking, climbing or diving on SPACE/SHIFT
      const w = this.want || { thr: 0, up: 0 }, D = this.D;
      const tgt = D.spd * (w.thr > 0 ? 1 : w.thr < 0 ? 0.5 : 0.72);
      this.spd += clamp(tgt - this.spd, -9 * dt, 6 * dt);
      // the camera holds on to the spot you left it on
      if (!this.trackPt) { this.reacq = (this.reacq || 0) - dt; if (this.reacq <= 0) { const c = this.cam(); const h = c && g.world.raycast(c.eye, c.look, 1200); if (h) this.trackPt = h.point.slice(); else this.reacq = 0.3; } }
      else { const c = this.cam(); if (c) { const d = [this.trackPt[0] - c.eye[0], this.trackPt[1] - c.eye[1], this.trackPt[2] - c.eye[2]]; this.camYaw = Math.atan2(d[0], d[2]); this.look = clamp(Math.atan2(d[1], Math.hypot(d[0], d[2])), -1.5, 0.5); } }
      // steering: A/D to turn yourself; leave it and it circles whatever the camera is locked on (or flies straight)
      const rate = 0.5 + 10 / Math.max(10, this.spd);
      let want = this.yaw;
      if (w.turn) want = this.yaw - w.turn * 1.2;
      else if (this.trackPt) {
        const rx = this.p[0] - this.trackPt[0], rz = this.p[2] - this.trackPt[2], dist = Math.hypot(rx, rz) || 1, OR = 90;
        const tx = -rz / dist, tz = rx / dist, k2 = clamp((dist - OR) / OR, -1, 1.5);
        want = Math.atan2(tx - (rx / dist) * k2, tz - (rz / dist) * k2);
      }
      const dy = Math.atan2(Math.sin(want - this.yaw), Math.cos(want - this.yaw));
      this.yaw += clamp(dy, -rate * dt, rate * dt);
      this.tr += (clamp(-dy * 1.3, -0.8, 0.8) - this.tr) * (1 - Math.exp(-4 * dt));
      const gy = g.groundAt(this.p[0], this.p[2]);
      let vy = w.up * D.climb * 1.4;
      if (!w.up) vy = v[1] * Math.exp(-2.5 * dt);
      if (this.p[1] < gy + 6 && w.up >= 0) vy = Math.max(vy, (gy + 6 - this.p[1]) * 2.5);   // it won't fly into the ground on its own
      v[1] += (vy - v[1]) * (1 - Math.exp(-3 * dt));
      const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
      v[0] = fx * this.spd; v[2] = fz * this.spd;
      this.tp += (clamp(-Math.atan2(v[1], this.spd), -0.7, 0.7) - this.tp) * (1 - Math.exp(-5 * dt));
      this.spin = 0.6 + 0.4 * (this.spd / D.spd);
    } else if (this.state === 'home') {
      // flying home: steer for the helicopter, slow down as it gets close, then hook on
      const t = this.dockPoint(), d = [t[0] - this.p[0], t[1] - this.p[1], t[2] - this.p[2]], L = Math.hypot(...d) || 1;
      const want = Math.atan2(d[0], d[2]), dy = Math.atan2(Math.sin(want - this.yaw), Math.cos(want - this.yaw));
      this.yaw += clamp(dy, -1.4 * dt, 1.4 * dt); this.tr += (clamp(-dy * 1.3, -0.8, 0.8) - this.tr) * (1 - Math.exp(-4 * dt));
      this.spd += clamp(clamp(L * 0.6, 10, this.D.spd * 0.85) - this.spd, -9 * dt, 6 * dt);
      const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
      v[0] = fx * this.spd; v[2] = fz * this.spd; v[1] += (clamp(d[1] * 0.8, -8, 8) - v[1]) * (1 - Math.exp(-3 * dt));
      this.tp *= Math.exp(-3 * dt); this.camYaw = this.yaw;
      if (L < 7) { this.state = 'docking'; this.dockT = 0; }
    } else if (this.state === 'docking') {
      // up into the clamp, arms fold back, motors stop
      this.dockT += dt; const t = this.dockPoint();
      for (let i = 0; i < 3; i++) { this.p[i] += (t[i] - this.p[i]) * Math.min(1, dt * 6); v[i] = H.vel[i]; }
      this.fold = Math.max(0, 1 - this.dockT / 0.5); this.spin = Math.max(0, 1 - this.dockT / 0.6); this.tr *= 0.9; this.tp *= 0.9;
      this.yaw += Math.atan2(Math.sin(Math.atan2(H.fwd[0], H.fwd[2]) - this.yaw), Math.cos(Math.atan2(H.fwd[0], H.fwd[2]) - this.yaw)) * Math.min(1, dt * 8);
      if (this.dockT > 0.65) { this.state = 'dock'; this.ctl = false; this.misT = 0; this.view0(); this.feed(`DRONE DOCKED · CHARGING (${Math.round(this.D.charge)}s FROM FLAT)`, 'g'); g.snd.click?.(1200, 0.35); }
      this.audio(dt);
      return;
    } else if (this.state === 'fall') {
      v[1] -= 9.8 * dt; this.spin = Math.max(0, this.spin - dt * 0.8); this.tr += dt * 2.5; this.yaw += dt * 1.5; this.tp = Math.min(1.2, this.tp + dt);
    }
    // moving, and what it hits
    const old = this.p.slice();
    for (let i = 0; i < 3; i++) this.p[i] += v[i] * dt;
    const gy = g.groundAt(this.p[0], this.p[2]), sp = Math.hypot(v[0], v[1], v[2]), r = this.D.tier >= 3 ? 0.9 : 0.7;
    const wall = g.world.firstOverlap([this.p[0] - r, this.p[1] - 0.15, this.p[2] - r], [this.p[0] + r, this.p[1] + 0.15, this.p[2] + r]);
    const water = this.p[1] < WATER + 0.2 && gy <= WATER + 0.2;
    if (wall || this.p[1] < gy + 0.25 || water) {
      if (this.state === 'fall' || water) { this.wreck(water); return; }
      this.p = old; if (this.p[1] < gy + 0.25) this.p[1] = gy + 0.25;
      if (sp > 4 && this.state !== 'home') { this.hurt(sp * (this.D.tough ? 1.3 : 2.6)); this.spd *= 0.4; g.fx.sparks(this.p, 8, [1, 0.8, 0.5], 4, 0.3, 0.04, 1); g.snd.click?.(700, 0.3, 2); }
      for (let i = 0; i < 3; i++) v[i] *= -0.25;
      if (this.state === 'home') this.p[1] += 6 * dt;
    }
    // the dead swat at it when it's low over them
    if (this.state === 'fly') {
      this.swat = (this.swat || 0) - dt;
      if (this.swat <= 0) {
        this.swat = 0.25; let n = 0;
        for (const z of g.horde.list) if (z.alive && Math.abs(z.x - this.p[0]) < 1.5 && Math.abs(z.z - this.p[2]) < 1.5 && this.p[1] - z.y < 2.6 && this.p[1] - z.y > -0.5) n += z.type === 'brute' ? 3 : 1;
        if (n) { this.hurt(n * 3); if (!this.warn.grab || this.t - this.warn.grab > 3) { this.warn.grab = this.t; this.feed('THEY\'RE GRABBING THE DRONE · CLIMB!', 'r'); } }
      }
    }
    this.audio(dt);
  }
  hurt(d) {
    if (this.state !== 'fly' && this.state !== 'launch') return;
    this.hp -= d; this.hitT = 0.35; this.g.shake = Math.max(this.g.shake || 0, this.ctl ? 0.2 : 0);
    if (this.hp <= 0) this.down('THE DRONE IS WRECKED');
  }
  down(msg) {
    if (this.state === 'fall' || this.state === 'broken') return;
    this.state = 'fall'; this.feed(`${msg} · REBUILD IT AT A BASE (3 REARM)`, 'r'); this.g.snd.slam?.(0.2);
    this.g.fx.sparks(this.p, 12, [1, 0.6, 0.3], 5, 0.5, 0.05, 2);
  }
  wreck(water) {
    const g = this.g;
    this.state = 'broken'; this.ctl = false; this.bat = 0; this.mis = 0; this.view0();
    if (water) g.fx.dust?.(this.p, 4); else { g.boom(this.p, 0.45); g.fx.sparks(this.p, 16, [1, 0.7, 0.3], 6, 0.6, 0.05, 2); }
    this.wreckAt = this.p.slice();
  }
  // ---- missiles: drop off the rail, light up, and fly to wherever you're looking (you steer them)
  missileTick(dt) {
    const g = this.g, D = this.D;
    for (const m of this.missiles) {
      m.t += dt;
      if (m.t < 0.18) { m.v[1] -= 9.8 * dt; for (let i = 0; i < 3; i++) m.p[i] += m.v[i] * dt; continue; }
      if (this.ctl && this.state === 'fly') { const a = this.aimPoint(); if (a) m.tp = a; }
      const want = norm([m.tp[0] - m.p[0], m.tp[1] - m.p[1], m.tp[2] - m.p[2]]), turn = Math.min(1, 3.2 * dt);
      m.d = norm([m.d[0] + (want[0] - m.d[0]) * turn, m.d[1] + (want[1] - m.d[1]) * turn, m.d[2] + (want[2] - m.d[2]) * turn]);
      const sp = Math.min(110, 25 + (m.t - 0.18) * 260), step = sp * dt;
      let boom = m.t > 7;
      const hit = !boom && g.world.raycast(m.p, m.d, step);
      const n = hit ? hit.point.slice() : [m.p[0] + m.d[0] * step, m.p[1] + m.d[1] * step, m.p[2] + m.d[2] * step];
      if (hit || n[1] < g.groundAt(n[0], n[2]) + 0.15) boom = true;
      if (!boom) for (const z of g.horde.list) if (z.alive && Math.abs(z.x - n[0]) < 1.1 && Math.abs(z.z - n[2]) < 1.1 && Math.abs(z.y + 1 - n[1]) < 1.3) { boom = true; break; }
      m.p = n;
      m.puff -= dt; if (m.puff <= 0) { m.puff = 0.025; this.trail.push({ p: n.slice(), t: 0 }); }
      if (boom) {
        m.done = true;
        g.blastAll(n, D.rad, D.dmg, 12, 'drone'); g.boom(n, 0.8 + D.rad * 0.09);
        g.blasts?.push({ pos: [n[0], n[1] + 0.3, n[2]], t: 0, size: D.rad / 3, ring: true, col: [1, 0.75, 0.4] });
        g.fx.sparks(n, 18, [1, 0.75, 0.35], 9, 0.6, 0.05, 3);
        const c = this.cam(), dh = c ? Math.hypot(n[0] - c.eye[0], n[1] - c.eye[1], n[2] - c.eye[2]) : 999;
        g.snd.boom?.(Math.max(0.06, 0.5 * (1 - dh / 500)));
        if (dh < 40) g.shake = Math.max(g.shake || 0, 0.3 * (1 - dh / 40));
      }
    }
    this.missiles = this.missiles.filter((m) => !m.done);
    for (const q of this.trail) q.t += dt;
    this.trail = this.trail.filter((q) => q.t < 1.8);
  }

  // ---- the camera: FPV from the gimbal under the nose, or a chase view
  cam() {
    if (!(this.ctl && (this.state === 'fly' || this.state === 'launch' || this.state === 'fall'))) return null;
    const look = [Math.cos(this.look) * Math.sin(this.camYaw), Math.sin(this.look), Math.cos(this.look) * Math.cos(this.camYaw)];
    if (this.view === 2) {
      const eye = [this.p[0] - look[0] * 6, this.p[1] - look[1] * 6 + 1.4, this.p[2] - look[2] * 6];
      eye[1] = Math.max(eye[1], this.g.terrain.heightAt(eye[0], eye[2]) + 0.5, WATER + 0.5);
      return { eye, look, fov: this.zoom ? 24 : 70 };
    }
    return { eye: this.local(0, -0.2, this.D.tier >= 3 ? 0.6 : 0.45), look, fov: this.zoom ? 22 : 82 };
  }

  // ---- the model
  parts(P) {
    const t = this.g.t;
    // the smoke trails and the missiles in the air
    for (const q of this.trail) { const k = q.t / 1.8, s = 0.35 + k * 1.8; P([q.p[0], q.p[1] + k * 1.2, q.p[2]], [0, 0, 0], [s, s, s], [0.82, 0.82, 0.8], { shape: 'sphere', alpha: 0.32 * (1 - k) }); }
    for (const m of this.missiles) {
      const r = [Math.asin(clamp(-m.d[1], -1, 1)), Math.atan2(m.d[0], m.d[2]), 0];
      P(m.p, r, [0.09, 0.09, 0.62], [0.55, 0.57, 0.52], { shape: 'cyl', mat: 'paint' });
      P([m.p[0] + m.d[0] * 0.32, m.p[1] + m.d[1] * 0.32, m.p[2] + m.d[2] * 0.32], r, [0.09, 0.09, 0.09], [0.1, 0.1, 0.12], { shape: 'sphere', mat: 'glass' });
      if (m.t > 0.18) {
        P([m.p[0] - m.d[0] * 0.4, m.p[1] - m.d[1] * 0.4, m.p[2] - m.d[2] * 0.4], [0, 0, 0], [0.22, 0.22, 0.22], [1, 0.85, 0.5], { shape: 'sphere', em: 1 });
        P([m.p[0] - m.d[0] * 0.7, m.p[1] - m.d[1] * 0.7, m.p[2] - m.d[2] * 0.7], [0, 0, 0], [0.4, 0.4, 0.4], [1, 0.55, 0.2], { shape: 'sphere', em: 1, alpha: 0.6 });
      }
    }
    if (this.state === 'broken') {
      if (this.wreckAt) { const w = this.wreckAt; P(w, [0.4, this.yaw, 1.2], [0.5, 0.2, 0.7], [0.08, 0.08, 0.08], { shape: 0.2 }); if ((t * 2) % 1 < 0.5) P([w[0], w[1] + 0.5 + ((t * 0.7) % 1) * 2, w[2]], [0, 0, 0], [0.6, 0.6, 0.6], [0.2, 0.2, 0.2], { shape: 'sphere', alpha: 0.3 }); }
      return;
    }
    if (this.state === 'dock') return;                       // folded under the belly: chopper.js draws it there
    // ...and you don't see your own drone in FPV (just the tips of the front props at the top of the picture)
    const fpv = this.cam() && this.view !== 2;
    if (fpv) return;                                         // in FPV you're looking out of the nose camera
    // a small military UAV, like a little Reaper: a slim fuselage with a bulged nose (the satellite dish) and a sensor
    // ball underneath, long straight wings (folded back along the body when stowed), a Y-tail and a pusher prop
    const D = this.D, big = D.tier >= 3, S = big ? 3.2 : 2.5, Lf = big ? 1.8 : 1.4, PR = big ? 0.34 : 0.27;
    const R = (a, b, c) => [this.tp + a, this.yaw + b, this.tr + c];
    const GREY = [0.55, 0.57, 0.58], DARK = [0.1, 0.1, 0.11], LIGHT = [0.66, 0.68, 0.69];
    const B = (lx, ly, lz, sz, col, o = {}) => P(this.local(lx, ly, lz), R(...(o.r || [0, 0, 0])), sz, col, o);
    // fuselage
    B(0, 0, 0, [0.17, 0.17, Lf * 0.7], GREY, { shape: 'cyl', mat: 'paint' });
    B(0, 0.025, Lf * 0.36, [0.2, 0.22, Lf * 0.26], GREY, { shape: 'sphere', mat: 'paint' });                         // the bulged nose
    B(0, 0.075, Lf * 0.24, [0.16, 0.1, Lf * 0.3], LIGHT, { shape: 'sphere', mat: 'paint' });                          // satcom hump
    B(0, 0.01, -Lf * 0.38, [0.12, 0.12, Lf * 0.3], GREY, { shape: 'sphere', mat: 'paint' });                          // tail cone
    B(0, 0.1, -Lf * 0.05, [0.09, 0.06, 0.22], GREY, { shape: 0.5, mat: 'paint' });                                    // engine intake on top
    B(0, 0.135, -Lf * 0.05 + 0.1, [0.06, 0.02, 0.02], DARK, {});
    // the sensor ball under the nose, looking where you look
    const gl = -this.look - this.tp, gy = Math.atan2(Math.sin(this.camYaw - this.yaw), Math.cos(this.camYaw - this.yaw));
    B(0, -0.12, Lf * 0.3, [0.13, 0.13, 0.13], [0.2, 0.21, 0.22], { shape: 'sphere', mat: 'metal', r: [gl, gy, 0] });
    B(Math.sin(gy) * 0.05, -0.12 + Math.sin(-gl) * 0.05, Lf * 0.3 + Math.cos(gy) * Math.cos(gl) * 0.05, [0.05, 0.05, 0.015], [0.05, 0.1, 0.18], { shape: 'cyl', mat: 'glass', r: [gl, gy, 0] });
    B(0, -0.06, Lf * 0.3, [0.05, 0.05, 0.05], DARK, { shape: 'cyl', mat: 'metal' });
    // the wings: hinge at the root on top of the body, swing from folded-back to straight out
    const th = (1 - this.fold) * Math.PI * 0.47, wl = S / 2 - 0.06;
    for (const sx of [-1, 1]) {
      const dir = [sx * Math.cos(th), 0, -Math.sin(th)], ry = sx > 0 ? th : Math.PI - th, root = [sx * 0.06, 0.07, 0.04 - (1 - this.fold) * 0.1];
      const at = (f, y = 0) => [root[0] + dir[0] * wl * f, root[1] + y, root[2] + dir[2] * wl * f];
      const c = at(0.5); B(c[0], c[1], c[2], [wl, 0.028, 0.2], GREY, { shape: 0.3, mat: 'paint', r: [0, ry, 0] });
      const e = at(0.62, -0.002); B(e[0], e[1], e[2] - 0.085, [wl * 0.45, 0.012, 0.06], LIGHT, { r: [0, ry, 0], mat: 'paint' });   // aileron
      const tip = at(1); B(tip[0], tip[1] + 0.03, tip[2] - 0.02, [0.012, 0.07, 0.13], GREY, { mat: 'paint', r: [0, ry, 0] });          // winglet
      B(tip[0], tip[1], tip[2] + 0.04, [0.03, 0.03, 0.03], sx > 0 ? [0.1, 1, 0.2] : [1, 0.1, 0.05], { em: 1, shape: 'sphere' });
      // pylons and missiles under the wings (only once they're out)
      if (this.fold > 0.95) {
        const per = Math.ceil(D.mis / 2), n = Math.max(0, Math.min(per, Math.ceil((this.mis - (sx > 0 ? 0 : 1)) / 2)));
        for (let k = 0; k < per; k++) {
          const pp = at(0.32 + k * 0.22, -0.05);
          B(pp[0], pp[1] + 0.02, pp[2], [0.02, 0.05, 0.12], DARK, {});
          if (k < n) { B(pp[0], pp[1] - 0.03, pp[2] + 0.02, [0.045, 0.045, 0.36], [0.42, 0.44, 0.38], { shape: 'cyl', mat: 'paint' }); B(pp[0], pp[1] - 0.03, pp[2] + 0.2, [0.045, 0.045, 0.045], [0.85, 0.7, 0.1], { shape: 'sphere' }); B(pp[0], pp[1] - 0.03, pp[2] - 0.15, [0.1, 0.004, 0.03], DARK, {}); }
        }
      }
    }
    // Y-tail: two surfaces up in a V, one fin down
    for (const sx of [-1, 1]) B(sx * 0.14, 0.11, -Lf * 0.47, [0.32, 0.018, 0.16], GREY, { shape: 0.3, mat: 'paint', r: [0, 0, sx * 0.62] });
    B(0, -0.12, -Lf * 0.47, [0.018, 0.2, 0.15], GREY, { shape: 0.3, mat: 'paint' });
    // the pusher prop on the back
    const pz = -Lf * 0.56;
    B(0, 0.01, pz + 0.02, [0.07, 0.07, 0.09], DARK, { shape: 'sphere', mat: 'metal' });
    if (this.spin > 0.5) B(0, 0.01, pz, [PR * 2, PR * 2, 0.005], [0.12, 0.12, 0.12], { shape: 'cyl', alpha: 0.18 });
    for (let k = 0; k < 3; k++) {
      const a = this.spinA * 1.5 + k * (Math.PI * 2 / 3);
      B(-Math.sin(a) * PR * 0.5, 0.01 + Math.cos(a) * PR * 0.5, pz, [0.035, PR, 0.012], DARK, { r: [0, 0, a], alpha: this.spin > 0.5 ? 0.35 : 1 });
    }
    // lights: a strobe on the belly, a beacon on top
    B(0, -0.1, -Lf * 0.1, [0.03, 0.03, 0.03], [1, 1, 1], { em: (this.t * 1.2) % 1 < 0.1 ? 1 : 0.05, shape: 'sphere' });
    B(0, 0.1, -Lf * 0.25, [0.03, 0.03, 0.03], [1, 0.15, 0.1], { em: (this.t * 1.5) % 1 < 0.5 ? 1 : 0.15, shape: 'sphere' });
  }

  // ---- HUD: the meter on the left (always), and the drone camera overlay while you fly it
  hud() {
    const g = this.g, D = this.D, H = g.heli;
    const m = g.$('dronem');
    m.classList.remove('hidden');
    const pct = clamp(this.bat / D.bat, 0, 1);
    m.style.setProperty('--p', pct.toFixed(3)); m.classList.toggle('hot', this.out && this.bat < 30);
    const mis = D.mis ? ` · 🚀${this.mis}` : '';
    g.$('dronetxt').textContent = this.state === 'broken' || this.state === 'fall' ? 'WRECKED' : this.state === 'dock' ? (pct >= 1 ? `READY (0)${mis}` : `CHARGING ${Math.round(pct * 100)}%${mis}`)
      : `${Math.ceil(this.bat)}s · ${Math.round(this.dist || 0)}m${mis}${this.state === 'home' || this.state === 'docking' ? ' · RETURNING' : ''}`;
    // the camera overlay
    let o = this.ov;
    if (!o) {
      if (!document.getElementById('da-dcam-style')) { const st = document.createElement('style'); st.id = 'da-dcam-style'; st.textContent = STYLE; document.head.append(st); }
      o = this.ov = document.createElement('div'); o.className = 'da-dcam hidden';
      o.innerHTML = `<div class="vig"></div><div class="scan"></div><div class="noise"></div><div class="hit"></div>
        <div class="fr a"></div><div class="fr b"></div><div class="fr c"></div><div class="fr d"></div>
        <div class="ret"><i></i><i></i><i></i><i></i><b></b></div>
        <div class="rec"><i></i>REC <span data-k="clock"></span></div><div class="mode" data-k="mode"></div>
        <div class="top"><span data-k="hdg"></span></div>
        <div class="lft"><div>ALT <span data-k="alt"></span></div><div>SPD <span data-k="spd"></span></div><div>CAM <span data-k="tilt"></span></div></div>
        <div class="rgt"><div>BAT <span data-k="batt"></span><span class="bat"><u></u></span></div><div>SIG <span data-k="dist"></span><span class="sig"><i></i><i></i><i></i><i></i><i></i></span></div><div>HULL <span data-k="hp"></span></div></div>
        <div class="warn" data-k="warn"></div>
        <div class="bot"><div class="mis" data-k="mis"></div><div class="help" data-k="help"></div></div>`;
      (g.root || document.body).append(o);
      this.q = (k) => o.querySelector(`[data-k=${k}]`);
    }
    const on = !!this.cam();
    o.classList.toggle('hidden', !on);
    (g.root || document.body).classList.toggle('da-ondrone', on);
    g.canvas.style.filter = on && this.view === 1 ? 'grayscale(1) contrast(1.55) brightness(1.15)' : '';
    if (!on) return;
    o.classList.toggle('chase', this.view === 2);
    const q = this.q, gy = g.groundAt(this.p[0], this.p[2]), sp = Math.hypot(this.v[0], this.v[2]) * 3.6;
    const hd = ((Math.round((-this.camYaw * 180) / Math.PI) % 360) + 540) % 360;
    q('hdg').textContent = `${['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(hd / 45) % 8]} ${String(hd).padStart(3, '0')}°`;
    q('alt').textContent = `${Math.max(0, Math.round(this.p[1] - gy))} M`;
    q('spd').textContent = `${Math.round(sp)} KM/H`;
    q('tilt').textContent = `${Math.round((this.look * 180) / Math.PI)}°`;
    const left = Math.max(0, Math.ceil(this.bat));
    q('batt').textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
    const bb = o.querySelector('.bat'); bb.classList.toggle('low', this.bat < 30); bb.firstChild.style.width = `${(pct * 100).toFixed(1)}%`;
    const sig = clamp(1 - (this.dist || 0) / D.range, 0, 1);
    q('dist').textContent = `${Math.round(this.dist || 0)} M`;
    o.querySelectorAll('.sig i').forEach((e, i) => { e.style.height = `${4 + i * 2}px`; e.classList.toggle('on', sig > i * 0.2 + 0.02); });
    q('hp').textContent = `${Math.max(0, Math.round((this.hp / D.hp) * 100))}%`;
    q('mode').textContent = ['FPV', 'THERMAL', 'CHASE'][this.view] + (this.zoom ? ' · ZOOM' : '');
    q('clock').textContent = `${String(Math.floor(this.t / 60)).padStart(2, '0')}:${String(Math.floor(this.t) % 60).padStart(2, '0')}`;
    o.querySelector('.rec i').style.opacity = (this.t * 1.5) % 1 < 0.5 ? 1 : 0.15;
    q('mis').textContent = D.mis ? `${'▮'.repeat(this.mis)}${'▯'.repeat(Math.max(0, D.mis - this.mis))}` : 'SCOUT · NO WEAPONS';
    q('help').textContent = `${D.mis ? 'CLICK FIRE · ' : ''}MOUSE AIM (LOCKS ON) · A/D TURN · W/S SPEED · SPACE/SHIFT CLIMB/DIVE · C CAMERA${D.cam === 2 ? ' · RIGHT CLICK ZOOM' : ''} · 0 HOME`;
    o.querySelector('.ret').classList.toggle('armed', D.mis > 0 && this.mis > 0 && this.cd <= 0);
    q('mode').textContent += this.trackPt ? ' · LOCKED' : '';
    const w = this.bat < 30 ? 'LOW BATTERY · PRESS 0' : sig < 0.15 ? 'SIGNAL WEAK · TURN BACK' : this.hp < D.hp * 0.35 ? 'DRONE DAMAGED' : this.state === 'fall' ? 'SIGNAL LOST' : '';
    q('warn').textContent = w; q('warn').style.opacity = (this.t * 2) % 1 < 0.6 ? 1 : 0.4;
    o.querySelector('.noise').style.opacity = (this.state === 'fall' ? 0.9 : Math.max(0, 0.35 - sig) * 2.2 + (this.hitT > 0 ? 0.3 : 0)).toFixed(2);
    o.querySelector('.hit').style.opacity = (this.hitT / 0.35).toFixed(2);
  }
  hide() { if (this.ov) this.ov.classList.add('hidden'); (this.g.root || document.body).classList.remove('da-ondrone'); this.view0(); }

  // ---- the buzz of the motors
  audio(dt) {
    const g = this.g, c = g.snd.ctx;
    if (!c || !g.snd.master) return;
    const loud = this.out && this.state !== 'fall' ? this.spin : 0;
    if (!this.au && loud > 0) {
      const o1 = c.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 160;
      const o2 = c.createOscillator(); o2.type = 'sawtooth'; o2.frequency.value = 163;
      const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 0.9;
      const n = c.createBufferSource(); n.buffer = g.snd.noise; n.loop = true;
      const nf = c.createBiquadFilter(); nf.type = 'highpass'; nf.frequency.value = 2500;
      const gn = c.createGain(); gn.gain.value = 0;
      o1.connect(f); o2.connect(f); n.connect(nf).connect(gn); f.connect(gn); gn.connect(g.snd.master);
      o1.start(); o2.start(); n.start();
      this.au = { o1, o2, f, n, gn };
    }
    if (!this.au) return;
    const t = c.currentTime, sp = Math.hypot(this.v[0], this.v[1], this.v[2]), cm = this.cam();
    const ear = cm ? cm.eye : g.eye || g.heli.pos, d = Math.hypot(this.p[0] - ear[0], this.p[1] - ear[1], this.p[2] - ear[2]);
    const vol = loud * (cm && this.view !== 2 ? 0.05 : 0.09 / (1 + d * 0.08));
    const f0 = 140 + this.spin * 60 + sp * 3 + (this.want && this.want[1] > 0 ? 25 : 0);
    this.au.o1.frequency.setTargetAtTime(f0, t, 0.1); this.au.o2.frequency.setTargetAtTime(f0 * 1.02 + 2, t, 0.1);
    this.au.gn.gain.setTargetAtTime(vol, t, 0.1);
    if (loud <= 0 && this.state !== 'docking') { this.stopAudio(); }
  }
  stopAudio() { if (!this.au) return; try { this.au.o1.stop(); this.au.o2.stop(); this.au.n.stop(); } catch { /* */ } this.au.gn.disconnect(); this.au = null; }
  destroy() { this.stopAudio(); this.hide(); if (this.ov) this.ov.remove(); }
}
