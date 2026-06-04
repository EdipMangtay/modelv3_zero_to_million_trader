import { useState, useEffect } from "react";
import {
  ComposedChart, Area, Line, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, ReferenceLine, LineChart, BarChart, Bar, Cell,
} from "recharts";

/* --------------------------------- math ---------------------------------- */
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function gauss(rng) {
  let u = 0, v = 0; while (u === 0) u = rng(); while (v === 0) v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}
function pct(arr, q) {
  const a = Float64Array.from(arr).sort();
  const i = (a.length - 1) * q, lo = Math.floor(i), hi = Math.ceil(i);
  return a[lo] + (a[hi] - a[lo]) * (i - lo);
}

/* ----------------------- strongest Monte Carlo --------------------------- */
function runMC(p) {
  const N = 3000, MONTHS = 480, EVERY = 6, firmDD = 0.10, INFL = 2;
  const base = p.R * (p.riskR / 100), mRet = Math.pow(1 + p.apr / 100, 1 / 12) - 1, sSig = 0.16 / Math.sqrt(12);
  const buf = 6 * p.expense, chFee = p.chMult * p.funded0;
  const pBreakM = p.pBreak, pDeathM = 1 - Math.pow(1 - p.pDeathA, 1 / 12), pShutM = 1 - Math.pow(1 - p.pShutA, 1 / 12), pB = p.pBreach;
  const rng = mulberry32(20260604);
  const sIdx = []; for (let m = 0; m <= MONTHS; m += EVERY) sIdx.push(m);
  const cols = sIdx.map(() => new Float64Array(N));
  const reached = new Float64Array(N).fill(Infinity);
  const fstat = new Uint8Array(N);

  for (let i = 0; i < N; i++) {
    let spot = p.spot0, cash = 0, funded = p.funded0, cumP = 0, em = 1, emCap = 1, tilt = false, stt = 0, chM = 0, si = 0;
    if (sIdx[0] === 0) { cols[0][i] = spot; si = 1; }
    for (let m = 1; m <= MONTHS; m++) {
      if (rng() < pBreakM) em *= (0.45 + 0.35 * rng());          // recoverable regime break
      if (rng() < pDeathM) emCap *= (0.40 + 0.30 * rng());       // rare permanent erosion
      em += 0.06 * (emCap - em); if (em < 0) em = 0;             // mean-reversion / adaptation
      const mean = base * em;
      const exp_m = p.expense * Math.pow(1 + INFL / 100, (m - 1) / 12);
      let income = 0;
      if (stt === 0) {                                           // FUNDED
        const sig = p.sigma * (tilt ? 1.6 : 1);
        const jump = rng() < 0.10 ? 3 : 1;
        let r = mean + sig * jump * gauss(rng);
        if (jump > 1 && r > 0) r *= 0.6;                         // negative skew
        const breach = (rng() < pB * (tilt ? 1.8 : 1)) || (r < -firmDD);
        if (breach) { stt = 1; funded = 0; cumP = 0; chM = 0; cash -= chFee; tilt = false; }
        else {
          const profit = funded * r;
          if (profit > 0) { let pay = profit * (p.split / 100); if (rng() < p.clip) pay = 0; income = pay; }
          cumP += Math.max(profit, 0);
          if (p.scaling) funded = Math.min(p.funded0 * (1 + 0.5 * Math.floor(cumP / p.funded0)), p.funded0 * p.cap);
          tilt = (r < 0) && (rng() < 0.60);
          if (rng() < pShutM) { stt = 1; funded = 0; cumP = 0; chM = 0; cash -= chFee; }
        }
      } else if (stt === 1) {                                    // IN CHALLENGE
        chM++;
        const pPass = Math.max(0, Math.min(0.9, 0.40 * em * Math.min(1.5, 0.06 / p.sigma)));
        if (rng() < pPass) { stt = 0; funded = p.funded0; cumP = 0; tilt = false; }
        else if (rng() < 0.05) cash -= chFee;
        if (chM > 24) stt = 2;                                   // give up trading
      }
      if (stt !== 2) {
        cash -= exp_m;
        if (cash < 0) { const t = Math.min(-cash, Math.max(spot, 0)); spot -= t; cash += t; }
        if (spot < 500 && cash < 0) { stt = 2; cash = 0; }
      }
      if (income > 0) { cash += income; if (cash > buf) { const s = cash - buf, inv = s * (p.reinvest / 100); spot += inv; cash -= inv; } }
      const js = rng() < 0.08 ? 3 : 1;
      let gm = mRet + sSig * js * gauss(rng);
      if (rng() < 0.004) gm = -0.30;                             // rare market crash
      if (spot > 0) spot *= (1 + gm);
      if (spot >= p.target && reached[i] === Infinity) reached[i] = m;
      if (si < sIdx.length && sIdx[si] === m) { cols[si][i] = spot; si++; }
    }
    fstat[i] = stt;
  }

  const CAP = p.target * 1.5;
  const data = sIdx.map((m, k) => {
    const c = cols[k];
    const p10 = Math.min(pct(c, .10), CAP), p50 = Math.min(pct(c, .50), CAP), p90 = Math.min(pct(c, .90), CAP);
    let cnt = 0; for (let i = 0; i < N; i++) if (reached[i] <= m) cnt++;
    return { yr: +(m / 12).toFixed(2), p10, p50, p90, base: p10, range: Math.max(p90 - p10, 0), prob: +(100 * cnt / N).toFixed(1) };
  });
  const rt = []; for (let i = 0; i < N; i++) if (reached[i] < Infinity) rt.push(reached[i]); rt.sort((a, b) => a - b);
  const frac = rt.length / N;
  const timeP = (q) => (q * N >= rt.length ? null : rt[Math.floor(q * N)]);
  let w10 = 0, w20 = 0, quit = 0;
  for (let i = 0; i < N; i++) { if (reached[i] <= 120) w10++; if (reached[i] <= 240) w20++; if (fstat[i] === 2) quit++; }
  const W = 2, MAXY = 30, bins = []; for (let b = 0; b < MAXY / W; b++) bins.push({ label: `${b * W}`, c: 0 });
  let never = 0, over = 0;
  for (let i = 0; i < N; i++) { if (reached[i] === Infinity) { never++; continue; } const y = reached[i] / 12; if (y >= MAXY) over++; else bins[Math.floor(y / W)].c++; }
  bins.push({ label: "30+/✕", c: never + over });
  return {
    data, bins, frac, w10: w10 / N, w20: w20 / N, quit: quit / N,
    optimistic: timeP(.10), realistic: timeP(.50), pessimistic: timeP(.90),
    payoutMean: p.funded0 * base * (p.split / 100),
    toSpotMean: p.funded0 * base * (p.split / 100) * (p.reinvest / 100), yMax: CAP,
  };
}

