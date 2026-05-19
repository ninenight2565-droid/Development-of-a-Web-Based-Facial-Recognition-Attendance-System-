// Camera/realtimeAttendance.js
import { query } from "../db.js";

/**
 * GET /camera/classrooms/:classroomId/attendance-today
 * ดึงรายชื่อนักศึกษาในห้อง + สถานะเช็คชื่อของ "วันนี้"
 */
export const getRealtimeAttendanceToday = async (req, res) => {
    try {
      
        
        const rawCode =
            req.params.classroomId || req.params.code || req.query.code || "";
        const code = rawCode.trim();

        if (!code) {
            return res.status(400).json({
                message: "กรุณาระบุรหัสวิชา / โค้ดห้องเรียน",
            });
        }

        // ------------------------------------------------------------------
        // 1) หา classroom จาก code (เหมือนเดิม)
        // ------------------------------------------------------------------
        const classroomSql = `
            SELECT 
                c.classroom_id,
                c.code,
                c.section,
                c.year,
                c.semester,
                c.course_id,
                crs.course_id AS course_code,
                crs.course_name
            FROM classrooms c
            LEFT JOIN courses crs ON crs.course_id = c.course_id
            WHERE c.code = $1
            LIMIT 1;
        `;

        const classroomResult = await query(classroomSql, [code]);

        if (classroomResult.rowCount === 0) {
            return res.status(404).json({
                message: "ไม่พบห้องเรียนสำหรับรหัสนี้ กรุณาตรวจสอบอีกครั้ง",
            });
        }

        const classroom = classroomResult.rows[0];
        const classroomId = classroom.classroom_id;

        // ------------------------------------------------------------------
        // 2) ดึงรายชื่อนักศึกษา + สถานะเช็คชื่อ (แก้ไขส่วนนี้)
        // ------------------------------------------------------------------
        
        // สร้างวันที่ปัจจุบันในรูปแบบ YYYY-MM-DD (เพื่อใช้เทียบกับ Database)
        // หมายเหตุ: การใช้ new Date() จะเป็นเวลา Server ถ้า Server เป็น UTC อาจจะต้องบวก Timezone
        // แต่ถ้ารัน Local ในไทยปกติจะใช้ได้เลย หรือใช้ CURRENT_DATE ใน SQL ก็ได้
        const now = new Date();
        const year = now.getFullYear();
        const month = String(now.getMonth() + 1).padStart(2, '0');
        const day = String(now.getDate()).padStart(2, '0');
        const todayStr = `${year}-${month}-${day}`; 

        const studentsSql = `
            SELECT
                e.id           AS enrollment_id,
                e.classroom_id AS classroom_id,
                e.student_id   AS student_id,
                u.full_name    AS full_name,
                u.email        AS email,
                up.file_path   AS profile_image,
                
                -- เพิ่มฟิลด์จากตาราง attendance
                a.status       AS status,
                a.time         AS checkin_time

            FROM enrollments e
            JOIN users u 
                ON u.user_id = e.student_id
            LEFT JOIN user_photos up 
                ON up.user_id = u.user_id 
                AND up.is_primary = true
            
            -- JOIN ตาราง attendance โดยเช็คว่าเป็น enrollment_id เดียวกัน และเป็นวันที่ "วันนี้"
            LEFT JOIN attendance a 
                ON a.enrollment_id = e.id 
                AND a.date = $2  -- เทียบกับวันที่ที่เราส่งเข้าไป

            WHERE e.classroom_id = $1
            ORDER BY e.student_id;
        `;

        // ส่ง classroomId ($1) และ todayStr ($2) เข้าไปใน Query
        const studentsResult = await query(studentsSql, [classroomId, todayStr]);

        return res.json({
            message: "ดึงรายชื่อนักศึกษาและสถานะเช็คชื่อสำเร็จ",
            data: {
                classroom,
                students: studentsResult.rows,
                date: todayStr // ส่งวันที่กลับไปบอก Frontend ด้วย
            },
        });

    } catch (err) {
        console.error("getCameraStudents error:", err);
        return res.status(500).json({
            message: "ไม่สามารถดึงรายชื่อนักศึกษาได้",
        });
    }
};