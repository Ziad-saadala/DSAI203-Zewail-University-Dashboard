/* amCharts 5 charts. Every chart follows the lab order:
   root -> chart -> axes -> cursor -> series -> bullets -> data */
var Charts = (function () {
  var roots = {};
  var schoolColors = { 1: 0x1d5ed8, 2: 0x0a2a66, 3: 0x38a8ff, 4: 0x14b8c4 };   // blue theme, one color per school
  var BLUE = 0x1d5ed8, NAVY = 0x0a2a66, SKY = 0x38a8ff, CYAN = 0x14b8c4, RED = 0xe0525e, ORANGE = 0xf5a524;

  function newRoot(id) {                       // create a fresh root (dispose the old one first)
    if (roots[id]) roots[id].dispose();
    roots[id] = am5.Root.new(id);
    roots[id].setThemes([am5themes_Animated.new(roots[id])]);
    return roots[id];
  }
  function noData(root, chart, text) {         // message shown when a filter returns no rows
    chart.children.push(am5.Label.new(root, { text: text, x: am5.p50, y: am5.p50, centerX: am5.p50, centerY: am5.p50, fill: am5.color(0x9aa5b2) }));
  }
  function shortName(name) { return name.replace("School of ", ""); }
  function isRisk(s, gpa, credits) { return s.gpa < gpa && s.credits < credits; }
  function countRisk(students, gpa, credits) { return students.filter(function (s) { return isRisk(s, gpa, credits); }).length; }

  /* ---------- KPI cards ---------- */
  function kpis(k) {
    function set(id, value) { document.getElementById(id).textContent = value; }
    set("kpiStudents", k.students.toLocaleString());
    set("kpiGpa", k.students ? k.average_gpa.toFixed(2) : "—");
    set("kpiPass", k.students ? k.pass_rate + "%" : "—");
    set("kpiCourses", k.courses.toLocaleString());
    set("kpiFaculty", k.faculty.toLocaleString());
  }

  /* ---------- C1: admissions per school (line) ---------- */
  function admissions(rows) {
    var root = newRoot("chartAdmissions");
    var chart = root.container.children.push(am5xy.XYChart.new(root, { panX: true, wheelX: "panX", wheelY: "zoomX", layout: root.verticalLayout }));

    var xAxis = chart.xAxes.push(am5xy.DateAxis.new(root, { baseInterval: { timeUnit: "year", count: 1 }, renderer: am5xy.AxisRendererX.new(root, { minGridDistance: 40 }) }));
    var yAxis = chart.yAxes.push(am5xy.ValueAxis.new(root, { renderer: am5xy.AxisRendererY.new(root, {}) }));

    chart.set("cursor", am5xy.XYCursor.new(root, { behavior: "none" }));

    var ids = [];
    rows.forEach(function (r) { if (ids.indexOf(r.school_id) < 0) ids.push(r.school_id); });
    ids.forEach(function (id) {
      var schoolRows = rows.filter(function (r) { return r.school_id === id; });
      var color = am5.color(schoolColors[id]);
      var series = chart.series.push(am5xy.LineSeries.new(root, {
        name: shortName(schoolRows[0].school_name), xAxis: xAxis, yAxis: yAxis, valueXField: "date", valueYField: "students",
        stroke: color, tooltip: am5.Tooltip.new(root, { labelText: "{name}: {valueY} students" })
      }));
      series.strokes.template.set("strokeWidth", 2.5);
      series.bullets.push(function () { return am5.Bullet.new(root, { sprite: am5.Circle.new(root, { radius: 4, fill: color }) }); });
      series.data.setAll(schoolRows.map(function (r) { return { date: new Date(r.year, 0, 1).getTime(), students: r.students }; }));
    });

    var legend = chart.children.push(am5.Legend.new(root, { centerX: am5.p50, x: am5.p50 }));
    legend.data.setAll(chart.series.values);
    if (!rows.length) noData(root, chart, "No data for this filter");
  }

  /* ---------- C2: distribution (donut) ---------- */
  function distribution(rows) {
    var root = newRoot("chartDistribution");
    var chart = root.container.children.push(am5percent.PieChart.new(root, { innerRadius: am5.percent(60), layout: root.verticalLayout }));

    var series = chart.series.push(am5percent.PieSeries.new(root, { valueField: "value", categoryField: "category" }));
    rows.forEach(function (r) {                      // same color for the same school in every chart
      var hex = r.school_id ? schoolColors[r.school_id] : (r.category === "With scholarship" ? SKY : BLUE);
      r.sliceSettings = { fill: am5.color(hex) };
    });
    series.slices.template.set("templateField", "sliceSettings");
    series.labels.template.set("forceHidden", true);
    series.ticks.template.set("forceHidden", true);
    series.slices.template.setAll({ stroke: am5.color(0xffffff), strokeWidth: 2, tooltipText: "{category}: {value} students ({valuePercentTotal.formatNumber('0.0')}%)" });

    var total = rows.reduce(function (sum, r) { return sum + r.value; }, 0);
    chart.seriesContainer.children.push(am5.Label.new(root, { text: total.toLocaleString() + "\nstudents", textAlign: "center", centerX: am5.p50, centerY: am5.p50, fontSize: 16 }));

    series.data.setAll(rows);
    var legend = chart.children.push(am5.Legend.new(root, { centerX: am5.p50, x: am5.p50 }));
    legend.valueLabels.template.set("text", "{valuePercentTotal.formatNumber('0.0')}%");
    legend.data.setAll(series.dataItems);
  }

  /* ---------- C3: students and at-risk students per program (two bar charts) ---------- */
  function bars(id, data, field, hex, text) {
    var root = newRoot(id);
    var chart = root.container.children.push(am5xy.XYChart.new(root, { layout: root.verticalLayout }));

    var yAxis = chart.yAxes.push(am5xy.CategoryAxis.new(root, { categoryField: "code", renderer: am5xy.AxisRendererY.new(root, { inversed: true, minGridDistance: 12 }) }));
    var xAxis = chart.xAxes.push(am5xy.ValueAxis.new(root, { min: 0, renderer: am5xy.AxisRendererX.new(root, {}) }));
    yAxis.get("renderer").labels.template.set("fontSize", 10);

    var series = chart.series.push(am5xy.ColumnSeries.new(root, {
      xAxis: xAxis, yAxis: yAxis, valueXField: field, categoryYField: "code",
      tooltip: am5.Tooltip.new(root, { labelText: "{name}\n{valueX} " + text })
    }));
    series.columns.template.setAll({ fill: am5.color(hex), strokeOpacity: 0, height: am5.percent(60) });

    yAxis.data.setAll(data);
    series.data.setAll(data);
    if (!data.length) noData(root, chart, "No data");
  }
  function programs(students, gpa, credits) {
    var groups = {};
    students.forEach(function (s) {
      var g = groups[s.program_code] || (groups[s.program_code] = { code: s.program_code, name: s.program_name, total: 0, risk: 0 });
      g.total++;
      if (isRisk(s, gpa, credits)) g.risk++;
    });
    var data = Object.keys(groups).map(function (k) { return groups[k]; }).sort(function (a, b) { return b.total - a.total; });
    bars("chartProgramsTotal", data, "total", BLUE, "students");
    bars("chartProgramsRisk", data, "risk", RED, "at-risk students");
  }

  /* ---------- C4: GPA histogram + normal curve ---------- */
  function gpaHistogram(students, gpa) {
    var bins = [];                                   // 14 bands of 0.25 between 0.5 and 4.0
    for (var i = 0; i < 14; i++) {
      var low = 0.5 + 0.25 * i;
      bins.push({ band: low.toFixed(2) + "–" + (low + 0.25).toFixed(2), low: low, count: 0, curve: 0 });
    }
    students.forEach(function (s) { bins[Math.min(13, Math.max(0, Math.floor((Math.round(s.gpa * 100) - 50) / 25)))].count++; });

    var n = students.length || 1;
    var mean = students.reduce(function (sum, s) { return sum + s.gpa; }, 0) / n;
    var sd = Math.sqrt(students.reduce(function (sum, s) { return sum + Math.pow(s.gpa - mean, 2); }, 0) / n) || 0.5;
    bins.forEach(function (b) {                      // normal curve: students * band width * density at the band middle
      b.curve = Math.round(n * 0.25 / (sd * Math.sqrt(2 * Math.PI)) * Math.exp(-0.5 * Math.pow((b.low + 0.125 - mean) / sd, 2)));
    });

    var root = newRoot("chartGpa");
    var chart = root.container.children.push(am5xy.XYChart.new(root, { panX: false, panY: false, layout: root.verticalLayout }));

    var xAxis = chart.xAxes.push(am5xy.CategoryAxis.new(root, { categoryField: "band", renderer: am5xy.AxisRendererX.new(root, { minGridDistance: 25 }) }));
    var yAxis = chart.yAxes.push(am5xy.ValueAxis.new(root, { min: 0, renderer: am5xy.AxisRendererY.new(root, {}) }));
    xAxis.get("renderer").labels.template.setAll({ rotation: -45, centerY: am5.p50, centerX: am5.p100, fontSize: 10 });
    xAxis.children.push(am5.Label.new(root, { text: "GPA band", x: am5.p50, centerX: am5.p50 }));

    var columns = chart.series.push(am5xy.ColumnSeries.new(root, {
      name: "Students", xAxis: xAxis, yAxis: yAxis, categoryXField: "band", valueYField: "count",
      tooltip: am5.Tooltip.new(root, { labelText: "GPA {categoryX}: {valueY} students" })
    }));
    columns.columns.template.setAll({ strokeOpacity: 0, cornerRadiusTL: 3, cornerRadiusTR: 3 });
    columns.columns.template.adapters.add("fill", function (fill, target) {
      var b = target.dataItem && target.dataItem.dataContext;
      return am5.color(b && b.low + 0.125 < gpa ? RED : 0x5b9bf0);     // red = band below the threshold
    });

    var curve = chart.series.push(am5xy.LineSeries.new(root, { name: "Normal curve", xAxis: xAxis, yAxis: yAxis, categoryXField: "band", valueYField: "curve", stroke: am5.color(NAVY) }));
    curve.strokes.template.set("strokeWidth", 2.5);
    curve.bullets.push(function () { return am5.Bullet.new(root, { sprite: am5.Circle.new(root, { radius: 3, fill: am5.color(NAVY) }) }); });

    xAxis.data.setAll(bins);
    columns.data.setAll(bins);
    curve.data.setAll(bins);
    var legend = chart.children.push(am5.Legend.new(root, { centerX: am5.p50, x: am5.p50 }));
    legend.data.setAll(chart.series.values);
  }

  /* ---------- C5: GPA vs credits earned (scatter) ---------- */
  function scatter(students, gpa, credits) {
    var sample = students.filter(function (s, i) { return i % 10 === 0; });    // every 10th student keeps the chart fast
    var root = newRoot("chartScatter");
    var chart = root.container.children.push(am5xy.XYChart.new(root, { panX: true, panY: true, wheelX: "zoomX", wheelY: "zoomY", layout: root.verticalLayout }));

    var xAxis = chart.xAxes.push(am5xy.ValueAxis.new(root, { min: 0, max: 80, strictMinMax: true, renderer: am5xy.AxisRendererX.new(root, {}) }));
    var yAxis = chart.yAxes.push(am5xy.ValueAxis.new(root, { min: 0.5, max: 4.1, strictMinMax: true, renderer: am5xy.AxisRendererY.new(root, {}) }));
    xAxis.children.push(am5.Label.new(root, { text: "Credits earned", x: am5.p50, centerX: am5.p50 }));
    yAxis.children.unshift(am5.Label.new(root, { text: "GPA", rotation: -90, y: am5.p50, centerX: am5.p50 }));

    function dots(name, data, hex) {
      var series = chart.series.push(am5xy.LineSeries.new(root, {
        name: name, xAxis: xAxis, yAxis: yAxis, valueXField: "credits", valueYField: "gpa",
        tooltip: am5.Tooltip.new(root, { labelText: "GPA {valueY}\nCredits {valueX}" })
      }));
      series.strokes.template.set("strokeOpacity", 0);          // dots only, no line between them
      series.bullets.push(function () { return am5.Bullet.new(root, { sprite: am5.Circle.new(root, { radius: 3.5, fill: am5.color(hex), fillOpacity: 0.55, strokeOpacity: 0 }) }); });
      series.data.setAll(data);
    }
    dots("Other students", sample.filter(function (s) { return !isRisk(s, gpa, credits); }), BLUE);
    dots("At-risk students", sample.filter(function (s) { return isRisk(s, gpa, credits); }), RED);

    // dashed threshold lines (axis ranges)
    var gpaLine = yAxis.createAxisRange(yAxis.makeDataItem({ value: gpa }));
    gpaLine.get("grid").setAll({ stroke: am5.color(RED), strokeOpacity: 1, strokeDasharray: [5, 4] });
    var creditLine = xAxis.createAxisRange(xAxis.makeDataItem({ value: credits }));
    creditLine.get("grid").setAll({ stroke: am5.color(ORANGE), strokeOpacity: 1, strokeDasharray: [5, 4] });

    var legend = chart.children.push(am5.Legend.new(root, { centerX: am5.p50, x: am5.p50 }));
    legend.data.setAll(chart.series.values);
    if (!students.length) noData(root, chart, "No data for this filter");
  }

  /* ---------- C6: average GPA per admission year (line) ---------- */
  function cohort(rows) {
    var gpas = rows.map(function (r) { return r.average_gpa; });
    var root = newRoot("chartCohort");
    var chart = root.container.children.push(am5xy.XYChart.new(root, { panX: false, panY: false }));

    var xAxis = chart.xAxes.push(am5xy.CategoryAxis.new(root, { categoryField: "cohort", renderer: am5xy.AxisRendererX.new(root, { minGridDistance: 30 }) }));
    var yAxis = chart.yAxes.push(am5xy.ValueAxis.new(root, {
      min: Math.floor((Math.min.apply(null, gpas) - 0.05) * 10) / 10, max: Math.ceil((Math.max.apply(null, gpas) + 0.05) * 10) / 10,
      strictMinMax: true, renderer: am5xy.AxisRendererY.new(root, {})
    }));
    xAxis.children.push(am5.Label.new(root, { text: "Admission year", x: am5.p50, centerX: am5.p50 }));
    chart.set("cursor", am5xy.XYCursor.new(root, { behavior: "none" }));

    var series = chart.series.push(am5xy.LineSeries.new(root, {
      name: "Average GPA", xAxis: xAxis, yAxis: yAxis, categoryXField: "cohort", valueYField: "average_gpa", stroke: am5.color(BLUE),
      tooltip: am5.Tooltip.new(root, { labelText: "Cohort {categoryX}\nAverage GPA: {valueY}\nStudents: {students}" })
    }));
    series.strokes.template.set("strokeWidth", 3);
    series.bullets.push(function () { return am5.Bullet.new(root, { sprite: am5.Circle.new(root, { radius: 4, fill: am5.color(BLUE) }) }); });

    rows = rows.map(function (r) { return { cohort: String(r.cohort), average_gpa: r.average_gpa, students: r.students }; });
    xAxis.data.setAll(rows);
    series.data.setAll(rows);
  }

  /* ---------- C7: course pass-rate ranking (horizontal bars) ---------- */
  function courses(rows, order) {                    // rows come sorted from the lowest pass rate to the highest
    var top = order === "low" ? rows.slice(0, 10) : rows.slice(-10).reverse();
    var data = top.map(function (r) { return Object.assign({ label: r.course_code + " · " + r.course_name }, r); });

    var root = newRoot("chartCourses");
    var chart = root.container.children.push(am5xy.XYChart.new(root, { layout: root.verticalLayout }));

    var yAxis = chart.yAxes.push(am5xy.CategoryAxis.new(root, { categoryField: "label", renderer: am5xy.AxisRendererY.new(root, { inversed: true, minGridDistance: 20 }) }));
    var xAxis = chart.xAxes.push(am5xy.ValueAxis.new(root, { min: 0, max: 100, strictMinMax: true, numberFormat: "#'%'", renderer: am5xy.AxisRendererX.new(root, {}) }));
    yAxis.get("renderer").labels.template.setAll({ fontSize: 10, maxWidth: 190, oversizedBehavior: "truncate" });

    var series = chart.series.push(am5xy.ColumnSeries.new(root, {
      xAxis: xAxis, yAxis: yAxis, valueXField: "pass_rate", categoryYField: "label",
      tooltip: am5.Tooltip.new(root, { labelText: "{course_name}\nDoctor: {doctor}\nPass rate: {valueX}%\nEnrolled: {enrolled}" })
    }));
    series.columns.template.setAll({ fill: am5.color(order === "low" ? RED : CYAN), strokeOpacity: 0, height: am5.percent(65), cornerRadiusTR: 4, cornerRadiusBR: 4 });
    series.bullets.push(function () {
      return am5.Bullet.new(root, { locationX: 1, sprite: am5.Label.new(root, { text: "{valueX}%", populateText: true, centerX: am5.p100, centerY: am5.p50, dx: -6, fill: am5.color(0xffffff), fontSize: 11 }) });
    });

    yAxis.data.setAll(data);
    series.data.setAll(data);
    if (!data.length) noData(root, chart, "No enrollment data for this filter");
  }

  /* ---------- C8: courses and doctors per school (columns) ---------- */
  function courseLoad(rows) {
    var data = rows.map(function (r) { return Object.assign({ school: shortName(r.school_name) }, r); });
    var root = newRoot("chartCourseLoad");
    var chart = root.container.children.push(am5xy.XYChart.new(root, { layout: root.verticalLayout }));

    var xAxis = chart.xAxes.push(am5xy.CategoryAxis.new(root, { categoryField: "school", renderer: am5xy.AxisRendererX.new(root, { minGridDistance: 40 }) }));
    var yAxis = chart.yAxes.push(am5xy.ValueAxis.new(root, { min: 0, extraMax: 0.12, renderer: am5xy.AxisRendererY.new(root, {}) }));
    xAxis.get("renderer").labels.template.setAll({ fontSize: 10, maxWidth: 120, oversizedBehavior: "wrap", textAlign: "center" });

    function columns(name, field, hex) {
      var series = chart.series.push(am5xy.ColumnSeries.new(root, {
        name: name, xAxis: xAxis, yAxis: yAxis, categoryXField: "school", valueYField: field,
        tooltip: am5.Tooltip.new(root, { labelText: "{name}: {valueY}\n{courses_per_doctor} courses per doctor on average" })
      }));
      series.columns.template.setAll({ fill: am5.color(hex), strokeOpacity: 0, cornerRadiusTL: 4, cornerRadiusTR: 4 });
      series.bullets.push(function () {
        return am5.Bullet.new(root, { locationY: 1, sprite: am5.Label.new(root, { text: "{valueY}", populateText: true, centerX: am5.p50, centerY: am5.p100, dy: -3, fontSize: 11 }) });
      });
      series.data.setAll(data);
    }
    xAxis.data.setAll(data);
    columns("Courses offered", "courses", BLUE);
    columns("Doctors teaching", "doctors", SKY);

    var legend = chart.children.push(am5.Legend.new(root, { centerX: am5.p50, x: am5.p50 }));
    legend.data.setAll(chart.series.values);
  }

  /* ---------- C9: annual budget vs yearly faculty salaries (columns, in millions) ---------- */
  function budget(rows) {
    var data = rows.map(function (r) { return Object.assign({ school: shortName(r.school_name) }, r); });
    var root = newRoot("chartBudget");
    var chart = root.container.children.push(am5xy.XYChart.new(root, { layout: root.verticalLayout }));

    var xAxis = chart.xAxes.push(am5xy.CategoryAxis.new(root, { categoryField: "school", renderer: am5xy.AxisRendererX.new(root, { minGridDistance: 40 }) }));
    var yAxis = chart.yAxes.push(am5xy.ValueAxis.new(root, { min: 0, extraMax: 0.12, renderer: am5xy.AxisRendererY.new(root, {}) }));
    yAxis.children.unshift(am5.Label.new(root, { text: "Million per year", rotation: -90, y: am5.p50, centerX: am5.p50 }));

    function columns(name, field, hex) {
      var series = chart.series.push(am5xy.ColumnSeries.new(root, {
        name: name, xAxis: xAxis, yAxis: yAxis, categoryXField: "school", valueYField: field,
        tooltip: am5.Tooltip.new(root, { labelText: "{name}: {valueY}M\nSalaries use {percent_used}% of the school budget" })
      }));
      series.columns.template.setAll({ fill: am5.color(hex), strokeOpacity: 0, cornerRadiusTL: 4, cornerRadiusTR: 4 });
      series.bullets.push(function () {
        return am5.Bullet.new(root, { locationY: 1, sprite: am5.Label.new(root, { text: "{valueY}M", populateText: true, centerX: am5.p50, centerY: am5.p100, dy: -3, fontSize: 11 }) });
      });
      series.data.setAll(data);
    }
    xAxis.data.setAll(data);
    columns("Annual budget", "budget", NAVY);
    columns("Faculty salaries per year", "salaries", SKY);

    var legend = chart.children.push(am5.Legend.new(root, { centerX: am5.p50, x: am5.p50 }));
    legend.data.setAll(chart.series.values);
  }

  return { kpis: kpis, admissions: admissions, distribution: distribution, programs: programs, gpaHistogram: gpaHistogram,
           scatter: scatter, cohort: cohort, courses: courses, courseLoad: courseLoad, budget: budget, countRisk: countRisk };
})();
