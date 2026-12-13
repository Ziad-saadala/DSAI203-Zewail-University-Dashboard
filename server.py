
import csv
import os
import sqlite3
from flask import Flask, jsonify, render_template, request

app = Flask(__name__)
FOLDER = os.path.join(os.path.dirname(os.path.abspath(__file__)), "DataBase")
DB_PATH = os.path.join(FOLDER, "zewail_university.db")

# (csv file, table) in foreign-key order to reduce the risk of foreign-key violations when loading the CSV files
CSV_TABLES = [("schools", "School"), ("programs", "Program"), ("faculty", "Faculty"),
              ("courses", "Course"), ("students", "Student"), ("enrollments", "Enrollment")]


def build_database():
    if os.path.exists(DB_PATH):
        os.remove(DB_PATH)
    conn = sqlite3.connect(DB_PATH)
    conn.executescript(open(os.path.join(FOLDER, "DDL.sql"), encoding="utf-8").read())
    for file_name, table in CSV_TABLES:
        with open(os.path.join(FOLDER, file_name + ".csv"), encoding="utf-8-sig", newline="") as f:
            rows = list(csv.reader(f))
        marks = ",".join("?" * len(rows[0]))
        conn.executemany("INSERT INTO " + table + " (" + ",".join(rows[0]) + ") VALUES (" + marks + ")", rows[1:])
    conn.commit()
    conn.close()


def query(sql, params=()):
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    rows = [dict(row) for row in conn.execute(sql, params)]
    conn.close()
    return rows

#get the filters from the request arguments, defaulting to "all" if not provided
def get_filters():
    return request.args.get("year", "all"), request.args.get("school_id", "all")

#where clause for filtering students based on admission year and school
def student_where(year, school):
    sql, params = "1 = 1", []
    if year != "all":
        sql += " AND st.admission_year = ?"
        params.append(int(year))
    if school != "all":
        sql += " AND p.school_id = ?"
        params.append(int(school))
    return sql, params

#helper function to filter by school, returning an SQL fragment and parameters
def school_filter(column, school):
    if school == "all":
        return "", []
    return " AND " + column + " = ?", [int(school)]


# Students together with their program (so we know the school of each student)
STUDENTS = "FROM Student st JOIN Program p ON p.program_id = st.program_id "



#routes for the Flask web application
@app.route("/")
def index():
    return render_template("index.html")

#API  1 endpoints for the dashboard, returning JSON data for filters, KPIs, and various charts
@app.route("/api/filters")
def api_filters():
    years = [r["admission_year"] for r in query("SELECT DISTINCT admission_year FROM Student ORDER BY admission_year DESC")]
    schools = query("SELECT school_id, school_name FROM School ORDER BY school_name")
    return jsonify({"years": years, "schools": schools})

#API 2 endpoint for KPIs: number of students, average GPA, pass rate, number of courses, and number of faculty
@app.route("/api/kpis")
def api_kpis():
    year, school = get_filters()
    where, params = student_where(year, school)
    kpis = query("SELECT COUNT(*) AS students, ROUND(AVG(st.gpa), 2) AS average_gpa " + STUDENTS + "WHERE " + where, params)[0]
    kpis["pass_rate"] = query(
        "SELECT ROUND(100.0 * SUM(e.score >= 60) / COUNT(*), 1) AS pass_rate "
        "FROM Enrollment e JOIN Student st ON st.student_id = e.student_id JOIN Program p ON p.program_id = st.program_id "
        "WHERE " + where, params)[0]["pass_rate"]
    extra, extra_params = school_filter("c.school_id", school)
    kpis["courses"] = query("SELECT COUNT(*) AS n FROM Course c WHERE 1 = 1" + extra, extra_params)[0]["n"]
    extra, extra_params = school_filter("f.school_id", school)
    kpis["faculty"] = query("SELECT COUNT(*) AS n FROM Faculty f WHERE 1 = 1" + extra, extra_params)[0]["n"]
    return jsonify(kpis)

#API 3 endpoints for various charts and tables in the dashboard
@app.route("/api/admissions")
def api_admissions():
    year, school = get_filters()
    where, params = student_where("all", school)
    return jsonify(query(
        "SELECT sc.school_id, sc.school_name, st.admission_year AS year, COUNT(*) AS students " + STUDENTS +
        "JOIN School sc ON sc.school_id = p.school_id WHERE " + where +
        " GROUP BY sc.school_id, st.admission_year ORDER BY st.admission_year", params))

