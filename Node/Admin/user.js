import { query } from "../db.js";
import bcrypt from "bcrypt";

/** helper: ดึงชื่อ role จาก role_id */
const getRoleName = async (role_id) => {
  const r = await query("SELECT role_name FROM roles WHERE role_id=$1", [role_id]);
  return r.rowCount ? r.rows[0].role_name : null;
};

/** helper: เป็นนักศึกษาหรือไม่ (เทียบชื่อ role) */
const isStudentRole = (role_name) =>
  role_name && role_name.trim() === "นักศึกษา";

/** helper: ตรวจ user_id นักศึกษา = ตัวเลข 12 หลัก */
const isValidStudentId = (user_id) => /^\d{12}$/.test(user_id || "");

export const users_index = async (req, res) => {
  try {
    const rows = await query(
      `SELECT u.user_id, u.full_name, u.email,u.birth_date,
              r.role_id, r.role_name,
              f.faculty_id, f.faculty_name,
              d.department_id, d.department_name
       FROM users u
       LEFT JOIN roles r ON r.role_id = u.role_id
       LEFT JOIN faculties f ON f.faculty_id = u.faculty_id
       LEFT JOIN departments d ON d.department_id = u.department_id
       ORDER BY u.user_id ASC`
    );
    return res.status(200).json({ message: "success", data: rows.rows });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ message: "Server error" });
  }
};

/** (เดิม) ตรวจ FK ว่ามีจริง */
const assertFK = async ({ role_id, faculty_id, department_id }) => {
  const checks = [];
  if (role_id) checks.push(query("SELECT 1 FROM roles WHERE role_id=$1", [role_id]));
  if (faculty_id) checks.push(query("SELECT 1 FROM faculties WHERE faculty_id=$1", [faculty_id]));
  if (department_id) checks.push(query("SELECT 1 FROM departments WHERE department_id=$1", [department_id]));
  const results = await Promise.all(checks);
  let i = 0;
  if (role_id && results[i++].rowCount === 0) return { ok: false, message: "role_id not found" };
  if (faculty_id && results[i++].rowCount === 0) return { ok: false, message: "faculty_id not found" };
  if (department_id && results[i++].rowCount === 0) return { ok: false, message: "department_id not found" };
  return { ok: true };
};

