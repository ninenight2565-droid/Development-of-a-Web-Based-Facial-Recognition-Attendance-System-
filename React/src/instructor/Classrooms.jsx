import React, { useEffect, useState, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import Navbar from "./Navbar";
import axios from "../axiosConfig";
import Swal from "sweetalert2";
import "./Style/Courses.css";

// 🎨 นำเข้าฟอนต์ Prompt สำหรับความสวยงาม
const fontFamily = "'Prompt', sans-serif";

const getGradient = (char) => {
  const gradients = [
    "linear-gradient(135deg, #667eea 0%, #764ba2 100%)", // Deep Blue Purple
    "linear-gradient(135deg, #2af598 0%, #009efd 100%)", // Fresh Green Blue
    "linear-gradient(135deg, #ff9a9e 0%, #fecfef 99%, #fecfef 100%)", // Soft Pink
    "linear-gradient(135deg, #f6d365 0%, #fda085 100%)", // Warm Orange
    "linear-gradient(135deg, #89f7fe 0%, #66a6ff 100%)", // Sky Blue
    "linear-gradient(135deg, #ff0844 0%, #ffb199 100%)", // Red Orange
  ];
  const index = char ? char.charCodeAt(0) % gradients.length : 0;
  return gradients[index];
};

export default function InstructorClassroomList() {
  const navigate = useNavigate();
  const [classrooms, setClassrooms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState({ search: "", year: "", semester: "" });
  const token = localStorage.getItem("token");

  const fetchClassrooms = async () => {
    try {
      setLoading(true);
      const res = await axios.get(`/instructor/classrooms`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setClassrooms(res.data.data || []);
    } catch (err) {
      console.error(err);
      Swal.fire({ icon: "error", title: "ผิดพลาด", text: "โหลดข้อมูลไม่สำเร็จ" });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchClassrooms(); }, []);

  const groupedClassrooms = useMemo(() => {
    const filtered = classrooms.filter((c) => {
      const searchLower = filters.search.toLowerCase();
      const matchSearch = (c.code + c.name + c.section).toLowerCase().includes(searchLower);
      const matchYear = filters.year ? c.year.toString() === filters.year : true;
      const matchSemester = filters.semester ? c.semester.toString() === filters.semester : true;
      return matchSearch && matchYear && matchSemester;
    });

    const groups = filtered.reduce((acc, curr) => {
      const key = `${curr.year}/${curr.semester}`;
      if (!acc[key]) acc[key] = [];
      acc[key].push(curr);
      return acc;
    }, {});

    const sortedKeys = Object.keys(groups).sort((a, b) => {
      const [yA, sA] = a.split("/").map(Number);
      const [yB, sB] = b.split("/").map(Number);
      return yA !== yB ? yB - yA : sB - sA;
    });

    return { groups, sortedKeys };
  }, [classrooms, filters]);

  const filterOptions = useMemo(() => {
    const years = [...new Set(classrooms.map((c) => c.year))].sort((a, b) => b - a);
    const semesters = [...new Set(classrooms.map((c) => c.semester))].sort();
    return { years, semesters };
  }, [classrooms]);

  const handleFilterChange = (key, value) => setFilters((prev) => ({ ...prev, [key]: value }));

  return (
    <div className="d-flex bg-light min-vh-100" style={{ fontFamily: fontFamily }}>

  <div style={{ 
      flexShrink: 0, 
      width: '280px', // หรือความกว้างที่คุณต้องการ
      position: 'sticky', 
      top: 0, 
      height: '100vh', 
      zIndex: 1000 
  }}>
    <Navbar />
  </div>

      <div className="flex-grow-1 p-4 p-md-5 dashboard-content position-relative" style={{ minWidth: 0 }}>        {/* ✨ CSS Styles for 10/10 Look */}
        <style>{`
          @import url('https://fonts.googleapis.com/css2?family=Prompt:wght@300;400;500;600;700&display=swap');
          
          .glass-effect {
            background: rgba(255, 255, 255, 0.85);
            backdrop-filter: blur(12px);
            -webkit-backdrop-filter: blur(12px);
            border: 1px solid rgba(255, 255, 255, 0.5);
          }

          .card-hover-effect {
            transition: all 0.4s cubic-bezier(0.175, 0.885, 0.32, 1.275);
            border: 1px solid rgba(0,0,0,0.05);
            overflow: hidden;
          }

          .card-hover-effect:hover {
            transform: translateY(-8px);
            box-shadow: 0 20px 40px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04);
          }
          
          .card-hover-effect:hover .arrow-icon {
            transform: translateX(5px) scale(1.1);
            color: var(--bs-primary);
          }
          
          .card-hover-effect:hover .student-bg {
            background: var(--bs-primary);
            color: white;
            transform: scale(1.1);
          }

          .card-hover-effect:hover .header-overlay {
            opacity: 1;
          }

          .arrow-icon {
            transition: all 0.3s ease;
          }

          .student-bg {
            transition: all 0.3s ease;
          }

          /* Smooth Fade In Up Animation */
          @keyframes fadeInUp {
            from { opacity: 0; transform: translateY(20px); }
            to { opacity: 1; transform: translateY(0); }
          }
          .animate-fade-up {
            animation: fadeInUp 0.6s ease-out forwards;
            opacity: 0;
          }

          /* Custom Scrollbar */
          ::-webkit-scrollbar { width: 8px; }
          ::-webkit-scrollbar-track { background: #f1f1f1; }
          ::-webkit-scrollbar-thumb { background: #c1c1c1; border-radius: 4px; }
          ::-webkit-scrollbar-thumb:hover { background: #a8a8a8; }

          .btn-gradient {
            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
            border: none;
            transition: transform 0.2s, box-shadow 0.2s;
          }
          .btn-gradient:hover {
            transform: translateY(-2px);
            box-shadow: 0 10px 20px rgba(118, 75, 162, 0.3);
            background: linear-gradient(135deg, #764ba2 0%, #667eea 100%);
          }
        `}</style>

        {/* Header Section */}
        <div className="card border-0 shadow-sm rounded-4 mb-5">
          <div className="card-body p-4">
            <div className="d-flex justify-content-between align-items-center">

              {/* ส่วนข้อความ */}
              <div className="animate-fade-up" style={{ animationDelay: '0.1s' }}>
                <h2 className="fw-bold text-dark mb-1" style={{ letterSpacing: '-0.5px' }}>
                  📂 ชั้นเรียนของฉัน
                </h2>
                <p className="text-muted mb-0">
                  จัดการรายวิชาและนักศึกษาทั้งหมดของคุณ
                </p>
              </div>

              {/* พื้นที่สำหรับปุ่ม Action (ถ้ามี) เช่น ปุ่มสร้างห้องเรียน */}
              {/* <div>
          <button className="btn btn-primary">สร้างห้องเรียน</button>
      </div> */}

            </div>
          </div>
        </div>

        {/* Modern Filter Bar */}
        <div className="glass-effect p-3 rounded-4 shadow-sm mb-5 animate-fade-up" style={{ animationDelay: '0.3s' }}>
          <div className="row g-3 align-items-center">
            <div className="col-md-5">
              <div className="position-relative">
                <i className="bi bi-search position-absolute top-50 start-3 translate-middle-y text-muted" style={{ left: '15px' }}></i>
                <input
                  type="text"
                  className="form-control bg-light border-0 rounded-pill ps-5 py-2.5 fw-light text-dark"
                  placeholder="ค้นหารหัสวิชา, ชื่อวิชา..."
                  value={filters.search}
                  onChange={(e) => handleFilterChange("search", e.target.value)}
                  style={{ fontSize: '0.95rem' }}
                />
              </div>
            </div>
            <div className="col-6 col-md-2">
              <select className="form-select bg-light border-0 rounded-pill py-2.5 fw-light text-secondary"
                value={filters.year} onChange={(e) => handleFilterChange("year", e.target.value)}>
                <option value="">ทุกปีการศึกษา</option>
                {filterOptions.years.map((y) => <option key={y} value={y}>{y}</option>)}
              </select>
            </div>
            <div className="col-6 col-md-2">
              <select className="form-select bg-light border-0 rounded-pill py-2.5 fw-light text-secondary"
                value={filters.semester} onChange={(e) => handleFilterChange("semester", e.target.value)}>
                <option value="">ทุกเทอม</option>
                {filterOptions.semesters.map((s) => <option key={s} value={s}>เทอม {s}</option>)}
              </select>
            </div>
            <div className="col-md-auto ms-auto">
              <button className="btn btn-link text-decoration-none text-muted fw-medium px-3 py-2 hover-text-primary"
                onClick={() => setFilters({ search: "", year: "", semester: "" })}>
                ล้างค่า
              </button>
            </div>
          </div>
        </div>

        {/* Loading Skeleton */}
        {loading && (
          <div className="row g-4 animate-fade-up">
            {[1, 2, 3, 4, 5, 6].map(i => (
              <div className="col-12 col-md-6 col-xl-4 col-xxl-3" key={i}>
                <div className="card h-100 border-0 shadow-sm rounded-4 overflow-hidden">
                  <div className="bg-secondary bg-opacity-10" style={{ height: '100px' }}></div>
                  <div className="card-body">
                    <div className="placeholder-glow">
                      <span className="placeholder col-7 rounded bg-secondary bg-opacity-25 mb-2"></span>
                      <span className="placeholder col-4 rounded bg-secondary bg-opacity-25"></span>
                      <hr className="my-3 opacity-25" />
                      <div className="d-flex justify-content-between align-items-center">
                        <span className="placeholder col-3 rounded bg-secondary bg-opacity-25"></span>
                        <span className="placeholder col-2 rounded bg-secondary bg-opacity-25"></span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Content Area */}
        {!loading && (
          <div className="">
            {groupedClassrooms.sortedKeys.length > 0 ? (
              groupedClassrooms.sortedKeys.map((key, groupIdx) => {
                const [year, semester] = key.split("/");
                return (
                  // ✨ 1. WRAPPER CARD: ครอบกลุ่มปีการศึกษาด้วย Card
                  <div
                    key={key}
                    className="card border-0 shadow-sm rounded-4 mb-5 animate-fade-up overflow-hidden"
                    style={{ animationDelay: `${groupIdx * 0.1 + 0.4}s` }}
                  >
                    <div className="card-body p-4"> {/* เพิ่ม Padding ให้เนื้อหา */}

                      {/* ✨ 2. GROUP HEADER: ส่วนหัวของกลุ่มปีการศึกษา */}
                      <div className="d-flex align-items-center justify-content-between mb-4 border-bottom pb-3">
                        <div className="d-flex align-items-center">
                          <div className="bg-primary bg-opacity-10 text-primary rounded-circle d-flex align-items-center justify-content-center me-3" style={{ width: '45px', height: '45px' }}>
                            <i className="bi bi-calendar-check fs-4"></i>
                          </div>
                          <div>
                            <h5 className="fw-bold text-dark mb-0">ปีการศึกษา {year}</h5>
                            <small className="text-muted">
                              ภาคเรียนที่ <span className="fw-bold text-primary">{semester}</span>
                            </small>
                          </div>
                        </div>
                        {/* Badge บอกจำนวนวิชาในเทอมนี้ (Optional) */}
                        <span className="badge bg-light text-secondary border rounded-pill px-3">
                          {groupedClassrooms.groups[key].length} รายวิชา
                        </span>
                      </div>

                      {/* ✨ 3. GRID CONTENT: ส่วนแสดงรายการวิชา (เหมือนเดิมแต่จัดระเบียบ) */}
                      <div className="row g-4">
                        {groupedClassrooms.groups[key].map((cls, idx) => (
                          <div className="col-12 col-md-6 col-xl-4 col-xxl-3" key={cls.classroom_id}>

                            {/* --- INNER CARD: การ์ดรายวิชา (คงรูปแบบเดิมที่คุณทำไว้สวยแล้ว) --- */}
                            <div
                              className="card h-100 border-0 shadow-sm rounded-4 overflow-hidden card-hover-effect bg-white"
                              onClick={() => navigate(`/instructor/classroom/${cls.classroom_id}`)}
                              style={{ cursor: 'pointer', transition: 'transform 0.2s' }}
                            >
                              {/* Header Banner Gradient */}
                              <div
                                className="position-relative d-flex align-items-center justify-content-center p-4"
                                style={{
                                  background: getGradient(cls.code),
                                  height: '110px',
                                }}
                              >
                                <span className="text-white fw-bold display-6 text-truncate"
                                  style={{
                                    textShadow: '0 4px 10px rgba(0,0,0,0.15)',
                                    letterSpacing: '1px',
                                    fontFamily: 'monospace'
                                  }}>
                                  {cls.code}
                                </span>

                                <div className="position-absolute top-0 end-0 m-3 dropdown" onClick={(e) => e.stopPropagation()}>
                                  <button className="btn btn-sm btn-white text-white rounded-circle shadow-sm opacity-75 border-0 hover-opacity-100 transition-all"
                                    style={{ background: 'rgba(255,255,255,0.2)', backdropFilter: 'blur(5px)' }}
                                    data-bs-toggle="dropdown">
                                    <i className="bi bi-three-dots-vertical fw-bold"></i>
                                  </button>
                                  <ul className="dropdown-menu dropdown-menu-end shadow border-0 rounded-3 py-2 animate-fade-up" style={{ zIndex: 1050 }}>
                                    <li><h6 className="dropdown-header text-muted small fw-bold px-3">ตัวเลือก</h6></li>
                                    <li><button className="dropdown-item rounded-2 px-3"><i className="bi bi-pencil-square me-2 text-primary"></i>แก้ไขข้อมูล</button></li>
                                    <li><hr className="dropdown-divider my-1 opacity-0" /></li>
                                    <li><button className="dropdown-item rounded-2 px-3 text-danger hover-bg-light"><i className="bi bi-trash me-2"></i>ลบชั้นเรียน</button></li>
                                  </ul>
                                </div>
                              </div>

                              {/* Card Body */}
                              <div className="card-body pt-3 pb-3 px-4 d-flex flex-column">
                                <h5 className="fw-bold text-dark mb-2 text-truncate" title={cls.name} style={{ lineHeight: '1.4' }}>
                                  {cls.name}
                                </h5>

                                <p className="text-muted small mb-4 d-flex align-items-center">
                                  <i className="bi bi-hash me-1 opacity-50"></i>
                                  Section <span className="fw-bold text-dark ms-1">{cls.section}</span>
                                </p>

                                <hr className="my-auto opacity-10 border-dashed" />

                                {/* Footer Stats */}
                                <div className="d-flex justify-content-between align-items-center mt-auto pt-3">
                                  <div className="d-flex align-items-center" title="จำนวนนักศึกษา">
                                    <div className="bg-primary bg-opacity-10 text-primary rounded-3 me-2 d-flex align-items-center justify-content-center student-bg"
                                      style={{ width: '36px', height: '36px' }}>
                                      <i className="bi bi-people-fill fs-6"></i>
                                    </div>
                                    <div>
                                      <span className="fw-bold text-dark fs-6">{cls.student_count}</span>
                                      <span className="text-muted ms-1" style={{ fontSize: '11px', fontWeight: '300' }}>คน</span>
                                    </div>
                                  </div>

                                  <div className="text-dark arrow-icon opacity-50">
                                    <i className="bi bi-arrow-right-circle-fill fs-4"></i>
                                  </div>
                                </div>
                              </div>
                            </div>
                            {/* --- End Inner Card --- */}

                          </div>
                        ))}
                      </div> {/* End Row */}

                    </div> {/* End Card Body */}
                  </div> // End Wrapper Card
                );
              })
            ) : (
              // Empty State (Card Style)
              <div className="card border-0 shadow-sm rounded-4 p-5 animate-fade-up">
                <div className="text-center">
                  <div className="mb-4 position-relative d-inline-block">
                    <div className="bg-light rounded-circle d-flex align-items-center justify-content-center mx-auto"
                      style={{ width: '120px', height: '120px', border: '2px dashed #dee2e6' }}>
                      <i className="bi bi-inbox fs-1 text-muted"></i>
                    </div>
                  </div>
                  <h4 className="fw-bold text-dark">ไม่พบข้อมูลห้องเรียน</h4>
                  <p className="text-muted">ลองปรับตัวกรองค้นหาดูใหม่อีกครั้ง หรือเริ่มสร้างชั้นเรียนใหม่</p>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}