#aPI 4 endpoint for student distribution by school or scholarship status
@app.route("/api/distribution")
def api_distribution():
    year, school = get_filters()
    where, params = student_where(year, school)
    if request.args.get("by") == "scholarship":
        select = "SELECT CASE WHEN st.has_scholarship = 1 THEN 'With scholarship' ELSE 'No scholarship' END AS category, COUNT(*) AS value "
        tail = " GROUP BY st.has_scholarship ORDER BY value DESC"
        join = ""
    else:
        select = "SELECT sc.school_id, sc.school_name AS category, COUNT(*) AS value "
        tail = " GROUP BY sc.school_id ORDER BY value DESC"
        join = "JOIN School sc ON sc.school_id = p.school_id "
    return jsonify(query(select + STUDENTS + join + "WHERE " + where + tail, params))

#API 5 endpoints for students, GPA by cohort, courses, course load, and budget
@app.route("/api/students")
def api_students():
    year, school = get_filters()
    where, params = student_where(year, school)
    return jsonify(query(
        "SELECT st.student_id, p.program_code, p.program_name, st.gpa, COALESCE(SUM(c.credits), 0) AS credits " + STUDENTS +
        "LEFT JOIN Enrollment e ON e.student_id = st.student_id AND e.score >= 60 "
        "LEFT JOIN Course c ON c.course_id = e.course_id WHERE " + where + " GROUP BY st.student_id", params))

#API 6 endpoint for average GPA by cohort (admission year)
@app.route("/api/gpa-by-cohort")
def api_gpa_by_cohort():
    year, school = get_filters()
    where, params = student_where("all", school)
    return jsonify(query(
        "SELECT st.admission_year AS cohort, COUNT(*) AS students, ROUND(AVG(st.gpa), 2) AS average_gpa " + STUDENTS +
        "WHERE " + where + " GROUP BY st.admission_year ORDER BY st.admission_year", params))

#API 7 endpoint for pass rate of every course with the doctor who teaches it
@app.route("/api/courses")
def api_courses():
    year, school = get_filters()
    where, params = student_where(year, school)
    return jsonify(query(
        "SELECT c.course_code, c.course_name, f.name AS doctor, COUNT(*) AS enrolled, "
        "ROUND(100.0 * SUM(e.score >= 60) / COUNT(*), 1) AS pass_rate "
        "FROM Enrollment e JOIN Course c ON c.course_id = e.course_id JOIN Faculty f ON f.faculty_id = c.faculty_id "
        "JOIN Student st ON st.student_id = e.student_id JOIN Program p ON p.program_id = st.program_id "
        "WHERE " + where + " GROUP BY c.course_id ORDER BY pass_rate", params))

#API 8 endpoint for courses offered and doctors teaching them, per school
@app.route("/api/course-load")
def api_course_load():
    return jsonify(query(
        "SELECT sc.school_name, COUNT(*) AS courses, COUNT(DISTINCT c.faculty_id) AS doctors, "
        "ROUND(1.0 * COUNT(*) / COUNT(DISTINCT c.faculty_id), 1) AS courses_per_doctor "
        "FROM Course c JOIN School sc ON sc.school_id = c.school_id GROUP BY sc.school_id ORDER BY sc.school_id"))

#API 9 endpoint for yearly faculty salaries against the annual budget of each school
@app.route("/api/budget")
def api_budget():
    return jsonify(query(
        "SELECT sc.school_name, ROUND(sc.annual_budget / 1000000.0, 1) AS budget, "
        "ROUND(SUM(f.salary) * 12 / 1000000.0, 1) AS salaries, "
        "ROUND(100.0 * SUM(f.salary) * 12 / sc.annual_budget, 1) AS percent_used "
        "FROM School sc JOIN Faculty f ON f.school_id = sc.school_id GROUP BY sc.school_id ORDER BY sc.school_id"))

#run the Flask application, building the database if it doesn't exist
if __name__ == "__main__":
    if os.environ.get("WERKZEUG_RUN_MAIN") != "true":
        build_database()
    app.run(debug=True)