/* ------------------------------ formatting ------------------------------- */
const usd = (n) => "$" + Math.round(n).toLocaleString("en-US");
const usdK = (n) => n == null ? "—" : n >= 1e6 ? "$" + (n / 1e6).toFixed(2) + "M" : "$" + Math.round(n / 1e3) + "k";
const tryF = (n) => "₺" + Math.round(n).toLocaleString("tr-TR");
const dur = (m) => m == null ? "≥40y ✕" : `${Math.floor(m / 12)}y ${m % 12}a`;

const VOL = { 0: { sigma: .04, pBreach: .012, n: "Temkinli" }, 1: { sigma: .06, pBreach: .020, n: "Dengeli" }, 2: { sigma: .09, pBreach: .035, n: "Agresif" } };
const EDGE = { 0: { pBreak: .020, pDeathA: .10, n: "Düşük" }, 1: { pBreak: .012, pDeathA: .06, n: "Orta" }, 2: { pBreak: .006, pDeathA: .03, n: "Yüksek" } };
const PROP = { 0: { pShutA: .05, clip: 0, chMult: .006, n: "Düşük" }, 1: { pShutA: .08, clip: .02, chMult: .008, n: "Orta" }, 2: { pShutA: .15, clip: .05, chMult: .010, n: "Yüksek" } };

