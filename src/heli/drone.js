// DEAD AIR · THE DRONE. A military quad- or hexacopter that rides folded up under the helicopter's belly.
//
//   0          launch it: it drops off the belly, unfolds its arms, spins up, and you're flying it (the helicopter
//              hovers on its own). 0 again sends it home: it flies back, folds up and clamps on to charge.
//   MOUSE      look (the camera gimbal; the drone turns to follow)
//   W/S A/D    fly forward/back, slide left/right       SPACE / SHIFT  up / down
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
    this.p = [0, 0, 0]; this.v = [0, 0, 0]; this.yaw = 0; this.look = -0.15; this.tp = 0; this.tr = 0;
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
    if (this.state === 'fly' || this.state === 'launch') { this.state = 'home'; this.ctl = false; this.feed('DRONE RETURNING TO THE HELICOPTER', 'y'); this.view0(); return; }
    if (this.state === 'home') { this.state = 'fly'; this.ctl = true; this.feed('BACK ON THE DRONE', 'y'); return; }
    if (this.state === 'broken' || this.state === 'fall') { this.feed('THE DRONE IS WRECKED · REBUILD IT AT A BASE (3 REARM)', 'r'); return; }
    if (this.state === 'docking') return;
    if (this.bat < D.bat * 0.25) { this.feed(`DRONE STILL CHARGING · ${Math.round((this.bat / D.bat) * 100)}%`, 'y'); return; }
    if (H.dead) return;
    this.state = 'launch'; this.launchT = 0; this.ctl = true; this.fold = 0; this.spin = 0; this.warn = {};
    this.p = this.dockPoint(); this.v = H.vel.slice(); this.yaw = Math.atan2(H.fwd[0], H.fwd[2]); this.look = -0.25; this.tp = this.tr = 0;
    this.feed(`DRONE AWAY · MOUSE LOOK · W/S/A/D FLY · SPACE/SHIFT UP/DOWN${D.mis ? ' · CLICK MISSILE' : ''} · C CAMERA · 0 HOME`, 'g');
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
    this.yaw -= g.mx * sens + (k('ArrowRight') - k('ArrowLeft')) * 1.8 * dt;
    this.look = clamp(this.look - g.my * sens * (g.save.invert ? -1 : 1) + (k('ArrowUp') - k('ArrowDown')) * 1.2 * dt, -1.45, 0.6);
    const fw = k('KeyW') - k('KeyS'), sd = k('KeyD') - k('KeyA'), up = k('Space') - (k('ShiftLeft') || k('ShiftRight'));
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), sp = D.spd, n = Math.hypot(fw, sd) || 1;
    this.want = this.state === 'fly' ? [(fx * fw - fz * sd) * sp / n, up * D.climb, (fz * fw + fx * sd) * sp / n] : null;
    this.zoom = D.cam === 2 && g.btn.has(2);
    this.cd = Math.max(0, this.cd - dt);
    if ((g.clk.has(0) || g.hit('KeyF')) && g.locked) {
      if (!D.mis) this.feed('A SCOUT DRONE HAS NO MISSILES · A STRIKE DRONE DOES', 'y');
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
    const o = this.local(side * 0.03, -0.09, 0.1);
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
      this.launchT += dt; this.fold = Math.min(1, this.launchT / 0.55); this.spin = Math.min(1, this.launchT / 0.6);
      v[1] -= 9.8 * dt * (1 - this.spin * 0.95);
      if (this.launchT > 0.75) { this.state = 'fly'; g.snd.tone?.(300, 520, 0.4, 0.05, 'sawtooth'); }
    } else if (this.state === 'fly') {
      const w = this.want || [0, 0, 0], k = 1 - Math.exp(-3.2 * dt), ax = (w[0] - v[0]) * k, az = (w[2] - v[2]) * k;
      v[0] += ax; v[1] += (w[1] - v[1]) * (1 - Math.exp(-4 * dt)); v[2] += az;
      this.spin = 1;
      // the body tilts into where it's going (nose down to go forward, leans into a slide)
      const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), fv = v[0] * fx + v[2] * fz, rv = -(v[0] * fz - v[2] * fx);
      const ta = clamp(fv / this.D.spd * 0.32 + (ax * fx + az * fz) / dt * 0.004, -0.45, 0.45), tb = clamp(rv / this.D.spd * 0.28, -0.4, 0.4);
      this.tp += (ta - this.tp) * (1 - Math.exp(-6 * dt)); this.tr += (tb - this.tr) * (1 - Math.exp(-6 * dt));
      // it won't fly itself into the ground: a metre is as low as it goes unless you're pushing down
      const gy = g.groundAt(this.p[0], this.p[2]);
      if (this.p[1] < gy + 1.0 && v[1] < 0.5 && !(w[1] < 0)) v[1] += (gy + 1.0 - this.p[1]) * 6 * dt;
    } else if (this.state === 'home') {
      const t = this.dockPoint(), d = [t[0] - this.p[0], t[1] - this.p[1] - 1.5, t[2] - this.p[2]], L = Math.hypot(...d) || 1, sp = Math.min(this.D.spd * 1.15, L * 1.5 + 2);
      for (let i = 0; i < 3; i++) v[i] += (d[i] / L * sp + H.vel[i] - v[i]) * (1 - Math.exp(-3.5 * dt));
      this.yaw += Math.atan2(Math.sin(Math.atan2(H.fwd[0], H.fwd[2]) - this.yaw), Math.cos(Math.atan2(H.fwd[0], H.fwd[2]) - this.yaw)) * Math.min(1, dt * 3);
      this.tp *= Math.exp(-4 * dt); this.tr *= Math.exp(-4 * dt);
      if (L < 2.2) { this.state = 'docking'; this.dockT = 0; }
    } else if (this.state === 'docking') {
      // up into the clamp, arms fold back, motors stop
      this.dockT += dt; const t = this.dockPoint();
      for (let i = 0; i < 3; i++) { this.p[i] += (t[i] - this.p[i]) * Math.min(1, dt * 6); v[i] = H.vel[i]; }
      this.fold = Math.max(0, 1 - this.dockT / 0.5); this.spin = Math.max(0, 1 - this.dockT / 0.6);
      if (this.dockT > 0.65) { this.state = 'dock'; this.ctl = false; this.misT = 0; this.view0(); this.feed(`DRONE DOCKED · CHARGING (${Math.round(this.D.charge)}s FROM FLAT)`, 'g'); g.snd.click?.(1200, 0.35); }
      this.audio(dt);
      return;
    } else if (this.state === 'fall') {
      v[1] -= 9.8 * dt; this.spin = Math.max(0, this.spin - dt * 0.8); this.tr += dt * 2.5; this.yaw += dt * 4;
    }
    // moving, and what it hits
    const old = this.p.slice();
    for (let i = 0; i < 3; i++) this.p[i] += v[i] * dt;
    const gy = g.groundAt(this.p[0], this.p[2]), sp = Math.hypot(v[0], v[1], v[2]), r = this.D.tier >= 3 ? 0.65 : 0.55;
    const wall = g.world.firstOverlap([this.p[0] - r, this.p[1] - 0.15, this.p[2] - r], [this.p[0] + r, this.p[1] + 0.15, this.p[2] + r]);
    const water = this.p[1] < WATER + 0.2 && gy <= WATER + 0.2;
    if (wall || this.p[1] < gy + 0.25 || water) {
      if (this.state === 'fall' || water) { this.wreck(water); return; }
      this.p = old; if (this.p[1] < gy + 0.25) this.p[1] = gy + 0.25;
      if (sp > 4 && this.state !== 'home') { this.hurt(sp * (this.D.tough ? 1.1 : 2.6)); g.fx.sparks(this.p, 8, [1, 0.8, 0.5], 4, 0.3, 0.04, 1); g.snd.click?.(700, 0.3, 2); }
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
    const look = [Math.cos(this.look) * Math.sin(this.yaw), Math.sin(this.look), Math.cos(this.look) * Math.cos(this.yaw)];
    if (this.view === 2) {
      const eye = [this.p[0] - look[0] * 2.8, this.p[1] - look[1] * 2.8 + 0.7, this.p[2] - look[2] * 2.8];
      eye[1] = Math.max(eye[1], this.g.terrain.heightAt(eye[0], eye[2]) + 0.5, WATER + 0.5);
      return { eye, look, fov: this.zoom ? 24 : 70 };
    }
    return { eye: this.local(0, -0.03, this.D.tier >= 3 ? 0.36 : 0.3), look, fov: this.zoom ? 22 : 82 };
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
    const D = this.D, big = D.tier >= 3, arms = big ? 6 : 4;
    // a slim military quad (think Skydio X10D / Anafi USA): a narrow tapered fuselage with the sensor gimbal in the nose,
    // thin carbon arms off hinges at the corners, motor pods and long thin props, two antennas swept back off the rear
    const L0 = big ? 0.62 : 0.5, AL = big ? 0.62 : 0.5, PR = big ? 0.34 : 0.3;
    const R = (a, b, c) => [this.tp + a, this.yaw + b, this.tr + c];
    const GREY = [0.24, 0.25, 0.24], CARB = [0.06, 0.06, 0.065], MOT = [0.18, 0.18, 0.19], TAN = [0.44, 0.41, 0.33];
    const B = (lx, ly, lz, sz, col, o = {}) => P(this.local(lx, ly, lz), R(...(o.r || [0, 0, 0])), sz, col, o);
    if (!fpv) {
      // fuselage: three tapered sections, nose to tail, low and narrow
      B(0, 0, 0.02, [0.13, 0.075, L0 * 0.62], GREY, { shape: 0.45, mat: 'paint' });
      B(0, -0.004, L0 * 0.36, [0.1, 0.06, L0 * 0.22], GREY, { shape: 0.55, mat: 'paint' });
      B(0, 0.004, -L0 * 0.36, [0.1, 0.06, L0 * 0.2], GREY, { shape: 0.55, mat: 'paint' });
      B(0, 0.04, -0.02, [0.09, 0.02, L0 * 0.46], CARB, { shape: 0.3, mat: 'rubber' });                                   // battery along the spine
      B(0, 0.052, 0.1, [0.07, 0.006, 0.03], TAN, {});                                                                         // battery latch
      B(0, 0.046, -0.16, [0.05, 0.012, 0.05], [0.8, 0.8, 0.78], { shape: 'cylY' });                                           // GPS
      for (const sx of [-1, 1]) {
        B(sx * 0.052, 0.0, 0.02, [0.004, 0.03, L0 * 0.5], [0.12, 0.12, 0.13], {});                                            // panel seam
        B(sx * 0.045, 0.03, -L0 * 0.42, [0.008, 0.008, 0.2], CARB, { r: [-0.55, sx * 0.25, 0] });                              // antennas, swept back
      }
      // the sensor gimbal in the nose: a small turret with day + thermal lenses, looking where you look
      const gl = -this.look - this.tp;
      B(0, -0.02, L0 * 0.5, [0.085, 0.085, 0.085], [0.12, 0.12, 0.13], { shape: 'sphere', mat: 'metal', r: [gl, 0, 0] });
      for (const sx of [-0.018, 0.018]) B(sx, -0.02 + Math.sin(-gl) * 0.04, L0 * 0.5 + Math.cos(gl) * 0.04, [0.024, 0.024, 0.01], sx < 0 ? [0.05, 0.1, 0.16] : [0.15, 0.05, 0.05], { shape: 'cyl', mat: 'glass', r: [gl, 0, 0] });
      B(0, -0.045, -0.05, [0.04, 0.012, 0.08], CARB, {});                                                                      // downward sensor
      // landing legs: two thin hoops under the body
      for (const z of [0.12, -0.14]) { B(0, -0.055, z, [0.012, 0.012, 0.012], CARB, {}); for (const sx of [-1, 1]) B(sx * 0.06, -0.085, z, [0.012, 0.07, 0.012], CARB, { r: [0, 0, sx * 0.5] }); }
      // munitions: slim tubes clipped under the belly, side by side
      for (let i = 0; i < this.mis; i++) {
        const sx = (i - (D.mis - 1) / 2) * 0.05, y = -0.065;
        B(sx, y, 0.0, [0.035, 0.035, 0.36], [0.42, 0.44, 0.38], { shape: 'cyl', mat: 'paint' });
        B(sx, y, 0.19, [0.035, 0.035, 0.04], [0.85, 0.7, 0.1], { shape: 'sphere' });
        B(sx, y, -0.17, [0.07, 0.004, 0.03], CARB, {});
      }
    }
    // arms off hinges at the four (or six) corners: folded flat along the body when stowed, swung out to an X in flight
    for (let i = 0; i < arms; i++) {
      const open = (i + 0.5) / arms * Math.PI * 2, front = Math.cos(open) > 0.1, side = Math.sin(open) > 0 ? 1 : -1;
      const shut = side * (Math.cos(open) > 0 ? 0.12 : Math.PI - 0.12);
      const a = shut + (open - shut) * this.fold;
      const hx = side * 0.055, hz = Math.cos(open) > 0 ? L0 * 0.18 : -L0 * 0.18;                                          // the hinge
      const ax = hx + Math.sin(a) * AL, az = hz + Math.cos(a) * AL;
      if (!fpv || front) {
        if (!fpv) {
          B(hx, 0.0, hz, [0.03, 0.03, 0.03], MOT, { shape: 'cyl', mat: 'metal' });
          B((hx + ax) / 2, 0.0, (hz + az) / 2, [0.022, 0.018, AL], CARB, { shape: 0.5, mat: 'paint', r: [0, a, 0] });       // thin carbon arm
          B(ax, 0.012, az, [0.055, 0.05, 0.055], MOT, { shape: 'cyl', mat: 'metal' });                                     // motor
          B(ax, 0.042, az, [0.06, 0.01, 0.06], [0.55, 0.55, 0.56], { shape: 'cyl', mat: 'steel' });
          B(ax, -0.022, az, [0.018, 0.018, 0.018], front ? [0.2, 1, 0.3] : [1, 0.12, 0.08], { em: front || (this.t * 2 + i * 0.3) % 1 < 0.5 ? 1 : 0.15, shape: 'sphere' });
        }
        // long thin two-blade props: crisp when slow, a faint disc and blade at speed
        const s = this.spin, pa = this.spinA * (i % 2 ? 1 : -1) + i;
        if (s > 0.6) B(ax, 0.05, az, [PR * 2, 0.004, PR * 2], [0.1, 0.1, 0.1], { shape: 'cylY', alpha: 0.16 });
        B(ax, 0.05, az, [0.03, 0.008, PR * 2], CARB, { r: [0, pa - this.yaw, 0], alpha: s > 0.6 ? 0.3 : 1 });
      }
    }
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
    const hd = ((Math.round((-this.yaw * 180) / Math.PI) % 360) + 540) % 360;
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
    q('help').textContent = `${D.mis ? 'CLICK FIRE (YOU STEER IT) · ' : ''}W/S/A/D FLY · SPACE/SHIFT UP/DOWN · C CAMERA${D.cam === 2 ? ' · RIGHT CLICK ZOOM' : ''} · 0 HOME`;
    o.querySelector('.ret').classList.toggle('armed', D.mis > 0 && this.mis > 0 && this.cd <= 0);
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