export const users_store = async (req, res) => {
  try {
    const {
      user_id,
      full_name,
      email,
      birth_date,   // รูปแบบแนะนำ: 'YYYY-MM-DD'
      role_id,
      faculty_id,
      department_id,
    } = req.body;

    // ตรวจ input หลัก
    if (!user_id?.trim() || !full_name?.trim() || !email?.trim() || !birth_date || !role_id) {
      return res.status(400).json({
        message: "user_id, full_name, email, birth_date, role_id are required",
      });
    }

    // ตรวจ FK
    const fk = await assertFK({ role_id, faculty_id, department_id });
    if (!fk.ok) return res.status(400).json({ message: fk.message });

    // role = นักศึกษา → user_id ต้องเลข 12 หลัก
    const role_name = await getRoleName(role_id);
    if (isStudentRole(role_name) && !isValidStudentId(user_id.trim())) {
      return res.status(400).json({ message: "user_id ต้องเป็นตัวเลข 12 หลัก สำหรับนักศึกษา" });
    }

    // กันซ้ำ user_id
    const dupById = await query(`SELECT 1 FROM users WHERE user_id=$1`, [user_id.trim()]);
    if (dupById.rowCount > 0) {
      return res.status(409).json({ message: "รหัสผู้ใช้นี้มีอยู่แล้ว" });
    }

    // กันซ้ำ email
    const dupEmail = await query(`SELECT 1 FROM users WHERE LOWER(email)=LOWER($1)`, [email.trim()]);
    if (dupEmail.rowCount > 0) {
      return res.status(409).json({ message: "อีเมลนี้มีอยู่แล้ว" });
    }

    // --- สร้างรหัสผ่านจากวันเกิดแบบ พ.ศ. เป็น DDMMYY ---
    const dt = new Date(birth_date);
    if (isNaN(dt.getTime())) {
      return res.status(400).json({ message: "รูปแบบ birth_date ไม่ถูกต้อง (ต้องเป็น YYYY-MM-DD)" });
    }
    const dd = String(dt.getDate()).padStart(2, "0");
    const mm = String(dt.getMonth() + 1).padStart(2, "0");

    // ปี พ.ศ. = ค.ศ. + 543 แล้วตัดท้าย 2 หลัก
    const ceYear = dt.getFullYear();
    const beYear = ceYear + 543;
    const yy = String(beYear).slice(-2);

    const rawPassword = `${dd}${mm}${yy}`; // ตัวอย่าง: 22/05/2547 -> 220547
    const hashedPassword = await bcrypt.hash(rawPassword, 10);
    // --- จบการสร้างรหัสผ่าน ---

    // Insert
    await query(
      `INSERT INTO users
         (user_id, password, full_name, email, birth_date, role_id, faculty_id, department_id)
       VALUES
         ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        user_id.trim(),
        hashedPassword,
        full_name.trim(),
        email.trim(),
        birth_date, // 'YYYY-MM-DD'
        role_id,
        faculty_id || null,
        department_id || null,
      ]
    );

    // คืนรายการทั้งหมด
    const list = await query(
      `SELECT u.user_id, u.full_name, u.email, u.birth_date,
              r.role_id, r.role_name,
              f.faculty_id, f.faculty_name,
              d.department_id, d.department_name
       FROM users u
       LEFT JOIN roles r ON r.role_id = u.role_id
       LEFT JOIN faculties f ON f.faculty_id = u.faculty_id
       LEFT JOIN departments d ON d.department_id = u.department_id
       ORDER BY u.user_id ASC`
    );

    return res.status(201).json({ message: "เพิ่มผู้ใช้สำเร็จ", list: list.rows });
  } catch (e) {
    // จับ unique constraint จาก DB ให้เป็นมิตร
    if (e?.code === "23505") { // unique_violation
      // ชื่อคอนสเตรนต์อาจเป็น users_email_key, users_pkey, ฯลฯ
      if (e?.constraint === "users_email_key") {
        return res.status(409).json({ message: "อีเมลนี้มีอยู่แล้ว" });
      }
      if (e?.constraint === "users_pkey" || e?.constraint === "users_user_id_key") {
        return res.status(409).json({ message: "รหัสผู้ใช้นี้มีอยู่แล้ว" });
      }
      // อื่น ๆ ตอบรวม
      return res.status(409).json({ message: "ข้อมูลซ้ำกับที่มีอยู่ในระบบ" });
    }

    console.error(e);
    return res.status(500).json({ message: "Server error" });
  }
};

export const users_update = async (req, res) => {
  try {
    const { id } = req.params; // ไม่อนุญาตให้เปลี่ยน user_id
    const { full_name, email, role_id, faculty_id, department_id, password } = req.body;

    const exist = await query("SELECT user_id FROM users WHERE user_id=$1", [id]);
    if (exist.rowCount === 0)
      return res.status(404).json({ message: "ไม่พบผู้ใช้" });

    if (!full_name?.trim() || !email?.trim() || !role_id) {
      return res
        .status(400)
        .json({ message: "full_name, email, role_id are required" });
    }

    // ✅ ตรวจ FK
    const fk = await assertFK({ role_id, faculty_id, department_id });
    if (!fk.ok) return res.status(400).json({ message: fk.message });

    // ✅ ถ้า role เป็นนักศึกษา → user_id ต้องเป็นเลข 12 หลัก
    const role_name = await getRoleName(role_id);
    if (isStudentRole(role_name) && !isValidStudentId(id)) {
      return res
        .status(400)
        .json({ message: "user_id ต้องเป็นตัวเลข 12 หลัก สำหรับนักศึกษา" });
    }

    // ✅ ตรวจ email ซ้ำ (ยกเว้นตัวเอง)
    const dup = await query(
      `SELECT 1 FROM users WHERE LOWER(email)=LOWER($1) AND user_id <> $2`,
      [email.trim(), id]
    );
    if (dup.rowCount > 0)
      return res.status(409).json({ message: "email ซ้ำในระบบ" });

    // ✅ ถ้ามี password ใหม่ → hash แล้วอัปเดตด้วย
    let sql, params;

    if (password && password.trim() !== "") {
      const hashed = await bcrypt.hash(password.trim(), 10);
      sql = `UPDATE users
             SET full_name=$1, email=$2, role_id=$3,
                 faculty_id=$4, department_id=$5, password=$6
             WHERE user_id=$7`;
      params = [
        full_name.trim(),
        email.trim(),
        role_id,
        faculty_id || null,
        department_id || null,
        hashed,
        id,
      ];
      console.log(`🧩 เปลี่ยนรหัสผ่านใหม่สำหรับ ${id}`);
    } else {
      sql = `UPDATE users
             SET full_name=$1, email=$2, role_id=$3,
                 faculty_id=$4, department_id=$5
             WHERE user_id=$6`;
      params = [
        full_name.trim(),
        email.trim(),
        role_id,
        faculty_id || null,
        department_id || null,
        id,
      ];
      console.log(`🔄 อัปเดตข้อมูลทั่วไปของ ${id} (ไม่เปลี่ยนรหัสผ่าน)`);
    }

    await query(sql, params);

    // ✅ คืนรายการทั้งหมด
    const list = await query(
      `SELECT u.user_id, u.full_name, u.email, u.birth_date,
              r.role_id, r.role_name,
              f.faculty_id, f.faculty_name,
              d.department_id, d.department_name
       FROM users u
       LEFT JOIN roles r ON r.role_id = u.role_id
       LEFT JOIN faculties f ON f.faculty_id = u.faculty_id
       LEFT JOIN departments d ON d.department_id = u.department_id
       ORDER BY u.user_id ASC`
    );

    return res.status(200).json({ message: "แก้ไขผู้ใช้สำเร็จ", list: list.rows });
  } catch (e) {
    console.error("❌ [users_update ERROR]", e);

    if (e?.code === "23505") {
      if (e?.constraint === "users_email_key")
        return res.status(409).json({ message: "อีเมลนี้มีอยู่แล้ว" });
    }

    return res.status(500).json({ message: "Server error" });
  }
};

export const users_destroy = async (req, res) => {
  try {
    const { id } = req.params;

    const exist = await query("SELECT 1 FROM users WHERE user_id=$1", [id]);
    if (exist.rowCount === 0) return res.status(404).json({ message: "ไม่พบผู้ใช้" });

    await query("DELETE FROM users WHERE user_id=$1", [id]);

    const list = await query(
      `SELECT u.user_id, u.full_name, u.email,
              r.role_id, r.role_name,
              f.faculty_id, f.faculty_name,
              d.department_id, d.department_name
       FROM users u
       LEFT JOIN roles r ON r.role_id = u.role_id
       LEFT JOIN faculties f ON f.faculty_id = u.faculty_id
       LEFT JOIN departments d ON d.department_id = u.department_id
       ORDER BY u.user_id ASC`
    );

    return res.status(200).json({ message: "ลบผู้ใช้สำเร็จ", list: list.rows });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ message: "Server error" });
  }
};
// ฟังก์ชันแปลงวันที่จาก CSV → YYYY-MM-DD ให้ปลอดภัย
const safeParseBirthDateToSQL = (value) => {
  if (!value) return null;
  let raw = String(value).trim();
  if (!raw) return null;

  // ตัดเวลาออก เช่น "07/31/2004 00:00:00" → "07/31/2004"
  const spaceIdx = raw.indexOf(" ");
  if (spaceIdx !== -1) {
    raw = raw.slice(0, spaceIdx).trim();
  }

  // รองรับทั้ง / และ -
  const delimiter = raw.includes("/") ? "/" : (raw.includes("-") ? "-" : null);
  if (!delimiter) return null;

  const parts = raw.split(delimiter).map((p) => p.trim());
  if (parts.length !== 3) return null;

  let year, month, day;

  // ✅ กรณีปีอยู่ตัวแรก: YYYY-MM-DD หรือ YYYY-DD-MM
  if (parts[0].length === 4) {
    year = parseInt(parts[0], 10);
    const p2 = parseInt(parts[1], 10);
    const p3 = parseInt(parts[2], 10);

    if (!Number.isFinite(p2) || !Number.isFinite(p3)) return null;

    // ถ้าตัวกลาง > 12 แต่ตัวท้าย <= 12 → เดาว่าเป็น YYYY-DD-MM → สลับ
    if (p2 > 12 && p3 <= 12) {
      day = p2;
      month = p3;
    } else {
      // ปกติถือว่าเป็น YYYY-MM-DD
      month = p2;
      day = p3;
    }
  }
  // ✅ กรณีปีอยู่ตัวท้าย: XX/XX/YYYY
  else if (parts[2].length === 4) {
    year = parseInt(parts[2], 10);
    const a = parseInt(parts[0], 10);
    const b = parseInt(parts[1], 10);
    if (!Number.isFinite(a) || !Number.isFinite(b)) return null;

    // ⚠️ dataset นี้ชัดเจนว่าเป็น MM/DD/YYYY เช่น 07/31/2004, 11/18/2002
    // แต่เพื่อความเผื่อ: ถ้า a > 12 และ b <= 12 → treat เป็น DD/MM/YYYY
    if (a > 12 && b <= 12) {
      day = a;
      month = b;
    } else {
      // ดีฟอลต์: MM/DD/YYYY
      month = a;
      day = b;
    }
  } else {
    return null;
  }

  if (Number.isNaN(year) || Number.isNaN(month) || Number.isNaN(day)) return null;

  // รองรับปี พ.ศ. (กรณีเจอ 2547 ฯลฯ)
  if (year > 2400) {
    year = year - 543;
  }

  // เช็คความถูกต้องด้วย Date ของ JS
  const jsDate = new Date(year, month - 1, day);
  if (
    jsDate.getFullYear() !== year ||
    jsDate.getMonth() !== month - 1 ||
    jsDate.getDate() !== day
  ) {
    return null;
  }

  const mm = String(month).padStart(2, "0");
  const dd = String(day).padStart(2, "0");
  return `${year}-${mm}-${dd}`; // YYYY-MM-DD
};

// (ออปชัน) ฟังก์ชันสร้าง password จากวันเกิดแบบ DD/MM/YYYY → DDMMYY (ปี พ.ศ.)
const buildPasswordFromBirthDate = (dateStr) => {
  if (!dateStr || typeof dateStr !== "string") return null;

  const match = dateStr.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!match) return null;

  const [, day, month, yearStr] = match;
  const dayPadded = day.padStart(2, "0");
  const monthPadded = month.padStart(2, "0");
  const yearNum = Number(yearStr);

  if (Number.isNaN(yearNum)) return null;

  const beYear = yearNum + 543; // ค.ศ. → พ.ศ.
  const yy = String(beYear).slice(-2);

  return `${dayPadded}${monthPadded}${yy}`; // เช่น 22/5/2004 → 220547
};

export const users_bulk = async (req, res) => {
  try {
    const rows = Array.isArray(req.body)
      ? req.body
      : (Array.isArray(req.body?.csvPreview) ? req.body.csvPreview : []);

    console.log("bulk rows length:", rows.length);

    if (rows.length === 0) {
      return res.status(400).json({
        message: "ไม่พบข้อมูลแถว (Array) ใน body หรือ csvPreview",
      });
    }

    const inserted = [];
    const skipped = [];

    for (const row of rows) {
      try {
        // 1) user_id
        const user_id = String(row.STUDENT_CODE || "").trim();

        // 2) full_name
        const prefix = row.SHORT_THAI_NAME || "";
        const fname = row.FIRST_NAME_THAI || "";
        const lname = row.LAST_NAME_THAI || "";
        const full_name = `${prefix}${fname} ${lname}`.trim();

        // 3) email
        const email = user_id ? `st${user_id}@pcru.ac.th` : "";

        // 4) role
        const role_id = 1;

        // 5) birth_date จาก DATE_OF_BIRTH
        const sqlBirthDate = safeParseBirthDateToSQL(row.DATE_OF_BIRTH);

        // 6) password จาก BIRTHDAY (เช่น 31072004 → 3107 + 04 = 310704)
        let rawPassword = user_id;
        const bdStr = String(row.BIRTHDAY || "");
        if (bdStr.length === 8) {
          rawPassword = bdStr.substring(0, 4) + bdStr.substring(6, 8);
        }

        // validate ข้อมูลสำคัญ
        if (!user_id || !full_name || !sqlBirthDate || !email) {
          skipped.push({
            user_id: user_id || "unknown",
            reason: `ข้อมูลสำคัญไม่ครบ (ID, Name, Date หรือ Email)`,
            raw_DATE_OF_BIRTH: row.DATE_OF_BIRTH,
            parsed_birth_date: sqlBirthDate,
          });
          continue;
        }

        const hashedPassword = await bcrypt.hash(rawPassword, 10);

        const insertSql = `
          INSERT INTO users
            (user_id, password, full_name, email, birth_date, role_id, faculty_id, department_id)
          VALUES
            ($1, $2, $3, $4, $5, $6, $7, $8)
          ON CONFLICT (user_id) DO NOTHING
          RETURNING user_id;
        `;

        const params = [
          user_id,
          hashedPassword,
          full_name,
          email,
          sqlBirthDate,
          role_id,
          row.FACULTY_CODE || null,
          row.MAJOR_CODE || null,
        ];

        const r = await query(insertSql, params);

        if (r.rowCount > 0) {
          inserted.push(r.rows[0].user_id);
        } else {
          skipped.push({
            user_id,
            reason: "รหัสนักศึกษานี้มีอยู่ในระบบแล้ว (ซ้ำ)",
          });
        }
      } catch (errRow) {
        console.error(`Error processing row ID ${row.STUDENT_CODE}:`, errRow);

        let reason = "เกิดข้อผิดพลาดภายใน";
        if (errRow.code === "22008") {
          reason = `รูปแบบวันที่ไม่ถูกต้อง (${row.DATE_OF_BIRTH})`;
        }
        if (errRow.code === "23505") {
          reason = `ข้อมูลซ้ำ (Email หรือ ID)`;
        }
        if (errRow.code === "23502") {
          reason = `ข้อมูลบางอย่างเป็น NULL (Database ไม่ยอมรับ)`;
        }

        skipped.push({
          user_id: row.STUDENT_CODE || "unknown",
          reason,
          error: errRow.message,
          raw_DATE_OF_BIRTH: row.DATE_OF_BIRTH,
        });
      }
    }

    console.log(
      `Bulk Insert Finished. Success: ${inserted.length}, Skipped: ${skipped.length}`
    );
    console.log("Skipped details:", JSON.stringify(skipped, null, 2));

    return res.json({
      message: "ดำเนินการนำเข้าข้อมูลเสร็จสิ้น",
      summary: {
        total: rows.length,
        success_count: inserted.length,
        skipped_count: skipped.length,
      },
      inserted_ids: inserted,
      skipped_details: skipped,
    });
  } catch (error) {
    console.error("Bulk Insert Global Error:", error);
    return res.status(500).json({
      message: "เกิดข้อผิดพลาดที่เซิร์ฟเวอร์",
      error: error.message,
    });
  }
};
