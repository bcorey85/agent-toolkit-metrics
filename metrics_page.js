(function () {
  document.documentElement.classList.add("js");

  const buttons = document.querySelectorAll("nav button");
  const panels = document.querySelectorAll("section.panel");
  function show(name) {
    buttons.forEach((b) => {
      b.setAttribute("aria-selected", String(b.dataset.tab === name));
    });
    panels.forEach((p) => {
      p.classList.toggle("active", p.id === `tab-${name}`);
    });
    history.replaceState(null, "", `#${name}`);
  }
  buttons.forEach((b) => {
    b.addEventListener("click", () => {
      show(b.dataset.tab);
    });
  });
  const wanted = location.hash.slice(1);
  const known = Array.prototype.map.call(buttons, (b) => b.dataset.tab);
  show(known.indexOf(wanted) >= 0 ? wanted : known[0]);

  const dataBlock = document.getElementById("metrics");
  if (!dataBlock || typeof Chart === "undefined") {
    return;
  }
  const data = JSON.parse(dataBlock.textContent);

  const rootStyle = getComputedStyle(document.documentElement);
  function paletteColor(name) {
    return rootStyle.getPropertyValue(name).trim();
  }
  const COLORS = {
    muted: paletteColor("--muted"),
    grid: paletteColor("--line"),
    line: paletteColor("--teal"),
  };

  const METRICS = [
    { key: "usd", name: "$ per ticket", places: 2, prefix: "$" },
    { key: "prompts", name: "Human prompts per ticket", places: 1, prefix: "" },
    {
      key: "minutes",
      name: "Active minutes per ticket",
      places: 1,
      prefix: "",
    },
    {
      key: "caught_before_merge",
      name: "Escapes caught by you before merge, per ticket",
      places: 3,
      prefix: "",
    },
    {
      key: "reached_pr_or_prod",
      name: "Escapes that reached a PR or production, per ticket",
      places: 3,
      prefix: "",
    },
  ];

  const weekLabels = data.weeks.map((week) => week.week);
  const partialWeek = data.partial ? data.partial.week : null;

  const tagsByWeek = {};
  data.releases.forEach((release) => {
    if (!tagsByWeek[release.week]) {
      tagsByWeek[release.week] = [];
    }
    tagsByWeek[release.week].push(release.tag);
  });
  const markerWeeks = Object.keys(tagsByWeek);

  function formatValue(metric, value) {
    return `${metric.prefix}${value.toFixed(metric.places)}`;
  }

  function weekText(metric, week) {
    if (week.tickets === null) {
      return "no data yet";
    }
    if (week.withheld) {
      return `withheld (n ${week.tickets}, under ${data.floor})`;
    }
    if (metric.key === "usd" && week.usd_status === "unknown_model") {
      return "cost not priced: unknown model";
    }
    const isEscape =
      metric.key === "caught_before_merge" ||
      metric.key === "reached_pr_or_prod";
    if (isEscape && week.escape_status === "no_data") {
      return "no escape data";
    }
    const value = week[metric.key];
    if (value === null) {
      return "no data yet";
    }
    return `${formatValue(metric, value)}, n ${week.tickets} tickets`;
  }

  function ariaLabel(metric) {
    const published = data.weeks.filter(
      (week) => !week.withheld && week[metric.key] !== null,
    );
    if (published.length === 0) {
      return `${metric.name}: no published week yet`;
    }
    const latest = published[published.length - 1];
    const value = formatValue(metric, latest[metric.key]);
    return `${metric.name}: latest published week ${latest.week}, ${value}, n ${latest.tickets} tickets`;
  }

  const markerPlugin = {
    id: "releaseMarkers",
    afterDatasetsDraw: (chart) => {
      const area = chart.chartArea;
      const xScale = chart.scales.x;
      const ctx = chart.ctx;
      ctx.save();
      ctx.strokeStyle = COLORS.muted;
      ctx.setLineDash([4, 4]);
      markerWeeks.forEach((week) => {
        const index = weekLabels.indexOf(week);
        if (index < 0) {
          return;
        }
        const x = xScale.getPixelForValue(index);
        ctx.beginPath();
        ctx.moveTo(x, area.top);
        ctx.lineTo(x, area.bottom);
        ctx.stroke();
      });
      ctx.restore();
    },
  };

  function tooltipLines(metric, week) {
    const lines = [weekText(metric, week)];
    const tags = tagsByWeek[week.week];
    if (tags) {
      lines.push(`release ${tags.join(", ")}`);
    }
    return lines;
  }

  function drawChart(metric) {
    const canvas = document.getElementById(`chart-${metric.key}`);
    if (!canvas) {
      return;
    }
    canvas.setAttribute("aria-label", ariaLabel(metric));
    const fills = data.weeks.map((week) =>
      week.thin || week.week === partialWeek ? "transparent" : COLORS.line,
    );
    // The second dataset has no visible mark: it gives every week, gaps
    // included, a point the tooltip can attach to.
    new Chart(canvas, {
      type: "line",
      data: {
        labels: weekLabels,
        datasets: [
          {
            label: metric.name,
            data: data.weeks.map((week) => week[metric.key]),
            spanGaps: false,
            borderColor: COLORS.line,
            borderWidth: 2,
            pointRadius: 4,
            pointBorderColor: COLORS.line,
            pointBackgroundColor: fills,
          },
          {
            label: "tooltip anchor",
            data: data.weeks.map(() => 0),
            borderWidth: 0,
            pointRadius: 0,
            pointHoverRadius: 0,
            showLine: false,
          },
        ],
      },
      options: {
        maintainAspectRatio: false,
        animation: false,
        interaction: { mode: "index", intersect: false },
        scales: {
          x: { ticks: { color: COLORS.muted }, grid: { color: COLORS.grid } },
          y: {
            beginAtZero: true,
            ticks: { color: COLORS.muted },
            grid: { color: COLORS.grid },
          },
        },
        plugins: {
          legend: { display: false },
          tooltip: {
            filter: (item) => item.datasetIndex === 1,
            callbacks: {
              label: (item) => tooltipLines(metric, data.weeks[item.dataIndex]),
            },
          },
        },
      },
      plugins: [markerPlugin],
    });
  }

  METRICS.forEach(drawChart);
})();
