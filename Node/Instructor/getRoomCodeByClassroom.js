import { query } from "../db.js";
// GET /instructor/classroom/:classroomId/code
export const getRoomCodeByClassroom = async (req, res) => {
  const { classroomId } = req.params;

  try {
    const sql = `
      SELECT room_code
      FROM classroom_codes
      WHERE classroom_id = $1
        AND is_active = TRUE
        AND (expires_at IS NULL OR expires_at > NOW())
      ORDER BY created_at DESC
      LIMIT 1;
    `;

    const result = await query(sql, [classroomId]);

    if (result.rowCount === 0) {
      return res.json({ room_code: null });
    }

    return res.json({ room_code: result.rows[0].room_code });
  } catch (err) {
    console.error("getRoomCodeByClassroom error:", err);
    return res.status(500).json({
      message: "ไม่สามารถดึงรหัสห้องเรียนได้",
    });
  }
};



export const generateRoomCode = async (req, res) => {
  // รองรับทั้ง /:classroomId และ /:id เผื่อ router ใช้คนละชื่อ
  const classroomId = req.params.classroomId || req.params.id;

  if (!classroomId) {
    return res.status(400).json({
      message: "กรุณาระบุ classroomId ใน URL",
    });
  }

  try {
    // 1) ปิดโค้ดเก่าทั้งหมดของห้องนี้ก่อน (กันมี active ซ้ำ)
    await query(
      `
      UPDATE classroom_codes
      SET is_active = FALSE
      WHERE classroom_id = $1
      `,
      [classroomId]
    );

    // 2) สุ่มโค้ดใหม่ 6 ตัว A-Z0-9
    const genCode = Math.random()
      .toString(36)
      .substring(2, 8)
      .toUpperCase();

    // 3) แทรกโค้ดใหม่เป็น active + หมดอายุใน 3 ชม.
    const insertSql = `
      INSERT INTO classroom_codes (classroom_id, room_code, is_active, expires_at)
      VALUES ($1, $2, TRUE, NOW() + INTERVAL '3 hours')
      RETURNING room_code, expires_at;
    `;

    const result = await query(insertSql, [classroomId, genCode]);
    const row = result.rows[0];

    return res.json({
      room_code: row.room_code,
      expires_at: row.expires_at,
      created: true,
    });
  } catch (err) {
    console.error("generateRoomCode error:", err);
    return res.status(500).json({
      message: "ไม่สามารถสร้างรหัสห้องเรียนได้",
    });
  }
};
