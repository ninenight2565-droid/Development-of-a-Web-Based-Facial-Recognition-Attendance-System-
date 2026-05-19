// Face/faceProxyController.js
import axios from "axios";
import FormData from "form-data";
import fs from "fs";
import path from "path";
import crypto from "crypto";
import { query } from "../db.js";

const FACE_SERVICE_URL =
    process.env.FACE_SERVICE_URL || "http://localhost:5001"; // URL ของ FastAPI

// ========== 1) ตรวจรูปทีละใบ (ใช้ตอน upload ช่องละรูป) ==========
export const proxyValidateFace = async (req, res) => {
  try {
    const file = req.file;

    if (!file) {
      return res.status(400).json({
        message: "กรุณาอัปโหลดไฟล์รูปภาพ (field: image)",
      });
    }

    let fileBytes;
    if (file.buffer) {
      fileBytes = file.buffer;
    } else if (file.path) {
      fileBytes = fs.readFileSync(file.path);
    } else {
      return res.status(400).json({
        message: "ไม่พบข้อมูลไฟล์สำหรับส่งไป Face Service",
      });
    }

    const formData = new FormData();
    formData.append("image", fileBytes, {
      filename: file.originalname || "image.jpg",
      contentType: file.mimetype,
    });

    const pythonRes = await axios.post(
      `${FACE_SERVICE_URL}/api/face/quality`,
      formData,
      {
        headers: formData.getHeaders(),
        timeout: 10000,
      }
    );

    const data = pythonRes.data;

    // ✅ ลบไฟล์ที่เซฟไว้ (กรณีใช้ diskStorage)
    if (file.path) {
      try {
        fs.unlinkSync(file.path);
      } catch (e) {
        console.error("unlink temp validate image error:", e.message);
      }
    }

    return res.json({
      message: data.ok ? "ตรวจสอบรูปภาพเรียบร้อย" : "รูปภาพไม่ผ่านเกณฑ์",
      data,
    });
  } catch (err) {
    console.error(
      "proxyValidateFace error:",
      err.response?.status,
      err.response?.data || err.message
    );

    return res.status(500).json({
      message: "ไม่สามารถตรวจสอบรูปภาพได้",
    });
  }
};

