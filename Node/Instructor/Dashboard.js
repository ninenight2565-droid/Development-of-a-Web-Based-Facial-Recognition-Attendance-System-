// controllers/teacherDashboardController.js
import db from "../db.js";

/**
 * CTE พื้นฐาน: เทอมปัจจุบัน + ห้อง + enrollments ของอาจารย์
 */
const currentTermCTE = `
  current_term AS (
    SELECT year, semester
    FROM classrooms
    WHERE instructor_id = $1
    ORDER BY year DESC, semester DESC
    LIMIT 1
  ),
  teacher_classrooms AS (
    SELECT c.classroom_id, c.course_id, c.section
    FROM classrooms c
    JOIN current_term t
      ON c.year = t.year
     AND c.semester = t.semester
    WHERE c.instructor_id = $1
  ),
  teacher_enrollments AS (
    SELECT e.id, e.student_id, e.classroom_id
    FROM enrollments e
    JOIN teacher_classrooms tc ON tc.classroom_id = e.classroom_id
  )
`;

/**
 * GET /api/instructor/dashboard/:instructorId/overview
 * - students           = จำนวนนักศึกษาที่สอนทั้งหมด (ไม่ซ้ำ)
 * - attendanceToday    = นักที่มี status present/late วันนี้ (ในห้องที่มีเรียนวันนี้)
 * - absentToday        = นักที่ status = absent หรือไม่มีแถวเลย วันนี้ (ในห้องที่มีเรียนวันนี้)
 * - averageRate        = % มาเรียน (present+late) / ช่องทั้งหมด (expected slots) ทั้งเทอม
 */
export const getTeacherDashboardOverview = async (req, res) => {
  const { instructorId } = req.params;

  try {
    const sql = `
      WITH
      ${currentTermCTE},

      -- เทอมทั้งหมด: สร้าง expected slots สำหรับทุกวัน-ทุกห้องที่เคยมีบันทึก
      term_sessions AS (
        SELECT DISTINCT
          te.classroom_id,
          a.date::date AS date
        FROM attendance a
        JOIN teacher_enrollments te ON te.id = a.enrollment_id
      ),
      term_slots AS (
        SELECT
          ts.classroom_id,
          ts.date,
          te.id AS enrollment_id,
          te.student_id
        FROM term_sessions ts
        JOIN teacher_enrollments te ON te.classroom_id = ts.classroom_id
      ),
      term_stats AS (
        SELECT
          COUNT(DISTINCT ts.student_id) AS total_students,
          COUNT(*) AS total_slots,
          SUM(
            CASE
              WHEN lower(COALESCE(a.status, '')) IN ('present','late')
              THEN 1 ELSE 0
            END
          ) AS present_slots
        FROM term_slots ts
        LEFT JOIN attendance a
          ON a.enrollment_id = ts.enrollment_id
         AND a.date = ts.date
      ),

      -- วันนี้: ใช้เฉพาะห้องที่มีคนถูกบันทึกวันนี้ (แปลว่ามีเรียนวันนี้)
      todays_sessions AS (
        SELECT DISTINCT
          te.classroom_id
        FROM attendance a
        JOIN teacher_enrollments te ON te.id = a.enrollment_id
        WHERE a.date = CURRENT_DATE
      ),
      expected_today AS (
        SELECT
          te.id AS enrollment_id,
          te.student_id
        FROM teacher_enrollments te
        JOIN todays_sessions s ON s.classroom_id = te.classroom_id
      ),
      stats_today AS (
        SELECT
          COUNT(DISTINCT et.student_id) AS todays_students,
          SUM(
            CASE
              WHEN lower(COALESCE(a.status, '')) IN ('present','late')
              THEN 1 ELSE 0
            END
          ) AS present_today,
          SUM(
            CASE
              WHEN a.enrollment_id IS NULL
                   OR lower(a.status) = 'absent'
              THEN 1 ELSE 0
            END
          ) AS absent_today
        FROM expected_today et
        LEFT JOIN attendance a
          ON a.enrollment_id = et.enrollment_id
         AND a.date = CURRENT_DATE
      )

      SELECT
        COALESCE(ts.total_students, 0) AS students,
        COALESCE(st.present_today, 0)  AS "attendanceToday",
        COALESCE(st.absent_today, 0)   AS "absentToday",
        CASE
          WHEN ts.total_slots > 0
            THEN ROUND(100.0 * ts.present_slots / ts.total_slots, 1)
          ELSE 0
        END AS "averageRate"
      FROM term_stats ts
      CROSS JOIN stats_today st;
    `;

    const { rows } = await db.query(sql, [instructorId]);

    if (rows.length === 0) {
      return res.json({
        students: 0,
        attendanceToday: 0,
        absentToday: 0,
        averageRate: 0,
      });
    }

    return res.json(rows[0]);
  } catch (err) {
    console.error("getTeacherDashboardOverview error:", err);
    return res.status(500).json({
      message: "ไม่สามารถดึงข้อมูล overview ได้",
    });
  }
};

