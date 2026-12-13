/* Filters, sliders and buttons: works with Flask (/api/*) or statically on GitHub Pages (./static_data/*). */
(function () {
  var state = {
    year: "all",
    school: "all",
    gpa: 2.0,
    credits: 60,
    by: "school",
    order: "low",
    students: [],
    courses: [],
    staticMode: false,
    staticCache: null
  };
  var $ = function (id) { return document.getElementById(id); };

  function toast(message) {
    $("toast").textContent = message;
    $("toast").classList.add("show");
    setTimeout(function () { $("toast").classList.remove("show"); }, 3500);
  }

  async function fetchJson(url) {
    var response = await fetch(url);
    if (!response.ok) throw new Error(url + " failed (" + response.status + ")");
    return response.json();
  }

  // Build API-compatible responses locally when running on GitHub Pages (no Python backend)
  function staticQuery(path, extra) {
    var cache = state.staticCache;
    var year = state.year === "all" ? null : Number(state.year);
    var school = state.school === "all" ? null : Number(state.school);

    function matchStudent(s) {
      if (year !== null && s.admission_year !== year) return false;
      if (school !== null && s.school_id !== school) return false;
      return true;
    }

    if (path === "kpis") {
      var filtered = cache.students.filter(matchStudent);
      var count = filtered.length;
      var sumGpa = filtered.reduce(function (acc, s) { return acc + s.gpa; }, 0);
      var avgGpa = count ? Math.round((sumGpa / count) * 100) / 100 : 0;

      var cRows = cache.courseStats.filter(function (r) {
        if (year !== null && r.admission_year !== year) return false;
        if (school !== null && r.school_id !== school) return false;
        return true;
      });
      var totalEnrolled = cRows.reduce(function (acc, r) { return acc + r.enrolled; }, 0);
      var totalPassed = cRows.reduce(function (acc, r) { return acc + r.passed; }, 0);
      var passRate = totalEnrolled ? Math.round((100.0 * totalPassed / totalEnrolled) * 10) / 10 : 0;

      var coursesCount = school !== null
        ? (cache.meta.courses_by_school[String(school)] || 0)
        : Object.values(cache.meta.courses_by_school).reduce(function (a, b) { return a + b; }, 0);
      var facultyCount = school !== null
        ? (cache.meta.faculty_by_school[String(school)] || 0)
        : Object.values(cache.meta.faculty_by_school).reduce(function (a, b) { return a + b; }, 0);

      return {
        students: count,
        average_gpa: avgGpa,
        pass_rate: passRate,
        courses: coursesCount,
        faculty: facultyCount
      };
    }

    if (path === "admissions") {
      return cache.meta.admissions.filter(function (r) {
        return school === null || r.school_id === school;
      });
    }

    if (path === "distribution") {
      var by = (extra && extra.by) || state.by;
      var filteredDist = cache.students.filter(matchStudent);
      if (by === "scholarship") {
        var withSch = 0, noSch = 0;
        filteredDist.forEach(function (s) {
          if (s.has_scholarship === 1) withSch++;
          else noSch++;
        });
        var resSch = [
          { category: "With scholarship", value: withSch },
          { category: "No scholarship", value: noSch }
        ].filter(function (x) { return x.value > 0; });
        resSch.sort(function (a, b) { return b.value - a.value; });
        return resSch;
      } else {
        var counts = {};
        filteredDist.forEach(function (s) {
          counts[s.school_id] = (counts[s.school_id] || 0) + 1;
        });
        var resSchool = [];
        Object.keys(counts).forEach(function (sid) {
          resSchool.push({
            school_id: Number(sid),
            category: cache.schoolNames[sid],
            value: counts[sid]
          });
        });
        resSchool.sort(function (a, b) { return b.value - a.value; });
        return resSchool;
      }
    }

    if (path === "students") {
      return cache.students.filter(matchStudent);
    }

    if (path === "gpa-by-cohort") {
      var groups = {};
      cache.meta.cohort.forEach(function (r) {
        if (school !== null && r.school_id !== school) return;
        var g = groups[r.cohort] || (groups[r.cohort] = { cohort: r.cohort, students: 0, sum_gpa: 0 });
        g.students += r.students;
        g.sum_gpa += r.sum_gpa;
      });
      return Object.keys(groups)
        .map(function (k) { return groups[k]; })
        .sort(function (a, b) { return a.cohort - b.cohort; })
        .map(function (g) {
          return {
            cohort: g.cohort,
            students: g.students,
            average_gpa: g.students ? Math.round((g.sum_gpa / g.students) * 100) / 100 : 0
          };
        });
    }

    if (path === "courses") {
      var cMap = {};
      cache.courseStats.forEach(function (r) {
        if (year !== null && r.admission_year !== year) return;
        if (school !== null && r.school_id !== school) return;
        var item = cMap[r.course_id] || (cMap[r.course_id] = {
          course_id: r.course_id,
          course_code: r.course_code,
          course_name: r.course_name,
          doctor: r.doctor,
          enrolled: 0,
          passed: 0
        });
        item.enrolled += r.enrolled;
        item.passed += r.passed;
      });
      return Object.keys(cMap)
        .map(function (k) {
          var item = cMap[k];
          return {
            course_code: item.course_code,
            course_name: item.course_name,
            doctor: item.doctor,
            enrolled: item.enrolled,
            pass_rate: item.enrolled ? Math.round((100.0 * item.passed / item.enrolled) * 10) / 10 : 0
          };
        })
        .sort(function (a, b) { return a.pass_rate - b.pass_rate; });
    }

    if (path === "course-load") return cache.meta.course_load;
    if (path === "budget") return cache.meta.budget;
    return [];
  }

  async function get(path, extra) {
    if (state.staticMode) {
      return staticQuery(path, extra);
    }
    var params = new URLSearchParams(Object.assign({ year: state.year, school_id: state.school }, extra));
    return fetchJson("/api/" + path + "?" + params);
  }

  // Charts that depend on the two sliders are redrawn locally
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
      var data = await Promise.all([
        get("kpis"),
        get("admissions"),
        get("distribution", { by: state.by }),
        get("students"),
        get("gpa-by-cohort"),
        get("courses")
      ]);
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

  function chooseButton(container, button) {
    container.querySelectorAll("button").forEach(function (b) {
      b.classList.toggle("selected", b === button);
    });
  }

  async function loadInitialData() {
    try {
      var apiFilters = await fetchJson("/api/filters");
      state.staticMode = false;
      return apiFilters;
    } catch (e) {
      // Fallback to static JSON bundle (used when hosted on GitHub Pages)
      state.staticMode = true;
      var bundle = await Promise.all([
        fetchJson("./static_data/filters.json"),
        fetchJson("./static_data/meta.json"),
        fetchJson("./static_data/students.json"),
        fetchJson("./static_data/courses_by_year_school.json")
      ]);
      var schoolNames = {};
      bundle[0].schools.forEach(function (sc) {
        schoolNames[String(sc.school_id)] = sc.school_name;
      });
      var unpackedStudents = bundle[2].map(function (r) {
        return {
          student_id: r[0],
          admission_year: r[1],
          school_id: r[2],
          program_code: r[3],
          program_name: r[4],
          has_scholarship: r[5],
          gpa: r[6],
          credits: r[7]
        };
      });
      state.staticCache = {
        meta: bundle[1],
        schoolNames: schoolNames,
        students: unpackedStudents,
        courseStats: bundle[3]
      };
      return bundle[0];
    }
  }

  async function init() {
    var filters = await loadInitialData();
    filters.years.forEach(function (year) {
      $("yearFilter").add(new Option(year, year));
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

    Charts.courseLoad(await get("course-load"));
    Charts.budget(await get("budget"));
    reload();
  }

  document.addEventListener("DOMContentLoaded", function () {
    init().catch(function (error) {
      console.error(error);
      toast("Could not start the dashboard: " + error.message);
    });
  });
})();
