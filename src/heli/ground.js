// DEAD AIR · GROUND FORCES. Your team and your vehicles, down on the ground with you.
//
// VEHICLES: buy them at the MOTOR POOL (hangar options) and pick one to take. A helicopter big enough (8+ seats) carries
// it slung underneath. Come down low and slow and press J to set it down: it drives along under you and its gun shoots
// everything in reach. Hover low over it and press J again to hook it back up.
// THE TEAM: press U when you're low (under 15 m) and they fast-rope down and fight round you with their own guns. Land or
// hover low near them and press U again to take them back aboard. If someone's health runs out, they're bitten.
// Zombies go for whatever's closest: the team and the trucks draw them off you, and the dead pile onto them.
import { WEAPONS, ARMORS, ROLES, ROLE_IDS } from './team.js';
import { WATER } from './terrain.js';

export const VEH = {
  technical: { n: 'TECHNICAL', cost: 2500, hp: 700, spd: 13, gun: { dmg: 22, rate: 9, range: 75 }, col: [0.66, 0.58, 0.42],
    d: 'A pickup truck with a heavy machine gun bolted in the back. Quick and cheap.' },
  humvee: { n: 'HUMVEE', cost: 4800, hp: 1400, spd: 15, gun: { dmg: 30, rate: 10, range: 85 }, col: [0.44, 0.46, 0.33],
    d: 'An armoured army truck with a gunner in a roof turret. Fast, and tough enough for a real fight.' },
  apc: { n: 'APC', cost: 8500, hp: 2800, spd: 9, gun: { dmg: 60, rate: 4, range: 110, splash: 4.5 }, col: [0.38, 0.42, 0.32],
    d: 'An eight-wheeled armoured carrier with a 25 mm cannon. Slow, but every shell blows a hole in the crowd, and it barely notices bites.' },
  fuel: { n: 'FUEL TRUCK', cost: 3500, hp: 1100, spd: 12, gun: { dmg: 12, rate: 5, range: 45 }, col: [0.62, 0.52, 0.16], service: true,
    d: 'A tanker truck with a pump and a toolbox. Hover low over it and it fills your tank, tops up your rockets and bombs, and patches the holes.',
    stat: 'REFUELS + REARMS + REPAIRS YOU WHEN YOU HOVER OVER IT (UNDER 12 M) · SMALL GUN' },
  mortar: { n: 'MORTAR TRUCK', cost: 6000, hp: 900, spd: 11, gun: { dmg: 95, rate: 0.8, range: 230, min: 30, splash: 8, arc: true }, col: [0.42, 0.44, 0.36],
    d: 'A flatbed with a 120 mm mortar. It lobs shells high over the rooftops into the crowds far away, but it can\'t hit anything right next to it.',
    stat: 'SHELLS LAND 30 TO 230 M AWAY · HUGE BLAST · KEEP THE TEAM NEAR IT' },
  dozer: { n: 'BULLDOZER', cost: 7000, hp: 4200, spd: 11, gun: null, ram: 400, col: [0.85, 0.62, 0.08],
    d: 'An armoured army bulldozer. No gun at all: it just drives straight through the dead and flattens them with the blade. Best with the CHARGE order.',
    stat: 'NO GUN · CRUSHES EVERYTHING IN FRONT OF THE BLADE · TOUGHEST THING IN THE POOL' },
  quad: { n: 'QUAD BIKE', cost: 1500, hp: 320, spd: 22, turn: 2.6, gun: { dmg: 13, rate: 8, range: 55 }, col: [0.3, 0.34, 0.24],
    d: 'A four-wheeled army quad with a light machine gun on the front rack. Fragile, but the fastest thing on the ground.',
    stat: 'FASTEST VEHICLE · LIGHT MACHINE GUN · BREAKS EASILY' },
  ambulance: { n: 'FIELD AMBULANCE', cost: 4000, hp: 1300, spd: 14, gun: null, heal: 9, col: [0.9, 0.9, 0.86],
    d: 'An armoured army ambulance. No gun, but anyone in your team near it gets patched up, and it hands out fresh medkits.',
    stat: 'NO GUN · HEALS YOUR TEAM WITHIN 18 M · REFILLS THEIR MEDKITS' },
  quad50: { n: 'QUAD-50 TRUCK', cost: 6500, hp: 1500, spd: 12, gun: { dmg: 20, rate: 26, range: 95 }, col: [0.4, 0.42, 0.3],
    d: 'A truck with four heavy machine guns on one turret, all firing together. It shreds a crowd in seconds.',
    stat: 'FOUR HEAVY MACHINE GUNS AT ONCE · 26 SHOTS A SECOND · RANGE 95 M' },
  tank: { n: 'BATTLE TANK', cost: 14000, hp: 6000, spd: 8, gun: { dmg: 160, rate: 0.45, range: 170, splash: 7 }, mg: { dmg: 20, rate: 9, range: 70 }, col: [0.36, 0.39, 0.28],
    d: 'A main battle tank: a 120 mm main gun that blows huge holes in the horde, and a machine gun for anything that gets close. Slow and very heavy.',
    stat: 'BIG CANNON (HUGE BLAST) + MACHINE GUN · TOUGHEST GUN VEHICLE · NEEDS 8+ SEATS' },
};
export const ORDERS = { follow: 'FOLLOW ME', hold: 'HOLD HERE', charge: 'CHARGE' };
export const VEH_IDS = Object.keys(VEH);
// how hard each kind of gun hits, per shot, for the team on the ground
const INF = { pistol: { dmg: 14, rate: 2.2, range: 40 }, smg: { dmg: 12, rate: 7, range: 45 }, shotgun: { dmg: 40, rate: 1.4, range: 28 }, rifle: { dmg: 30, rate: 2.6, range: 70 }, lmg: { dmg: 22, rate: 8, range: 65 } };

export function canSling(S, H) { return S && (!S.plane || (S.vtol && H && !H.planeMode)) && S.seatsMax >= 8; }

