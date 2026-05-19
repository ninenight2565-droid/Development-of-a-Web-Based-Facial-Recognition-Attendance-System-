// src/StudentCoursesPage.jsx
import React, { useState, useEffect } from "react";
import "bootstrap/dist/css/bootstrap.min.css";
import "./styles/Dashboard.css";
import Navbar from "./Navbar";
import axios from "../axiosConfig";
import { Clock, User, FileText } from "lucide-react";
import "./styles/StudentCoursesPage.css";

const currentUserId = JSON.parse(localStorage.getItem("user"));

const StudentCoursesPage = () => {
  const [termGroups, setTermGroups] = useState([]);
  const [selectedYear, setSelectedYear] = useState("all");
  const [selectedSemester, setSelectedSemester] = useState("all");

  useEffect(() => {
    const fetchCourses = async () => {
      try {
        const res = await axios.get(
          `/students/${currentUserId.user_id}/courses`
        );
        setTermGroups(res.data.data || []);
        console.log(res.data);
      } catch (err) {
        console.error("fetchCourses error:", err);
      }
    };
    if (currentUserId?.user_id) {
      fetchCourses();
    }
  }, []);

  // ===== สร้าง list ปีจากข้อมูลจริง =====
  const yearOptions = Array.from(
    new Set(termGroups.map((g) => g.academicYear))
  ).sort((a, b) => b - a);

  // ===== Filter ตามปี + เทอม =====
  const filteredTermGroups = termGroups.filter((group) => {
    const matchYear =
      selectedYear === "all" ||
      String(group.academicYear) === String(selectedYear);
    const matchSemester =
      selectedSemester === "all" ||
      String(group.semester) === String(selectedSemester);
    return matchYear && matchSemester;
  });

  const getAttendanceColor = (rate) => {
    if (!rate && rate !== 0) return "secondary";
    if (rate >= 80) return "success";
    if (rate >= 60) return "warning";
    return "danger";
  };

  return (
    <>
      <div
        className="d-flex"
        style={{ background: "linear-gradient(135deg,#f8f5ff 0%,#fff 100%)" }}
      >
        <Navbar />

        <div className="container py-4">
          {/* Header Section */}
          <div className="mb-4 card shadow p-3">
            <h5 className="fw-semibold mb-2" style={{ color: "#111827" }}>
              รายวิชาที่ลงทะเบียน
            </h5>
            <p className="text-muted small mb-0">
              แสดงรายวิชาตามปีการศึกษาและภาคเรียน
            </p>
          </div>

          {/* Filter Card */}
          <div className="filter-card p-4 mb-4">
            <div className="row g-3">
              <div className="col-12 col-md-6">
                <label className="form-label small text-secondary mb-2">
                  ปีการศึกษา
                </label>
                <select
                  className="form-select custom-select"
                  value={selectedYear}
                  onChange={(e) => setSelectedYear(e.target.value)}
                >
                  <option value="all">ทุกปีการศึกษา</option>
                  {yearOptions.map((year) => (
                    <option key={year} value={year}>
                      ปีการศึกษา {year}
                    </option>
                  ))}
                </select>
              </div>
              <div className="col-12 col-md-6">
                <label className="form-label small text-secondary mb-2">
                  ภาคเรียน
                </label>
                <select
                  className="form-select custom-select"
                  value={selectedSemester}
                  onChange={(e) => setSelectedSemester(e.target.value)}
                >
                  <option value="all">ทุกภาคเรียน</option>
                  <option value="1">ภาคเรียนที่ 1</option>
                  <option value="2">ภาคเรียนที่ 2</option>
                </select>
              </div>
            </div>
          </div>

          {/* ถ้า filter แล้วไม่เจออะไร */}
          {filteredTermGroups.length === 0 && (
            <div className="alert alert-light border text-muted">
              ไม่พบรายวิชาตามเงื่อนไขที่เลือก
            </div>
          )}

          {/* Course Groups (หลังกรองแล้ว) */}
          {filteredTermGroups.map((group, groupIndex) => (
            <div key={groupIndex} className="mb-4">
              {/* Term Header */}
              <div className="term-group-header p-4 mb-3">
                <div className="d-flex flex-column flex-md-row justify-content-between align-items-start align-items-md-center gap-2">
                  <div className="d-flex align-items-center gap-3 flex-wrap">
                    <h6
                      className="mb-0 fw-semibold"
                      style={{ color: "#111827" }}
                    >
                      ปีการศึกษา {group.academicYear} · ภาคเรียนที่{" "}
                      {group.semester}
                    </h6>
                    {group.isCurrent && (
                      <span className="current-badge">ภาคเรียนปัจจุบัน</span>
                    )}
                  </div>
                  <span
                    className="badge"
                    style={{
                      background: "#f3f4f6",
                      color: "#6b7280",
                      fontWeight: "500",
                    }}
                  >
                    พบทั้งหมด {group.courses.length} รายวิชา
                  </span>
                </div>
              </div>

              {/* Course Cards */}
              <div className="row g-3 g-md-4">
                {group.courses.map((course) => {
                  const attendanceRate =
                    course.attendanceRate ?? 0; // กันไว้ถ้า backend ยังไม่ได้ส่งค่า

                  return (
                    <div
                      key={course.classroomId}
                      className="col-12 col-lg-6"
                    >
                      <div className="course-card">
                        {/* Card Header */}
                        <div className="course-card-header">
                          <div className="d-flex justify-content-between align-items-start mb-2">
                            <span className="course-id-badge">
                              {course.courseId}
                            </span>
                          </div>
                          <h6 className="mb-0 fw-bold">
                            {course.courseName}
                          </h6>
                        </div>

                        {/* Card Body */}
                        <div className="p-3 p-md-4">
                          {/* Instructor */}
                          <div className="info-row mb-2">
                            <User size={18} />
                            <span className="small">
                              <strong>อาจารย์:</strong>{" "}
                              {course.instructorName || "-"}
                            </span>
                          </div>

                          {/* Schedule */}
                          <div className="info-row mb-3">
                            <Clock size={18} />
                            <span className="small">
                              {course.startTime ?? "ไม่มีกำหนดการ"} -{" "}
                              {course.endTime ?? "ไม่มีกำหนดการ"}
                            </span>
                          </div>

                          {/* Attendance */}
                          <div className="mb-3">
                            <div className="d-flex justify-content-between align-items-center mb-2">
                              <span className="small fw-semibold text-muted">
                                เข้าเรียน
                              </span>
                              <span
                                className={`badge bg-${getAttendanceColor(
                                  attendanceRate
                                )}`}
                              >
                                {attendanceRate}%
                              </span>
                            </div>
                            <div className="attendance-progress">
                              <div
                                className={`attendance-bar bg-${getAttendanceColor(
                                  attendanceRate
                                )}`}
                                style={{ width: `${attendanceRate}%` }}
                              />
                            </div>
                          </div>

                          {/* Report Button */}
                          <button className="btn btn-report w-100 d-flex align-items-center justify-content-center gap-2"
                            onClick={()=>{
                                window.location = `/Student/${currentUserId.user_id}/course/report/${course.classroomId}`;
                            }}
                          >
                            
                            <FileText size={18} />
                            <span>รายงานวิชา</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    </>
  );
};

export default StudentCoursesPage;
