// src/FaceCheckByCodePage.jsx
import React, { useState } from "react";
import "bootstrap/dist/css/bootstrap.min.css";
import axios from "../axiosConfig";


const FaceCheckByCodePage = () => {
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [classInfo, setClassInfo] = useState(null);
  const [error, setError] = useState(null);

  const handleChange = (e) => {
    // ให้เป็นตัวใหญ่ + ตัดช่องว่าง
    const value = e.target.value.toUpperCase().replace(/\s/g, "");
    // limit 6 ตัว
    if (value.length <= 10) {
      setCode(value);
      setError(null);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setClassInfo(null);



    try {
      setLoading(true);
      // เรียก API backend หา classroom ตาม code
      const res = await axios.post("/camera/checkin/by-code", { code });
      const data = res.data?.data || res.data;

      setClassInfo(data);
    } catch (err) {
      console.error("checkin by code error:", err);
      setError(
        err.response?.data?.message ||
          "ไม่พบห้องเรียนตามโค้ดที่กรอก กรุณาตรวจสอบอีกครั้ง"
      );
    } finally {
      setLoading(false);
    }
  };

  const handleStartAttendance = () => {
    // TODO: ไว้ต่อยอดไปหน้าเปิดกล้องเช็คชื่อ
    // เช่น navigate(`/camera/checkin/${classInfo.classroom_id}`);
    console.log("Start attendance for classroom:", classInfo);
    window.location = `/CameraCheckinPage/${code}`
  };

  return (
    <div className="d-flex" style={{ minHeight: "100vh", background: "linear-gradient(135deg,#f3e8ff 0%,#ffffff 40%,#eef2ff 100%)" }}>
      {/* ถ้ามี Navbar ด้านซ้ายเหมือนหน้าอื่น */}

      <div className="flex-grow-1 d-flex align-items-center justify-content-center p-3">
        <div
          className="card shadow-lg border-0"
          style={{
            maxWidth: "420px",
            width: "100%",
            borderRadius: "1.25rem",
          }}
        >
          <div className="card-body p-4">
            <div className="text-center mb-3">
              <div
                className="rounded-circle d-inline-flex align-items-center justify-content-center mb-2"
                style={{
                  width: "56px",
                  height: "56px",
                  background:
                    "radial-gradient(circle at 30% 20%, #a855f7, #4c1d95)",
                  color: "white",
                  fontSize: "1.5rem",
                  fontWeight: 600,
                }}
              >
                QR
              </div>
              <h5 className="fw-semibold mb-1">
                เข้าระบบเช็คชื่อด้วยโค้ดห้องเรียน
              </h5>
              <p className="text-muted small mb-0">
                กรุณากรอกโค้ด 6 ตัวจากหน้าจอห้องเรียน เพื่อเริ่มต้นการเช็คชื่อ
              </p>
            </div>

            <form onSubmit={handleSubmit} className="mb-3">
              <label className="form-label small text-secondary">
                โค้ดห้องเรียน
              </label>
              <div className="input-group mb-2">
                <input
                  type="text"
                  className="form-control text-center fw-bold"
                  placeholder="เช่น AB12CD"
                  value={code}
                  onChange={handleChange}
                  maxLength={10}
                  style={{
                    letterSpacing: "0.25em",
                    textTransform: "uppercase",
                    fontSize: "1.1rem",
                  }}
                />
              </div>
              <div className="d-flex justify-content-between align-items-center mb-2">
                <small className="text-muted">
                  ใช้ตัวอักษร A–Z และตัวเลข 0–9
                </small>
                <small className={code.length === 6 ? "text-success" : "text-muted"}>
                  {code.length}/6
                </small>
              </div>

              {error && (
                <div className="alert alert-danger py-2 small mb-2">
                  {error}
                </div>
              )}

              <button
                type="submit"
                className="btn w-100 text-white"
                disabled={loading}
                style={{
                  background:
                    "linear-gradient(135deg,#8b5cf6 0%,#6366f1 40%,#4f46e5 100%)",
                  border: "none",
                  borderRadius: "999px",
                  boxShadow:
                    "0 10px 20px rgba(79,70,229,0.25), 0 0 0 1px rgba(255,255,255,0.4)",
                }}
              >
                {loading ? (
                  <>
                    <span
                      className="spinner-border spinner-border-sm me-2"
                      role="status"
                    />
                    กำลังตรวจสอบโค้ด...
                  </>
                ) : (
                  "ยืนยันโค้ดและเลือกห้องเรียน"
                )}
              </button>
            </form>

            {classInfo && (
              <div className="border rounded-3 p-3 bg-light-subtle mb-2">
                <div className="d-flex justify-content-between align-items-center mb-1">
                  <div>
                    <div className="small text-secondary">พบห้องเรียน</div>
                    <div className="fw-semibold">
                      {classInfo.course_name} ({classInfo.section})
                    </div>
                    <div className="small text-muted">
                      ห้องเรียน ID: {classInfo.classroom_id}
                    </div>
                  </div>
                  <span className="badge bg-success-subtle text-success border border-success-subtle">
                    READY
                  </span>
                </div>
                <button
                  type="button"
                  className="btn btn-sm btn-outline-primary w-100 mt-2"
                  onClick={handleStartAttendance}
                >
                  เริ่มเช็คชื่อในห้องนี้
                </button>
              </div>
            )}

            <div className="text-center mt-2">
              <small className="text-muted">
                ปัญหาในการกรอกโค้ด? แจ้งอาจารย์ผู้สอนให้ตรวจสอบโค้ดห้องเรียน
              </small>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default FaceCheckByCodePage;
