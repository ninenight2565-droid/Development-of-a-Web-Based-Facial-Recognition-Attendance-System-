// Student/studentDashboard.js
import { query } from "../db.js";

/**
 * GET /students/:studentId/dashboard
 * Dashboard นักศึกษา (โฟกัสเทอมล่าสุดของนักศึกษาคนนั้น)
 */
export const getStudentDashboard = async (req, res) => {
  const { studentId } = req.params;

  try {
    // 1) หาเทอมล่าสุด + summary รวมๆ
    const summarySql = `
      WITH latest_term AS (
        SELECT DISTINCT c.year, c.semester
        FROM enrollments e
        JOIN classrooms c ON e.classroom_id = c.classroom_id
        WHERE e.student_id = $1
        ORDER BY c.year DESC, c.semester DESC
        LIMIT 1
      ),
      base AS (
        SELECT
          e.classroom_id,
          a.id       AS attendance_id,
          a.status
        FROM enrollments e
        JOIN classrooms c ON e.classroom_id = c.classroom_id
        JOIN latest_term lt
          ON lt.year = c.year AND lt.semester = c.semester
        LEFT JOIN attendance a
          ON a.enrollment_id = e.id
        WHERE e.student_id = $1
      )
      SELECT
        (SELECT year FROM latest_term)     AS academic_year,
        (SELECT semester FROM latest_term) AS semester,
        COUNT(DISTINCT classroom_id)       AS total_courses,
        COUNT(attendance_id)               AS total_sessions,
        COUNT(*) FILTER (WHERE status = 'Present') AS total_present,
        COUNT(*) FILTER (WHERE status = 'late')    AS total_late,
        COUNT(*) FILTER (WHERE status = 'absent')  AS total_absent
      FROM base;
    `;

    const summaryResult = await query(summarySql, [studentId]);
    const summaryRow = summaryResult.rows[0];

    // ยังไม่เคยลงทะเบียนเลย / ไม่มีเทอม
    if (!summaryRow || summaryRow.academic_year == null) {
      return res.json({
        message: "ยังไม่มีข้อมูลการลงทะเบียน / การเข้าเรียนของนักศึกษาคนนี้",
        data: {
          summary: null,
          courses: [],
          recentAttendance: [],
        },
      });
    }

    const academicYear = summaryRow.academic_year;
    const semester = summaryRow.semester;

    const totalCourses = Number(summaryRow.total_courses) || 0;
    const totalSessions = Number(summaryRow.total_sessions) || 0;
    const totalPresent = Number(summaryRow.total_present) || 0;
    const totalLate = Number(summaryRow.total_late) || 0;
    const totalAbsent = Number(summaryRow.total_absent) || 0;

    const attendancePercent =
      totalSessions > 0
        ? Math.round(((totalPresent + totalLate) * 100) / totalSessions)
        : 0;

    const summary = {
      academicYear,
      semester,
      totalCourses,
      totalSessions,
      totalPresent,
      totalLate,
      totalAbsent,
      attendancePercent,
    };

    // 2) สรุปเป็นรายวิชาในเทอมล่าสุด
    const coursesSql = `
      SELECT
        c.classroom_id,
        c.course_id,
        co.course_name,
        c.section,
        c.year,
        c.semester,
        COUNT(a.id) AS total_sessions,
        COUNT(*) FILTER (WHERE a.status = 'present') AS present,
        COUNT(*) FILTER (WHERE a.status = 'late')    AS late,
        COUNT(*) FILTER (WHERE a.status = 'absent')  AS absent
      FROM enrollments e
      JOIN classrooms c ON e.classroom_id = c.classroom_id
      JOIN courses    co ON c.course_id = co.course_id
      LEFT JOIN attendance a ON a.enrollment_id = e.id
      WHERE e.student_id = $1
        AND c.year = $2
        AND c.semester = $3
      GROUP BY
        c.classroom_id,
        c.course_id,
        co.course_name,
        c.section,
        c.year,
        c.semester
      ORDER BY
        c.course_id,
        c.section;
    `;

    const coursesResult = await query(coursesSql, [
      studentId,
      academicYear,
      semester,
    ]);

    const courses = coursesResult.rows.map((row) => {
      const totalSessions = Number(row.total_sessions) || 0;
      const present = Number(row.present) || 0;
      const late = Number(row.late) || 0;
      const absent = Number(row.absent) || 0;

      const attendancePercent =
        totalSessions > 0
          ? Math.round(((present + late) * 100) / totalSessions)
          : 0;

      return {
        classroomId: row.classroom_id,
        courseId: row.course_id,
        courseName: row.course_name,
        section: row.section,
        academicYear: row.year,
        semester: row.semester,
        totalSessions,
        present,
        late,
        absent,
        attendancePercent,
      };
    });

    // 3) รายการเข้าเรียนล่าสุด (ใช้แสดงใน table "กิจกรรมล่าสุด" บน Dashboard)
    const recentSql = `
      SELECT
        a.id,
        a.date,
        a."time",
        a.status,
        c.classroom_id,
        c.course_id,
        co.course_name,
        c.section
      FROM attendance a
      JOIN enrollments e ON a.enrollment_id = e.id
      JOIN classrooms c  ON e.classroom_id = c.classroom_id
      JOIN courses co    ON c.course_id = co.course_id
      WHERE e.student_id = $1
        AND c.year = $2
        AND c.semester = $3
      ORDER BY a.date DESC, a."time" DESC
      LIMIT 10;
    `;

    const recentResult = await query(recentSql, [
      studentId,
      academicYear,
      semester,
    ]);

    const recentAttendance = recentResult.rows.map((row) => {
      const dateStr = row.date
        ? row.date.toISOString().split("T")[0]
        : null;

      const timeStr = row.time ? row.time.toString().slice(0, 8) : null;

      return {
        id: row.id,
        date: dateStr,          // "2025-11-18"
        time: timeStr,          // "09:00:00"
        status: row.status,     // present | late | absent
        classroomId: row.classroom_id,
        courseId: row.course_id,
        courseName: row.course_name,
        section: row.section,
      };
    });
    
    // 4) ส่งกลับให้ React Dashboard ใช้ได้เลย
    return res.json({
      message: "ดึงข้อมูลแดชบอร์ดนักศึกษาสำเร็จ",
      data: {
        summary,
        courses,
        recentAttendance,
      },
    });
  } catch (err) {
    console.error("get student dashboard error:", err);
    return res.status(500).json({
      message: "ไม่สามารถดึงข้อมูลแดชบอร์ดได้",
    });
  }
};
