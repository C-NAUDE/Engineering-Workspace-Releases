(() => {
  const chart = document.getElementById("batch-time-chart");
  const scaleSelect = document.getElementById("batch-time-scale");
  const familyChart = document.getElementById("family-time-chart");
  const clockBars = document.getElementById("batch-clock-bars");
  const batchBody = document.querySelector("#batch-summary-table tbody");
  const familyBody = document.querySelector("#family-summary-table tbody");
  if (!chart || !batchBody || !familyBody) return;

  const ns = "http://www.w3.org/2000/svg";
  const fmt = (number, digits = 2) => Number(number).toLocaleString("en-US", { maximumFractionDigits: digits });
  const element = (name, attributes, label) => {
    const node = document.createElementNS(ns, name);
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, String(value));
    if (label !== undefined) node.textContent = label;
    return node;
  };
  const cell = (value) => {
    const node = document.createElement("td");
    node.textContent = value;
    return node;
  };
  const addText = (x, y, label, anchor = "middle", css = "axis-label") =>
    chart.append(element("text", { x, y, "text-anchor": anchor, class: css }, label));

  function drawClockChart(data) {
    chart.replaceChildren();
    const rows = data.batchRows;
    const compact = window.matchMedia("(max-width: 600px)").matches;
    const width = compact ? 360 : 900;
    const height = compact ? 340 : 390;
    const left = compact ? 43 : 66;
    const right = compact ? 12 : 24;
    const top = compact ? 24 : 30;
    const bottom = compact ? 52 : 58;
    const plotWidth = width - left - right;
    const plotHeight = height - top - bottom;
    const total = rows.reduce((sum, row) => sum + row.count, 0);
    const points = [{ n: 0, one: 0, four: 0 }];
    for (const row of rows) {
      const previous = points.at(-1);
      points.push({
        n: previous.n + row.count,
        one: previous.one + row.oneWorker.elapsedSeconds,
        four: previous.four + row.fourWorkers.elapsedSeconds,
      });
    }
    const logarithmic = !scaleSelect || scaleSelect.value === "log";
    const floor = 0.01, ceiling = logarithmic ? 20000 : 12000;
    const x = (n) => left + n / total * plotWidth;
    const y = (seconds) => top + plotHeight - (logarithmic
      ? (Math.log10(Math.max(floor, seconds)) - Math.log10(floor)) / (Math.log10(ceiling) - Math.log10(floor))
      : seconds / ceiling) * plotHeight;
    chart.setAttribute("viewBox", `0 0 ${width} ${height}`);

    for (const seconds of (logarithmic ? [0.01, 0.1, 1, 10, 100, 1000, 10000] : [0, 2000, 4000, 6000, 8000, 10000, 12000])) {
      const yy = y(seconds);
      chart.append(element("line", { x1: left, x2: width - right, y1: yy, y2: yy, class: "grid-line" }));
      addText(left - 8, yy + 4, fmt(seconds, 2), "end");
    }
    const ticks = compact ? [0, 2000, 4000, total] : [0, 1000, 2000, 3000, 4000, 5000, total];
    for (const count of ticks) {
      const xx = x(count);
      chart.append(element("line", { x1: xx, x2: xx, y1: top, y2: height - bottom, class: "grid-line" }));
      addText(xx, height - bottom + 18, compact && count >= 1000 ? `${fmt(count / 1000, 1)}k` : fmt(count, 0), count === total ? "end" : count === 0 ? "start" : "middle");
    }
    addText(width / 2, height - 7, "Integrals processed", "middle", "axis-title");
    chart.append(element("text", {
      x: compact ? 12 : 16, y: top + plotHeight / 2,
      transform: `rotate(-90 ${compact ? 12 : 16} ${top + plotHeight / 2})`,
      "text-anchor": "middle", class: "axis-title",
    }, logarithmic ? "Reported seconds (log scale)" : "Reported seconds (linear scale)"));

    for (const [key, color, label] of [["one", "#168b7d", "1 worker"], ["four", "#7752b5", "4 workers"]]) {
      const path = points.map((point, index) => `${index ? "L" : "M"}${x(point.n).toFixed(2)},${y(point[key]).toFixed(2)}`).join(" ");
      chart.append(element("path", { d: path, fill: "none", stroke: color, "stroke-width": compact ? 3 : 4, "stroke-linejoin": "round" }));
      for (const point of points) {
        const marker = element("circle", { cx: x(point.n), cy: y(point[key]), r: point.n === total ? 5 : 3.5, fill: color, class: "chart-point" });
        marker.append(element("title", {}, `${label}: ${fmt(point[key], 2)} seconds at ${fmt(point.n, 0)} integrals processed`));
        chart.append(marker);
      }
    }
    const sympy = data.trajectory;
    const sympyPath = sympy.map((point, index) => `${index ? "L" : "M"}${x(point.n).toFixed(2)},${y(point.sympySeconds).toFixed(2)}`).join(" ");
    chart.append(element("path", { d: sympyPath, fill: "none", stroke: "#3158b7", "stroke-width": compact ? 3 : 4, "stroke-linejoin": "round" }));
    for (const point of sympy) {
      const marker = element("circle", { cx: x(point.n), cy: y(point.sympySeconds), r: point.n === total ? 5 : 3.5, fill: "#3158b7", class: "chart-point" });
      marker.append(element("title", {}, `SymPy: ${fmt(point.sympySeconds, 2)} seconds at ${fmt(point.n, 0)} integrals processed`));
      chart.append(marker);
    }
    const note = document.getElementById("clock-chart-note");
    if (note) note.textContent = logarithmic
      ? "One logarithmic seconds scale: higher always means more seconds. Engineering Workspace is batch clock time; SymPy is saved summed per-integral time."
      : `One linear seconds scale: Engineering Workspace clock totals are ${fmt(data.fullTotals.oneWorker.elapsedSeconds, 2)} and ${fmt(data.fullTotals.fourWorkers.elapsedSeconds, 2)} seconds, versus ${fmt(data.fullTotals.sympy.totalSeconds, 3)} saved summed seconds for SymPy. The timing methods differ.`;
    chart.setAttribute("aria-label", logarithmic
      ? "Three benchmark series on one logarithmic seconds scale"
      : "Three benchmark series on one linear seconds scale");
  }

  function drawClockBars(rows) {
    if (!clockBars) return;
    clockBars.replaceChildren();
    const compact = window.matchMedia("(max-width: 600px)").matches;
    const width = compact ? 360 : 900, height = compact ? 380 : 390;
    const left = compact ? 65 : 110, right = compact ? 58 : 95;
    const top = 14, group = 50;
    const maxClock = Math.max(1, ...rows.flatMap((row) => [row.oneWorker.elapsedSeconds, row.fourWorkers.elapsedSeconds]));
    const scale = (width - left - right) / maxClock;
    clockBars.setAttribute("viewBox", `0 0 ${width} ${height}`);
    rows.forEach((row, index) => {
      const yy = top + index * group;
      clockBars.append(element("text", { x: left - 8, y: yy + 22, "text-anchor": "end", class: "axis-label" }, `Batch ${row.batch}`));
      for (const [key, color, offset] of [["oneWorker", "#168b7d", 5], ["fourWorkers", "#7752b5", 25]]) {
        const value = row[key].elapsedSeconds;
        const bar = element("rect", { x: left, y: yy + offset, width: value * scale, height: 14, rx: 3, fill: color });
        bar.append(element("title", {}, `Batch ${row.batch} · ${key === "oneWorker" ? "1 worker" : "4 workers"}: ${fmt(value, 2)} seconds elapsed`));
        clockBars.append(bar);
        clockBars.append(element("text", { x: width - 4, y: yy + offset + 12, "text-anchor": "end", class: "axis-label" }, `${fmt(value, 2)} s`));
      }
    });
    clockBars.append(element("text", { x: width / 2, y: height - 3, "text-anchor": "middle", class: "axis-title" }, "Actual elapsed clock time per batch · shorter is faster"));
  }

  function drawFamilyChart(rows) {
    if (!familyChart) return;
    familyChart.replaceChildren();
    const compact = window.matchMedia("(max-width: 600px)").matches;
    const width = compact ? 360 : 900, height = compact ? 490 : 470;
    const left = compact ? 106 : 215, right = compact ? 76 : 110;
    const top = 14, bottom = 38, group = (height - top - bottom) / rows.length;
    const low = 0.01, high = 10000;
    const x = (value) => left + (Math.log10(Math.max(low, Math.min(high, value))) - Math.log10(low)) / (Math.log10(high) - Math.log10(low)) * (width - left - right);
    familyChart.setAttribute("viewBox", `0 0 ${width} ${height}`);
    for (const value of (compact ? [0.01, 1, 100, 10000] : [0.01, 0.1, 1, 10, 100, 1000, 10000])) {
      const xx = x(value);
      familyChart.append(element("line", { x1: xx, x2: xx, y1: top, y2: height - bottom, class: "grid-line" }));
      familyChart.append(element("text", { x: xx, y: height - bottom + 17, "text-anchor": "middle", class: "axis-label" }, String(value)));
    }
    const names = { "Polynomial / rational": "Polynomial", "Algebraic radicals": "Radicals", "Trigonometric / hyperbolic": "Trig / hyp.", "Exponential / logarithmic": "Exp / log", "Inverse functions": "Inverse" };
    rows.forEach((row, i) => {
      const center = top + i * group + group / 2;
      familyChart.append(element("text", { x: left - 8, y: center + 4, "text-anchor": "end", class: "axis-label" }, compact ? names[row.label] : row.label));
      [["oneWorker", "#168b7d", "1 worker"], ["fourWorkers", "#7752b5", "4 workers"], ["sympy", "#3158b7", "SymPy"]].forEach(([key, color, label], j) => {
        const stat = row.sample[key], yy = center - 21 + j * 15;
        const xx = x(stat.averageMs);
        const bar = element("rect", { x: left, y: yy, width: Math.max(1, xx - left), height: 10, rx: 3, fill: color });
        bar.append(element("title", {}, `${label}: ${fmt(stat.averageMs, 3)} ms average; ${stat.completed}/${stat.attempted} completed`));
        familyChart.append(bar);
        familyChart.append(element("text", { x: width - 3, y: yy + 9, "text-anchor": "end", class: "axis-label" }, `${fmt(stat.averageMs, stat.averageMs >= 1000 ? 0 : 2)} ms`));
      });
    });
    familyChart.append(element("text", { x: width / 2, y: height - 4, "text-anchor": "middle", class: "axis-title" }, "Mean milliseconds per integral · log scale"));
  }

  function renderTables(data) {
    batchBody.replaceChildren();
    for (const row of data.batchRows) {
      const tr = document.createElement("tr");
      tr.append(cell(`Batch ${row.batch}`), cell(fmt(row.count, 0)),
        cell(`${fmt(row.oneWorker.completed, 0)}/${fmt(row.count, 0)}`),
        cell(`${fmt(row.oneWorker.elapsedSeconds, 2)} s`),
        cell(`${fmt(row.fourWorkers.completed, 0)}/${fmt(row.count, 0)}`),
        cell(`${fmt(row.fourWorkers.elapsedSeconds, 2)} s`),
        cell(`${fmt(row.sympy.completed, 0)}/${fmt(row.count, 0)}`),
        cell(`${fmt(row.sympy.totalSeconds, 3)} s`));
      batchBody.append(tr);
    }
    const total = data.fullTotals;
    const tr = document.createElement("tr");
    tr.className = "benchmark-total-row";
    tr.append(cell("Total"), cell(fmt(total.oneWorker.attempted, 0)),
      cell(`${fmt(total.oneWorker.completed, 0)}/${fmt(total.oneWorker.attempted, 0)}`),
      cell(`${fmt(total.oneWorker.elapsedSeconds, 2)} s`),
      cell(`${fmt(total.fourWorkers.completed, 0)}/${fmt(total.fourWorkers.attempted, 0)}`),
      cell(`${fmt(total.fourWorkers.elapsedSeconds, 2)} s`),
      cell(`${fmt(total.sympy.completed, 0)}/${fmt(total.sympy.attempted, 0)}`),
      cell(`${fmt(total.sympy.totalSeconds, 3)} s`));
    batchBody.append(tr);

    familyBody.replaceChildren();
    for (const row of data.familyRows) {
      const trf = document.createElement("tr");
      trf.append(cell(row.label),
        cell(`${row.sample.oneWorker.completed}/${row.sampleCount}`),
        cell(`${row.sample.fourWorkers.completed}/${row.sampleCount}`),
        cell(`${row.sample.sympy.completed}/${row.sampleCount}`));
      familyBody.append(trf);
    }
  }

  fetch("batch-3-9-benchmark.json?v=20261213-b39b-4988")
    .then((response) => { if (!response.ok) throw new Error(`HTTP ${response.status}`); return response.json(); })
    .then((data) => {
      document.getElementById("one-worker-time-total").textContent = `${fmt(data.fullTotals.oneWorker.elapsedSeconds, 2)} seconds`;
      document.getElementById("four-worker-time-total").textContent = `${fmt(data.fullTotals.fourWorkers.elapsedSeconds, 2)} seconds`;
      document.getElementById("one-worker-engine-total").textContent = `Summed engine time: ${fmt(data.fullTotals.oneWorker.totalSeconds, 3)} s`;
      document.getElementById("four-worker-engine-total").textContent = `Summed engine time: ${fmt(data.fullTotals.fourWorkers.totalSeconds, 3)} s`;
      renderTables(data);
      drawClockChart(data);
      if (scaleSelect) scaleSelect.addEventListener("change", () => drawClockChart(data));
      drawClockBars(data.batchRows);
      drawFamilyChart(data.familyRows);
      let timer;
      window.addEventListener("resize", () => {
        clearTimeout(timer);
        timer = setTimeout(() => { drawClockChart(data); drawClockBars(data.batchRows); drawFamilyChart(data.familyRows); }, 120);
      });
    })
    .catch(() => {});
})();
