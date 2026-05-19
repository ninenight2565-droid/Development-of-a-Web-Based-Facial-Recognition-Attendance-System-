process.env.TZ = 'Asia/Bangkok';
// server.js
// =========================
// Core & Third-party
// =========================
import express from "express";
import cors from "cors";
import path from "path";
import http from "http";
import { Server as SocketIOServer } from "socket.io";
import multer from "multer";

// =========================
// Controllers & Middleware
// =========================

// --- Admin Controllers ---
import {
  faculty_store,
  faculty_index,
  faculty_update,
  faculty_destroy,
} from "./Admin/faculty.js";

import {
  department_index,
  department_store,
  department_update,
  department_destroy,
} from "./Admin/department.js";

import {
  users_index,
  users_store,
  users_update,
  users_destroy,
  users_bulk,
} from "./Admin/user.js";

import { roles_index } from "./Admin/roles.js";

// --- Profile Controllers ---
import {
  profile_show,
  profile_update,
  upload_profile_photo,
} from "./Profile/Profile.js";

// --- Auth ---
import { authRequired } from "./auth/authMiddleware.js";
import { login } from "./auth/Login.js";

// --- Multer Upload Middleware ---
import { upload } from "./middleware/upload.js";

// --- Courses (Admin) ---
import {
  courses_index,
  courses_show,
  courses_store,
  courses_bulk_store,
  courses_delete,
  course_update,
  getInstructor,
} from "./Admin/courses.js";

// --- Instructor ---
import {
  getInstructorCourses,
  createClassroom,
} from "./Instructor/instructor.js";
import {getRoomCodeByClassroom , generateRoomCode} from "./Instructor/getRoomCodeByClassroom.js"
import {
  getInstructorClassrooms,
  search_students,
  schedule,
  getClassroomDetail,
  deleteClassroom
} from "./Instructor/classrooms.js";

import {
  classroom_members_add,
  getMembersClassroom,
  classroom_members_remove,
} from "./Instructor/classroomMembers.js";

import { getDate,  saveManualAttendance, getManualAttendanceAll } from "./Instructor/attendance.js"

// --- Students ---
import { getStudentDashboard } from "./Stduent/getStudentDashboard.js";
import {
  studentCourses,
  StudentsReport,
} from "./Stduent/studentCourses.js";

// --- Camera / Check-in ---
import { findClassroomByCode ,getCameraCheckinData} from "./camera/checkin.js";
import { checkAttendance } from "./camera/attendance.js";
import { getRealtimeAttendanceToday } from "./camera/realtimeAttendance.js";

// --- Face / Quality ---
import {
  proxyValidateFace,
  proxyRegisterFace,
} from "./faceQuality/faceController.js";

import {
  getTeacherDashboardOverview,
  getTeacherDashboardWeekly,
  getTeacherDashboardStudents,
  getTeacherDashboardSummary,
} from "./Instructor/Dashboard.js";
// =========================
// App & Server Setup
// =========================
const app = express();
const PORT = process.env.PORT || 4000;

// HTTP server สำหรับผูก Socket.IO
const server = http.createServer(app);

// =========================
// Socket.IO Setup
// =========================
export const io = new SocketIOServer(server, {
  cors: {
    origin: "*", // โปรดักชันควรระบุโดเมนจริง
    credentials: true,
  },
});

io.on("connection", (socket) => {
  console.log("✅ Socket connected:", socket.id);

  // Client จะส่ง classroomId มา join ห้อง
  socket.on("join-classroom", ({ classroomId }) => {
    const roomName = `classroom-${classroomId}`;
    socket.join(roomName);
    console.log(`🔔 Socket ${socket.id} joined room ${roomName}`);
  });

  socket.on("disconnect", () => {
    console.log("❌ Socket disconnected:", socket.id);
  });
});

// =========================
// Middleware
// =========================

// CORS
app.use(
  cors({
    origin: "*", // ถ้าจะล็อกโดเมนทีหลังค่อยมาแก้ตรงนี้
    credentials: true,
  })
);

// Body Parser
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Static file (รูปโปรไฟล์ / ไฟล์รูป)
app.use("/Image", express.static(path.resolve("Image")));

// =========================
// Routes
// =========================

// ---------- AUTH ----------
app.post("/login", login);

// ---------- ROLES ----------
app.get("/roles", roles_index);

// ---------- FACULTIES ----------
app.get("/faculties", authRequired, faculty_index);
app.post("/faculties_store", authRequired, faculty_store);
app.put("/faculties/:id", authRequired, faculty_update);
app.delete("/faculties/:id", authRequired, faculty_destroy);

// ---------- DEPARTMENTS ----------
app.get("/departments", authRequired, department_index);
app.post("/departments", authRequired, department_store);
app.put("/departments/:id", authRequired, department_update);
app.delete("/departments/:id", authRequired, department_destroy);

// ---------- USERS (Admin Only) ----------
app.get("/users", authRequired, users_index);
app.post("/users", authRequired, users_store);
app.put("/users/:id", authRequired, users_update);
app.delete("/users/:id", authRequired, users_destroy);
app.post("/users/bulk", authRequired, users_bulk);

// ---------- PROFILE ----------
// ดึงข้อมูลของ userId (ADMIN หรือ เจ้าของบัญชีเข้าได้)
app.get("/getUserProfile/:id", authRequired, profile_show);

// อัปเดตโปรไฟล์ตัวเอง
app.put("/profile_update", authRequired, profile_update);

// อัปโหลดรูปโปรไฟล์
app.post(
  "/profile/upload_profile_photo",
  authRequired,
  upload.single("photo"),
  upload_profile_photo
);

