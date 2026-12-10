// Small SVG line chart: real axes, fixed scale, kill/recovery annotations,
// hover crosshair. Styled through options.
(function () {
  const NS = "http://www.w3.org/2000/svg";
  const el = (tag, attrs, text) => {
    const n = document.createElementNS(NS, tag);
    for (const k in attrs) n.setAttribute(k, attrs[k]);
    if (text != null) n.textContent = text;
    return n;
  };

  function line(svg, o) {
    const W = Math.max(200, svg.clientWidth || svg.parentNode.clientWidth);
    const H = o.height || 160;
    const m = { l: o.left ?? 44, r: o.right ?? 12, t: o.top ?? 22, b: 24 };
    const iw = W - m.l - m.r, ih = H - m.t - m.b;
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    svg.setAttribute("height", H);
    svg.replaceChildren();
    const t = o.t, v = o.v, n = t.length;
    if (n < 2) return;
    const t0 = t[0], t1 = t[n - 1];
    const x = (ts) => m.l + ((ts - t0) / (t1 - t0)) * iw;
    const y = (val) => m.t + ih - (Math.min(val, o.max) / o.max) * ih;
    const font = o.font || "inherit";
    const txt = (attrs, s) => el("text", Object.assign({ "font-family": font, "font-size": o.fontSize || 12, fill: o.muted, style: "font-variant-numeric: tabular-nums" }, attrs), s);

    // incidents: recovery span + kill marker (drawn under the line)
    const incs = o.incidents || [];
    incs.forEach((inc, k) => {
      if (inc.t0 < t0) return;
      const latest = k === incs.length - 1; // only the latest kill gets a text label, so labels never collide
      const xa = x(inc.t0), xb = x(Math.min(inc.t1 || t1, t1));
      svg.append(el("rect", { x: xa, y: m.t, width: Math.max(1, xb - xa), height: ih, fill: o.spanFill }));
      svg.append(el("line", { x1: xa, x2: xa, y1: m.t - 6, y2: m.t + ih, stroke: o.alarm, "stroke-width": 1.5 }));
      if (o.annotate && latest) {
        const back = inc.t1 && inc.t1 <= t1 ? `, back in ${((inc.t1 - inc.t0) / 1000).toFixed(1)}s` : "";
        const end = xa > W - m.r - (back ? 170 : 90);
        svg.append(txt({ x: end ? xa - 5 : xa + 5, y: m.t - 8, fill: o.alarm, "font-weight": 700, "text-anchor": end ? "end" : "start" }, "pod killed" + back));
      }
    });

    // grid + y labels
    o.ticks.forEach((tk) => {
      svg.append(el("line", { x1: m.l, x2: m.l + iw, y1: y(tk), y2: y(tk), stroke: o.grid, "stroke-width": 1 }));
      svg.append(txt({ x: m.l - 8, y: y(tk) + 4, "text-anchor": "end" }, o.fmt(tk)));
    });
    // x labels: relative seconds
    [60, 30, 0].forEach((s) => {
      const ts = t1 - s * 1000; if (ts < t0) return;
      svg.append(txt({ x: x(ts), y: H - 6, "text-anchor": s === 0 ? "end" : "middle" }, s === 0 ? "now" : `−${s}s`));
    });

    // the line
    let d = "";
    for (let i = 0; i < n; i++) {
      const px = x(t[i]).toFixed(1), py = y(v[i]).toFixed(1);
      if (o.step && i) d += ` L${px},${y(v[i - 1]).toFixed(1)}`;
      d += (i ? " L" : "M") + px + "," + py;
    }
    svg.append(el("path", { d, fill: "none", stroke: o.color, "stroke-width": o.stroke || 2, "stroke-linejoin": "round", "stroke-linecap": "round" }));
    svg.append(el("circle", { cx: x(t1), cy: y(v[n - 1]), r: 4, fill: o.color, stroke: o.bg, "stroke-width": 2 }));

    // hover crosshair
    const cross = el("g", { visibility: "hidden" });
    const cl = el("line", { y1: m.t, y2: m.t + ih, stroke: o.ink, "stroke-width": 1 });
    const cd = el("circle", { r: 4, fill: o.color, stroke: o.bg, "stroke-width": 2 });
    const ct = txt({ fill: o.ink, "font-weight": 700, y: m.t - 8 });
    cross.append(cl, cd, ct);
    svg.append(cross);
    const hit = el("rect", { x: m.l, y: 0, width: iw, height: H, fill: "transparent" });
    svg.append(hit);
    hit.addEventListener("mousemove", (e) => {
      const r = svg.getBoundingClientRect();
      const px = ((e.clientX - r.left) / r.width) * W;
      const ts = t0 + ((px - m.l) / iw) * (t1 - t0);
      let i = 0; while (i < n - 1 && t[i] < ts) i++;
      cl.setAttribute("x1", x(t[i])); cl.setAttribute("x2", x(t[i]));
      cd.setAttribute("cx", x(t[i])); cd.setAttribute("cy", y(v[i]));
      ct.setAttribute("x", Math.min(x(t[i]) + 6, W - 90));
      ct.textContent = `${o.fmt(v[i])} · −${Math.round((t1 - t[i]) / 1000)}s`;
      cross.setAttribute("visibility", "visible");
      svg.dataset.hover = "1";
    });
    hit.addEventListener("mouseleave", () => { cross.setAttribute("visibility", "hidden"); delete svg.dataset.hover; });
  }

  window.Chart = { line };
})();
