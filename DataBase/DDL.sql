PRAGMA foreign_keys = ON;

DROP TABLE IF EXISTS Enrollment;
DROP TABLE IF EXISTS Course;
DROP TABLE IF EXISTS Student;
DROP TABLE IF EXISTS Faculty;
DROP TABLE IF EXISTS Program;
DROP TABLE IF EXISTS School;

CREATE TABLE School (
    school_id INTEGER PRIMARY KEY,
    school_name TEXT NOT NULL UNIQUE,
    annual_budget REAL NOT NULL
);

CREATE TABLE Program (
    program_id INTEGER PRIMARY KEY,
    program_name TEXT NOT NULL UNIQUE,
    program_code TEXT NOT NULL UNIQUE,
    required_credits INTEGER NOT NULL,
    tuition_per_credit REAL NOT NULL,
    school_id INTEGER NOT NULL,
    FOREIGN KEY (school_id) REFERENCES School(school_id) ON DELETE CASCADE
);

CREATE TABLE Faculty (
    faculty_id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    rank TEXT NOT NULL,
    salary REAL NOT NULL,
    school_id INTEGER NOT NULL,
    FOREIGN KEY (school_id) REFERENCES School(school_id) ON DELETE CASCADE
);

-- NEW: a course is offered by one school and taught by one faculty member (doctor)
CREATE TABLE Course (
    course_id INTEGER PRIMARY KEY,
    course_code TEXT NOT NULL UNIQUE,
    course_name TEXT NOT NULL,
    credits INTEGER NOT NULL CHECK (credits >= 1 AND credits <= 6),
    school_id INTEGER NOT NULL,
    faculty_id INTEGER NOT NULL,
    FOREIGN KEY (school_id) REFERENCES School(school_id) ON DELETE CASCADE,
    FOREIGN KEY (faculty_id) REFERENCES Faculty(faculty_id)
);

CREATE TABLE Student (
    student_id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    gpa REAL NOT NULL CHECK (gpa >= 0.0 AND gpa <= 4.0),
    admission_year INTEGER NOT NULL,
    has_scholarship INTEGER NOT NULL CHECK (has_scholarship IN (0, 1)),
    program_id INTEGER NOT NULL,
    advisor_id INTEGER,
    FOREIGN KEY (program_id) REFERENCES Program(program_id) ON DELETE CASCADE,
    FOREIGN KEY (advisor_id) REFERENCES Faculty(faculty_id) ON DELETE SET NULL
);

-- NEW: many-to-many between Student and Course (a student takes a course in some year and gets a score)
-- passed = score >= 60, credits earned = sum of credits of the passed courses
CREATE TABLE Enrollment (
    enrollment_id INTEGER PRIMARY KEY,
    student_id INTEGER NOT NULL,
    course_id INTEGER NOT NULL,
    academic_year INTEGER NOT NULL,
    score REAL NOT NULL CHECK (score >= 0 AND score <= 100),
    UNIQUE (student_id, course_id),
    FOREIGN KEY (student_id) REFERENCES Student(student_id) ON DELETE CASCADE,
    FOREIGN KEY (course_id) REFERENCES Course(course_id) ON DELETE CASCADE
);

CREATE INDEX idx_enrollment_course ON Enrollment(course_id);
