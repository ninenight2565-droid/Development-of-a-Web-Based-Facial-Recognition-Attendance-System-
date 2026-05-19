// src/components/TeacherDashboard.jsx
import React, { useState, useEffect } from "react";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Legend,
  BarChart,
  Bar,
} from "recharts";
import "bootstrap/dist/css/bootstrap.min.css";
import Navbar from "./Navbar";
import axios from "../axiosConfig";
import Swal from "sweetalert2";

export default function TeacherDashboard() {
  // ============ STATE ============
  const [stats, setStats] = useState(null); // overview ทั้งเทอม + วันนี้
  const [lineData, setLineData] = useState([]); // เทรนด์ week/month
  const [studentRate, setStudentRate] = useState([]); // % เข้าเรียนรายคน (Top 10)
  const [summaryRows, setSummaryRows] = useState([]); // ตารางสรุป

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // ช่วงวันที่
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  // mode กราฟเส้น
  const [trendMode, setTrendMode] = useState("week"); // 'week' | 'month'

  const COLORS = ["#16a34a", "#dc2626"]; // green / red

  // ============ FETCH DATA ============
  useEffect(() => {
    const storedUser = JSON.parse(localStorage.getItem("user")) || {};
    const instructorId = storedUser.user_id || "TEACHER_001"; // ปรับตามระบบจริง

    const fetchDashboard = async () => {
      try {
        setLoading(true);
        setError("");

        // params สำหรับช่วงวันที่
        const dateParams = {};
        if (startDate) dateParams.from = startDate;
        if (endDate) dateParams.to = endDate;

        // params สำหรับเทรนด์ (week/month + ช่วงวัน)
        const trendParams = {
          ...dateParams,
          mode: trendMode,
        };

        const [statsRes, weeklyRes, studentsRes, summaryRes] = await Promise.all([
          // overview: ทั้งเทอม + วันนี้
          axios.get(`/instructor/dashboard/${instructorId}/overview`),

          // เทรนด์: week/month + from/to
          axios.get(`/instructor/dashboard/${instructorId}/weekly`, {
            params: trendParams,
          }),

          // % เข้าเรียนรายคน Top 10
          axios.get(`/instructor/dashboard/${instructorId}/students`, {
            params: dateParams,
          }),

          // ตารางสรุป
          axios.get(`/instructor/dashboard/${instructorId}/summary`, {
            params: dateParams,
          }),
        ]);

        setStats(statsRes.data || null);
        setLineData(weeklyRes.data || []);
        setStudentRate(studentsRes.data || []);
        setSummaryRows(summaryRes.data || []);
      } catch (err) {
        console.error("TeacherDashboard fetch error:", err);
        const msg =
          err.response?.data?.message ||
          "โหลดข้อมูลแดชบอร์ดไม่สำเร็จ โปรดลองใหม่อีกครั้ง";
        setError(msg);
        Swal.fire({
          icon: "error",
          title: "เกิดข้อผิดพลาด",
          text: msg,
        });
      } finally {
        setLoading(false);
      }
    };

    fetchDashboard();
  }, [startDate, endDate, trendMode]);

  // ====== คำนวณค่าจาก stats ======
  const totalStudents = stats?.students ?? 0;
  const attendanceToday = stats?.attendanceToday ?? 0;
  const absentToday = stats?.absentToday ?? 0;
  const averageRate = stats?.averageRate ?? 0;

  const pieData = [
    { name: "มาเรียน", value: attendanceToday },
    { name: "ขาดเรียน", value: absentToday },
  ];

  const totalToday = attendanceToday + absentToday;

  return (
    <>
      <style>{`
        .dashboard-bg { background-color: #f1f5f9; min-height: 100vh; }
        .stat-card { transition: 0.3s; border-left: 4px solid; }
        .stat-card:hover { transform: translateY(-5px); box-shadow: 0 10px 25px rgba(0,0,0,0.08); }
        .chart-card { transition: 0.3s; }
        .chart-card:hover { box-shadow: 0 8px 20px rgba(0,0,0,0.08); }
        .toggle-btn {
          border-radius: 999px;
          padding: 4px 12px;
          font-size: 12px;
          border: 1px solid #e5e7eb;
          background: #fff;
          cursor: pointer;
        }
        .toggle-btn.active {
          background: #4f46e5;
          color: #fff;
          border-color: #4f46e5;
        }
      `}</style>

      <div className="d-flex">
        <Navbar />

        <div className="flex-grow-1 dashboard-bg p-4">
          {/* Header */}
          <div className="bg-white shadow-sm border rounded-4 p-4 mb-3 d-flex justify-content-between align-items-center">
            <div>
              <h3 className="fw-bold mb-1">แดชบอร์ดอาจารย์</h3>
              <p className="text-muted" style={{ fontSize: "14px" }}>
                ภาพรวมการเข้าเรียนของนักศึกษา
              </p>
            </div>
            <div className="text-end">
              <div className="text-muted" style={{ fontSize: "12px" }}>
                ค่าเฉลี่ยการเข้าเรียนภาพรวม (ทั้งภาคเรียน)
              </div>
              <div
                className="fw-bold"
                style={{ fontSize: "20px", color: "#6366f1" }}
              >
                {averageRate?.toFixed ? averageRate.toFixed(1) : averageRate}%
              </div>
            </div>
          </div>

          {/* Filter ช่วงวันที่ */}
          <div
            className="bg-white shadow-sm border rounded-4 p-3 mb-4"
            style={{
              position: "relative",
              zIndex: 10, // กัน Recharts/overlay มาทับ
            }}
          >
            <div className="row g-3 align-items-end">
              <div className="col-md-4">
                <label className="form-label mb-1">
                  วันที่เริ่มต้น (ไม่ระบุ = ทั้งภาค)
                </label>
                <input
                  type="date"
                  className="form-control"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                />
              </div>

              <div className="col-md-4">
                <label className="form-label mb-1">
                  วันที่สิ้นสุด (ไม่ระบุ = ถึงล่าสุด)
                </label>
                <input
                  type="date"
                  className="form-control"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                />
              </div>

              <div className="col-md-4">
                <label className="form-label mb-1">โหมดกราฟเวลา</label>
                <div className="d-flex gap-2">
                  <button
                    type="button"
                    className={
                      "toggle-btn " + (trendMode === "week" ? "active" : "")
                    }
                    onClick={() => setTrendMode("week")}
                  >
                    รายสัปดาห์
                  </button>
                  <button
                    type="button"
                    className={
                      "toggle-btn " + (trendMode === "month" ? "active" : "")
                    }
                    onClick={() => setTrendMode("month")}
                  >
                    รายเดือน
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Loading / Error */}
          {loading && (
            <div className="text-center my-5">
              <div className="spinner-border text-primary mb-3" role="status" />
              <div>กำลังโหลดข้อมูล...</div>
            </div>
          )}

          {!loading && error && (
            <div className="alert alert-danger" role="alert">
              {error}
            </div>
          )}

          {!loading && !error && (
            <>
              {/* Stats */}
              <div className="row g-4 mb-4">
                <div className="col-lg-4 col-md-6">
                  <div
                    className="card stat-card border-0 shadow-sm p-3 rounded-4"
                    style={{
                      borderLeftColor: "#3b82f6",
                      backgroundColor: "#eff6ff",
                    }}
                  >
                    <p className="text-muted mb-1">
                      จำนวนนักศึกษาทั้งหมด (ทุกห้องที่สอน)
                    </p>
                    <h2 className="fw-bold text-primary">{totalStudents}</h2>
                  </div>
                </div>

                <div className="col-lg-4 col-md-6">
                  <div
                    className="card stat-card border-0 shadow-sm p-3 rounded-4"
                    style={{
                      borderLeftColor: "#16a34a",
                      backgroundColor: "#f0fdf4",
                    }}
                  >
                    <p className="text-muted mb-1">มาเรียนวันนี้</p>
                    <h2 className="fw-bold text-success">{attendanceToday}</h2>
                  </div>
                </div>

                <div className="col-lg-4 col-md-6">
                  <div
                    className="card stat-card border-0 shadow-sm p-3 rounded-4"
                    style={{
                      borderLeftColor: "#dc2626",
                      backgroundColor: "#fef2f2",
                    }}
                  >
                    <p className="text-muted mb-1">ขาดเรียนวันนี้</p>
                    <h2 className="fw-bold text-danger">{absentToday}</h2>
                  </div>
                </div>
              </div>

              {/* Charts Row */}
              <div className="row g-4">
                {/* Line Chart */}
                <div className="col-lg-12">
                  <div className="card chart-card border-0 shadow-sm p-4 rounded-4">
                    <h5 className="fw-bold mb-2">
                      รายงานเปรียบเทียบสถิติการเข้าเรียน (
                      {trendMode === "week" ? "รายวัน/สัปดาห์" : "รายเดือน"})
                    </h5>
                    <p className="text-muted" style={{ fontSize: "13px" }}>
                      ใช้ช่วงวันที่ด้านบนในการกรองข้อมูล
                    </p>
                    <ResponsiveContainer width="100%" height={300}>
                      <LineChart data={lineData}>
                        <CartesianGrid strokeDasharray="3 3" />
                        <XAxis dataKey="label" />
                        <YAxis domain={[0, 100]} />
                        <Tooltip formatter={(v) => `${v}%`} />
                        <Line
                          type="monotone"
                          dataKey="rate"
                          stroke="#3b82f6"
                          strokeWidth={3}
                          dot={{ r: 5 }}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                {/* Pie Chart: Today */}
             

                {/* Bar Chart: Student Rates */}
                <div className="col-12">
                  <div className="card chart-card border-0 shadow-sm p-4 rounded-4 mb-4">
                    <h5 className="fw-bold mb-2">
                      รายงานสรุปเปอร์เซ็นต์การเข้าเรียนของแต่ละนักศึกษา (Top 10)
                    </h5>
                    <p className="text-muted" style={{ fontSize: "13px" }}>
                      กรองตามช่วงวันที่ด้านบน (ไม่กำหนด = ทั้งภาคเรียน)
                    </p>
                    <ResponsiveContainer width="100%" height={260}>
                      <BarChart data={studentRate}>
                        <CartesianGrid strokeDasharray="3 3" />
                        <XAxis dataKey="name" />
                        <YAxis domain={[0, 100]} />
                        <Tooltip formatter={(v) => `${v}%`} />
                        <Bar
                          dataKey="percent"
                          fill="#6366f1"
                          radius={[8, 8, 0, 0]}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                {/* Summary Table */}
                <div className="col-12">
                  <div className="card chart-card border-0 shadow-sm p-4 rounded-4">
                    <h5 className="fw-bold mb-2">
                      รายงานสรุปการเข้าเรียนรวมทั้งภาคเรียน / ช่วงเวลาที่เลือก
                    </h5>
                    <p className="text-muted" style={{ fontSize: "13px" }}>
                      แสดงตามรายวิชา/กลุ่มเรียน (ใช้ expected slots: นัก × วันเรียน)
                    </p>
                    <div className="table-responsive">
                      <table className="table table-sm align-middle">
                        <thead>
                          <tr>
                            <th>รายวิชา/กลุ่ม</th>
                            <th className="text-center">ช่องทั้งหมด</th>
                            <th className="text-center">มาเรียน</th>
                            <th className="text-center">สาย</th>
                            <th className="text-center">ขาด</th>
                            <th className="text-center">% เข้าเรียน</th>
                          </tr>
                        </thead>
                        <tbody>
                          {summaryRows.length === 0 && (
                            <tr>
                              <td
                                colSpan="6"
                                className="text-center text-muted"
                              >
                                ยังไม่มีข้อมูลในช่วงเวลาที่เลือก
                              </td>
                            </tr>
                          )}

                          {summaryRows.map((row) => (
                            <tr key={row.classroomId}>
                              <td>
                                <div className="fw-semibold">
                                  {row.courseId || "-"}
                                </div>
                                <div
                                  className="text-muted"
                                  style={{ fontSize: "12px" }}
                                >
                                  กลุ่ม {row.section || "-"}
                                </div>
                              </td>
                              <td className="text-center">{row.total}</td>
                              <td className="text-center text-success">
                                {row.present}
                              </td>
                              <td className="text-center text-warning">
                                {row.late}
                              </td>
                              <td className="text-center text-danger">
                                {row.absent}
                              </td>
                              <td className="text-center fw-semibold">
                                {row.rate?.toFixed
                                  ? row.rate.toFixed(1)
                                  : row.rate}
                                %
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </>
  );
}
