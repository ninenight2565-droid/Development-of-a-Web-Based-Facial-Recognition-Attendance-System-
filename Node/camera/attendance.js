// controllers/attendanceController.js
import db from "../db.js";
import axios from "axios";
import FormData from "form-data";
import similarity from "compute-cosine-similarity"; // Library คำนวณความเหมือน

// URL ของ Python Service (แก้ตามจริง)
const PYTHON_SERVICE_URL =
  process.env.PYTHON_URL || "http://localhost:5001/api/face/vector";

// เกณฑ์ความเหมือน (0.5 - 0.7 กำลังดี)
const SIMILARITY_THRESHOLD = 0.5;

// รหัสสถานะการตรวจสอบ (เอาไว้ให้ frontend เช็คได้ง่าย)
const CHECK_STATUS = {
  NO_IMAGE: "NO_IMAGE",
  NO_CLASSROOM_ID: "NO_CLASSROOM_ID",
  PYTHON_NO_FACE: "PYTHON_NO_FACE",
  PYTHON_ERROR: "PYTHON_ERROR",
  NO_STUDENTS: "NO_STUDENTS_IN_CLASSROOM",
  MATCH_OK: "MATCH_OK",
  MATCH_DUP: "MATCH_DUPLICATED",
  NO_MATCH: "NO_MATCH",
  BEFORE_CLASS: "BEFORE_CLASS",
  AFTER_CLASS: "AFTER_CLASS",
  SERVER_ERROR: "SERVER_ERROR",
};

// helper: ตัดสินว่า status ควรเป็น present หรือ late จากเวลา "Late"
function decideAttendanceStatus(timeConfig) {
  // default = present
  if (!timeConfig || !timeConfig.late_time) {
    return "present";
  }

  const now = new Date();
  console.log("now (Node, Asia/Bangkok):", now.toString());

  const [lh, lm, ls] = timeConfig.late_time
    .split(":")
    .map((x) => parseInt(x || "0", 10));

  const late = new Date();
  late.setHours(lh, lm, ls || 0, 0);

  // ถ้าเลยเวลา "สาย" แล้ว -> late
  if (now > late) {
    return "late";
  }
  return "present";
}

