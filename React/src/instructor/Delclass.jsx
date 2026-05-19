import React, { useState, useEffect } from "react";
import { useParams, useNavigate } from "react-router-dom";
import Navbar from "./Navbar";
import axios from "../axiosConfig";
import Swal from "sweetalert2";

export default function DeleteClassroom() {
  const { id: encryptedId } = useParams();
  const navigate = useNavigate();

  // State
  const [realId, setRealId] = useState(null);
  const [classroom, setClassroom] = useState(null);
  const [loading, setLoading] = useState(true);
  
  // Inputs
  const [confirmInput, setConfirmInput] = useState(""); 
  const [password, setPassword] = useState("");         
  
  const [isDeleting, setIsDeleting] = useState(false);

  // 1. ถอดรหัส ID
  useEffect(() => {
    if (encryptedId) {
      try {
        const decodedString = atob(decodeURIComponent(encryptedId));
        setRealId(decodedString);
      } catch (e) {
        Swal.fire("Error", "URL ไม่ถูกต้อง", "error");
        navigate(-1);
      }
    }
  }, [encryptedId, navigate]);

  // 2. โหลดข้อมูลห้องเรียน
  useEffect(() => {
    const fetchClassroomInfo = async () => {
      if (!realId) return;
      try {
        setLoading(true);
        const res = await axios.get(`/classrooms/${realId}`);
        // ปรับ structure ตาม API จริงของคุณ
        setClassroom(res.data.data || res.data);
      } catch (err) {
        Swal.fire("Error", "ไม่พบข้อมูลห้องเรียน", "error");
        navigate(-1);
      } finally {
        setLoading(false);
      }
    };
    fetchClassroomInfo();
  }, [realId, navigate]);

  // สร้างข้อความที่ต้องพิมพ์ยืนยัน (Target String)
  // Format: รหัสวิชา/ปี-Section (เช่น CS101/2567-1)
  const getVerificationString = () => {
    if (!classroom) return "";
    return `${classroom.subject_code}/${classroom.year}-${classroom.section}`;
  };

  const verificationText = getVerificationString();
  const isCodeMatch = confirmInput === verificationText;

  // ฟังก์ชันลบ
  const handleDelete = async () => {
    // Check 1: ข้อความต้องตรงเป๊ะ
    if (!isCodeMatch) return;

    // Check 2: ต้องใส่รหัสผ่าน
    if (!password) {
      Swal.fire({
        icon: "warning",
        title: "กรุณาระบุรหัสผ่าน",
        confirmButtonColor: "#f39c12",
      });
      return;
    }

    // Check 3: Final Confirm
    const confirmResult = await Swal.fire({
      title: 'ยืนยันการลบครั้งสุดท้าย',
      html: `คุณกำลังจะลบห้องเรียน <b>${verificationText}</b><br/>ข้อมูลทั้งหมดจะหายไปและกู้คืนไม่ได้`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#dc3545',
      cancelButtonColor: '#6c757d',
      confirmButtonText: 'ลบข้อมูลทันที',
      cancelButtonText: 'ยกเลิก'
    });

    if (!confirmResult.isConfirmed) return;

    try {
      setIsDeleting(true);
        
      await axios.delete(`/instructor/classroom/${realId}`, {
        data: {
          confirmCode: confirmInput, // ส่งข้อความเต็มไปให้ Backend เก็บ Log หรือตรวจสอบ
          password: password
        }
      });

      await Swal.fire({
        icon: "success",
        title: "ลบห้องเรียนเรียบร้อย",
        timer: 2000,
        showConfirmButton: false,
      });

      window.location.href = "/instructor/dashboard"; 

    } catch (err) {
      console.error("Delete error:", err);
      Swal.fire({
        icon: "error",
        title: "ลบไม่สำเร็จ",
        text: err.response?.data?.message || "รหัสผ่านไม่ถูกต้อง",
      });
      setIsDeleting(false);
    }
  };

  if (loading || !realId || !classroom) {
    return (
      <div className="d-flex bg-light min-vh-100">
        <Navbar />
        <div className="flex-grow-1 p-4 d-flex justify-content-center align-items-center">
          <div className="spinner-border text-primary" role="status"></div>
        </div>
      </div>
    );
  }

  return (
    <div className="d-flex bg-light min-vh-100">
      <Navbar />

      <div className="flex-grow-1 p-4 d-flex justify-content-center align-items-center">
        
        <div 
          className="bg-white p-5 shadow-sm rounded-4 text-center border-danger border-top border-5"
          style={{ maxWidth: "600px", width: "100%" }}
        >
          
          <div className="mb-4 text-danger">
            <i className="bi bi-shield-exclamation" style={{ fontSize: "4rem" }}></i>
          </div>

          <h2 className="fw-bold text-danger mb-2">ลบห้องเรียนถาวร</h2>
          <p className="text-muted small mb-4">
            กรุณาตรวจสอบข้อมูลให้แน่ชัดก่อนดำเนินการ<br/>
            เมื่อลบแล้วจะไม่สามารถกู้คืนประวัติการเข้าเรียนได้
          </p>

          {/* Classroom Details Box */}
          <div className="bg-light border rounded-4 p-3 mb-4 text-start">
            <div className="row g-2">
                <div className="col-12 d-flex justify-content-between">
                    <span className="text-muted small">ชื่อวิชา</span>
                    <span className="fw-semibold text-end">{classroom.subject_name}</span>
                </div>
                <div className="col-12"><hr className="my-1 opacity-25"/></div>
                <div className="col-4">
                    <small className="d-block text-muted" style={{fontSize: '0.75rem'}}>รหัสวิชา</small>
                    <span className="fw-bold text-dark">{classroom.subject_code}</span>
                </div>
                <div className="col-4 text-center">
                    <small className="d-block text-muted" style={{fontSize: '0.75rem'}}>ปีการศึกษา</small>
                    <span className="fw-bold text-dark">{classroom.year}</span>
                </div>
                <div className="col-4 text-end">
                    <small className="d-block text-muted" style={{fontSize: '0.75rem'}}>Section</small>
                    <span className="fw-bold text-dark">{classroom.section}</span>
                </div>
            </div>
          </div>

          <div className="text-start d-grid gap-3 mb-4">
            
            {/* Input 1: Verification String */}
            <div>
              <label className="form-label text-secondary small fw-bold mb-1">
                1. พิมพ์ข้อความยืนยันด้านล่างให้ตรงกันทุกตัวอักษร
              </label>
              
              {/* Copyable Target Text */}
              <div className="mb-2 p-2 bg-light-subtle border border-dashed rounded text-center">
                <code className="fs-5 fw-bold text-danger user-select-all">
                    {verificationText}
                </code>
              </div>

              <input
                type="text"
                className={`form-control form-control-lg text-center fw-bold ${
                    confirmInput && !isCodeMatch ? 'is-invalid' : ''
                } ${isCodeMatch ? 'is-valid' : ''}`}
                placeholder={verificationText}
                value={confirmInput}
                onChange={(e) => setConfirmInput(e.target.value)}
                onPaste={(e) => e.preventDefault()} // Option: ป้องกันการ Paste เพื่อบังคับพิมพ์ (เอาออกได้ถ้าใจดี)
                autoComplete="off"
              />
              <div className="form-text small text-center mt-1">
                พิมพ์: รหัสวิชา / ปีการศึกษา - Section
              </div>
            </div>

            {/* Input 2: Password */}
            <div>
              <label className="form-label text-secondary small fw-bold mb-1">
                2. รหัสผ่าน Login ของคุณ
              </label>
              <input
                type="password"
                className="form-control form-control-lg"
                placeholder="Password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>

          </div>

          {/* Action Buttons */}
          <div className="d-grid gap-2">
            <button
              className="btn btn-danger py-3 rounded-3 fw-bold shadow-sm"
              onClick={handleDelete}
              disabled={!isCodeMatch || !password || isDeleting}
            >
              {isDeleting ? (
                  <span><span className="spinner-border spinner-border-sm me-2"/>กำลังตรวจสอบความปลอดภัย...</span>
              ) : (
                  <span><i className="bi bi-trash3-fill me-2"></i>ยืนยันลบห้องเรียน</span>
              )}
            </button>

            <button
              className="btn btn-link text-secondary text-decoration-none mt-2"
              onClick={() => navigate(-1)}
              disabled={isDeleting}
            >
              ยกเลิก
            </button>
          </div>

        </div>
      </div>
    </div>
  );
}