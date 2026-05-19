import React, { useEffect, useRef, useState, useCallback } from "react";
import { useParams } from "react-router-dom";
import axios from "axios"; // แก้ไข: ใช้ axios โดยตรงแทนการ import config ไฟล์
import { Camera, StopCircle, ScanFace, Users, CheckCircle2, AlertCircle, Eye } from 'lucide-react';

// ==== TensorFlow.js & Face Landmarks (Load via ESM CDN) ====
// แก้ไข: ใช้ ESM URL เพื่อแก้ปัญหา Could not resolve package ใน environment นี้
import * as tf from 'https://esm.sh/@tensorflow/tfjs-core@4.10.0';
import 'https://esm.sh/@tensorflow/tfjs-backend-webgl@4.10.0';
import * as faceLandmarksDetection from 'https://esm.sh/@tensorflow-models/face-landmarks-detection@1.0.2';
import 'https://esm.sh/@mediapipe/face_mesh@0.4.1633559619';

const CameraCheckinPage = () => {
    // กำหนด Base URL สำหรับ API (ถ้ามี) หรือปล่อยว่างไว้
    const API_BASE_URL = ""; 

    let { classroomId } = useParams();
    // ป้องกัน error กรณี classroomId เป็น undefined
    classroomId = classroomId ? classroomId.toUpperCase() : "";

    // --- Data States ---
    const [students, setStudents] = useState([]);
    const [date, setDate] = useState(null);
    const [loading, setLoading] = useState(true);
    const [classroomInfo, setClassroomInfo] = useState(null);
    
    // --- Camera & AI States ---
    const videoRef = useRef(null);
    const canvasRef = useRef(null);
    const streamRef = useRef(null);
    const [detector, setDetector] = useState(null);
    const [modelReady, setModelReady] = useState(false);
    const [cameraOn, setCameraOn] = useState(false);
    
    // --- Logic States ---
    const [statusMessage, setStatusMessage] = useState("กำลังโหลดโมเดล AI...");
    const [isBlinking, setIsBlinking] = useState(false);
    const sendingRef = useRef(false);
    const loopRef = useRef(null);

    // --- Inject Bootstrap CSS Dynamically (Fix for missing css import) ---
    useEffect(() => {
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = 'https://cdn.jsdelivr.net/npm/bootstrap@5.3.0/dist/css/bootstrap.min.css';
        document.head.appendChild(link);
        return () => {
            document.head.removeChild(link);
        };
    }, []);

    // ==================================================================================
    // 1. Fetch Classroom Data
    // ==================================================================================
    useEffect(() => {
        if (!classroomId) return;
        const fetchStudents = async () => {
            try {
                // ใช้ axios โดยตรง
                const res = await axios.get(`${API_BASE_URL}/camera/classrooms/${classroomId}/attendance-today`);
                const data = res.data?.data || res.data;
                setStudents(data.students || []);
                setClassroomInfo(data.classroom || null);
            } catch (err) {
                console.error("Error fetching students:", err);
            } finally {
                setLoading(false);
            }
        };
        fetchStudents();
    }, [classroomId]);

    // ==================================================================================
    // 2. Load AI Model (พร้อม Caching)
    // ==================================================================================
    useEffect(() => {
        const loadModel = async () => {
            try {
                setStatusMessage("กำลังเตรียมระบบ AI...");
                
                // ตั้งค่า Backend เป็น WebGL (GPU) เพื่อความเร็วสูงสุด
                await tf.setBackend("webgl");
                await tf.ready();

                // Model Config
                const model = faceLandmarksDetection.SupportedModels.MediaPipeFaceMesh;
                const detectorConfig = {
                    runtime: 'tfjs', 
                    refineLandmarks: true, 
                    maxFaces: 1
                };

                // โหลดโมเดล
                const det = await faceLandmarksDetection.createDetector(model, detectorConfig);
                
                setDetector(det);
                setModelReady(true);
                setStatusMessage("AI พร้อมใช้งาน กรุณาเปิดกล้อง");
                console.log("✅ Face Landmark Model Loaded");

            } catch (e) {
                console.error("Model load failed:", e);
                setStatusMessage("❌ โหลดโมเดลไม่สำเร็จ กรุณารีเฟรช");
            }
        };

        loadModel();
    }, []);

    // ==================================================================================
    // 3. Eye Aspect Ratio (EAR) Logic
    // ==================================================================================
    const getEyeOpenRatio = (keypoints, eyeIndices) => {
        const top = keypoints[eyeIndices[2]];
        const bottom = keypoints[eyeIndices[3]];
        const left = keypoints[eyeIndices[0]];
        const right = keypoints[eyeIndices[1]];

        const verticalDist = Math.abs(top.y - bottom.y);
        const horizontalDist = Math.abs(right.x - left.x);

        return verticalDist / horizontalDist; 
    };

    // ==================================================================================
    // 4. Detection Loop (หัวใจหลัก - แก้ไขปัญหาหาหน้าไม่เจอ)
    // ==================================================================================
    const detectFrame = useCallback(async () => {
        // เช็คความพร้อมพื้นฐาน
        if (!detector || !videoRef.current || !canvasRef.current || !cameraOn) {
            return;
        }
        
        const video = videoRef.current;
        
        // 🔥 แก้ปัญหา 0x0: ต้องรอให้วิดีโอมีขนาดจริงก่อน
        if (video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) {
            loopRef.current = requestAnimationFrame(detectFrame);
            return;
        }

        // เตรียม Canvas
        const canvas = canvasRef.current;
        const ctx = canvas.getContext("2d");
        
        // 🔥 บังคับ Sync ขนาด Canvas ให้ตรงกับ Video
        if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
            console.log(`📏 Resizing Canvas: ${video.videoWidth}x${video.videoHeight}`);
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
            video.width = video.videoWidth;
            video.height = video.videoHeight;
        }

        // 1. Detect Faces
        let faces = [];
        try {
            // flipHorizontal: false เพราะเรากลับด้านด้วย CSS แล้ว
            faces = await detector.estimateFaces(video, { flipHorizontal: false });
        } catch (e) { 
            console.error("Detection Error:", e); 
        }

        // Clear canvas
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        // 2. Logic Process
        if (faces.length > 0) {
            
            // เลือกหน้าใหญ่ที่สุด (Prominent Face)
            const prominentFace = faces.sort((a, b) => {
                const areaA = a.box.width * a.box.height;
                const areaB = b.box.width * b.box.height;
                return areaB - areaA;
            })[0];

            const { box, keypoints } = prominentFace;

            // --- วาดกรอบ (Bounding Box) ---
            ctx.beginPath();
            ctx.lineWidth = 4;
            ctx.strokeStyle = "#00ff00"; // สีเขียว
            ctx.rect(box.xMin, box.yMin, box.width, box.height);
            ctx.stroke();

            // --- ตรวจจับการกระพริบตา (Blink Detection) ---
            // Landmark Indices (MediaPipe 468 points)
            const leftRatio = getEyeOpenRatio(keypoints, [33, 133, 159, 145]);
            const rightRatio = getEyeOpenRatio(keypoints, [362, 263, 386, 374]);
            const avgRatio = (leftRatio + rightRatio) / 2;
            
            const BLINK_THRESHOLD = 0.12; 

            if (avgRatio < BLINK_THRESHOLD) {
                if (!isBlinking) {
                    console.log("💤 Blink Detected (Closed)");
                    setIsBlinking(true);
                }
                setStatusMessage("👁️ กำลังหลับตา... (ดีมาก!)");
                ctx.font = "bold 24px Arial";
                ctx.fillStyle = "red";
                ctx.fillText("BLINKING!", box.xMin, box.yMin - 15);
            } 
            else {
                if (isBlinking && !sendingRef.current) {
                    console.log("📸 Blink Success -> Capture!");
                    setStatusMessage("✅ ตรวจพบการกระพริบตา! กำลังส่งข้อมูล...");
                    setIsBlinking(false); 
                    await captureAndSendFrame(video);
                } else if (!sendingRef.current) {
                    setStatusMessage("กรุณากระพริบตา 1 ครั้ง 😉");
                }
            }

        } else {
            setStatusMessage("ไม่พบใบหน้า (ขยับเข้ามาใกล้ๆ)");
            setIsBlinking(false);
        }

        loopRef.current = requestAnimationFrame(detectFrame);
    }, [detector, cameraOn, isBlinking]);

    // Trigger Loop
    useEffect(() => {
        if (cameraOn && modelReady) {
            console.log("🔄 Starting Detection Loop");
            detectFrame();
        } else {
            if (loopRef.current) cancelAnimationFrame(loopRef.current);
        }
        return () => { if (loopRef.current) cancelAnimationFrame(loopRef.current); }
    }, [cameraOn, modelReady, detectFrame]);


    // ==================================================================================
    // 5. Camera Controls
    // ==================================================================================
    const handleStartCamera = async () => {
        try {
            const stream = await navigator.mediaDevices.getUserMedia({
                video: { 
                    width: { ideal: 640 }, 
                    height: { ideal: 480 }, 
                    facingMode: "user"
                },
                audio: false,
            });

            if (videoRef.current) {
                videoRef.current.srcObject = stream;
                videoRef.current.onloadedmetadata = () => {
                    videoRef.current.play();
                    setCameraOn(true);
                };
            }
        } catch (err) {
            console.error("Start camera error:", err);
            alert("ไม่สามารถเปิดกล้องได้ กรุณาอนุญาตสิทธิ์");
        }
    };

    const handleStopCamera = () => {
        setCameraOn(false);
        setIsBlinking(false);
        setStatusMessage("กรุณาเปิดกล้อง");
        
        if (streamRef.current) {
            streamRef.current.getTracks().forEach(t => t.stop());
            streamRef.current = null;
        }
        if (videoRef.current) videoRef.current.srcObject = null;
        
        if(canvasRef.current) {
            const ctx = canvasRef.current.getContext('2d');
            ctx.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
        }
        if (loopRef.current) cancelAnimationFrame(loopRef.current);
    };

    // ==================================================================================
    // 6. Capture & Send
    // ==================================================================================
    const captureAndSendFrame = async (videoElement) => {
        if (sendingRef.current) return;
        sendingRef.current = true;

        try {
            const tempCanvas = document.createElement("canvas");
            tempCanvas.width = videoElement.videoWidth;
            tempCanvas.height = videoElement.videoHeight;
            const ctx = tempCanvas.getContext("2d");
            ctx.drawImage(videoElement, 0, 0);

            const blob = await new Promise(resolve => tempCanvas.toBlob(resolve, "image/jpeg", 0.9));
            
            const formData = new FormData();
            formData.append("image", blob, "frame.jpg");
            
            if (classroomInfo?.classroom_id) {
                formData.append("classroomId", String(classroomInfo.classroom_id));
            }

            const res = await axios.post(`/attendance/check`, formData, {
                headers: { "Content-Type": "multipart/form-data" },
            });

            if (res.data.success && res.data.match) {
                setStatusMessage(`✅ เช็คชื่อสำเร็จ: ${res.data.student.name}`);
                setTimeout(() => {
                    setStatusMessage("พร้อมสำหรับคนต่อไป (กระพริบตา)");
                    sendingRef.current = false;
                }, 3000);
            } else {
                setStatusMessage(`❌ ${res.data.message || "ไม่พบข้อมูล"}`);
                setTimeout(() => { 
                    setStatusMessage("ลองใหม่อีกครั้ง (กระพริบตา)");
                    sendingRef.current = false; 
                }, 2000);
            }

        } catch (err) {
            console.error("Send error:", err);
            setStatusMessage("เกิดข้อผิดพลาดในการส่งข้อมูล");
            setTimeout(() => { sendingRef.current = false; }, 2000);
        }
    };

    return (
        <div className="min-vh-100 d-flex flex-column" style={{ background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)' }}>
            <div className="container-fluid p-3 p-md-4 flex-grow-1">
                
                <div className="row mb-4">
                    <div className="col-12">
                        <div className="card border-0 shadow-lg" style={{ borderRadius: '1.5rem', background: 'rgba(255,255,255,0.98)' }}>
                            <div className="card-body p-4 d-flex justify-content-between align-items-center flex-wrap gap-3">
                                <div>
                                    <h2 className="fw-bold mb-0" style={{ color: '#1e293b' }}>
                                        <ScanFace className="me-2 mb-1" /> ระบบเช็คชื่อ (Smart Check-in)
                                    </h2>
                                    <p className="text-muted mb-0 mt-1">ห้องเรียน: {classroomId || "-"} | {date || "วันนี้"}</p>
                                </div>
                                <div className="d-flex align-items-center gap-2">
                                    {modelReady ? 
                                        <span className="badge bg-success bg-opacity-10 text-success border border-success px-3 py-2 rounded-pill d-flex align-items-center">
                                            <CheckCircle2 size={16} className="me-1"/> AI Ready
                                        </span> : 
                                        <span className="badge bg-warning bg-opacity-10 text-warning border border-warning px-3 py-2 rounded-pill d-flex align-items-center">
                                            <div className="spinner-border spinner-border-sm me-2"/> Loading Model...
                                        </span>
                                    }
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

                <div className="row g-4">
                    {/* Camera Column */}
                    <div className="col-12 col-xl-7">
                        <div className="card border-0 shadow-lg h-100" style={{ borderRadius: '1.5rem' }}>
                            <div className="card-body p-4 text-center d-flex flex-column justify-content-center">
                                
                                {/* Camera Wrapper */}
                                <div className="position-relative mx-auto w-100" style={{ maxWidth: '640px', borderRadius: '1.25rem', overflow: 'hidden', background: '#000', aspectRatio: '4/3' }}>
                                    
                                    <video 
                                        ref={videoRef} 
                                        autoPlay 
                                        muted 
                                        playsInline
                                        style={{ 
                                            width: '100%', 
                                            height: '100%', 
                                            objectFit: 'cover',
                                            transform: 'scaleX(-1)' 
                                        }} 
                                    />
                                    <canvas 
                                        ref={canvasRef}
                                        style={{ 
                                            position: 'absolute', 
                                            top: 0, 
                                            left: 0, 
                                            width: '100%', 
                                            height: '100%',
                                            transform: 'scaleX(-1)' 
                                        }}
                                    />

                                    {cameraOn && (
                                        <div className="position-absolute bottom-0 start-0 w-100 p-3 text-white" 
                                             style={{ background: 'rgba(0,0,0,0.7)', fontSize: '1.2rem', fontWeight: '600', backdropFilter: 'blur(2px)' }}>
                                            {statusMessage}
                                        </div>
                                    )}

                                    {!cameraOn && (
                                        <div className="position-absolute top-0 start-0 w-100 h-100 d-flex flex-column align-items-center justify-content-center text-white">
                                            <Camera size={64} className="mb-3 opacity-50"/>
                                            <p className="opacity-75">กล้องปิดอยู่</p>
                                        </div>
                                    )}
                                </div>

                                <div className="mt-4 d-flex justify-content-center gap-3">
                                    {!cameraOn ? (
                                        <button className="btn btn-primary btn-lg px-5 rounded-pill shadow-sm fw-bold" onClick={handleStartCamera} disabled={!modelReady}>
                                            <Camera className="me-2"/> เปิดกล้อง
                                        </button>
                                    ) : (
                                        <button className="btn btn-danger btn-lg px-5 rounded-pill shadow-sm fw-bold" onClick={handleStopCamera}>
                                            <StopCircle className="me-2"/> ปิดกล้อง
                                        </button>
                                    )}
                                </div>
                                <div className="mt-3 text-muted small">
                                    <Eye size={16} className="me-1 inline"/> ระบบจะบันทึกภาพอัตโนมัติเมื่อคุณ <strong>กระพริบตา</strong>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Student List Column */}
                    <div className="col-12 col-xl-5">
                        <div className="card border-0 shadow-lg h-100" style={{ borderRadius: '1.5rem' }}>
                            <div className="card-body p-4 d-flex flex-column">
                                <div className="d-flex justify-content-between align-items-center mb-3">
                                    <h5 className="fw-bold mb-0"><Users className="me-2"/>รายชื่อนักศึกษา</h5>
                                    <span className="badge bg-light text-dark border px-3 py-2 rounded-pill">{students.length} คน</span>
                                </div>
                                <div className="flex-grow-1 overflow-auto" style={{ maxHeight: '500px' }}>
                                    {loading ? (
                                        <div className="text-center py-5 text-muted">กำลังโหลดข้อมูล...</div>
                                    ) : (
                                        <table className="table table-hover align-middle">
                                            <thead className="table-light sticky-top">
                                                <tr>
                                                    <th className="border-0 rounded-start">รหัส</th>
                                                    <th className="border-0 rounded-end">ชื่อ-สกุล</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {students.length > 0 ? students.map(s => (
                                                    <tr key={s.enrollment_id}>
                                                        <td className="fw-bold text-primary">{s.student_id}</td>
                                                        <td>{s.full_name}</td>
                                                    </tr>
                                                )) : (
                                                    <tr>
                                                        <td colSpan="2" className="text-center py-5 text-muted bg-light rounded">
                                                            <Users size={32} className="mb-2 opacity-25"/><br/>ยังไม่มีรายชื่อในวันนี้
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