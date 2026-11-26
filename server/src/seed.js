import "dotenv/config";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import User from "./models/User.js";
import Exam from "./models/Exam.js";
import Result from "./models/Result.js";
import { RevaluationWindow } from "./models/Revaluation.js";
import Department from "./models/Department.js";
import Course from "./models/Course.js";
import Subject from "./models/Subject.js";
import FacultyAssignment from "./models/FacultyAssignment.js";

await mongoose.connect(process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/campusexam");
const passwordHash = await bcrypt.hash("Campus@123", 12);
const accounts = [
  {
    key: "Admin1",
    name: "Campus Administrator",
    email: "admin@campusexam.demo",
    role: "Admin",
    department: "Administration",
  },
  {
    key: "Admin2",
    name: "Deputy Administrator",
    email: "admin2@campusexam.demo",
    role: "Admin",
    department: "Administration",
  },
  {
    key: "HOD",
    name: "Dr. Meera Rao",
    email: "hod@campusexam.demo",
    role: "HOD",
    department: "Computer Science",
  },
  {
    key: "Teacher1",
    name: "Prof. Arjun Kumar",
    email: "teacher@campusexam.demo",
    role: "Teacher",
    department: "Computer Science",
  },
  {
    key: "Teacher2",
    name: "Prof. Kavya Nair",
    email: "teacher2@campusexam.demo",
    role: "Teacher",
    department: "Computer Science",
  },
  {
    key: "Teacher3",
    name: "Prof. Rahul Desai",
    email: "teacher3@campusexam.demo",
    role: "Teacher",
    department: "Computer Science",
  },
  {
    key: "Student1",
    name: "Aarav Sharma",
    email: "student@campusexam.demo",
    role: "Student",
    department: "Computer Science",
  },
  {
    key: "Student2",
    name: "Ananya Rao",
    email: "student2@campusexam.demo",
    role: "Student",
    department: "Computer Science",
  },
  {
    key: "Student3",
    name: "Ishaan Patil",
    email: "student3@campusexam.demo",
    role: "Student",
    department: "Computer Science",
  },
  {
    key: "Student4",
    name: "Diya Kulkarni",
    email: "student4@campusexam.demo",
    role: "Student",
    department: "Computer Science",
  },
  {
    key: "Student5",
    name: "Rohan Shetty",
    email: "student5@campusexam.demo",
    role: "Student",
    department: "Computer Science",
  },
];
const users = {};
for (const account of accounts) {
  const { key, ...fields } = account;
  users[key] = await User.findOneAndUpdate(
    { email: fields.email },
    { ...fields, passwordHash, active: true },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
}

const dept = await Department.findOneAndUpdate(
  { code: "CSE" },
  { name: "Computer Science and Engineering", code: "CSE", hod: users.HOD._id, active: true },
  { upsert: true, new: true, setDefaultsOnInsert: true }
);
const course = await Course.findOneAndUpdate(
  { code: "BE-CSE" },
  {
    name: "B.E. Computer Science and Engineering",
    code: "BE-CSE",
    department: dept._id,
    durationSemesters: 8,
    active: true,
  },
  { upsert: true, new: true, setDefaultsOnInsert: true }
);
const subjectSpecs = [
  ["Database Management Systems", "CS501", 5, 4],
  ["Design and Analysis of Algorithms", "CS502", 5, 4],
  ["Computer Networks", "CS503", 5, 3],
  ["Java Programming", "CS301", 3, 4],
  ["Operating Systems", "CS401", 4, 4],
];
const subjects = [];
for (const [name, code, semester, credits] of subjectSpecs) {
  subjects.push(
    await Subject.findOneAndUpdate(
      { code, course: course._id },
      { name, code, course: course._id, semester, credits, maxMarks: 100, passMarks: 35, active: true },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    )
  );
}
const semesterFiveSubjects = subjects.filter((subject) => subject.semester === 5);
for (let i = 0; i < semesterFiveSubjects.length; i++) {
  const teacher = users[`Teacher${(i % 3) + 1}`];
  const subject = semesterFiveSubjects[i];
  await FacultyAssignment.findOneAndUpdate(
    {
      teacher: teacher._id,
      subject: subject._id,
      course: course._id,
      semester: subject.semester,
      section: "A",
      academicYear: "2026-27",
    },
    {
      teacher: teacher._id,
      subject: subject._id,
      course: course._id,
      semester: subject.semester,
      section: "A",
      academicYear: "2026-27",
      assignedBy: users.Admin1._id,
      active: true,
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
}

const existingExamCount = await Exam.countDocuments();
if (!existingExamCount) {
  const exams = await Exam.insertMany([
    {
      title: "Database Management Systems",
      subject: "DBMS",
      scheduledAt: new Date(Date.now() + 86400000 * 2),
      durationMinutes: 90,
      status: "Scheduled",
      createdBy: users.Admin1._id,
      department: "Computer Science",
    },
    {
      title: "Object Oriented Programming",
      subject: "Java",
      scheduledAt: new Date(Date.now() + 86400000 * 5),
      durationMinutes: 120,
      status: "Scheduled",
      createdBy: users.Teacher1._id,
      department: "Computer Science",
    },
    {
      title: "Computer Networks",
      subject: "CN",
      scheduledAt: new Date(Date.now() - 86400000),
      durationMinutes: 90,
      status: "Completed",
      createdBy: users.Admin1._id,
      department: "Computer Science",
    },
  ]);
  await Result.create({
    student: users.Student1._id,
    exam: exams[2]._id,
    subject: "CN",
    marksObtained: 78,
    maxMarks: 100,
    status: "Published",
    publishedAt: new Date(),
  });
  await RevaluationWindow.create({
    title: "Semester Result Revaluation",
    exam: exams[2]._id,
    subjects: ["CN"],
    opensAt: new Date(Date.now() - 86400000),
    deadline: new Date(Date.now() + 86400000 * 7),
    fee: 0,
    status: "Open",
    createdBy: users.Admin1._id,
  });
}

console.log("Seed complete: 2 Admins, 1 HOD, 3 Teachers and 5 Students.");
console.log(
  "Demo password for all seeded accounts: Campus@123 (development only; change before production)."
);
console.log("Sample B.E. CSE course, semester subjects and teacher allocations for 2026-27 are ready.");
await mongoose.disconnect();