const CSS = `
@import url('https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,500;9..144,600&family=Manrope:wght@400;500;600;700&family=JetBrains+Mono:wght@500;700&display=swap');
*{box-sizing:border-box}
.mv{--bg:#080b09;--panel:#0f1411;--panel2:#131a16;--line:#1f2c24;--line2:#2a3a30;--txt:#e8efe9;--mut:#7d8c82;
--grn:#35d07f;--grnd:#1c6f49;--gold:#d8b24a;--red:#ff6f6f;--cyan:#4ad3e0;
background:var(--bg);color:var(--txt);font-family:'Manrope',sans-serif;border-radius:18px;overflow:hidden;border:1px solid var(--line);box-shadow:0 30px 80px -30px rgba(0,0,0,.85)}
.mv .num{font-family:'JetBrains Mono',monospace;font-variant-numeric:tabular-nums}.mv .serif{font-family:'Fraunces',serif;letter-spacing:-.01em}
.mv-head{padding:20px 26px;border-bottom:1px solid var(--line);background:linear-gradient(180deg,#0d1310,transparent)}
.mv-title{font-size:12px;letter-spacing:.2em;text-transform:uppercase;color:var(--mut);margin:0 0 6px}
.mv-h1{font-size:23px;font-weight:600;margin:0}.mv-h1 .a{color:var(--grn)}
.mv-grid{display:grid;grid-template-columns:312px 1fr;gap:0}@media(max-width:880px){.mv-grid{grid-template-columns:1fr}}
.mv-ctrl{padding:18px 20px;border-right:1px solid var(--line);display:flex;flex-direction:column;gap:14px}
@media(max-width:880px){.mv-ctrl{border-right:none;border-bottom:1px solid var(--line)}}
.start{background:linear-gradient(135deg,#10241a,#0c130f);border:1px solid var(--grnd);border-radius:12px;padding:12px 14px}
.start .k{font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:var(--grn);margin-bottom:7px;font-weight:700}
.numbox{display:flex;align-items:center;gap:8px;background:#0a0f0c;border:1px solid var(--line2);border-radius:9px;padding:8px 12px}
.numbox span{font-size:13px;color:var(--mut)}
.numbox input{flex:1;background:transparent;border:none;outline:none;color:var(--txt);font-family:'JetBrains Mono',monospace;font-size:15px;font-weight:700;text-align:right;width:100%}
.fld label{display:flex;justify-content:space-between;font-size:12.5px;font-weight:600;margin-bottom:6px;color:#c4cfc8}
.fld label .v{font-family:'JetBrains Mono',monospace;font-size:13px;color:var(--grn);font-weight:700}
.fld input[type=range]{width:100%;height:4px;border-radius:4px;-webkit-appearance:none;background:linear-gradient(90deg,var(--grnd),var(--grn));outline:none;cursor:pointer}
.fld input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;width:16px;height:16px;border-radius:50%;background:#eafff2;border:3px solid var(--grn);box-shadow:0 0 10px rgba(53,208,127,.5);cursor:pointer}
.fld .hint{font-size:10.5px;color:var(--mut);margin-top:5px;font-family:'JetBrains Mono',monospace}
.lab2{font-size:12.5px;font-weight:600;color:#c4cfc8;margin-bottom:6px;display:flex;justify-content:space-between}
.lab2 .v{font-family:'JetBrains Mono',monospace;color:var(--grn);font-weight:700}
.seg{display:flex;gap:6px}
.seg button{flex:1;background:var(--panel2);border:1px solid var(--line2);color:var(--mut);font:600 11.5px Manrope;padding:7px 4px;border-radius:8px;cursor:pointer;transition:.15s}
.seg button.on{background:var(--grnd);border-color:var(--grn);color:#eafff2}
.tog{display:flex;align-items:center;justify-content:space-between;background:var(--panel2);border:1px solid var(--line2);border-radius:9px;padding:9px 12px}
.tog .sw{width:40px;height:22px;border-radius:11px;background:#26332b;position:relative;cursor:pointer;transition:.2s;flex-shrink:0}
.tog .sw.on{background:var(--grn)}.tog .sw::after{content:'';position:absolute;width:16px;height:16px;border-radius:50%;background:#fff;top:3px;left:3px;transition:.2s}.tog .sw.on::after{left:21px}
.calc{margin-top:4px;background:var(--grn);color:#062013;border:none;border-radius:11px;padding:13px;font:700 14px Manrope;letter-spacing:.03em;cursor:pointer;transition:.15s;box-shadow:0 8px 24px -8px rgba(53,208,127,.6)}
.calc:hover{filter:brightness(1.08)}.calc.stale{background:var(--gold);color:#1c1404}
.mv-main{padding:20px 22px;display:flex;flex-direction:column;gap:15px}
.scn{display:grid;grid-template-columns:repeat(3,1fr);gap:11px}@media(max-width:560px){.scn{grid-template-columns:1fr}}
.sc{border-radius:13px;padding:14px 15px;border:1px solid var(--line2);background:var(--panel)}
.sc.bad{border-color:#5a2a2a}.sc.mid{border-color:var(--grnd)}.sc.good{border-color:#235e66}
.sc .t{font-size:11px;letter-spacing:.08em;text-transform:uppercase;margin-bottom:8px;font-weight:700}
.sc.bad .t{color:var(--red)}.sc.mid .t{color:var(--grn)}.sc.good .t{color:var(--cyan)}
.sc .big{font-family:'JetBrains Mono',monospace;font-size:22px;font-weight:700;line-height:1}.sc .sub{font-size:11px;color:var(--mut);margin-top:5px}
.chips{display:grid;grid-template-columns:repeat(4,1fr);gap:9px}@media(max-width:560px){.chips{grid-template-columns:repeat(2,1fr)}}
.chip{background:var(--panel);border:1px solid var(--line);border-radius:11px;padding:10px 12px}
.chip .k{font-size:10px;letter-spacing:.06em;text-transform:uppercase;color:var(--mut);margin-bottom:4px}
.chip .v{font-family:'JetBrains Mono',monospace;font-size:17px;font-weight:700;color:var(--grn)}
.chip.warn .v{color:var(--red)}
.cw{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:14px 8px 6px 0}
.cw .ct{font-size:11px;letter-spacing:.1em;text-transform:uppercase;color:var(--mut);margin:0 0 4px 18px;padding-top:4px}
.two{display:grid;grid-template-columns:1fr 1fr;gap:14px}@media(max-width:680px){.two{grid-template-columns:1fr}}
.flow{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:13px 16px}
.flow .ft{font-size:11px;letter-spacing:.1em;text-transform:uppercase;color:var(--mut);margin-bottom:10px}
.fr{display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--line);font-size:13px}.fr:last-child{border:none}
.fr .lab{color:#bcc7c0}.fr .amt{font-family:'JetBrains Mono',monospace;font-weight:700}.fr .amt .ty{color:var(--mut);font-weight:500;font-size:11px;margin-left:7px}
.note{font-size:12px;line-height:1.55;color:var(--mut);background:#0d120f;border:1px solid var(--line);border-left:3px solid var(--gold);border-radius:8px;padding:12px 14px}.note b{color:#cdd8d0}
@keyframes fin{from{opacity:0;transform:translateY(8px)}to{opacity:1}}
.mv-main>*{animation:fin .45s both}.mv-main>*:nth-child(2){animation-delay:.05s}.mv-main>*:nth-child(3){animation-delay:.09s}.mv-main>*:nth-child(4){animation-delay:.13s}
`;