/**
 * GET /api/instructor/dashboard/:instructorId/weekly?mode=week|month&from&to
 * ตอนนี้จะคำนวณจาก expected slots เช่นกัน:
 *  - total_slots = นักทุกคนในห้อง × วันที่นั้น
 *  - present = status present/late
 *  - rate = present / total_slots
 */
export const getTeacherDashboardWeekly = async (req, res) => {
  const { instructorId } = req.params;
  const { mode = "week", from, to } = req.query;

  try {
    const dateFilter = `
      AND ($2::date IS NULL OR a.date >= $2::date)
      AND ($3::date IS NULL OR a.date <= $3::date)
    `;

    let sql;
    if (mode === "month") {
      sql = `
        WITH
        ${currentTermCTE},
        session_dates AS (
          SELECT DISTINCT
            te.classroom_id,
            a.date::date AS date
          FROM attendance a
          JOIN teacher_enrollments te ON te.id = a.enrollment_id
          WHERE 1=1
          ${dateFilter}
        ),
        expected_slots AS (
          SELECT
            sd.classroom_id,
            sd.date,
            te.id AS enrollment_id
          FROM session_dates sd
          JOIN teacher_enrollments te ON te.classroom_id = sd.classroom_id
        ),
        monthly AS (
          SELECT
            date_trunc('month', es.date)::date AS month,
            COUNT(*) AS total_slots,
            SUM(
              CASE
                WHEN lower(COALESCE(a.status, '')) IN ('present','late')
                THEN 1 ELSE 0
              END
            ) AS present_count
          FROM expected_slots es
          LEFT JOIN attendance a
            ON a.enrollment_id = es.enrollment_id
           AND a.date = es.date
          GROUP BY date_trunc('month', es.date)
        )
        SELECT
          month,
          ROUND(100.0 * present_count / NULLIF(total_slots, 0), 1) AS rate
        FROM monthly
        ORDER BY month;
      `;
    } else {
      // mode = week → รายวัน
      sql = `
        WITH
        ${currentTermCTE},
        session_dates AS (
          SELECT DISTINCT
            te.classroom_id,
            a.date::date AS date
          FROM attendance a
          JOIN teacher_enrollments te ON te.id = a.enrollment_id
          WHERE 1=1
          ${dateFilter}
        ),
        expected_slots AS (
          SELECT
            sd.classroom_id,
            sd.date,
            te.id AS enrollment_id
          FROM session_dates sd
          JOIN teacher_enrollments te ON te.classroom_id = sd.classroom_id
        ),
        daily AS (
          SELECT
            es.date,
            COUNT(*) AS total_slots,
            SUM(
              CASE
                WHEN lower(COALESCE(a.status, '')) IN ('present','late')
                THEN 1 ELSE 0
              END
            ) AS present_count
          FROM expected_slots es
          LEFT JOIN attendance a
            ON a.enrollment_id = es.enrollment_id
           AND a.date = es.date
          GROUP BY es.date
        )
        SELECT
          date,
          ROUND(100.0 * present_count / NULLIF(total_slots, 0), 1) AS rate
        FROM daily
        ORDER BY date;
      `;
    }

    const { rows } = await db.query(sql, [instructorId, from || null, to || null]);

    let result;
    if (mode === "month") {
      result = rows.map((row) => ({
        label: new Date(row.month).toISOString().slice(0, 7), // YYYY-MM
        rate: Number(row.rate) || 0,
      }));
    } else {
      result = rows.map((row) => ({
        label: new Date(row.date).toISOString().slice(5, 10), // MM-DD
        rate: Number(row.rate) || 0,
      }));
    }

    return res.json(result);
  } catch (err) {
    console.error("getTeacherDashboardWeekly error:", err);
    return res.status(500).json({
      message: "ไม่สามารถดึงข้อมูลรายสัปดาห์/เดือนได้",
    });
  }
};

/**
 * GET /api/instructor/dashboard/:instructorId/students?from&to
 * - ใช้ expected slots (session_dates × enrollments)
 * - คำนวณ % มาเรียนรายนักศึกษา
 */
