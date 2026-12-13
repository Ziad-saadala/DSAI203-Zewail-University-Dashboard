import csv
import json
import os
import sqlite3

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_FOLDER = os.path.join(BASE_DIR, "DataBase")
DB_PATH = os.path.join(DB_FOLDER, "zewail_university.db")
OUT_DIR = os.path.join(BASE_DIR, "static_data")

CSV_TABLES = [
    ("schools", "School"),
    ("programs", "Program"),
    ("faculty", "Faculty"),
    ("courses", "Course"),
    ("students", "Student"),
    ("enrollments", "Enrollment"),
]


def ensure_database():
    if os.path.exists(DB_PATH):
        conn = sqlite3.connect(DB_PATH)
        has_tables = conn.execute(
            "SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name='Student'"
        ).fetchone()[0]
        conn.close()
        if has_tables:
            return
        os.remove(DB_PATH)

    conn = sqlite3.connect(DB_PATH)
    with open(os.path.join(DB_FOLDER, "DDL.sql"), encoding="utf-8") as f:
        conn.executescript(f.read())
    for file_name, table in CSV_TABLES:
        with open(os.path.join(DB_FOLDER, file_name + ".csv"), encoding="utf-8-sig", newline="") as f:
            rows = list(csv.reader(f))
        marks = ",".join("?" * len(rows[0]))
        conn.executemany(
            f"INSERT INTO {table} ({','.join(rows[0])}) VALUES ({marks})",
            rows[1:],
        )
    conn.commit()
    conn.close()


def query(conn, sql, params=()):
    conn.row_factory = sqlite3.Row
    return [dict(row) for row in conn.execute(sql, params)]


def export_all():
    ensure_database()
    os.makedirs(OUT_DIR, exist_ok=True)
    conn = sqlite3.connect(DB_PATH)

    # 1. filters.json
    years = [
        r["admission_year"]
        for r in query(conn, "SELECT DISTINCT admission_year FROM Student ORDER BY admission_year DESC")
    ]
    schools = query(conn, "SELECT school_id, school_name FROM School ORDER BY school_name")
    with open(os.path.join(OUT_DIR, "filters.json"), "w", encoding="utf-8") as f:
        json.dump({"years": years, "schools": schools}, f, separators=(",", ":"))

    # 2. meta.json (static/school-level aggregations)
    courses_by_school = {
        str(r["school_id"]): r["n"]
        for r in query(conn, "SELECT school_id, COUNT(*) AS n FROM Course GROUP BY school_id")
    }
    faculty_by_school = {
        str(r["school_id"]): r["n"]
        for r in query(conn, "SELECT school_id, COUNT(*) AS n FROM Faculty GROUP BY school_id")
    }
    admissions = query(
        conn,
        """
        SELECT sc.school_id, sc.school_name, st.admission_year AS year, COUNT(*) AS students
        FROM Student st
        JOIN Program p ON p.program_id = st.program_id
        JOIN School sc ON sc.school_id = p.school_id
        GROUP BY sc.school_id, st.admission_year
        ORDER BY st.admission_year
        """,
    )
    cohort = query(
        conn,
        """
        SELECT p.school_id, st.admission_year AS cohort, COUNT(*) AS students, SUM(st.gpa) AS sum_gpa
        FROM Student st
        JOIN Program p ON p.program_id = st.program_id
        GROUP BY p.school_id, st.admission_year
        ORDER BY st.admission_year
        """,
    )
    course_load = query(
        conn,
        """
        SELECT sc.school_name, COUNT(*) AS courses, COUNT(DISTINCT c.faculty_id) AS doctors,
               ROUND(1.0 * COUNT(*) / COUNT(DISTINCT c.faculty_id), 1) AS courses_per_doctor
        FROM Course c
        JOIN School sc ON sc.school_id = c.school_id
        GROUP BY sc.school_id
        ORDER BY sc.school_id
        """,
    )
    budget = query(
        conn,
        """
        SELECT sc.school_name,
               ROUND(sc.annual_budget / 1000000.0, 1) AS budget,
               ROUND(SUM(f.salary) * 12 / 1000000.0, 1) AS salaries,
               ROUND(100.0 * SUM(f.salary) * 12 / sc.annual_budget, 1) AS percent_used
        FROM School sc
        JOIN Faculty f ON f.school_id = sc.school_id
        GROUP BY sc.school_id
        ORDER BY sc.school_id
        """,
    )
    with open(os.path.join(OUT_DIR, "meta.json"), "w", encoding="utf-8") as f:
        json.dump(
            {
                "courses_by_school": courses_by_school,
                "faculty_by_school": faculty_by_school,
                "admissions": admissions,
                "cohort": cohort,
                "course_load": course_load,
                "budget": budget,
            },
            f,
            separators=(",", ":"),
        )

    # 3. students.json (compact row arrays for fast browser loading)
    # Columns: [student_id, admission_year, school_id, program_code, program_name, has_scholarship, gpa, credits]
    student_rows = conn.execute(
        """
        SELECT st.student_id, st.admission_year, p.school_id, p.program_code, p.program_name,
               st.has_scholarship, st.gpa, COALESCE(SUM(c.credits), 0) AS credits
        FROM Student st
        JOIN Program p ON p.program_id = st.program_id
        LEFT JOIN Enrollment e ON e.student_id = st.student_id AND e.score >= 60
        LEFT JOIN Course c ON c.course_id = e.course_id
        GROUP BY st.student_id
        """
    ).fetchall()
    compact_students = [list(r) for r in student_rows]
    with open(os.path.join(OUT_DIR, "students.json"), "w", encoding="utf-8") as f:
        json.dump(compact_students, f, separators=(",", ":"))

    # 4. courses_by_year_school.json
    course_stats = query(
        conn,
        """
        SELECT st.admission_year, p.school_id, c.course_id, c.course_code, c.course_name, f.name AS doctor,
               COUNT(*) AS enrolled, SUM(e.score >= 60) AS passed
        FROM Enrollment e
        JOIN Course c ON c.course_id = e.course_id
        JOIN Faculty f ON f.faculty_id = c.faculty_id
        JOIN Student st ON st.student_id = e.student_id
        JOIN Program p ON p.program_id = st.program_id
        GROUP BY st.admission_year, p.school_id, c.course_id
        ORDER BY c.course_id, st.admission_year
        """,
    )
    with open(os.path.join(OUT_DIR, "courses_by_year_school.json"), "w", encoding="utf-8") as f:
        json.dump(course_stats, f, separators=(",", ":"))

    conn.close()
    print("Exported static JSON files to:", OUT_DIR)


if __name__ == "__main__":
    export_all()