function Slider({ label, value, set, min, max, step, fmt, hint }) {
  return (<div className="fld"><label>{label}<span className="v">{fmt ? fmt(value) : value}</span></label>
    <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => set(parseFloat(e.target.value))} />
    {hint && <div className="hint">{hint}</div>}</div>);
}
function Seg({ label, val, set, map, sub }) {
  return (<div><div className="lab2">{label}<span className="v">{map[val].n}</span></div>
    <div className="seg">{[0, 1, 2].map((i) => <button key={i} className={val === i ? "on" : ""} onClick={() => set(i)}>{map[i].n}</button>)}</div>
    {sub && <div className="hint" style={{ marginTop: 6 }}>{sub}</div>}</div>);
}

export default function MilyonModelV3() {
  const [spot0, setSpot0] = useState(8000);
  const [target, setTarget] = useState(1000000);
  const [funded0, setFunded0] = useState(100000);
  const [R, setR] = useState(8);
  const [riskR, setRiskR] = useState(0.5);
  const [split, setSplit] = useState(85);
  const [reinvest, setReinvest] = useState(100);
  const [apr, setApr] = useState(10);
  const [expense, setExpense] = useState(1500);
  const [scaling, setScaling] = useState(true);
  const [cap, setCap] = useState(4);
  const [vol, setVol] = useState(1);
  const [edge, setEdge] = useState(1);
  const [prop, setProp] = useState(1);
  const [rate, setRate] = useState(46);
  const [res, setRes] = useState(null);
  const [stale, setStale] = useState(false);

  const compute = () => {
    setRes(runMC({
      spot0, target, funded0, R, riskR, split, reinvest, apr, expense, scaling, cap,
      sigma: VOL[vol].sigma, pBreach: VOL[vol].pBreach,
      pBreak: EDGE[edge].pBreak, pDeathA: EDGE[edge].pDeathA,
      pShutA: PROP[prop].pShutA, clip: PROP[prop].clip, chMult: PROP[prop].chMult,
    }));
    setStale(false);
  };
  useEffect(() => { compute(); /* eslint-disable-next-line */ }, []);
  useEffect(() => { setStale(true); }, [spot0, target, funded0, R, riskR, split, reinvest, apr, expense, scaling, cap, vol, edge, prop]);

  const gross = R * (riskR / 100);

  return (
    <div className="mv">
      <style>{CSS}</style>
      <div className="mv-head">
        <p className="mv-title">Funded → Spot · Güçlü Gerçekçi Model</p>
        <h1 className="mv-h1 serif">Mevcut <span className="a">{usdK(spot0)}</span> → <span className="a">{usdK(target)}</span> · edge aşınması + breach + fat-tail</h1>
      </div>

      <div className="mv-grid">
        <div className="mv-ctrl">
          <div className="start">
            <div className="k">◈ Mevcut tutarın (start)</div>
            <div className="numbox"><span>$</span><input type="number" value={spot0} onChange={(e) => setSpot0(Math.max(0, +e.target.value || 0))} /></div>
            <div className="hint" style={{ marginTop: 6 }}>{tryF(spot0 * rate)}</div>
          </div>
          <div className="fld"><label>Hedef<span className="v">{usdK(target)}</span></label>
            <div className="numbox"><span>$</span><input type="number" value={target} onChange={(e) => setTarget(Math.max(10000, +e.target.value || 0))} /></div></div>

          <Slider label="Funded hesap büyüklüğü" value={funded0} set={setFunded0} min={5000} max={500000} step={5000} fmt={usdK} />
          <Slider label="Aylık net R" value={R} set={setR} min={0} max={40} step={1} fmt={(v) => v + "R"} hint={`${R}R × %${riskR} = %${(gross * 100).toFixed(gross * 100 % 1 ? 1 : 0)}/ay ort.`} />
          <Slider label="İşlem başına risk (funded %)" value={riskR} set={setRiskR} min={0.1} max={2} step={0.1} fmt={(v) => "%" + v.toFixed(1)} />
          <Slider label="Spot yıllık getiri" value={apr} set={setApr} min={0} max={30} step={1} fmt={(v) => "%" + v} />
          <Slider label="Profit split" value={split} set={setSplit} min={50} max={100} step={1} fmt={(v) => "%" + v} />
          <Slider label="Fazlanın spota aktarımı" value={reinvest} set={setReinvest} min={0} max={100} step={5} fmt={(v) => "%" + v} hint="gider+6ay tampon sonrası kalan" />

          <div className="fld"><label>Aylık gider (orta-ileri)<span className="v">{usd(expense)}</span></label>
            <div className="numbox"><span>$</span><input type="number" value={expense} onChange={(e) => setExpense(Math.max(0, +e.target.value || 0))} /></div>
            <div className="hint" style={{ marginTop: 6 }}>{tryF(expense * rate)}/ay · yıllık +%2 reel</div></div>

          <Seg label="Oynaklık" val={vol} set={setVol} map={VOL} sub={`aylık ±%${(VOL[vol].sigma * 100).toFixed(0)} · %${(VOL[vol].pBreach * 100).toFixed(1)}/ay breach`} />
          <Seg label="Edge kalıcılığı" val={edge} set={setEdge} map={EDGE} sub={`yıllık ~%${(EDGE[edge].pDeathA * 100).toFixed(0)} kalıcı aşınma riski`} />
          <Seg label="Prop firma riski" val={prop} set={setProp} map={PROP} sub={`yıllık %${(PROP[prop].pShutA * 100).toFixed(0)} batış · %${(PROP[prop].clip * 100).toFixed(0)} ödeme reddi`} />

          <div className="tog"><div><div style={{ fontSize: 12.5, fontWeight: 600, color: "#c4cfc8" }}>Scaling</div>
            <div className="hint">tavan {cap}× · patlamada sıfırlanır</div></div>
            <div className={"sw" + (scaling ? " on" : "")} onClick={() => setScaling(!scaling)} /></div>
          {scaling && <Slider label="Scaling tavanı" value={cap} set={setCap} min={1} max={8} step={0.5} fmt={(v) => v + "×"} />}

          <div className="fld"><label>USD/TRY (gösterim)<span className="v">{rate}</span></label>
            <div className="numbox"><span>₺</span><input type="number" value={rate} onChange={(e) => setRate(Math.max(1, +e.target.value || 1))} /></div></div>

          <button className={"calc" + (stale ? " stale" : "")} onClick={compute}>{stale ? "↻ Yeniden Hesapla" : "✓ Hesaplandı · 3000 yol"}</button>
        </div>

        {res && (
          <div className="mv-main">
            <div className="scn">
              <div className="sc bad"><div className="t">◣ Kötümser (P90)</div><div className="big">{dur(res.pessimistic)}</div><div className="sub">en yavaş %10 / ulaşmayan</div></div>
              <div className="sc mid"><div className="t">◆ Gerçekçi (medyan)</div><div className="big">{dur(res.realistic)}</div><div className="sub">orta nokta</div></div>
              <div className="sc good"><div className="t">◢ İyimser (P10)</div><div className="big">{dur(res.optimistic)}</div><div className="sub">en hızlı %10</div></div>
            </div>

            <div className="chips">
              <div className="chip"><div className="k">10 yılda ulaşma</div><div className="v">%{(res.w10 * 100).toFixed(0)}</div></div>
              <div className="chip"><div className="k">20 yılda ulaşma</div><div className="v">%{(res.w20 * 100).toFixed(0)}</div></div>
              <div className="chip"><div className="k">40 yılda ulaşma</div><div className="v">%{(res.frac * 100).toFixed(0)}</div></div>
              <div className="chip warn"><div className="k">Trading'i bırakma</div><div className="v">%{(res.quit * 100).toFixed(0)}</div></div>
            </div>

            <div className="cw">
              <p className="ct">Servet projeksiyonu — P10–P90 bandı + medyan ($1M'da kırpılı)</p>
              <ResponsiveContainer width="100%" height={300}>
                <ComposedChart data={res.data} margin={{ top: 6, right: 18, left: 6, bottom: 4 }}>
                  <defs><linearGradient id="band" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#35d07f" stopOpacity={.22} /><stop offset="100%" stopColor="#35d07f" stopOpacity={.03} /></linearGradient></defs>
                  <CartesianGrid stroke="#1c2620" vertical={false} />
                  <XAxis dataKey="yr" stroke="#6f7d74" tick={{ fontSize: 11, fontFamily: "JetBrains Mono" }} tickFormatter={(v) => v + "y"} type="number" domain={[0, 40]} />
                  <YAxis stroke="#6f7d74" tick={{ fontSize: 11, fontFamily: "JetBrains Mono" }} tickFormatter={usdK} width={48} domain={[0, res.yMax]} />
                  <Tooltip contentStyle={{ background: "#0d1310", border: "1px solid #2a3a30", borderRadius: 10, fontFamily: "JetBrains Mono", fontSize: 12 }} labelStyle={{ color: "#7d8c82" }} labelFormatter={(v) => `Yıl ${v}`}
                    formatter={(val, name) => { const m = { p50: "Gerçekçi", p90: "İyimser", p10: "Kötümser" }; return m[name] ? [usd(val), m[name]] : null; }} />
                  <ReferenceLine y={target} stroke="#d8b24a" strokeDasharray="5 5" label={{ value: usdK(target), fill: "#d8b24a", fontSize: 11, position: "insideTopLeft", fontFamily: "JetBrains Mono" }} />
                  <Area dataKey="base" stackId="b" stroke="none" fill="transparent" isAnimationActive={false} />
                  <Area dataKey="range" stackId="b" stroke="none" fill="url(#band)" isAnimationActive={false} />
                  <Line dataKey="p90" stroke="#4ad3e0" strokeWidth={1.4} strokeDasharray="4 3" dot={false} isAnimationActive={false} />
                  <Line dataKey="p10" stroke="#ff6f6f" strokeWidth={1.4} strokeDasharray="4 3" dot={false} isAnimationActive={false} />
                  <Line dataKey="p50" stroke="#35d07f" strokeWidth={2.6} dot={false} isAnimationActive={false} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>

            <div className="two">
              <div className="cw"><p className="ct">Hedefe ulaşma olasılığı (zamanla)</p>
                <ResponsiveContainer width="100%" height={210}>
                  <LineChart data={res.data} margin={{ top: 6, right: 16, left: 6, bottom: 4 }}>
                    <CartesianGrid stroke="#1c2620" vertical={false} />
                    <XAxis dataKey="yr" stroke="#6f7d74" tick={{ fontSize: 10, fontFamily: "JetBrains Mono" }} tickFormatter={(v) => v + "y"} type="number" domain={[0, 40]} />
                    <YAxis stroke="#6f7d74" tick={{ fontSize: 10, fontFamily: "JetBrains Mono" }} tickFormatter={(v) => v + "%"} width={36} domain={[0, 100]} />
                    <Tooltip contentStyle={{ background: "#0d1310", border: "1px solid #2a3a30", borderRadius: 10, fontFamily: "JetBrains Mono", fontSize: 12 }} labelStyle={{ color: "#7d8c82" }} labelFormatter={(v) => `Yıl ${v}`} formatter={(v) => [v + "%", "Olasılık"]} />
                    <Line dataKey="prob" stroke="#35d07f" strokeWidth={2.4} dot={false} isAnimationActive={false} />
                  </LineChart>
                </ResponsiveContainer></div>
              <div className="cw"><p className="ct">Süre dağılımı (yıl · kırmızı = ulaşamayan)</p>
                <ResponsiveContainer width="100%" height={210}>
                  <BarChart data={res.bins} margin={{ top: 6, right: 12, left: 6, bottom: 4 }}>
                    <CartesianGrid stroke="#1c2620" vertical={false} />
                    <XAxis dataKey="label" stroke="#6f7d74" tick={{ fontSize: 9.5, fontFamily: "JetBrains Mono" }} interval={1} />
                    <YAxis stroke="#6f7d74" tick={{ fontSize: 10, fontFamily: "JetBrains Mono" }} width={34} />
                    <Tooltip contentStyle={{ background: "#0d1310", border: "1px solid #2a3a30", borderRadius: 10, fontFamily: "JetBrains Mono", fontSize: 12 }} labelStyle={{ color: "#7d8c82" }} labelFormatter={(v) => `${v} yıl`} formatter={(v) => [v, "senaryo"]} />
                    <Bar dataKey="c" radius={[3, 3, 0, 0]} isAnimationActive={false}>{res.bins.map((b, i) => <Cell key={i} fill={b.label === "30+/✕" ? "#ff6f6f" : "#35d07f"} />)}</Bar>
                  </BarChart>
                </ResponsiveContainer></div>
            </div>

            <div className="flow">
              <div className="ft">Ortalama aylık nakit akışı (başlangıç, edge tam)</div>
              <div className="fr"><span className="lab">Brüt funded getirisi (~{R}R)</span><span className="amt">{usd(funded0 * gross)}<span className="ty">{tryF(funded0 * gross * rate)}</span></span></div>
              <div className="fr"><span className="lab">Sana düşen payout (×%{split})</span><span className="amt">{usd(res.payoutMean)}<span className="ty">{tryF(res.payoutMean * rate)}</span></span></div>
              <div className="fr"><span className="lab">Gider (orta-ileri)</span><span className="amt" style={{ color: "var(--gold)" }}>−{usd(expense)}<span className="ty">{tryF(expense * rate)}</span></span></div>
              <div className="fr"><span className="lab">Net yatırıma kalan (≈)</span><span className="amt" style={{ color: "var(--grn)" }}>{usd(Math.max(res.payoutMean - expense, 0))}<span className="ty">{tryF(Math.max(res.payoutMean - expense, 0) * rate)}</span></span></div>
            </div>

            <div className="note">
              <b>Model 3000 hayat yolu simüle eder.</b> Her ay: edge'in dönemsel kırılması ve nadiren kalıcı aşınması (mean-reversion ile toparlanma), fat-tail kazanç/kayıp (%10 sıçrama ayları), kayıp sonrası tilt → drawdown kümelenmesi, breach → hesap kapanır ve <b>yeniden funded olmak challenge'a bağlıdır (garanti değil)</b>, prop firması batış/ödeme-reddi, enflasyonlu gider, ve oynak+nadir-çöküşlü spot getirisi. Trading biterse hayat dış gelirle sürer, spot bileşik büyümeye devam eder.
              <br /><br /><b>Okuma anahtarı:</b> Uzun vadede $1M'a varışın çoğunu <b>yatırımın bileşik büyümesi</b> taşır; trading esas olarak <b>hızı</b> satın alır (güçlü+kalıcı edge → ~5-8 yıl, zayıfsa 2-4 on yıl ya da hiç). En sinsi tuzak: <b>küçük hesap + düşük R</b>, gideri aşamadığı için bileşiğe başlayacak çekirdeği kuramaz. Ayrıca $1M <b>nominal</b>; 20-40 yıl sonra reel alım gücü bugünkünden epey düşüktür.
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