// ลงทะเบียนใบหน้าจาก 3 รูป
export const proxyRegisterFace = async (req, res) => {
  try {
    const files = req.files || [];

    if (files.length !== 3) {
      return res.status(400).json({
        message: "ต้องอัปโหลดรูปจำนวน 3 รูป (field: images)",
      });
    }

    // เอา user_id จาก token / req.user
    const userId =
      req.user?.user_id || req.user?.id || req.body.userId || req.params.userId;

    if (!userId) {
      return res.status(400).json({
        message: "ไม่พบรหัสผู้ใช้ (userId) สำหรับบันทึกข้อมูลใบหน้า",
      });
    }

    // ---------- 0) ส่งรูปไปให้ FastAPI ทำ enroll ----------
    const formData = new FormData();

    for (const file of files) {
      let fileBytes;

      if (file.buffer) {
        fileBytes = file.buffer; // memoryStorage
      } else if (file.path) {
        fileBytes = fs.readFileSync(file.path); // diskStorage
      } else {
        return res.status(400).json({
          message: "ไม่พบข้อมูลไฟล์สำหรับส่งไป Face Service",
        });
      }

      formData.append("images", fileBytes, {
        filename: file.originalname || "image.jpg",
        contentType: file.mimetype,
      });
    }

    const pythonRes = await axios.post(
      `${FACE_SERVICE_URL}/api/face/enroll`,
      formData,
      {
        headers: formData.getHeaders(),
        timeout: 20000,
      }
    );

    const data = pythonRes.data;
    console.log("Face enroll response:", data);

    if (!data.ok) {
      return res.status(400).json({
        message:
          "มีรูปบางรูปไม่ผ่านเกณฑ์ กรุณาตรวจสอบคุณภาพรูปภาพอีกครั้ง",
        data,
      });
    }

    // ---------- 1) UPDATE / INSERT face_data ----------
    const embeddingArray = data.embedding || [];
    const embeddingText = JSON.stringify(embeddingArray);

    const existing = await query(
      "SELECT id FROM face_data WHERE user_id = $1 LIMIT 1",
      [userId]
    );

    if (existing.rowCount > 0) {
      await query(
        "UPDATE face_data SET face_embedding = $2 WHERE user_id = $1",
        [userId, embeddingText]
      );
    } else {
      await query(
        "INSERT INTO face_data (user_id, face_embedding) VALUES ($1, $2)",
        [userId, embeddingText]
      );
    }

    // ---------- 2) ลบรูปเก่าที่ไม่ใช่ is_primary (ทั้งในโฟลเดอร์และ DB) ----------
    // is_primary != true → ใช้เงื่อนไข SQL: is_primary IS NOT TRUE
    const oldPhotos = await query(
      `
      SELECT id, file_path 
      FROM user_photos 
      WHERE user_id = $1 
        AND (is_primary IS NOT TRUE)
    `,
      [userId]
    );

    console.log(
      `proxyRegisterFace: found ${oldPhotos.rowCount} old non-primary photos`
    );

    for (const row of oldPhotos.rows) {
      // normalize path ให้เป็น "/" เผื่อของเก่าใช้ "\"
      const dbPath = (row.file_path || "").replace(/\\/g, "/");
      const absPath = path.resolve("Image", dbPath);

      try {
        if (fs.existsSync(absPath)) {
          fs.unlinkSync(absPath);
          console.log("Deleted old file:", absPath);
        } else {
          console.log("Old file not found (ok):", absPath);
        }
      } catch (e) {
        console.error("unlink old image error:", absPath, e.message);
      }
    }

    await query(
      `
      DELETE FROM user_photos 
      WHERE user_id = $1 
        AND (is_primary IS NOT TRUE)
    `,
      [userId]
    );

    // ---------- 3) เซฟรูปใหม่ 3 รูป + เพิ่มเข้า user_photos (is_primary = false) ----------
    const baseDir = path.resolve("Image", "faces", String(userId));
    if (!fs.existsSync(baseDir)) {
      fs.mkdirSync(baseDir, { recursive: true });
    }

    const savedFiles = [];

    for (const file of files) {
      let fileBytes;
      if (file.buffer) {
        fileBytes = file.buffer;
      } else if (file.path) {
        fileBytes = fs.readFileSync(file.path);
      } else {
        continue;
      }

      const ext =
        file.mimetype === "image/png"
          ? ".png"
          : file.mimetype === "image/webp"
          ? ".webp"
          : ".jpg";

      const randomName = crypto.randomBytes(16).toString("hex") + ext;

      // path จริงบนดิสก์
      const absPath = path.join(baseDir, randomName);
      fs.writeFileSync(absPath, fileBytes);

      // path ที่เซฟใน DB → บังคับใช้ "/" เสมอ
      const relativePath = `faces/${userId}/${randomName}`;

      savedFiles.push({
        fileName: randomName,
        filePath: relativePath,
      });

      await query(
        `
        INSERT INTO user_photos (user_id, file_name, file_path, is_primary)
        VALUES ($1, $2, $3, $4)
      `,
        [userId, randomName, relativePath, false] // is_primary = false
      );
    }

    return res.status(200).json({
      message: "อัปเดตข้อมูลใบหน้าและบันทึกรูปสำเร็จ",
      data: {
        embeddingSaved: true,
        files: savedFiles,
        faceService: data,
      },
    });
  } catch (err) {
    console.error(
      "proxyRegisterFace error:",
      err.response?.data || err.message || err
    );

    if (err.response?.data) {
      return res.status(err.response.status || 500).json({
        message:
          err.response.data.detail ||
          err.response.data.message ||
          "เกิดข้อผิดพลาดจาก Face Service",
        error: err.response.data,
      });
    }

    return res.status(500).json({
      message: "ไม่สามารถบันทึกใบหน้าได้",
    });
  }
};