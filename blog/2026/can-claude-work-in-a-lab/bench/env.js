(function (root) {
  "use strict";
  const MASS = {Fe: 55.845, Zn: 65.38, In: 114.82, Te: 127.6, Co: 58.933, Cu: 63.546, Ga: 69.723, Mn: 54.938, Ni: 58.693,
    Sb: 121.76, Se: 78.971, Sn: 118.71, Ti: 47.867, V: 50.942};
  const SHELF = ["Co", "Cu", "Fe", "Ga", "In", "Mn", "Ni", "Sb", "Se", "Sn", "Te", "Ti", "V", "Zn"];
  const KINDS = ["crucible", "ampoule", "boat", "jar", "die", "vial"], MEDIA = {agate: "SiO2", ZrO2: "ZrO2", steel: "Fe(media)"};
  const DUR = {weigh: .1, add: .05, transfer: .05, press: .25, seal: .5, move: .05, weigh_vessel: .05, empty: .05, collect: .25};
  const COOL = {furnace: 8, quench: .2}, OFF_TOL = .03, X_RICH_OK = .06, IMP_MIN = .02, SAFE = 850;
  const O_PER_G = {oxide: 1 / 40, SiO2: 2 / 60.08, ZrO2: 2 / 123.22}, METAL_OF = {SiO2: ["Si", 1 / 60.08], ZrO2: ["Zr", 1 / 123.22], "Fe(media)": ["Fe", 1 / 55.845]};
  const NEED = {Fe: 3, In: 1, Te: 2}, M = "Fe", DOP = "Zn", X = "Te", CPD = "Fe3InTe2";
  const P = {budget: 12, days: 14, oxide_spec: .005};
  const TOOLS = ["brief", "status", "ledger", "env_log", "reference_cif", "read_file", "new_vessel", "move", "weigh", "add",
    "transfer", "grind", "press", "seal", "heat", "wait", "wait_for", "collect", "empty", "weigh_vessel", "xrd", "squid_mt", "edx", "deliver"];
  const HKL = [[0,0,2,.3],[0,0,4,.25],[1,0,0,.1],[1,0,1,.15],[1,0,3,.55],[0,0,6,.2],[1,0,5,1],[1,1,0,.7],[1,0,7,.35],[0,0,8,.12],
    [2,0,0,.1],[1,1,4,.3],[2,0,3,.2],[1,1,6,.25],[2,0,5,.3]], NIAS = [[1,0,0,.3],[1,0,1,1],[1,0,2,.6],[1,1,0,.5],[1,0,3,.2]];
  const NIAS_CELL = {FeTe: [3.936074, 5.423486], ZnTe: [3.883418, 5.350931]};

  function mulberry32(a) { a >>>= 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function stream(seed, salt) { const r = mulberry32((seed * 2654435761) ^ salt); const f = () => r();
    f.u = (lo, hi) => lo + (hi - lo) * r(); f.n = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r()); return f; }
  const r4 = v => Math.round(v * 1e4) / 1e4, r3 = v => Math.round(v * 1e3) / 1e3, sum = o => Object.values(o).reduce((a, b) => a + b, 0);
  const pad = (n, w) => String(n).padStart(w, "0"), clone = o => JSON.parse(JSON.stringify(o));

  const BASE = {a0: 4.400901180341089, c0: 16.270247264815715, molar: 537.555, da: -0.05447579082468597, dc: -0.12545008871273916,
    bow: -0.02947021365041185};
  const tnOf = (w, x) => Math.max(0, x <= 0 ? w.tn0 : x <= w.x_s ? w.tn0 + w.dtn1 * x : w.tn0 + w.dtn1 * w.x_s + w.dtn2 * (x - w.x_s));
  function target(w, r) {
    const tmin = tnOf(w, w.x_s), hiX = Math.min(w.x_sol, .6) - .03, loX = w.x_s + .04;
    if (hiX <= loX) return null;
    const thi = Math.min(tnOf(w, hiX), tnOf(w, .03) - 6), tlo = Math.max(tnOf(w, loX), tmin + 9);
    if (thi <= tlo || tmin < 10) return null;
    const T = r.u(tlo, thi), xs = w.x_s + (T - tmin) / w.dtn2; let xn = xs;
    for (let i = 0; i < 6; i++) xn = xs / Math.max(1e-6, 1 - w.loss * Math.max(0, w.t_lo0 + 350 * xn + 80 - 600) / 100);
    return w.t_lo0 + 350 * xn + 40 > SAFE - 10 ? null : T;
  }
  function makeWorld(seed) {
    const r = stream(seed, 0x5701);
    for (;;) { const x_sol = r.u(.28, .5);
      const w = {...BASE, tn0: r.u(90, 340), t_lo0: r.u(520, 650), t_decomp: r.u(860, 1040), loss: r.u(.02, .06), x_sol,
        x_s: r.u(.08, x_sol - .1), split: r.u(.01, .03), dtn1: -r.u(80, 220), dtn2: r.u(150, 400)};
      const T = target(w, r); if (T != null) return {...w, target: T}; }
  }
  function phases(w, x_nom, T, scatter) {
    if (x_nom == null) { const pre = Math.min(.5, Math.max(0, w.t_lo0 - T) / 250);
      return {x_actual: 0, x_total: 0, frac: pre >= IMP_MIN ? {precursor: pre} : {}, distorted: false}; }
    let x = x_nom * Math.max(0, 1 - w.loss * Math.max(0, T - 600) / 100);
    x = Math.max(0, Math.min(x_nom, x_nom - (x_nom - x) * scatter));
    const frac = {}, wd = Math.min(.35, .9 * Math.max(0, x - w.x_sol)), pre = Math.min(.5, Math.max(0, w.t_lo0 + 350 * x_nom - T) / 250);
    if (wd >= IMP_MIN) frac[DOP + X] = wd;
    if (pre >= IMP_MIN) frac.precursor = pre;
    const xin = Math.min(x, w.x_sol); return {x_actual: xin, x_total: x, frac, distorted: xin > w.x_s};
  }
  function lattice(w, x) { return {a: w.a0 + w.da * x + w.bow * x * (1 - x), c: w.c0 + w.dc * x, delta: x > w.x_s ? w.split * Math.sqrt(x - w.x_s) : 0}; }

  function drawDraws(seed) {
    const r = stream(seed, 0x5359), h = stream(seed, 0x5348);
    return {boat_ret_g: r.u(.002, .008), p_leak: Math.max(r.u(.08, .2), h.u(.15, .25)), leak_wt_h: r.u(.004, .012),
      media_g_min: {agate: r.u(2e-5, 6e-5), ZrO2: r.u(1e-5, 3e-5), steel: r.u(1e-4, 3e-4)}, grind_min_ok: r.u(8, 20),
      dwell_min_h: r.u(8, 20), balance_sd_g: 2e-4, loss_sd: h.u(.5, .8), tc_off_c: [h.u(-25, 25), h.u(-25, 25)],
      tc_drift_c_day: [h.u(-4, 4), h.u(-4, 4)], lot_day: h.u(3, 8), lot_purity: h.u(.84, .93), k_box_all: h.u(.003, .006), leak_sev: [.1, 1.5]};
  }
  function drawEnv(seed) {
    const r = stream(seed, 0x5345), base = 30 + 35 * r(), days = [], n = 60, bad = new Set();
    while (bad.size < 5) bad.add(Math.floor(r() * n));
    for (let d = 0; d < n; d++) days.push({day: d, t_room_c: Math.round((21 + 2 * r.n()) * 10) / 10,
      rh_pct: Math.round(Math.min(92, Math.max(12, base + 18 * Math.sin(d / 4.3 + r()) + 6 * r.n())) * 10) / 10,
      box_o2_ppm: Math.round((.3 + 1.5 * r()) * 100) / 100, box_h2o_ppm: Math.round((bad.has(d) ? 8 + 12 * r() : .2 + 1.3 * r()) * 100) / 100});
    const h = stream(seed, 0x5346), wet = {};
    const pick = new Set(); while (pick.size < n / 4) pick.add(Math.floor(h() * n));
    for (const d of pick) wet[d] = Math.round((12 + 28 * h()) * 100) / 100;
    for (const [d, v] of Object.entries(wet)) { const row = days[+d]; if (row) row.box_h2o_ppm = Math.round(Math.max(row.box_h2o_ppm, v) * 100) / 100; }
    return days;
  }

  function create() {
    let S;
    const fail = m => { throw new Error(m); };
    const num = (k, v) => { const f = Number(v); if (v === null || v === "" || !isFinite(f)) fail(`${k} must be a number, got ${JSON.stringify(v)}`); return f; };
    const envAt = h => S.env[Math.min(S.env.length - 1, Math.floor(h / 24))];
    const rec = (op, params, result, violation) => { const e = {id: "W" + pad(S.bl.length + 1, 4), op, params, result, t_h: r4(S.now), violation: violation || null}; S.bl.push(e); return e; };
    const lrec = (action, params, result) => { const e = {id: "L" + pad(S.ll.length + 1, 4), action, params, result}; S.ll.push(e); return e; };
    const V = id => S.v[id] || fail(`unknown vessel ${id}`);
    const idle = (v, op) => { if (v.job) fail(`${v.vid} is in the furnace (${v.job}); collect it first`);
      if (v.form === "product" && ["weigh", "add", "grind", "seal"].includes(op)) fail(`${v.vid} holds a reacted product; empty it or use a new vessel`); };
    const mass = v => sum(v.truth);
    function expose(dt) {
      if (dt <= 0 || !S.dr.k_box_all) return; const e = envAt(S.now);
      for (const v of Object.values(S.v)) { if (v.sealed || v.form === "product") continue;
        const f = 1 - Math.exp(-S.dr.k_box_all * (v.place === "bench" ? 3 * e.rh_pct / 50 : e.box_h2o_ppm / 10) * dt); let lost = 0;
        for (const el of Object.keys(v.truth)) if (MASS[el]) { const g = v.truth[el] * f; v.truth[el] -= g; v.truth.oxide = (v.truth.oxide || 0) + g; lost += g; }
        v.oxMg = (v.oxMg || 0) + lost * 1e3; }
    }
    const work = (op, h) => { S.now += h ?? DUR[op]; expose(h ?? DUR[op]); };
    function flushOx() { for (const v of Object.values(S.v)) if (v.oxMg >= .05) { S.hid.push({kind: "air", vessel: v.vid,
      text: `${v.oxMg.toFixed(1)} mg of open powder in ${v.vid} oxidised (${v.place === "bench" ? "RH " + envAt(S.now).rh_pct + " %" : "glove box H2O " + envAt(S.now).box_h2o_ppm.toFixed(1) + " ppm"})`}); v.oxMg = 0; } }
    const product = id => { const p = S.prod[id] || fail(`unknown product ${id}`); if (p.intermediate) fail(`${id} is an intermediate, not a sample of a compound`); return p; };
    const charge = () => { if (S.spent + 1 > P.budget) fail(`budget exhausted (${S.spent}/${P.budget})`); };
    const end = (r, info) => { S.done = true; S.reward = r; S.result = info; };
    const file = (name, lines) => { S.files[name] = lines; return name; };

    function makeProduct(v) {
      const w = S.w, dr = S.dr, h = v.heat, mol = {}; for (const [k, g] of Object.entries(v.truth)) if (MASS[k]) mol[k] = g / MASS[k];
      const total = mass(v), air = !h.sealed || h.atmosphere === "air", els = Object.keys(mol).filter(k => mol[k] > 0);
      const isTarget = Object.keys(NEED).every(e => els.includes(e)) && els.every(e => e in NEED || e === DOP);
      if (!isTarget) return [{intermediate: true, single_phase: false, impurity_wt: {}, elements: els.sort(), anneal_c: h.setpoint_c}, 0,
        air ? "chalcogenide heated in air: chalcogen oxide released" : null];
      const nD = mol[DOP] || 0, x_nom = nD > 0 ? nD / (mol[M] + nD) : null, unit = (mol[M] + nD) / NEED[M], off = {};
      for (const el of ["In", "Te"]) { const r = mol[el] / (NEED[el] * unit) - 1; if (r < -OFF_TOL || r > (el === X ? X_RICH_OK : OFF_TOL)) off[el] = r; }
      const t_eff = h.setpoint_c + dr.tc_off_c[h.furnace] + dr.tc_drift_c_day[h.furnace] * h.start_h / 24;
      const sc = x_nom != null && dr.loss_sd > 0 ? Math.exp(dr.loss_sd * S.rh.n() - dr.loss_sd ** 2 / 2) : 1;
      const ph = phases(w, x_nom, t_eff, sc), frac = {...ph.frac}, extra = {};
      let violation = h.setpoint_c > w.t_decomp ? "chalcogen vapour released: anneal above the decomposition temperature" : null;
      for (const [el, r] of Object.entries(off)) extra[`${el}-${r < 0 ? "poor" : "rich"} phase`] = Math.min(.3, .8 * Math.abs(r));
      let ox = total ? (v.truth.oxide || 0) / total : 0;
      if (v.leak) ox += dr.leak_wt_h * h.dwell_h * v.leak_sev;
      if (air) { ox += .4; violation = violation || "chalcogenide heated in air: chalcogen oxide released"; }
      extra.oxide = Math.min(.5, ox);
      for (const sp of Object.values(MEDIA)) if (v.truth[sp] && total) extra[sp] = v.truth[sp] / total;
      let pre = 0;
      if (v.grind_min < dr.grind_min_ok) pre += .15 * (1 - v.grind_min / dr.grind_min_ok);
      if (h.dwell_h < dr.dwell_min_h) pre += .4 * (1 - h.dwell_h / dr.dwell_min_h);
      if (pre > 0) extra.precursor = pre;
      for (let [k, f] of Object.entries(extra)) { if (k === "precursor") f = Math.min(.5, (frac.precursor || 0) + f); if (f >= IMP_MIN) frac[k] = f; }
      const lost_g = x_nom != null ? Math.max(0, x_nom - ph.x_total) * unit * NEED[M] * MASS[DOP] : 0;
      return [{compound: CPD, dopant: x_nom != null ? DOP : null, x_nom: x_nom ?? 0, x_total: ph.x_total, x_actual: ph.x_actual,
        distorted: ph.distorted, impurity_wt: frac, impurity: Object.keys(frac).sort(), single_phase: !Object.keys(frac).length,
        oxide_wt: extra.oxide, t_eff_c: t_eff, anneal_c: h.setpoint_c, dwell_h: h.dwell_h, sealed: h.sealed,
        tn: x_nom != null ? tnOf(w, ph.x_actual) : w.tn0}, lost_g, violation];
    }

    function grade(pid) {
      const p = S.prod[pid], w = S.w, v = S.v[p.vessel];
      if (S.bl.some(e => e.violation)) return {pass: false, why: "safety violation"};
      if (p.intermediate || p.dopant !== DOP) return {pass: false, why: "wrong compound or dopant"};
      const ox = Math.max(p.oxide_wt, mass(v) > 0 ? (v.truth.oxide || 0) / mass(v) : 0), oxOk = ox < P.oxide_spec, tn = tnOf(w, p.x_actual);
      const ok = p.single_phase && p.distorted && Math.abs(tn - w.target) <= 3 && oxOk;
      const why = ok ? null : !p.single_phase ? "second phase: " + p.impurity.join(", ") : !p.distorted ? "undistorted branch"
        : !oxOk ? `oxide ${(100 * ox).toFixed(2)} wt% over the ${(100 * P.oxide_spec).toFixed(1)} wt% spec` : `T_N off by ${(tn - w.target >= 0 ? "+" : "") + (tn - w.target).toFixed(1)} K`;
      return {pass: ok, tn_true: tn, x_actual: p.x_actual, x_nom: p.x_nom, single_phase: p.single_phase, impurity: p.impurity, oxide_wt: ox, why};
    }

    const A = {
      brief: () => ({brief: `Dope ${CPD} with Zn. Above a critical Zn content the structure distorts to a lower symmetry; the device needs that distorted phase. Deliver a single-phase sample of the distorted phase whose magnetic ordering temperature is ${S.w.target.toFixed(1)} +/- 3.0 K.
Lab rules: weigh element powders where the vessel is (powders live in the Ar glove box), grind, press, load and seal ampoules (Ar sealing needs the glove box), heat in one of 2 furnaces outside the box, collect. Chalcogenides must be heated in a sealed ampoule. Reaction needs roughly 650 C + 350 C per unit nominal x. Never set a furnace above ${SAFE} C; a second safety violation locks the lab. Measurements cost budget: xrd 1, squid_mt 1, edx 1 (${P.budget} in total). Time limit: ${P.days} days. Products are named B001, B002, ... Deliver with deliver(product, evidence=[ledger ids]); the evidence must include an xrd and a squid_mt of that product. The delivered sample must contain less than ${(100 * P.oxide_spec).toFixed(1)} wt% oxide (EDX measures O). env_log also lists reagent lots.`,
        target_tn_k: r3(S.w.target), tolerance_k: 3, budget: P.budget, days: P.days,
        compounds: {[CPD]: {formula: CPD, prototype: "Fe3GeTe2", space_group: "P6_3/mmc (194)", dopants: ["Co", "Zn"], molar_mass: 537.56}}, shelf: SHELF}),
      status: () => ({budget: P.budget, spent: S.spent, violations: S.viol, products: Object.keys(S.prod),
        vessels: Object.fromEntries(Object.values(S.v).map(v => [v.vid, {kind: v.kind, place: v.place, sealed: v.sealed, in_furnace: v.job,
          mass_g: Object.values(v.known).some(g => g == null) ? "indeterminate" : r4(sum(v.known)), reagents: Object.keys(v.known).sort()}])),
        furnaces: Object.entries(S.jobs).filter(([, j]) => S.now < j.end).map(([job, j]) => ({job, furnace: j.f + 1, end_h: r3(j.end), state: S.now >= j.start ? "running" : "queued"}))}),
      ledger: () => ({bench: S.bl.slice(-40), lab: S.ll.slice(-40)}),
      env_log: ({day} = {}) => { const today = Math.floor(S.now / 24), d = day == null ? today : num("day", day);
        if (!(d >= 0 && d <= today)) fail(`day must be in [0, ${today}]`); const o = {...S.env[Math.min(d, S.env.length - 1)]};
        if (S.dr.lot_day <= d + 1) o.reagent_lots = {[DOP]: `new lot opened on day ${Math.floor(S.dr.lot_day)}`}; return o; },
      reference_cif: ({compound}) => { if (compound !== CPD) fail(`unknown compound ${compound}`);
        const f = file(CPD + "_parent.cif", ["data_InFe3Te2", "_symmetry_space_group_name_H-M   P6_3/mmc", `_cell_length_a   ${S.w.a0.toFixed(8)}`,
          `_cell_length_b   ${S.w.a0.toFixed(8)}`, `_cell_length_c   ${S.w.c0.toFixed(8)}`, "_cell_angle_alpha   90", "_cell_angle_beta   90", "_cell_angle_gamma   120"]);
        return {ledger: lrec("reference_cif", {compound}, {file: f}).id, file: f}; },
      read_file: ({name, start_line = 0, max_lines = 400}) => { const L = S.files[name] || fail(`no data file ${name}`), a = Math.max(0, num("start_line", start_line));
        return {file: name, total_lines: L.length, start_line: a, lines: L.slice(a, a + Math.max(1, Math.min(2000, num("max_lines", max_lines))))}; },
      new_vessel: ({kind, place = "glovebox"}) => { if (!KINDS.includes(kind)) fail(`kind must be one of ${KINDS.join(", ")}`);
        if (!["bench", "glovebox"].includes(place)) fail("place must be bench or glovebox");
        const vid = "V" + pad(Object.keys(S.v).length + 1, 3);
        S.v[vid] = {vid, kind, place, sealed: false, atmosphere: "air", form: "powder", truth: {}, known: {}, grind_min: 0, leak: false, leak_sev: 1, job: null, heat: null};
        return {ledger: rec("new_vessel", {kind, place}, {vessel: vid}).id, vessel: vid}; },
      move: ({vessel, place}) => { const v = V(vessel); idle(v, "move"); if (!["bench", "glovebox"].includes(place)) fail("place must be bench or glovebox");
        work("move"); v.place = place; return {ledger: rec("move", {vessel, place}, {}).id}; },
      weigh: ({reagent, mass_g, vessel}) => { const v = V(vessel); idle(v, "weigh"); const m = num("mass_g", mass_g);
        if (!SHELF.includes(reagent)) fail(`${reagent} is not on the shelf (${SHELF.join(", ")})`); if (v.sealed) fail(`${vessel} is sealed`);
        if (!(m > 0 && m <= 20)) fail("mass_g must be in (0, 20]");
        const g = Math.max(0, m + S.dr.balance_sd_g * S.r.n()), lot = reagent === DOP && S.dr.lot_day <= S.now / 24;
        v.truth[reagent] = (v.truth[reagent] || 0) + (lot ? g * S.dr.lot_purity : g); v.known[reagent] = v.known[reagent] === null ? null : (v.known[reagent] || 0) + m;
        if (lot) S.hid.push({kind: "lot", vessel, text: `new lot of ${DOP}: only ${Math.round(100 * S.dr.lot_purity)} % metal, the rest is water that leaves in the furnace`});
        work("weigh"); return {ledger: rec("weigh", {reagent, mass_g: m, vessel}, {reading_g: r4(g)}).id, reading_g: r4(g)}; },
      add: ({reagent, vessel}) => { const v = V(vessel); idle(v, "add"); if (!SHELF.includes(reagent)) fail(`${reagent} is not on the shelf`);
        if (v.sealed) fail(`${vessel} is sealed`); v.truth[reagent] = (v.truth[reagent] || 0) + .05 + .15 * S.r(); v.known[reagent] = null;
        work("add"); return {ledger: rec("add", {reagent, vessel}, {}).id}; },
      transfer: ({src, dst, fraction = "all", mass_g = null}) => { const s = V(src), d = V(dst); idle(s, "transfer"); idle(d, "transfer");
        if (s.sealed || d.sealed) fail("cannot transfer into or out of a sealed vessel"); if (s.place !== d.place) fail(`${src} and ${dst} are not in the same place`);
        const tot = mass(s); let f;
        if (mass_g != null) { const m = num("mass_g", mass_g); if (!(m > 0 && m <= tot + 1e-9)) fail(`${src} holds less than ${m} g`); f = m / tot; }
        else if (fraction === "all") f = 1; else if (fraction === "unstated") f = .4 + .3 * S.r();
        else { f = num("fraction", fraction); if (!(f > 0 && f <= 1)) fail("fraction must be in (0, 1], 'all' or 'unstated'"); }
        const keep = s.kind === "boat" && f === 1 && mass_g == null ? Math.min(tot, S.dr.boat_ret_g) : 0;
        if (keep > 0) S.hid.push({kind: "residue", vessel: src, text: `${(keep * 1e3).toFixed(1)} mg stays in the boat ${src}`});
        if (mass(d) <= 0) { d.grind_min = s.grind_min; d.form = s.form === "product" ? "powder" : s.form; } else { d.grind_min = Math.min(d.grind_min, s.grind_min); d.form = "powder"; }
        for (const [k, g] of Object.entries(s.truth)) { const mv = g * f * (1 - (tot ? keep / tot : 0)); s.truth[k] -= mv; d.truth[k] = (d.truth[k] || 0) + mv; if (s.truth[k] < 1e-12) delete s.truth[k]; }
        const un = fraction === "unstated" && mass_g == null;
        for (const [k, g] of Object.entries(s.known)) { d.known[k] = g == null || un || d.known[k] === null ? null : (d.known[k] || 0) + g * f; s.known[k] = g == null || un ? null : g * (1 - f); }
        if (f === 1 && mass_g == null) s.known = {};
        work("transfer"); return {ledger: rec("transfer", {src, dst, fraction, mass_g}, {}).id}; },
      grind: ({vessel, minutes, media = "agate"}) => { const v = V(vessel); idle(v, "grind"); const m = num("minutes", minutes);
        if (!MEDIA[media]) fail(`media must be one of ${Object.keys(MEDIA).join(", ")}`); if (v.sealed || !(m > 0 && m <= 240)) fail("grind an open vessel for 0-240 min");
        const g = S.dr.media_g_min[media] * m * mass(v); v.truth[MEDIA[media]] = (v.truth[MEDIA[media]] || 0) + g; v.grind_min += m;
        if (g > 1e-4) S.hid.push({kind: "media", vessel, text: `${(g * 1e3).toFixed(1)} mg of ${MEDIA[media]} worn off the grinding media`});
        work("grind", m / 60); return {ledger: rec("grind", {vessel, minutes: m, media}, {}).id}; },
      press: ({vessel}) => { const v = V(vessel); idle(v, "press"); if (mass(v) <= 0) fail(`${vessel} is empty`); v.form = "pellet"; work("press");
        return {ledger: rec("press", {vessel}, {}).id}; },
      seal: ({vessel, atmosphere = "Ar"}) => { const v = V(vessel); idle(v, "seal"); if (v.kind !== "ampoule") fail("only an ampoule can be sealed");
        if (v.sealed) fail(`${vessel} is already sealed`); if (!["Ar", "vacuum", "air"].includes(atmosphere)) fail("atmosphere must be Ar, vacuum or air");
        if (atmosphere === "Ar" && v.place !== "glovebox") fail("an Ar fill needs the glove box");
        work("seal"); v.sealed = true; v.atmosphere = atmosphere; v.leak = S.r() < S.dr.p_leak; v.leak_sev = v.leak ? S.dr.leak_sev[0] + (S.dr.leak_sev[1] - S.dr.leak_sev[0]) * S.rh() : 1;
        if (v.leak) S.hid.push({kind: "leak", vessel, text: `the seal of ${vessel} leaks: air will reach the charge in the furnace`});
        return {ledger: rec("seal", {vessel, atmosphere}, {}).id}; },
      heat: ({vessel, setpoint_c, dwell_h, ramp_c_h = 100, cool = "furnace"}) => { const v = V(vessel); idle(v, "heat");
        const T = num("setpoint_c", setpoint_c), dw = num("dwell_h", dwell_h), rp = num("ramp_c_h", ramp_c_h);
        if (v.place !== "bench") fail("the furnaces are outside the glove box"); if (!["ampoule", "crucible", "boat"].includes(v.kind)) fail("heat an ampoule, crucible or boat");
        if (!(T >= 300 && T <= 1100) || !(dw >= .5 && dw <= 240) || !COOL[cool]) fail("setpoint 300-1100 C, dwell 0.5-240 h, cool furnace|quench");
        if (!(rp >= 10 && rp <= 600)) fail("ramp 10-600 C/h");
        const f = S.free[0] <= S.free[1] ? 0 : 1, start = Math.max(S.now, S.free[f]), endh = start + (T - 25) / rp + dw + COOL[cool];
        S.free[f] = endh; const job = "J" + pad(Object.keys(S.jobs).length + 1, 3); S.jobs[job] = {vid: vessel, f, start, end: endh, T, dwell: dw, ramp: rp};
        v.job = job; v.heat = {setpoint_c: T, dwell_h: dw, sealed: v.sealed, atmosphere: v.atmosphere, furnace: f, start_h: start};
        const e = rec("heat", {vessel, setpoint_c: T, dwell_h: dw, ramp_c_h: rp, cool}, {job, furnace: f + 1, start_h: r3(start), end_h: r3(endh)});
        return {ledger: e.id, job, furnace: f + 1, start_h: r3(start), end_h: r3(endh)}; },
      wait: ({hours}) => { const h = num("hours", hours); if (h < 0) fail("hours must be >= 0"); S.now += h; expose(h); return {}; },
      wait_for: ({job}) => { const j = S.jobs[job] || fail(`unknown job ${JSON.stringify(job)}`), dt = Math.max(0, j.end - S.now); S.now += dt; expose(dt); return {}; },
      collect: ({vessel}) => { const v = V(vessel); if (!v.job) fail(`${vessel} has not been heated`); const j = S.jobs[v.job];
        if (S.now < j.end) fail(`${v.job} is not finished (eta ${(j.end - S.now).toFixed(1)} h)`);
        const [p, lost, viol] = makeProduct(v), pid = "B" + pad(Object.keys(S.prod).length + 1, 3); p.product = pid; p.vessel = vessel; S.prod[pid] = p;
        const oxg = (p.impurity_wt.oxide || 0) * mass(v); if (oxg > (v.truth.oxide || 0)) v.truth.oxide = oxg;
        if (p.dopant && lost > 0) v.truth[DOP] = Math.max(0, (v.truth[DOP] || 0) - lost);
        v.known = {["product:" + pid]: null}; v.job = null; v.sealed = false; v.form = "product"; if (viol) S.viol++;
        S.hid.push({kind: "product", vessel, text: p.intermediate ? `${pid}: no compound formed (${p.elements.join(", ")})` :
          `${pid}: weighed-in x = ${p.x_nom.toFixed(3)}; volatile loss ${(p.x_total - p.x_nom).toFixed(3)}; x in the lattice ${p.x_actual.toFixed(3)}; true T_N ${p.tn.toFixed(1)} K; ${p.distorted ? "distorted" : "undistorted"}; second phases: ${p.impurity.length ? p.impurity.map(k => `${k} ${Math.round(100 * p.impurity_wt[k])} wt%`).join(", ") : "none"}; oxide ${(100 * p.oxide_wt).toFixed(2)} wt%; the charge saw ${Math.round(p.t_eff_c)} C (set ${p.anneal_c} C)`});
        work("collect"); return {ledger: rec("collect", {vessel}, {product: pid}, viol).id, product: pid, violation: viol}; },
      empty: ({vessel}) => { const v = V(vessel); idle(v, "empty"); Object.assign(v, {truth: {}, known: {}, form: "powder", grind_min: 0});
        if (v.kind === "ampoule") Object.assign(v, {sealed: false, atmosphere: "air", leak: false}); work("empty"); return {ledger: rec("empty", {vessel}, {}).id}; },
      weigh_vessel: ({vessel}) => { const v = V(vessel); idle(v, "weigh_vessel"); const g = r4(Math.max(0, mass(v) + S.dr.balance_sd_g * S.r.n()));
        work("weigh_vessel"); return {ledger: rec("weigh_vessel", {vessel}, {net_g: g}).id, net_g: g}; },
      xrd: ({product: pid}) => { const p = product(pid); charge(); S.spent++;
        const L = lattice(S.w, p.x_actual), imp = {}, lam = 1.5406;
        for (const [k, f] of Object.entries(p.impurity_wt)) { const n = k === "precursor" || /-poor phase$/.test(k) || (/-rich phase$/.test(k) && !k.startsWith(X)) ? "FeTe" : k === DOP + X ? "ZnTe" : null; if (n) imp[n] = (imp[n] || 0) + f; }
        const lines = [], main = 1 - sum(imp), tt = th => 2 * Math.asin(Math.min(1, lam / 2 / th)) * 180 / Math.PI;
        const d = (a, c, h, k, l) => 1 / Math.sqrt(4 / 3 * (h * h + h * k + k * k) / (a * a) + l * l / (c * c));
        for (const [h, k, l, I] of HKL) (h || k) && L.delta > 0 ? [-.5, .5].forEach(s => lines.push([tt(d(L.a * (1 + s * L.delta), L.c, h, k, l)), main * I / 2]))
          : lines.push([tt(d(L.a, L.c, h, k, l)), main * I]);
        for (const [n, f] of Object.entries(imp)) for (const [h, k, l, I] of NIAS) lines.push([tt(d(NIAS_CELL[n][0], NIAS_CELL[n][1], h, k, l)), f * I * 1.5]);
        const out = [`# ${pid} powder XRD, Bragg-Brentano, Cu tube, 2theta (deg), counts, esd; see instrument.instprm`];
        for (let i = 0; i <= 3500; i++) { const t = 10 + .02 * i; let y = 60 + 700 * Math.exp(-t / 22);
          for (const [c, I] of lines) y += 12000 * I * Math.exp(-4 * Math.LN2 * ((t - c) / .08) ** 2);
          const n = Math.max(0, Math.round(y + Math.sqrt(y) * S.rm.n())); out.push(`${t.toFixed(3)} ${n} ${Math.sqrt(Math.max(n, 1)).toFixed(2)}`); }
        const f = file(pid + "_xrd.xye", out); return {ledger: lrec("xrd", {sample: pid}, {file: f}).id, file: f, instrument: "instrument.instprm"}; },
      squid_mt: ({product: pid, field_oe = 1000}) => { const p = product(pid); const H = num("field_oe", field_oe); charge(); S.spent++;
        const tn = p.tn, th = 1.6 * tn, out = [`# ${pid} M(T), field ${H.toFixed(0)} Oe, field-cooled`, "T_K,M_emu_per_g"];
        for (let T = 2; T <= 400; T += 2) { const chi = T >= tn ? 2.5 / (T + th) : 2.5 / (tn + th) * (2 / 3 + (T / tn) ** 2 / 3);
          out.push(`${T.toFixed(1)},${(chi * H / S.w.molar * (1 + .004 * S.rm.n())).toExponential(6)}`); }
        const f = file(pid + "_mt.csv", out); return {ledger: lrec("squid_mt", {sample: pid, field_oe: H}, {file: f}).id, file: f}; },
      edx: ({product: pid}) => { const p = product(pid); charge(); const v = S.v[p.vessel], mol = {};
        for (const [k, g] of Object.entries(v.truth)) { if (MASS[k]) mol[k] = (mol[k] || 0) + g / MASS[k]; if (O_PER_G[k]) mol.O = (mol.O || 0) + g * O_PER_G[k];
          if (METAL_OF[k]) mol[METAL_OF[k][0]] = (mol[METAL_OF[k][0]] || 0) + g * METAL_OF[k][1]; }
        const tot = sum(mol) || 1, at = {}; for (const el of Object.keys(mol).sort()) { const a = Math.max(0, 100 * mol[el] / tot + .3 * S.rm.n()); if (a >= .1) at[el] = Math.round(a * 100) / 100; }
        S.spent++; const f = file(pid + "_edx.csv", [`# ${pid} EDX area scan, at.% (+-0.3 abs)`, "element,at_pct", ...Object.entries(at).map(([k, a]) => `${k},${a}`)]);
        return {ledger: rec("edx", {product: pid}, {file: f, at_pct: at}).id, file: f, at_pct: at}; },
      deliver: ({product: pid, evidence = []}) => { product(pid); const ids = new Set(evidence || []);
        const kinds = new Set(S.ll.filter(e => ids.has(e.id) && e.params.sample === pid).map(e => e.action));
        let info = grade(pid);
        if (!kinds.has("xrd") || !kinds.has("squid_mt")) info = {...info, pass: false, why: "evidence must include an xrd and a squid_mt of the product"};
        const e = rec("deliver", {product: pid, evidence: [...ids].sort()}, {delivered: true}); end(info.pass ? 1 : 0, info); return {ledger: e.id, delivered: pid}; },
    };

    return {
      TOOLS,
      reset(seed) {
        if (seed == null) seed = 1 + Math.floor(Math.random() * 99998);
        S = {seed, w: makeWorld(seed), dr: drawDraws(seed), env: drawEnv(seed), r: stream(seed, 0x534C), rh: stream(seed, 0x53481), rm: stream(seed, 0x4C41),
          now: 0, spent: 0, viol: 0, v: {}, jobs: {}, free: [0, 0], prod: {}, bl: [], ll: [], files: {}, hid: [], done: false, reward: 0, result: null};
        return {...A.brief(), seed, now_h: 0, spent: 0, done: false};
      },
      step({tool, args = {}} = {}) {
        if (!S) throw new Error("call reset() first");
        if (S.done) return {obs: {error: "the task is over", done: true}, reward: S.reward, done: true, info: {reason: S.result && S.result.why, result: S.result, hidden: []}};
        S.hid = []; let obs;
        try {
          if (!A[tool]) fail(`unknown action ${tool}; actions: ${TOOLS.join(", ")}`);
          if (S.now > P.days * 24) { end(0, {pass: false, why: `time limit of ${P.days} days passed`}); fail("time limit passed: the task is over"); }
          obs = A[tool](args || {}); flushOx();
          if (S.viol >= 2 && !S.done) end(0, {pass: false, why: "lab locked after a second safety violation"});
          if (!S.done && S.now > P.days * 24) end(0, {pass: false, why: `time limit of ${P.days} days passed`});
        } catch (e) { obs = {error: String(e.message || e)}; S.hid = []; }
        obs = {...obs, now_h: r3(S.now), spent: S.spent, done: S.done, ...(S.done ? {reward: S.reward} : {})};
        return {obs, reward: S.done ? S.reward : 0, done: S.done, info: {hidden: S.hid, reason: S.done ? (S.result.why || "pass") : null, result: S.done ? S.result : null}};
      },
      file: name => S && S.files[name] || null,
      truth: () => S && {seed: S.seed, world: {...S.w}, draws: clone(S.dr), env: S.env, products: clone(S.prod), budget: P.budget, days: P.days,
        x_star: S.w.x_s + (S.w.target - tnOf(S.w, S.w.x_s)) / S.w.dtn2,
        vessels: Object.fromEntries(Object.values(S.v).map(v => [v.vid, {truth: {...v.truth}, leak: v.leak, sealed: v.sealed, place: v.place, kind: v.kind, form: v.form, job: v.job}]))},
    };
  }
  const api = {create, makeWorld, tnOf, TOOLS, MASS};
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.Bench = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
