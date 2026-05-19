// src/StudentDashboardPage.jsx
import React, { useEffect, useState } from "react";
import "bootstrap/dist/css/bootstrap.min.css";
import "./styles/Dashboard.css";
import axios from "../axiosConfig";
import Navbar from "./Navbar";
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

const StudentDashboardPage = () => {
    const currentUser = JSON.parse(localStorage.getItem("user"));

    // ====== state หลัก ======
    const [summary, setSummary] = useState(null);            // { academicYear, semester, totalPresent, ... }
    const [courses, setCourses] = useState([]);              // รายวิชาในเทอมล่าสุด
    const [recentAttendance, setRecentAttendance] = useState([]); // ไว้ใช้ต่อในตาราง activity
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    // ====== state สำหรับ filter (ตอนนี้ยังไม่ผูก logic, ใช้ UI ก่อน) ======
    const [selectedCourse, setSelectedCourse] = useState("all");
    const [selectedPeriod, setSelectedPeriod] = useState("all");

    // ====== ดึงข้อมูล Dashboard จริงจาก API ======
    useEffect(() => {
        const fetchDashboard = async () => {
            try {
                if (!currentUser?.user_id) {
                    setError("ไม่พบข้อมูลผู้ใช้ในระบบ");
                    setLoading(false);
                    return;
                }

                setLoading(true);
                setError(null);

                const res = await axios.get(
                    `/students/${currentUser.user_id}/dashboard`
                );

                const { summary, courses, recentAttendance } = res.data.data;
                console.log(res.data.data);

                setSummary(summary);
                setCourses(courses);
                setRecentAttendance(recentAttendance);
            } catch (err) {
                console.error("fetchDashboard error:", err);
                setError(
                    err.response?.data?.message || "ไม่สามารถดึงข้อมูลแดชบอร์ดได้"
                );
            } finally {
                setLoading(false);
            }
        };

        fetchDashboard();
    }, [currentUser?.user_id]);

    // ====== loading / error state ======
    if (loading) {
        return (
            <div className="app-wrapper d-flex">
                <Navbar />
                <div className="flex-grow-1 d-flex justify-content-center align-items-center">
                    <div className="text-center text-muted">
                        <div className="spinner-border text-primary mb-3" role="status" />
                        <div>กำลังโหลดข้อมูลแดชบอร์ด...</div>
                    </div>
                </div>
            </div>
        );
    }

    if (error) {
        return (
            <div className="app-wrapper d-flex">
                <Navbar />
                <div className="flex-grow-1 d-flex justify-content-center align-items-center">
                    <div className="alert alert-danger">
                        <div className="fw-semibold mb-1">เกิดข้อผิดพลาด</div>
                        <div className="small">{error}</div>
                    </div>
                </div>
            </div>
        );
    }

    // ถ้ายังไม่มี summary (เช่น ยังไม่ลงทะเบียน)
    if (!summary) {
        return (
            <div className="app-wrapper d-flex">
                <Navbar />
                <div className="flex-grow-1 d-flex justify-content-center align-items-center">
                    <div className="alert alert-light border text-muted">
                        ยังไม่มีข้อมูลการลงทะเบียน / การเข้าเรียนแสดงในแดชบอร์ด
                    </div>
                </div>
            </div>
        );
    }

    // ====== แปลงข้อมูลสำหรับ UI ======
    const totalPresent = summary.totalPresent ?? 0;
    const totalLate = summary.totalLate ?? 0;
    const totalAbsent = summary.totalAbsent ?? 0;
    const totalSessions = summary.totalSessions ?? 0;

    const attendancePercent =
        summary.attendancePercent ??
        (totalSessions > 0
            ? Math.round(((totalPresent + totalLate) * 100) / totalSessions)
            : 0);

    // Pie / Donut data (มา / ขาด / สาย)
    const pieData = [
        { name: "มาเรียน", value: totalPresent, key: "present" },
        { name: "ขาดเรียน", value: totalAbsent, key: "absent" },
        { name: "มาสาย", value: totalLate, key: "late" },
    ];

    const PIE_COLORS = ["#8b5cf6", "#f97316", "#ef4444"]; // ม่วง, ส้ม, แดง

    // Bar chart ตามรายวิชา (ใช้ข้อมูลจาก API)
    const courseAttendance = courses.map((c) => ({
        course: c.courseName,
        present: c.present ?? 0,
        late: c.late ?? 0,
        absent: c.absent ?? 0,
    }));

    return (
        <div className="app-wrapper d-flex">
            <Navbar />

            {/* Main Content */}
            <div className="flex-grow-1 d-flex flex-column main-content">
                {/* Page Content */}
                <main className="flex-grow-1">
                    <div className="container-fluid py-3 py-md-4 px-3 px-md-4">
                        {/* Header */}
                        <div className="d-flex flex-column flex-md-row justify-content-between align-items-md-center mb-3 gap-2">
                            <div>
                                <div className="page-header-title">สรุปการเข้าเรียนของฉัน</div>
                                <div className="page-header-subtitle">
                                    รหัสนักศึกษา {currentUser?.user_id ?? "-"} · ภาคเรียน{" "}
                                    {summary.semester ?? "-"} / {summary.academicYear ?? "-"}
                                </div>
                            </div>

                            {/* Filter เล็ก ๆ (ตอนนี้ยังไม่ผูก logic filter จริง) */}
                            <div className="d-flex flex-wrap gap-2 w-25">

                                <select
                                    className="form-select form-select-sm filter-select"
                                    value={selectedPeriod}
                                    onChange={(e) => setSelectedPeriod(e.target.value)}
                                >
                                    <option value="all">ทั้งเทอม</option>
                                    <option value="week">สัปดาห์นี้</option>
                                    <option value="month">เดือนนี้</option>
                                </select>
                            </div>
                        </div>

                        {/* Summary Cards */}
                        <section className="summary-cards-row row g-3 mb-3">
                            {/* มาเรียน */}
                            <div className="col-6 col-xl-3">
                                <div className="summary-card summary-card-primary">
                                    <div className="summary-card-header">
                                        <span className="summary-card-label">มาเรียน</span>
                                        <span className="summary-card-icon">
                                            <i className="bi bi-check2-circle" />
                                        </span>
                                    </div>
                                    <div>
                                        <div className="summary-card-value">{totalPresent}</div>
                                        <div className="summary-card-caption">
                                            ครั้งที่มาเรียนในภาคเรียนนี้
                                        </div>
                                    </div>
                                    <div className="summary-card-footer">
                                        <span className="summary-pill">ดูเฉพาะวันที่มาเรียน</span>
                                        <span>อัปเดตล่าสุด · วันนี้</span>
                                    </div>
                                </div>
                            </div>

                            {/* ขาดเรียน */}
                            <div className="col-6 col-xl-3">
                                <div className="summary-card summary-card-danger">
                                    <div className="summary-card-header">
                                        <span className="summary-card-label">ขาดเรียน</span>
                                        <span className="summary-card-icon">
                                            <i className="bi bi-x-circle" />
                                        </span>
                                    </div>
                                    <div>
                                        <div className="summary-card-value">{totalAbsent}</div>
                                        <div className="summary-card-caption">
                                            ขาดเรียนรวมทุกวิชา
                                        </div>
                                    </div>
                                    <div className="summary-card-footer">
                                        <span className="summary-pill">
                                            {totalAbsent >= 3
                                                ? "ใกล้ถึงเกณฑ์ตัดสิทธิ์"
                                                : "ระวังจำนวนครั้งที่ขาด"}
                                        </span>
                                        <span>ดูรายละเอียด</span>
                                    </div>
                                </div>
                            </div>

                            {/* สาย */}
                            <div className="col-6 col-xl-3">
                                <div className="summary-card summary-card-warning">
                                    <div className="summary-card-header">
                                        <span className="summary-card-label">มาสาย</span>
                                        <span className="summary-card-icon">
                                            <i className="bi bi-alarm" />
                                        </span>
                                    </div>
                                    <div>
                                        <div className="summary-card-value">{totalLate}</div>
                                        <div className="summary-card-caption">
                                            ครั้งที่มาสายในเทอมนี้
                                        </div>
                                    </div>
                                    <div className="summary-card-footer">
                                        <span className="summary-pill">ดูวันที่มาสาย</span>
                                        <span>แนะนำปรับเวลา</span>
                                    </div>
                                </div>
                            </div>

                            {/* เปอร์เซ็นต์เข้าเรียน */}
                            <div className="col-6 col-xl-3">
                                <div className="summary-card summary-card-info">
                                    <div className="summary-card-header">
                                        <span className="summary-card-label">เปอร์เซ็นต์เข้าเรียน</span>
                                        <span className="summary-card-icon">
                                            <i className="bi bi-graph-up-arrow" />
                                        </span>
                                    </div>
                                    <div>
                                        <div className="summary-card-value">
                                            {attendancePercent}
                                            <span style={{ fontSize: "1rem" }}>%</span>
                                        </div>
                                        <div className="summary-card-caption">
                                            จากทั้งหมด {totalSessions} ครั้ง
                                        </div>
                                        <div className="attendance-progress">
                                            <div
                                                className="attendance-progress-bar"
                                                style={{ width: `${attendancePercent}%` }}
                                            />
                                        </div>
                                    </div>
                                    <div className="summary-card-footer">
                                        <span className="summary-pill">ดูรายงานแบบละเอียด</span>
                                        <span>เกณฑ์ขั้นต่ำ · 80%</span>
                                    </div>
                                </div>
                            </div>
                        </section>

                        {/* ====== ส่วนกราฟ (ที่ว่างใต้การ์ด) ====== */}
                        <section className="row g-3">
                            {/* Donut: สัดส่วนมา/ขาด/สาย */}
                            <div className="col-12 col-lg-4">
                                <div className="chart-card">
                                    <div className="chart-card-header">
                                        <h6 className="chart-card-title mb-0">
                                            สัดส่วนการเข้าเรียนในภาคเรียนนี้
                                        </h6>
                                        <small className="text-muted">
                                            มาเรียน / ขาดเรียน / มาสาย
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
                                                            key={`cell-${entry.key}`}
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

                            {/* Bar chart: เปรียบเทียบรายวิชา */}
                            <div className="col-12 col-lg-8">
                                <div className="chart-card">
                                    <div className="chart-card-header">
                                        <h6 className="chart-card-title mb-0">
                                            เปรียบเทียบการเข้าเรียนในแต่ละรายวิชา
                                        </h6>
                                        <small className="text-muted">
                                            จำนวนครั้งที่มาเรียน / ขาดเรียน / มาสาย
                                        </small>
                                    </div>
                                    <div className="chart-card-body">
                                        <ResponsiveContainer width="100%" height="100%">
                                            <BarChart
                                                data={courseAttendance}
                                                margin={{ top: 8, right: 8, left: 0, bottom: 8 }}
                                            >
                                                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                                                <XAxis dataKey="course" tick={{ fontSize: 11 }} />
                                                <YAxis tick={{ fontSize: 11 }} />
                                                <Tooltip />
                                                <Legend wrapperStyle={{ fontSize: 12 }} />
                                                <Bar
                                                    dataKey="present"
                                                    name="มาเรียน"
                                                    fill="#8b5cf6"
                                                    radius={[4, 4, 0, 0]}
                                                />
                                                <Bar
                                                    dataKey="late"
                                                    name="มาสาย"
                                                    fill="#f97316"
                                                    radius={[4, 4, 0, 0]}
                                                />
                                                <Bar
                                                    dataKey="absent"
                                                    name="ขาดเรียน"
                                                    fill="#ef4444"
                                                    radius={[4, 4, 0, 0]}
                                                />
                                            </BarChart>
                                        </ResponsiveContainer>
                                    </div>
                                </div>
                            </div>
                        </section>

                        {/* ตรงนี้จะตามด้วยตาราง recentAttendance ถ้าคุณอยากแสดง activity log */}
                    </div>
                </main>
            </div>
        </div>
    );
};

export default StudentDashboardPage;
