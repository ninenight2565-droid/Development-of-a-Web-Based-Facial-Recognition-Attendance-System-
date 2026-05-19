import React, { useEffect, useRef, useState, useCallback } from "react";
import { useParams } from "react-router-dom";
import axios from "../axiosConfig";
import {
  Camera,
  StopCircle,
  ScanFace,
  Users,
  CheckCircle2,
  AlertCircle,
  Eye,
  RefreshCw,
} from "lucide-react";
import Swal from "sweetalert2";

// ==== TensorFlow.js & Face Landmarks (local imports) ====
import * as tf from "@tensorflow/tfjs";
import * as faceLandmarksDetection from "@tensorflow-models/face-landmarks-detection";

// ---- Motion-based Liveness Parameters (ไม่ต้องกระพริบตา) ----
const MOTION_WINDOW_FRAMES = 20;
const MIN_STABLE_FRAMES = 8;
const MIN_MOTION = 0.4;
const MAX_MOTION = 20;
const GOOD_MOTION_REQUIRED_FRAMES = 2;
const DETECTION_INTERVAL_MS = 50;
const STATUS_UPDATE_INTERVAL_MS = 400;

// Toast Configuration
const Toast = Swal.mixin({
  toast: true,
  position: "top-end",
  showConfirmButton: false,
  timer: 3000,
  timerProgressBar: true,
  didOpen: (toast) => {
    toast.onmouseenter = Swal.stopTimer;
    toast.onmouseleave = Swal.resumeTimer;
  },
});