export class Ground {
  constructor(g) { this.g = g; this.units = []; this.sling = null; this.t = 0; this.order = 'follow'; this.holdAt = null; this.shells = []; }
  reset() { for (const m of (this.g.save && this.g.save.team) || []) if (m.ground) { m.ground = false; m.aboard = true; } this.units = []; this.sling = null; this.order = 'follow'; this.holdAt = null; this.shells = []; }
  // ---- 4 / 5 / 6: orders for everything on the ground
  orderKey(o) {
    const g = this.g;
    if (!this.units.length) { g.feed('NOBODY ON THE GROUND · U DROPS THE TEAM, J DROPS A VEHICLE', 'y'); return; }
    this.order = o;
    if (o === 'hold') {
      // they hold where they are now (the middle of the group)
      let x = 0, z = 0; for (const u of this.units) { x += u.pos[0]; z += u.pos[2]; }
      this.holdAt = [x / this.units.length, z / this.units.length];
    } else this.holdAt = null;
    g.feed(o === 'follow' ? 'ORDER: FOLLOW ME · THEY STAY UNDER YOU' : o === 'hold' ? 'ORDER: HOLD HERE · THEY DIG IN AND DEFEND THIS SPOT' : 'ORDER: CHARGE · THEY GO AFTER THE NEAREST DEAD', 'g');
    g.snd.click?.(1800, 0.25);
  }
  vehicles() { return this.units.filter((u) => u.kind === 'veh'); }
  team() { return this.units.filter((u) => u.kind === 'inf'); }
  // ---- J: set the vehicle down, or hook it back up
  // a train carriage under this point (to ride on top of)
  trainUnder(x, z) {
    const T = this.g.train; if (!T) return null;
    for (const car of T.cars) if (car.deck.topAt(x, z) != null) return car;
    return null;
  }
  vehicleKey() {
    const g = this.g, H = g.heli, agl = g.agl ?? 99, tc0 = this.trainUnder(H.pos[0], H.pos[2]), rv = tc0 ? tc0.deck.vel : [0, 0, 0], sp = Math.hypot(H.vel[0] - rv[0], H.vel[2] - rv[2]);
    if (this.sling) {
      if (agl > 18) { g.feed('COME DOWN UNDER 18 M TO SET IT DOWN', 'y'); return; }
      if (sp > 9) { g.feed('SLOW DOWN TO SET IT DOWN', 'y'); return; }
      const x = H.pos[0], z = H.pos[2];
      const tc = this.trainUnder(x, z);
      if (tc && tc.k !== 'flat') { g.feed('ON THE TRAIN IT ONLY FITS ON THE FLATCAR AT THE BACK', 'y'); return; }
      if (!tc && (g.groundAt(x, z) < WATER + 0.3 || g.horde.blockedAt(x, z) || H.pos[1] - g.groundAt(x, z) > 20)) { g.feed('NOT HERE: FIND OPEN GROUND (NOT A ROOF, NOT WATER)', 'y'); return; }
      const V = VEH[this.sling];
      const u = { kind: 'veh', type: this.sling, pos: [x, g.groundAt(x, z), z], yaw: Math.atan2(-H.fwd[0], -H.fwd[2]) + Math.PI, hp: V.hp, max: V.hp, cd: 0, aim: 0, seek: 0, id: Math.random().toString(36).slice(2, 7) };
      if (tc) { u.ride = { car: tc, deck: tc.deck, lx: 0, lz: 0, yaw: 0 }; g.feed(`${V.n} IS RIDING THE TRAIN'S FLATCAR · IT SHOOTS FROM THERE`, 'g'); }
      u.tgt = { kind: 'chase', r: 2.4, alive: true, x, z, unit: u };
      this.units.push(u); this.sling = null;
      g.feed(`${V.n} IS DOWN · IT FIGHTS ON ITS OWN · 4 FOLLOW · 5 HOLD · 6 CHARGE · J TO HOOK IT BACK`, 'g'); g.snd.slam?.(0.4);
      return;
    }
    const v = this.vehicles().find((u) => Math.hypot(u.pos[0] - H.pos[0], u.pos[2] - H.pos[2]) < 14);
    if (!v) { g.feed(g.save.motor && g.save.motor.sel ? 'NO VEHICLE UNDER YOU' : 'NO VEHICLE · BUY ONE AT THE MOTOR POOL', 'y'); return; }
    if (agl > 20) { g.feed('COME DOWN UNDER 20 M TO HOOK IT', 'y'); return; }
    if (!canSling(g.S, H)) { g.feed('THIS AIRCRAFT CAN\'T CARRY A VEHICLE (IT NEEDS 8+ SEATS)', 'y'); return; }
    this.units = this.units.filter((u) => u !== v); v.tgt.alive = false; this.sling = v.type;
    g.feed(`${VEH[v.type].n} HOOKED ON`, 'g'); g.snd.grab?.();
  }
  // ---- U: drop the team, or take them back
  teamKey() {
    const g = this.g, H = g.heli, agl = g.agl ?? 99;
    const down = this.team();
    if (down.length) {
      const near = down.filter((u) => Math.hypot(u.pos[0] - H.pos[0], u.pos[2] - H.pos[2]) < 30);
      if (!near.length) { g.feed('FLY OVER YOUR TEAM TO PICK THEM UP', 'y'); return; }
      if (agl > 8) { g.feed('COME DOWN UNDER 8 M SO THEY CAN CLIMB ABOARD', 'y'); return; }
      for (const u of near) { u.m.aboard = true; u.m.ground = false; u.tgt.alive = false; g.runners?.push({ from: u.pos.slice(), to: H.toWorld([1.3, -1.5, 0.7]), t: 0 }); }
      this.units = this.units.filter((u) => !near.includes(u));
      g.feed(`${near.length} BACK ABOARD${down.length > near.length ? ` · ${down.length - near.length} STILL OUT THERE` : ''}`, 'g');
      return;
    }
    const crew = (g.save.team || []).filter((m) => m.aboard && !m.raid && m.hp > 0);
    if (!crew.length) { g.feed('NO TEAM ABOARD · RECRUIT ONE IN THE HANGAR', 'y'); return; }
    if (g.raid) { g.feed('THE TEAM IS BUSY WITH A RAID', 'y'); return; }
    if (agl > 15) { g.feed('COME DOWN UNDER 15 M TO FAST-ROPE THEM DOWN', 'y'); return; }
    const tc = this.trainUnder(H.pos[0], H.pos[2]);
    if (!tc && g.groundAt(H.pos[0], H.pos[2]) < WATER + 0.3) { g.feed('NOT INTO THE WATER', 'y'); return; }
    if (!tc && (H.pos[1] - g.groundAt(H.pos[0], H.pos[2]) > 16 || g.horde.blockedAt(H.pos[0], H.pos[2]))) { g.feed('GET DOWN OVER OPEN GROUND (NOT A ROOF)', 'y'); return; }
    crew.forEach((m, i) => {
      const a = (i / crew.length) * Math.PI * 2, x = H.pos[0] + Math.cos(a) * 3, z = H.pos[2] + Math.sin(a) * 3;
      const u = { kind: 'inf', m, pos: [x, g.groundAt(x, z), z], yaw: a, cd: Math.random(), seek: Math.random() * 0.3, slot: i, rope: Math.min(agl, 15), id: m.id };
      if (tc) { const [lx, lz] = tc.deck.local(H.pos[0], H.pos[2]); u.ride = { car: tc, deck: tc.deck, lx: Math.max(-tc.deck.hx + 0.4, Math.min(tc.deck.hx - 0.4, lx + (i % 2 ? 0.5 : -0.5))), lz: Math.max(-tc.deck.hz + 0.5, Math.min(tc.deck.hz - 0.5, lz + (i - crew.length / 2) * 1.4)) }; }
      u.tgt = { kind: 'chase', r: 0.5, alive: true, x, z, unit: u };
      m.aboard = false; m.ground = true;
      this.units.push(u);
    });
    if (tc) g.feed(`${crew.length} ON THE TRAIN ROOF · THEY RIDE ALONG AND SHOOT · U TO TAKE THEM BACK`, 'g'); else g.feed(`${crew.length} ON THE GROUND · THEY FIGHT · 4 FOLLOW · 5 HOLD · 6 CHARGE · U TO TAKE THEM BACK`, 'g'); g.snd.grappleRelease?.();
  }
  // a zombie got its teeth into one of them
  hurt(u, dmg) {
    const g = this.g;
    if (u.kind === 'veh') {
      u.hp -= dmg * 0.6;
      if (u.hp <= 0) {
        u.tgt.alive = false; this.units = this.units.filter((q) => q !== u);
        g.boom?.([u.pos[0], u.pos[1] + 1.5, u.pos[2]], 1.6); g.fires?.push({ pos: u.pos.slice(), r: 5, t: 10, tick: 0 });
        const M = (g.save.motor = g.save.motor || { owned: [], broken: {} }); M.broken = M.broken || {}; M.broken[u.type] = true;
        g.banner(`${VEH[u.type].n} DESTROYED`, 'REPAIR IT AT THE MOTOR POOL', 'bad', 3);
      }
      return;
    }
    const m = u.m;
    m.hp -= dmg * (ARMORS[m.armor] ? ARMORS[m.armor].k : 1);
    if (m.hp < 40 && m.medkit > 0) { m.medkit--; m.hp = Math.min(m.max, m.hp + 50); g.feed(`${m.name} USED A MEDKIT`, 'y'); }
    if (m.hp <= 0) {
      m.hp = 0; u.tgt.alive = false; this.units = this.units.filter((q) => q !== u);
      g.save.team = (g.save.team || []).filter((q) => q !== m);
      g.feed(`${m.name} WAS BITTEN`, 'r'); g.snd.fail?.();
    }
  }
  // your aircraft went down or you went home: the team makes its own way back, vehicles go back to the motor pool
  recall() {
    for (const u of this.units) { if (u.tgt) u.tgt.alive = false; if (u.kind === 'inf') { u.m.aboard = true; u.m.ground = false; } }
    this.units = []; this.sling = null; this.order = 'follow'; this.holdAt = null; this.shells = [];
  }
  tick(dt) {
    const g = this.g, H = g.heli; this.t += dt;
    this.shellTick(dt);
    if (!this.units.length) return;
    // where they're heading: the ground under you, if you're close and not too high; otherwise they hold where they are
    const follow = H && !H.dead && (g.agl ?? 99) < 160;
    const goal = follow ? [H.pos[0], H.pos[2]] : null;
    const lead = this.vehicles()[0];
    for (const u of this.units) {
      const veh = u.kind === 'veh', spd = veh ? VEH[u.type].spd : 4.6;
      if (u.rope > 0) { u.rope = Math.max(0, u.rope - dt * 9 * (g.S && g.S.perk === 'hind' ? 2 : 1)); continue; }
      // move
      let tx = null, tz = null, stopAt = veh ? 22 : 4;
      const V = veh ? VEH[u.type] : null;
      if (this.order === 'hold' && this.holdAt) {
        const a = (u.slot || 0) * 1.3 + (veh ? 3.5 : 0), r = veh ? 9 + this.vehicles().indexOf(u) * 6 : 5;
        tx = this.holdAt[0] + Math.cos(a) * r; tz = this.holdAt[1] + Math.sin(a) * r; stopAt = veh ? 3 : 1.5;
      } else if (V && V.ram && u.prey && u.prey.alive && this.order !== 'charge' && this.leash(u.prey)) {
        tx = u.prey.x; tz = u.prey.z; stopAt = 0;                                   // the dozer goes for anything that comes close, wherever it is
      } else if (this.order === 'charge' && u.prey && u.prey.alive && !(V && (V.service || V.heal))) {
        tx = u.prey.x; tz = u.prey.z;
        stopAt = V ? (V.ram ? 0 : V.gun.arc ? V.gun.min + 20 : V.gun.range * 0.45) : (INF[u.m.wpn] || INF.pistol).range * 0.5;
      } else if (goal && Math.hypot(goal[0] - u.pos[0], goal[1] - u.pos[2]) < 900) {
        if (!veh && lead && Math.hypot(lead.pos[0] - u.pos[0], lead.pos[2] - u.pos[2]) < 120) {
          const a = (u.slot || 0) * 1.3 + 0.6; tx = lead.pos[0] + Math.cos(a) * 6; tz = lead.pos[2] + Math.sin(a) * 6;
        } else { const a = (u.slot || 0) * 1.3; tx = goal[0] + Math.cos(a) * (veh ? 0 : 7); tz = goal[1] + Math.sin(a) * (veh ? 0 : 7); }
      }
      if (u.ride) tx = null;                                                          // riding the train: it does the moving
      const busy = u.target && u.target.alive && !veh && this.order !== 'charge';   // the team stop to shoot (unless they're charging)
      if (tx != null && !busy) {
        const dx = tx - u.pos[0], dz = tz - u.pos[2], d = Math.hypot(dx, dz);
        if (d > stopAt) {
          const want = Math.atan2(dx, dz), sp = Math.min(spd, d) * dt;
          // turn towards it (vehicles turn like vehicles), go round buildings by trying either side
          if (veh) { let dy = ((want - u.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI; const tr = (V.turn || (V.ram ? 2 : 1.2)) * dt; u.yaw += Math.max(-tr, Math.min(tr, dy)); } else u.yaw = want;
          for (const off of [0, 0.6, -0.6, 1.2, -1.2]) {
            const a = (veh ? u.yaw : want) + off, nx = u.pos[0] + Math.sin(a) * sp, nz = u.pos[2] + Math.cos(a) * sp;
            if (g.horde.blockedAt(nx, nz) || g.groundAt(nx, nz) < WATER + 0.2) continue;
            u.pos[0] = nx; u.pos[2] = nz; if (off && veh) u.yaw += off * dt; break;
          }
          u.moving = true;
        } else u.moving = false;
      } else u.moving = false;
      if (u.ride) { const p = u.ride.deck.toWorld(u.ride.lx, u.ride.lz); u.pos[0] = p[0]; u.pos[1] = p[1]; u.pos[2] = p[2]; if (veh) u.yaw = u.ride.deck.yaw + Math.PI; u.moving = false; }
      else u.pos[1] = g.groundAt(u.pos[0], u.pos[2]);
      u.tgt.x = u.pos[0]; u.tgt.z = u.pos[2];
      if (V && V.ram) this.ramTick(u, dt);
      if (V && V.heal) this.healTick(u, dt);
      if (V && V.service) this.serviceTick(u, dt);
      if (V && !V.gun) { this.preyTick(u, dt); continue; }
      // shoot: the nearest zombie in range (looked for a few times a second)
      const W = veh ? VEH[u.type].gun : INF[u.m.wpn] || INF.pistol;
      u.seek -= dt;
      if (u.seek <= 0) {
        u.seek = 0.25 + Math.random() * 0.1;
        let best = null, bd = W.range * W.range; const mn = (W.min || 0) ** 2;
        for (const z of g.horde.list) { if (!z.alive) continue; const dx = z.x - u.pos[0], dz = z.z - u.pos[2], d2 = dx * dx + dz * dz; if (d2 < bd && d2 >= mn) { bd = d2; best = z; } }
        u.target = best;
        if (this.order === 'charge') this.findPrey(u);
        // and they draw the dead in: anything close with nothing better to do comes for them
        if (Math.random() < 0.4) for (const z of g.horde.list) if (z.alive && !z.tgt && !z.ev && Math.abs(z.x - u.pos[0]) < 40 && Math.abs(z.z - u.pos[2]) < 40) z.tgt = u.tgt;
      }
      u.cd -= dt;
      const z = u.target;
      if (z && z.alive) {
        const want = Math.atan2(z.x - u.pos[0], z.z - u.pos[2]);
        if (veh) u.aim = want; else if (!u.moving) u.yaw = want;
        if (u.cd <= 0) {
          const role = !veh && u.m.role === 'rifleman' ? 1.2 : 1;
          u.cd = 1 / W.rate * (0.85 + Math.random() * 0.3);
          const o = veh ? [u.pos[0], u.pos[1] + ({ apc: 2.9, humvee: 2.6, tank: 2.75, quad: 1.35, quad50: 2.55 }[u.type] || 2.4), u.pos[2]] : [u.pos[0], u.pos[1] + 1.3, u.pos[2]];
          const d = [z.x - o[0], z.y + 1 - o[1], z.z - o[2]], L = Math.hypot(...d) || 1;
          if (W.arc) {
            // a mortar: the shell goes up and comes down on them a few seconds later
            this.shells.push({ from: o, to: [z.x, z.y, z.z], z, t: 0, T: 1.2 + L / 110, W });
            u.flash = 0.12; g.boom?.([o[0], o[1] + 0.6, o[2]], 0.35);
            if (Math.hypot(o[0] - H.pos[0], o[2] - H.pos[2]) < 300) g.snd.burst?.(0.12, 160, 0.3, 'lowpass', 0.8);
            continue;
          }
          if (W.rate < 15 || Math.random() < 0.4) g.tracer(o, d.map((c) => c / L), L, -1);
          if (W.splash) { g.blastAll([z.x, z.y + 0.5, z.z], W.splash, 300, W.dmg * 0.6, 'team'); g.boom?.([z.x, z.y + 0.5, z.z], 0.6); }
          g.horde.damage(z, W.dmg * role * (!veh && g.S && g.S.perk === 'hind' ? 1.25 : 1), [d[0] / L * 2, 0.5, d[2] / L * 2], 'team');
          if (!veh) u.m.flashT = 0.06; else u.flash = 0.06;
          if (this.t - (this.lastSnd || 0) > 0.09) { this.lastSnd = this.t; const near = Math.hypot(o[0] - H.pos[0], o[2] - H.pos[2]); if (near < 250) g.snd.burst?.(0.05, veh && W.splash ? 300 : 1400, 0.12 * (1 - near / 250), 'bandpass', 1.2); }
        }
      }
      if (u.flash > 0) u.flash -= dt;
      // the tank's machine gun: for anything that gets close
      if (V && V.mg) {
        u.cd2 = (u.cd2 || 0) - dt;
        if (u.cd2 <= 0) {
          let best = null, bd = V.mg.range ** 2;
          for (const q of g.horde.list) { if (!q.alive) continue; const dx = q.x - u.pos[0], dz = q.z - u.pos[2], d2 = dx * dx + dz * dz; if (d2 < bd) { bd = d2; best = q; } }
          if (best) {
            u.cd2 = 1 / V.mg.rate * (0.85 + Math.random() * 0.3);
            const o = [u.pos[0], u.pos[1] + 2.6, u.pos[2]], d = [best.x - o[0], best.y + 1 - o[1], best.z - o[2]], L = Math.hypot(...d) || 1;
            g.tracer(o, d.map((c) => c / L), L, -1); g.horde.damage(best, V.mg.dmg, [d[0] / L * 2, 0.5, d[2] / L * 2], 'team');
          } else u.cd2 = 0.3;
        }
      }
    }
  }
  // charging: who to run at (the nearest of the dead within 200 m)
  // how far the dozer will go from you (or from the HOLD spot) to flatten something
  leash(z) {
    const H = this.g.heli, c = this.order === 'hold' && this.holdAt ? this.holdAt : H ? [H.pos[0], H.pos[2]] : null;
    return !c || Math.hypot(z.x - c[0], z.z - c[1]) < 70;
  }
  findPrey(u, R = 200) {
    let best = null, bd = R * R;
    for (const z of this.g.horde.list) { if (!z.alive) continue; const dx = z.x - u.pos[0], dz = z.z - u.pos[2], d2 = dx * dx + dz * dz; if (d2 < bd) { bd = d2; best = z; } }
    u.prey = best;
  }
  preyTick(u, dt) {
    u.seek -= dt;
    if (u.seek <= 0) { u.seek = 0.3 + Math.random() * 0.1; if (this.order === 'charge' || VEH[u.type].ram) this.findPrey(u, this.order === 'charge' ? 200 : 45);
      if (Math.random() < 0.4) for (const z of this.g.horde.list) if (z.alive && !z.tgt && !z.ev && Math.abs(z.x - u.pos[0]) < 40 && Math.abs(z.z - u.pos[2]) < 40) z.tgt = u.tgt; }
  }
  // the bulldozer's blade: anything in front of it gets flattened
  ramTick(u, dt) {
    const g = this.g, V = VEH[u.type], fx = Math.sin(u.yaw), fz = Math.cos(u.yaw);
    let hit = 0;
    for (const z of g.horde.list) {
      if (!z.alive) continue;
      const dx = z.x - u.pos[0], dz = z.z - u.pos[2]; if (Math.abs(dx) > 7 || Math.abs(dz) > 7) continue;
      const f = dx * fx + dz * fz, sd = dx * fz - dz * fx;         // forward and sideways from the dozer
      if (f > 1.2 && f < 5.2 && Math.abs(sd) < 2.3) {
        // the blade: flattened (and thrown aside)
        hit++; g.horde.damage(z, V.ram * dt * (u.moving ? 3 : 1.2), [fx * 7 + Math.sign(sd || 1) * 3, 3, fz * 7], 'team');
        if (z.alive) { z.x += fx * 4 * dt; z.z += fz * 4 * dt; }          // and shoved along in front of it
      } else if (f > -3 && f <= 1.2 && Math.abs(sd) < 2.4 && u.moving) {
        // under the tracks
        g.horde.damage(z, V.ram * dt * 2, [Math.sign(sd || 1) * 3, 1, 0], 'team');
      }
    }
    if (hit && this.t - (u.thud || 0) > 0.25) { u.thud = this.t; const H = g.heli, d = H ? Math.hypot(u.pos[0] - H.pos[0], u.pos[2] - H.pos[2]) : 999; if (d < 200) g.snd.burst?.(0.1, 220, 0.25 * (1 - d / 200), 'lowpass', 1); }
  }
  // the ambulance: patches up your team near it
  healTick(u, dt) {
    const V = VEH[u.type];
    for (const t of this.team()) {
      if (Math.hypot(t.pos[0] - u.pos[0], t.pos[2] - u.pos[2]) > 18) continue;
      const m = t.m; m.hp = Math.min(m.max, m.hp + V.heal * dt);
      t.kit = (t.kit || 0) + dt; if (t.kit > 20) { t.kit = 0; if ((m.medkit || 0) < 2) { m.medkit = (m.medkit || 0) + 1; this.g.feed(`AMBULANCE: ${m.name} GOT A FRESH MEDKIT`, 'g'); } }
    }
  }
  // the fuel truck: hover low over it and it fills you up
  serviceTick(u, dt) {
    const g = this.g, H = g.heli, S = g.S; if (!H || H.dead || !S) return;
    const near = Math.hypot(H.pos[0] - u.pos[0], H.pos[2] - u.pos[2]) < 16 && (g.agl ?? 99) < 12;
    if (!near) { u.svcOn = false; return; }
    if (!u.svcOn) { u.svcOn = true; g.feed('FUEL TRUCK: REFUELLING, REARMING AND PATCHING YOU UP · STAY LOW', 'g'); }
    g.fuelUp?.(S.fuel * 0.12 * dt);
    g.hp = Math.min(S.hp, g.hp + S.hp * 0.05 * dt);
    u.ammoT = (u.ammoT || 0) + dt;
    if (u.ammoT > 1.5) { u.ammoT = 0;
      if (S.rockets && g.rockets < S.rockets) g.rockets++;
      if (S.bombs && g.bombs < S.bombs) g.bombs++;
      if (S.mines && g.minesLeft < S.mines) g.minesLeft++; }
  }
  // mortar shells in the air
  shellTick(dt) {
    const g = this.g;
    for (const s of this.shells) {
      s.t += dt;
      if (s.z && s.z.alive && s.t < s.T * 0.8) { s.to[0] = s.z.x; s.to[1] = s.z.y; s.to[2] = s.z.z; }   // the spotter walks it onto them
      if (s.t >= s.T) { s.done = true; const p = [s.to[0], g.groundAt(s.to[0], s.to[2]) + 0.4, s.to[2]];
        g.blastAll(p, s.W.splash, 300, s.W.dmg, 'team'); g.boom?.(p, 1.3);
        const H = g.heli, d = H ? Math.hypot(p[0] - H.pos[0], p[2] - H.pos[2]) : 999;
        if (d < 400) g.snd.burst?.(0.3, 120, 0.5 * (1 - d / 400), 'lowpass', 0.7); }
    }
    this.shells = this.shells.filter((s) => !s.done);
  }
  shellPos(s) {
    const k = s.t / s.T, h = 25 + Math.hypot(s.to[0] - s.from[0], s.to[2] - s.from[2]) * 0.35;
    return [s.from[0] + (s.to[0] - s.from[0]) * k, s.from[1] + (s.to[1] - s.from[1]) * k + Math.sin(k * Math.PI) * h, s.from[2] + (s.to[2] - s.from[2]) * k];
  }
  shellParts(P) { for (const s of this.shells) P(this.shellPos(s), [0, 0, 0], [0.35, 0.35, 0.35], [1, 0.75, 0.4], { em: 1, shape: 'sphere' }); }
  // markers: where your vehicles and team are (arrows at the edge of the screen when they're off it)
  marks() {
    const out = [];
    for (const u of this.vehicles()) out.push({ p: [u.pos[0], u.pos[1] + 6, u.pos[2]], col: '#c8ff5a', icon: '⛟', text: `${VEH[u.type].n} ${Math.ceil((u.hp / u.max) * 100)}%`, sub: '', friend: true });
    const T = this.team();
    if (T.length) { let x = 0, y = 0, z = 0; for (const u of T) { x += u.pos[0]; y += u.pos[1]; z += u.pos[2]; } out.push({ p: [x / T.length, y / T.length + 5, z / T.length], col: '#c8ff5a', icon: '☺', text: `TEAM · ${T.length}`, sub: T.map((u) => `${u.m.name} ${Math.ceil(u.m.hp)}`).join(' · '), friend: true }); }
    if (this.order === 'hold' && this.holdAt) { const [x, z] = this.holdAt; out.push({ p: [x, this.g.groundAt(x, z) + 3, z], col: '#ffcf3a', icon: '⚑', text: 'HOLD HERE', sub: '4 FOLLOW · 6 CHARGE', friend: true }); }
    return out;
  }
  // for friends: what's on the ground
  net() {
    return this.units.map((u) => u.kind === 'veh' ? [0, VEH_IDS.indexOf(u.type), Math.round(u.pos[0] * 10) / 10, Math.round(u.pos[1] * 10) / 10, Math.round(u.pos[2] * 10) / 10, Math.round(u.yaw * 100), Math.round((u.aim || 0) * 100)]
      : [1, ROLE_IDS.indexOf(u.m.role), Math.round(u.pos[0] * 10) / 10, Math.round(u.pos[1] * 10) / 10, Math.round(u.pos[2] * 10) / 10, Math.round(u.yaw * 100), Object.keys(WEAPONS).indexOf(u.m.wpn)]);
  }
}

// a vehicle, drawn. Forward is +z at yaw 0.
export function vehParts(P, type, x, y, z, yaw, aim, flash) {
  const c = Math.cos(yaw), s = Math.sin(yaw), W = (lx, ly, lz) => [x + lx * c + lz * s, y + ly, z - lx * s + lz * c];
  const V = VEH[type] || VEH.technical, col = V.col, DK = [0.07, 0.07, 0.07], GM = [0.16, 0.17, 0.18];
  const wheel = (lx, lz, r) => P(W(lx, r, lz), [0, yaw, Math.PI / 2], [r * 2, 0.32, r * 2], DK, { shape: 'cylY', mat: 'rubber' });
  const gun = (lx, ly, lz, len, thick) => {
    const ca = Math.cos(aim), sa = Math.sin(aim), base = W(lx, ly, lz);
    P(base, [0, aim, 0], [0.5, 0.45, 0.7], GM, { mat: 'metal', shape: 0.05 });
    P([base[0] + sa * len / 2, base[1] + 0.05, base[2] + ca * len / 2], [0, aim, 0], [thick, thick, len], GM, { shape: 'cyl', mat: 'metal' });
    if (flash > 0) P([base[0] + sa * (len + 0.3), base[1] + 0.05, base[2] + ca * (len + 0.3)], [0, 0, 0], [0.5, 0.5, 0.5], [1, 0.8, 0.4], { em: 1, shape: 'sphere', alpha: 0.85 });
  };
  const tracks = (half, len, h) => { for (const sd of [-1, 1]) {
    P(W(sd * half, h / 2 + 0.05, 0), [0, yaw, 0], [0.85, h, len], DK, { shape: 0.3, mat: 'rubber' });
    for (let i = 0; i < 5; i++) P(W(sd * (half + 0.43), h * 0.45, -len / 2 + 0.6 + i * (len - 1.2) / 4), [0, yaw, Math.PI / 2], [h * 0.62, 0.1, h * 0.62], GM, { shape: 'cylY', mat: 'metal' }); } };
  if (type === 'quad') {
    P(W(0, 0.75, 0), [0, yaw, 0], [1.1, 0.4, 1.9], col, { shape: 0.2, mat: 'paint' });
    P(W(0, 1.0, -0.35), [0, yaw, 0], [0.5, 0.2, 0.8], [0.1, 0.1, 0.1], { shape: 0.3 });                                     // seat
    P(W(0, 1.15, 0.55), [0, yaw, 0], [1.0, 0.07, 0.07], GM, { shape: 'cyl', r: [0, Math.PI / 2, 0], mat: 'metal' });          // bars
    P(W(0, 1.15, 0.55), [0, yaw + Math.PI / 2, 0], [0.07, 0.07, 1.0], GM, { shape: 'cyl', mat: 'metal' });
    P(W(0, 0.95, 0.95), [0, yaw, 0], [1.1, 0.1, 0.5], GM, { mat: 'metal' });                                                  // front rack
    P(W(0, 0.95, -1.0), [0, yaw, 0], [1.1, 0.1, 0.5], GM, { mat: 'metal' });                                                  // back rack
    P(W(0.3, 1.0, -1.0), [0, yaw, 0], [0.4, 0.3, 0.4], [0.32, 0.34, 0.24], { mat: 'cloth' });                               // a jerry can
    for (const lz of [-0.65, 0.65]) for (const sd of [-1, 1]) wheel(sd * 0.62, lz, 0.36);
    gun(0, 1.25, 0.95, 1.1, 0.07);
    P(W(0, 0.9, 1.0), [0, yaw, 0], [0.3, 0.12, 0.05], [1, 0.95, 0.75], { em: 1 });
  } else if (type === 'ambulance') {
    const red = [0.82, 0.08, 0.08];
    P(W(0, 0.85, 0), [0, yaw, 0], [2.2, 0.4, 5.4], DK.map((v) => v * 2), { mat: 'metal' });
    P(W(0, 1.65, 1.85), [0, yaw, 0], [2.1, 1.2, 1.6], col, { shape: 0.12, mat: 'paint' });                                    // cab
    P(W(0, 1.9, 2.66), [0.2, yaw, 0], [1.8, 0.55, 0.04], [0.1, 0.13, 0.16], { mat: 'glass' });
    P(W(0, 2.0, -0.75), [0, yaw, 0], [2.3, 2.1, 3.6], col, { shape: 0.06, mat: 'paint' });                                    // the box
    for (const sd of [-1, 1]) { P(W(sd * 1.16, 2.1, -0.75), [0, yaw, 0], [0.03, 0.8, 0.25], red, {}); P(W(sd * 1.16, 2.1, -0.75), [0, yaw, 0], [0.03, 0.25, 0.8], red, {}); }
    P(W(0, 3.06, -0.75), [0, yaw, 0], [0.8, 0.03, 0.25], red, {}); P(W(0, 3.06, -0.75), [0, yaw, 0], [0.25, 0.03, 0.8], red, {});
    P(W(0, 2.1, -2.56), [0, yaw, 0], [0.25, 0.8, 0.03], red, {}); P(W(0, 2.1, -2.56), [0, yaw, 0], [0.8, 0.25, 0.03], red, {});
    P(W(0, 1.4, 1.0), [0, yaw, 0], [2.3, 0.1, 0.1], red, {});                                                                 // stripe
    for (const sd of [-1, 1]) P(W(sd * 0.6, 2.32, 1.9), [0, yaw, 0], [0.4, 0.14, 0.22], sd < 0 ? [0.2, 0.4, 1] : [1, 0.15, 0.1], { em: 0.9 });  // lights
    for (const lz of [-1.7, 1.7]) for (const sd of [-1, 1]) wheel(sd * 1.0, lz, 0.5);
    for (const sd of [-1, 1]) P(W(sd * 0.75, 1.25, 2.66), [0, yaw, 0], [0.3, 0.16, 0.05], [1, 0.95, 0.75], { em: 1 });
  } else if (type === 'quad50') {
    P(W(0, 0.95, 0), [0, yaw, 0], [2.2, 0.55, 5.6], col, { shape: 0.08, mat: 'paint' });
    P(W(0, 1.75, 1.85), [0, yaw, 0], [2.1, 1.1, 1.6], col, { shape: 0.12, mat: 'paint' });                                    // cab
    P(W(0, 1.95, 2.66), [0.2, yaw, 0], [1.8, 0.5, 0.04], [0.1, 0.13, 0.16], { mat: 'glass' });
    for (const sd of [-1, 1]) P(W(sd * 1.08, 1.45, -1.0), [0, yaw, 0], [0.08, 0.55, 3.2], col.map((v) => v * 0.8), { mat: 'paint' });
    P(W(0, 1.45, -1.0), [0, yaw, 0], [1.4, 0.35, 1.4], GM, { shape: 'cylY', mat: 'metal' });                                  // mount
    { const ca = Math.cos(aim), sa = Math.sin(aim), b = W(0, 2.15, -1.0);
      P(b, [0, aim, 0], [1.5, 0.8, 0.9], col.map((v) => v * 0.85), { shape: 0.1, mat: 'paint' });                               // the gunner's box
      for (const sx of [-0.6, 0.6]) for (const sy of [-0.2, 0.22]) {
        const bx = b[0] + ca * sx, bz = b[2] - sa * sx;
        P([bx + sa * 1.05, b[1] + sy, bz + ca * 1.05], [0, aim, 0], [0.09, 0.09, 1.6], GM, { shape: 'cyl', mat: 'metal' });
        if (flash > 0) P([bx + sa * 1.95, b[1] + sy, bz + ca * 1.95], [0, 0, 0], [0.35, 0.35, 0.35], [1, 0.8, 0.4], { em: 1, shape: 'sphere', alpha: 0.85 });
      }
      for (const sx of [-0.85, 0.85]) P([b[0] + ca * sx, b[1] - 0.1, b[2] - sa * sx], [0, aim, 0], [0.3, 0.45, 0.6], [0.3, 0.32, 0.22], { mat: 'metal' });  // ammo boxes
    }
    for (const lz of [-1.8, -0.8, 1.8]) for (const sd of [-1, 1]) wheel(sd * 1.02, lz, 0.5);
    for (const sd of [-1, 1]) P(W(sd * 0.75, 1.3, 2.66), [0, yaw, 0], [0.3, 0.16, 0.05], [1, 0.95, 0.75], { em: 1 });
  } else if (type === 'tank') {
    tracks(1.55, 6.6, 1.15);
    P(W(0, 1.55, 0), [0, yaw, 0], [2.4, 0.85, 6.4], col, { shape: 0.12, mat: 'paint' });                                       // hull
    P(W(0, 1.4, 3.25), [0.6, yaw, 0], [2.4, 0.7, 0.7], col, { shape: 0.08, mat: 'paint' });                                   // sloped glacis
    for (const sd of [-1, 1]) P(W(sd * 1.6, 1.55, 0), [0, yaw, 0], [0.12, 0.65, 6.2], col.map((v) => v * 0.9), { mat: 'paint' });   // side skirts
    { const ca = Math.cos(aim), sa = Math.sin(aim), b = W(0, 2.35, -0.4);
      P(b, [0, aim, 0], [2.5, 0.75, 3.2], col.map((v) => v * 0.95), { shape: 0.12, mat: 'paint' });                             // turret
      P([b[0] - sa * 1.8, b[1], b[2] - ca * 1.8], [0, aim, 0], [2.2, 0.6, 0.6], col.map((v) => v * 0.85), { shape: 0.1, mat: 'paint' });  // bustle
      P([b[0] + sa * 3.4, b[1] + 0.05, b[2] + ca * 3.4], [0, aim, 0], [0.22, 0.22, 4.2], GM, { shape: 'cyl', mat: 'metal' });  // the main gun
      P([b[0] + sa * 2.4, b[1] + 0.05, b[2] + ca * 2.4], [0, aim, 0], [0.34, 0.34, 0.7], GM, { shape: 'cyl', mat: 'metal' });  // evacuator
      P([b[0] + ca * 0.6, b[1] + 0.5, b[2] - sa * 0.6], [0, aim, 0], [0.6, 0.3, 0.6], GM, { shape: 'cylY', mat: 'metal' });    // commander's hatch
      P([b[0] + ca * 0.6 + sa * 0.6, b[1] + 0.75, b[2] - sa * 0.6 + ca * 0.6], [0, aim, 0], [0.07, 0.07, 1.1], GM, { shape: 'cyl', mat: 'metal' });  // its MG
      if (flash > 0) P([b[0] + sa * 5.8, b[1] + 0.05, b[2] + ca * 5.8], [0, 0, 0], [1.2, 1.2, 1.2], [1, 0.8, 0.4], { em: 1, shape: 'sphere', alpha: 0.85 }); }
    for (const sd of [-1, 1]) P(W(sd * 1.0, 1.75, 3.2), [0, yaw, 0], [0.25, 0.15, 0.05], [1, 0.95, 0.75], { em: 1 });
  } else if (type === 'fuel') {
    // a tanker: cab up front, a long round tank behind, a hose reel at the back
    P(W(0, 0.85, 0), [0, yaw, 0], [2.1, 0.5, 6.2], DK.map((v) => v * 2), { mat: 'metal' });                                 // chassis
    P(W(0, 1.65, 2.25), [0, yaw, 0], [2.1, 1.3, 1.7], col, { shape: 0.12, mat: 'paint' });                                  // cab
    P(W(0, 1.95, 3.12), [0.2, yaw, 0], [1.8, 0.6, 0.04], [0.1, 0.13, 0.16], { mat: 'glass' });
    P(W(0, 1.75, -0.8), [0, yaw, 0], [2.0, 1.6, 4.3], [0.82, 0.82, 0.8], { shape: 'cyl', mat: 'metal' });                   // tank
    for (const lz of [-2.6, 1.05]) P(W(0, 1.75, lz), [0, yaw, 0], [2.06, 1.66, 0.12], col, { shape: 'cyl', mat: 'paint' }); // bands
    P(W(0, 2.62, -0.8), [0, yaw, 0], [0.5, 0.12, 0.5], GM, { shape: 'cylY', mat: 'metal' });                                // hatch
    P(W(0, 1.3, -3.25), [0, yaw, Math.PI / 2], [0.7, 1.6, 0.7], [0.12, 0.12, 0.12], { shape: 'cylY', mat: 'rubber' });     // hose reel
    for (const lz of [-2.3, -1.3, 2.2]) for (const sd of [-1, 1]) wheel(sd * 1.0, lz, 0.48);
    P(W(0, 2.55, 2.0), [0, aim, 0], [0.12, 0.5, 0.12], GM, { mat: 'metal' });
    gun(0, 2.85, 2.0, 1.0, 0.07);
    for (const sd of [-1, 1]) P(W(sd * 0.75, 1.3, 3.12), [0, yaw, 0], [0.3, 0.16, 0.05], [1, 0.95, 0.75], { em: 1 });
    P(W(0, 2.35, 2.25), [0, yaw, 0], [1.2, 0.12, 0.2], [1, 0.6, 0.1], { em: 0.6 });                                         // amber beacon bar
  } else if (type === 'mortar') {
    // a flatbed truck with a big tube on a baseplate, pointing up
    P(W(0, 0.9, 0), [0, yaw, 0], [2.2, 0.55, 5.6], col, { shape: 0.08, mat: 'paint' });
    P(W(0, 1.75, 1.85), [0, yaw, 0], [2.1, 1.1, 1.6], col, { shape: 0.12, mat: 'paint' });                                  // cab
    P(W(0, 1.95, 2.66), [0.2, yaw, 0], [1.8, 0.5, 0.04], [0.1, 0.13, 0.16], { mat: 'glass' });
    for (const sd of [-1, 1]) P(W(sd * 1.08, 1.45, -1.0), [0, yaw, 0], [0.08, 0.55, 3.2], col.map((v) => v * 0.8), { mat: 'paint' });
    P(W(0, 1.25, -1.0), [0, aim, 0], [1.3, 0.15, 1.3], GM, { shape: 'cylY', mat: 'metal' });                                 // baseplate
    { const ca = Math.cos(aim), sa = Math.sin(aim), b = W(0, 1.35, -1.0), el = 1.05, len = 2.4;                              // the tube, steep
      P([b[0] + sa * Math.cos(el) * len / 2, b[1] + Math.sin(el) * len / 2, b[2] + ca * Math.cos(el) * len / 2], [-el, aim, 0], [0.32, 0.32, len], GM, { shape: 'cyl', mat: 'metal' });
      P([b[0] + sa * 0.5, b[1] + 0.5, b[2] + ca * 0.5], [0, aim, 0], [0.08, 1.0, 0.08], GM, { mat: 'metal' });              // bipod
      if (flash > 0) P([b[0] + sa * Math.cos(el) * len, b[1] + Math.sin(el) * len + 0.2, b[2] + ca * Math.cos(el) * len], [0, 0, 0], [0.9, 0.9, 0.9], [1, 0.8, 0.45], { em: 1, shape: 'sphere', alpha: 0.8 }); }
    for (const i of [0, 1, 2]) P(W(0.7, 1.4, -2.4 + i * 0.35), [0, yaw, 0], [0.3, 0.3, 0.3], [0.3, 0.32, 0.22], { mat: 'metal' });  // shell crates
    for (const lz of [-1.8, -0.8, 1.8]) for (const sd of [-1, 1]) wheel(sd * 1.02, lz, 0.5);
    for (const sd of [-1, 1]) P(W(sd * 0.75, 1.3, 2.66), [0, yaw, 0], [0.3, 0.16, 0.05], [1, 0.95, 0.75], { em: 1 });
  } else if (type === 'dozer') {
    // an armoured bulldozer: tracks, a boxy armoured cab, a huge blade up front
    for (const sd of [-1, 1]) {
      P(W(sd * 1.35, 0.6, 0), [0, yaw, 0], [0.8, 1.1, 4.4], DK, { shape: 0.3, mat: 'rubber' });                              // tracks
      for (const lz of [-1.6, -0.55, 0.55, 1.6]) P(W(sd * 1.78, 0.55, lz), [0, yaw, Math.PI / 2], [0.7, 0.1, 0.7], GM, { shape: 'cylY', mat: 'metal' });
    }
    P(W(0, 1.45, -0.3), [0, yaw, 0], [2.0, 0.9, 3.6], col, { shape: 0.1, mat: 'paint' });                                    // body
    P(W(0, 2.45, -0.6), [0, yaw, 0], [1.7, 1.2, 1.7], col.map((v) => v * 0.85), { shape: 0.08, mat: 'paint' });              // armoured cab
    for (const sd of [-1, 1]) P(W(sd * 0.86, 2.55, -0.6), [0, yaw, 0], [0.04, 0.25, 1.1], [0.1, 0.13, 0.16], { mat: 'glass' }); // slit windows
    P(W(0, 2.55, 0.26), [0, yaw, 0], [1.2, 0.22, 0.04], [0.1, 0.13, 0.16], { mat: 'glass' });
    P(W(0, 2.4, -2.1), [0, yaw, 0], [0.18, 1.3, 0.18], GM, { shape: 'cylY', mat: 'metal' });                                 // exhaust
    P(W(0, 1.05, 3.05), [0.25, yaw, 0], [3.6, 1.7, 0.3], [0.5, 0.5, 0.48], { shape: 0.05, mat: 'metal' });                  // the blade
    P(W(0, 0.25, 3.25), [0, yaw, 0], [3.6, 0.15, 0.3], [0.7, 0.7, 0.68], { mat: 'metal' });                                  // cutting edge
    for (const sd of [-1, 1]) P(W(sd * 1.0, 1.2, 2.2), [0.5, yaw, 0], [0.2, 0.2, 1.6], GM, { shape: 'cyl', mat: 'metal' });   // rams
    for (const sd of [-1, 1]) P(W(sd * 0.6, 3.1, 0.2), [0, yaw, 0], [0.25, 0.15, 0.05], [1, 0.95, 0.75], { em: 1 });
    P(W(0, 3.1, -0.6), [0, yaw, 0], [0.3, 0.2, 0.3], [1, 0.55, 0.1], { em: 0.7, shape: 'sphere' });
  } else if (type === 'apc') {
    P(W(0, 1.35, 0), [0, yaw, 0], [2.9, 1.5, 7.2], col, { shape: 0.12, mat: 'paint' });
    P(W(0, 1.25, 3.85), [0.55, yaw, 0], [2.8, 1.1, 0.9], col, { shape: 0.08, mat: 'paint' });                   // sloped nose
    P(W(0, 2.15, -0.6), [0, yaw, 0], [2.95, 0.12, 4.8], col.map((v) => v * 0.85), { mat: 'metal' });
    for (const lz of [-2.6, -0.9, 0.9, 2.6]) for (const sd of [-1, 1]) wheel(sd * 1.5, lz, 0.6);
    P(W(0, 2.45, 0.3), [0, aim, 0], [1.7, 0.6, 1.9], col.map((v) => v * 0.9), { shape: 0.1, mat: 'paint' });  // turret
    gun(0, 2.6, 0.3, 2.6, 0.14);
    for (const sd of [-1, 1]) P(W(sd * 1.2, 2.1, 3.3), [0, yaw, 0], [0.25, 0.18, 0.05], [1, 0.95, 0.75], { em: 1 });
  } else if (type === 'humvee') {
    P(W(0, 1.05, 0), [0, yaw, 0], [2.3, 1.0, 4.8], col, { shape: 0.12, mat: 'paint' });
    P(W(0, 1.85, -0.4), [0, yaw, 0], [2.1, 0.75, 2.6], col, { shape: 0.1, mat: 'paint' });                         // cabin
    for (const sd of [-1, 1]) P(W(sd * 1.06, 1.85, -0.4), [0, yaw, 0], [0.04, 0.4, 1.8], [0.1, 0.13, 0.16], { mat: 'glass' });
    P(W(0, 1.85, 0.92), [0.15, yaw, 0], [1.9, 0.45, 0.04], [0.1, 0.13, 0.16], { mat: 'glass' });
    for (const lz of [-1.6, 1.6]) for (const sd of [-1, 1]) wheel(sd * 1.05, lz, 0.5);
    P(W(0, 2.35, -0.5), [0, aim, 0], [1.1, 0.35, 1.1], GM, { shape: 'cylY', mat: 'metal' });                       // turret ring
    gun(0, 2.6, -0.5, 1.5, 0.09);
    for (const sd of [-1, 1]) P(W(sd * 0.8, 1.2, 2.42), [0, yaw, 0], [0.3, 0.18, 0.05], [1, 0.95, 0.75], { em: 1 });
  } else {
    P(W(0, 0.95, 0), [0, yaw, 0], [2.0, 0.7, 5.0], col, { shape: 0.1, mat: 'paint' });
    P(W(0, 1.7, 1.0), [0, yaw, 0], [1.9, 0.9, 1.8], col, { shape: 0.12, mat: 'paint' });                           // cab
    P(W(0, 1.75, 1.92), [0.25, yaw, 0], [1.7, 0.55, 0.04], [0.1, 0.13, 0.16], { mat: 'glass' });
    for (const sd of [-1, 1]) P(W(sd * 0.98, 1.4, -1.2), [0, yaw, 0], [0.08, 0.5, 2.4], col.map((v) => v * 0.8), { mat: 'paint' });   // bed sides
    for (const lz of [-1.5, 1.5]) for (const sd of [-1, 1]) wheel(sd * 0.95, lz, 0.45);
    P(W(0, 1.75, -1.2), [0, yaw, 0], [0.12, 1.0, 0.12], GM, { mat: 'metal' });                                     // gun post
    gun(0, 2.35, -1.2, 1.4, 0.09);
    for (const sd of [-1, 1]) P(W(sd * 0.7, 1.0, 2.52), [0, yaw, 0], [0.3, 0.16, 0.05], [1, 0.95, 0.75], { em: 1 });
  }
}
