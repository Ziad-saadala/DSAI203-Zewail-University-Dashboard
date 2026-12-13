# Zewail University Analytics Dashboard

Flask + SQLite + amCharts 5. Every chart answers one question.

## Run (Windows)

```powershell
py -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
python server.py
```

Open http://127.0.0.1:5000 (internet is needed for the amCharts CDN scripts).

Every time the server starts it rebuilds `DataBase/zewail_university.db`   from `DataBase/DDL.sql` + the CSV files (about 2 seconds).
To change the data, edit the CSV files and restart the server.

## Database (DataBase/)

| File | Table | What it holds |
|---|---|---|
| schools / programs / faculty / students .csv | School, Program, Faculty, Student | `students.csv` has the GPA of each student (calculated from his course scores) |
| courses.csv | Course | 96 courses: code, name, credits, `school_id` (school that offers it), `faculty_id` (doctor who teaches it) |
| enrollments.csv | Enrollment | the link between students and courses: student_id, course_id, academic_year, score |

- A course is passed when score >= 60.  redits earned = credits of the passed courses.
-   GPA   of a student = average grade points of all his courses weighted by credits (90+ = 4.0, 80-89 = 3.0, 70-79 = 2.0, 60-69 = 1.0, below 60 = 0, with the usual +/- steps).
- Each student takes the 24 courses of his school, 8 per year. #to keep DB small
- `Zewail_University_ERD.drawio` shows the Course entity and the relationships Offers_Course, Teaches and Takes. #ERD

## Page layout

- Top of the page: filters (left) and the 6 KPI cards.
-   Admission year   filter: "All students" or one year (only the students admitted in that year). C1 and C6 always show all years.
-   School   filter: all schools or one school.
- The two sliders define an at-risk student: GPA below the first slider   and   credits earned below the second.

## Charts and the question each one answers

| Chart | Question |
|---|---|
| C1 line | Which schools are admitting more students each year? |
| C2 donut | How are the students split (by school / by scholarship)? |
| C3 bars | Which programs have the most at-risk students? |
| C4 histogram | How are the GPAs distributed? |
| C5 scatter | Do low-GPA students also fall behind in credits? |
| C6 line | Is academic performance improving across cohorts? |
| C7 ranking | Which courses have the lowest (or highest) pass rate? |
| C8 columns | Is the teaching load balanced between schools? |
| C9 columns | Do the school budgets cover the faculty salaries? (monthly salary x 12 vs `annual_budget`) |



## Files

- `server.py` : rebuilds the database, then one route per chart (each route is one SQL query)
- `templates/index.html`, `static/css/dashboard.css` : the page (blue and white theme)
- `static/js/charts.js` : the amCharts code (one function per chart)
- `static/js/main.js` : filters, sliders, buttons and fetch calls