export const getTeacherDashboardStudents = async (req, res) => {
  const { instructorId } = req.params;
  const { from, to } = req.query;

  try {
    const sql = `
      WITH
      ${currentTermCTE},
      session_dates AS (
        SELECT DISTINCT
          te.classroom_id,
          a.date::date AS date
        FROM attendance a
        JOIN teacher_enrollments te ON te.id = a.enrollment_id
        WHERE 1=1
          AND ($2::date IS NULL OR a.date >= $2::date)
          AND ($3::date IS NULL OR a.date <= $3::date)
      ),
      expected_slots AS (
        SELECT
          sd.classroom_id,
          sd.date,
          te.id AS enrollment_id,
          te.student_id
        FROM session_dates sd
        JOIN teacher_enrollments te ON te.classroom_id = sd.classroom_id
      ),
      per_student AS (
        SELECT
          es.student_id,
          COUNT(*) AS total_slots,
          SUM(
            CASE
              WHEN lower(COALESCE(a.status, '')) IN ('present','late')
              THEN 1 ELSE 0
            END
          ) AS present_count
        FROM expected_slots es
        LEFT JOIN attendance a
          ON a.enrollment_id = es.enrollment_id
         AND a.date = es.date
        GROUP BY es.student_id
      )
      SELECT
        u.full_name AS name,
        CASE
          WHEN ps.total_slots > 0
            THEN ROUND(100.0 * ps.present_count / ps.total_slots, 1)
          ELSE 0
        END AS percent
      FROM per_student ps
      JOIN users u ON u.user_id = ps.student_id
      ORDER BY percent DESC, name ASC
      LIMIT 10;
    `;

    const { rows } = await db.query(sql, [instructorId, from || null, to || null]);

    const result = rows.map((row) => ({
      name: row.name,
      percent: Number(row.percent) || 0,
    }));

    return res.json(result);
  } catch (err) {
    console.error("getTeacherDashboardStudents error:", err);
    return res.status(500).json({
      message: "ไม่สามารถดึงข้อมูลเปอร์เซ็นต์เข้าเรียนรายคนได้",
    });
  }
};

/**
 * GET /api/instructor/dashboard/:instructorId/summary?from&to
 * - รายงานสรุปการเข้าเรียนรวมทั้งภาคเรียน / ช่วงเวลาที่เลือก (ตาราง)
 * - ใช้ expected slots:
 *   total   = ช่องทั้งหมด (นักทุกคนในห้อง × วันเรียน)
 *   present = present/late
 *   late    = late
 *   absent  = absent หรือไม่มีแถวเลย
 */
export const getTeacherDashboardSummary = async (req, res) => {
  const { instructorId } = req.params;
  const { from, to } = req.query;

  try {
    const sql = `
      WITH
      ${currentTermCTE},
      session_dates AS (
        SELECT DISTINCT
          te.classroom_id,
          a.date::date AS date
        FROM attendance a
        JOIN teacher_enrollments te ON te.id = a.enrollment_id
        WHERE 1=1
          AND ($2::date IS NULL OR a.date >= $2::date)
          AND ($3::date IS NULL OR a.date <= $3::date)
      ),
      expected_slots AS (
        SELECT
          sd.classroom_id,
          sd.date,
          te.id AS enrollment_id
        FROM session_dates sd
        JOIN teacher_enrollments te ON te.classroom_id = sd.classroom_id
      ),
      class_stats AS (
        SELECT
          es.classroom_id,
          COUNT(*) AS total_slots,
          SUM(
            CASE
              WHEN lower(COALESCE(a.status, '')) IN ('present','late')
              THEN 1 ELSE 0
            END
          ) AS present_count,
          SUM(
            CASE
              WHEN lower(COALESCE(a.status, '')) = 'late'
              THEN 1 ELSE 0
            END
          ) AS late_count,
          SUM(
            CASE
              WHEN a.enrollment_id IS NULL
                   OR lower(a.status) = 'absent'
              THEN 1 ELSE 0
            END
          ) AS absent_count
        FROM expected_slots es
        LEFT JOIN attendance a
          ON a.enrollment_id = es.enrollment_id
         AND a.date = es.date
        GROUP BY es.classroom_id
      )
      SELECT
        tc.classroom_id,
        tc.course_id,
        tc.section,
        COALESCE(cs.total_slots, 0)   AS total,
        COALESCE(cs.present_count, 0) AS present,
        COALESCE(cs.late_count, 0)    AS late,
        COALESCE(cs.absent_count, 0)  AS absent,
        CASE
          WHEN cs.total_slots > 0
            THEN ROUND(100.0 * cs.present_count / cs.total_slots, 1)
          ELSE 0
        END AS rate
      FROM teacher_classrooms tc
      LEFT JOIN class_stats cs ON cs.classroom_id = tc.classroom_id
      ORDER BY tc.course_id, tc.section;
    `;

    const { rows } = await db.query(sql, [instructorId, from || null, to || null]);

    const result = rows.map((row) => ({
      classroomId: row.classroom_id,
      courseId: row.course_id,
      section: row.section,
      total: Number(row.total) || 0,
      present: Number(row.present) || 0,
      late: Number(row.late) || 0,
      absent: Number(row.absent) || 0,
      rate: Number(row.rate) || 0,
    }));

    return res.json(result);
  } catch (err) {
    console.error("getTeacherDashboardSummary error:", err);
    return res.status(500).json({
      message: "ไม่สามารถดึงข้อมูลสรุปการเข้าเรียนได้",
    });
  }
};
