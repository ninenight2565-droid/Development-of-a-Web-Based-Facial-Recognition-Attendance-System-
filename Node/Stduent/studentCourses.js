// routes/studentCourses.routes.js

import { query } from "../db.js";



/**
 * GET /students/:studentId/courses
 * คืนรายวิชาที่นักศึกษาลงทะเบียนไว้
 * จัดกลุ่มตามปีการศึกษา (year) และภาคเรียน (semester)
 *
 * รูปแบบ response:
 * [
 *   {
 *     academicYear: 2568,
 *     semester: 1,
 *     isCurrent: true,
 *     courses: [
 *       {
 *         classroomId: 1,
 *         courseId: "CS102",
 *         courseName: "Computer Programming I",
 *         section: "1",
 *         instructorId: "651102064128",
 *         instructorName: "อาจารย์ ...",
 *       },
 *       ...
 *     ]
 *   },
 *   ...
 * ]
 */
export const studentCourses = async (req, res) => {
    const { id } = req.params;
  console.log(id);
  
  console.log(req.params);
    try {
        const sql = `
  SELECT
    cl.classroom_id          AS "classroomId",
    cl.year                  AS "academicYear",
    cl.semester              AS "semester",
    cl.section               AS "section",
    cl.instructor_id         AS "instructorId",
    cl."Start"               AS "startTime",   -- เวลาเริ่มเรียน
    cl."End"                 AS "endTime",     -- เวลาสิ้นสุด
    cl."Late"                AS "lateTime",    -- เกณฑ์มาสาย
    c.course_id              AS "courseId",
    c.course_name            AS "courseName",
    u.full_name              AS "instructorName"
  FROM enrollments e
  JOIN classrooms cl
    ON e.classroom_id = cl.classroom_id
  JOIN courses c
    ON cl.course_id = c.course_id
  LEFT JOIN users u
    ON cl.instructor_id = u.user_id
  WHERE e.student_id = $1
  ORDER BY cl.year DESC, cl.semester DESC, c.course_id ASC;
`;

 

        const { rows } = await query(sql, [id]);
 
        // ถ้าไม่เจอรายวิชาเลย
        if (!rows || rows.length === 0) {
            return res.json({
                message: "ไม่พบรายวิชาที่ลงทะเบียน",
                data: [],
            });
        }

        // ===== จัดกลุ่มตาม year + semester ในฝั่ง Node =====
        const termMap = new Map();

        for (const row of rows) {
            const key = `${row.academicYear}-${row.semester}`;
            if (!termMap.has(key)) {
                termMap.set(key, {
                    academicYear: row.academicYear,
                    semester: row.semester,
                    isCurrent: false, // จะ mark ทีหลัง
                    courses: [],
                });
            }
            termMap.get(key).courses.push({
                classroomId: row.classroomId,
                courseId: row.courseId,
                courseName: row.courseName,
                section: row.section,
                instructorId: row.instructorId,
                instructorName: row.instructorName || null,
                startTime: row.startTime,   // เวลาเรียนเริ่ม
                endTime: row.endTime,       // เวลาเรียนจบ
                lateTime: row.lateTime      // เกณฑ์มาสาย
            });
        }

        // แปลง Map → Array
        const termGroups = Array.from(termMap.values());

        // ===== mark เทอมล่าสุดเป็น current (ปีมากสุด + ภาคเรียนมากสุด) =====
        let maxYear = -Infinity;
        let maxSemester = -Infinity;

        for (const term of termGroups) {
            if (
                term.academicYear > maxYear ||
                (term.academicYear === maxYear && term.semester > maxSemester)
            ) {
                maxYear = term.academicYear;
                maxSemester = term.semester;
            }
        }

        for (const term of termGroups) {
            if (term.academicYear === maxYear && term.semester === maxSemester) {
                term.isCurrent = true;
            }
        }

        return res.json({
            message: "ดึงข้อมูลรายวิชาสำเร็จ",
            data: termGroups,
        });
    } catch (err) {
        console.error("get student courses error:", err);
        return res.status(500).json({
            message: "ไม่สามารถดึงข้อมูลรายวิชาได้",
            error: err.message,
        });
    }
}


