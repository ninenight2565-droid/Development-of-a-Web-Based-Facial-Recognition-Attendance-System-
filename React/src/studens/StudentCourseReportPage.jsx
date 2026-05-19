// src/StudentCourseReportPage.jsx
import React, { useEffect, useState } from "react";
import "bootstrap/dist/css/bootstrap.min.css";
import "./styles/Dashboard.css";
import axios from "../axiosConfig";
import { useParams, useNavigate } from "react-router-dom";

import {
  PieChart,
  Pie,
  Cell,
  Tooltip,
  Legend,
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
} from "recharts";
import Navbar from "./Navbar";

const StudentCourseReportPage = () => {
  const { classroomId } = useParams(); // /students/courses/:classroomId/report
  const navigate = useNavigate();
  const currentUser = JSON.parse(localStorage.getItem("user"));

  // ===== state หลัก =====
  const [course, setCourse] = useState(null);
  const [summary, setSummary] = useState(null);
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // ===== state สำหรับค้นหา/กรอง =====
  const [selectedPeriod, setSelectedPeriod] = useState(""); // "", "month", "week"
  const [selectedStatus, setSelectedStatus] = useState(""); // "", "present", "late", "absent"

  // ===== state สำหรับดาวน์โหลดรายงาน =====
  const [downloading, setDownloading] = useState(false);

  // ===== ดึงข้อมูลจริงจาก backend =====
  useEffect(() => {
    const fetchReport = async () => {
      try {
        if (!currentUser?.user_id || !classroomId) return;

        setLoading(true);
        setError(null);

        // GET /students/:studentId/classrooms/:classroomId/report
        const res = await axios.get(
          `/students/${currentUser.user_id}/classrooms/${classroomId}/report`
        );

        const data = res.data?.data || {};

        setCourse(data.course || null);
        setSummary(data.summary || null);
        setSessions(data.sessions || []);
      } catch (err) {
        console.error("fetch course report error:", err);
        setError(
          err.response?.data?.message ||
            "ไม่สามารถดึงข้อมูลรายงานรายวิชาได้"
        );
      } finally {
        setLoading(false);
      }
    };

    fetchReport();
  }, [classroomId, currentUser?.user_id]);

  // ===== ฟังก์ชันดาวน์โหลด Excel =====
  const handleDownloadExcel = async () => {
    try {
      if (!currentUser?.user_id || !classroomId) return;

      setDownloading(true);

      // ถ้า axiosConfig ตั้ง baseURL = http://localhost:5000/api
      // endpoint backend: GET /students/:studentId/classroom-excel/:classroomId
      const res = await axios.get(
        `/students/${currentUser.user_id}/classroom-excel/${classroomId}`,
        {
          responseType: "blob", // สำคัญมาก
        }
      );

      const blob = new Blob([res.data], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });

      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;

      const fileName = `attendance_${course?.code || "course"}_${
        currentUser.user_id
      }.xlsx`;
      link.setAttribute("download", fileName);

      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error("download excel error:", err);
      alert("ดาวน์โหลดรายงานไม่สำเร็จ");
    } finally {
      setDownloading(false);
    }
  };

  // ===== ฟังก์ชันช่วยกรองข้อมูล =====
  const filterByPeriod = (list) => {
    if (!selectedPeriod) return list;

    const now = new Date();
    const nowYear = now.getFullYear();
    const nowMonth = now.getMonth();
    const nowTime = now.getTime();
    const DAY_MS = 24 * 60 * 60 * 1000;

    return list.filter((s) => {
      if (!s.date) return false;
      const d = new Date(s.date);
      if (Number.isNaN(d.getTime())) return false;

      if (selectedPeriod === "month") {
        return d.getFullYear() === nowYear && d.getMonth() === nowMonth;
      }

      if (selectedPeriod === "week") {
        const diffDays = (nowTime - d.getTime()) / DAY_MS;
        return diffDays >= 0 && diffDays <= 7;
      }

      return true;
    });
  };

  const filterByStatus = (list) => {
    if (!selectedStatus) return list;
    return list.filter((s) => s.status === selectedStatus);
  };

  // ===== ใช้ filter กับ sessions จริง =====
  const filteredSessions = filterByStatus(filterByPeriod(sessions));

  // สรุปจากข้อมูลที่กรองแล้ว
  const presentCount = filteredSessions.filter(
    (s) => s.status === "Present"
  ).length;
  const lateCount = filteredSessions.filter(
    (s) => s.status === "late"
  ).length;
  const absentCount = filteredSessions.filter(
    (s) => s.status === "absent"
  ).length;
  const totalFiltered = filteredSessions.length;

  
  // ===== คำนวณค่าจาก summary + filter =====
  const minRequiredPercent = summary?.minRequiredPercent ?? 80;
  const attendancePercent =
    totalFiltered > 0
      ? Math.round(((presentCount + lateCount) * 100) / totalFiltered)
      : 0;

  // ===== ข้อมูลกราฟ donut =====
  const pieData = [
    { name: "มาเรียน", value: presentCount, key: "Present" },
    { name: "มาสาย", value: lateCount, key: "late" },
    { name: "ขาดเรียน", value: absentCount, key: "absent" },
  ];
  
  const PIE_COLORS = [
    "#22c55e", // เขียว มาเรียน
    "#eab308", // เหลือง มาสาย
    "#ef4444", // แดง ขาด
  ];

  // ===== ข้อมูลกราฟ per session =====
  const sessionChartData = (filteredSessions || []).map((s, index) => ({
    session: `ครั้งที่ ${s.sessionNo ?? index + 1}`,
    present: s.status === "Present" ? 1 : 0,
    late: s.status === "late" ? 1 : 0,
    absent: s.status === "absent" ? 1 : 0,
  }));
    
  
  // ===== เช็กเงื่อนไขแจ้งเตือน =====
  const isDanger =
    attendancePercent < minRequiredPercent || absentCount >= 3;

  // ===== ถ้ายังโหลดอยู่ =====
  if (loading) {
    return (
      <div className="app-wrapper d-flex">
        <div className="flex-grow-1 d-flex justify-content-center align-items-center">
          <div className="text-center text-muted">
            <div className="spinner-border text-primary mb-3" role="status" />
            <div>กำลังดึงข้อมูลรายงานรายวิชา...</div>
          </div>
        </div>
      </div>
    );
  }

  // ===== ถ้า error =====
  if (error) {
    return (
      <div className="app-wrapper d-flex">
        <div className="flex-grow-1 d-flex justify-content-center align-items-center">
          <div className="alert alert-danger">
            <div className="fw-semibold mb-1">เกิดข้อผิดพลาด</div>
            <div className="small">{error}</div>
            <button
              className="btn btn-sm btn-outline-light mt-2"
              onClick={() => navigate(-1)}
            >
              <i className="bi bi-arrow-left-short me-1" />
              กลับไปหน้ารายวิชา
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ถ้าไม่มี course เลย
  if (!course) {
    return (
      <div className="app-wrapper d-flex">
        <div className="flex-grow-1 d-flex justify-content-center align-items-center">
          <div className="alert alert-light border text-muted">
            ไม่พบข้อมูลรายวิชานี้
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="app-wrapper d-flex">
      {/* Sidebar */}
    <Navbar />

      {/* Main */}
      <div className="flex-grow-1 d-flex flex-column main-content">
        {/* Mobile Topbar */}
     

        <main className="flex-grow-1">
          <div className="container-fluid py-3 py-md-4 px-3 px-md-4">
            {/* Header */}
            <div className="d-flex flex-column flex-md-row justify-content-between align-items-md-center mb-3 gap-2">
              <div>
                <button
                  className="btn btn-link p-0 mb-1 text-decoration-none back-link"
                  onClick={() => navigate(-1)}
                >
                  <i className="bi bi-arrow-left-short me-1" />
                  กลับไปหน้ารายวิชา
                </button>
                <div className="page-header-title">
                  {course.code} · {course.name}
                </div>
                <div className="page-header-subtitle">
                  {course.section} · ปีการศึกษา {course.academicYear} ·
                  ภาคเรียนที่ {course.semester} · อาจารย์ผู้สอน{" "}
                  {course.instructor}
                </div>
              </div>

     
            </div>

            {/* Summary Cards ของวิชานี้ */}
            <section className="summary-cards-row row g-3 mb-3">
              {/* เปอร์เซ็นต์เข้าเรียน */}
              <div className="col-6 col-xl-3">
                <div className="summary-card summary-card-percent">
                  <div className="summary-card-header">
                    <span className="summary-card-label">เปอร์เซ็นต์เข้าเรียน</span>
                    <span className="summary-card-icon summary-card-icon-percent">
                      <i className="bi bi-graph-up-arrow" />
                    </span>
                  </div>
                  <div>
                    <div className="summary-card-value">
                      {attendancePercent}
                      <span style={{ fontSize: "1rem" }}>%</span>
                    </div>
                    <div className="summary-card-caption">
                      จากทั้งหมด {totalFiltered} ครั้ง
                    </div>
                    <div className="attendance-progress">
                      <div
                        className="attendance-progress-bar"
                        style={{ width: `${attendancePercent}%` }}
                      />
                    </div>
                  </div>
                  <div className="summary-card-footer">
                    <span className="summary-pill">
                      เกณฑ์ขั้นต่ำ {minRequiredPercent}%
                    </span>
                    <span>
                      {attendancePercent >= minRequiredPercent
                        ? "ผ่านเกณฑ์"
                        : "ต่ำกว่าเกณฑ์"}
                    </span>
                  </div>
                </div>
              </div>

              {/* มาเรียน */}
              <div className="col-6 col-xl-3">
                <div className="summary-card summary-card-present">
                  <div className="summary-card-header">
                    <span className="summary-card-label">มาเรียน</span>
                    <span className="summary-card-icon summary-card-icon-present">
                      <i className="bi bi-check2-circle" />
                    </span>
                  </div>
                  <div>
                    <div className="summary-card-value">{presentCount}</div>
                    <div className="summary-card-caption">
                      จำนวนครั้งที่มาเรียนปกติ
                    </div>
                  </div>
                  <div className="summary-card-footer">
                    <span className="summary-pill">ดูเฉพาะวันที่มาเรียน</span>
                    <span>รวมทั้งสอบย่อย</span>
                  </div>
                </div>
              </div>

              {/* มาสาย */}
              <div className="col-6 col-xl-3">
                <div className="summary-card summary-card-late">
                  <div className="summary-card-header">
                    <span className="summary-card-label">มาสาย</span>
                    <span className="summary-card-icon summary-card-icon-late">
                      <i className="bi bi-alarm" />
                    </span>
                  </div>
                  <div>
                    <div className="summary-card-value">{lateCount}</div>
                    <div className="summary-card-caption">
                      ครั้งที่มาสายในช่วงที่เลือก
                    </div>
                  </div>
                  <div className="summary-card-footer">
                    <span className="summary-pill">ดูวันที่มาสาย</span>
                    <span>อาจมีผลต่อคะแนน</span>
                  </div>
                </div>
              </div>

              {/* ขาดเรียน */}
              <div className="col-6 col-xl-3">
                <div className="summary-card summary-card-absent">
                  <div className="summary-card-header">
                    <span className="summary-card-label">ขาดเรียน</span>
                    <span className="summary-card-icon summary-card-icon-absent">
                      <i className="bi bi-x-circle" />
                    </span>
                  </div>
                  <div>
                    <div className="summary-card-value">{absentCount}</div>
                    <div className="summary-card-caption">
                      ครั้งที่ไม่เข้าร่วมการเรียนในช่วงที่เลือก
                    </div>
                  </div>
                  <div className="summary-card-footer">
                    <span className="summary-pill">
                      {absentCount >= 3
                        ? "ใกล้ถึงเกณฑ์ตัดสิทธิ์"
                        : "รักษาการเข้าเรียนให้ต่อเนื่อง"}
                    </span>
                    <span>ดูรายละเอียด</span>
                  </div>
                </div>
              </div>
            </section>

            {/* Filter (ทั้งเทอม / สัปดาห์ / เดือน) */}
            <section className="mb-3">
              <div className="d-flex flex-wrap justify-content-between align-items-center gap-2">
                <div className="d-flex flex-wrap gap-2">
                  <select
                    className="form-select form-select-sm filter-select"
                    value={selectedPeriod}
                    onChange={(e) => setSelectedPeriod(e.target.value)}
                  >
                    <option value="">ทั้งภาคเรียน</option>
                    <option value="month">เดือนนี้</option>
                    <option value="week">สัปดาห์นี้</option>
                  </select>
                  <select
                    className="form-select form-select-sm filter-select "
                    value={selectedStatus}
                    onChange={(e) => setSelectedStatus(e.target.value)}
                  >
                    <option value="">ทุกสถานะ</option>
                    <option value="Present">มาเรียน</option>
                    <option value="late">มาสาย</option>
                    <option value="absent">ขาดเรียน</option>
                  </select>
                </div>
                <small className="text-muted">
                  เลือกช่วงเวลาและสถานะเพื่อกรองข้อมูลการเข้าเรียน
                </small>
              </div>
            </section>

            {/* กราฟ */}
            <section className="row g-3 mb-3">
              {/* Donut chart */}
              <div className="col-12 col-lg-4">
                <div className="chart-card">
                  <div className="chart-card-header">
                    <h6 className="chart-card-title mb-0">
                      สัดส่วนมาเรียน / มาสาย / ขาดเรียน
                    </h6>
                    <small className="text-muted">
                      จากข้อมูลที่ตรงกับเงื่อนไขที่เลือก
                    </small>
                  </div>
                  <div className="chart-card-body">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={pieData}
                          dataKey="value"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          innerRadius="55%"
                          outerRadius="80%"
                          paddingAngle={3}
                        >
                          {pieData.map((entry, index) => (
                            <Cell
                              key={`pie-${entry.key}`}
                              fill={PIE_COLORS[index % PIE_COLORS.length]}
                            />
                          ))}
                        </Pie>
                        <Tooltip
                          formatter={(value, name) => [`${value} ครั้ง`, name]}
                        />
                        <Legend verticalAlign="bottom" height={24} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>

              {/* Bar chart per session (stack status) */}
              <div className="col-12 col-lg-8">
                <div className="chart-card">
                  <div className="chart-card-header">
                    <h6 className="chart-card-title mb-0">
                      สถานะการเข้าเรียนตามครั้งที่สอน
                    </h6>
                    <small className="text-muted">
                      แสดงเฉพาะรายการที่ตรงกับตัวกรองด้านบน
                    </small>
                  </div>
                  <div className="chart-card-body">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={sessionChartData}
                        margin={{ top: 8, right: 8, left: 0, bottom: 8 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" vertical={false} />
                        <XAxis dataKey="session" tick={{ fontSize: 11 }} />
                        <YAxis
                          tick={{ fontSize: 11 }}
                          allowDecimals={false}
                          ticks={[0, 1]}
                        />
                        <Tooltip />
                        <Legend wrapperStyle={{ fontSize: 12 }} />
                        <Bar
                          dataKey="Present"
                          name="มาเรียน"
                          fill="#22c55e"
                          stackId="status"
                        />
                        <Bar
                          dataKey="late"
                          name="มาสาย"
                          fill="#eab308"
                          stackId="status"
                        />
                        <Bar
                          dataKey="absent"
                          name="ขาดเรียน"
                          fill="#ef4444"
                          stackId="status"
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>
            </section>

            {/* กล่องแจ้งเตือน */}
            <section className="mb-3">
              <div
                className={
                  "alert report-alert d-flex align-items-start gap-2 " +
                  (isDanger ? "alert-danger-soft" : "alert-success-soft")
                }
              >
                <span className="report-alert-icon">
                  <i
                    className={
                      isDanger
                        ? "bi bi-exclamation-triangle"
                        : "bi bi-check2-circle"
                    }
                  />
                </span>
                <div>
                  <div className="fw-semibold mb-1">
                    {isDanger
                      ? "โปรดตรวจสอบการเข้าเรียนในรายวิชานี้"
                      : "การเข้าเรียนอยู่ในเกณฑ์ที่ดี"}
                  </div>
                  <div className="small text-muted">
                    เปอร์เซ็นต์เข้าเรียนปัจจุบัน {attendancePercent}% จากเกณฑ์ขั้นต่ำ{" "}
                    {minRequiredPercent}% · ขาดเรียน {absentCount} ครั้ง · มาสาย{" "}
                    {lateCount} ครั้ง
                  </div>
                </div>
              </div>
            </section>

            {/* ตารางรายครั้ง */}
            <section>
              <div className="card attendance-table-card">
                <div className="card-header attendance-table-header">
                  <div className="d-flex align-items-center justify-content-between">
                    <h6 className="mb-0">ประวัติการเข้าเรียนในวิชานี้</h6>
                    <small className="text-muted">
                      แสดงข้อมูลตามเงื่อนไขการค้นหาที่เลือก
                    </small>
                  </div>
                </div>
                <div className="card-body p-0">
                  <div className="table-responsive">
                    <table className="table table-hover table-sm align-middle mb-0 attendance-table">
                      <thead>
                        <tr>
                          <th style={{ width: "70px" }}>ครั้งที่</th>
                          <th>วันที่</th>
                          <th>เวลาเรียน</th>
                          <th>เวลาเช็กชื่อ</th>
                          <th>สถานะ</th>
                          <th>หมายเหตุ</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredSessions.length === 0 && (
                          <tr>
                            <td colSpan={6} className="text-center text-muted">
                              ไม่มีข้อมูลตรงกับเงื่อนไขที่เลือก
                            </td>
                          </tr>
                        )}
                        {filteredSessions.map((s, index) => (
                          <tr key={s.sessionNo ?? index}>
                            <td>{s.sessionNo ?? index + 1}</td>
                            <td>{s.date}</td>
                            <td>{s.timeRange}</td>
                            <td>{s.checkInTime}</td>
                            <td>
                              {s.status === "Present" && (
                                <span className="badge status-badge status-badge-present text-dark">
                                  มาเรียน
                                </span>
                              )}
                              {s.status === "late" && (
                                <span className="badge status-badge status-badge-late text-dark">
                                  มาสาย
                                </span>
                              )}
                              {s.status === "absent" && (
                                <span className="badge status-badge status-badge-absent text-dark">
                                  ขาดเรียน
                                </span>
                              )}
                            </td>
                            <td>
                              <span className="small text-muted">
                                {s.note || "-"}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </section>
          </div>
        </main>
      </div>
    </div>
  );
};

export default StudentCourseReportPage;