export const checkAttendance = async (req, res) => {
  try {
    const { classroomId } = req.body; // รับ ID ห้องเรียน เช่น 7 (ไม่ใช่ code 'CS104')
    const file = req.file; // รับไฟล์รูปภาพจาก Multer

    console.log("checkAttendance classroomId:", classroomId);

    // ---------------------------------------------------------
    // Validate Input
    // ---------------------------------------------------------
    if (!file) {
      return res.status(400).json({
        success: false,
        statusCode: CHECK_STATUS.NO_IMAGE,
        message: "กรุณาอัปโหลดรูปภาพ",
      });
    }

    if (!classroomId) {
      return res.status(400).json({
        success: false,
        statusCode: CHECK_STATUS.NO_CLASSROOM_ID,
        message: "ระบุ classroomId",
      });
    }

    // ---------------------------------------------------------
    // STEP 0: อ่านเวลาเรียนของห้องนี้ และตรวจสอบช่วงเวลา
    // ---------------------------------------------------------
    const timeRes = await db.query(
      `
      SELECT 
        "Start" AS start_time,
        "Late"  AS late_time,
        "End"   AS end_time
      FROM classrooms
      WHERE classroom_id = $1
    `,
      [classroomId]
    );

    let timeConfig = null;

    if (timeRes.rows.length > 0) {
      timeConfig = timeRes.rows[0]; // { start_time, late_time, end_time }

      if (timeConfig.start_time && timeConfig.end_time) {
        const now = new Date();

        const [sh, sm, ss] = timeConfig.start_time
          .split(":")
          .map((x) => parseInt(x || "0", 10));
        const [eh, em, es] = timeConfig.end_time
          .split(":")
          .map((x) => parseInt(x || "0", 10));

        const start = new Date();
        start.setHours(sh, sm, ss || 0, 0);

        const end = new Date();
        end.setHours(eh, em, es || 0, 0);

        if (now < start) {
          // ยังไม่ถึงเวลาเรียน
          return res.status(403).json({
            success: false,
            statusCode: CHECK_STATUS.BEFORE_CLASS,
            message:
              "ยังไม่ถึงเวลาเริ่มเรียน ไม่สามารถเช็คชื่อได้ในขณะนี้",
          });
        }

        if (now > end) {
          // หมดเวลาเรียนแล้ว
          return res.status(403).json({
            success: false,
            statusCode: CHECK_STATUS.AFTER_CLASS,
            message: "หมดเวลาเรียนแล้ว ไม่สามารถเช็คชื่อได้",
          });
        }
      }
    }

    // ---------------------------------------------------------
    // STEP 1: ส่งรูปไปให้ Python แปลงเป็น Vector (Embedding)
    // ---------------------------------------------------------
    const formData = new FormData();
    formData.append("image", file.buffer, {
      filename: file.originalname || "image.jpg",
      contentType: file.mimetype || "image/jpeg",
      knownLength: file.size,
    });

    let inputEmbedding;
    try {
      const pythonRes = await axios.post(PYTHON_SERVICE_URL, formData, {
        headers: { ...formData.getHeaders() },
      });

      if (!pythonRes.data.ok) {
        return res.status(400).json({
          success: false,
          statusCode: CHECK_STATUS.PYTHON_NO_FACE,
          message: "ไม่พบใบหน้าในรูปภาพ (Python)",
        });
      }

      inputEmbedding = pythonRes.data.embedding; // ได้ Array [0.12, -0.5, ...]
    } catch (pyErr) {
      console.error("Python Service Error:", pyErr.message);
      return res.status(503).json({
        success: false,
        statusCode: CHECK_STATUS.PYTHON_ERROR,
        message: "ระบบวิเคราะห์ใบหน้าไม่พร้อมใช้งาน",
      });
    }

    // ---------------------------------------------------------
    // STEP 2: ดึงข้อมูลนักศึกษา "เฉพาะในห้องเรียนนี้" มาเทียบ
    // ---------------------------------------------------------
    const query = `
      SELECT 
        u.user_id,
        u.full_name,
        fd.face_embedding,
        e.id AS enrollment_id
      FROM users u
      JOIN face_data fd ON u.user_id = fd.user_id
      JOIN enrollments e ON u.user_id = e.student_id
      WHERE e.classroom_id = $1
    `;

    const { rows: students } = await db.query(query, [classroomId]);

    if (students.length === 0) {
      return res.status(401).json({
        success: false,
        statusCode: CHECK_STATUS.NO_STUDENTS,
        message: "ไม่พบนักศึกษาในห้องเรียนนี้",
      });
    }

    // ---------------------------------------------------------
    // STEP 3: วนลูปเปรียบเทียบ (Linear Search)
    // ---------------------------------------------------------
    let bestMatch = null;
    let maxScore = -1;
    let comparedCount = 0;
    console.log("\n=== [TEST LOG START] ==="); // หัวข้อสำหรับเริ่มจดบันทึก
    console.log(`Target Classroom ID: ${classroomId}`);
    console.log(`Total Students in DB: ${students.length}`);
    for (const student of students) {
      if (student.face_embedding) {
        let dbEmbedding;
        try {
          dbEmbedding = JSON.parse(student.face_embedding);
        } catch (e) {
          // ข้ามถ้า format ใน DB ไม่ถูกต้อง
          continue;
        }

        const score = similarity(inputEmbedding, dbEmbedding);
        comparedCount += 1;

        if (score > maxScore) {
          maxScore = score;
          bestMatch = student;
        }
      }
    }

    // ---------------------------------------------------------
    // STEP 4: ตัดสินผลและบันทึกข้อมูล
    // ---------------------------------------------------------
    console.log("-----------------------------------------");
    console.log("RESULT FOR EXCEL:");
    console.log(`Best Match Name: ${bestMatch ? bestMatch.full_name : "NONE"}`);
    console.log(`Similarity Score: ${maxScore.toFixed(4)}`);
    console.log(`Threshold: ${SIMILARITY_THRESHOLD}`);
    const isMatch = (bestMatch && maxScore > SIMILARITY_THRESHOLD);
    console.log(`Decision: ${isMatch ? "MATCH (Success)" : "NO_MATCH (Unknown)"}`);
    console.log("-----------------------------------------");
    if (isMatch) {
      // 1. เช็คว่าวันนี้มี record หรือยัง และดึง status มาดูด้วย
      console.log(`>>> [TP/FP Check] ระบบทายว่าเป็น: ${bestMatch.full_name}`);
      const checkDup = await db.query(
        `
        SELECT id, status 
        FROM attendance 
        WHERE enrollment_id = $1 
          AND date = (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Bangkok')::date
      `,
        [bestMatch.enrollment_id]
      );

      // ถ้าเคยมี record แล้ว
      if (checkDup.rows.length > 0) {
        const existingRecord = checkDup.rows[0];

        // เช็คว่าสถานะเดิมคือ "ขาด" (Absent) หรือไม่ (รองรับทั้งไทย/อังกฤษ, เล็ก/ใหญ่)
        const statusLower = (existingRecord.status || "").toLowerCase();
        const isAbsent =
          statusLower === "absent" ||
          statusLower === "ขาด";

        console.log(
          "existing status:",
          existingRecord.status,
          "isAbsent:",
          isAbsent
        );

        if (isAbsent) {
          // 2. ถ้าสถานะเดิมเป็น "ขาด" ให้ทำการ UPDATE เป็น present/late ตามเวลา
          const newStatus = decideAttendanceStatus(timeConfig);

          await db.query(
            `
            UPDATE attendance 
            SET status = $1, 
                time   = (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Bangkok')::time
            WHERE id = $2
          `,
            [newStatus, existingRecord.id]
          );

          return res.json({
            success: true,
            match: true,
            statusCode: CHECK_STATUS.MATCH_OK,
            score: maxScore,
            threshold: SIMILARITY_THRESHOLD,
            candidatesCount: comparedCount,
            student: {
              id: bestMatch.user_id,
              name: bestMatch.full_name,
            },
            attendanceStatus: newStatus, // present / late
            message: `อัปเดตสถานะสำเร็จ: ${bestMatch.full_name} (จากขาดเป็น${newStatus === "late" ? "มาสาย" : "มาเรียน"
              })`,
          });
        } else {
          // 3. ถ้าสถานะเป็นอย่างอื่น (เช่น present, late) ถือว่าเช็คซ้ำ
          //    ใส่ showAlert: false เพื่อให้ frontend เลือก "ไม่ต้องเด้ง Alert ซ้ำ"
          return res.json({
            success: true,
            match: true,
            alreadyChecked: true,
            showAlert: false,
            statusCode: CHECK_STATUS.MATCH_DUP,
            score: maxScore,
            threshold: SIMILARITY_THRESHOLD,
            candidatesCount: comparedCount,
            student: {
              id: bestMatch.user_id,
              name: bestMatch.full_name,
            },
            message: `คุณ ${bestMatch.full_name} เช็คชื่อไปแล้ว`,
          });
        }
      }

      // 4. กรณีไม่มี record เลย (เพิ่งมาครั้งแรกของวัน) -> INSERT ใหม่
      const newStatus = decideAttendanceStatus(timeConfig);

      await db.query(
        `
        INSERT INTO attendance (enrollment_id, date, time, status)
        VALUES (
          $1, 
          (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Bangkok')::date, 
          (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Bangkok')::time, 
          $2
        )
      `,
        [bestMatch.enrollment_id, newStatus]
      );

      return res.json({
        success: true,
        match: true,
        statusCode: CHECK_STATUS.MATCH_OK,
        score: maxScore,
        threshold: SIMILARITY_THRESHOLD,
        candidatesCount: comparedCount,
        student: {
          id: bestMatch.user_id,
          name: bestMatch.full_name,
        },
        attendanceStatus: newStatus, // present / late
        message: `เช็คชื่อสำเร็จ: ${bestMatch.full_name} (${newStatus === "late" ? "มาสาย" : "มาเรียน"
          })`,
      });
    } else {
      // กรณีไม่พบใบหน้า หรือคะแนนไม่ถึงเกณฑ์
      console.log(`>>> [TN/FN Check] ระบบตัดสินเป็น: Unknown (Score: ${maxScore.toFixed(4)})`);
      return res.json({
        success: true,
        match: false,
        statusCode: CHECK_STATUS.NO_MATCH,
        score: maxScore,
        threshold: SIMILARITY_THRESHOLD,
        candidatesCount: comparedCount,
        message: "ไม่พบข้อมูลนักศึกษาที่ตรงกัน หรือความเหมือนน้อยเกินไป",
      });
      
    }
    console.log("=== [TEST LOG END] ===\n");
  } catch (error) {
    console.error("Check Attendance Error:", error);
    res.status(500).json({
      success: false,
      statusCode: CHECK_STATUS.SERVER_ERROR,
      message: "Server Error",
    });
  }
};