export const StudentsReport = async (req, res) => {
    try {
        const { studentId, classroomId } = req.params;

        // classroomId ใน URL ต้องเป็นเลข เช่น 1, 2 (ไม่ใช่ CS102)
        const classroomIdInt = parseInt(classroomId, 10);
        if (Number.isNaN(classroomIdInt)) {
            return res.status(400).json({
                message:
                    "classroomId ต้องเป็นตัวเลข (เช่น 1, 2) ไม่ใช่รหัสวิชาเช่น CS102",
            });
        }
      
        // 1) ดึงข้อมูลรายวิชา + ห้องเรียน (classrooms + courses + users)
        const courseSql = `
      SELECT
        cl.classroom_id        AS "classroomId",
        cl.year                AS "academicYear",
        cl.semester            AS "semester",
        cl.section             AS "section",
        cl.course_id           AS "courseCode",
        c.course_name          AS "courseName",
        cl.instructor_id       AS "instructorId",
        u.full_name            AS "instructorName",
        cl."Start"             AS "startTime",
        cl."End"               AS "endTime",
        cl."Late"              AS "lateTime"
      FROM classrooms cl
      LEFT JOIN courses c
        ON cl.course_id = c.course_id
      LEFT JOIN users u
        ON cl.instructor_id = u.user_id
      WHERE cl.classroom_id = $1
      LIMIT 1;
    `;

        const courseResult = await query(courseSql, [classroomIdInt]);

        if (courseResult.rows.length === 0) {
            return res.status(404).json({ message: "ไม่พบห้องเรียนนี้" });
        }

        const c = courseResult.rows[0];

        const course = {
            code: c.courseCode, // เช่น CS102
            name: c.courseName,
            section: c.section,
            academicYear: c.academicYear,
            semester: c.semester,
            instructor: c.instructorName || null,
        };

        // 2) หา enrollment ของ "นักศึกษาคนนี้" ในห้องนี้
        const enrollSql = `
      SELECT id
      FROM enrollments
      WHERE classroom_id = $1
        AND student_id = $2
      LIMIT 1;
    `;
        const enrollResult = await query(enrollSql, [classroomIdInt, studentId]);

        if (enrollResult.rows.length === 0) {
            return res.status(404).json({
                message: "ยังไม่มีการลงทะเบียนในห้องเรียนนี้สำหรับนักศึกษาคนนี้",
            });
        }

        const enrollmentId = enrollResult.rows[0].id;

        // 3) summary การเข้าเรียนจาก attendance (อิง enrollment_id)
        const summarySql = `
      SELECT
        COUNT(*)::int                                             AS "totalSessions",
        COUNT(*) FILTER (WHERE a.status = 'present')::int        AS "present",
        COUNT(*) FILTER (WHERE a.status = 'late')::int           AS "late",
        COUNT(*) FILTER (WHERE a.status = 'absent')::int         AS "absent"
      FROM attendance a
      WHERE a.enrollment_id = $1;
    `;
        const summaryResult = await query(summarySql, [enrollmentId]);

        const s =
            summaryResult.rows[0] || {
                totalSessions: 0,
                present: 0,
                late: 0,
                absent: 0,
            };

        const summary = {
            totalSessions: s.totalSessions,
            present: s.present,
            late: s.late,
            absent: s.absent,
            minRequiredPercent: 80, // fix ไว้ก่อน
        };

        // 4) รายการเข้าเรียนรายครั้ง (sessions)
        const sessionsSql = `
      SELECT
        ROW_NUMBER() OVER (ORDER BY a.date, a."time")              AS "sessionNo",
        to_char(a.date, 'YYYY-MM-DD')                              AS "date",
        CASE
          WHEN cl."Start" IS NOT NULL AND cl."End" IS NOT NULL THEN
            to_char(cl."Start", 'HH24:MI') || '–' ||
            to_char(cl."End", 'HH24:MI')
          ELSE
            '-'
        END                                                        AS "timeRange",
        COALESCE(to_char(a."time", 'HH24:MI:SS'), '-')             AS "checkInTime",
        a.status                                                   AS "status",
        ''                                                         AS "note"
      FROM attendance a
      JOIN enrollments e
        ON a.enrollment_id = e.id
      JOIN classrooms cl
        ON e.classroom_id = cl.classroom_id
      WHERE a.enrollment_id = $1
      ORDER BY a.date, a."time";
    `;

        const sessionsResult = await query(sessionsSql, [enrollmentId]);
        const sessions = sessionsResult.rows || [];

        return res.json({
            message: "ดึงรายงานรายวิชาสำเร็จ",
            data: {
                course,
                summary,
                sessions,
            },
        });
    } catch (err) {
        console.error("get student course report error:", err);
        return res.status(500).json({
            message: "ไม่สามารถดึงรายงานรายวิชาได้",
            error: err.message,
        });
    }
};