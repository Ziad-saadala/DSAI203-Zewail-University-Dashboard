/* Filters, sliders and buttons: fetch the data from Flask and call the chart functions. */
(function () {
  var state = { year: "all", school: "all", gpa: 2.0, credits: 60, by: "school", order: "low", students: [], courses: [] };
  var $ = function (id) { return document.getElementById(id); };

  function toast(message) {
    $("toast").textContent = message;
    $("toast").classList.add("show");
    setTimeout(function () { $("toast").classList.remove("show"); }, 3500);
  }

  async function get(path, extra) {              // GET /api/<path>?year=..&school_id=..
    var params = new URLSearchParams(Object.assign({ year: state.year, school_id: state.school }, extra));
    var response = await fetch("/api/" + path + "?" + params);
    if (!response.ok) throw new Error(path + " failed (" + response.status + ")");
    return response.json();
  }

  // the charts that depend on the two sliders are redrawn locally (no new request)
  function drawStudentCharts() {
    $("gpaValue").textContent = state.gpa.toFixed(1);
    $("creditsValue").textContent = state.credits;
    $("kpiRisk").textContent = Charts.countRisk(state.students, state.gpa, state.credits).toLocaleString();
    Charts.programs(state.students, state.gpa, state.credits);
    Charts.gpaHistogram(state.students, state.gpa);
    Charts.scatter(state.students, state.gpa, state.credits);
  }

  async function reload() {
    try {
      var data = await Promise.all([get("kpis"), get("admissions"), get("distribution", { by: state.by }),
                                    get("students"), get("gpa-by-cohort"), get("courses")]);
      state.students = data[3];
      state.courses = data[5];
      Charts.kpis(data[0]);
      Charts.admissions(data[1]);
      Charts.distribution(data[2]);
      Charts.cohort(data[4]);
      Charts.courses(state.courses, state.order);
      drawStudentCharts();
    } catch (error) {
      console.error(error);
      toast("Could not load the dashboard: " + error.message);
    }
  }

  function chooseButton(container, button) {      // highlight the clicked toggle button
    container.querySelectorAll("button").forEach(function (b) { b.classList.toggle("selected", b === button); });
  }

  async function init() {
    var filters = await (await fetch("/api/filters")).json();
    filters.years.forEach(function (year) {
      $("yearFilter").add(new Option(year, year));          // "All students" is already the first option
    });
    filters.schools.forEach(function (school) {
      $("schoolFilter").add(new Option(school.school_name, school.school_id));
    });

    $("yearFilter").onchange = function () { state.year = this.value; reload(); };
    $("schoolFilter").onchange = function () { state.school = this.value; reload(); };
    $("gpaSlider").oninput = function () { state.gpa = Number(this.value); drawStudentCharts(); };
    $("creditsSlider").oninput = function () { state.credits = Number(this.value); drawStudentCharts(); };

    $("distributionButtons").onclick = async function (event) {
      var button = event.target.closest("button");
      if (!button) return;
      chooseButton(this, button);
      state.by = button.dataset.by;
      Charts.distribution(await get("distribution", { by: state.by }));
    };
    $("rankingButtons").onclick = function (event) {
      var button = event.target.closest("button");
      if (!button) return;
      chooseButton(this, button);
      state.order = button.dataset.order;
      Charts.courses(state.courses, state.order);
    };

    Charts.courseLoad(await get("course-load"));  // C8 and C9 always compare all schools
    Charts.budget(await get("budget"));
    reload();
  }

  document.addEventListener("DOMContentLoaded", function () {
    init().catch(function (error) { console.error(error); toast("Could not start the dashboard: " + error.message); });
  });
})();
