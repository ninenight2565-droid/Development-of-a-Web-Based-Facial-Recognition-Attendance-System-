// Instructor/attendance.js
import { query } from "../db.js";

// ======================
// Helper: normalize date
// ======================
const normalizeDate = (value) => {
  if (!value) return null;
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return value;
  }
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString("sv-SE"); // YYYY-MM-DD
};

// =====================================================
// GET /instructor/classroom/:classroomId/attendance/dates
// ดึง "รายการวันที่" ที่เคยมีการเช็คชื่อแล้วของห้องนี้
// =====================================================
export const getDate = async (req, res) => {
    console.log('ทดสอบ');
  const classroomId = req.params.classroomId || req.params.id;

  
  try {
    const sql = `
      SELECT DISTINCT a.date::date AS date
      FROM attendance a
      JOIN enrollments e
        ON a.enrollment_id = e.id
      WHERE e.classroom_id = $1
      ORDER BY a.date::date;
    `;

    const result = await query(sql, [classroomId]);

    const dates = result.rows
      .map((row) => normalizeDate(row.date))
      .filter((d) => !!d);

    return res.json({
      message: "success",
      data: dates,
    });
  } catch (err) {
    console.error("GET /attendance/dates error:", err);
    return res.status(500).json({
      message: "ไม่สามารถดึงวันที่การเข้าเรียนได้",
      error: err.message,
    });
  }
};

// =====================================================
// GET /instructor/classroom/:classroomId/attendance
// ดึงทุกวัน ทุกคน ของห้องนี้ (ใช้กับ matrix ฝั่งครู)
// =====================================================
export const getManualAttendanceAll = async (req, res) => {
  const classroomId = req.params.classroomId || req.params.id;

  try {
    const sql = `
      SELECT
        e.id        AS enrollment_id,
        u.user_id   AS student_id,
        u.full_name AS student_name,
        a.date::date AS date,           -- อาจเป็น null ถ้ายังไม่เคยเช็ค
        a.status,
        a."time"
      FROM enrollments e
      JOIN users u
        ON e.student_id = u.user_id
      LEFT JOIN attendance a
        ON a.enrollment_id = e.id
      WHERE e.classroom_id = $1
      ORDER BY u.user_id, a.date;
    `;

    const result = await query(sql, [classroomId]);

    return res.json({
      message: "success",
      data: result.rows,
    });
  } catch (err) {
    console.error("GET /attendance/all error:", err);
    return res.status(500).json({
      message: "ไม่สามารถดึงข้อมูลการเข้าเรียนทั้งหมดได้",
      error: err.message,
    });
  }
};

// =====================================================
// GET /instructor/classroom/:classroomId/attendance/by-date?date=YYYY-MM-DD
// (ถ้าจะใช้ดึงเฉพาะวันเดียว)
// =====================================================
export const getManualAttendance = async (req, res) => {
  const classroomId = req.params.classroomId || req.params.id;
  const { date } = req.query;

  if (!date) {
    return res.status(400).json({
      message: "กรุณาระบุ date ใน query เช่น ?date=2025-11-27",
    });
  }

  try {
    const sql = `
      SELECT
        e.id        AS enrollment_id,
        u.user_id   AS student_id,
        u.full_name AS student_name,
        $2::date    AS date,
        a.status,
        a."time"
      FROM enrollments e
      JOIN users u
        ON e.student_id = u.user_id
      LEFT JOIN attendance a
        ON a.enrollment_id = e.id
       AND a.date::date = $2::date
      WHERE e.classroom_id = $1
      ORDER BY u.user_id;
    `;

    const result = await query(sql, [classroomId, date]);

    return res.json({
      message: "success",
      data: result.rows,
    });
  } catch (err) {
    console.error("GET /attendance/by-date error:", err);
    return res.status(500).json({
      message: "ไม่สามารถดึงข้อมูลการเข้าเรียนของวันดังกล่าวได้",
      error: err.message,
    });
  }
};

// =====================================================
// PUT /instructor/classroom/:classroomId/attendance
// บันทึกการเช็คชื่อแบบ manual ทั้งห้อง (UPSERT)
// *** รองรับ Socket.IO: รับ ioInstance เป็นอาร์กิวเมนต์ที่ 3 (optional) ***
//
// body: { date, items: [{ enrollment_id, status, time }, ...] }
//
// ตาราง attendance ต้องมี UNIQUE (enrollment_id, date)
//
//   ALTER TABLE attendance
//   ADD CONSTRAINT attendance_enrollment_date_unique
//   UNIQUE (enrollment_id, date);
// =====================================================
export const saveManualAttendance = async (req, res, ioInstance) => {
  const classroomId = req.params.classroomId || req.params.id;
  const { date, items } = req.body;

  if (!date || !Array.isArray(items)) {
    return res.status(400).json({
      message: "กรุณาส่ง date และ items ให้ถูกต้อง",
    });
  }

  try {
    const upsertSql = `
      INSERT INTO attendance (enrollment_id, date, status, "time")
      VALUES ($1, $2, $3, $4)
      ON CONFLICT (enrollment_id, date)
      DO UPDATE
        SET status = EXCLUDED.status,
            "time" = EXCLUDED."time";
    `;

    let updatedCount = 0;

    for (const item of items) {
      const { enrollment_id, status, time } = item;

      if (!enrollment_id) continue;

      const normalizedStatus = (status || "absent").toLowerCase();

      await query(upsertSql, [
        enrollment_id,
        date,
        normalizedStatus,
        time || null,
      ]);

      updatedCount++;
    }

    // 🔔 ถ้ามีการส่ง ioInstance มาจาก server.js → แจ้งทุก client ในห้องนั้น
    if (ioInstance) {
      const roomName = `classroom-${classroomId}`;
      ioInstance.to(roomName).emit("attendance-updated", {
        classroomId,
        date,
        updated_count: updatedCount,
      });
    }

    return res.json({
      message: "success",
      date,
      updated_count: updatedCount,
    });
  } catch (err) {
    console.error("PUT /attendance error:", err);
    return res.status(500).json({
      message: "ไม่สามารถบันทึกข้อมูลการเข้าเรียนได้",
      error: err.message,
    });
  }
};
