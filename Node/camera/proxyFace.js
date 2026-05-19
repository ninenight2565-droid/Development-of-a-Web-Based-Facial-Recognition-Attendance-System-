// Face/proxyFace.js
import axios from "axios";
import FormData from "form-data";

const FACE_SERVICE_URL = process.env.FACE_SERVICE_URL || "http://localhost:5001";

export const proxyRecognizeFace = async (req, res) => {
  try {
    const file = req.file;
    if (!file) {
      return res.status(400).json({
        message: "ไม่พบไฟล์ภาพ (field: image)",
      });
    }

    const { classroomId, courseCode, classroomCode } = req.body;

    const formData = new FormData();

    // ส่งภาพไปให้ FastAPI
    formData.append("image", file.buffer, {
      filename: file.originalname || "frame.jpg",
      contentType: file.mimetype || "image/jpeg",
    });

    // ส่ง scope เพื่อจำกัดกลุ่มนักศึกษา
    if (classroomId) {
      formData.append("classroomId", String(classroomId));
    }
    if (courseCode) {
      formData.append("courseCode", String(courseCode));
    }
    if (classroomCode) {
      formData.append("classroomCode", String(classroomCode));
    }

    const pythonRes = await axios.post(
      `${FACE_SERVICE_URL}/api/face/recognize`,
      formData,
      {
        headers: formData.getHeaders(),
        timeout: 20000,
      }
    );

    const data = pythonRes.data;
    console.log("Face recognize response:", data);

    // ตอนนี้ให้ frontend ได้ response ตรง ๆ จาก Python ก่อน
    // (เดี๋ยวค่อยต่อ logic บันทึก attendance จากฝั่ง Node หรือ Python)
    return res.status(200).json({
      message: "ประมวลผลใบหน้าเรียบร้อย",
      data,
    });
  } catch (err) {
    console.error("proxyRecognizeFace error:", err.response?.data || err.message || err);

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
      message: "ไม่สามารถประมวลผลใบหน้าได้",
    });
  }
};
