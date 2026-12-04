PRAGMA foreign_keys = ON;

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