// ---------- COURSES (Admin) ----------
app.get("/admin/courses", authRequired, courses_index);
app.post("/admin/courses", authRequired, courses_store);
app.delete("/admin/courses/:id", authRequired, courses_delete);
app.put("/admin/courses/:id", authRequired, course_update);
app.post("/admin/courses/bulk", authRequired, courses_bulk_store);
app.get("/admin/courses/:course_id", authRequired, courses_show);
app.get("/admin/getInstructor", authRequired, getInstructor);

// =========================
// Instructor Zone
// =========================

// คอร์สที่อาจารย์สอน
app.get("/instructor/courses", authRequired, getInstructorCourses);

// สร้างชั้นเรียน
app.post(
  "/instructor/classroom/create",
  authRequired,
  createClassroom
);

// รายชื่อชั้นเรียนของอาจารย์
app.get(
  "/instructor/classrooms",
  authRequired,
  getInstructorClassrooms
);
app.get(
  "/instructor/classroom/:classroomId/code",
  authRequired,
  getRoomCodeByClassroom 
);
app.post(
  "/instructor/classroom/:classroomId/code",
  authRequired,
  generateRoomCode 
);

// ค้นหานักศึกษาเพื่อเพิ่มลงชั้นเรียน
app.get(
  "/instructor/students/search",
  authRequired,
  search_students
);

// จัดการสมาชิกในชั้น
app.post(
  "/instructor/classroom/:id/members/add",
  authRequired,
  classroom_members_add
);
app.get(
  "/instructor/classroom/:classroom_id/members",
  authRequired,
  getMembersClassroom
);
app.delete(
  "/instructor/classroom/:classroom_id/members/:student_id",
  authRequired,
  classroom_members_remove
);
app.delete('/instructor/classroom/:id', authRequired, deleteClassroom);

// ตั้งเวลาเรียน / เวลาเช็คชื่อ
app.put("/instructor/:id/schedule", authRequired, schedule);

// ดึงรายละเอียดห้องเรียน
app.get("/classrooms/:id", authRequired, getClassroomDetail);

// วันที่ที่เคยเช็คชื่อ (แบบเก่า)
app.put(
  "/instructor/classroom/:classroomId/attendance",
  authRequired,
  (req, res) => saveManualAttendance(req, res, io) // ✅ ส่ง io เข้าไปเป็น arg ที่ 3
);
app.get(
  "/instructor/dashboard/:instructorId/overview",
  authRequired,
  getTeacherDashboardOverview
);

app.get(
  "/instructor/dashboard/:instructorId/weekly",
  authRequired,
  getTeacherDashboardWeekly
);

app.get(
  "/instructor/dashboard/:instructorId/students",
  authRequired,
  getTeacherDashboardStudents
);

app.get(
  "/instructor/dashboard/:instructorId/summary",
  authRequired,
  getTeacherDashboardSummary
);

// =========================
// Attendance (Manual + Realtime)
// =========================

// ดึงวันที่ที่เคยเช็คชื่อแล้วของห้องนี้ (เวอร์ชันใหม่)
app.get(
  "/instructor/classroom/:classroomId/attendance/dates",
  authRequired,
  getDate
);

// ดึงรายชื่อ + attendance ของทุกวัน (ใช้กับ matrix + manual)
app.get(
  "/instructor/classroom/:classroomId/attendance",
  authRequired,
  getManualAttendanceAll
);

// ดึง attendance เฉพาะวัน (ถ้าอยากใช้ endpoint แยก ก็ยังมี getManualAttendance อยู่)
app.put(
  "/instructor/classroom/:classroomId/attendance",
  authRequired,
  (req, res) => saveManualAttendance(req, res, io)
);

// บันทึกการเช็คชื่อแบบ manual ทั้งห้อง
app.put(
  "/instructor/classroom/:classroomId/attendance",
  authRequired,
  saveManualAttendance
);

// =========================
// Students Zone
// =========================

app.get(
  "/students/:id/courses",
  authRequired,
  studentCourses
);

app.get(
  "/students/:studentId/classrooms/:classroomId/report",
  authRequired,
  StudentsReport
);

app.get(
  "/students/:studentId/dashboard",
  authRequired,
  getStudentDashboard
);

// =========================
// Face Quality / Register
// =========================
const faceStorage = multer.memoryStorage();
const faceUpload = multer({
  storage: faceStorage,
  limits: { fileSize: 5 * 1024 * 1024 }, // สูงสุด 5MB ต่อไฟล์
});

app.post(
  "/face/validate-image",
  authRequired,
  upload.single("image"),
  proxyValidateFace
);

app.post(
  "/face/register",
  authRequired,
  faceUpload.array("images", 3),
  proxyRegisterFace
);

// =========================
// Camera / Realtime Check-in
// =========================

// เช็คห้องเรียนจาก code (กล้อง)
app.post("/camera/checkin/by-code", findClassroomByCode);

// ดึงการเข้าเรียนวันนี้แบบ realtime (เช่น ใช้บนจอหน้าห้อง)
app.get(
  "/camera/classrooms/:classroomId/attendance-today",
  getRealtimeAttendanceToday
);
app.get(
  "/camera/checkin/:classroomId",
  getCameraCheckinData
);
// API เช็คชื่อด้วยภาพจากกล้อง (face recognition)
app.post(
  "/attendance/check",
  faceUpload.single("image"),
  checkAttendance
);

// =========================
// START SERVER (HTTP + Socket.IO)
// =========================
server.listen(PORT, "0.0.0.0", () => {
  console.log(`🚀 Server with Socket.IO running on port ${PORT}`);
});
