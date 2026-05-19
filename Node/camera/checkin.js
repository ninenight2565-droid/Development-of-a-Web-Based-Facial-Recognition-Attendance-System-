// Camera/checkin.js
import { query } from "../db.js";



export const findClassroomByCode = async (req, res) => {
  try {
    // รองรับหลายแบบ: body, query, params
    const rawCode =
      (req.body && (req.body.room_code || req.body.code)) ||
      req.query?.room_code ||
      req.query?.code ||
      req.params?.roomCode ||   // ถ้า route เป็น /camera/checkin/:roomCode
      req.params?.code ||       // หรือ /camera/checkin/:code
      "";

    const code = String(rawCode).trim().toUpperCase();

    if (!code) {
      return res.status(400).json({
        ok: false,
        message: "กรุณาระบุรหัสห้องเรียน (room code)",
      });
    }

    const sql = `
      SELECT 
        c.classroom_id,
        c.course_id,
        c.section,
        c.year,
        c.semester,
        c."Start" AS start_time,
        c."Late"  AS late_time,
        c."End"   AS end_time,
        crs.course_name,
        cc.room_code
      FROM classroom_codes cc
      JOIN classrooms c
        ON cc.classroom_id = c.classroom_id
      LEFT JOIN courses crs
        ON crs.course_id = c.course_id
      WHERE UPPER(cc.room_code) = UPPER($1)
        AND cc.is_active = TRUE
        AND (cc.expires_at IS NULL OR cc.expires_at > NOW())
      LIMIT 1;
    `;

    const result = await query(sql, [code]);

    if (!result || result.rowCount === 0) {
      return res.status(404).json({
        ok: false,
        message: "รหัสห้องเรียนไม่ถูกต้อง หรือหมดอายุแล้ว",
      });
    }

    const row = result.rows[0];

    return res.json({
      ok: true,
      message: "พบห้องเรียนตามรหัสที่ระบุ",
      data: {
        classroom_id: row.classroom_id,
        room_code: row.room_code,
        course_id: row.course_id,
        course_name: row.course_name,
        section: row.section,
        academic_year: row.year,
        semester: row.semester,
        start_time: row.start_time,
        late_time: row.late_time,
        end_time: row.end_time,
      },
    });
  } catch (err) {
    console.error("findClassroomByCode error:", err);
    return res.status(500).json({
      ok: false,
      message: "ไม่สามารถค้นหาห้องเรียนจากรหัสห้องได้",
    });
  }
};


/**
 * GET /camera/checkin/:classroomId
 * ใช้ในหน้า CameraCheckinPage เพื่อดึง:
 * - ข้อมูลห้องเรียน
 * - รายชื่อนักศึกษาทั้งห้อง + สถานะของ "วันนี้"
 */
export const getCameraCheckinData = async (req, res) => {
  // รับค่าจาก params (สมมติว่าเป็น room_code ตาม logic SQL ของคุณ)
  const { classroomId: roomCodeParam } = req.params; 
  console.log("Room Code received:", roomCodeParam);

  try {
    if (!roomCodeParam) {
      return res.status(400).json({
        message: "ไม่พบข้อมูลรหัสห้อง (Room Code) ใน URL",
      });
    }

    // ---------- 0) ค้นหา classroom_id ที่แท้จริงจาก room_code ----------
    const findIdSql = `
        SELECT classroom_id 
        FROM classroom_codes
        WHERE room_code = $1
        ORDER BY id ASC
        LIMIT 1
    `;
    
    // [FIX 1] ใส่ [] ครอบ parameter
    const findIdResult = await query(findIdSql, [roomCodeParam]); 

    // [FIX 2] เช็คว่าเจอหรือไม่ และดึงค่า ID ออกมาจาก rows
    if (findIdResult.rowCount === 0) {
        return res.status(404).json({
            message: "ไม่พบรหัสห้องเรียนนี้ในระบบ (Invalid Room Code)",
        });
    }

    // [FIX 3] ดึง ID จริงๆ ออกมาใช้ (ไม่ใช่ใช้ object result)
    const realClassroomId = findIdResult.rows[0].classroom_id;
    console.log("Real Classroom ID:", realClassroomId);


    // ---------- 1) ดึงข้อมูลห้องเรียน ----------
    const classroomSql = `
      SELECT 
        c.classroom_id,
        c.course_id,
        c.section,
        c.year,
        c.semester,
        c."Start" AS start_time,
        c."Late"  AS late_time,
        c."End"   AS end_time,
        crs.course_name
      FROM classrooms c
      LEFT JOIN courses crs
        ON crs.course_id = c.course_id
      WHERE c.classroom_id = $1
      LIMIT 1;
    `;

    // ส่ง realClassroomId ที่ดึงมาได้
    const classroomResult = await query(classroomSql, [realClassroomId]);

    if (classroomResult.rowCount === 0) {
      return res.status(404).json({
        message: "ไม่พบข้อมูลห้องเรียน (Classroom Not Found)",
      });
    }

    const c = classroomResult.rows[0];
    const classroomInfo = {
      classroom_id: c.classroom_id,
      course_id: c.course_id,
      course_name: c.course_name,
      section: c.section,
      year: c.year,
      semester: c.semester,
      start_time: c.start_time,
      late_time: c.late_time,
      end_time: c.end_time,
    };

    // ---------- 2) ดึงรายชื่อนักศึกษา + สถานะวันนี้ ----------
    const studentsSql = `
      WITH today_attendance AS (
        SELECT 
          a.enrollment_id,
          a.status,
          a.time
        FROM attendance a
        WHERE a.date = CURRENT_DATE
      )
      SELECT
        e.id           AS enrollment_id,
        e.student_id   AS student_id,
        u.full_name    AS full_name,
        COALESCE(ta.status, 'absent') AS status,
        ta.time        AS time
      FROM enrollments e
      JOIN users u
        ON u.user_id = e.student_id
      LEFT JOIN today_attendance ta
        ON ta.enrollment_id = e.id
      WHERE e.classroom_id = $1
      ORDER BY e.student_id;
    `;

    const studentsResult = await query(studentsSql, [realClassroomId]);

    const students = studentsResult.rows.map((row) => ({
      enrollment_id: row.enrollment_id,
      student_id: row.student_id,
      full_name: row.full_name,
      status: row.status || "absent",
      time: row.time,
    }));

    const today = new Date().toISOString().slice(0, 10);

    return res.json({
      data: {
        date: today,
        classroom: classroomInfo,
        students,
      },
    });

  } catch (err) {
    console.error("getCameraCheckinData error:", err);
    return res.status(500).json({
      message: "เกิดข้อผิดพลาดในการโหลดข้อมูลเช็คชื่อ (Internal Server Error)",
    });
  }
};