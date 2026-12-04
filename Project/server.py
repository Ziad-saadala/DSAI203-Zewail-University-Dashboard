import os
import sqlite3
from flask import Flask, jsonify, render_template, request
import pandas as pd
from sqlalchemy import create_engine


BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_FOLDER = os.path.join(BASE_DIR, "DataBase")
DB_PATH = os.path.join(DB_FOLDER, "zewail_university.db")
DDL_PATH = os.path.join(DB_FOLDER, "DDL.sql")


def create_connection(db_file):
  """Create a database connection to a SQLite database"""
  conn = None
  try:
    conn = sqlite3.connect(db_file)
  except sqlite3.Error as e:
    print(f"SQLite connection error: {e}")
  return conn


def init_database():
  """Create tables from DDL.sql and populate them from CSV files"""
  if os.path.exists(DB_PATH):
    os.remove(DB_PATH)

  connection = create_connection(DB_PATH)
  if connection is None:
    return

  with open(DDL_PATH, "r", encoding="utf-8") as f:
    connection.executescript(f.read())

  df_schools = pd.read_csv(os.path.join(DB_FOLDER, "schools.csv"))[
      ["school_id", "school_name", "annual_budget"]
  ]

  df_programs = pd.read_csv(os.path.join(DB_FOLDER, "programs.csv"))
  if "program_code" not in df_programs.columns:
    df_programs["program_code"] = [
        f"PROG{i}" for i in df_programs["program_id"]
    ]
  df_programs = df_programs[[
      "program_id",
      "program_name",
      "program_code",
      "required_credits",
      "tuition_per_credit",
      "school_id",
  ]]

  df_faculty = pd.read_csv(os.path.join(DB_FOLDER, "faculty.csv"))[
      ["faculty_id", "name", "rank", "salary", "school_id"]
  ]

  df_students = pd.read_csv(os.path.join(DB_FOLDER, "students.csv"))[[
      "student_id",
      "name",
      "gpa",
      "admission_year",
      "has_scholarship",
      "program_id",
      "advisor_id",
  ]]

  df_schools.to_sql("School", connection, if_exists="append", index=False)
  df_programs.to_sql("Program", connection, if_exists="append", index=False)
  df_faculty.to_sql("Faculty", connection, if_exists="append", index=False)
  df_students.to_sql("Student", connection, if_exists="append", index=False)

  connection.commit()
  connection.close()
  print("Database 'zewail_university.db' created and populated successfully!")


if os.environ.get("WERKZEUG_RUN_MAIN") != "true":
  init_database()

db_url = f"sqlite:///{DB_PATH}"
engine = create_engine(db_url, echo=False)

app = Flask(__name__)


@app.route("/")
def index():
  return render_template("index.html")


@app.route("/get-growth")
def get_growth():
  query = """
        SELECT st.admission_year AS year,
               s.school_name,
               COUNT(st.student_id) AS student_count
        FROM Student st
        JOIN Program p ON st.program_id = p.program_id
        JOIN School s ON p.school_id = s.school_id
        GROUP BY st.admission_year, s.school_name
        ORDER BY st.admission_year
    """
  df = pd.read_sql(query, engine)


  pivoted = df.pivot(
  index="year", columns="school_name", values="student_count").reset_index()
  pivoted = pivoted.astype(object).where(pd.notnull(pivoted), None)
  return jsonify(pivoted.to_dict(orient="records"))


@app.route("/get-programs")
def get_programs():
  school_id = request.args.get("school_id", "all")
  where_clause = ""
  if school_id != "all" and school_id.isdigit():
    where_clause = f"WHERE p.school_id = {int(school_id)}"

  query = f"""
        SELECT p.program_code AS program,
               p.program_name,
               SUM(CASE WHEN st.has_scholarship = 1 THEN 1 ELSE 0 END) AS scholarship,
               SUM(CASE WHEN st.has_scholarship = 0 THEN 1 ELSE 0 END) AS self_funded
        FROM Program p
        LEFT JOIN Student st ON p.program_id = st.program_id
        {where_clause}
        GROUP BY p.program_id
        ORDER BY (scholarship + self_funded) DESC
    """
  df = pd.read_sql(query, engine)
  return jsonify(df.to_dict(orient="records"))


@app.route("/get-schools")
def get_schools():
  query = """
        SELECT s.school_id,
               s.school_name AS school,
               s.annual_budget AS budget,
               COUNT(DISTINCT st.student_id) AS total_students,
               ROUND(AVG(st.gpa), 2) AS avg_gpa,
               ROUND(SUM(CASE WHEN st.has_scholarship = 0 THEN p.tuition_per_credit * 30 ELSE 0 END), 0) AS est_revenue
        FROM School s
        JOIN Program p ON s.school_id = p.school_id
        JOIN Student st ON p.program_id = st.program_id
        GROUP BY s.school_id
    """
  df = pd.read_sql(query, engine)
  return jsonify(df.to_dict(orient="records"))


@app.route("/get-faculty")
def get_faculty():
  query = """
        SELECT rank,
               COUNT(faculty_id) AS count,
               ROUND(AVG(salary), 0) AS avg_salary
        FROM Faculty
        GROUP BY rank
        ORDER BY CASE rank
            WHEN 'Professor' THEN 1
            WHEN 'Associate Professor' THEN 2
            WHEN 'Assistant Professor' THEN 3
            WHEN 'Teaching Assistant' THEN 4
            ELSE 5
        END
    """
  df = pd.read_sql(query, engine)
  return jsonify(df.to_dict(orient="records"))

if __name__ == "__main__":
  app.run(debug=True, use_reloader=False)