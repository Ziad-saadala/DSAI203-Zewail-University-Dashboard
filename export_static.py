import json
import os
import sqlite3
import pandas as pd

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.path.join(BASE_DIR, "Project", "DataBase", "zewail_university.db")
OUT_DIR = os.path.join(BASE_DIR, "static_data")

os.makedirs(OUT_DIR, exist_ok=True)
conn = sqlite3.connect(DB_PATH)

# 1. بيانات Chart 1 (تطور أعداد الطلاب)
q_growth = """
    SELECT st.admission_year AS year,
           s.school_name,
           COUNT(st.student_id) AS student_count
    FROM Student st
    JOIN Program p ON st.program_id = p.program_id
    JOIN School s ON p.school_id = s.school_id
    GROUP BY st.admission_year, s.school_name
    ORDER BY st.admission_year
"""
df_growth = pd.read_sql(q_growth, conn)
pivoted = df_growth.pivot(
    index="year", columns="school_name", values="student_count"
).reset_index()
pivoted = pivoted.astype(object).where(pd.notnull(pivoted), None)
with open(os.path.join(OUT_DIR, "growth.json"), "w", encoding="utf-8") as f:
  json.dump(pivoted.to_dict(orient="records"), f, indent=2)

# 2. بيانات Chart 2 (البرامج لكل كلية + All Schools)
for school_id in ["all", "1", "2", "3", "4"]:
  where_clause = f"WHERE p.school_id = {school_id}" if school_id != "all" else ""
  q_prog = f"""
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
  df_prog = pd.read_sql(q_prog, conn)
  with open(
      os.path.join(OUT_DIR, f"programs_{school_id}.json"), "w", encoding="utf-8"
  ) as f:
    json.dump(df_prog.to_dict(orient="records"), f, indent=2)

# 3. بيانات Chart 3 & 4 (ملخص الكليات والميزانية والـ GPA)
q_schools = """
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
df_schools = pd.read_sql(q_schools, conn)
with open(os.path.join(OUT_DIR, "schools.json"), "w", encoding="utf-8") as f:
  json.dump(df_schools.to_dict(orient="records"), f, indent=2)

# 4. بيانات Chart 5 (أعضاء هيئة التدريس)
q_faculty = """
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
df_faculty = pd.read_sql(q_faculty, conn)
with open(os.path.join(OUT_DIR, "faculty.json"), "w", encoding="utf-8") as f:
  json.dump(df_faculty.to_dict(orient="records"), f, indent=2)

conn.close()
print("Done! static_data folder created.")