const CameraCheckinPage = () => {
  let { classroomId } = useParams();
  classroomId = classroomId ? classroomId.toString() : "";

  // --- Data States ---
  const [students, setStudents] = useState([]);
  const [date, setDate] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [classroomInfo, setClassroomInfo] = useState(null);

  // --- Camera & AI Refs/States ---
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const loopRef = useRef(null);

  const [detector, setDetector] = useState(null);
  const [modelReady, setModelReady] = useState(false);
  const [cameraOn, setCameraOn] = useState(false);

  // --- Logic States/Refs ---
  const [statusMessage, setStatusMessage] = useState("กำลังโหลดโมเดล AI...");
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const isAnalyzingRef = useRef(false);
  const sendingRef = useRef(false);

  // Liveness / motion state
  const livenessRef = useRef({
    lastPoints: null,
    recentDisplacements: [],
    stableFaceFrames: 0,
    goodMotionFrames: 0,
  });

  // ✅ เก็บว่ามี “คนไหน” ที่ Alert/เช็คชื่อไปแล้วบ้าง (กันแจ้งเตือนซ้ำ)
  const announcedRef = useRef(new Set());

  const lastDetectionTimeRef = useRef(0);
  const lastStatusRef = useRef("กำลังโหลดโมเดล AI...");
  const lastStatusChangeTimeRef = useRef(0);

  // ---- Helper: อัปเดตข้อความสถานะแบบไม่ spam render ----
  const updateStatusMessage = useCallback((msg) => {
    if (lastStatusRef.current !== msg) {
      lastStatusRef.current = msg;
      setStatusMessage(msg);
    }
  }, []);

  const updateStatusSmooth = useCallback(
    (msg) => {
      const now = performance.now();
      if (now - lastStatusChangeTimeRef.current < STATUS_UPDATE_INTERVAL_MS) {
        return;
      }
      lastStatusChangeTimeRef.current = now;
      updateStatusMessage(msg);
    },
    [updateStatusMessage]
  );

  // โหลด Bootstrap
  useEffect(() => {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href =
      "https://cdn.jsdelivr.net/npm/bootstrap@5.3.0/dist/css/bootstrap.min.css";
    document.head.appendChild(link);
    return () => {
      document.head.removeChild(link);
    };
  }, []);

  // 1. Fetch Classroom Data (ใช้ classroomId จาก URL ไม่ต้องยิง by-code ซ้ำ)
  const fetchStudents = useCallback(
    async (forceClassroomId) => {
      const cid = (forceClassroomId || classroomId || "").toString();
      if (!cid) return;

      setLoading(true);
      setError(null);

      try {
        // ✅ ต้องมี route ฝั่ง backend: GET /camera/checkin/:classroomId
        const res = await axios.get(`/camera/checkin/${cid}`);
        const raw = res.data?.data || res.data || {};


        let studentsData = [];
        let classroomData = null;
        let dateValue = null;

        if (Array.isArray(raw)) {
          // เผื่อ backend ส่ง array ตรง ๆ
          studentsData = raw;
        } else {
          studentsData = raw.students || [];
          classroomData =
            raw.classroom || raw.classroomInfo || raw.classroom_data || null;
          dateValue = raw.date || null;
        }

        setStudents(studentsData);
        setClassroomInfo(classroomData);

        if (dateValue) {
          setDate(dateValue);
        } else {
          setDate(new Date().toLocaleDateString("th-TH"));
        }
      } catch (err) {
        console.error("Error fetching students:", err);
        const msg =
          err.response?.data?.message ||
          "ไม่สามารถเชื่อมต่อกับ Server ได้ (ตรวจสอบ API URL /camera/checkin/:classroomId)";
        setError(msg);
      } finally {
        setLoading(false);
      }
    },
    [classroomId]
  );

  useEffect(() => {
    fetchStudents();
  }, [fetchStudents]);

  // 2. Load AI Model
  useEffect(() => {
    const loadModel = async () => {
      try {
        lastStatusRef.current = "กำลังเตรียมระบบ AI...";
        setStatusMessage("กำลังเตรียมระบบ AI...");

        await tf.setBackend("webgl");
        await tf.ready();

        const model = faceLandmarksDetection.SupportedModels.MediaPipeFaceMesh;
        const detectorConfig = {
          runtime: "tfjs",
          refineLandmarks: true,
          maxFaces: 1,
          modelType: "short",
        };

        const det = await faceLandmarksDetection.createDetector(
          model,
          detectorConfig
        );
        setDetector(det);
        setModelReady(true);

        lastStatusRef.current = "AI พร้อมใช้งาน กรุณาเปิดกล้อง";
        setStatusMessage("AI พร้อมใช้งาน กรุณาเปิดกล้อง");

        console.log("✅ Face Landmark Model Loaded (tfjs + local imports)");
      } catch (e) {
        console.error("Model load failed:", e);
        lastStatusRef.current = "❌ โหลดโมเดลไม่สำเร็จ กรุณารีเฟรช";
        setStatusMessage("❌ โหลดโมเดลไม่สำเร็จ กรุณารีเฟรช");
      }
    };
    loadModel();
  }, []);

  const getStatusColor = (status) => {
    if (!status) return "text-secondary";
    const lower = status.toString().toLowerCase();
    if (lower === "present" || lower === "มาเรียน") return "text-success";
    if (lower === "late" || lower === "สาย") return "text-warning";
    return "text-danger";
  };

  // 4. Capture & Send
  const captureAndSendFrame = useCallback(
    async (videoElement) => {
      if (sendingRef.current) return;
      sendingRef.current = true;
      updateStatusMessage("กำลังส่งข้อมูลไปตรวจสอบ...");

      try {
        const tempCanvas = document.createElement("canvas");
        tempCanvas.width = videoElement.videoWidth;
        tempCanvas.height = videoElement.videoHeight;
        const ctx = tempCanvas.getContext("2d");

        if (!ctx) {
          Toast.fire({
            icon: "error",
            title: "ข้อผิดพลาด",
            text: "ไม่สามารถสร้าง context ของภาพได้",
          });
          updateStatusMessage("ลองใหม่อีกครั้ง");
          sendingRef.current = false;
          return;
        }

        ctx.drawImage(videoElement, 0, 0);

        const blob = await new Promise((resolve) =>
          tempCanvas.toBlob(resolve, "image/jpeg", 0.9)
        );

        if (!blob) {
          Toast.fire({
            icon: "error",
            title: "ข้อผิดพลาด",
            text: "ไม่สามารถสร้างภาพจากกล้องได้",
          });
          updateStatusMessage("ลองใหม่อีกครั้ง");
          sendingRef.current = false;
          return;
        }

        const formData = new FormData();
        formData.append("image", blob, "frame.jpg");
        if (classroomInfo?.classroom_id || classroomId) {
          formData.append(
            "classroomId",
            String(classroomInfo?.classroom_id || classroomId)
          );
        }

        const res = await axios.post(`/attendance/check`, formData, {
          headers: { "Content-Type": "multipart/form-data" },
        });

        if (res.data.success && res.data.match) {
          const matchedStudent =
            res.data.student || res.data.data?.student || {};

          const matchedEnrollmentId =
            matchedStudent.enrollment_id ||
            res.data.enrollment_id ||
            res.data.attendance?.enrollment_id;

          const matchedStudentId =
            matchedStudent.student_id ||
            res.data.student_id ||
            res.data.attendance?.student_id;

          const newStatus =
            res.data.status || res.data.attendance?.status || "Present";

          // ✅ key ใช้ระบุตัวบุคคล (enrollment_id ก่อน, ถ้าไม่มีใช้ student_id)
          const key =
            matchedEnrollmentId != null
              ? `enroll:${matchedEnrollmentId}`
              : matchedStudentId != null
              ? `stu:${matchedStudentId}`
              : null;

          // ✅ ถ้าเคยแจ้งเตือนคนนี้แล้ว → ไม่ Toast ซ้ำ แต่อัปเดต status เฉย ๆ
          if (key && announcedRef.current.has(key)) {
            updateStatusMessage("นักศึกษาคนนี้เช็คชื่อแล้ว");

            setStudents((prevStudents) =>
              prevStudents.map((s) => {
                const sameEnrollment =
                  matchedEnrollmentId != null &&
                  String(s.enrollment_id) === String(matchedEnrollmentId);
                const sameStudent =
                  matchedStudentId != null &&
                  String(s.student_id) === String(matchedStudentId);

                if (sameEnrollment || sameStudent) {
                  return { ...s, status: newStatus };
                }
                return s;
              })
            );

            sendingRef.current = false;
            return;
          }

          // ✅ ยังไม่เคยแจ้งเตือน → บันทึกว่าเคยแล้ว แล้วจึง Toast
          if (key) {
            announcedRef.current.add(key);
          }

          Toast.fire({
            icon: "success",
            title: "เช็คชื่อสำเร็จ!",
            text: `สวัสดี: ${
              matchedStudent.full_name ||
              matchedStudent.name ||
              "นักศึกษา"
            }`,
          });

          updateStatusMessage("✅ บันทึกเรียบร้อย");

          setStudents((prevStudents) =>
            prevStudents.map((s) => {
              const sameEnrollment =
                matchedEnrollmentId != null &&
                String(s.enrollment_id) === String(matchedEnrollmentId);
              const sameStudent =
                matchedStudentId != null &&
                String(s.student_id) === String(matchedStudentId);

              if (sameEnrollment || sameStudent) {
                return { ...s, status: newStatus };
              }
              return s;
            })
          );

          // Sync กับ backend อีกรอบ
          fetchStudents();

          setTimeout(() => {
            updateStatusMessage(
              "พร้อมสำหรับคนต่อไป ยืนหน้ากล้อง 1 วินาที ระบบจะตรวจให้อัตโนมัติ"
            );
            sendingRef.current = false;
          }, 2000);
        } else {
          Toast.fire({
            icon: "warning",
            title: "ไม่ผ่าน",
            text: res.data.message || "ไม่พบข้อมูลใบหน้าที่ตรงกัน",
          });

          updateStatusMessage("❌ ไม่พบข้อมูล");
          setTimeout(() => {
            updateStatusMessage(
              "ลองใหม่อีกครั้ง ยืนหน้ากล้องแล้วขยับหน้าเบา ๆ"
            );
            sendingRef.current = false;
          }, 1500);
        }
      } catch (err) {
        console.error("Error Object:", err);
        let errorTitle = "เกิดข้อผิดพลาด";
        let errorText = "ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้";

        if (err.response?.data?.message) {
          errorTitle = "แจ้งเตือน";
          errorText = err.response.data.message;
        }

        Toast.fire({
          icon: "error",
          title: errorTitle,
          text: errorText,
        });

        updateStatusMessage("เกิดข้อผิดพลาด");

        setTimeout(() => {
          sendingRef.current = false;
          updateStatusMessage(
            "ลองใหม่อีกครั้ง ยืนหน้ากล้องแล้วขยับหน้าเบา ๆ"
          );
        }, 1500);
      }
    },
    [classroomInfo, classroomId, fetchStudents, updateStatusMessage]
  );

  // 5. Detection Loop (Motion-based Liveness)
  const detectFrame = useCallback(async () => {
    try {
      if (!detector || !videoRef.current || !canvasRef.current || !cameraOn) {
        return;
      }

      const nowFrame = performance.now();
      if (nowFrame - lastDetectionTimeRef.current < DETECTION_INTERVAL_MS) {
        loopRef.current = requestAnimationFrame(detectFrame);
        return;
      }
      lastDetectionTimeRef.current = nowFrame;

      const video = videoRef.current;
      if (
        video.readyState < 2 ||
        video.videoWidth === 0 ||
        video.videoHeight === 0
      ) {
        loopRef.current = requestAnimationFrame(detectFrame);
        return;
      }

      const canvas = canvasRef.current;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        loopRef.current = requestAnimationFrame(detectFrame);
        return;
      }

      if (
        canvas.width !== video.videoWidth ||
        canvas.height !== video.videoHeight
      ) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        video.width = video.videoWidth;
        video.height = video.videoHeight;
      }

      let faces = [];
      try {
        faces = await detector.estimateFaces(video, { flipHorizontal: false });
      } catch (e) {
        console.error("Detection Error:", e);
        faces = [];
      }

      ctx.clearRect(0, 0, canvas.width, canvas.height);

      if (faces && faces.length > 0) {
        if (!isAnalyzingRef.current) {
          isAnalyzingRef.current = true;
          setIsAnalyzing(true);
        }

        const prominentFace = faces
          .slice()
          .sort((a, b) => {
            const boxA = a.box || a.boundingBox;
            const boxB = b.box || b.boundingBox;

            const widthA =
              boxA && typeof boxA.width === "number"
                ? boxA.width
                : boxA && boxA.xMax != null && boxA.xMin != null
                ? boxA.xMax - boxA.xMin
                : 0;
            const heightA =
              boxA && typeof boxA.height === "number"
                ? boxA.height
                : boxA && boxA.yMax != null && boxA.yMin != null
                ? boxA.yMax - boxA.yMin
                : 0;

            const widthB =
              boxB && typeof boxB.width === "number"
                ? boxB.width
                : boxB && boxB.xMax != null && boxB.xMin != null
                ? boxB.xMax - boxB.xMin
                : 0;
            const heightB =
              boxB && typeof boxB.height === "number"
                ? boxB.height
                : boxB && boxB.yMax != null && boxB.yMin != null
                ? boxB.yMax - boxB.yMin
                : 0;

            const areaA = widthA * heightA;
            const areaB = widthB * heightB;

            return areaB - areaA;
          })[0];

        const rawBox = prominentFace.box || prominentFace.boundingBox;
        const keypoints =
          prominentFace.keypoints ||
          prominentFace.mesh ||
          prominentFace.landmarks;

        if (!rawBox || !keypoints || keypoints.length === 0) {
          loopRef.current = requestAnimationFrame(detectFrame);
          return;
        }

        const xMin =
          typeof rawBox.xMin === "number"
            ? rawBox.xMin
            : rawBox.left != null
            ? rawBox.left
            : 0;
        const yMin =
          typeof rawBox.yMin === "number"
            ? rawBox.yMin
            : rawBox.top != null
            ? rawBox.top
            : 0;
        const width =
          typeof rawBox.width === "number"
            ? rawBox.width
            : rawBox.xMax != null && rawBox.xMin != null
            ? rawBox.xMax - rawBox.xMin
            : 0;
        const height =
          typeof rawBox.height === "number"
            ? rawBox.height
            : rawBox.yMax != null && rawBox.yMin != null
            ? rawBox.yMax - rawBox.yMin
            : 0;

        if (width > 0 && height > 0) {
          ctx.beginPath();
          ctx.lineWidth = 4;
          ctx.strokeStyle = "#00ff00";
          ctx.rect(xMin, yMin, width, height);
          ctx.stroke();
        }

        const trackIndices = [1, 4, 33, 263];
        if (keypoints.length <= Math.max(...trackIndices)) {
          updateStatusSmooth(
            "พบใบหน้าแล้ว แต่ข้อมูล landmark ไม่ครบ กำลังรอเฟรมถัดไป..."
          );
          loopRef.current = requestAnimationFrame(detectFrame);
          return;
        }

        const pts = trackIndices.map((i) => keypoints[i]);
        const liveness = livenessRef.current;

        if (!liveness.lastPoints) {
          liveness.lastPoints = pts;
          liveness.recentDisplacements = [];
          liveness.stableFaceFrames = 1;
          liveness.goodMotionFrames = 0;
          updateStatusSmooth(
            "พบใบหน้าแล้ว กรุณายืนหน้ากล้องนิ่ง ๆ ประมาณ 1 วินาที"
          );
        } else {
          const last = liveness.lastPoints;
          let totalDisp = 0;

          for (let i = 0; i < pts.length; i++) {
            if (!pts[i] || !last[i]) continue;
            const dx = pts[i].x - last[i].x;
            const dy = pts[i].y - last[i].y;
            totalDisp += Math.sqrt(dx * dx + dy * dy);
          }

          liveness.lastPoints = pts;
          liveness.recentDisplacements.push(totalDisp);
          if (liveness.recentDisplacements.length > MOTION_WINDOW_FRAMES) {
            liveness.recentDisplacements.shift();
          }

          liveness.stableFaceFrames = Math.min(
            liveness.stableFaceFrames + 1,
            MOTION_WINDOW_FRAMES
          );

          const { recentDisplacements, stableFaceFrames } = liveness;

          if (!sendingRef.current) {
            if (stableFaceFrames < MIN_STABLE_FRAMES) {
              updateStatusSmooth(
                "พบใบหน้าแล้ว กรุณายืนหน้ากล้องนิ่ง ๆ ประมาณ 1 วินาที"
              );
            } else if (recentDisplacements.length >= MIN_STABLE_FRAMES) {
              const avgMotion =
                recentDisplacements.reduce((s, v) => s + v, 0) /
                recentDisplacements.length;

              if (avgMotion < MIN_MOTION) {
                liveness.goodMotionFrames = 0;
                updateStatusSmooth(
                  "โปรดขยับหน้าเล็กน้อย (เช่น หายใจ/ขยับหัวเบา ๆ)"
                );
              } else if (avgMotion > MAX_MOTION) {
                liveness.goodMotionFrames = 0;
                updateStatusSmooth(
                  "กล้องหรือใบหน้าขยับแรงเกินไป โปรดนิ่งสักครู่"
                );
              } else {
                liveness.goodMotionFrames += 1;
                updateStatusSmooth("กำลังตรวจสอบการเคลื่อนไหว...");

                if (
                  liveness.goodMotionFrames >= GOOD_MOTION_REQUIRED_FRAMES &&
                  !sendingRef.current
                ) {
                  updateStatusMessage(
                    "✅ ตรวจพบการเคลื่อนไหวตามธรรมชาติ กำลังจับภาพ..."
                  );
                  liveness.stableFaceFrames = 0;
                  liveness.recentDisplacements = [];
                  liveness.goodMotionFrames = 0;
                  await captureAndSendFrame(video);
                }
              }
            }
          }
        }
      } else {
        updateStatusSmooth("ไม่พบใบหน้า (ขยับเข้ามาใกล้กล้องมากขึ้น)");

        livenessRef.current = {
          lastPoints: null,
          recentDisplacements: [],
          stableFaceFrames: 0,
          goodMotionFrames: 0,
        };
        if (isAnalyzingRef.current) {
          isAnalyzingRef.current = false;
          setIsAnalyzing(false);
        }
      }

      loopRef.current = requestAnimationFrame(detectFrame);
    } catch (e) {
      console.error("Detection loop error:", e);
      loopRef.current = requestAnimationFrame(detectFrame);
    }
  }, [detector, cameraOn, captureAndSendFrame, updateStatusSmooth, updateStatusMessage]);

  // Trigger Loop
  useEffect(() => {
    if (cameraOn && modelReady) {
      loopRef.current = requestAnimationFrame(detectFrame);
    } else {
      if (loopRef.current) cancelAnimationFrame(loopRef.current);
    }
    return () => {
      if (loopRef.current) cancelAnimationFrame(loopRef.current);
    };
  }, [cameraOn, modelReady, detectFrame]);

  // Cleanup
  useEffect(() => {
    return () => {
      if (loopRef.current) cancelAnimationFrame(loopRef.current);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, []);

  // 6. Camera Controls
  const handleStartCamera = async () => {
    if (!modelReady) {
      alert("โมเดล AI ยังไม่พร้อม กรุณารอสักครู่");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 640 },
          height: { ideal: 480 },
          facingMode: "user",
        },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.onloadedmetadata = () => {
          videoRef.current.play();
          setCameraOn(true);
          updateStatusMessage(
            "ยืนหน้ากล้องประมาณ 1 วินาที แล้วขยับหน้าเบา ๆ ระบบจะตรวจให้อัตโนมัติ"
          );
        };
      }
    } catch (err) {
      console.error("Start camera error:", err);
      alert("ไม่สามารถเปิดกล้องได้ กรุณาอนุญาตสิทธิ์การใช้กล้อง");
    }
  };

  const handleStopCamera = () => {
    setCameraOn(false);
    setIsAnalyzing(false);
    isAnalyzingRef.current = false;
    updateStatusMessage("กรุณาเปิดกล้อง");

    livenessRef.current = {
      lastPoints: null,
      recentDisplacements: [],
      stableFaceFrames: 0,
      goodMotionFrames: 0,
    };

    // ✅ ปิดกล้องแล้วล้างประวัติการ Alert (เริ่มรอบใหม่)
    announcedRef.current.clear();

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) videoRef.current.srcObject = null;
    if (canvasRef.current) {
      const ctx = canvasRef.current.getContext("2d");
      if (ctx) {
        ctx.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
      }
    }
    if (loopRef.current) cancelAnimationFrame(loopRef.current);
  };

  // 7. UI
  const displayClassroomName =
    classroomInfo?.course_id && classroomInfo?.section
      ? `${classroomInfo.course_id} (sec ${classroomInfo.section})`
      : classroomId || "-";

  return (
    <div
      className="min-vh-100 d-flex flex-column"
      style={{
        background: "linear-gradient(135deg, #667eea 0%, #764ba2 100%)",
      }}
    >
      <div className="container-fluid p-3 p-md-4 flex-grow-1">
        <div className="row mb-4">
          <div className="col-12">
            <div
              className="card border-0 shadow-lg"
              style={{
                borderRadius: "1.5rem",
                background: "rgba(255,255,255,0.98)",
              }}
            >
              <div className="card-body p-4 d-flex justify-content-between align-items-center flex-wrap gap-3">
                <div>
                  <h2 className="fw-bold mb-0" style={{ color: "#1e293b" }}>
                    <ScanFace className="me-2 mb-1" /> ระบบเช็คชื่อ (Smart
                    Check-in)
                  </h2>
                  <p className="text-muted mb-0 mt-1">
                    ห้องเรียน: {displayClassroomName} |{" "}
                    {date || "วันนี้"}
                  </p>
                </div>
                <div className="d-flex align-items-center gap-2">
                  {modelReady ? (
                    <span className="badge bg-success bg-opacity-10 text-success border border-success px-3 py-2 rounded-pill d-flex align-items-center">
                      <CheckCircle2 size={16} className="me-1" /> AI Ready
                    </span>
                  ) : (
                    <span className="badge bg-warning bg-opacity-10 text-warning border border-warning px-3 py-2 rounded-pill d-flex align-items-center">
                      <div className="spinner-border spinner-border-sm me-2" />{" "}
                      Loading Model...
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="row g-4">
          {/* Camera Column */}
          <div className="col-12 col-xl-7">
            <div
              className="card border-0 shadow-lg h-100"
              style={{ borderRadius: "1.5rem" }}
            >
              <div className="card-body p-4 text-center d-flex flex-column justify-content-center">
                <div
                  className="position-relative mx-auto w-100"
                  style={{
                    maxWidth: "640px",
                    borderRadius: "1.25rem",
                    overflow: "hidden",
                    background: "#000",
                    aspectRatio: "4/3",
                  }}
                >
                  <video
                    ref={videoRef}
                    autoPlay
                    muted
                    playsInline
                    style={{
                      width: "100%",
                      height: "100%",
                      objectFit: "cover",
                      transform: "scaleX(-1)",
                    }}
                  />
                  <canvas
                    ref={canvasRef}
                    style={{
                      position: "absolute",
                      top: 0,
                      left: 0,
                      width: "100%",
                      height: "100%",
                      transform: "scaleX(-1)",
                    }}
                  />
                  {cameraOn && (
                    <div
                      className="position-absolute bottom-0 start-0 w-100 p-3 text-white"
                      style={{
                        background: "rgba(0,0,0,0.7)",
                        fontSize: "1.1rem",
                        fontWeight: "600",
                        backdropFilter: "blur(2px)",
                      }}
                    >
                      {statusMessage}
                    </div>
                  )}
                  {!cameraOn && (
                    <div className="position-absolute top-0 start-0 w-100 h-100 d-flex flex-column align-items-center justify-content-center text-white">
                      <Camera size={64} className="mb-3 opacity-50" />
                      <p className="opacity-75">กล้องปิดอยู่</p>
                    </div>
                  )}
                </div>
                <div className="mt-4 d-flex justify-content-center gap-3">
                  {!cameraOn ? (
                    <button
                      className="btn btn-primary btn-lg px-5 rounded-pill shadow-sm fw-bold"
                      onClick={handleStartCamera}
                      disabled={!modelReady}
                    >
                      <Camera className="me-2" /> เปิดกล้อง
                    </button>
                  ) : (
                    <button
                      className="btn btn-danger btn-lg px-5 rounded-pill shadow-sm fw-bold"
                      onClick={handleStopCamera}
                    >
                      <StopCircle className="me-2" /> ปิดกล้อง
                    </button>
                  )}
                </div>
                <div className="mt-3 text-muted small">
                  <Eye size={16} className="me-1 inline" /> ระบบจะบันทึกภาพอัตโนมัติเมื่อคุณ{" "}
                  <strong>ยืนหน้ากล้องประมาณ 1 วินาที และขยับหน้าเบา ๆ</strong>
                  {isAnalyzing && (
                    <span className="ms-2 text-success">
                      {" "}
                      (กำลังตรวจสอบการเคลื่อนไหว...)
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Student List Column */}
          <div className="col-12 col-xl-5">
            <div
              className="card border-0 shadow-lg h-100"
              style={{ borderRadius: "1.5rem" }}
            >
              <div className="card-body p-4 d-flex flex-column">
                <div className="d-flex justify-content-between align-items-center mb-3">
                  <h5 className="fw-bold mb-0">
                    <Users className="me-2" /> รายชื่อนักศึกษา
                  </h5>
                  <div className="d-flex gap-2 align-items-center">
                    <button
                      className="btn btn-sm btn-light border rounded-circle p-2"
                      onClick={() => fetchStudents()}
                      title="รีเฟรชรายชื่อ"
                    >
                      <RefreshCw size={16} />
                    </button>
                    <span className="badge bg-light text-dark border px-3 py-2 rounded-pill">
                      {students.length} คน
                    </span>
                  </div>
                </div>
                <div
                  className="flex-grow-1 overflow-auto"
                  style={{ maxHeight: "500px" }}
                >
                  {loading ? (
                    <div className="text-center py-5 text-muted">
                      กำลังโหลดข้อมูล...
                    </div>
                  ) : error ? (
                    <div className="text-center py-5 text-danger">
                      <AlertCircle size={32} className="mb-2 opacity-50" />
                      <br />
                      {error}
                    </div>
                  ) : (
                    <table className="table table-hover align-middle">
                      <thead className="table-light sticky-top">
                        <tr>
                          <th className="border-0 rounded-start">รหัส</th>
                          <th className="border-0 rounded-end">ชื่อ-สกุล</th>
                        </tr>
                      </thead>
                      <tbody>
                        {students.length > 0 ? (
                          students.map((s) => (
                            <tr key={s.enrollment_id || s.student_id}>
                              <td
                                className={`fw-bold ${getStatusColor(
                                  s.status
                                )}`}
                              >
                                {s.student_id}
                              </td>
                              <td>{s.full_name || s.name}</td>
                            </tr>
                          ))
                        ) : (
                          <tr>
                            <td
                              colSpan="2"
                              className="text-center py-5 text-muted bg-light rounded"
                            >
                              <Users size={32} className="mb-2 opacity-25" />
                              <br />
                              ยังไม่มีรายชื่อในวันนี้
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>  
    </div>
  );
};

export default CameraCheckinPage;
